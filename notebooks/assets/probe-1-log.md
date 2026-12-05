# VizMode authoring log

Setup: read TOOLS.md in full (8966 chars). `vz get` -> "empty session: no beats yet". `vz library` (no name) -> only "(no components of its own)"; it does NOT list the standard components' props, despite scene_library's description ("List the components this session can use, standard and its own, with their props").

Method note: I write component TypeScript in work/*.ts and assemble beat JSON with a small node script (JSON-escaping TS by hand is error-prone). Character counts are of the final beat JSON file.

## Task 1: gradient descent / learning rate

### b1, attempt 1: ok (committed b1), 3874 chars
- Content: lr param (slider), k param (step count, no control), own component `Descent` (axes + bowl + iterates + ball interpolated by fractional steps), title; animate k 0->8.
- Frame (frames/b1.png, and frames/b1_s2.png mid-beat): matches intent. Bowl left, title top, ball settles at bottom. Right half empty on purpose (room for the rule).
- Explicit coordinates: none at scene level. Inside the component I compute coordinates via axes().map, which is expected.
- Friction:
  - Element option signature is not spelled out. Doc says "Elements all take key, at, ..." but not WHERE (positional last arg object?). I guessed `line(a, b, {key, color})`, `circle(r, {key, at, fill})`, `text(s, {key, at, size})` and it worked; no error would have told me otherwise until it rendered.
  - Whether `axes().el` is centred on 0,0 is not stated; it appears to be.
  - `x`/`y` prop types: doc's Plot shows `x=[-3,3]` but not what zod type to use for a tuple in my own props; I used z.array(z.number()).
  - `vz frame --step K` indexing is undocumented (0-based? after the step?). Empirically step 2 = after the second say (0-based index into script), before the title add.
  - Using a second, control-less param (`k`) to drive the iterate count by `animate` was not suggested by the docs but worked naturally; params without "control" are presumably hidden from the viewer (not stated).

### b2, attempt 1: ok (committed b2), 5240 chars
- Content: replaced Descent (added anchors `ball`, `downhill`); animate k back to 0 before first say; Math rule with keyed terms theta/lr/grad; red Arrow from @loss.ball to @loss.downhill; "direction" label; yellow live readout "learning rate η = 0.15" with Arrow to @rule.lr.bottom.
- Frame (frames/b2.png): mostly matches. Defects: (1) the red "direction" label sits above the rule's right end (align end), not over the ∇L term it names, and far from the red arrow it is meant to label; (2) η in the rule is white, I wanted it yellow to match the pointer. Will fix in b3.
- Explicit coordinates: none. Component anchors through @loss.ball worked well (transformed into frame coords correctly).
- Friction:
  - Doc says keyed terms let you "colour them" but gives no syntax (no Math prop for per-term colour, no example). I don't know if \color{} in TeX works or which colour names it accepts.
  - No documented way to place a node relative to a Math term (only expressions @rule.grad, and props are not placement). Can `align ... with: "rule.grad"` work? Not said.
  - "animate k to 0" before the first say: doc says changes before the first say "happen at the start" but not how long animate takes with no line to run over.

### b3, attempt 1: rejected, 1194 chars
```
error: after step 3 (set "gradNote"): node "gradNote": is placed relative to "rule.grad", but there is no such node
```
- I tried to align a label with a Math term (`{"align": "centerX", "with": "rule.grad"}`). Error is clear and names the step. But neither the doc nor the error says what to do instead (is `center` with an expression allowed? an expression in a relation at all?).

### b3, attempt 2: CRASH (no verdict), 1148 chars
Changed gradNote place to `{"center": {"$": "@rule.grad.top + [0, 0.3]"}}` (expression inside the center relation). The tool did not reject; it crashed:
```
TypeError: object is not iterable (cannot read property Symbol(Symbol.iterator))
    at relation (.../packages/scene/src/layout.ts:277:20)
    at solveLayout ...
```
- This is a validator gap: an expression object in a relation should be a clean rejection ("relations take numbers, not expressions") or supported. In production an MCP tool would presumably return an internal error with no guidance. Doc's EXPRESSIONS section says "Any prop may be {"$": ...}" — it says *prop*, so relations are arguably excluded, but nothing says so explicitly.
- Session state survived (vz get still shows b2).

### b3, attempt 3: ok (committed b3), 1734 chars
- Fix: kept gradNote placed by relation (above rule, align end, gap 0.7) and added an Arrow `gptr` from @gradNote.bottom to @rule.grad.top, i.e. point at the term with an expression in Arrow props instead of placing the label at the term. Also removed the ball-linked `down` arrow; coloured η via `\cssId{lr}{\color{yellow}{\eta}}` (TeX \color with a palette name works; I found that by trial, it is not documented).
- Added rule2 `θ_{t+1} = (1-2η) θ_t` (keyed `factor`), live teal readout "factor = ...", animate k 0->10 at lr 0.15, then animate lr 0.15->0.4.
- Frame (frames/b3.png): matches intent; fixes b2's two defects (label now points at ∇L, η yellow). Mid-beat frame frames/b3_mid.png.
- Explicit coordinates: none (the "+ [0, 0.08]" offsets on arrow endpoints are cosmetic nudges).
- Friction:
  - `--step K` is 1-based apparently: `--step 9` showed the state before script[9] (the animate) had run. Undocumented.
  - Pedagogical side effect, not a tool bug: animating lr recomputes all iterates, so the "creeping" small-lr path from line 3 is gone by the end frame. That's correct behaviour for a param-driven component; it's just worth knowing.
  - Cost of b3: 2 wasted submissions (one rejection, one crash) because there is no documented way to put a label next to a Math term.

### b4, attempt 1: ok (committed b4), 610 chars
- Content: reset k, animate lr 0.4->0.8 over "Push...negative", colour the (1-2η) factor teal, replay k 0->6->12 as the zigzag is described.
- Frame (frames/b4.png, mid frames/b4_mid.png): matches intent. Damped zigzag across the bowl, factor readout -0.60.
- Explicit coordinates: none.
- Friction: none new. Small beats that only animate params are very cheap to write (610 chars). Minor: the factor readout's minus sign is a hyphen ("-0.60"), slightly lighter than a true minus.

### b5, attempt 1: ok (committed b5), 935 chars
- Content: set loss x0 = -0.6, reset k, animate lr 0.8->1.1 over "push...one", η and its pointer/readout turn red, add `|1-2η|>1 ⇔ η>1` below the bowl, animate k 0->10 so swings grow until the component draws its red "diverging" escape arrow.
- Frame (frames/b5.png): matches intent: growing zigzag, ball flies off, threshold stated.
- Defect: the whole bowl drops ~0.2 units at the moment of divergence (loss box went from ±2.3 to ±2.5 because the escape arrow/label enlarge the component's bounds, and frame-left placement re-centres the box). A viewer sees the axes jump. Fixed in b6 by reserving a fixed bounding box in the component (invisible rect).
- Also: factor readout stays teal even when |factor| > 1; will drive its colour by expression in b6.
- Explicit coordinates: none.
- Friction: `--step` confirmed 1-based (b5 `--step 9` = after the animate at script index 8). Doc doesn't say placement uses the component's *current* drawn bounds, so a component whose extent varies with params will shift; a note like "draw a fixed-size frame if your component's extent changes" would help.

### b6, attempt 1: ok (committed b6), 4880 chars
- Content: new param curv (no control); Descent replaced (invisible fixed-size `bounds` rect to stop the b5 jump; escape arrow x clamped); loss.c := curv; rule2 -> (1-2cη); factorNote colour by expression (red when |factor|>1); animate lr ->1.0 (bounce), ->0.7 (settles), curv 1->2 (same η blows up); limit tex -> η < 2/L''.
- Frames: frames/b6.png (end), frames/b6_s5.png (η=1 bounce), frames/b6_s7.png (η=0.7 settles). Story reads correctly, BUT defects:
  1. `limit` (η < 2/L'') nearly touches the bottom edge (box bottom -4.4 of -4.5). Cause: my invisible bounds rect made loss's box ±2.8, pushing the "below loss" node down. My fix for one jump caused crowding elsewhere. The snapshot box told me this (-4.4) before I looked, which is useful, but there's no warning for "within 0.1 of the frame edge".
  2. Swapping the library made the loss box 0.2 wider, so the bowl AND the rule (placed beside it) shifted right ~0.2 at the start of b6: the jump I meant to remove, just moved to a different moment.
  3. At η=1 starting from x0=-0.6 the "bounce between the walls" is a tiny flat segment near the bottom; the narration oversells it. (Authoring choice: I changed x0 in b5.)
  4. lrNote/ptr stay red at η=0.70 (static colour from b5).
  Fixing 1 and 4 in b7.
- Explicit coordinates: none at scene level.
- Friction: no warnings at all from scene_beat about near-edge nodes; I relied on reading box numbers. "over": "minus" when the word appears once was fine; unclear what happens with a repeated word (doc only explains "gap#2" for "at").

### b7 (follow-up fix + close), attempt 1: ok (committed b7), 651 chars
- Content: limit re-placed `below loss gap 0.1`; lrNote/ptr colour by expression (red iff diverging); η back to yellow in the rule; closing lines; animate lr 0.7->0.4 (settles) ->0.6 (diverges, since curvature doubled).
- Frames: frames/b7.png (end, diverging at η=0.6 on the steeper bowl), frames/b7_s6.png (η=0.4 settles, yellow). Fixes b6 defects 1 and 4. Remaining small defect: the component's "diverging" label overlaps the steep right wall of the bowl (my component's escape-label placement; not fixed).
- Explicit coordinates: none.
- Friction: TeX term colour (\color{yellow}) can't be driven by an expression unless the whole tex string is an expression; so η in the rule stays yellow while its readout turns red. Would be nice to have a Math prop like `colors: {lr: "red"}` that accepts expressions — the doc's "colour them" hints at such a feature but doesn't document it.

Task 1 summary: 7 beats (asked 4-6; b7 is mostly a fix beat), 9 submissions (b3 needed 3: 1 rejection + 1 crash).

## Task 2

The second task's log is left out of the published record. Its beats are b8 to b10 in the totals below.

## Totals
| beat | attempts | errors | frame matched intent | explicit coords | chars (final) |
|---|---|---|---|---|---|
| b1 | 1 | - | yes | no | 3874 |
| b2 | 1 | - | partly (label off its term, η uncoloured) -> fixed b3 | no | 5240 |
| b3 | 3 | rejected (relation to Math term), crash (expression in `center`) | yes | tried `center` expr; crashed | 1734 (1194, 1148 earlier) |
| b4 | 1 | - | yes | no | 610 |
| b5 | 1 | - | mostly (bowl jumps 0.2 at divergence) -> addressed b6 | no | 935 |
| b6 | 1 | - | no (formula at bottom edge, layout shift, red readout) -> fixed b7 | no | 4880 |
| b7 | 1 | - | yes (minor label/curve overlap inside component) | no | 651 |
| b8 | 1 | - | no (bent arrow through boxes; row off-centre) -> NOT fixed (scene cut) | no | 2886 |
| b9 | 1 | - | no (arrows through heading and equation) -> fixed b10 | no | 6650 |
| b10 | 2 | JSON parse (my TeX escaping) | mostly (arrow crosses a caption) | no | 696 (603 earlier) |

Submissions 13; beats 10; first-try commits 8/10 (80%); committed beats needing a later fix 5/10 (b2, b5, b6, b8, b9), 4 of them fixed.
