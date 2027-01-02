# The scene evaluator

`packages/scene`: library code plus scene data plus params give a frame of keyed marks. It is pure and synchronous, and has no DOM or Node APIs. Its `tsconfig` has no DOM lib and no Node types, so the compiler enforces that. Tests live in `test/`, with their own `tsconfig`.

## 2026-12-05 — building it (session `03a8833d`)

### Text shaping: fontkit, after opentype.js failed

- **opentype.js 2.0.0.** Laying out `"AVoid To"` in Inter threw `substitutionType : 62 lookupType: 6 - substFormat: 2 is not yet supported`. Its GSUB support is incomplete, and Inter's contextual (`ccmp`) lookups use the missing format.
- **fontkit 3.0.0.** Pure JS, with separate Node and browser builds. Measured on the bundled fonts:
  - kerning: A–V tightened from 1413 to 1273 font units, T–o from 1322 to 1162;
  - New Computer Modern forms the `fi` and `ffl` ligatures;
  - JetBrains Mono forms code ligatures (`->`, `!=`);
  - each glyph keeps the code points it came from;
  - layout takes 9–17 ms cold.
- **Mono ligatures are off.** I turned `calt` and `liga` off for the mono face. Code must show exactly the characters written, and an arrow for `->` misleads a reader.
- **HarfBuzz (wasm) is the fallback** if fontkit ever falls short. It isn't needed now.

### Fonts

The fonts are bundled in `packages/scene/fonts` with their license files. The New Computer Modern files used (Book, BookItalic, Bold) are under the GUST license. The GPL'd NewCM10-Regular is deliberately not used. The machine's SF fonts can't be redistributed.

| face  | file                                                              |
| ----- | ----------------------------------------------------------------- |
| sans  | Inter 4.1 (Regular, Italic, SemiBold, Bold), OFL                  |
| serif | New Computer Modern 10, Book weight, matching MathJax's math font |
| mono  | JetBrains Mono 2.304 (Regular, Bold), OFL                         |

### MathJax

- **On-demand font files.** MathJax 4 loads the glyphs for `\mathbb`, `\mathcal`, `\mathfrak` and other alphabets from separate font files when first needed. It signals this with a "retry" error carrying a promise.
- **Preloading.** All the on-demand files total 12 MB (`mjs/svg/dynamic`, 59 files), too much to preload for a browser. A first attempt imported the modules directly. It did not help, because MathJax must load them itself to record them as loaded.
- **Warm-up.** Instead, the shaper typesets one warm-up formula covering the common alphabets and symbols through its own retry loop. That runs once, at about 50 ms of start-up.
- **Rare glyphs** still throw `PendingError`. The evaluator leaves that node out, the frame carries a `pending` promise, and the host evaluates again once it settles. Evaluation stays synchronous.
- **TeX errors.** With `formatError` set to throw, errors come back as plain messages ("Missing close brace", "Undefined control sequence \foo"). MathJax's error is not an `Error` instance, so the message is read off the object.
- **Term keys.** Glyphs are keyed by the `\cssId` scope they sit in, then by character and occurrence (`lhs/u1d703`, `u1d703.1`). The ids also give term boxes, so `@eq.lr.bottom` can be an arrow's target.

### Decisions made while building

- **Marks carry local geometry plus a matrix.** The SVG writer transforms the geometry into screen space before writing it, so stroke widths don't scale with a node.
- **Scene space** is y-up, 16 × 9 units, with the origin at the center. The default stroke is 0.04 units and the default text size 0.42.
- **Paint.**
  - `color` defaults both the stroke of paths and the fill of text.
  - `fill` and `stroke` override it.
  - `"currentColor"` means the inherited `color`, as in SVG. Arrowheads use it.
- **Layout.**
  - **Layers.** A node that reads another's anchors goes in a later layer. Nodes placed against each other share a layer and are solved together by kiwi.
  - **Unplaced nodes** stay where their component drew them. Any axis no relation fixes is pinned at 0, so a scene with no relations renders exactly as drawn.
  - **Two relations fixing the same axis** is an error that names both. I chose that over letting Cassowary pick silently.
- **Failures stay local.** A failing node (bad props, a throw, non-finite geometry, unknown component, param or node) becomes an issue naming the node and prop. The rest of the scene still evaluates.
  - Unknown names get a "did you mean" suggestion. It uses edit distance that counts swapping two adjacent letters as one edit, so "lable" suggests "label".
- **Lint.** Lint warnings cover:
  - text under 0.2 units on screen;
  - text overlapping other text by more than 15% of the smaller box;
  - nodes fully or partly outside the camera.

### Measured

The first full scene was a title, a Plot of x², a Dot positioned by an expression over `@plot.origin`, an equation beside the plot, a note below the equation showing a param, and an arrow from the note to the equation's η term.

- **Speed.** It evaluated in 56 ms cold and 1.6 ms warm (70 marks). Warm evaluation is fast enough to re-run every frame while a slider is dragged.
- **Accuracy.** A test interpolates the drawn curve at the dot's x and checks the dot's center lies on it. They agree within 2e-3 units. The first impression that the dot sat off the curve came from my eye, not the geometry.

### What the tests found

- **Keys lacked the node id.** Mark keys didn't start with the node id (`tex/b/2` rather than `eq/tex/b/2`), so two nodes could produce the same key. Fixed; keys are now unique across the frame.
- **A recursive helper.** A mechanical rename turned the typed attribute helper into a call to itself (stack overflow). Caught by the tests; fixed.
- **Two test expectations were mine and wrong.** An expression that is the whole `at` prop is reported at `at`, not `at[0]`. And plain edit distance does not suggest "label" for "lable".

### Not yet done

- No golden snapshot suite yet. Only one scene has been checked by eye.
- Morph alignment between paths with different numbers of segments is not written (step 5).
- The fontkit browser build is not yet tried in a browser.

### The beat is a script (change of plan, 2026-12-05)

While designing the fold I replaced the brief's separate `patch` and `timeline` with one ordered `script`. In it, `say` lines and changes interleave. A change attaches to the most recent line and starts with it. `at` names a word, start, end or "after", and `over` stretches a change across its line. The reasons are in `PLAN.md`: it reads in the order it is heard, it needs fewer cross-references by id, and every intermediate state is explicit and checked. Params became session-wide so they survive scene cuts. The user was told when the change was made. What would reverse it: the authoring probe showing that Claude writes better beats with the two lists apart.

## 2026-12-05 — the player (same session)

`player.ts` gives the picture at any moment of any beat. `schedule.ts` turns cues into seconds against narration timing, estimating any line without audio at 15.5 characters a second. `tween.ts` interpolates marks by key. `morph.ts` aligns outlines.

### How a moment is built

- **Two scenes per moment.** "Done" has every change that has finished. "Target" adds the changes in flight. An animated param takes its in-between value in both, so everything that reads it is evaluated at that value. A test checks a dot reading `x` stays on its parabola mid-animation.
- **Prop blending.** A `set` in flight blends props: the evaluator's new `blend` option resolves the props at both ends (expressions included) and interpolates numbers, lists, colors and objects with matching keys. A node whose props can't interpolate (a changed string), or whose component, placement, opacity or z changed, morphs its marks instead. Its marks are matched by key, with the outlines aligned once and cached, transforms blended through rotation and scale, and colors blended in Oklab.
- **Entrances.** Added nodes arrive with the change's entrance. "auto" writes glyphs, draws bare strokes and fades filled shapes. Removed nodes fade out.
- **Scene cuts.** In sequence, an opening beat plays a 1.1 s cut first. The old scene leaves (fade, slide, zoom or cut), and carried nodes morph to where they start in the new scene. Played alone, the new scene starts clean.

### Seen

The film of the dev session's b2 (`vizmode film`):

- the old Plot fades while the new LossBowl draws on;
- the animated param rolls the ball along the curve through the line;
- the equation is written glyph by glyph from the word "slope".

### Gaps

- **A dependent node can jump.** An untouched node that reads a node whose marks morph (rather than blend) jumps to its end position instead of following. That is rare: blended sources carry their dependents correctly.
- **No freeze-on-error yet.** That will live in the runtime.

### Arrows stop short of what they connect (2026-12-05)

A pipeline diagram's arrows ran from `@a.right` to `@b.left`. Each arrow started on one box's border and ended with its head drawn over the other's. Arrow now takes `gap` (default 0.1), which trims both ends along the curve's direction at that end, so a bent arrow trims as cleanly as a straight one. A short arrow loses at most a quarter of its length at each end. `gap: 0` restores touching. The anchors `from` and `to` stay at the given points. This was checked by re-rendering session `20261205-163109-b809` at b2.

### Arrowheads ride the line as it draws (2026-12-05)

In vizmode-test-8's school-refusal explainer, the arrowheads appeared at their destination and the line drew toward them, instead of each head moving with its line as it drew.

- **The cause.** Marks enter one by one. The automatic style draws an unfilled shaft but fades a filled head, so the head sat at the end from the start.
- **The fix.** `carryHeads` in `tween.ts`, run on every arriving and leaving node. Each `…/head` goes to the drawn shaft's tip, turned to its tangent there. A double arrow's `…/tail` rides the start. A head whose shaft hasn't begun isn't drawn. It covers Arrow and Connector and anything keyed the same way, and undraws symmetrically.
- **Checked.** A filmed sheet shows the head riding a straight connector and a bent double arrow, and a unit test holds it.

### Agent J merged: mechanisms (2026-12-05)

Merged `e4ec370` from agent J. What it adds:

- `clip` on `group()`: a box, a polygon or a closed shape. It travels with marks, morphs, and counts in layout boxes and in every lint.
- A timing kit in "vizmode": `window`, `remap`, `smoothstep`, `wrap`, `cycle`, `triangle` and the like.
- `blob` and `scatter`, as helpers and as the standard components Blob and Scatter. Scatter fills "inside" a node or part and avoids other nodes.
- `ctx.zoom`: one measured pass, re-evaluated only when a component reads it. The reason is deterministic: a fixed point could flip between two pictures across a detail threshold.
- Component `edits` (old/new pairs), stored as the whole edited source.
- `scene_check` "sweep": a contact sheet of the beat's end at each combination of param values.

A mark its clip hides wholly is left out of the SVG. That also spares resvg empty translucent layers, the class of input that panicked it.

On merge:

- A guide conflict: H's frame-label sentence and J's sweep sentence went into the same paragraph; both kept.
- One test failed: J's kit test expected `window(..., "snap")` to stay shut through its window. That was the old snap; I had changed snap the same day to change at once where its span starts. The kit follows the new rule, so I corrected the test.

270 unit tests and 7 e2e passed, and the renderer-panic test still passes.

J also reported that the cell session `20261205-180131-6152` read as having 0 beats in its copy, while the CLI refused a beat because a "nucleus" node already existed. To investigate.

### Agent I merged: layouts and motion (2026-12-05)

Merged `5cdea2d` from agent I. What it adds:

- Group containers; Cycle, Quadrant and Staircase; Bands.
- Recursive carry of layout items.
- Connector routes ("route", "around").
- Travel on `set` with `via` ("arc" or a route of names).
- Flow through nodes, parts and anchors, carrying a copy of a node's drawing.
- Reflow, by pinning a moving node partway along its path and solving its layer again.
- Draw order: backdrops, then layouts outer before inner, then the rest.
- The text-overlap lint compares per element.

Conflicts on merge:

- player.ts: H's per-item stagger progress against I's travel and reflow, in the same loop over live changes. I kept both, and travel and reflow read the per-item progress (`of(id)`), so a staggered set that moves a node moves it on its own item's clock.
- foldBeat: H made the library optional, I defaulted it to the standard components. I took the default, which is better for H's word counting too: Row, Column and Grid are always known as layouts. H's test asserting the opposite was rewritten.
- lint.ts: H's clipped `markBox` bounds together with I's per-element text boxes.
- beat-shape tests: both kept.

290 unit tests and 7 e2e passed. Backlog from it:

- automatic L-routes cut through boxes in the same row (visible in its move film: VFS → drivers crosses "network");
- `check` without `-o` writes check.png to the working directory.

### Three small fixes, and five more, merged (2026-12-05)

Merged `fa6af66` and `6650d9b`, which add:

- a scale on a layout, and per-item sizes inside one (offsets are now in the layout's units);
- a node-level `"backdrop": true` that exempts texture from overlap lints;
- close-ups that crop unfocused nodes without warning about each;
- `pivot` on elements;
- validated and taught `cap` and `join`;
- Callouts labels one per word;
- a note when a component change jumps a carried node;
- a warning for a callout whose target can't be seen.

**Verified beyond the agent's replay.** Its replay compared errors and warnings across 24 sessions. The layout change could also move pictures, so I rendered all 124 committed beats with the old and new code and diffed them. 116 were identical; the other 8 differ by under one pixel (at most 4×10⁻⁶ of the image), float rounding from the solver. Nothing visible moved.

The WebKit audio e2e failed once in the full suite while two export agents ran browser tests at the same time, then passed twice alone. It's the same contention its author saw.

### The third small-fixes batch merged (2026-12-05)

Merged `1e2dbb0`: 21 items from the history, academic-paper, cults and narcissism reports. The full list is in its commit. What matters most:

- **Overlaps.** Text overlap had required 15% of the smaller box's area, so a label touching a date by a sliver passed. It's now judged letter by letter, catching text over text, Callouts against everything, and crowding between texts of different nodes.
- **Edges.** The shape a text sits in was chosen by bounding box, which made the "edge of 'gaul'" false positive. It's now chosen by outline, and messages name the element.
- **Short arrows.** Arrowheads shrink to fit short arrows.
- **Travel along a Shape.** It jumped when the route was still drawing in the same line; it now follows.
- **Arrival with their items.** Cycle arcs and Staircase treads arrive with their items, through a new `itemParts` hook.
- **Box labels.** They're measured by ink, not advance, so they stop wrapping early.
- **Small features:** Grid per-column `align`; Text `strike`; Dot label `size`.
- **Word lists** walk forward across lines.
- **Fixed nodes** stay lit under focus.
- **A blend whose values the props refuse** now morphs rather than failing to draw: the Scatter `n` case.

Three items didn't reproduce: the scaled layout's centering, text over a connector, and the cut caption. A test pins the first. The second fires both warnings at HEAD and before.

**One lint removed on merge.** It warned when a Box's text fit but came near the border, and it fired on every memory cell of the 6502 story ("$0600" with 0.07 to spare), pictures that read fine. A warning on a good picture teaches an author to ignore warnings. A label that wraps, and a box taller than its siblings, still warn.

Replay of 155 beats in 29 sessions: no beat changed validity. Warnings changed in 22 beats, the false positives and short-arrow warnings gone. 12 pictures changed, each for the better: labels no longer wrapping, Callouts labels spaced, smaller arrowheads. The rest by under two pixels.

### Staged structures merged (2026-12-06)

Merged `d1acbe8`: five new components in `scene/src/stages.ts`, taught in a new "stages" guide (Bar is in the math guide):

- Checklist (#5);
- Scale, with the stage-tracker form (#4);
- Timeline, with breaks, alternating labels and a current marker (#66);
- Bar with stacks and thresholds (#46);
- Timer (#6).

They share four rules:

- one number drives the state, and in-between values draw correctly, so blends and animated params move them;
- marks are never added or removed with the state;
- each node's box is fixed;
- parts are addressable.

One shared change, in `evaluate.ts`: a blended `set` compares both ends as the component parses them, defaults filled in. A prop's first value now blends from its default instead of morphing between drawings. End pictures were unchanged in the replay; 8 of 170 films differ mid-transition, each a custom component now blending, such as the sword now swinging along its arc.

I rendered a Checklist and a Timeline myself; the agent's renders were gone from the shared scratchpad. Both read clearly, and the check warned correctly when I let them overlap. 511 unit tests passed.

### Expressions that choose appearance and structure, merged (2026-12-06)

Merged `856dec9`:

- **#40:** any node's `opacity` takes an expression, clamped to 0..1, with a comparison counting as 1 or 0. `mix(a, b, t)` blends colors in Oklab. Object literals in expressions were chosen over a `when` key: a test session wrote that syntax unprompted, and it works for every prop.
- **#54:** derived params, `"g": {"$": "…"}`, are computed before any node draws. Controls, animate and sweeps refuse them with the params to move instead, and reading `g` counts as reading what it derives from.
- **#43:** every number and point in a relation takes an expression. Node ids stay literal, because they fix the order nodes are placed in.
- **#9:** `@mem[pc]`, with fractional indices gliding between items.
- **#42:** `@code.line(pt)`, through a new component field `indexed`; Code `cursor`.

On merge:

- Conflicts with staged structures in `evaluate.ts` (the hoisted component lookup) and with audio in `mark.ts` (imports) were resolved by keeping both sides.
- Two beat-shape tests sharing a scaffold were split back apart.
- 545 unit tests passed, and a film of the program-counter example on the merged tree shows the pointer and the cursor moving.

Memory strip component for #9: not built (a Row of captioned Boxes covers it).

### Outlines, connectors and leaders merged (2026-12-06)

Merged `0a88d53`:

- **#65:** a Connector to a closed drawn shape ends on its outline and follows it as params reshape it. Only a node's body counts, shapes at least half its size; text, anchors and declared parts keep box ends. `edge(@node, point | degrees)` gives the outline point for Arrows.
- **#56:** keyed elements are measured on their real paths in scene space, so they're right under rotation and pivots.
- **#17:** Callouts stand off the drawn ink, keep off neighbors such as sliders, nudge leader starts and choose sides to stay clear. A new lint warns on leaders that cross, run through, or skim along parts.
- **#18:** automatic Connector routes try the other L, then going around.

The replay found 22 new leader warnings in 8 beats; the agent looked at each and judged them real. 15 pictures changed, all for the better. I looked at the narcissism shell's arrows across its slider and the dog's Callouts.

On merge, the expressions branch had replaced separate parameters with one expression environment (`exprEnv`), while this branch had threaded `edge` through as a parameter. The environment now carries `edge`, built on this branch's ink cache. 569 unit tests passed.

### Check gaps, halos, labeled points and braces merged (2026-12-06)

Merged `fd25e15`:

- **#16, the check now lints the moments a beat shows,** not only its errors between steps:
  - every state the narration rests on for at least 0.7 s, named by its words. 0.7 s is a judgment from the replay: 6502 tokens pausing on cells rest under 0.6 s and are motion, while the Gaul siege ring rests 0.74 s and was a real defect;
  - nodes sampled along their travel, reported only when they run off the frame;
  - a new lint for a drawing at least half hidden under later fills, which names what covers it;
  - focus-dimmed fills are judged at full strength.
- **#63, halos** on text, Dot, Callouts and Dots. The check accepts haloed text over lines beneath it and no wider than the halo.
- **#64, Dots:** labels placed automatically around their points, scored against labels, dots, figure text and lines.
- **#49, Brace** under a keyed TeX term. The player now moves a node with the morph it reads, so a brace follows its term, and an arrow placed against a rewritten formula no longer jumps.

The replay added three warnings, two of them real defects the agent confirmed in the renders; no picture changed. The check is about 30% slower on a heavy beat. I looked at the map with haloed names and auto-placed towns, and at the brace following its term through a morph. 591 unit tests passed.

### Graph layout and layout gaps merged (2026-12-06)

Merged `b57dbb4`:

- **#25, Graph.** A layered layout from items and edges, Sugiyama style:
  - cycles broken, layers by longest path, crossings reduced by barycenter sweeps;
  - positions by exact weighted least squares; edges as S-curves, labels placed clear;
  - edges are keyed parts (`cfg.bb1->bb3`), and arrive with their later end.

  A Code node can be a graph node, so control-flow graphs read like the real thing.

- **#60:** `"into"` adds to a layout in one step, including a level of a Tiers.
- **#76:** Grid `row`/`col` parts.
- **#15:** beside `with` a part.
- **#48:** `fit`. Spreading items to fill the room is left open.
- **#70:** a Notes column beside a figure.
- **#74:** Tiers.
- **#71:** a scene title carried across cuts.

One decision beyond the issues: a component's `structure` props (a layout's items, a graph's edges) switch at once during a blend, after defaults are filled in. So a reflowing layout draws where its items are, instead of morphing its frame behind them.

The agent rebased twice: once over expressions, where `with` and `fit` take no expressions because names fix the placement order and `fit` has no value, and once onto the WebKit fix. On merge, only guide text conflicted, with check-gaps' new sections; both are kept. 644 unit tests passed.

### People, bubbles, icons, images and dimensions merged (2026-12-06)

Merged `8e69b34`, with a new "figures" guide:

- **#58, Person and Dog.**
  - Person is a rig with named joints, 11 poses and 11 moods, its feet always on the ground and its box fixed.
  - Dog is driven by unease, alert and pant, with wag and lick counts and legs placed by inverse kinematics.
- **#59, Bubble:** speech or thought, its tail aimed at a part, following the speaker.
- **#2, Icon:** 51 icons in Box's style, with `level` and `accent`.
- **#61, Image:**
  - **Sources:** `vizmode image <file>`, which the person runs, or an https URL in a beat. Claude can never name a local file, so it can't pull the person's files into an export.
  - **Limits:** formats are checked by signature (PNG, JPEG, GIF, WebP), capped at 8 MB and 40 MP.
  - **Safety:** private addresses are refused inside the DNS lookup, redirects are re-checked, and the fetcher is a Host capability.
  - **Storage:** pictures are session assets keyed by hash, and engine jobs carry only keys.
- **#57, Dimension:** slashes at the ends, its label upright at any angle.

A new element flag, `trueColor`, keeps figures' and pictures' own colors in the light theme, where the viewer had turned light skin tan and dark eyes white.

The agent also fixed a real defect elsewhere: film and sweep sheets reused clip ids across tiles, so every tile after the first was clipped by the first tile's outlines. It left one open: a node added `beside` another jumps about 2 units sideways for one frame while entering (reproduced with plain Boxes).

On merge, the image table was threaded through the check's new resting-state and sample settles, and guide sections were kept on both sides. 696 unit tests passed. I looked at the couple in the light viewer and the how-to icons film.

### Motion merged (2026-12-06)

Merged `bc58998`, after three rebases as other work landed:

- **#13:** `back` and `times` on animate. Without `over`, a gesture runs at its own pace, so "flick three times" on one word reads as three flicks.
- **#52:** keyframes, `to: [...]` with one word each.
- **#12:** `along`, riding another node's path in its frame.
- **#35:** clock `rate`, for slow motion and freeze.
- **#14:** keyed parts that come and go (`remove "toilet.brush"`), a leaving part following its node.
- **#8:** a flow carrying a labeled tag, with flows running from the end their route reaches first.
- **#11:** `"style": "roll"`, an odometer roll of the changed characters.
- **#37:** `shake` and `flash` steps.

The check validates the values a swing turns at, every keyframe value, and the parts named by shakes, flashes and removals.

On the final rebase the agent integrated with halos (a halo now rolls with its letter, with a test) and with the check-gaps lints (resting states, travel samples, the `passing()` filter). The replay was identical and all 151 end pictures matched. The re-filmed example matched its earlier rounds, with one new warning, a real one: a ball passing behind an anvil. I looked at the slow-motion, keyframe and composition films. 739 unit tests passed.

Not built: #8's `then` sugar, a marker that draws its trail, automatic emphasis on every changed label.

### Interaction merged (2026-12-06)

Merged `df96572`:

- **#73:** a param can `relax` toward a value at a rate. The player drains it on playback time, as it counts clocks, so a film or video shows the leak with no one clicking.
  - A user's value drains from when it was set and stops while paused.
  - Any node can take a `click` that adds to, sets, toggles or restarts a param. A click acts on pointer-down and never reaches play/pause, and the readout collapses runs of clicks.
- **#36:** a `Button` restarts a clock, for a moment that plays once per press, and draws its own press.
- **#53:** Slider `stops`, with ticks and names, snapping, Page Up/Down, and the stop's name in `aria-valuetext`.

Merging with motion: a clock now has both a `rate` and the user's restart, and `Player.timed()` combines drained levels with rate-summed clocks.

**The failing browser test.** One in-chat test failed after the merge and passed on either branch alone: it read the slider's value right after the click's message reached the host, before the next frame drew it. I timed `Player.frame` over three real stories with and without motion (2.5/2.9, 7.0/7.0, 2.2/1.9 ms per frame, load around 60). There was no slowdown, so the test was racy; it now waits for the value. 749 unit tests passed.

### Effects merged (2026-12-06)

Merged `bb45c7f`:

- **#31:** `blur`, `glow` and `blend: "screen"`.
  - **Glow:** a wide and a near blur averaged, less the drawing, added back, so a pixel shows the brighter of the drawing and its glow. Two earlier versions failed when filmed: a hard edge on a ribbon fading to clear, and a dark seam along a line.
  - **Blends:** "add" is refused, because resvg 2.6.2 cannot draw `plus-lighter`. In the light theme, "screen" becomes "multiply".
- **#32:** `linear()`, `radial()` and `along()` gradients, in their element's coordinates. "transparent" takes its neighbor's color.
- **#33:** `trail()`/`echoes()` and a `Trail` node. A trail cannot follow another node's anchor, because a component cannot evaluate another node at an earlier time.
- **#34/#1:** `particles()` and a `Particles` node with 14 kinds.
  - Every particle is in closed form from its seed and `t`, timed by the words a param is animated over; a burst is gone by t = 1.
  - `to`, `path` and `swirl` steer them, and `Pour` makes a stream with a splash.
- **#3:** `Liquid` fills a shape to a level, and `Heap` piles pieces.

One writer (`scene/src/effects.ts`) draws effect marks for server pictures, films, video and the viewer.

**Checks:**

- **Parity:** Chrome, WebKit and resvg agree to 0.12–0.17 levels on average.
- **Hosted engine:** byte-identical SVG.
- **Replay:** all 170 beats have the same verdicts and pixel-identical ends.
- **Cost:** with effects on, a viewer frame takes up to about 30 ms in headless Chrome, almost all of it Chrome painting the filters.

**On merge:** the component registry kept both sides, and the branch's `cli.ts` mode flip to 644 was undone (main keeps it executable). 782 unit tests passed.

The export test both effects and interaction called flaky was fixed earlier, by waiting for speech. It passed 12 of 12 runs on main.

### Documents and code merged (2026-12-06)

Merged `6f9d82a`, a clean merge onto `a65b422`:

- **#41 Spans:** lifetimes and live ranges as bars in columns beside a Code node.
  - Bars read their rows from the Code node's line parts, so they follow it when it is placed, scaled or scrolled.
  - Ends may be expressions or fractions, so a toggle shortens a loan smoothly.
  - A column is a part, named by its label when the label is an identifier.
- **#68 Page:**
  - **Contents:** real text, stand-in lines, or stand-in sentences.
  - **Parts:** paragraphs, topic sentences, sentences and lines.
  - **Marks:** phrase emphasis (highlight, underline, box, strike, squiggle), plus `skim`, which fades all but the topic sentences.
  - **Fit with Notes:** sentence bands keep Notes' leaders clear of the text.
- **#69 Funnel:** funnel, hourglass and pyramid layouts, with an outline wide enough that every item clears it, and side labels with brackets.
- **#23 Table:** header, rows, columns and cells as parts; numbers align right; the widest columns wrap first to fit.
- **#23 Module:** ports on a box.
  - **What counts as a port:** any part straddling one side of its node's box, so other components can make ports the same way.
  - **Connectors** meet ports head on.
  - **Graph** edges may name ports (`"api.sql->db.sql"`). Layering ignores port positions, so some topologies cross: two replicas each feeding a database and a queue must.

Replay: identical verdicts and byte-identical end pictures. One older session defined its own `Page` component, and it still replays, because a session's own components override standard ones.

I looked at the borrow-checker spans swept over the toggle, the abstract with Notes and a highlighted result, and the module graph in both themes. 815 unit tests passed.

### Plots, maps and music merged (2026-12-06)

Merged `72a4795` and `e428aa1`:

- **#45, Plot:**
  - **New curve kinds:** curves in t, data series, and step functions (formula jumps found by bisection, so `primepi` rises exactly at each prime).
  - **Log axes:** ticks at powers of ten labeled 10⁴.
  - **Number theory:** `zeta` takes a complex point and agrees with mpmath to 3e-12 up to t = 100, alongside `primepi`, `psi`, `mangoldt`, `isprime` and `li`.
- **#44, shaded regions:** strips, bands, and regions above, below or between formulas or series. A faint fill with no edge now counts as a wash, not a box text can overflow.
- **#62, Map:**
  - **Data:** Natural Earth 1:50m land, lakes and rivers (public domain), simplified to about 5 km: 133 KB, 79 KB gzipped.
  - **Contents:** keyed territories to recolor and focus, and places as anchors that Dots labels.
  - **Labels:** a territory's name takes the nearest clear spot around its middle.
- **#75, music:** Keyboard, Staff (both clefs, ledger lines, accidentals, chords), PitchClock (steps, fifths) and NumberLine (gaps in cents or ratios). A `play` step's pulse swells only the keys or heads that sound.

**Sent back once.** Its screenshots showed a map with tribe names colliding, interval labels cut off by the frame, and a title nearly invisible in light. The review also found two lint gaps:

- **Unreported overlap:** the text lint reported each pair of nodes once, for whichever fault came first, so a town crowding a tribe's name hid another town overlapping a second name. It now looks for every overlap before any crowding.
- **A too-small edge fix:** the edge warning gave only half a label's height to move by, which led straight into the captions. It now names the text it cuts and the whole distance to clear the captions.

The faint title was the example's own focus dimming it; a title takes `"fixed": true`.

**Replay:** no verdict or picture changed. Three warnings changed wording.

I looked at zeta along the critical line, the C major scale on the circle of fifths, and the fixed Gaul map and staff in light. 882 unit tests passed.

### Depth and 3D merged (2026-12-06)

Merged `b18392a`:

- **#50, Mesh:** faces in 3D, ordered by a binary space partition built once in world space and cached, so orbiting only reorders.
  - **Cut faces:** faces that interpenetrate are cut, and a cut face keeps its key, with its pieces beneath it (`f3/~1`), so a focus on `node.f3` reaches them all at every angle.
  - **Faces and shading:** faces are two-sided, shaded flat or smooth from a light that rides with the camera, and may be given by formulas in u and v. Several surfaces in one Mesh make interlocking solids exact.
  - **Closed solids:** detected, with the faces turned away culled.
  - **Colors:** mesh colors are `trueColor`, since the light theme's flip of neutral colors would turn shading inside out.
- **#26, depth across nodes:** an opt-in `"space"` on nodes, whose marks merge by depth while each node keeps its own order. It is explicit because sorting nodes together implicitly would change existing sessions. Across nodes, depth is per piece, so solids that pass through each other belong in one Mesh.
- **#19, Strands and Belt:**
  - **Strands:** a strand under another is cut, not painted over, so crossings work over anything, and stay right as a 3D knot is orbited.
  - **Belt:** wraps pulleys on their tangent lines from one `turn`, each pulley turning as far as the belt moves across its rim, with crossed belts and idlers.

**Two viewer costs fixed:**

- color parsing per frame, now cached;
- gradient marks rebuilt every frame, now kept in place.

**Performance:** 7–37 ms per orbit step for 300–800 faces in Chrome.

**One defect reported, not fixed in the branch:** `controls.ts` reads `getBoundingClientRect` every frame after the renderer sets attributes, forcing a layout per frame (130–250 ms over a 120-step orbit) in every scene.

**Results:**

- **Replay:** identical.
- **What I looked at:** the linked rings in both themes before and after orbiting, the belts' film, and the session's own origami crane, which Mesh fixes from behind (a flap had shown through at k = 10.5).
- **Tests:** 913 unit tests passed.

### Drill-down, counterfactuals, Dial and fill merged (2026-12-06)

Merged `c146f1a`:

- **#22, drill-down:** `"transition": {"zoom": "alu"}` dives into a node (or a part) of the scene being left, and `"out": true` plays it backward into a node of the new scene.
  - **The move:** the new scene first draws inside the node's box at the size it has there, then grows to fill the frame while the camera zooms evenly about the one point that stays put. The cut takes 1.8 s.
  - **Identity:** nodes in both scenes hold their place on screen, and one with the box's id morphs into the inside's frame.
  - `scene_film` takes `"cut": true` to film the move.
- **#7, counterfactuals:** a node's `"versions"` draw it side by side once per version.
  - **Params:** each version reads its own params, and everything else moves all versions together.
  - **Layout:** versions are spaced at equal steps so their axes line up.
  - **Parts:** each version is a part (`descent.big`).
- **#20, Dial:** a ring of stages driven by turns, so the param that drives a machine drives its dial. Stages are parts.
- **#48, `fill`:** `{"fill": true}` on a Row or Column widens its gaps until it reaches the captions or the frame's edge. The extra space is a solver variable. `fit` and `fill` now stop 0.08 short of the edge, since a box flush against the captions had its stroke reach under them.

Replay: identical, including films of existing scene cuts.

I looked at the CPU-into-ALU film, the two learning rates in both themes, and the four-stroke dial following its piston.

**Found, not fixed in the branch:** the check samples an animated param partway, but `Warnings.add` keeps only warnings from those samples, so an error that exists only mid-animation passes, and the node vanishes in playback. That breaks "never show a broken state". Fixed next (below).

### Raster, sources, code links and audience merged (2026-12-06)

Merged `1e48f35`, `48ffd51` and `08b36e4`:

- **#21, Raster and Colorbar:** a field `f(x, y)` or a grid of values through viridis, magma or a diverging map, with a Colorbar whose marker can follow a param.
  - **Drawing:** a raster is one mark, its cells encoded as a palette PNG with no zlib, so the viewer, resvg and the hosted engine get the same bytes. Rasters keep their true colors in light.
  - **Square cells:** resvg needs `image-rendering="optimizeSpeed"` and Chrome needs CSS `pixelated`, so each gets its own.
  - **Cost:** a 100×100 field animating costs 2.2 ms a frame in Node, after numeric formulas compile to closures and sampled fields are cached, and 13 kB.
  - **Parity:** Chrome against resvg differs by 0.04–0.05 levels on average.
- **#47, sources and confidence:** story-level `sources`, and `cite` and `confidence` ("verified", "reported", "contested") on lines, nodes and sets, never spoken. They show as a mark after the caption, a badge on a cited node, and a Sources menu in the bar, in the exported page too. Each beat carries the sources as they stood when it was committed, as it carries pictures.
- **#24, links:** `"link"` on any node lays a real anchor over it, opened through the host's `openLink` in an MCP App. Code takes `file` and `repo` and links to the lines shown.
- **#38, audience:**
  - **What it is:** `"story": {"audience": "child"}` lengthens the rests between lines, raises the minimum text size, warns of long lines and enlarges captions.
  - **Voice speed:** it also asks the voice for speed 0.85, but ElevenLabs v4 Turbo, the default model, ignores speed (measured: 4.00 s at 0.7 and 1.2), so on the default voice the slower pace comes from the rests alone.

**Replay:** identical. Hosted parity has 0 engine mismatches.

I looked at the heat field diffusing in both themes, the exported page's Sources menu in light, and the child telling. 1018 unit tests passed.

### Folding and growth merged (2026-12-06)

Merged `43220c1`, after one round of review.

- **#51, Sheet:** a sheet of paper folded the way a diagram gives the folds.
  - **Writing folds:** `line` or `bring` with `side`, `kind` (valley, mountain, reverse), `angle` and `layers` (all, a count, a flap, the stack); folds made together; turns. One `step` param plays the sequence.
  - **Tears refused:** the check refuses folds that would tear the paper, and it found the session's hand-built crane physically torn twice (its kite folds moved one layer of a two-layer flap, and its wing hinge ran through the body).
  - **Bending:** facets bend while a compound step collapses, instead of floating apart.
  - **Diagram mode:** dashed valleys, dash-dotted mountains, and arrows.
  - **The crane:** the 470-line hand-built Crane becomes 47 folds.
- **#55, Stem:** growing plants, with `bend`, `ribbon` and `hairs` helpers measured along length.
  - **Growth:** grows at its tip, as a root does, or as a whole (`"growth": "whole"`), so a shoot's hook stays at the tip.
  - **Hairs:** keep their keys as it grows.

**Sent back once.** The finished crane's layers fanned visibly apart. The cause was a layer gap of 0.4% of the paper, multiplied by packing whole facets above the thickest stack beneath them: the neck was 16 layers over 0.43 units. At 0.1% the neck spans 0.11 and reads as one folded thickness. There is no z-fighting at 2.5× from four angles, and a test pins the gap.

**Results:** I looked at the crane before and after against the hand-built one, its orbit, the waterbomb film and the seedling. Orbiting costs about 2.4 ms a frame. Replay is identical. 1057 unit tests passed.

### Playable music and theory merged (2026-12-06)

Merged `3ebc9b4`:

- **#78, playing by clicking.** A keyboard on screen invites a press, so where the session enables it, clicking a key plays it.
  - **Turning it on:** `"click": {"play": true}` on a Keyboard, PitchClock or Staff makes each key playable, and `{"play": {"notes": […]}}` on any node sounds a chord. Both use the `play` steps' synthesizer.
  - **In the viewer:** a key sounds on pointer-down, holds while pressed, and plays across a mouse sweep. Arrows walk the keys and Enter plays. A press never pauses the story, and the first press unlocks audio.
  - **Dipping:** a key played under a spoken line dips like any music, by the rule that the voice never ducks, so narration stays at one volume.
  - **What Claude hears:** "played C4 E4 G4 on kb".
  - **Sliders:** a Slider's `play` sounds when it lands; `snap` and `readout` are new.
- **#79, music theory.**
  - **A changing `lit` set:** it turns the arc round the clock, matching corners by the least movement. The leaving class fades as the new one lights, through a new component `blends` hook.
  - **Spelling and rings:** `spelling: "circle"` and `"key"`, and inner rings of signatures or minors.
  - **Keys:** `key` and `mode` on all three components, with a Staff key signature (the natural sign drawn as a path), and `scale`, `chord`, `transpose`, `circle` and `signature` in expressions.
  - **Out-of-range pulses:** they light the nearest octave, with a warning.
  - **Naming notes:** `"stagger": "names"` puts each note on its spoken name.
- **#80, Arc:** brackets, arrows and sectors along a ring, from one part to another.

**Replay:** one new warning, on the session that asked: its C major scale runs past its keyboard's range, which is what item 5 is for. All end pictures are identical.

**Verified:**

- I looked at the rebuilt circle of fifths in D major, both circle and keyboard correct, and at the C-to-G change mid-turn.
- The agent clicked keys in real Chrome and heard the right notes.
- 1111 unit tests and 23 browser tests passed.

### Owl report merged: keyframes, cutaways, the check, flows, bubbles (2026-12-06)

Merged `ba9eb04`:

- **#81, keyframes and explode:**
  - **Keyframes:** `keyframes(frames, t, {ease})` blends numbers, points and colors between poses over any object of props, which covers the 21-day Brood case too.
  - **Explode:** a group option, `group({explode})`, takes parts from where they sit to a grid, turning them flat.
- **#82, cutaways:** `cutaway({window, open, …})` clips an inside to a window with a cut rim, opening from its middle.
  - **Leaders into it:** they may cross its window, and any thin line running along the outline of the shape holding their part.
  - **Callouts:** take `open`.
  - **Diving into it:** a zoom into a cutaway goes in through its window, and a part that the next scene has as a node grows into it.
- **#86, the check:**
  - **Version notes:** only for earlier beats that would actually draw differently, compared as SVG at their states and along their changing numbers, as a new engine job.
  - **A contrast check:** WCAG luminance under 1.75 and Oklab distance under 0.15, against another node, at rest, dark theme only. Tuned until it went from 2353 new warnings across the stories to 3, all true.
- **#84:** a flow through a part drawn as open strokes follows the line, and an animate's `"to": "@owl.prov"` is resolved to the nearest point and stored as a number.
- **#85:** Bubble searches beside its speaker, clear of all text on screen.

**Replay:**

- No verdicts changed, and the end pictures are identical.
- Two false positives are gone (a sewing machine's hook ring, the egg's allantois), and one crossing is renamed correctly.
- 19 true contrast warnings on the owl's bones over the gizzard, which is the defect the issue reported.

**Results:** I looked at the cutaway with leaders, the pellet exploding into a skeleton, and the bubble clear of the heading. 1148 unit tests passed.

### The sky, science icons, birds and rodents merged (2026-12-06)

Merged `2ced3c8`:

- **#91, the sky.**
  - **Sun:** brightest in the middle with a corona and glow; `shine` dims it to an ember.
  - **Planet:** a sphere lit from one side, as Earth with real Natural Earth coastlines that spin into night, or as the moon, Mars or plain. `light` is a direction or a node, `elevation` bends the terminator for phases, and `lit` turns it all to night.
  - **Orbit:** a path of its own that `along` rides. It is named apart from #80's Arc, which brackets between parts of a ring.
  - **Facing the sun:** a planet must know where it landed, so a new `ctx.placement()` makes the evaluator lay out once and draw again, as `ctx.zoom` does. Scenes that never ask still evaluate once.
- **#92:** eight icons in the house style. The thermometer has a `level` reading; the factory and reactor take a smoke `level`.
- **#83:** Bird (songbird, owl, hawk; perch, peck, fly; wings, flap, beak, eyes, head, neck; ten plumages) and Rodent (mouse or rat; stand, sit, run; sniff, tail).
  - **Owls** always face the viewer.
  - **Swallowing:** every bird has a keyed `gullet` path, so a rodent riding it is swallowed head first.

**Replay:** identical across 199 beats.

**Known weaknesses:**

- a black bird nearly disappears on the dark ground, as Dog's black coat does;
- resvg's blur steps by one to three levels in one channel on a very large globe.

**Verified:** I looked at the Earth facing the sun around its orbit, the birds, and the icons in light. 1190 unit tests passed.

### Plot data and check gaps merged (2026-12-06)

Merged `f672d16`:

- **#89, Plot:**
  - **`interp`:** as `interp(points, x)` or numpy's `interp(x, xs, ys)`, with `{xLog}`/`{yLog}` so a readout agrees with a log axis as drawn.
  - **Points on curves:** `{"x": …, "on": "curve"}` puts a point on a named curve.
  - **Axes and ticks:** `xAxisAt`/`yAxisAt`, and custom `xTicks`/`yTicks` keyed by value.
  - **Asymptotes:** an off-range asymptote is drawn across an axis break. A general broken axis was not built.
  - **Bars:** on a Plot's axes, log included.
  - **Units:** `convert` and `dual` for units.
- **#90:** a Plot point is a part (`plot.now`). A draggable handle keeps a faint ring and shows a "Drag" hint once.
- **#93, the check:**
  - **Text crossings:** a line entering the ink of two letters counts as crossing text.
  - **Offset neighbors:** side-by-side texts offset vertically are checked for crowding.
  - **Fixed nodes under a moved camera** are taken into scene units.
  - **Sound reports:** a play started by a click no longer reports "without sound" before the browser starts sound, and a turn with no gesture pauses and shows the Play prompt instead of playing silently.

**Replay:** one true warning added, on the circle of fifths ("6♯" and "5♯" read as one run), and one picture changed, an axis label moved clear of a tick.

**Left:** the lint never compares one node's own texts and lines with each other. A Plot's region label running into its own tick number, as in the dark-sun cooling curve I looked at, goes unwarned.

### The egg report merged: computed names refused, show, add/drop, Duct, Layers, Magnifier (2026-12-06)

Merged `16d5aa0`, after one round of review.

- **#94, the bug:** Callouts with computed `labels` drew nothing and passed the check.
  - **The mechanism is general:** every prop through which a component names other nodes (its `nodeProps`, and a layout's `arranges`) is read before expressions are computed. A name that comes out of an expression got no node info and silently drew nothing.
  - **The fix:** the evaluator refuses an expression that may give a name on such a path, reading every branch of its syntax tree, with an error naming the node, prop and step.
- **#95:**
  - **Labels:** per-label `show` on Callouts and Notes (laid out jointly), empty lists, and adding and dropping labels by key in a `set`.
  - **Rotation:** `rotate` as an expression.
  - **The guide:** always draw keyed parts, at opacity 0 while absent.
- **#96, general forms that pass the library rule:**
  - **Duct:** a path with named sections, and `@duct.at(s)`.
  - **Layers:** a concentric cross-section.
  - **Magnifier:** a live lens that copies nodes' marks, enlarged, through a new `lens` hook.
  - **Scale:** labels too narrow for their stage move down on leaders.
- **Two defects fixed along the way:**
  - arrivals broke on computed label fields;
  - leaders to concentric parts warned through every band (a new `encloses`).

**Sent back once.** The rebuilt egg story's labels overlapped, and a leader ran across the Scale.

- The check had warned of the overlap; that was the example's fault.
- It had not warned of the crossing, because leaders were only compared with other Callouts. Now a Callouts leader crossing any component's leader warns.
- The long leader exposed a layout defect: Callouts kept labels off a labeling neighbor's whole box, which spans everything it labels. Now they keep off its words, leaders and elements separately.

**Results:** the replay is identical. I looked at the fixed beat, where every label is clear. 1253 unit tests passed.

### Animal rigs replace Dog, Bird and Rodent; Pour and Heap become modes (2026-12-06)

Merged `9b36eb8` and `151621f`, after one round of review, under PLAN.md's "What belongs in the standard library".

- **Quadruped:** builds any four-legged animal from choices (legs, head, ears, tail, feet, mane, horns, markings, proportions including jaw, muzzle, neck width, boxy, hock, and an udder) and keeps Dog's moods, counts and poses.
- **Avian:** builds any bird (beak, tail, face front or side, tufts, iris, talons, markings, plumage), and every bird keeps the gullet path.
- **No species presets:** a cat, horse, cow, lion, mouse or crow is a set of parameters, taught in the figures guide.
- **The old names:** Dog, Bird, Rodent, Pour and Heap are hidden aliases reproducing their old drawings, verified by golden hashes and by a replay where 396 of 400 files are byte-identical. The 4 that differ are dark animals, which now show on the dark ground.
- **Modes:** Pour became Liquid's stream mode, and Heap Particles' pile mode.
- **Not changed:** Stem, Belt and Sheet stay: a stem that grows, a belt over pulleys and a sheet that folds are forms, each serving unrelated subjects, as the breadth rule asks.

**Sent back once.** Every animal had its tongue out (a stale render, the agent found; a test now covers every build and pose), and the horse and cow read as dogs. New general shape parameters fixed both.

**Next:** the generic Rig (#108) will rebuild these as layers.

**Flagged as possibly too specific:** Timer (overlaps Dial) and Icon's recipe-leaning catalog. 1279 unit tests passed.

## A generic Rig (2026-12-06)

Merged `b2baedb`, closing #108. Rigging is generic: one skeleton poses people, animals, robots and monsters alike, so the rig is the form, and a body plan is a layer on it. A specific animal is a subject, too specific for a standard component.

**The skeleton (`packages/scene/src/skeleton.ts`)** is the one posing engine:

- **Bones:** named, keyed bones with parents, lengths, rest angles, ranges and mirroring.
- **Solving:** the feet settle on the ground, and reach is solved exactly for two bones and iteratively for longer chains.
- **Blending:** pose changes mix joint angles, so limbs swing about their joints instead of morphing.

**`Rig`** dresses bones in shapes. Its body plans are biped, quadruped, winged, and legs with 1–12 pairs, each with poses and a walk gait. `reach`, `stride` and `flap` animate through params.

**The existing figures:**

- **Person** is the biped plan dressed. It gains `reach` and `stride`.
- **Quadruped** moved partly onto the skeleton: its legs use the solver, and it gains reach, stride and amount.
- **Avian** gains `amount` and blended poses only.
- **Dog, Rodent and Bird** stay hidden aliases, with exact golden hashes.
- **Identity checks:** 165 prop sets render as before within 1e-9, and a replayed session's end frames are byte-identical.

**The model-facing text names no species** (a test checks this). The guide's BODIES section teaches a machine arm and a creature of the user's own.

**One behavior change:** a set that changes only Person's pose now swings the limbs.

**Seen in the renders:** a target beyond a limb's reach stops the limb short with no warning. The guide's own example reaches its target. The follow-up is filed: an out-of-reach target should warn the model.

1543 unit tests and the live and raster e2e passed.

## Translucent nodes draw as one picture (2026-12-06)

Merged `d95ea88`. Dimmed figures looked odd, because translucency applied to each part rather than to the figure, and nothing set the opacity of a group of parts, such as an icon's strokes, as a whole.

**The cause:** `evaluate.ts` multiplied a node's opacity, and focus's dim, into every primitive, and both renderers applied it per path. So joints showed through limbs, an Icon's strokes through each other, and a container's opacity reached nothing it held.

**The fix:**

- **Layers on marks:** every mark carries `layers`, the nodes holding it.
- **One grouping plan** (`composite.ts`) for both renderers: each translucent layer is one `<g opacity>`, and single-shape groups are dropped, so solid nodes cost nothing.
- **Layers reach what they hold:** layouts and `within` act as layers.
- **Focus** dims each unlit node as one picture.
- **Transitions** blend layer opacity (`morphLayers`), and fades are whole-node.

**A resvg crash guard:** resvg 2.6.2 crashes on a translucent group nested more than about twice the canvas size from its outer group's corner (the old film crash). `safeGroups` falls back to per-primitive drawing there.

**Results:**

- **Frame time:** within noise in Chrome with 16 to 24 figures. Evaluation costs up to +0.37 ms.
- **No golden image changed.**
- **Chrome and resvg agree** within 0.16% of pixels.

**Follow-up:** #142, a plain grouping node.

**At merge:** live.e2e's captions-across-reload test predated the no-voice rule (captions held on when there's no voice), and it runs with speech off. It now holds sound across a reload and between windows, and checks the held-captions label. Remembering captions off, with a voice, is export.e2e's test.

1765 unit tests and the raster, effects, export, live and opacity e2e passed.

## Figures for stories: #123–#126 (2026-12-06)

Merged `5bce7d9`.

- **#125, grounded poses:**
  - **What's new:** Person kneels, crouches, lies and rides, plus a `tilt` joint.
  - **How it stays grounded:** after placing the feet, the figure is raised until its torso, head and knees sit on the ground line, and a set re-grounds it each frame. That also fixed stand-to-sit sinking through the ground.
  - **Identity:** keys are unchanged, and the layout box stays the standing one.
- **#124, riding and carrying:**
  - **The relation:** `{"on": node}` sets a figure's `seat` on a mount's `saddle`, or on a named anchor such as a Person's `shoulderL`/`shoulderR`. These anchors mirror with facing.
  - **Turning round:** filming showed a facing flip crumpling the mount with the rider jumping off, so Person, Quadruped and Rig now turn in place: they narrow to an edge and widen the other way. Avian still morphs.
  - **The check:** mounted pairs no longer count as hidden under each other, though contrast still applies.
- **#123, small and young figures:** a `scaleWidth` style flag scales strokes with the figure, so a herd at 0.3 is a crisp miniature (Person was as broken; the retired names keep old strokes). Quadruped's `age: "young"` gives a larger head and longer legs.
- **#126, moods by build:** relaxed and happy pant only with paws and no whiskers. Hooves and whiskers close the eyes softly instead.
- **What I checked:**
  - **The pictures:** the poses, riders facing both ways, the herd with a foal, and the moods.
  - **The replay:** 199 end frames byte-identical.
  - **Open:** #98, morphs about pivots, is in flight and was told of the turn-in-place.

## Icons for narrative stories: #128 (2026-12-06)

Merged `19daea4`.

- **The audit:** of 59 icons, 17 were kitchen or cleaning. There were no travel icons, no shelter beyond tent and fort, and people were only person and people. The description was 972 characters, over its 900 budget.
- **What's new:** 34 forms drawn in the set's own style, the repo's own work under MIT: people, places, travel, tools and arms, writing and light, time, living things and land, and a chest.
  - **Readings:** the hourglass, clock, candle, footprints and chest take a `level`.
  - **Finding them:** `ICON_KINDS` lists every icon by kind in the guide, and plurals, capitals and aliases resolve.
- **Identity:** the 59 existing icons are pinned byte for byte, and the replay is identical.
- **Follow-up:** #148 polishes the weakest three (hammer, animal, child).

## Maps that travel, and broadcast forms: #127, #140 (2026-12-07)

Merged `538ff37` and `43e6215`.

- **#127, maps that travel:**
  - **Riding a route:** a Map's lines were already keyed paths that `{"along": "map.leg", "param"}` rides; the guide now says so.
  - **New line options:** `"geodesic"` (great circles) and `"drawn"` (the share shown from the start, which keeps the whole course as an unseen path, so a rider sits at the tip).
  - **Labels hold still:** `keepClear`, an unseen path labels avoid, stops labels jumping as a route draws in.
- **#140, broadcast forms:**
  - **A rundown:** Checklist `"direction": "row"`.
  - **A card:** a new `Card` component (kicker, headline, deck, accent edge, `height` to hold still).
  - **Text that changes:** `"fade"` on a set crossfades changed letters in place.
  - **Markers:** Dot `"ring"` and `"ripple"` (pulsing from a clock param, so no seconds in beats).
  - **The z fix:** marker-over-label warnings now name it.
- **Sent back once:** the Card's roll jumbled all three ranks mid-change (the 1.67 s frame). Now each line rolls only within its own slot, split-flap style: old out by 60%, new in from 40%, staggered top-down. A rank whose wrapping changes crossfades out, then in.
- **Replay:** 199 beats identical, with one intended warning rewording.

## Morphs turn about pivots: #98 (2026-12-07)

Merged `46713d5`.

- **The cause:** each mark's whole matrix was blended on its own, so its origin moved in a straight line while it turned about that origin. Measured mid-morph:
  - a door 0.29 units off its hinge, and a chest lid 0.47;
  - a nested arm folding backward through itself, its forearm turning the short way round 210°;
  - a Person's hand 0.40 off the wrist (the guide's own pose plus mood example);
  - a Rig forearm 0.19 off its elbow.
- **The fix:**
  - **Joint chains:** marks carry a `joint` chain (each placing element's at, rotate, scale and pivot), and a morph moves each element about its own pivot and composes them.
  - **Whole nodes:** the node's own placement turns about its fixed point (`lerpRigid`).
  - **Flat limbs:** for Person and Rig, which draw limbs as flat pieces, a pivot sitting on the same spot of a neighbor at both ends is held there throughout.
- **Composes with turning in place:** turn-in-place and grounding are blends, untouched; a rider turning round films byte-for-byte as before.
- **Cost:** morph frames rise from 0.56 to 0.96 ms for 16 figures, while morphing only.
- **What I checked:**
  - **The film:** the arm swings about a fixed shoulder instead of folding through itself.
  - **The replay:** 199 end frames identical; 6 beats differ mid-transition, invisibly.

## A Bundle holds freely placed nodes as one layer: #142 (2026-12-07)

Merged `95f2211`.

- **The node:** `{"use": "Bundle", "props": {"items": [...]}}` draws nothing and holds its items as one layer. Opacity fades them as one picture, a focus lights them all, remove or carry takes them along, `into` adds, and its box is theirs. (`Group` was taken by the titled frame.)
- **Why `items`, not `within`:** membership is declared on the Bundle because that's one list, and `items` is the word layouts use. Reusing `within` would change its meaning in stored stories.
- **Refused:** a Bundle takes no place, rotate or z. Moving held nodes through it needs a transform others depend on, and the errors say to move what it holds.
- **Two general fixes it needed:**
  - a node held by something fading now fades with it instead of jumping to its end;
  - a wait that would close a cycle between neighbors (two Callouts each with a node placed against it) is dropped, since waiting is only an ordering hint.
- **What I checked:**
  - **The picture:** on the bundled figure, the leaders cover the hand, while the figure faded node by node shows through.
  - **The replay:** 199 beats identical.

## A scale between two poles, and a person's age in years: #150, #151 (2026-12-07)

Both come from one hosted report: a story about traits built its own two-pole scale, and a beat about change from 20 to 45 had to write the age in a tag.

- **#150, Slider `poles`, not a new form:**
  - **Why a prop:** the plan's "extend first". Slider already has the drag, the keys, the stops, snapping and the events that reach the model ("set view -0.2 → 0.6"). A new form would have copied all of it. `Scale` was taken by the stages bar, and a bipolar marker that isn't interactive is the same Slider with its param animated.
  - **What `poles` changes:**
    - the two names hang under the track's ends, wrapped to two lines within their half;
    - each name lights as the thumb leans its way;
    - a neutral tick stands at the middle, and the colored stretch runs from it to the thumb rather than from the left end, which read as "amount";
    - no number shows unless `readout` asks.
  - **`mid`:** moves the tick to a value, `false` removes it (no stretch then), and `true` gives any Slider one.
  - **The model and the reader:** the control carries `poles`, and a screen reader hears "0.6, on a scale from disagree to agree".
  - **The check:** a wrong shape, an empty name and a `mid` outside the range are errors naming the prop. Names too long for half the track even on two lines are warned about once, with the width that fits.
  - **Forms, not subjects:** the guide's example is a rating from disagree to agree; a five-point rating is `stops` and `snap`.
- **#151, Person `age` in years:**
  - **The words stay exact:** `"child"` and `"adult"` draw as before. Years reach the same builds at 7 and from 18 to 30.
  - **Growing up:** a toddler build at 2 and under, the child at 7, the adult at 18, blended between (`aging.ts`).
  - **Aging, each sign a smooth ramp of the years:**
    - gray at the temples from 32: facing the viewer, a radial gradient on the cap, lighter at its sides; turned, two silver streaks back along the side of the head; on curly hair, the side curls salted;
    - the whole head gray from 46, then white from 72;
    - lines from 35: pouches under the eyes, a crease at their corners, folds from nose to mouth, and the forehead as the hairline leaves room;
    - the hairline climbing from 50;
    - a stoop from 58. In profile it is a pose: the back forward, the head back up, the near arm turned back so it hangs straight down, the far one kept along the body, the elbows and knees giving. Facing the viewer a forward bend would read as a sideways lean, so it shows as a shorter neck and back and foreshortened thighs. It is less sitting or kneeling, and none lying down.
  - **Blending:** `age` is one of the props Person blends itself, so a set from 20 to 45 draws every year between. Words blend as their years. Pose and age set together blend together.
  - **No new parts when young:** the new parts (lines, gradients) appear only past 30, so younger figures have no new parts.
- **Changed behavior:** a set between "child" and "adult" now grows the figure through the years between, where it used to morph between two drawings. Only the middle of such a transition changes.
- **What I checked:**
  - **Identity:** hashes of 405 Person prop sets (every pose, facing and hair, with no age, "adult" and "child") and 18 Slider sets, drawing, box, anchors and issues, are identical before and after.
  - **The pictures, light and dark:**
    - the scales at several values, with long and short names;
    - the five ages, front and profile;
    - the 20-to-45 set, filmed and close up.
  - **Changes after looking:**
    - The first temples were separate streaks, which read as stripes on the face in profile; they became the cap's gradient.
    - The long back hair grayed too fast.
    - The crow's feet looked like whiskers; they became a pouch and one crease.
    - In profile, the stoop's arms hung back, so they were brought forward.
    - 45 was too faint to read, so the temples came earlier and wider.
    - Graying curls looked like ear muffs, so they became a graded salt.
  - **Sent back once, on the profile row:**
    - **The defects:**
      - gray brows and dashes floated past the face's edge;
      - gray long hair read as a hood or helmet ringing the head, and the gradient read as a shine across dark hair at 45;
      - at 90 the far arm swung out from the body.
    - **The cause:** the profile hair was always drawn over the face's side. The cap hooked down past the brow, the long hair wrapped under the chin, and curls sat under the near eye. Dark hair hid this, and graying showed it. The forehead lines also ran past the head's edge.
    - **The fix:** turned and graying (weighted by the temples' ramp, so nothing moves facing the viewer or under 32), the cap's face-side end and the face-side curls climb above the brow, and the long hair draws back behind the head. The near brow shortens, the forehead lines are clipped to the head and the eye crease is shorter. Turned, the temples gray as silver streaks rather than a gradient, and gray hair carries a few darker locks so it reads as hair.
    - **The arms:** the near arm turns back against the bend to hang straight down, and the far one stays along the body's front.
    - **The tests:** face marks stay inside the head at every age, facing and hair style; turned long hair stays behind the head with no gradient; stooped arms hang between 6° back and 14° forward.
    - **Not changed:** a young figure in profile keeps its old drawing, dark hook and all, since existing stories must draw as they did.

## Figures drawn flat, outlines an opt-in cartoon line (2026-12-07)

On a story whose figures had `outline` set to lavender and gold, the figures looked like wireframes on an iPad. The lines looked nothing like cartoon outlines and added nothing; where one served a purpose, as on a cat's hips, a subtle step of color serves it better.

Every part of every Person, Quadruped, Avian and Rig had been stroked with a uniform line: the fill's hue darkened, or a pale rim on a dark animal. The decision (the coordinator's): no outlines by default; parts separate by tone, as flat vector illustration separates them.

- **Tones (`anatomy.ts`, `tonesOf`):** each fill gives three, in Oklab. The body is the color as given; near parts are a step lighter and a little warmer (+0.05 L); far parts a step darker and a little cooler (−0.08 L).
  - **Person:** the near arm and hand lit over the torso, the far arm, leg and foot in shade, the neck in the head's shade, hair hanging behind the head in shade. The far leg is now drawn behind the near one in profile; with one color for both, the old order never showed.
  - **Quadruped:** near legs and the haunch lit (the cat's hips are now a lighter shape, not a ring), far legs and ears in shade.
  - **Avian:** near wing lit, far wing in shade; wing bars a darker tone of the wing.
  - **Rig:** a layer above the body lit, one below it or named "far" in shade.
- **Dark figures on the dark ground:** a fill too dark for its shade to clear #191919 is lifted until the shade sits at 0.29 L, with a larger light step and a smaller shade step, so the body still reads as black on white (a black coat goes from 0.33 to 0.35). A black coat, a dark bird, dark hair and a dark Rig's broad bones are lit along their top (`litBand`): the part drawn again inside itself in its light tone, then in its own tone a little lower, leaving a band of light along the top. The lit side measures over 2:1 against #191919.
- **Light figures on white:** a fill too light for its light step is lowered to a ceiling of 0.91 L, with a small light step and a larger shade step, so a white coat's far legs measure over 1.75:1 against white.
- **`outline` stays, as an opt-in cartoon line (`silhouette`, `painted`):** every solid part copied, widened by 0.042 all round and filled in the outline's color, as one group under the figure, so the heavy line shows only round the whole silhouette; parts inside take a thin 0.016 line where they cross. Lit bands are left out under an outline, which sets the figure off instead. The guides tell the model to leave it off unless one figure must stand off a busy picture.
- **Faces** keep their drawn features: eyes, brows, the mouth, the lines of age, an owl's disc, a crow's eye ring.
- **One geometry change, seen in the renders:** in profile, curly hair's face-side curl sat over the eye. Outlined and dark, it read as a curl; flat and lifted, it read as a patch. The face-side curls now always climb at least three quarters of the way they climb when gray.
- **Identity:** a script drew 1958 prop sets with main and with the branch (every pose, facing, hair and age of Person, six builds of Quadruped in five poses, five birds in three poses, the four Rig plans, each with and without an outline). Every key both draw has the same path and matrix, except those curls. Keys gone: the limbs' `…Edge` rims and Rig's `edges` groups, drawn now only under an outline. Keys added: `silhouette/…` under an outline, and `…Light/<part>/light|rest` for the lit bands, nested under the part's name so focus and pulse take them with it.
- **The retired Dog, Bird and Rodent** draw as their forms do, so they are flat too; their golden hashes and the dressed plans' were recomputed.
- **The contrast check:** a figure's dark shoes on a slate wall are now named, where their darker rim once carried them. Its clothes and limbs are not.
- **Tests:** `flat.test.ts` covers figures having no outline by default, `outline` opting in with its silhouette line more than twice the inside one, near parts lighter and far parts darker than the body, dark figures' lit sides at 2:1 or more on #191919, and a white coat's far side on white. The rimming tests became tone tests.
- **Looked at:** before and after, dark and light grounds: people from 8 to 90, front and profile, every hair style, five skin tones, sitting, lying, kneeling, thinking, a crowd of overlapping people; a dog, a black cat, a horse, a cow, a lion, a mouse, a cat walking in profile; a crow, an owl, a hawk with spread wings; a night scene with a moon, houses, a tree and a black cat; outlined figures; the Rig plans.
  - **Changes after looking:** near hands lit, so a hand at the chin shows on the face. The black coat and crow lifted less, with a bigger light step, after the first lift made them gray on white. White figures lowered further after a white dog's legs vanished on white. Dark hair given a band along its crown.

## A figure's outline keeps one weight at any size: `pen` (2026-12-07)

After the flat figures shipped, outlines looked thin and reasonable on the contact sheet of every animal and figure, and hideously thick in sample scenes and stories. What the designs showed was not what stories drew.

- **The cause, from the code:** figures set `scaleWidth: true` on their root group. `flatten.ts` multiplies each stroke by its drawing's own scale, and `evaluate.ts` multiplies it again by the node's placed scale (`t.s`). Every line in a figure was therefore in the figure's units. My contact sheets drew figures at scale 0.6 to 1.1, where a person is about 2 to 3.5 units tall. Stories draw a person 5 to 7 units tall (scale 1.6 to 2.2) and a cat at scale 2.3 to 3, so the 0.042 outline band grew to between 0.1 and 0.13.
- **The mechanism, general:** a new style property, `pen`: a width in frame units added to a stroke's own, which no scale widens.
  - `flatten` writes `width × scale + pen` and keeps `pen` on the mark; placement scales only the width's other part.
  - A stroke can be all pen (`width: 0, pen: …`), or a form with a pen line round it (a limb's thickness plus the outline's).
  - It is an element option like `scaleWidth`, so a component of the model's own can draw an outline that holds its weight when enlarged; the figures guide says so.
- **Drawn with a pen now:**
  - the outline's silhouette band (0.042 outside) and its thin lines inside (0.016), on Person, Quadruped, Avian and Rig;
  - whiskers;
  - the wing bars;
  - the strands of a hair tail.
- **Still scaled with the figure, by intent:**
  - forms: limbs, the light bands along a dark back, which are shapes and not lines;
  - the face: eyes, brows, the mouth, the lines of age, a crow's eye ring;
  - an owl's disc rim and its breast chevrons, which read as its ruff and markings.
- **Looked at, on the dark night ground, before and after:**
  - a person 3, 5 and 7 units tall with an outline in lavender and in gold, as the iPad story had;
  - a black cat at scales 1.2, 2.3 and 3;
  - a crow;
  - an unoutlined old person, cat, owl and crow at story size.

  At 3 units tall the two are the same. At 5 and 7 the outline is the weight the contact sheets showed. Whiskers and wing bars stay hairlines.

- **Drawn small, the pen thins (change of plan, from what the first sheets showed):** a constant pen at scale 0.3, a herd, haloed an outlined figure, its line heavy against its small body. So a pen keeps its weight at node scale 1 and above and scales with the node below it (`pen × min(1, scale)`): a figure never wears a heavier line than it was designed with. Below 1 the figures draw exactly as before the pen; the tiny sheet matches main.
- **Tests:**
  - an outline's silhouette and inside lines measure the same in the frame at node scales 1, 2 and 4, on every figure, and in proportion at 0.5 and 0.3, while a limb doubles at scale 2;
  - whiskers and wing bars measure the same at scales 1 and 3;
  - an element's pen adds to a scaled width, is never widened, and thins with a node drawn at half its size.
  - Golden hashes were recomputed where whiskers, wing bars or tail strands are drawn.

## A distant lens, and labels that hold their side while a clock runs: #166, #167 (2026-12-08)

Two hosted reports. "From hen to egg to chick" (#166): a Magnifier far from a moving egg swung its two lines across the whole scene, through the tract's labels, and the Callouts in the lens warned that their leaders ran through the enlarged wall. "Keeping Hot Tub Water Healthy" (#167): a label with `"side": "auto"` flapped from side to side as dots a clock carried passed it.

**Reproduced first.** A Duct tract, an egg riding it, a lens at zoom 6 far to the right, Callouts on the tract and on the lens: the check warned of both lines crossing labels and of the lens's leader "runs along the edge of zoom.tract". A tub whose eight dots a clock carries past its filter, labeled "auto": the sweep showed the label above at t = 2.8 and right elsewhere, and the film flapped at 5.75, 7.00 and 8.00 s.

**#166, the Magnifier:**

- **`lines`:** `"full"` (the default, unchanged), `"stub"` (each line leaves the ring toward the lens for half the lens's radius, so it points the way), or `"none"`. Keys stay `line1` and `line2`, so a set from full to stub shortens them.
- **The lens's background is open** to a label on what the lens shows: copies a magnifier draws are marked `enlarged` (`Mark`, `InkMark`), and both the Callouts layout and the leader lint pass over the enlarged marks of the node a label points into, as they pass over its own part. No prop: a label in a lens always has to cross what surrounds its part to get out.
- **A false warning found on the way:** with the lines gone, the check still said a line of the lens ran through the lens label's text. The enlarged wall is 4.2 wide, and the crossings lint padded its centerline samples by half that, past the lens's clip. A clipped stroke now reaches text only where the text's nearest point lies inside the clip.
- **The check names the cure:** a magnifier line through text says `give it "lines": "stub" … or "none", or move the lens`.

**#167, the rule chosen: an "auto" side is chosen from what holds still, and held while the clocks run.**

- **Why not hysteresis:** it needs the frames before, and a VizMode picture is a function of its moment alone. A scrub, a frame at a word, a film, a video and each Desktop view draw moments independently, so a side with memory would differ between scrubbing to a moment and playing to it.
- **Why not once per beat:** the evaluator has no beat in hand, and a slider, an animate or a set that moves the part should still move the label ("labels come and go with a slider"). What must not move it is only the clocks' counting.
- **Why not simply ignore clock-moved nodes:** the dots are drawn by the same component as the tub's walls. Ignoring the node would drop the walls too. What a clock moves can only be told mark by mark.
- **How (`RenderContext.steady`, `ComponentSpec.steady`):** a component that declares `steady` passes a choice through `ctx.steady(key, choose)`. In a scene with a clock, the evaluator draws two still pictures, the clocks at their starting readings and 0.7071 s later. In the first, `inkOf` marks each mark the second draws elsewhere, or not at all, as `moving`, and the choice is made there with those marks left out. Every other picture keeps it. Callouts choose an "auto" side this way, keyed `side/<label>`. The side depends on everything but the clocks.
- **Cost:** the still pictures are kept per library by the scene and its other params (32 kept), so a scene at rest while a clock runs draws them once. A frame caught mid-change, or a slider being dragged, draws them each frame, only in scenes with both a clock and Callouts. Measured on the tub: 0.54 ms a frame unheld, 0.53 held with only the clock running, 0.82 while a slider moves.
- **Left live, by intent:** where the leader leaves its part. At t = 2.8 a dot sits on the level leader and it steps to a slant for a moment. Holding it too would draw leaders through moving dots, which the leader lint would then report at those readings.
- **The check:** `scene_check` with a sweep that varies a clock now reads each label's side in each picture (`labelSides`, from where its words lie from its leader's end). It warns of a label that stands on different sides in pictures differing only in their clocks: `its label "filter" stands on the right at t = 0, above at t = 2.8, so as the clock runs it would jump from side to side; give it a "side"`. With the hold it should not fire; I confirmed by hand that the tub sweep fires it with `steady` turned off. It guards what the hold might miss.

**Tests:** the tub keeps one side over 64 readings; a dot on the leader's way at 2.8 does not move it; a block that stays does, at every reading; a slider still moves it; `labelSides` reads explicit sides; stubs leave the ring where full lines do, the same way, half the radius long; `"none"` draws no lines; the egg scene's lens label gives no warning naming the lens; full lines through labels name `"lines": "stub"`, and stubs clear them; the session check of the tub over a clock sweep has no jump warning; the jump warning's grouping by non-clock values.

**Looked at:** films and sweeps of both, before and after (the report lists the paths). After: the tub's label stays right through every frame; the stub lens's lines are short ticks toward the lens and cross nothing.

## A sequence diagram: #164 (2026-12-08)

From a hosted report on a session that built about 23 stories on one program's internals: "A built-in sequence diagram (two or more lifelines, messages revealed in order) would cover a lot of protocol explanations… I had to write one." The maintainer took it off probation the same day: a sequence diagram is a form, not a subject.

**The breadth rule, met by three unrelated subjects,** each built as a real short story with the CLI and looked at in films and frames, desktop and phone width, light and dark:

- **A software protocol:** signing in through an authorization server (browser, app, authorization server, API), three beats, eleven rows, the later beats adding rows.
- **A biological signaling cascade:** a hormone's signal relayed to the nucleus (hormone, receptor, G protein, cAMP, kinase A, nucleus): asynchronous signals, a busy receptor from binding to letting go, a loop "while bound", a self-message.
- **A human exchange:** a restaurant order whose ticket is lost and sent again (diner, waiter, kitchen): a lost message, a note over one lifeline, an `opt` group, nested busy bars, icons over the heads.

**The form (`Sequence`, sequence.ts):**

- **Lifelines:** a head (a label in a tinted box, an optional icon over it) over a dashed line. Given as strings or `{label, name, icon, color}`; messages name them by name or label. Each takes its own hue unless `color` sets one for all.
- **Messages:** one row each, read down. `kind`: `call` (the default: solid, filled head), `async` (open head), `reply` (dashed, open head) and `lost` (stops 62% of the way at a red x). `from` and `to` alike loop back to the same lifeline, its label beside the loop.
- **Busy bars:** a call starts a bar on its receiver, ended by the first reply from it back to the caller (a stack, so nested calls nest); unanswered, it runs on down. `activate` turns one off, or on for an `async`. A bar inside another stands over by 0.09. Arrows end at the edge of the bar, not the line.
- **Notes** are rows too: `{"note", "over": a lifeline or a list}`, a folded-corner box over one lifeline or across several. A note across several wraps to the room they give it.
- **Groups:** `{"kind": "loop" | "alt" | "opt" | …, "label", "from", "to", "else": [{"at", "label"}]}` frames rows by key: a tab with its kind, the condition in brackets, dashed dividers for branches. Groups nest; overlapping without nesting is refused.
- **`numbers`** prefixes the messages' labels 1., 2., …; **`rows`** holds room for that many rows (below).

**Identity and step reveal.**

- **Keys:** the lifelines sit in a group keyed `lifelines`, each keyed by name. Each row is a group keyed by its own `key`, or m1, m2, … for messages and n1, … for notes, counted apart, so appending never renumbers. A message's group holds its shaft, head, label and the bar it starts, so `{"focus": "s.m2"}` lights a call and the work it sets going, and a `flow` along `s.m2` travels its shaft. A group's frame is keyed by the group (g1, …) inside its first row's group, so it arrives with that row.
- **Arrivals** are `lifelines`, then each row: a step that adds the diagram takes a word for the lifelines and one per row, and a set that adds rows takes a word per new row. Rows already there keep their keys and only move.
- **A list edit keyed messages by their `to`.** `{"messages": {"add": [...]}}` would have put a new message in place of an older one to the same lifeline, since `itemKey` keys an item by its `to`, as labels are. A new optional hook, `itemKeys(props, prop)`, lets a component say how it keys a list's items, and `editList` uses it; Sequence keys messages by place, groups g1, … and lifelines by name. `itemKeys` joins the manifest's hooks, so a hosted fold asks the engine as it does for `arrivals`. A drop naming a key no item has now says "none of its items has a key" rather than "it is empty" when the list isn't empty.

**Layout, with no coordinates.**

- **Across:** neighbors stand at least 1.5 apart and clear of each other's heads. Each row then asks for room: a message's label plus margins and a bar across the lifelines it spans, a lost message's label over the 62% it draws, a self-message's loop and label before the next lifeline, a note's half width each side of its lifeline, a group's tab and condition. Narrow spans are served first, and a wide span's deficit is shared over its gaps.
- **Too wide:** labels wrap narrower, 18% at a time, down to 2.5 times the text size. Past that it warns, naming the widest row: `it needs … across, more than the 15.5 the frame has, even with its labels wrapped; its widest row is the label "…" of messages[i], from "…" to "…"`.
- **Down:** rows are evenly spaced (one-line rows alike), a wrapped label growing only its row. Groups add a header band above their first row and a foot below their last. Over 7.4 tall, the rows close up toward 0.1 apart.
- **Labels off bars:** a label whose arrow passes a lifeline busy at that row moves along the arrow to the clear stretch nearest its middle. Where none holds it, it warns by row: `the label "…" sits on the busy bar of "B", which its arrow from "A" to "C" passes, and no clear stretch of the arrow holds it`. A group's tab moves left of a bar running through the frame's top, and conditions start clear of bars.
- **Errors name the prop and the row:** an unknown lifeline (with a suggestion and the list), a row or group key unknown or used twice, a group running backward, a branch outside its group, overlapping groups, a lost message to itself.

**What the films changed.**

- **Fit rescaled every set.** The first restaurant film, placed with `{"fit": true}` under a title, rescaled the whole diagram at each set that added rows, so old rows slid while new ones arrived at their end places, and crossed mid-change. Card's `height` holds a panel still; `rows` does the same here, holding the room for that many one-line rows from the start, so fit sizes it once. The guide says to place it by its top and give `rows`.
- **It slid sideways too.** A self-message's label past the last lifeline widened the box and re-centered everything. The drawing is now centered on its lifelines' middle, with bounds symmetric about it (falling back to its own box's middle where that would not fit the width). In the refilmed beat, nothing already drawn moves as rows arrive.
- **The too-tall warning was dropped.** The component can't see its place, so it warned even when `fit` had shrunk it into the room; the framing check already reports a real overflow.
- **Open heads were drawn from a barb.** The short-arrow lint reads a head's first point as its tip, and so warned of a self-message to itself. Open heads are now drawn from the tip, and loops are 0.34 tall.
- **The tab covered a bar.** The `opt` tab hid the waiter's bar until it moved clear.
- **Lifelines ran through labels** (the coordinator, on the frames): App's through "log in and consent", the authorization server's through "request + token" and "your data". The labels had a `halo`, but a halo rings only the letters, so the dashed line still showed between them. Each message label, self-message label, group condition and branch condition now sits on a knockout, a rect filled `"background"` with no stroke, keyed `knockout` in its row, as a Magnifier's face paints out what lies under it. It arrives with its label, so a lifeline runs unbroken until the row comes. Notes needed none: their boxes are filled. Conditions keep 0.08 from a bar, more than the knockout's 0.05 reach.

**Breadth, as seen:** all three read without hand placement. The protocol is the densest (eleven rows), the cascade the widest (six lifelines, mostly asynchronous), the restaurant the richest in kinds. About ten rows fit under a title at the default size.

**Tests (sequence.test.ts, 16):**

- **Layout:** order and keys; spacing from label widths, across a lifeline in between too; even rows; a wrapped row growing alone.
- **Kinds and parts:** every kind's marks; bars from call to reply, unanswered and nested; notes over one and across; nested groups with a branch, the tab off the bar; a label moved off a bar, and the warning when it can't be; each label's knockout, holding its words, drawn over the lifelines.
- **Reveal and identity:** the stagger items of an add; a later beat's list edit keeps every mark key and, with `rows`, moves nothing already there; a drop and an in-place replace by key.
- **Words for the model:** the errors and warnings, word for word or by pattern; numbering.
- **Description and guide:** the description is 833 characters, within the 900 budget. The diagrams guide gains WHO SENDS WHAT TO WHOM, and the manual's core names the Sequence. Neither names a subject: the examples are a sender, a relay and a far end.

## Standard components, from thirteen hosted stories (2026-12-08)

Thirteen Claude agents each built a ten-beat expert story on the hosted service; their reports on the standard components came as one brief. Branch `components-1208`, from main at 8059a7c. Each item was reproduced in a frame in a scratch `VIZMODE_HOME` and looked at before and after; the frames are in the session's scratchpad, `components-1208/`.

**axes() and Plot (2 agents).**

- **Ticks carry their numbers by default.** `numbers` was false by default in both. Decided: on, with `numbers: false` for bare ticks. A tick with no number can't be read, and every Plot in the 43 sessions on disk that gave a step also set `numbers: true`, so the default was the exception everyone overrode. A function graph that wants bare ticks, as a sketch does, says so.
- **The x label ran into the end tick's number** ("10time (s)", "3x"): axes() set the label just past the arrow's tip, where the number of a tick at the axis's end also reaches. Plot measured and pushed the label on past it, 0.12 off, where the two still read as one phrase; axes() did nothing. Now both move it, and never into the data: on an axis along the plot's foot, under the row of numbers, ending at the tip; on an axis across the middle, on past the number, an em (0.32) clear, out of the plot. axes() has no shaper, so it judges numbers' widths from their characters (0.62 em each); Plot measures afterward and moves the label the same way where the rough judgment missed. A y label whose numbers stand on its right (`yAxisAt: "right"`) takes the left.
- **The x axis at y = 0 when the range holds 0: kept.** It is the convention of a graph of a function, it marks where values change sign, and every existing plot whose range crosses zero draws it there. A chart of data wants it along the foot, which `xAxisAt: "bottom"` has always done in both Plot and axes(). The reports came from component authors, and the helper's line in the components guide didn't name `xAxisAt`; it now does, saying which convention each serves.

**Checklist (2).** A finished list was all gray but its checks: steps done were set in `gray`, dimmer than the steps to come, and on a closing beat the list looked disabled. Steps done now read in ink. The checks were already in the list's done color (green by default, `done` to change it), which is its accent for done; the test holds both, and a done color of one's own.

**Card, Quadrant, Table (3).**

- **Card already had `size`** (0.5, the headline's; the kicker and deck in proportion), in its signature and its description. The three who asked used it at 0.36 to 0.38 and set the kicker at 0.18 to 0.19, under the check's legible 0.2. The kicker and deck are now set in proportion but never below 0.2, nor above the headline. The legibility check itself is another agent's. Noted for it: Card's `fixes` say the kicker scales with `size`, which no longer holds at the floor, so a suggested size for a Card shrunk by a fit undershoots.
- **Quadrant had no size:** its cells were as large as its largest item. `width` and `height` now make the whole, axes and labels with it, at least that large, the cells growing round their items.
- **Table `"width": "fill"`** spans the frame inside its edges, the columns sharing the room as a given width shares it.

**Callouts inside the figure (3).** For a line chart, outside placement set each label past the axes, its leader crossing every curve on the way (the before frame: three leaders crossing each other and the curves). `"side": "inside"` sets a label within its figure beside its part:

- **Where:** points along the part at shares of its length, the middle first; at each, eight ways off (beside, over, under, then the corners), the label's nearest edge 0.25 to 1.1 off. The first place, nearest first, that lies within the figure's drawing and the frame, overlaps no label set inside before it, and where the label (padded 0.06 and half a stroke) and its leader touch no line, letter or shape of the drawing. A filled shape the label lies wholly on does not count against it: a label may sit on a body's fill.
- **Where the leader leaves:** a point along the part where nothing else of the drawing runs within 0.3, so the dot isn't read as on a curve crossing there; only where the whole part is crowded, from anywhere. The leader is tested from 0.12 off the part, so a part on another line (a joint on its struts, a post on a grid line) can still be labeled.
- **Held while clocks run,** as an "auto" side is (`ctx.steady`, key `inside/<label>`), chosen from what holds still.
- **No clear place near:** the label goes outside, as "auto" puts it. Seen on a lattice: "post" goes in, "pinned joint" is wider than its cells and goes out.
- **The warning of a leader through a part** now also says to add the part to the Callouts' "open" where crossing it is meant, as across a thin arc or a rim. Only the message changed in lint.ts, which another agent owns.
- **Description:** the clause is in, and a sentence on what the layout does on its own is out, so it is shorter than before (1965 to 1947), though still over the 900 budget, as it was.

**Labels beside a diagonal (Arrow, Connector).** An Arrow's label was set out from the middle along the normal, far enough that its box cleared the shaft. A long label beside a diagonal then stood level with the tail, or the head, and read as labeling that end. `besideLine` (geometry.ts) moves a label straight across, level with the point, or straight up or down, over it, whichever leaves its near edge nearer, with its nearest corner the same gap clear. Level and upright lines come out as before. It serves the Arrow, and through `besideOffset` arrow()'s label and labelAlong, which had the same fault.

- **Connector:** a diagonal run's label was set off as a level or upright run's is, and the line ran through it ("request"); it now stands beside the middle the same way. A Connector that turns labeled the segment after the middle one by count, for an L the short leg rising into the head ("fill" sat by the arrowhead); it now labels the run holding the route's halfway point by length, and its `mid` anchor reads there too.

**Focus within a node (1): already there.** A focus on a part, by its path since this morning (`"m.body.valve"`), lights that part and dims the rest of its node, and every other node, to 0.22, drawn rather than hidden. The frame showed it; a test now holds it for a nested path. Nothing was added.

**Sequence (new today).**

- **Per-message color was there** (a row's `color`); it is now in the description.
- **`"lag": n`** arrives n rows after it leaves: the arrow slants down to that row, its head turned along it, and a call's bar on its receiver begins where it arrives. A lag past the last row lands where that row will stand, the lifelines running down to it, so a diagram growing row by row can send ahead. A message to itself takes none. Its label stands level in its own row, as every label does. Set along the slant at its middle, as a timing diagram has it, it fell in the rows the arrow crossed, on their labels (seen on "200 OK" over "POST /orders").
- **`"kind": "rejected"`** reaches its receiver and ends there at an x, red by default, starting no work: a refused request, beside "lost", which stops short.
- **The description** is 880 characters, within the budget, after dropping two clauses on what the layout does unasked.

**Connector routing (to an issue, not built).** Learned on the way: the route's label and `mid` were chosen by segment count, not length, which is what put "fill" by the head; anything that spreads attach points or routes by paint should label by length too. And a route that goes around nodes, as `c2` did between three boxes in the frame, can still run through their text, which the lint reports but the route doesn't avoid.

**Rendering changes to existing stories, measured.** The end of every beat of the 43 sessions on disk (238 beats) was drawn with main's scene source and with this branch's, and compared pixel by pixel (fuzz 2%). Eight differ:

- **Three Checklists** (sessions a0cf, 980b, e6e0): steps done in ink, not gray. Wanted.
- **One L-shaped Connector** (78ee, b4): "reflects me" moves from the short leg by the head to the middle of the long run. Wanted.
- **One Plot's x label** (6002, b1, an axis across the middle): "real part" moves on from the "2" by an em instead of 0.12. Wanted.
- **A bent Arrow's label** (7296, b2) moves about a pixel, and two frames of 07c9 differ in a few antialiased pixels: no visible change.

By rule, a story also changes where it has: a Plot or an axes() with ticks and no `numbers` (none on disk; every one set `numbers: true`); a long label beside a diagonal Arrow, arrow() or labelAlong (none on disk); a Connector's `mid` anchor read on an L route; a Card smaller than 0.4 with a kicker, or 0.32 with a deck.

**Tests:** axes numbered by default and bare on request, in Plot and axes(); the x label under the numbers along the foot and past them across the middle, and the y label clear of the ticks; a finished Checklist in ink with every check in its color; a small Card's kicker and deck at the floor and proportional above it; Quadrant's width and height; Table's fill; labels beside diagonals level with or over the middle and clear of the line, for Arrow, arrow() and a straight Connector, and an L Connector labeled on its long run; Callouts inside a line chart within the figure, clear of every line, near its own curve, apart from each other, falling back outside, and a hidden one keeping its place; Sequence's rejected kind and lag; focus on a nested path.

## Standard components, a second round from the hosted stories (2026-12-08)

A second brief from the agents building stories on vizmode.ai. Branch `components-round2`, from main at 543da06. Each item was reproduced in a frame in a scratch `VIZMODE_HOME` with main's code and looked at before and after; the frames are in the session's scratchpad, `components-round2/frames/`.

**Placement at a scene cut (2 agents).**

- **Under the cut.** A set before the first line of a beat that opens a scene, on a node the scene starts with (carried, or its title), was played after the cut, so the node journeyed across the new scene, and the travel check warned it off the frame on the way. Such a set is now done under the cut (`Cue.cut`, eased "snap", so the travel check passes it by): the carried node crosses to its new place and look as the old scene goes, by the cut's own morph, and the scene opens with it there, played alone too. A set that places the node against one the opening adds, as a figure set beside a person added first, waits in the frame of finished changes until that one is there; the node is drawn from the scene with every change made.
- **Travel and grow.** A node caught traveling was pinned at its center, lerped from where it was to where its place puts it at its blended size, so a box pinned to the top edge and growing as it moved rose past the edge mid-travel (0.24 past at a quarter of the way in the repro, and warned). It now travels by the point of its box that is the same in both boxes, the pinned edge (`pivotTravel`, evaluate.ts). Drawn at a straight blend's size this is where the center went anyway, so only a node whose size follows its blended props moves differently. The travel check, which draws the end state on its way, gains the same, so the repro's warning is gone. Found by the survey: a node whose props cannot blend (a Code panel given new emphasis) is drawn at its new size from the start and morphed from its old marks about its center, so it keeps traveling by its center; pinning its edge had moved it off its old place in the first frame.

**Labeling dense or wide drawings (4 agents).** The repro: a board of 15 cells, each with a code written in it, five labeled. Every "auto" leader to an inner cell crossed another cell; `"side": "inside"`, added this morning, found no clear place near any and fell back outside, the same picture.

- **`"numbered": true`** on Callouts sets a numbered badge on each part, where it covers none of the drawing's letters and no other badge (the part's middle, a corner within it, or one of its corners), and lists the labels by number in a legend beside the drawing: right, left, below or above, the first that fits the frame clear of other nodes, in as few columns or rows as fit. A board as wide as the frame takes its legend below in one row. Badge and line share the label's key, so a focus lights both; a hidden one keeps both, faded, so the legend never reflows as labels arrive. Exploded diagrams, floor plans, circuit boards and maps key their parts this way.
- **A label's `"at"`:** "edge" ends the leader on the part's outline nearest the label, on it rather than inset; a box point ("top", "topLeft", "center", …) pins it there, the part still its own for what the leader may cross. Leaders already met a filled part near its edge on the line from its middle toward the knee; "edge" makes it the nearest point, which matters for a leader that turns.
- **The warning** of a leader no side runs clear of now names `"side": "inside"`, `"numbered": true` and "open" (lint.ts, the message only); for a label already inside, it names numbered.
- **Description:** 1947 to 1374 characters, the new props in, the layout's unasked behavior out, and no subject in its examples. Still over the 900 budget.

**Connectors into wide components (#180).** Repro: a Row of six Boxes above a bar 13.6 wide of six named segments, each Box to a segment. A part's end was met sideways, as a line of code is, and five of six ran along the bar through other segments' words (ten warnings). A part the other end lies above or below is now met on that side, straight in where the two overlap and otherwise out of the facing side, across halfway, and in, when the way in crosses no other part of its node, drawn or declared, nor anything it draws; a line of code with lines above it is still met from the side (enter.ts). All six now come straight down, with no warning. **`"enter"`** sets the side of "to" an automatic route comes in by. A whole node that paints only lines, a Cycle's ring of arrows, is met where the route reaches them when its box's edge lies off them, so a Connector from a Cycle no longer starts in the empty corner of its box. Noted on #180; routing a whole node by its paint, spreading shared sides and avoiding text stay open there.

**Small items.**

- **Person:** a name wider than the figure widens its box, so a Row of six named people keeps their names apart (five overlap warnings before) and a fit keeps them in the frame.
- **Sequence:** a message to itself wraps its label to the gap the other rows set, 12 ems at least, and widens the gap only by what the wrapped label needs: a 44-character label had stood the next lifeline 6.6 from its own; now it takes two lines, and the two stand 3.9 apart.
- **Group `"titleSide"`:** "bottom", or "left" and "right", turned to read up or down the side, each in a band inside the frame.
- **Grid:** null in "items" leaves its cell empty; the cell takes no room of its own.
- **Table:** `"header"`, a color, bands the header, its words in ink; a cell's `"fill"` tints it, as a status badge.
- **Bar:** `"show"` on a bar (true, false or 0 to 1) fades it in its place, so the chart holds still.
- **Guide:** the placement guide says beside owns both axes, after the rule for edges, corners and center.
- **`animate` taking a list of params: not done.** It is script, not a component: the step's param is read as one name by the fold, the player's in-between values, the timeline's levels and clock rates, core's shape check, the validator's animated moments and the session's "@" targets, files others are changing today. Two animate steps with the same "at" and "over" already move together. For the owner of beat code.

**Map.**

- **`mapProjection(props)`** in the component kit gives a component drawing over a Map its projection: `project(lon, lat)` to the point the Map draws it at, in its own units, its middle 0,0, and `unproject(x, y)` back, so a drawing placed `{"origin": "map"}` lines up with it (seen: rings a session component drew in degrees sit exactly on the map's places). Its doc comment and a helpers line in the components guide say how each projection maps degrees: equirectangular, x is degrees east of the middle times the scale times the cosine of the middle's latitude and y degrees north times the scale; Mercator, the same x and the northing ln tan(45° + lat/2) in the same units.
- **Across 180°:** a view whose west is greater than its east, [110, -50, -70, 62], crosses 180° and centers the Pacific, as it already could; the description and the maps guide now say so.
- **Keyed edits:** a set changes a prop keyed by name, a Map's lines, places, territories and colors (and any other record prop), entry by entry, as Callouts' lists are: `{"lines": {"add": {"raid": {…}}, "drop": ["march"]}}` adds or changes one and takes one away, and a name not there is answered with the names there are. An object that is not such an edit, entries that happen to be named "add" or "drop", is set whole as before. `itemKeys` keys lists, so records take their names as keys in the fold itself. Map's description is shorter too, 1405 to 1300.

**Rendering changes to existing stories, measured.** Every beat of the 43 sessions on disk (238 beats) was drawn with main's scene source and with this branch's, the end of each beat and an 8-frame film of it, and compared pixel by pixel (fuzz 2%). No end frame differs. Ten films differ:

- **Seven scene openings** (2e37 b2 and b5, a53c b4 and b5, d5b0 b5, 2507 b4, 9caf b3): the carried nodes stand in their new places as the scene opens, where before they journeyed there after the cut (a hardware row sliding under a title, a figure crossing to stand beside a person, an equation gliding from the middle to the top). Wanted.
- **Three by a pixel or two** (85d9 b2, a growing seed a pixel higher mid-move; 346e b3 and 8049 b2, antialiasing): no visible change.

By rule, a story also changes where it has: a node whose props blend while it travels to a new place and changes size; a Connector to a part the other end lies above or below with nothing of its node in the way (the three Connectors to parts on disk are not); a Connector from a node that paints only lines whose route ended off them; a named Person narrower than its name; a message to itself with a label wider than its gap.

**Tests:** an opening's set done under the cut and a set after the first line not, a node placed against one the opening adds standing in its place from the start, alone too; a node pinned to the top edge keeping it while it travels and grows, and an unblendable one setting out from its center; numbered Callouts' badges on their parts clear of letters and each other, the legend beside the drawing in order, below a wide one in a row, and holding still when one hides; "at": "edge" and a box point; the warning naming inside, numbered and open; six Connectors into a wide bar each by its segment's top with no warning, "enter", a line of code still met from the side, and a Cycle's Connector starting on its ring; Group's titleSide, Grid's empty cell and a Person's name in a Row; a self-message label wrapped; Table's header band and cell fill; Bar's show; mapProjection matching the map's anchors and inverting in both projections, a Pacific view and a center at 180; Map record edits by name, and a drop of a missing name.

## Numbers as people read them: format(), a Slider's format and reverse, a Plot's tick formats (#195, 2026-12-10)

Four reports asked for it. "Compound interest" showed its balance as "$43.2k" when "$43,219" was wanted, and its rate sliders as "0.050" for 5%. "Four chambers" showed a cycle slider's raw "3.00", and "Seasons" a time of year as "0.50" instead of a month. "Plate tectonics" had a slider on age that ran 0 to 200 left to right, against a time bar running 200 to 0. Branch `fix/195-number-format`, from main at 643d51e7.

**One implementation, not Intl.** `format(x, options)` writes what `Intl.NumberFormat("en-US", …)` writes, through code of its own (`scene/src/format.ts`).

- **Measured:** Node 26.8, Playwright's Chromium 159 and WebKit 27.2 agreed on all 21 lines of a probe: currencies, percentages, compact notation at every unit boundary, rounding, NaN and ±∞.
- **Why not call Intl, then:** Intl's output follows the CLDR data each engine ships, and that changes between versions. A story is drawn by the viewer, by the server's checks, frames, posters and videos, and by an exported page in whatever browser opens it, years later. A label's width also decides layout and the checks' warnings, so a different string is a different picture.
- **What it reads instead:** the number's shortest decimal form, `Number.prototype.toString`, which the language fixes. It rounds that decimal half away from zero, as ICU does, so 1.005 reads "$1.01" where `toFixed` gives "1.00".
- **Checked against Node's Intl:** 161,160 cases agreed (4,029 values, among them 4,000 random ones from 1e-8 to 1e13, × 8 styles × 5 digit settings). The script stayed in the scratchpad, not the suite, so a CLDR change in a future Node cannot fail the build. The unit tests pin the outputs instead.
- **One deliberate difference:** a negative value that rounds to zero reads "0", never Intl's "-0" or "-$0.00", as `fixed()` already does.
- **No `locale`:** its own implementation makes a locale anything but free, so one is refused with a sentence that says numbers are written in American English.

**The options.**

- `style` is "number", "currency" or "percent".
- `digits` is the digits after the point, exactly.
- `compact: true` writes K, M, B and T. It rounds as Intl does: whole numbers from 10 up, 2 significant digits below, 999,999 as "1M", and grouping only from five digits ("1200T").
- `currency` takes 12 codes, case aside (USD unless given). A currency given with no style makes the style "currency".
- **Defaults are Intl's:** up to 3 digits for a number, none for a percentage, the currency's own for money (2, or 0 for yen and won). Compact money rounds as any compact number does, "$43K".
- **Refusals name what to write instead:** a style of "compact" or "decimal"; Intl's own `maximumFractionDigits` or `notation`; a currency beside a style that is not money; `digits` outside 0 to 20; options given as a string. In an expression they read `format(): …`. In a prop they read `prop "yFormat": …`.

**Slider.**

- **`format` as an object** writes the number in a style. Its digits default to those the step shows, scaled for a percentage: a rate stepped by 0.001 reads "5.0%", money stepped by 1000 "$43,000".
- **`format` as a string** is the words for the value, usually an expression of the param (a month's name, "120 Ma"). It differs from `readout: {"text"}` only in being where an author looks for it. The two together warn, as does a format with `readout: "none"`. A format shows the value between poles too, where none shows by default.
- **A style written as a word** (`"format": "percent"`) is refused: it would show the word, so the error gives the object to write.
- **`valueText`:** the Control carries the formatted value, and the viewer says it as `aria-valuetext`, "5.0%" or "March".
- **`reverse: true`** puts max at the left. The `start` and `end` anchors are now where min and max lie, so the viewer, which maps the pointer from start to end, needed no change for dragging. Left and right arrow keys follow the screen, so right lowers a reversed slider; up still raises it. The stops, mid tick and colored stretch (from min to the thumb) mirror, and the low pole's name goes under the right end.
- **`formatStep` fixed in passing:** it took its digits from the step's order of magnitude, so a step of 0.25 read "0.8". It now counts the step's own decimals. No step on disk (0.001, 0.01, 0.05, 0.1, 1) and no default `niceStep` (1, 2 or 5 times a power of ten) reads differently.

**Plot.** `xFormat` and `yFormat` write the ticks' numbers with the same options: on step ticks with the step's digits, and on chosen ticks without a label and on log ticks with the style's own. A chosen tick's own label still wins. `{"style": "currency", "compact": true}` reads "$20K", "$40K", and a percent axis stepped by 0.025 reads "2.5%", "5.0%", …

**Docs.** The manual's list of expression-only functions names `format(x, {style, digits, compact, currency})`. The math guide gains a section, "NUMBERS AS PEOPLE READ THEM", and a line on tick formats. The interaction guide gains "HOW THE VALUE READS, AND WHICH WAY IT RUNS", with a month-name example. The Slider and Plot descriptions carry the new props.

**Seen.** A temporary story in a scratch `VIZMODE_HOME`, never `~/.vizmode`, drawn by the CLI: a balance readout "Balance $43,219"; a Plot whose y ticks read $20K to $80K; a rate slider at "5.0%"; and an age slider reversed, from Pangaea at 200 on the left to now at 0 on the right. A sweep over the rate (0.012, 0.1) and the age (0, 200) read "1.2%" and "10.0%", "$14,303" and "$174,494", with the age's thumb at the right for 0 Ma and at the left for 200 Ma.

**Tests.**

- `scene/test/format.test.ts`, 20 tests:
  - the outputs: numbers, rounding of the decimal, money in six currencies, percentages, compact at the unit boundaries, negatives, NaN and ∞;
  - each refusal;
  - `format()` in an expression and its errors;
  - a Slider's styled and expression formats, its digits from the step, its `valueText`, its value between poles, the refused word and both warnings;
  - a reversed Slider's anchors, thumb, stop, stretch and poles;
  - a Plot's step, chosen and log ticks formatted, a chosen label winning, and a refused option.
- `host-local/e2e/export.e2e.ts`, in Playwright's Chromium and WebKit: an exported page's formatted slider says "5.0%", then "10.0%" after End. Its reversed slider is set to 150 ± 2 by a press a quarter of the way from its left end. ArrowRight lowers it by one, ArrowUp raises it, and it says "<n> Ma".

**Checks:**

- Build, check and lint are clean (lint exits 0).
- `pnpm test` ran 3,238 tests: 3,235 passed, 1 was skipped, and 2 were cancelled. The cancelled two were in host-local's `cli.test.ts` (a session's deletion and a video export), stopped by its 120 s suite timeout under the full run's load. Run alone, the file passed 6 of 6.
- In Playwright's browsers:
  - `export.e2e.ts` passed 7 of 7;
  - the four `live.e2e.ts` tests that drive sliders passed (snapping to stops, a Tone following its slider, a turn following one that plays, a beat over MCP);
  - `app.e2e.ts`'s scene_show view passed.
- No test reached ElevenLabs or Anthropic.

## A switch's knob stays white in the light theme (#213, 2026-12-11)

A Toggle drew its knob in "ink", and a Slider its thumb. The light theme restates ink as #222, so on a light page an "on" switch showed a near-black knob on its blue track. This was true in light stills, light posters and the viewer's light theme, since the viewer's switch is the scene's own drawing under an invisible HTML control. Switches conventionally keep a white knob in both themes and let the track carry the state.

**How "white in both themes" is said.** `onLight` maps colors, not names, so no palette name can escape the flip. The palette's own "white" (#f1efe8) is the same color as ink, and turns near-black too. The principled tool already exists: `trueColor` on an element keeps the color as written, as a thing's own color. A piano's white keys use it (music.ts), and a switch's knob is the same kind of thing. A shared helper, `grip` in std.ts, draws the knob and the thumb as #ffffff with `trueColor`. Nothing in the light mapping knows about knobs.

**Setting it off.** On the light theme's pale off track (gray-dark restated to #bababa) and on the white page, where a Slider's thumb overhangs its track, a white disc needs an edge:

- a hairline of black at 14%;
- a soft shadow beneath (`knobShadow`, `thumbShadow`): a circle 1.2 times the knob's radius, set 0.14 r lower, filled with a radial gradient from 30% black to clear, `trueColor` and `spill` (shade outside the node's box).

On the dark background both hardly show. The dark theme's knob moves from #f1efe8 to #ffffff, which can just be seen.

**Why not a blur.** The first shadow was a blurred circle. It drew well, but `frame --region` then crashed resvg (`geom.rs:27` panics) on any scene with a Toggle outside the region. The bug was already there: a glowing Sun outside the region crashes it the same way on main. `frameToSvg` culls marks against the whole frame, and `cropSvg` narrows the viewBox afterward. A filtered mark far outside the new viewBox then panics resvg. The gradient avoids filters altogether, which also spares the viewer a filter on each frame the knob glides. The crash itself is left for its own fix, which is to cull against the region.

**The off track.** I left it as it was. Restated, it measures 1.93:1 against the white page, and on the dark background it measures 2.08:1. It is darker than iOS's pale off track, plainly there, neutral, and nothing like a disabled control: the label stays full strength, and the knob is crisp with its shadow.

**Seen.** A temporary story in a scratch home: a Toggle off, one on, one half way through a glide (a number param at 0.5), and a Slider. It was drawn with `frame --width 1600`, with and without `--light`, before and after, and enlarged with `--region`. The live viewer was screenshotted in Playwright's Chromium with both color schemes, and it matches the stills. The half-way track still blends from gray to blue under the white knob.

**Tests.** `scene/test/knob.test.ts`, 4 tests:

- the knobs (off, on, mid-glide) and the thumb paint #ffffff under both looks;
- each has an edge and a shadow, the shadow beneath it and lower;
- the light off track's contrast with the white page is at least `FAINT_CONTRAST` and within 10% of the dark theme's, and it is neutral;
- mid-glide, the knob lies between its ends and the track's color differs from both.

The first two fail on main. No golden drawing hash draws a Toggle or Slider, so none changed.

**Checks:**

- Build, check and lint are clean.
- `pnpm test` ran 3,514 tests: 3,512 passed, 1 was skipped, and 1 was cancelled. The cancelled test was in host-local's `cli.test.ts`, a video export stopped by the suite's 120 s timeout under the full run's load. Run alone, the file passed 6 of 6.
- No test reached ElevenLabs or Anthropic.

## A region drawn as its own picture, and what resvg can reach (#214, 2026-12-11)

`frame --region`, a draft's or scene_frame's `"region"`, and regions in sheets panicked resvg whenever a blurred or glowing mark lay well outside the region. A Sun at the left and a region at the right was enough. `frameToSvg` culled against the whole frame, and `cropSvg` narrowed the viewBox afterward, so a filter was written far outside the picture resvg drew.

**What resvg cannot draw, measured.** resvg 2.6 sizes every layer (a group with a filter, a clip, a mask or an opacity) and cuts it to a box: twice the canvas's width and height on every side of the canvas, in the coordinates of the layer around it (`render_group` and `max_bbox` in its render.rs). There are two panics:

- **`filter/composite.rs:26` and `:27`.** A filter's layer is cut to that box, but its region is not, so the filter's images and its source differ in size. On a canvas alone, a glow's filter draws when its region starts no more than 2 widths left of or above the canvas's corner and ends no more than 2 widths past it, so 1 width past its right or bottom edge. It panics at 2.01 and 1.01. This holds at 400 and 1,280 pixels. A plain blur never panicked; the glow's arithmetic composite does.
- **`geom.rs:27:61`, `fit_to_rect`.** A layer inside another that starts out of that box, measured from the outer layer's corner, cannot be cut to it. A film's tile was a nested `<svg>`, a clip layer the size of everything it held, clip or none. A close-up's marks reach far, so the tile's corner was pushed out and every layer inside it fell out of reach.

The hosted rasterizer is the same resvg built to WebAssembly. Its panic traps with `RuntimeError: unreachable`, and the isolate draws the next picture.

**The fix:**

- **A region is the picture.** `frameToSvg` takes the region (`region`, and `regionBox`), and everything is culled and cut against it: marks, effects, safe groups. Its SVG's viewBox is the region. `cropSvg` is gone. A sheet draws each tile against the region in the same way.
- **Filters stay in reach.** `filterLimit` keeps a filter's region within 1.5 viewports left of and above the picture and 0.75 right of and below it, a quarter short of resvg's limits. It applies with or without a region, so a close camera on a glow no longer panics a plain frame either. The viewer uses the same writer, so it cuts the same way.
- **Filter edges round to a hundredth.** They were rounded to whole units. resvg rounds a region out to whole pixels, so where a unit is a pixel, the picture is unchanged.
- **A tile is a group, not a picture.** In a sheet, a tile is a `<g transform>` placed in the sheet (`nested: {x, y}`), and only the marks that reach past its frame are clipped to it, each by a clip of its own. A filtered mark takes its clip on the element that carries the filter, so it is one layer rather than a clip's layer holding a filter's. `safeGroups` needs no nested case any more: a tile's groups are reckoned as a single picture's are.
- **A failure is told, not thrown.** `Session.#png` catches any rasterizer failure. It records the renderer's words on the error log, and throws `Undrawn` (faults.ts), whose message names the picture and its region: "the picture of b1 at its end, after all 2 steps, region [6, 3, 8, 4.5], could not be drawn: the renderer failed on it, a fault in VizMode and not in the scene. Nothing was changed. Draw another region of it, or the whole frame; …". A draft returns it as a fault, and nothing is kept. The local rasterizer's own message no longer carries resvg's source path; that goes in its `cause`. The hosted `IsolateRasterizer` moves to a new isolate after any failure, since a trap leaves resvg's memory taken.

**Pixels, before and after.** I compared main's way (the whole frame, viewBox narrowed) with this branch's, at 1,280 wide. There were five scenes: a Sun, a large blue Sun, glows and blurs with a translucent group and glowing text, the same at camera zoom 6, and a Toggle and Slider with their gradient shadows. Each was drawn at 16 regions, with text partly inside the region in the Sun scene.

- **Whole frames:** identical in all five.
- **Toggles and Sliders:** identical at every region.
- **Regions main could draw:** the Sun differs by at most 1 level in 24 channels. The glow scenes differ by at most 14 to 28 levels in 81 to 1,889 channels of 3.7 to 7.4 million. Changing a glow's filter region by any amount moves those same few pixels by up to 14 levels on its own; this is resvg's blur rounding, not lost light. Against the truth (the whole frame at twice the width, with the region's pixels taken from it), branch and main are as far off as each other: 8 to 15 levels.
- **Regions main could not draw:** 54 of 80 pictures. The branch draws all of them.
- **The limit's cost:** at zoom 6, half the frame wide, the halo loses light from beyond 0.75 viewports. That is up to 27 levels over 16% of the channels. Main panicked on every one of those pictures.
- **Sheets:** 81 sheets of regions (three scenes, 9 regions, one, two and four columns) all draw; 53 of them panicked first with the filter limit alone, before tiles became groups. Whole-frame films compared with main's layout differ by at most 1 level in under 200 channels, from tile-edge clips. The zoomed film differs by up to 29 levels in 246 channels at a tile's right edge, where the limit cuts a glow reaching far off it.
- **Time:** a close-up of a glow is costly, because the blur's deviation grows with the enlargement. A 0.6-unit region at 800 wide takes 1.2 s, and four such tiles take 4.7 s. Wider regions take a few hundred milliseconds.

**Tests:**

- `scene/test/region-svg.test.ts`, 6 tests: the region's box and size; a glowing mark outside the region is left out; close-up glows and a close camera keep every filter within resvg's limits; a nested tile is a placed group whose crossing marks are clipped, the filtered one on its own element; text partly inside is kept. The close-up and camera tests fail on main's effects writer.
- `composite.test.ts`: a nested tile's groups are now a single picture's.
- `host-local/test/pictures.test.ts`: a Sun with regions far from it and right beside it draws, as stills, a swept sheet and three drafts (still, at words, swept); this failed on main with a real panic. A forced rasterizer failure is an `Undrawn` naming the picture and region, the same through `toModel`, with no resvg path, for frames, films and drafts, and resvg's words are on the error log.
- `rasterizer.test.ts`: a real panic's message no longer names resvg's files, and its cause does.
- `mcp/test/worker.test.ts`: in workerd, a Sun beat's frames at a far region and a close one draw.

**Checks:**

- Build, check and lint are clean.
- `pnpm test` ran 3,539 tests: 3,537 passed, 1 was skipped, and 1 failed. The failure was in auth's `auth.test.ts`: a sign-in page answered with another page under the full run's load. It is unrelated to drawing. Run alone, the file passed 17 of 17.
- No test reached ElevenLabs or Anthropic.

**Left:** a filter's halo in a close-up loses light from beyond `filterLimit`. Drawing that light would mean drawing the picture on a larger canvas and cutting it afterward. The hosted path has no forced-failure test in workerd: the session's handling is shared core code, tested locally with a failing rasterizer, and workerd draws the Sun regions that trapped.

## Callouts: a refused side says why, names inside versions, merge with drop, shared names (#224, 2026-12-14)

From a hosted session that labeled knees in three views (feedback of 2026-12-13). Each item was reproduced first, as a failing test or a scene in a scratch home.

**1. A refused side says why.** A label given `"side": "right"` whose leader ran through a bone stood beside its part instead, with no word. That is the right layout, but the author could not tell why, so it deleted the label. Now `layOut` asks, for each label given a side that stands elsewhere, what its place there would mislead at with the other labels where they stand (`refusal`). In order, it checks whether the label:

- runs out of the frame;
- lies over a node beside the figure;
- has a leader running through or along another part (`Drawing.blockers` now returns each part with how it is met and a name for a message);
- crosses another leader or another label's words, or has another leader cross its words;
- would leave another label no clear place.

The reason rides on the placement and is warned on `labels[i].side`, as in: its label "cutT" stands beside its part, not on the right as its "side" asks: on the right its leader would run through "knee.bone"; where crossing it is meant, add "knee.bone" to the Callouts' "open", or leave out its "side" to let it stand where it reads clear. Decided (the owner): no "pin" escape hatch now; the reason is the fix. A side kept, and "auto", say nothing.

**The cause of the report's case, found on the way.** Inside versions a label's leader was blocked by its own part. `owns` matched a part's name against a mark's keys only as one key, so "ext.cutT", a path, never matched "ext/cutT/path0". The label's own line counted as another part, and a leader running along it was refused on every side. That is why `"open"` did not help: the author opened other parts, not the label's own. `hasKey` now matches a path key by key, in order, as `elementEnd` and `isOpen` do. A blocker inside a version is named down to its element, "knee.ext.femur", rather than the whole version. One inside a cutaway is named with the cutaway's key, "t.inside.spine", as lint names it. The warning names every part in the way, and "open" takes those names as they are written.

**A second silent refusal, found by the new warning.** The guide and the check let a leader cross a thin line lining the outline that holds its part, such as a membrane inside a shell. The layout's `Drawing.blockers` did not, so a label given "above" across an egg's membrane was moved with no word, while the check found nothing wrong. The blockers now skip a line that lines a holder (`liningOf`, exported from lint.ts), as `lintLeaders` does, so the label keeps its side.

**2. Names inside versions.** Keyed elements resolved under a version ("knee.ext.cDist") because flatten keys them under its name. Anchors, declared parts and partly shown anchors did not, because the evaluator skipped `anchors()`, `parts()` and `shown()` for a node with versions. `flattenVersions` now calls each per version and shifts them by the version's step: "knee.ext.distal", "lever.high.handle". A TeX term's part comes under its version too.

The key, decided: a label is keyed by its "to" without the node, as the guide's example said, and that is "ext.cDist" for "knee.ext.cDist". It is not re-keyed anywhere; the guide's other phrase, "its part's own key", read as "cDist" and misled. Keying it "cDist" would give the same part labeled in two versions one key, refused as a duplicate. It would also break the merges and drops stored beats already make by the whole name. The guide, Callouts' and Notes' descriptions, and the refusals of a missing key now say "keyed by its "to" without the node". A drop or merge naming "cDist" is told the key is "ext.cDist" (`keyHint`).

**3. Merge and drop in one set.** A set's value for a keyed list was either a list edit, an object with nothing but "add" and "drop", or a merge by key. So `{"drop": [...], "yolk": {...}}` merged into an entry keyed "drop". `keyedChange` now splits any such object: "add" as a list and "drop" as a list edit, and the other fields merge. `changeList` applies drops, then merges, then additions. An entry both dropped and merged in one set is refused. An entry keyed "add" or "drop" still merges, since its value is no list.

**4. Anchors and keyed elements sharing a name.** There was a precedence in practice, never stated. Point lookups take the anchor: a place (`pointOf`), @node.name and a Bubble's aim. Drawing lookups take the element: Callouts' `targetOf`, a Connector's end, focus, pulse and a remove. That rule holds everywhere, so it is kept and written in parts.ts and the PARTS OF A NODE guide. The evaluator warns once per component when a story's own component names both alike (`sharedNames`), naming which wins where and how to rename. Standard components are left out: Person names head, mouth, handL, handR, footL and footR both ways, and its guide says so.

**5. Version labels keep to the minimum.** A version's label was 0.3 in the node's units, so at scale 0.5 it was 0.15 on screen. It now reads the node's scale from the first pass (`ctx.placement()`, the measured second pass planets use) and is drawn at max(0.3, minText / scale). minText is the audience's minimum when the check has one, else 0.2. A scene with versions now takes the second pass. Decided (the owner): no size prop.

**Seen.** A scratch story drew a Knee component as versions "ext" and "flex" at scale 0.55. It had labels to "knee.ext.distal" (an anchor), "knee.ext.cutT" (`"side": "right"`, pinned at its left end, refused with its reason) and "knee.flex.condyle". It was framed in both themes. The version labels draw at 0.2 on screen, every label stands beside its part, and only the refusal warns.

**Tests:**

- `scene/test/callouts.test.ts`: a refused side names the part and the fix, and with that part opened the label stands where asked, unwarned; a side out of the frame says so; a side kept, and auto, say nothing; a leader to a part inside a version is its own part's (fails before the `hasKey` fix, refused as running through "v.a.rod").
- `scene/test/versions.test.ts`: anchors and declared parts per version where each stands, labels to them keyed by their "to" without the node; a version label on a node at scale 0.4 at least 0.2 with no text-size warning, and 0.3 at full size; a shared name warned once per component, named under a version as written, and not for Person.
- `scene/test/cutaway.test.ts`: the label kept off a cutaway's spine and a strap now says why, naming "t.inside.spine" and "t.strap", and opening those two names lets it stand where it was asked. The egg's membrane test passes because the side is now kept, not because the label moved quietly.
- `scene/test/beat.test.ts`: drop, merge and add in one set, and a drop with a merge alone; an entry both dropped and merged refused; "cDist" for a label keyed "ext.cDist" told its key. Two refusal messages' wording updated.

**Checks:** `pnpm check` and `pnpm lint` are clean. 42 test files that touch Callouts, versions, anchors, labels or the guides ran: 706 of 706 passed (scene's Callouts, cutaway, versions, beat, lint, labels and diagrams files among them; host-local's callouts-layout, part-paths, overlap, idioms and reach; core's guides, guide-pages and validate). The full suite and e2e are left to the merge. No test reached ElevenLabs or Anthropic.

**Left:** a label into a version stands off the whole row of versions unless "around" names the version ("knee.ext"). Making the version the default figure would change every versioned figure's labels, and labels between versions would need the neighbor version as an obstacle. It is not done here.

## Angle, a Table's backing, and measuring wrapped text: #221, #225, #238 (2026-12-14)

Three issues from the hosted sessions of 2026-12-13, as narrowed in their triage comments.

### Angle (#221)

Dimension measures lengths, and nothing measured angles. A session drawing knees for clinicians built its arcs and right-angle marks by hand. `Angle` (`scene/src/angle.ts`) is Dimension's sibling, and it is registered and taught wherever Dimension is: the registry (std.ts), the neutral set of the words-only check (drawing.ts), the manual's key props (key-props.ts), and the labels guide's MEASUREMENTS section, with both component lists that name Dimension.

- **Points.** `from`, `vertex` and `to` are each a point or a named point, resolved exactly as Dimension resolves its ends. Dimension's `end` schema and `resolve` are now exported and shared, not copied. The angle follows the points as they move, and so does its readout.
- **What it measures.** The angle between the sides, from 0 to 180°. The sweep is the arctangent of the cross and dot products, which is exact at 0 and 180°, where acos is not. Which way round the points are given does not matter.
- **The readout.** `"readout": true` sets the measured angle after any label, separated by a space (`"label": "θ ="` gives "θ = 60°"). From 10° up it shows whole degrees. Below 10°, a degree is a tenth of the angle or more, so it shows tenths, and drops a ".0": "6.4°", "3°". That keeps a 3° angle given as coordinates from reading "3.0°" or "2.9999°".
- **The right-angle mark.** `"right": true` draws a square in the corner along the sides, 0.28 on a side, or `radius`, and never more than 0.4 of the shorter side. If the points are more than 0.5° from 90°, the component warns on the `right` prop with the measured angle, because a square there would say 90°. The mark follows the sides, so it never claims a square the geometry lacks.
- **Small angles stay true.** Nothing stretches the angle. Legibility comes from the radius alone. An angle that is not small gets an arc of 0.6, or half the shorter side if that is less. As the angle shrinks, the radius grows until the arc is 0.3 long. It never reaches past 0.9 of the shorter side, where the arc would leave the sides it measures. A 3° angle with sides of 4 gets an arc of radius 3.6, about 0.19 long, and the arc's ends lie exactly on the sides. The magnified inset was declined in triage, so there is none.
- **The label.** By default it sits on the bisector, just beyond the arc or mark, where its box fits between the sides. Where it does not fit, as with any label on a 3° angle, it goes outside the angle, beside the arc's end. It takes the side it would sit above, and stays clear of that side's line. It is never shrunk, so it stays at its `size` (0.3 by default), above the minimum text size. A smaller `size` is the author's choice, and the legibility check warns of it as it does anywhere.
- **No jumps while the points move.** Whether the label sits inside or outside, and on which side, is a steady choice (`ctx.steady`), made at rest at each end of an animate. In between, the label glides round the vertex from one place to the other, turning the shorter way, instead of jumping. In the first film of a 10° angle opening to 120°, the label jumped from outside the angle to inside between two frames. In the second, gliding in a straight line, it cut across the wedge. Gliding round the vertex reads as one motion. The component declares `steady` only for nodes that have a label or readout.
- **Draw-in and keys.** The arc (`arc`) or square (`square`), the label (`label`) and, with `"sides": true`, the two sides (`sideFrom`, `sideTo`) are keyed elements. They draw in and move as Dimension's do. Anchors: `vertex` and `mid`, the middle of the arc, or the square's far corner.
- **A side with no length** (a point on the vertex) has no direction. The component warns on that prop and draws nothing, rather than failing the beat, since a moving point may pass through the vertex.
- **The manual's budget.** The manual was 44,984 characters, and its limit is 45,000. Angle's line alone was 241. Two describes now end their first sentence sooner, dropping nothing, as #198 did for three others: Angle's ("An angle marked at a corner.") and Dial's ("The phase of a repeating cycle."). The manual is now 44,957 characters.

**Looked at** with the local CLI in a scratch session (`VIZMODE_TTS=off`). A Dot-driven 10° to 120° angle (`θ =` with a readout, sides drawn, animated by a param), a right angle, and a 3° angle with sides of 4, in dark and light. I filmed the swing three times while fixing the label's motion. Then I drew a close region of the 3° angle: its arc is a short tick near the sides' ends, and its "3°" sits above the upper side. The labels read in both themes.

### A Table's backing (#225)

`"backing": true` gives a Table a panel in the background's color, behind every row. It is keyed `backing` and drawn first, so a drawing beneath does not show through its unstriped rows. The panel is the table's own box, with a 0.06 corner radius, so nothing it paints lies outside where the table is placed. Its fill is `"background"`, which the light theme restates as white, as every background-colored paint is.

The lint needed no change to accept it: the `Opaque` occlusion already treats a later opaque fill as hiding what lies beneath it. A line drawn beneath a table's words used to be told to give the text a "halo", which a Table does not take. For a Table's text, the warning now says to give it `"backing": true`.

**A defect found on the way.** The first frame of a backed table over a dark filled blob warned: `"backed.backing" is drawn over "field.outline" in a color too close to it to be seen apart (#191919 on #1f3a37)`. The contrast check judged the panel as a part of a drawing. But a patch of the background's own color, with no stroke, is the ground showing through, not a part to tell apart from what it hides. `judged` in contrast.ts now passes such a patch (`ground`), as it already passed halos, the text backing's knockout among them. A hole drawn in the background's color is the same case.

**Looked at** in dark and light: a plain and a backed table over a filled blob crossed by a line, and a table in a Row beside a figure. The backed table hides the blob and the line beneath it in both themes; its panel is the page's own color, so it reads as the page.

The guide's TABLES section now says to set a table beside a figure in a Row, or in a Column for one above the other, with `{"fit": true}` on the layout's place. It also says that the readout gives every node's box after the beat, so nothing about a table's size need be predicted, and when to use backing. `beside` and `fit` props on Table itself were declined in triage.

### Measuring wrapped text (#238)

`ctx.measure(el)` still gives the layout box. For a single text element, it now also gives `lines`, each line as the text wraps at its `maxWidth`, and `height`, the lines' height together (`y1 - y0`). A component can then stack rows of real text instead of guessing how many lines each takes. The shaper keeps each line's characters as it wraps (`Shaped.lines`): a space between words, none between the pieces of a Chinese or Japanese word, and in reading order for right-to-left text. A list or group of elements is still measured as a box alone. The type is `MeasuredBox` in component.ts.

The components guide shows it stacking rows, the example tested as written. The guide's SHARED CODE section now says to split a long component into modules (its geometry, its palette, a part drawn many times) and keep the component that draws them short. One very long source sent whole is easily cut off on the way and arrives as JSON that does not parse. Taking a library entry from a file was declined in triage.

### Tests

- `scene/test/angle.test.ts`, 8 tests:
  - the readout's format;
  - the arc's span the shorter way round;
  - a large angle's label inside it and clear of the arc;
  - a 3° angle's long true arc and outside label at full size;
  - the right mark, and its warning at 84°;
  - following named Dots, with the readout changing;
  - following a param with stable keys;
  - a zero-length side warning without failing.
- `scene/test/table.test.ts`, "Table backing": a line beneath a table's words warns and names backing. With backing, nothing warns, over a line or a dark or bright filled drawing. The panel comes first, is exactly the table's box, opaque, and white in the light theme.
- `scene/test/reference.test.ts`, 2 tests: measure's lines and height, the guide's row-stacking example (rows do not overlap), and line breaks and right-to-left wrapping.

**Checks:** build, check and lint are clean. Targeted tests passed: 150 across the Angle, Table, element-reference, Dimension, contrast, lint, memo and Dial tests in scene; key props, guides, guide pages, search, library, drawing and readout boxes in core; and mcp's model-text, which holds the hosted and local manuals equal. Another 119 passed across the shaper-adjacent scene tests (hinges, lazy math, region SVG, scripts, symbols, Callouts) and host-local's mcp tests. No test reached ElevenLabs or Anthropic. The full suite and e2e are left for the merge.

## A group fades as one, connectors that hold their way, and sequences that grow in place: #222, #232, #234 (2026-12-14)

Three drawing defects from hosted reports of 2026-12-13. Each was reproduced first as a beat committed with the CLI and drawn with `frame` and `film`, and as a failing test, then fixed at its cause. Pictures, before and after, in both themes, are in the session's scratch folder (the report lists them).

### #222: a group's opacity composites the group as one layer

**Reproduced.** A component drawing two solids as an outline pass under a fill pass, both in `group({ key: "solid", opacity: p.fade })`. At 0.5, the outline showed through the fill wherever the circle and the rectangle overlap, in both themes.

**The cause.** Node opacity was already one layer (`composite.ts`, 2026-12-06), but an element's opacity was not: `flatten.ts` multiplied a group's `opacity` into each child's style, and so into each mark, which both renderers drew at that opacity alone.

**The fix.** A `group` or `use` element with an opacity under 1 is now a layer of its node's drawing. `flatten.ts` carries the translucent elements above each mark (`Inherited.layers`, by `elementLayer`), each named by its key path, which no node id can be (ids take no `/`). `layerMarks` in `evaluate.ts` puts them inside the node's own layers, one shared list per node stack and element chain, so the marks of one group still make one run. The mark's opacity is unchanged, so `opacityWithin` draws each part solid inside its groups. Since both renderers plan their groups through `composite.ts`, the viewer's SVG, the raster engine behind frames, films and video, and the exported page all draw it the same way.

- **Morphs:** a mark whose layers gain one inside them at one end only, as a group turning translucent, blended its layers only from halfway (`morphLayers` changed over at 0.5). It now blends the extra layer from opaque (`aligned`), so a group set from 1 to 0.2 fades as one picture all the way. Layers that differ in any other way still change over halfway, as before.
- **Not changed:** a `path`, `image` or `raster` element at an opacity is one mark, and needs no layer. Text with an opacity keeps drawing its halo and letters at that opacity apart; a halo under faint letters reads the same either way.
- **The guide** (components) says a group's opacity fades what it holds as one picture.

**Tests.** `composite.test.ts`, 6 more: a group at 0.5 is one layer and resvg's pixel where outline and fill overlap is the fill made fainter, with no red through it; a group at 1 makes no layer; a group inside a faded node nests inside the node's group, each part solid within; a component `use`d at an opacity is one layer; a node fading out fades its own layer, leaving the group's inside it; a morph from 1 to 0.2 blends the group's layer, both ways. Five fail on main. `host-local/e2e/opacity.e2e.ts` gained a "groups" frame (three solids at 0.15, 0.5 and 1): Chrome and resvg differ by a mean of 0.046 per channel, 0.10% of pixels off.

### #232: connectors keep their way when a neighbor moves or goes

**Reproduced.** Client and server level, a tall job queue above the line and a store below it. With the queue moved down across the line, the connector "push" went up out of the client, over the queue's top, and down into the server: a loop round the upper half of the frame, while a way under the queue and over the store was clear and a third as long.

**Why the choice swung so far.** `clearRoute` built the other L, then a route round each side of the boxes in the way, and took **the first that ran clear**, in that fixed order: above before below, left before right. Length played no part. So a small change, a box moved onto the line or one moved off another candidate's way, could flip the route between candidates of very different length. And it went round the whole box of a node in the way, even a node holding one of the ends (a group's frame whose title the line crossed), so the route could be sent round its own end.

I probed for other causes and ruled them out: the obstacle set does not depend on the layering of nodes (a box placed beside another is seen as one placed by its center, before or after the connector), and the peers' spread kept routes short in 1,500 random layouts.

**Decided, and how it is met.** The decision was that a connector whose ends have not moved keeps its route unless something now lies across it. A picture in VizMode is a function of its moment alone (#167): a frame at a word, a film of one beat, a video and each Desktop view draw a moment without the frames before it, so a route cannot remember the last beat's. Holding a route across beats would mean evaluating every earlier beat to draw any later one. So the router is made stable instead:

- **The shortest clear way is taken,** not the first. A change that puts nothing across the way taken leaves it as it is: every other way either is still blocked or is longer.
- **No way round that runs long is taken:** none longer than 1.75 times the distance between its ends, plus 1 for the turns of a short hop (`longestRoute` in `spread.ts`). With none, the straight route stays and the check names what it runs through, as before.
- **A node that holds an end is gone round by its pieces in the way,** not its whole box.

The one way it departs from the decision: when what lay across a straight run leaves, the route straightens, since the straight run is now the shortest clear way. That makes it shorter, never longer.

**The check** warns of a Connector whose drawn route runs more than `longestRoute`, naming the connector and `prop: "route"`. Automatic: `its route runs … long to join ends … apart, a detour round what lies between them; move what is in its way, or give "route" the side to go around ("above", "below", "left" or "right"), the nearer one`. Given: `its route "above" runs … round the far side of what lies between them; give "route" the nearer side, or move what is in its way`. A connector from a node to itself is not judged.

**Tests.** `routes.test.ts`, 5 more: the moved queue sends the route under it and over the store, under 12 long and with no warning; a box that moves or goes without crossing the route leaves it exactly as it was; with only the way over the top clear, the straight run stays and the check says it runs through the queue; the long-route warning, word for word, for `"route": "above"` round a wall; no such warning for an ordinary route. Three fail on main. All 1,607 scene tests passed with #222 and #232 in.

### #234: Sequence diagrams, three things

**Reproduced** as a git push in two beats with `"rows": 7`: client, server and hooks; "ls-refs", answered by an async "refs"; then "send the pack of objects the server is missing", a note "verify every object" over the server, and "pre-receive" to the hooks.

**(a) An unanswered call.** `busyBars` ended a bar only at a `reply` back to its caller, so "ls-refs" kept the server busy to the foot, and the next call nested inside it. Fixed in behavior rather than in the guide alone. A call no reply answers now ends:

1. at the first message its receiver sends back to the caller that asks for no work in turn (an async answer, as "refs"; a call back to the caller is a new request, not an answer);
2. failing that, at the receiver's last row, sending or receiving, before the caller calls it again;
3. failing that, as a stub just under its arrow.

A bar ending at a message to oneself runs to the loop's foot. Depths are counted afterward, from the bars still running where each starts, so an ended call no longer pushes later bars on its lifeline out as nested. `"activate": false` still turns a bar off. The guide says all of this, plainly.

**(b) A note over a busy lifeline** was centered on the line, over the bar. A note over one lifeline now sits just right of the deepest bar running past its row (`noteBeside`), and asks for room before the next lifeline. A note across several lifelines still spans them.

**(c) Rows that arrive moved the lifelines.** `rows` held room down, but across, each row's label still asked for room between its lifelines. A longer label in a later beat pushed them apart, and "server" moved about 2.3 to the right. With `rows` given, the diagram now holds its width as well:

- the lifelines stand where their heads and the width put them: `"width"` spread evenly, or else up to `RESERVED_GAP` (4.5) apart, within the frame;
- each row's label wraps to the room between its lifelines, and a self-message's and a single-lifeline note's to theirs;
- a row taller than one line takes its extra height from the rows still to come, so the lifelines keep their length.

Without `rows`, nothing is promised, and the diagram is laid out from its words as before.

**Looked at.** Both beats before and after, dark and light, and a film of the second beat. After: the lifelines stand at the same x and length in both beats; the long label wraps under its arrow; the note stands beside the server's bar; "ls-refs" ends at "refs", "send the pack" at "pre-receive", and the hooks' bar is a stub. The check's "m3.bar lies under its own text" warning is gone.

**Tests.** `sequence.test.ts`: the old "a bar runs on down while no reply has come" becomes "a bar ends at its reply, and nests in another". Four more cover:

- unanswered calls ending at an async answer, at the receiver's last work, and as a stub, with no false nesting;
- a call carried through the calls it makes, a call back nesting in it;
- a note beside a bar, and one at rest centered;
- with `rows`, the lifelines' x and length unchanged over 2 to 5 rows, a long label wrapped between its lifelines, and the first row unmoved.

**Left:** a reserved diagram whose rows outgrow the frame's height still closes all its rows up together, which moves the rows already drawn. Only a diagram past about ten rows reaches it.

## Two sets of Callouts beside each other keep apart (#228's frames, 2026-12-14)

The anatomy frames for #228 had two figures side by side, a knee from the front and from the side, each labeled by its own Callouts. The two sets laid their labels on each other: "Knee joint" from each set overlapped in the gap between the figures.

**Reproduced.** In a scratch home, the knee and knee_side drew with a set of Callouts each, and "Knee joint" twice overlapped in the middle. The check did warn ("its label "joint" overlaps the label "joint" of "sl""), so the lint already catches text of two nodes' labels overlapping, and crowding too ("so the two read as one"). The unit test pairs two Organs, the left one's label to its right and the right one's to its left, so both stand level in the gap. It failed: the boxes overlapped by 0.39.

**Cause.** By design, the evaluator ordered a node that keeps clear of its neighbors (Callouts, Bubble, Magnifier) after every node that does not, and two such nodes after neither. The comment said so: "two sets of Callouts cannot each come after the other, so neither sees the other; the lint holds them apart instead". Each set was laid out as if the other were not there.

**Fix, decided: each set's labels and leaders are obstacles to the others.** A node of a component that declares `ownKind` now also comes after the nodes of its own component that come before it in the scene, unless they depend on it. A later set then sees an earlier one among its neighbors, and its layout keeps off the earlier labels' words and leaders as it keeps off any node beside the figure (`labelsOf`). This is the rule a set already applies inside itself: a label gives way to those listed before it. Which set gives way depends on the scene's order alone, never on the order nodes happened to be drawn in, so it cannot flip between frames. The cycle check that already drops a wait closing a loop covers these waits too.

It applies only to a component that declares `ownKind` (ComponentSpec), and only Callouts declares it. Two Bubbles keep clear of each other only through "avoid", by design, and a test says so. A Magnifier ordered after a Callouts set would have that set's leaders to enlarge, which is another question. Callouts beside a Bubble still do not see each other.

**Crowding.** Kept off with the layout's usual PAD, the later label stood 0.09 above the earlier one, and the check called that one paragraph: two nodes' texts stacked must keep `STACKED` (0.4 of the text's size). Another labeler's words are now kept off further up and down by that much (`STACKED`, exported from lint.ts), so the layout and the check agree.

**A label moved to make way.** A label given a side keeps it and slides along it, as it does for its own set's labels, so it says nothing. Where a side is refused for lying over another set's label, the refusal from #224 says "it would lie over a label of "fl"; give that label another side".

**Seen** (frames `k224-knee-{dark,light}.png` and `k224-hip-{dark,light}.png` in the session's scratchpad). The knee (front and side, five labels each) and the left hip (hip and hip_side, three each), framed in both themes. No label overlaps or crowds another. On the knee, the side view's "Knee joint" moved below its "Kneecap" on the right, clear of the front view's label. The front knee's "Kneecap" still warns that its leader runs through the femur; that comes from the figure itself, as before. With the old ordering, my hip layout happened not to overlap; the knee's did, as in the report.

**Tests:** in `scene/test/callouts.test.ts`, "two sets of Callouts beside each other keep apart":

- the later set gives way, with no overlap or crowding warning, and the earlier set stands where it would alone (this failed before the fix);
- a label given a side keeps it, slid clear, with no warning;
- the layout is the same drawn twice.

**A defect of #224 found on the way.** `host-local/test/causes.test.ts`'s truss test, which the #224 runs did not include, failed. A label on a web keyed in a group ("truss.webs.d9", side right) used to stand on the right with its leader through d10 and d11, and a warning said so. #224's `hasKey` fix matches a dotted part key by key, so d9's own marks now count as its own. The layout then finds the clear spot beside the web and refuses the right side, as designed. The refusal, though, named only "truss.webs.d10": the layout counts blockers by part, the group "webs" once, and the message took one name per part. `blockers` now keeps every named piece of a part (`Blockers`, part to pieces) while the layout still counts parts, so no layout moves. The refusal names "truss.webs.d10" and "truss.webs.d11", and with both in "open" the label stands on the right and says nothing. The test now asserts that.

## 2026-12-15: a beak grows from the face

The generic Rig's winged plan rooted its beak at the middle of the head (`along: 0.5`), a little below the eye, and drew it over the head, so the beak's wide base sat on the cheek and only its tip reached past the face. A beak grows from the front of the face at about the eye's height, its base meeting the feathers. Its root is now at `along: 0.86` of the head, level with the eye, and it is drawn before the head, so the head's outline covers its base. No test looked at the plan's geometry, so `rig.test.ts` now holds where a beak belongs in every pose: its root in the face's front (beyond 0.6 of the head's radius forward of its middle, and inside the head) and its tip well past the face. It fails on the old placement. Avian draws its own beaks and was right.

## 2026-12-17: a region's rings indexed, so the lint's point tests stop walking every edge

A whole giant kelp took 594 ms to evaluate, nearly all of it in `contains` (region.ts), called from the contrast lint's probes. Every beat runs the lint on the server, so this is latency the model writing a story waits through, not a modeled cost. The cause is the shape of the marks, not the number of comparisons the lint makes. A drawing that paints many like shapes as one mark (a kelp's 1,399 blades, a coral's polyps, a map's coastlines) gives that mark one region of hundreds or thousands of rings. The mark's bounding box covers the whole drawing, so it rejects nothing, and every point asked of the region walked every edge of every ring: four probes at each of up to 400 outline points, against the part's own region and each region under it.

**The fix.** A region of 16 rings or more files its rings by their bounding boxes in a grid of at most 64 × 64 cells, built once per region and kept by the region's rings. A point is tested against only the rings whose boxes hold it. Leaving out the other rings changes no answer, in floating point as in exact arithmetic:

- **A point above or below a ring** meets none of its edges, by the half-open test the winding count already uses.
- **A point to a ring's right** finds every crossing edge on its left. The two terms of the cross product keep their order through rounding, so no edge is counted.
- **A point to a ring's left** finds every crossing edge on its right. The ring's edges up and down then cancel, as they do across any closed ring. Here rounding could zero one cross product, for a point within about 1e-15 of the ring's width of its left side, which would break the cancelling. So a ring's box reaches 1e-9 of its width further left, a million times that bound.

Small regions still walk their rings, and so does a region with a point that is not finite, where a box means nothing.

**Proof of the same results.**

- **Unit test:** `region.test.ts` compares the indexed answer with the full walk at 24,000 points over 480 rings. The rings include self-crossing ones, reversed copies that cancel, long thin ones and one 1e-7 tall. The points include ring corners, points 1e-300 to 1e-6 either side of every box edge, and NaN and infinite points.
- **Digest:** every species on every show and every standard component, 1,553 drawings with their warnings, is identical before and after.
- **Callouts corpus:** 493 of 493 layouts are drawn identically, with the same 962 warnings.

**Before and after.** Every species' default view and every standard component at its defaults, the base and the change loaded in one process and interleaved, median of 5:

| Figure                 | Before   | After    |
| ---------------------- | -------- | -------- |
| giant kelp             | 594 ms   | 22 ms    |
| Map (component)        | 416 ms   | 79 ms    |
| table coral            | 381 ms   | 44 ms    |
| chambered nautilus     | 213 ms   | 71 ms    |
| Coral (component)      | 168 ms   | 25 ms    |
| mountainous star coral | 164 ms   | 26 ms    |
| ochre star             | 126 ms   | 45 ms    |
| all 262 together       | 3,989 ms | 1,860 ms |

None is slower by more than 20% plus a millisecond. The highbush blueberry, 296 ms before and 250 ms after, is now the heaviest. Its time is elsewhere and is left for its own look.

## 2026-12-23: A person stands on its soles (#240)

**Found** on ATP's seesaw: the trouser legs showed below the shoes and ran into the plank. The fault was `Person`'s own, on any ground. A grown shin is a round-ended line 0.26 wide that ended at the ankle, so its end came 0.13 below it, where the ground is only 0.085 below. The shoe was drawn a little low as well, its sole 0.013 under the ground.

**Now** the shin's round end stops inside the shoe, and the shoe is centered on the ankle, so its sole is on the ground. Nothing else moves: the joints, the anchors, the box and the settling onto the ground are as they were, so whatever stands by a person or is placed by one stays where it was.

**Who it reaches.** Every story with a person in it, since a component isn't pinned. Two of the library's drawings render one: `Decompression` (its divers, the person who hurts and the one lying in the chamber) and `Atp`. They were looked at before and after, with a person standing, in profile, walking, sitting, kneeling, crouching, riding, a child, and outlined.

**Tested** (`figures.test.ts`): at four ages, from in front, in profile either way and at five points of a walk, the planted sole is within 0.004 of the ground and no trouser is below it.

## 2027-01-02: the point in a number (#240)

"147.1" read as 1471, in `menopause` "27.1 of 100" as 271 and "27,347 women" as 27347. A lost point changes a fact by ten.

**Why.** Inter's kerning is for words. It tucks a point or a comma under the slant of a 7 and the flag of a 1, which looks well at a sentence's end. Measured by pair, in thousandths of the type's size, the same for "." and ",":

| face | before the mark, by digit | after the mark, by digit |
| --- | --- | --- |
| regular, italic | 0: -51, 3: -45, 4: -67, 5: -54, 6: -67, 7: -250, 8: -45, 9: -51 | 0: -51, 1: -173, 3: -54, 5: -28, 6: -51, 7: -28, 8: -45, 9: -14 |
| semibold | 0: -56, 3: -43, 4: -67, 5: -49, 6: -63, 7: -250, 8: -43, 9: -56 | 0: -56, 1: -178, 3: -49, 5: -19, 6: -56, 7: -43, 8: -53, 9: -21 |
| bold | 0: -59, 3: -42, 4: -67, 5: -46, 6: -60, 7: -250, 8: -42, 9: -59 | 0: -59, 1: -181, 3: -46, 5: -13, 6: -59, 7: -51, 8: -57, 9: -25 |

So "7.1" lost 0.42 to 0.43 of the type's size, and its 7 and 1 ran into each other. New Computer Modern, JetBrains Mono and every script's own digits kern none of these pairs. Formulas are MathJax's and were never so.

**The rule** (`number-marks.ts`, used where the shaper reads the positions of a run): a point or a comma between two digits is kerned with neither. The text isn't touched, so it is copied, read and searched as written. Elsewhere the kerning is the face's: "at 7." still tucks its point.

**How clear is clear.** The ink of the point never touched the 7, so a distance between outlines passes the old picture. It lay under it: side to side, 0.12 to 0.13 inside the 7's own width. The test measures that, a slanted face stood upright first: for all 100 pairs, both marks and nine faces, at least 0.09 of the type's size on each side. The least found is 0.095, "7," in bold.

**Other marks between digits, left alone.** A colon and a semicolon are drawn 0.067 nearer after a 7, where a colon still has 0.05 clear and a semicolon 0.03. A hyphen, a minus and a plus are nearer before a 2, a 3 or a 7, and have 0.048 or more. A degree sign is nearer a 4 after it and has 0.015, and nobody writes one there. A dash, a slash, a percent sign, a times and an equals sign aren't kerned. An apostrophe goes under a digit after it, as in ’47, and hides nothing. A point with no digit before it, ".1", is kerned to the 1 still; the library writes "0.1".

**What moved.** Every text with such a number is wider, by up to 0.43 of its size a mark. The old shaper and the new were run over all 2,079 pictures of the flat test: 479 have such a number, in 71 drawings, and none has a new warning or two labels that now touch. Nor has any in 1,377 states of those drawings at their steps and between, held to a stricter gap and to words on lines as well. With the marks or the numbers made too wide, both sweeps find them.

**Share cards** shape their titles themselves and follow the same rule now. `CARD_DESIGN` is "card-2", so each card is drawn again when it is next asked for.

**What is stored.** A drawing's digest is mostly of its elements, where a text is its words. One golden is of a whole frame with such a number in it, `Scale`'s "5.5°" in `scale-eras.test.ts`, and was made again: of its 40 marks the four letters of that number moved, and its box, anchors and issues are the same. Posters and films already made keep their old lettering until their story changes or they are made again. The docs' pictures are made in a browser and weren't made again here.

**Not fixed here.** Captions and the site's pages are set by the browser, in Inter, with its own kerning. `font-variant-numeric: tabular-nums` takes the kerning away in Inter, measured here in fontkit, and not yet tried in a browser.
