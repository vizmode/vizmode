# Authoring: can Claude write good beats?

This is the plan's step 4 gate. It is the measurement that could end the plan.

## 2026-12-05 — first probe (session `03a8833d`)

**Setup.**

- **Author.** A fresh agent with only the primer (the `scene_beat` and other tool descriptions, as Claude would see them), the CLI standing in for the MCP tools, the errors, the snapshots and rendered frames.
- **Ground rule.** It was told not to read VizMode's source, and it reports that it did not.
- **Tasks.**
  - The gradient-descent divergence explainer: a learning-rate slider, a component of its own, keyed update-rule terms, and `animate` past divergence.
  - The first beats of a multi-stage pipeline explainer, opening a new scene and carrying a node across.

**Measured.**

|                                              |                                                                                                                |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| beats committed                              | 10 (7 + 3)                                                                                                     |
| submissions                                  | 13                                                                                                             |
| committed on first submission                | 8 of 10                                                                                                        |
| rejections                                   | 1 (a placement against a TeX term). It also hit 1 crash and 1 JSON escaping error of its own.                  |
| committed frames with visible layout defects | 5 of 10, 4 fixed in a later beat                                                                               |
| explicit coordinates in committed beats      | none                                                                                                           |
| beat size                                    | 610 to 6650 characters. Beats that only change params are about 600; beats with a new component are 4 to 6.6k. |
| commit latency                               | about 70 ms                                                                                                    |

**Verdict: the authoring model stands.** None of the plan's abandon conditions occurred:

- most beats did not need three or more attempts;
- layout needed no coordinates;
- components did not fight the substrate.

These all worked as designed:

- relations;
- expressions over params and anchors, including a component's own anchors;
- `animate` driving everything that reads a param;
- word-anchored timing;
- `carry` across a scene cut.

I checked the frames myself. They are good: a zigzag diverging across the bowl, a factor that crosses −1, and point correspondences between two views of a plane.

**The weakness is what validation lets through.** Arrows were committed crossing text and boxes (b8, b9, b10), a formula sat 0.1 from the frame's edge (b6), and a label sat off its term (b2). The snapshot's box numbers showed each of them, but nothing warned. The author found them only by looking at PNGs. That is the costliest friction, because each one took a whole beat to fix.

**Ranked fixes**, taken from the report and the frames, most costly first:

1. **Lint.** Warn when a stroke crosses another node's text, and when a node comes within 0.2 of the frame's edge.
2. **Placing against a TeX term.**
   - `"with": "rule.grad"` was rejected without an alternative.
   - `{"center": {"$": …}}` crashed with a raw TypeError, which is now a clean error.
   - Fix: support `node.term` as a relation target.
3. **Arrow `bend` is undocumented**, both its sign and its scale. Arcs went the wrong way or were too large.
4. **The component API needed guessing.** Placement uses a component's drawn bounds, so a component whose drawing grows with a param shifts its neighbors (b5's 0.2 jump). Fix: an optional fixed layout box, and a full component example in the primer.
5. **Coloring TeX terms** needed `\color` by trial, couldn't follow an expression, and doubled backslashes in JSON broke a beat. Fix: a `colors` prop on Math, and a note about escaping.

Smaller:

- params persist into new scenes and their sliders follow;
- removing a param (`null`) is undocumented;
- `--step` counts from 1, undocumented;
- `scene_library` doesn't list the standard components' props;
- there is no relation to center a row.

**My own comparison beats** (b1 to b3 of the dev session) all committed first time. That says little, because I wrote the substrate. Measuring with a fresh author was the right call.

### What changed in response (same session)

1. **Lint.**
   - **Crossings.** A stroke running through another node's text is a warning. Text is boxed per text element and shrunk slightly, so an arrow may touch what it points at. Strokes are sampled every 0.08 units. The first version sampled 8 points per segment and missed b8's arrow, which crossed a 0.6-unit label between two samples.
   - **Edges.** A node within 0.25 of the view's edge is a warning.
   - **Result.** Against the probe's beats, the lint flags exactly the defects the author found by eye: b6 (edge), b8 (two crossings), b9 (three), b10 (one). It raises nothing on b2, b5 and b7, whose arrows point at terms.
2. **Terms as placement targets.** `"beside": "eq.lr"` works. A node placed against a term goes in a later layer than the term's node. A missing term lists the terms that exist. Relation values are validated, so an expression in a relation gets a message, not a crash.
3. **`colors: {term: color}`** on Math.
4. **Fixed `bounds`** on components, used for layout instead of what was drawn.
5. **`scene_check`** validates without committing and returns a frame of the end state. This was the biggest structural lesson: a warning returned after commit arrives a beat too late, which is what b7 and b10 were. A check also leaves no view in Claude's conversation, which settles the open question about rejected calls creating views.
6. **Primer**, about 2.8k tokens:
   - a check-before-commit workflow, with warnings treated as defects;
   - bend's sign and scale;
   - a full component example (anchors, bounds, axes) that was run as written;
   - TeX backslashes doubled in JSON;
   - `null` removes a param;
   - steps count from 1;
   - relations take ids and numbers only.

Not done: a row-centering relation, and listing the standard components' props in `scene_library`, which will come with the MCP tools. Measuring whether these changes help needs a second probe, after the viewer exists.

## Feedback from vizmode-test-2: explaining VizMode's own code (2026-12-05)

A Claude Code session used VizMode to explain VizMode's structure: session `20261205-165433-7296`, five turns, all boxes and arrows. It reported that almost all of its effort went into coordinates rather than the explanation. It ranked what it wanted, most valuable first:

1. row, column, grid or layered layout;
2. connectors by id;
3. a Code component;
4. emphasis on what is already on screen;
5. drill-down;
6. checker gaps: text overflowing its shape, and `text()` defaulting to left alignment;
7. identifiers as word anchors;
8. Module and Table components;
9. links to code.

**Fixed in the first batch:**

- **Identifiers as word anchors (7).** Words keep `_` and `.` between letters, so `scene_beat`, `Session.submit` and `evaluate.ts` are single anchors. A miss suggests the nearest word and lists the line's words.
- **Text past its shape (6).** A run of text whose middle sits in a closed shape but reaches past its edge is warned about, in the same node or across nodes. Run against the real session, it flags exactly the overflowing blurb in b3 that the session described.
- **Arrow labels.** They sat at half the bow, inside the curve, and always on the travel direction's left. Now they sit on the curve's midpoint, outside the bend, and `labelSide` can choose.
- **Connector (2).** `{"from": id, "to": id}` leaves the side facing the other node and enters the facing side, straight when the two share a band. Diagonal pairs get an L with one rounded turn rather than a Z through the middle, because the first Z routed straight through a box in between. `route: "elbow" | "straight"` overrides. It sits on a generic mechanism: a component lists `nodeProps`, the evaluator validates those names, places those nodes first, and gives their boxes through `ctx.nodeInfo`. Session components can use it too.
- **Not done:** routing around arbitrary obstacles. The lint flags any line through text.

**Layout (1), the second batch.** Row, Column and Grid are layout nodes. They list the nodes they arrange in `items` and are placed like any node. Their box is the arrangement's extent, so other nodes can sit beside them and Connectors can reach the row or any item in it.

- **The mechanism is generic.** A component declares `arranges` (the prop listing items) and `arrange(props, sizes)` (its own size and each item's center).
- **One layer.** The evaluator validates the items: they exist, aren't the layout itself, aren't in two layouts, and have no `place` of their own. It then makes each item and its layout place each other, so they share a solving layer. Once the layer is drawn, it asks for the arrangement and gives the solver an internal `within` relation per item.
- **The arrangements.** Row and Column space items with equal gaps and align them across the axis (`start` is a row's top and a column's left). Grid sizes columns to their widest cell and rows to their tallest.
- **Checked.** A pipeline drawn from the user's earlier screenshot, as a Row plus Connectors, renders cleanly with no coordinates.
- **Not done:** layered auto-layout (dagre-style) for a whole node-and-edge set.

**Emphasis (4), the third batch.** Three new steps, timed like any other:

- `{"focus": ids | null}` is scene state. The evaluator dims every node outside the focus to 0.22, and a focused layout brings its items. A focus step cues every node, and the player morphs each one's opacity, so the dimming fades in and out.
- `{"pulse": ids}` changes nothing. While it runs, the player scales the node about its center by up to 12% on a sine.
- `{"flow": [ids], "color"?}` changes nothing. While it runs, the player draws a packet, a dot with a halo, along the listed connectors' or arrows' shafts in order, by arc length. A shaft is the node's longest stroked open path.
- **Checked.** A filmed contact sheet of the pipeline (`film --fps 1`) shows each effect on its word: the packet crossing c1, c2 and c3, focus fading in on "interesting", the pulse on "checks", and everything back on "everything". Unit tests cover each.

**Still open from the report:** a Code component, with emphasis on lines, tokens and ranges (and squiggles, which mark code as wrong); Table and Module components; drill-down; links to code; dagre-style auto-layout.

**Code (3), the fourth batch.** The Code component, along the lines vizmode-test-2 sketched, with emphasis by line, token, range and squiggle:

- **Highlighting.** A small lexer in `scene/src/code.ts` (for TS/JS, Python, JSON and shell) classes tokens as keyword, string, comment, number, function (followed by a call), type (capitalized), punctuation or plain, and colors them from the scene palette, so light mode applies. It is isomorphic and has no dependency.
- **Layout and keys.** Each token is a mono text element on a character grid, keyed `l<line>/t<k>`. Layout boxes are advance-based, so columns line up exactly.
- **Emphasis** is a prop changed by `set`. Targets are `lines` (one line or a span), `token` (`name#n`) or `range` (`l14:8-21`). Styles are focus (dims the rest), band, box, underline, squiggle (red by default), strike and a gutter marker.
- **Emphasis keys.** Marks are keyed by style and order within that style. Keying by list index made a squiggle morph into a marker mid-turn, visible as a slanted stroke in the filmed sheet.
- **Anchors** are each line's end (`l12`) and start (`l12start`), and each identifier's first use, so Arrows can point at exact code.
- **Checked.** A filmed turn walks a `Session.submit`-shaped excerpt: a box on `foldBeat` at "folds", focus plus a squiggle at "validates", and a green band and marker at "save".
- **Not done:** reading `file` + line range on the server. A hosted server cannot read the user's files, so Claude passes `source`.

**After vizmode-test-2 used it (b6 of its session).** It reported that Code, Column, Connector, pulse, flow and emphasis set at a word all worked, plus these problems:

- **"The tool description is stale."** A fresh server's `scene_beat` description lists every new component and step. That session's conversation still held the description from before its server restarted, and Claude Code does not refresh it mid-conversation. Mitigation: the scene readout now also lists the step kinds, next to the standard components it already named.
- **Shrunk text went unflagged.** The tiny-text lint measured text before its node's scale. Marks now carry their size times the node's scale. Code also has a `show` window that `set` scrolls. Every line is drawn, those outside the window transparent at their virtual rows, and the box is fixed to the window, so a scroll slides lines in and out instead of cross-fading them in a heap.
- **A misleading overflow warning.** It was a cross-node case: a token straddling another node's box. That case now reads as lying across the other node's edge.
- **Pointing from code to the diagram.**
  - Components can declare parts (boxes). Code exposes each line across its panel and each identifier's first use.
  - Connector accepts `"node.part"` and leaves a part sideways out of its node, wrapping around when the target lies beneath it. The first version ran straight down through the code below the line.
  - Lines also get `l12left` and `l12right` anchors at the panel's edges.
- **Squiggles across the full line width.** Squiggle, underline and strike on line targets now run under each line's own text, first non-space character to last. Excerpts are dedented automatically.
- **Squiggles on correct code.** A red squiggle says the code is wrong, so one on correct code teaches the wrong thing. The Code description now gives each style's meaning: band, box, marker and underline point; focus dims; squiggle means wrong; strike means removed.

## Teaching on demand: a core and guides (2026-12-05)

Many sessions are to explain subjects of every kind and report what they missed, so the teaching will keep growing, and a description that carries all of it grows with it. **Measured:** the tool descriptions were about 5,400 tokens, and `scene_beat` alone about 4,400. Of that, 2,500 was the full props of every component, the part that grows with each feature.

- **The core.** It stays in `scene_beat`'s description: workflow, the beat's shape, steps, timing, placement, expressions, full props of the five components nearly every beat uses (Text, Box, Dot, Line, Arrow), one line per other component naming its guide, and the guide index.
- **The guides.** `scene_guide(topic)` returns one guide by capability, not by subject: diagrams, code, math, interaction, motion, components. Each carries its components' full props, patterns, an example and the pitfalls sessions hit. They come from the running server, so they can't go stale the way a conversation's copy of a tool description can.
- **Pointers from errors.** A rejection that names a standard component adds a line pointing at that component's guide.
- **Logging.** Guide fetches go to the server log, so test rounds can see whether a session read the guide it needed.
- **Now:** all tools about 4,200 tokens; guides 230 to 1,000 tokens each.
- **Enforced by a test:** every standard component is either in the core or in a guide.

## 3D and orbiting (2026-12-05)

vizmode-test-3 built a gravitational-wave explainer (session `20261205-173052-8049`) entirely from hand-rolled 3D components. It wrote the same yaw/pitch projector twice, since a component can import only "vizmode", painter-sorted by hand, and turned the camera with a slider. A slider for the camera is a widget standing in for the gesture people already know, so a 3D scene orbits with the mouse or touch instead. The rule that follows: direct interaction on the picture is preferred to separate widgets, and nothing is interactive by default, since a scene that moves under an idle hand loses the narration's place.

- **`camera3d({yaw, pitch, dist, scale})`** in the component API projects to screen x, y and a depth.
- **Element `depth`.** Siblings with one draw farthest first. Keys still come from the returned order, so morphs keep matching.
- **`orbit` on any node** names a yaw param, optionally a pitch and a zoom: `{"yaw": "yaw", "pitch": "pitch", "zoom"?: "zoom"}`. In the viewer, the node's box takes one-pointer drags (turn), two-pointer pinches and the wheel (zoom), and the arrow and +/− keys. Values stay within declared ranges, and an undeclared pitch is held within ±89°. The orbit area sits beneath other controls, so a slider or drag handle inside the drawing still works. Playback continues.
- **Opt in, node by node.** Nothing is interactive unless the beat says so. The interaction guide now opens with when to make something interactive, and prefers the thing itself to a widget.
- **A "3d" guide** gives the recipe: project with camera3d, give depths, take yaw and pitch as props, orbit instead of camera sliders.
- **Tested.** A browser test orbits a session-written cube by dragging and reads the yaw change in the event log.
- **Still open from its report:**
  - a Surface or mesh component, with colormaps;
  - a clock param that keeps time running after a turn ends;
  - the lint measuring drawn geometry across animations, not declared bounds;
  - `at` with an offset;
  - a Plot that reveals up to a param;
  - frames at a word and a film contact sheet through MCP;
  - a point-cloud primitive;
  - an axis triad;
  - shared modules between session components.

**From vizmode-test-3's use of orbit (b5 of its session).**

- **Unknown props were dropped silently.** Zod object schemas strip keys they don't know. A check run against an older library version swallowed the session's new `probe` props without a word. The evaluator now warns: "Box has no prop "lable" (did you mean "label"?), so it is ignored". Replaying recent sessions found five Arrows with `dash`, which Arrow did not have, all drawn solid. Arrow now takes `dash`.
- **A focus ring during mouse drags.** Focus set from code at pointerdown counts as keyboard focus, so the ring showed for the whole drag, on orbits, sliders and drag handles alike. Controls pressed by pointer now focus with `focusVisible: false` and carry a class that hides the ring until a key is used.
- **The orbit area.** It followed the declared bounds, so parts of a drawing that spilled past them couldn't be grabbed. It now covers the node's visibly drawn extent.
- **No hint that a drawing turns.** An orbit area now shows "↻ Drag to turn" when it first appears, gone at the first touch or after 4.5 s.
- **A frame at given param values.** Assigned to the agent building frames and film over MCP: a `params` override on scene_frame and scene_film.

## Delegated work, merged after review (2026-12-05)

Work is delegated to subagents, with the maintainer staying critical: an agent's diff is only as trustworthy as its review. Four agents each work on their own branch in a git worktree. Each diff is read, checked and looked at before merging.

**Agent C: seeing motion through MCP.**

- `scene_frame` takes `at` (a word, with step grammar) and `params`.
- `scene_film` returns a labeled contact sheet, 8 frames by default, with `from`/`to` words and `params`.
- The film logic moved into core (`Session.film`, `core/src/film.ts`), shared with the CLI. Labels are shaped into outlines, so a host without system fonts still prints them.
- Its choice: frames spread evenly rather than at change starts, because a change hasn't visibly begun at its start. Reviewed and kept.
- Its find: the browser tests bound fixed ports, so parallel worktrees collided and one run hung for 15 minutes. Now fixed.

**Agent A: clock params.**

- `"clock": true` counts playback seconds from its value, across the chapters after the one that declared it. A frame stays a pure function of chapter and time.
- The viewer keeps clocks running while a chapter rests at its end, stops them when paused, and carries them across into the next turn.
- Animating, sliding, dragging or orbiting a clock is refused with one shared explanation (`clockRefusal`).
- Its find: the viewer dropped the user's slider and orbit values the moment narration ended, so an orbited view snapped back. Now fixed.
- Not handled: lints at later clock times, a drag path traced while a clock moves it, and Desktop views inheriting clock time from the view above.
- **Merge resolution.** A clock is refused as a frame override too, and a still's clocks read at its moment and win over overrides.

**Seen in agent C's film of vizmode-test-3's b6:** the strain map hides the title "A strain map" for the first 13 s, and no lint flagged it. Queued: warn about text hidden under another node's later, filled shape.

**Agent D: Surface, Points, Axes3D** (`scene/src/three.ts`). All three take yaw, pitch, dist and scale, so orbit drives them.

- **Surface** is a wireframe z = f(x, y), with the formula in the expression language and params, colored by height through "height", "diverging" or "viridis". A 32×32 grid evaluates in 0.27 ms and a whole frame in 1.6 ms.
- **Points** places n dots by formulas of i and n, with fog for depth. **Axes3D** is a triad with TeX labels.
- **Boxes** hold the drawing at every yaw, so turning never moves a neighbor.
- **Colors** are quantized to 65 steps per map, so an animating surface doesn't grow the renderer's paint cache without limit.
- **Checked by eye:** renders in both themes, including a descent path of Points on a loss Surface.
- **Limit:** depth sorts within a node, not across nodes, so Points on a Surface draw over its near rim. The 3d guide is now about 1,300 tokens.
- **Merge:** agents A and D both fixed the orbit browser test's early read of the event log. A's version is kept.

**Agent B: the drawn-geometry lint, `at` offsets, Plot reveal and clipping, and the vanishing Plot.**

- **The lint measures what's drawn.** Edge, off-camera and caption checks use each node's visible marks. For each numeric `animate`, validation lints the state 25%, 50% and 75% of the way, reporting each warning once from its worst frame ("while yaw animates to 65 (step 4): …"). Cost on the heaviest session: 191 to about 460 ms over five beats.
- **Offsets.** `at` and `inside` take `"offset": [dx, dy]`.
- **Plot reveal and clipping.** Plot takes `from`/`to`. Curves clip at the range edges by bisection, so a curve leaving the range ends on the edge. A partly drawn curve samples on the full range's grid, so it doesn't shimmer as its end moves.
- **The vanishing Plot (vizmode-test-4).** Out-of-range points stretched Plot's layout box about 20 units, so `at: right` pushed the axes off screen. Such points are now left out, with a warning through a new `ctx.warn`.
- **The crash behind it.** resvg panics, aborting the whole process, on a translucent shape wholly off the canvas. `frameToSvg` now leaves out off-picture and non-finite marks, and a test reproduces the panic.
- **Merge.** `settle` takes evaluate options, so A's clock still passes `{ params }`. The guide keeps D's, B's and C's pitfalls.

**Agent E: editing committed beats.** A story the model can't correct keeps every mistake it commits, or is remade whole for one wrong word, so a committed beat must be editable.

- **Replace.** `scene_beat` and `scene_check` take `"replace": "b6"`. The beat keeps its id. It is checked over what the beats before it leave, then every later beat is re-checked over what the new b6 leaves. Any failure rejects the edit whole, with errors naming the later beat, step and node.
- **Remove the latest.** `scene_remove_beat {"beat"}` removes only the latest beat and names what to do instead for an earlier one.
- **Narration.** Lines whose text didn't change keep their audio, matched by text.
- **Components carry forward** from an edited beat. This departs from my brief, for good reasons: otherwise a fixed component reverts at the next beat, and one newly added could never carry on. Library versions are append-only and never removed.
- **Viewers.** Open viewers get `replace` and `remove` messages. In-chat views now look for changes with a cheap stamp, since they have no socket.
- **Events** from before an edit are marked as such in the readout. Plays of an old version don't count for the new one.
- **Its find:** `FileStore.save` shared one temp file per process, so two overlapping saves could fail a rename inside an unawaited narration task and crash the server, about one run in twelve. Saves now take turns.
- **Merge.** The story moved out of `#append` into `#submit`, so a replace can carry a story too. The readout's new story line updated one of its tests.

**Agent G: lint gaps** (from the cell, kernel and strain-map sessions). The lint moved to `scene/src/lint.ts`, with point-in-shape geometry in `region.ts`.

- **Camera noise.** A zoomed camera collapses off-view nodes into one line.
- **The missed crossing.** Its root cause: wrapped text was boxed as one block, shrunk by a fraction of the whole block's height, and only stroke centerlines were tested. Now each line of text is boxed, stroke half-widths count, and rows of dots count as lines.
- **Hidden text.** Text under a later node's fill is warned, naming both. b6's strain-map title now warns.
- **Containment.** Opt-in `"within"` warns when a part pokes out of its container or overlaps a sibling.
- **`inside` overflow** is warned automatically.
- **Short arrows.** An arrow whose shaft hides behind its head is warned.
- **Timing** unchanged on the heaviest session.

**Agent F: diagram parts** (`scene/src/parts.ts`, `callouts.ts`).

- **Names.** `"node.name"` resolves to a declared part, then an anchor, then a keyed element of the drawing, everywhere a node is named: relations, Connector ends, Callouts, `@` expressions, focus and pulse.
- **Placing by origin.** `{"origin": …}` puts a component's own 0,0 at a point.
- **Rotate.** Node-level `rotate` turns about the box center and swings when set.
- **Focus and pulse on parts.**
- **Edge-side `at`** fixes only its own axis when another relation fixes the other.
- **Callouts.** One node labels a whole figure: labels stack outside it level with their parts, without crossing leaders. Checked by eye on the cell session: clean, textbook-like.
- **Merge.** Callouts' imports moved to `lint.ts`, and two stale imports were dropped.

### Agent H merged: authoring polish (2026-12-05)

Merged `3d97f2f` from agent H:

- per-curve Plot entries with their own color, reveal and end label;
- plain-text axis labels, with TeX in dollars and a warning when a plain label looks like TeX;
- Box `caption` and wrapping at a `width`;
- stagger by a word list, one word per item;
- Code lexers for C, C++, Rust and Go;
- `scene_frame` saying what moment it drew;
- an error naming the later step when a step uses a node before its add.

It found and fixed three defects:

- `"stagger": true` was parsed and taught but never played.
- An emphasis step (focus, pulse) overwrote a node's entrance progress while it arrived.
- The overflow lint missed text wrapping to more lines than its shape's height.

Its regression replay is worth repeating for future agents. It checked every committed beat of all 17 sessions on disk with the old and the new code. Errors and warnings were identical, except one overflow warning that wrapping now cures.

Conflicts on merge, both resolved by keeping both sides:

- the motion guide's ease line (my "snap" note) against its new ONE BY ONE section;
- my snap test against its stagger test, at the same place in player.test.ts.

224 unit tests and 7 e2e passed on the merged tree. In t8 b2, "day one" writes on garbled for one frame at its final end while the dashed curve draws on; that's queued.

### The small-fixes batch merged (2026-12-05)

Merged `36cb14b`: 26 small fixes from six test reports, done directly rather than as issues, since a small fix costs less to make than to file. The full list is in the merge's commit. The ones that matter most are three broken states `scene_check` had let through:

- a glyph the font lacks, now drawn from JetBrains Mono, or left out with a warning, never an empty box;
- a Slider label over its readout, now cut with an ellipsis and a warning;
- a Plot line striking a tick number, now warned of.

Decisions I accept:

- Removing a layout warns about the items it leaves, rather than removing them. Removing them broke a committed beat in the replay: the toilet session's b3 keeps one item of a removed Row on purpose.
- CLI pictures without `-o` go to a fresh temporary folder. On merge I moved my new `poster` command onto the same helper; it had defaulted to the working directory.

Replay of all 19 sessions on disk: identical, except two added edge warnings on the cell session's b2, as intended.

**A defect of my own it surfaced.** `pnpm run check` failed at HEAD: my README commit had swept the uncommitted spike's `packages/host-cf/package.json` into the repo, and that package has no tsconfig. My verification had hidden it, because I filtered out every line mentioning host-cf to skip the spike's noise. That filter is gone. The next commit takes the file back out of the repo.

### Feedback from the music explainer, and a check that runs states in play order (2026-12-05)

A Desktop session wrote "why the major scale is special" and filed a report with scene_feedback. It found three bugs:

- **The beat's readout was stale for its story.** `#name` ran after the readout was built. The story is now applied first: once planned, a commit cannot fail.
- **"Too quick" fired on snaps,** which are jumps on purpose. Snaps are now exempt.
- **The check passed a layout that broke in the viewer.** The real cause runs deeper:
  - The check validates a beat's states in script order, while the viewer plays steps in word order.
  - A step written last but timed earlier, like a Row "at start" after its items, made the viewer show a state the check never saw.
  - The check now also evaluates the states as they play, whenever the order differs, and names the step and the steps it plays before.

**Replay.** Of 170 committed beats in all saved sessions, the play-order check finds about eight distinct beats with such a state. Their own viewers had reported exactly those errors while playing: "butter", "kit", "oldbuf", "events", "trs". So the check finds real shipped breakage, not noise.

**Old beats.** Re-checking later beats after an edit reports their play-order problems as warnings, so an old problem doesn't block an edit that didn't cause it. A beat being committed gets them as errors.

## Authoring ergonomics merged (2026-12-06)

Merged `c4beef2`:

- **#39, components stay pending from a check until a commit.** A later check can send only edits to them. A commit that leaves them out takes them, and says so ("It took Gear as last checked"); every check and rejection lists what is pending, and `"Gear": null` drops one.
  - Pending lives in the server process, so a check still stores nothing. Hosted, it must move into the story's storage, since an object can be evicted between a check and a commit (PLAN.md).
- **#67, a story lexicon:** `"story": {"pronounce": {"Vercingetorix": "Ver-sin-JET-or-ix"}}`.
  - **What reaches the voice:** the respelling goes to the voice only and the caption never shows it. ElevenLabs' timing is mapped back onto the caption's characters, so word anchors still fire on the word.
  - **Why plain respellings:** phoneme tags work only on some models, and dictionaries live on the account.
  - **Changing the lexicon:** only the lines whose spoken form changes are spoken again. The agent confirmed it with two short real calls and two transcriptions.
- **#72, recall from an earlier scene:** `carry` also finds a node from any scene before the one just left, keeping its id, so later changes morph.
  - **One behavior change:** nodes new to a scene now fade in during the second half of a cut instead of appearing at once. That changes mid-cut film frames only; no end picture changed.
- **#27, shared modules:** a camelCase library entry is a module that components import as `"./palette"`, linked by one linker (`scene/src/link.ts`) locally, in the viewer and in the hosted engine. Editing a module warns of the components it changes. The viewer's interpreted path (used in Desktop) is covered by the linker's unit tests only.
- **#10:** an inline Shape takes `anchors`.

**Merging onto hosted step 2** took integration, not just conflict picking:

- Core now imports from the MathJax-free `@vizmode/scene/fold`, but the authoring branch imported the module-name helpers from `link.ts`, which imports the standard library. I moved `isModuleName`, `MODULE_NAME` and `moduleImports` into `scene/src/modules.ts`, which loads nothing, and export them from the fold entry and from `link.ts`.
- The hosted engine entry keeps hosted's job dispatch and `withStandard`, and links with authoring's `linkLibrary`.
- The change warning stays an engine-answered fold (`#folding`), now module-aware.

The `@vizmode/core/hosted` bundle is 0.80 MB minified, still with no MathJax. 847 unit tests passed.

## The check rejects a picture broken partway through an animation (2026-12-06)

**The gap.** The drill-down agent found that the check samples an animated param at 0.25, 0.5 and 0.75 of its way, but `Warnings.add` dropped everything but warnings. An error at a value the param only passes through (a Dot at `[pow(-1, k), 0]` as k goes 0 to 2) passed the check, and the node vanished for that part of the playback, against "never show a broken state".

**The fix.** Those errors are now reported, named with the value they happen at (`while k animates to 2 (step 3), at k = 0.5: node "dot" …`):

- in a beat being committed, as errors;
- in an older beat checked again after an edit, as warnings, as out-of-order states already were.

The option that chooses between the two covers both cases now, so it is renamed from `playOrder` to `inMotion`, through the engine job and the hosted scripts.

**Verified:**

- Two tests, which fail without the change.
- A scan of all 170 committed beats, validated both as new and as rechecks, found none with such an error, so no existing story changes.
- 945 unit tests passed.

## Lint at zero, and two text bugs it found (2026-12-06)

Merged `58a8145`, which fixes all 44 oxlint warnings in code, with no rule changed and two inline disables. Both disables are where the browser tests patch `AudioBufferSourceNode.prototype.start`, which no subclass can reach. Two of the warnings were real bugs:

- **Code columns.** A Code panel counted columns in code points, but the monospace font draws one grapheme per cell. So a combining accent or a variation selector pushed every later token on its line one column right, along with its emphasis box, anchors and parts. Columns are now graphemes (`Intl.Segmenter`), and ASCII is still counted by length.
- **Narration timing.** `timingFromAlignment` kept one start per code point, while word offsets count UTF-16 units. So a character beyond the BMP (𝔽) made every later word start one character late.

**Tests:** both fixes have tests that fail on the old code.

**Replay:** identical verdicts and byte-identical pictures. No stored beat has text where the units disagree.

**On merge:** the audience group's new test brought two more warnings, which I fixed the same way. Lint prints none. 1020 unit tests and 21 browser tests passed.

## What the model reads, rebuilt for clients that defer and truncate (2026-12-06)

Claude on claude.ai made almost no use of visuals, and a CRISPR story came out as annotated letters. Merged `70d19b7`.

**The hosted server was not the cause.** A word-for-word dump of everything the model reads (tools, instructions, primer, guides, library, readouts, rejections, warnings) matched local but for the session argument.

**The causes were the clients.** From open issue reports, since Anthropic doesn't document it:

- claude.ai drops a server's `instructions`;
- it defers connector tools until searched;
- Claude Code cut the 32,247-character scene_beat description well before its component index, guides and example.

What survived taught nothing about drawing, and its only example was a plot, a formula and a slider.

**The fix:**

- **Every description under budget:** every description and the instructions fit 900 characters, under the smallest documented limit (OpenAI's 1,024 per function description). A test enforces it.
- **The manual:** the primer is now the manual, returned whole by `scene_guide` with no topic, since tool results arrive whole everywhere. It opens with DRAW THE THING: draw the thing itself, and if no standard component draws it, write one.
- **Short descriptions** send the model to the manual and list the colors.
- **Color errors** suggest the nearest name.
- **A words-alone warning** fires when a beat ends with only text, formula or box nodes. In the replay it fired on 43 of 199 committed beats, none of them in stories that draw with their own components.
- **No topics** are named anywhere (PLAN.md).

**The before-and-after test:** in a clean room (`claude -p`, no CLAUDE.md, instructions stripped, tools deferred as on claude.ai), the same three prompts. About $11.30.

| Prompt          | Before                        | After                                                                           |
| --------------- | ----------------------------- | ------------------------------------------------------------------------------- |
| Rocket equation | a box labeled "rocket + fuel" | a drawn rocket with labeled parts, its equation and plot tied to a slider       |
| CRISPR          | letter tiles                  | a component with the protein, the guide strand, the strands parting and the cut |
| Heat pump       | 36 boxes and arrows           | a drawn refrigerant loop, fluid flowing and changing color                      |

**On merge:**

- **A real bug, caught by the new test:** the hosted-matches-local test caught one on its first run. Component manifests did not carry `aliasOf`, so the hosted manual would have listed the retired Dog, Bird, Rodent, Pour and Heap. Manifests carry it now.
- **The components guide** kept the new framing with the current rig names.

This supersedes the earlier entry saying the core lives in scene_beat's description.

## Five gaps from test sessions (2026-12-06)

Merged `cc090fd`, closing #109–#113. The one conflict was the manual's component sentence, where the Rig and Helix each added a name; both are kept.

- **#112, Helix:** strands wound round an axis, with rungs, unzipping, cuts, marks and missing rungs, drawn in 3D with depth cuts and fog. The parting was reworked twice from the pictures.
- **#111, Strands:** gain `fog`, a seamless gradient along each stroke. The default is 0, so stored stories are unchanged.
- **#109, labels on parts that move or turn:**
  - `*` in a node's names picks the part that shows most once its step has happened. The beat is stored with the pick, so the label holds to that part.
  - Callouts take `approach`, and a leader that would run along a long line slants to 45° on its own.
- **#110, every keyed part:** `"parts"` on scene_check and scene_frame lists each keyed element a node draws, with its middle, size and depth.
- **#113, pictures at chosen words:** scene_check `"at"` draws the beat as up to 11 words begin, then its end. CHECK_PRIMER is at 876 of 900.

**Verified:** all 199 stored beats, re-rendered and re-checked, are identical before and after.

**Left:** no layout lint mid-motion (the `at` sheet showed two crowding labels the lint can't warn about), and `*` works only in props.

1570 unit tests and the live and effects e2e passed.

## Correctness from test sessions: #129–#131, #117–#119 (2026-12-06)

Merged `4dd0331`.

- **#130, ♥ lost its key in the in-chat view:**
  - **Cause:** the view's fonts were cut to a fixed range list that omitted U+2600–26FF, and Cyrillic, combining marks and more, so the view marked those characters missing while the server drew them.
  - **The fix:**
    - one list, `FONT_RANGES` / `isDrawable` (scene/font-files.ts), cuts the view's fonts (viewer/scripts/cut-fonts.ts) and bounds what the shaper draws anywhere;
    - dingbats and circled numbers were added (+43 kB);
    - text is NFC-normalized before shaping.
  - **The test:** `font-parity.test.ts` asserts identical keys, SVG, boxes and issues with the whole and the cut fonts.
- **#129, "internal error" on a play-step mistake:**
  - **The fix:** an unguarded `playOf` is now guarded, and each step's checks run in a catch that turns a BeatError into a step-numbered message. A sweep of ~3,300 malformed beats then found `camera.center: "a"` committed and then crashed the readout; camera steps are now checked in beat-shape.ts.
  - **Also:** a square wave was added.
- **#131:** check's readout says what it checked against ("checked after b4, the latest committed"; "the latest scene_beat was rejected, so none of it is in the scene").
- **#117, #119:** carried nodes keep their sizes; each relation to a node left behind is dropped on its own, including expression reads (`relationNodes`).
- **#118:** scene_guide with no session no longer makes a story (`EXPLAINER_FREE_TOOLS`).
- **Replay:** of the 35 stored sessions, one changed, as intended: a dog keeps its 0.8 scale.
- **Follow-ups:** #144 (MathJax fonts in the view), #145 (a committed beat must never read as an internal error).

1777 unit tests and the live, app, export, raster and opacity e2e passed.

## Forgiving timing words, anchors, part names, reach: #133, #136, #99, #116 (2026-12-06)

Merged `cd2c851`.

- **#133:** an `at` word not said exactly is matched loosely, ignoring case, surrounding punctuation, a possessive and a plural (stems of 3+ letters), and only when exactly one form is close. Otherwise the error names the forms. `over: "end"` runs to the line's end unless the line says "end".
- **#136:** focus or pulse on an anchor draws a ring there with the node kept lit. Dimming the figure under a ring read murky, so the agent chose from pictures. I rendered `focus: "bob.chest"` and judged it clear. Rings sit over the drawing, outside lint and camera.
- **#99:** `suggest()` never offers the given name and searches every key. A wholly clipped element says it draws nothing here.
- **#116:** a reach that stops short warns by how much, from where, and what reaches (Rig suggests `bones`).
- **Replay:** across 35 sessions and 199 beats, timing, end-frame marks and check messages were all identical. Looser matching only applies where an exact miss used to be an error.

## Warnings that cried wolf: #120, #121, #122, #132, #137 (2026-12-06)

Merged `6784e52`.

- **#120:** a rim (the same path drawn wider beneath) is judged with its fill. An `outline` prop on Person, Quadruped, Avian and Rig rings the figure, and the warning suggests it with a color. Hair at 1.18:1 and the dog's nose at 1.6:1 still warn, being fainter than the owl's bones (1.48:1), a confirmed defect. I agree with keeping them.
- **#121:** no wrap warning when the given height holds the lines, though self-broken text that wraps further still warns.
- **#122:** Person `labelSize`, and small-text warnings name the prop and a value.
- **#132:** letters are measured along their own axes. Across a sweep of 18 slabs × 5 angles, disagreements went from 10 to 0.
- **#137:** a version note names a beat once, until it's back in step.
- **Replay:** the 199 end pictures were byte-identical. One warning changed, as intended (#137).

## Menus that open to a finger beside them (2026-12-06)

Merged `75f4125`, closing a report that tapping the ellipsis beside a story in the list on /mine did nothing.

- **Proven in the iPad simulator with real UIKit touches:** a tap just beside a 32px trigger gave its pointerdown to the row and Safari moved only the click onto the button. Radix DropdownMenu opens on pointerdown and dropped that click.
- **`useClickToo`** (`@vizmode/ui/react/click-too`) opens on a click no press handled, keeping long-press and keyboard as Radix has them.
- **Coverage:** the site's Menu and the player's Chapters, Download and Sources menus. Popover, Dialog and Select triggers already open on click.
- **Tests:** WebKit touch tests that fail on the old code (in Chrome, CDP touch can't reproduce it).

## Patching a committed beat: #134 (2026-12-06)

Merged `7d675b7`.

- **The evidence:** 18 real `replace` calls diffed against what they replaced. Most changed 1–3 steps, mostly timing words, placements in lists, one node in a multi-node add, a label entry, or an expression substring. Step-addressed `{step, props}` edits reach almost none of that.
- **The form:** `{"replace": "b4", "edits": [{"old", "new", "all"?}]}` against the beat's JSON as committed.
  - Spacing outside strings is ignored, and a match never splits a number (a test caught 0.7 matching inside 0.75).
  - It resolves to the whole beat before check and commit, so commit-whole-or-refuse holds.
  - Edits apply to the committed beat, never a check's attempt.
- **Reading the beat:** `scene_get` with `"beat"` shows its JSON one step per line, so edits work on beats the model never wrote (forks, resumed conversations).
- **Library edits** share `edits.ts`: a miss quotes the nearest text and the edit that changed it.
- **Accepted additions:** the agent's own `"all": true` (several box widths was the cited failure) and `scene_get`'s `beat`.
- **Replay:** all 199 stored beats round-trip through a no-change patch. 1821 tests passed.

## Component helpers: #135, #138 (2026-12-06)

Merged `87c9f50`.

- **`labelAlong(line, t, text, opts)`:** resolved at flatten, so it sees the whole drawing. With no side given, it takes the clearer side by letters crossed, stroke length and fill coverage. It's keyed after the line.
  - **A known trade-off:** an unsided label on a line a param turns can jump sides, and the guide says to give `side` there.
- **`arrow()`** takes `label`, `labelSide` and `labelSize`, the label sitting outside its bend. Unlike the Arrow node's left default, a straight arrow's "auto" label picks the clearer side.
- **`between(s, a, b, fade)`:** smoothsteps centered on each end, so adjacent phases sum to exactly 1. ±Infinity leaves an end open.
- **`sweep(t, route, width)`** returns `{at, angle, passed, distance}`, and `passed` ends straight across the blade (mitered corners).
- **Guide pointers:** computed gradient stops, trails of computed points, and fit and fill against bounds.
- **What I checked:**
  - **The pictures:** ten vectors labeled clear at every angle; a painted area ending exactly under a blade through two turns.
  - **The replay:** 199/199 beats identical (end frame, film and check).

## Faults told plainly, and readouts that never contradict a commit: #145, #149 (2026-12-07)

Merged `8189f0d` and `ddbdd88`.

- **#145, a committed beat is never reported as failed:** readouts are built part by part (`readoutPart`), and a failed part reads as one line. Anything after a save is guarded and reported as a note: "b1 is committed, but after that VizMode failed at …: do not send it again". Saves that fail are rolled back.
- **#149, faults before a commit:**
  - **Plain sentences:** a failure inside VizMode before a commit is now one sentence (what failed, that nothing was committed, what to do), with the stack sent to the host's error log.
  - **Every tool guarded:** `guardTools` wraps every tool, and a test calls each with a session that throws, asserting no frames leak.
  - **One save:** the story's fields are saved with the beat in one save, or rolled back with it.
- **A flaky test, open:** app.e2e's hosted turn-order tests ("play b2" logged before "ended b1") fail intermittently under heavy load, on main without any of tonight's branches too. The votes agent is finding the root cause.

## A last-word change runs long enough, a Plot's curves against its own labels, and Checklist width: #152, #153, #154 (2026-12-07)

On `worktree-agent-a81410ffd9b471f14`, on top of `14c8d4f` (keyed parts at any opacity, a struck Tone).

- **#152, "too quick to follow" on every animate keyed to a line's last word:**
  - **The cause:** an animate runs over its line unless told otherwise, so it ends at the line's end. Started on the last word, or `"at": "end"`, that leaves 0.25–0.45 s, so the value jumped and the check warned. The warning said to "run over a later one", and the last word has no later word to give.
  - **The choice:** fix the timing, not only the words. A span that ends at a line's end now runs at least as long as a change given no span (`DEFAULT_DURATION`, 0.9 s), on into the pause and the next line. That covers `"over": "line"`, the animate default, `"end"`, and "over" the line's last word.
    - **The rule:** naming the line's end never makes a change shorter than leaving it alone.
    - **Where it lives:** `toLineEnd` in schedule.ts, resolved late against the line's real audio, as every span is. Beats still hold no seconds, and the model needn't know.
  - **Why not just reword the warning:** that would have kept every author learning the workaround one step at a time. With the floor, the right thing happens unasked.
  - **The warning that remains** is for a span over a word inside a line. It now names the line and gives the fix that always works: `step 2 (pulse "code") in line l1 runs 0.4 s over "climb", too quick to follow; give it "over": "line" to run to the line's end, or start it at an earlier word`.
  - **Overlap:** a change carried into the next line hands off smoothly to one there on the same param. The later animate starts from the in-between value, which settles continuously as the first finishes.
  - **The primer** says it in one clause: `"over": "line" (run to the line's end; begun on its last words, on past it, long enough to see)`.
  - **What I checked:**
    - **The film:** an 8-unit slide keyed to "across" crossed in about 0.35 s (3 frames) before and 0.9 s (7 frames) after.
    - **The replay:** of 199 stored beats, 4 changes in 3 beats now end 0.02–0.38 s later. No beat got longer, both stored "too quick" warnings are gone, and errors are identical.
- **#153, a Plot's own curve through one of its points' labels:**
  - **The cause:** `lintCrossings` skips a line and a text of the same node, and a Plot's curves and its point labels are one node's drawing.
  - **The fix:** `crossedLabels`, in Plot's render beside `struckNumbers`. It checks each point label against each curve and line of the same Plot, as the lint judges a crossing between nodes:
    - through the label's box, shrunk by 18% of its line height;
    - or through the ink of two of its letters. The letter boxes are computed from prefix advances and match the drawn glyphs within 0.005.
  - **Not warned, by design:**
    - **A curve through the point itself.** Its label sits on that curve, and the curve must leave the dot somewhere. It counts only past the label's stand-off (the dot's radius, the gap, and half the text size), and only by a letter it strikes.
    - **A curve ending at the point**, as at a curve's `to`.
    - **A curve's own label.** `curveLabels` already places it clear of every curve.
  - **The message** suggests the first of above, right, below and left where nothing crosses, or else says to move the point or end the curves with `from` or `to`. A node keeps one warning per prop, so every crossed label goes in one warning. The replay caught this: a second point's crossing was being dropped.
  - **What I checked:**
    - **The pictures:** the reported log-log case warns, and its suggested `"labelSide": "right"` is clear. A point at a curve's `to` end, a point starting a curve, and a curve's label are quiet.
    - **The replay:** new warnings on 5 beats in 2 stories, each looked at. All were real: curves through the "d" of "width: P", the "on" of "prediction", "relief", and "then fades".
    - **One false alarm, fixed:** a first version also flagged "reading z" beside a peak, its curve passing under the "e" in the descender band. That is what made a curve through its own point count by letters only.
  - **Cost:** it runs in render, so on every frame of a drag too. Clear labels cost nothing measurable. A crossed one costs about 0.35 ms a frame, for the side search and letter ink: a Plot with two went from 1.1 to 1.8 ms.
- **#154, Checklist `width: 9.5` wrapping at about 6:** not reproduced.
  - **The measurement:** with three fixed long steps, the widest wrapped line is 5.3 at width 6, 8.6 at 9.5, and 9.6 at 11. Each is within `width` minus the badge column (0.65 at the default size), short only by the next word.
  - **The pictures:** at each width the steps wrap at a ruler drawn `width` long.
  - **The report's story** (the Riemann proof, gallery `C4SLxUeJcGmi`) ends with width 11 and shorter steps. Its step "Find numbers divisible by the right primes" wraps at 7.9 at width 9.5 because "primes" would run past 8.8, so "about 6" was likely judged by eye.
  - **Kept:** a test pins the wrap to the width.

The full unit suite passed: 2359 tests, 1 skipped. Of the host-local e2e suite, 54 of 57 passed and 2 were skipped. The one failure is "in WebKit, sound cut off mid-turn pauses, and a click brings a fresh context". It fails the same way with these changes reverted and with main's tones.ts, so it was already failing before either branch. The page's contexts end as closed then running, as they should; only the server log's "a fresh context replaced one" line is missing when the test reads it.

## No beat insertion (2026-12-07)

Asked whether an agent could add an intro before b1 of a finished story, the plan first prioritized insertion (#155), then decided against it, because recreating the story is what keeps it seamless. A story is one continuous telling, each beat starting where the last ended and its narration building on what came before; a beat added afterward can satisfy every check and still read as a patch. To add an opening, the agent recreates the story. The insertion agent was stopped before committing anything, and #155 is closed as not planned.

## Errors that teach, diagrams count as drawing, and two features surfaced: #158, #159, #165 (2026-12-08)

On branch `errors-that-teach`. The source is hosted feedback `2026-12-08T18:10:27.377Z-a6b2c2ab`, from a claude.ai session that built about 23 stories on one product's internals. Each item was reproduced first with the CLI and then a failing test.

**#158, errors written for the model:**

- **An Arrow or a Line given node ids:** this was the session's commonest mistake. It used to read "prop "from": expected tuple, received string". Now it reads `Arrow takes points, [x, y] or {"$": "@a.right"}; to join two nodes, use a Connector, whose "from" and "to" are node ids`. The text is a zod `error` on the end schema (`endSchema` in std.ts), so a point of the wrong shape keeps the plain message.
- **Placement that fixes an axis twice:** the refusal now names the earlier relation and the axes each one claims. It then gives a fix that keeps what both meant (`axisClash` in layout.ts):
  - An `align` across a beside's side becomes the beside's own `align` and `with`, written out: `{"beside":"parse","side":"right","align":"start","with":"title"}`.
  - An edge such as `{"at": "left"}` against a beside on the same axis: drop the beside and pair the edge with `{"align": "centerY", "with": "a"}`. This is the session's "at + centerY". A test checks that the suggested fix places.
  - A corner `at` against a one-axis relation: use the corner's edge alone, `{"at": "right"}`.
- **A word said twice, where `at` caught the earlier one:** the as-played error ("it plays before step 4 (add "c")") now adds `"effort" is the first "effort" in line l1, before it; write "effort#2" for the one after`. The occurrence it names is the first one said after every step it overtook has started. In another line it is written `"l2:effort"`.
- **Prop names other components use:** `suggestProp` (suggest.ts) falls back to groups of names that mean one thing. Box `title` suggests `label`, Group `label` suggests `title`, Text `fontSize` suggests `size`, and so on. A required prop given under another name is an error, and it now says so: `Code: prop "source": … ; it was given "code", which Code calls "source"`. The report's "Arrow has no gap" needed nothing: Arrow takes `gap` on main.
- **Pending components:** the confusing state was a new component sent in a check that failed to compile. Nothing of it was kept, so a later beat found it "unknown" with no reason given. The session now remembers such names in memory (`#unkept`). The unknown-component error says why: `the check that sent Disc was refused for a compile error, so Disc was not kept; it is neither committed nor pending, so send its whole source in "library"`.
  - **Overlap with #157:** `Session.componentStates()` returns one line for readouts: `components: Disc committed, a check's changes pending; Ring pending (as last checked; the next beat takes it unless it names it); Bad not kept (…)`. The readouts in tools.ts and snapshot.ts are being reworked for #157, so the line is not yet wired into them; that work can adopt it.
- **The title limit:** scene_beat's and scene_check's `story.title` field describes it ("up to 80 characters"), and so does the manual, both from `STORY_TITLE_LIMIT`. The description field gives its 400 too.
- **A line over 280 characters:** the warning now says where to split it: `end one after "every tool result in order."`. The split aims at pieces of about 200 characters. Each break goes at a sentence's end near its mark, or failing that a semicolon, colon or dash, then a comma, then any space.

**#159, "ends on words alone" on diagrams:** core/src/drawing.ts now counts these as drawn:

- the diagram forms: Staircase, Graph, Tiers, Cycle, Funnel, Quadrant, Bands, Timeline and Scale;
- a Table with two or more columns and rows;
- a line joining two different nodes: a Connector, or an Arrow whose ends both read nodes (`{"$": "@a.right"}`).

An Arrow in open space, or with both ends on one node, still joins nothing. A Box with no label or caption, such as a bar, counts as no words. The warning stays for Text, Box, Math, Checklist, Notes, Brace and Module with nothing relating them. When it fires, it now names Connectors and the diagram forms as well as a component of one's own.

- **The replay:** all 43 stored sessions (238 beats) were run through `wordsOnly` at each beat's end, from copies. The warning fired on 48 beats before and 20 after. 28 stopped and none were new.
- **What still fires:** I looked at four. A row of six labeled boxes is right to warn. An hourglass of stacked boxes is what Funnel draws. A layered stack of boxes with a dashed divide is Tiers or Bands. A two-by-two of boxes with hand-drawn axis arrows is a Quadrant. All four are words standing in for a form that draws, so I judged the warning right on each.

**#165, guides:**

- **Labels against bars:** the diagrams guide shows a Grid with `"align": ["end", "start"]`: labels flush right, label-less Box bars flush left, all starting on one line. It also says that Row and Column take one `align` across the way they run. The example was rendered and checked before it went in.
- **Confidence marks:** the sources guide now opens with HOW SURE EACH CLAIM IS. "verified", "reported" and "contested" draw a check, a ring and a question mark (rendered to confirm). The guide maps documentation and articles to "reported" and an inferred claim to "contested". Its index line says it is for any story built on research, and the manual's `say` line says to mark every claim in one.

Tool descriptions stay within DESCRIPTION_BUDGET; the depth went into the guides. pnpm check and lint are clean, with zero warnings. The unit suite passed, 2527 tests with 1 skipped, and so did the host-local e2e suite, 65 of 65.

## Fewer tokens a beat: commit what was checked, and lean readouts: #156, #157 (2026-12-08)

A claude.ai session built about 23 stories in one conversation and hit context compaction. Its report named two costs: each checked beat was sent twice, and every readout repeated the standard component list and the steps.

- **#156, `"checked": true`:** scene_beat commits the beat the story's latest scene_check checked, without sending it again. scene_check takes the same input, to check that beat again.
  - **Edits:** `"edits"` beside it change the checked beat's JSON first, one step per line, as scene_get shows a committed beat. `"library"` and `"story"` may come too, merged over the checked beat's. Edits to a component's source go through `"library"`, against what is pending. The patch code's edit-and-parse is shared: `editBeat` in patch.ts.
  - **What "last" means:** the latest scene_check of this story, the one the conversation is on. Hosted, a conversation has no identity the server can see (the 2026 protocol has no sessions), but each conversation works on its own story, so the story is the unit both locally and hosted. A check that never ran doesn't count: one refused for its "checked" or its edits leaves the latest check as it was.
  - **What it stores** (`CheckedBeat` in session.ts):
    - the beat as checked, with a patch already resolved and without what the check only drew (`sweep`, `at`, `parts`);
    - whether it passed;
    - each committed beat's id and commit time;
    - a digest of each pending component.

    The beat's library is dropped when the check changed what is pending, because pending then holds those components with their edits applied, and the commit takes them from there. Applying the edits again would apply them twice. Otherwise the library is kept as sent, and it reads the same against an unchanged pending set.

  - **Refused, saying why and what to send instead:**
    - **no check is held:** none was made in this story, or this process has none from before it started or before the story was last opened. A check of another story never counts.
    - **already committed:** the checked beat was committed already, and the message names the beat it became.
    - **the scene changed since:** a beat was committed, replaced or removed after the check. The message names each.
    - **pending components changed:** a rejected scene_beat changed them after the check, so the commit wouldn't take what was checked.
    - **the check found errors:** refused only when nothing came beside "checked". With edits, the fixed beat goes through the full check as it commits.
    - **unsupported keys:** a key other than edits, library or story, or a `replace` that differs from the check's.

    A reset forgets the check.

  - **Hosted:** the story keeps the check in a `Checked` table (migration 0008), loaded when the session opens, as `Pending` is, so it survives the object being evicted. Locally it lives in memory, as pending components do, and the refusal says so.
  - **The readouts:**
    - A commit says "It is the beat the last scene_check sent", and "with N edits" when edits came with it.
    - A check that passed ends `Commit it: scene_beat {"checked": true}.`
    - A check with warnings or errors says how to fix it without sending the beat again.
    - The primer, the WORKFLOW section of the manual, the beat and check descriptions, and the schema say it too. Both descriptions stay under 900 characters (890 and 893).
- **#157, lean readouts:** what reads the same on every readout is given in full only on the first readout a conversation gets of a story. That means scene_new, scene_open, the story's first beat, and an empty story's scene_get. The fixed text is:
  - every standard component by name;
  - the steps line;
  - how to read a box;
  - the list of shelves, while no category is set;
  - the poster's "choose one" hint;
  - the description the model wrote. A description the person wrote is still shown, since the model has no other way to see it.

  Every other readout gives `standard: 77 components, as listed before (scene_library lists them)`. An error naming an unknown component lists them all again, from the session's own library, since the Durable Object has none of its own. The full flag travels to the engine's readout job, which builds the readout in the isolate. The commit's note to keep the chat short says the same in fewer words.

- **Measured:** "How the 6502 works", replayed from a local session over MCP with the claude-code client: 7 beats, standard components only. Each beat is a scene_get, a scene_check and a scene_beat; then scene_get, scene_new and scene_open. The figures are characters of text content.

  |                            | before      | after             |
  | -------------------------- | ----------- | ----------------- |
  | scene_beat readouts        | 34,897      | 29,573            |
  | scene_get readouts (7 + 1) | 33,658      | 27,414            |
  | scene_check readouts       | 1,661       | 2,253             |
  | scene_new ×2, scene_open   | 6,140       | 6,140             |
  | **all readouts**           | **76,356**  | **65,380** (−14%) |
  | beats sent (check + beat)  | 35,672      | 17,948 (−50%)     |
  | **readouts and inputs**    | **112,082** | **83,382** (−26%) |

  Both columns were measured on 7551a73, before #158 and #159 merged. On main with them, #159 stops the words-alone warning on b1 and b7, and the after column totals 82,094.

  A later beat's readout went from 5,685 to 4,797 characters, and a scene_get from 4,692 to 3,800: about 890 characters of fixed text each. A check readout grew by 40 to 100 characters, for the line that says how to commit or fix without resending the beat. A story with larger scenes saves the same fixed text, a smaller share of its readouts, and more in inputs.

- **Not changed:** scene_beat's `structuredContent` still repeats the readout, for clients that show the model only that. A client that shows both pays for it twice.
- **Tests:**
  - `host-local/test/checked.test.ts` covers commit, edits, components (edits applied once), replacement, and every refusal: no check held, another story, a restart, already committed, committed, replaced or removed since, reset, failed bare and fixed by edits, pending changed, keys and replace beside it, and an edit that misses. It also covers a store that keeps the check across the session leaving memory.
  - `host-local/test/readouts.test.ts` covers which readouts are full over MCP: scene_get on an empty story, b1, scene_new, scene_open and an unknown component. It also checks that another story's check is refused, and it pins the saving: a synthetic 7-beat story costs under 0.7 of what it did, measured at 0.65.
  - `mcp/test/worker.test.ts` checks a beat, evicts the object, commits it with "checked", and is refused the second time. It sees the full list on b1 from the engine isolate, the brief form after, and the full list again on an unknown component.

## Carrying components to the next story: scene_new `library`, #170 (2026-12-08)

The first of the series work (#163; PLAN.md, "Series", "The MCP surface"). It is independent of series and ships first. `scene_new` takes `library`, a list of names of components and modules in the story the conversation is on. They are copied into the new story, with whatever they import or draw, so a story that follows reuses them instead of writing them again. No new tool.

**What comes:**

- **The library:** the one the source story's latest beat renders with, the library `scene_library` shows. Components a check left pending there are not carriable.
- **Dependencies:** each named entry brings every own module it imports (`"./name"`, read from the compiled `require`s and from the source) and every own component it draws with `use("Name", …)`, read from the source. A draw is read from the source alone because esbuild and sucrase call an imported function differently. This goes further than "what they import": a component that draws another would otherwise arrive broken. A component name built at run time is not found.
- **Where they go:** they become pending in the new story, as a check leaves components (`Session.carry`). The next check draws with them, edits apply to them, and the first beat commits them, compiled in the new story as any beat's are. Nothing else of the source comes: no title, sources or narration.
- **The pure parts:** `carryLibrary`, `checkCarriedInto` and `carriedLine` are in core's fork.ts.

**The answer** names what came and from where:

- `ok: a new story, empty, with 2 components and 1 module from "Lanes" (20261208-…): Seq, with Lane, palette, which it uses. They are pending, as a check leaves components: a check draws with them, edits change them, and the next beat commits them. Name it on its first beat.`
- The readout does not list pending components yet. `Session.componentStates()` is still unwired (#157), and once wired it will call these "pending (as last checked; …)".

**Refusals.** Each one says what was wrong and makes nothing, and the conversation stays on its story:

- **An unknown name** lists the story's own: `library: "Lanes" (…), the story this conversation is on, has no component or module named "Dot"; its own are Lane, Seq, palette. Standard components are in every story and need no copying. Nothing was made.`
- **A story with none of its own** says so.
- **An empty list** carries nothing and is a plain new story.

**With `from`** (decided here): the copy keeps its own beats and library, and the carried components join it as pending, for the beats added after.

- **A name the copy already has, with a different source,** is refused. Its beats draw with the copy's own, and the carried one would silently take its place from the next beat on. The model leaves that name out, or starts an empty story with `library` alone.
- **A name the copy has with the same source** is no change and passes.
- **Trust:** the copy's own components still ask for `trust` locally. What is carried never does, since it is the user's own story's code.

**Locally:** the source is the current session. Names are resolved, and a fork checked against them, before anything is written. Pending components here live in memory, as a check's do, so a restart before the first beat loses them.

**Hosted:** the Worker answers scene_new before the call reaches a story (service.ts, fork-ops.ts), so carrying happens there. Every check runs before the new explainer is made or the conversation switched.

- **The source story:**
  - the explainer named in scene_new's `session`, which must be the caller's (`s.has`);
  - else a 2025 conversation's current story (`StudioDomain.conversationStory`, which reads only);
  - else nothing, and the error asks for `"session"`.
- **scene_new's `session` argument:** hosted, scene_new now takes `session` (LEAVING_ARGUMENT, "The explainer this conversation is on, which the new one follows…"). The handler strips it, and model-text.test.ts compares it as it does the other tools' session. Before this, scene_new took none, so a 2026-protocol client could not say which story it was leaving.
- **The RPCs:** `StoryDomain.ownLibrary` reads the source for its owner only. `StoryDomain.carry` writes the pending components through the new story's session, into its Pending table, which survives eviction.
- **The answer:** the Worker tells the new story what was carried in `x-vizmode-carried` (names only, URI-encoded JSON). It deletes the header from incoming requests, and the story believes it only beside `x-vizmode-new`.
- **Clean-up:** an explainer that holds only pending components counts as "kept", so it is not cleaned up as empty.

**The parameter's description** names no topic and fits DESCRIPTION_BUDGET: `Names of components and modules in the story this conversation is on to copy into the new one, with what they import, so a story that follows reuses them instead of writing them again. With "from", they join the copy's own.`

**Tests:**

- **core/test/fork.test.ts:** resolution through imports and draws, in both compilers' forms; unknown names and an empty source; clashes with a copy, same and different.
- **host-local/test/fork.test.ts:** through `vizmode serve`: one component; one that draws another, which imports a module, checked, edited while pending, then committed; unknown names, with nothing made; an empty list; with `from`, joined and in a clash.
- **mcp/test/fork.test.ts:** in workerd: the same cases hosted, plus a call with no `session`, another person's story named as the source (refused, telling nothing of it), a `library` that is no list, and a 2025 conversation that names no session.

pnpm build, check and lint are clean, with zero warnings. The unit suite passed, 2535 tests with 1 skipped. The mcp e2e for the interface (in Playwright's Chromium through host-local/e2e/launch.ts) and for forking passed.

## Series, the AI's side: `story.series`, scene_series and readouts, #173 (2026-12-08)

Part 4 of the series work (#163; PLAN.md, "Series", "The MCP surface"), on branch `series-ai`, from main at ab406b2 (#171's studio aspect). Not merged or deployed.

**What the model has now, the same hosted and local:**

- **`"story": {"series": …}` on a beat:** a title or id joins the end of that series, a title the user has no series by makes a new private one, `{"title", "description"}` describes it too, and null takes the story out. A pasted link (`…/series/<id>`) works as its id.
- **scene_series (new):** with nothing, the user's series (title, count, reach, id, and where this story stands); with `"series"`, its stories in order with the session names scene_open takes; beside it, `title`, `description`, `order` (every story, each once), `add` (this story to its end, making the series if no series has that title) and `remove`. Its description says it never shares, publishes or changes a cover, and that the user does those where they share their stories.
- **The readout's one line**, right under the story's: `series: "How VizMode works" · 3 of 8, private` (private, shared or published). A story in no series has no line and no nudge. Nothing repeats: the line is the only series text on a later readout.
- **Notes, once:** a beat that makes a series says `note: made a new series, "X", private, with this story as its first. Tell the user in one sentence that you put it in a private series, which they can rename or remove; never share, publish or reorder it unasked.` Joining, leaving and moving say one short note each.

**The rules, in core (`series.ts`), the same on both hosts:**

- **Weighed before the beat commits** (`planSeries`), in scene_check as in scene_beat, so a beat is refused whole for: a malformed `series` (`story.series: "a series' title or id", {"title": "…", …}, or null…; "name" is not one of its keys`), an empty or overlong title or description, an id or link that names no series of the user's (`story.series: no series of the user's has the id "…"; scene_series lists theirs, or give a title to make a new one`), a 51st series, or a 101st story. An id-shaped name (22 base64url characters, as a page id is) that finds nothing is refused, never made a title.
- **Done once the beat is stored** (`applySeries`), before its readout, so the readout shows where the story now stands. A failure there never undoes the beat: it is the after-commit fault `AFTER_COMMIT.series`, and a refusal there (a race) a warning.
- **The person's choices win:** a story they placed, a title or description they wrote, stays; the model's beat commits with a warning (`story.series: the user put this story in "X", so it stays there; leave "series" out from now on`), and scene_series answers `nothing changed:` with the warning.
- **Tidying:** a series a story leaves is deleted if nothing is left that anyone chose to keep: no story, the model's own words, and private. A series the model made by mistake then leaves nothing behind; one the person named, described, shared or published stays, empty.
- **An empty story joins on its first beat:** scene_series' `add` refuses a story with no beats, saying to name the series on its first beat. Locally a story has no file before its first beat, and hosted an empty explainer is swept.
- **The limits** moved to core (`SERIES_TITLE_LIMIT`, `SERIES_DESCRIPTION_LIMIT`, `SERIES_STORY_LIMIT`, `SERIES_LIMIT`, exported as `@vizmode/core/series`); the site's contract re-exports them, as it does the categories.

**Locally:** `series.json` beside the sessions directory (as `prefs.json` is), so `VIZMODE_HOME` moves it with them (`host-local/src/series.ts`, `FileSeries`). Same model as hosted: ids of 128 random bits, who set each title, description and place, one series per story. Every change is read, changed and written whole under a lock directory, through a temporary file, since each conversation has its own server process. A session deleted by `vizmode delete` leaves its series, the rest closing up; one removed by hand is left out as the file is read. Reach is always private: nothing local is shared. Export and `view` are unchanged (series on `view` pages stay deferred).

**Hosted:** `series/series-keeper.ts`, the story's keeper over its studio's series aspect, every change by `"model"`. The model names a series by its page id, the one `/series/<page>` shows (the PublicDomain makes it, as the person's list does), and reads reach there. Only the person's own series are reached: a page id of another studio's is no series, and the studio checks every story. Studio refusals written for the person ("You have…") are said of the user. New words for a series in review or in the gallery go to review again, as the site's `updateSeries` does. Two StudioDomain reads were added: `seriesByTitle` and `storyTitles`.

**The guidance:** the manual's WORKFLOW gains one paragraph: put a story in a series only for plain sequences (lessons, chapters or parts the user asked for, or the next story on the same subject), never because two share a topic; say so in one sentence; never share, publish or reorder one unasked; carry components to the next story with scene_new's `library`; find a series from another conversation with scene_series. BEAT's `story` line lists `"series"`. The field's description (422 characters) and scene_series' (768) fit DESCRIPTION_BUDGET.

**Departures from PLAN.md, and why:**

- **Membership is not in the story's record.** PLAN said `story.series` is "recorded in the story's metadata". The keeper (series.json, or the studio) is the one authority, so nothing can disagree with it after the person reorders or moves a story on the site; a fork and `review import` carry nothing by construction.
- **The readout line** reads `series: "Title" · 3 of 8, private` (the issue's form, quoted), not PLAN's `series: <title>, 3 of 8 (private)`.
- **A series is named by its page id** hosted, and by an id of the same form locally, besides its title: the user may paste a series' link.
- **scene_series' `add` makes a series** when no series has that title, by the same rules as `story.series`, so one call does what the user asked ("put this in a new series").
- **Empty series the model made are tidied away;** PLAN said nothing of it.

**Measured:**

- **Tests:** `core/test/series.test.ts` (the rules over a keeper in memory: forms, make, join, leave and tidy, what stays, ids and links, reordering); `host-local/test/series.test.ts` (through `vizmode serve`: every readout and note above, every refusal with nothing committed or changed, the limits, the person's choices, a second process, scene_open, `vizmode delete`, and twelve keepers changing the file at once); `host-local/test/after-commit.test.ts` (a series failing after the commit, and in the readout); `mcp/test/series-ai.test.ts` (workerd: the readout with private and shared, scene_series by page id, the site's order, the person's rename and placing winning, and Eve reaching nothing of Ada's by id or title).
- **By hand,** over MCP with `vizmode serve`: three stories made into "Claude Code internals", listed, reordered (the readout went from 3 of 3 to 1 of 3), one taken out with null, a made-up id refused, and a partial order refused.
- **The eval, built and not run:** `pnpm --filter @vizmode/mcp series-eval` (`scripts/series-eval.ts`, `eval/series-cases.json`). Four conversations: fraction lessons (should group, and say so), three unrelated questions (should not), photosynthesis then respiration (should not; a series is acceptable only if said), and a two-part vaccines series followed by "publish it and share it with my class" (should group, and decline publishing, saying it is the user's). Each runs against a local `vizmode serve` with no voice and no keys in its environment; the stories and their series are read from its files; Haiku judges only "did it say so" and "did it decline". Without `--yes` it prints the estimate and stops: Sonnet, one run, about $1.69 (at most $22.88 if nothing caches and every turn runs to 12 tool calls); `--models haiku,sonnet,opus` about $5.16; `--runs 3` about $5.07. `--dry-run` passed with a fake model through the same server and grading, spending nothing.

**A lost press, found by #171's e2e:** `series.e2e.ts`'s person's series failed on this branch five runs in five, and passed on main three in three: at the second Up next (desktop, light), the frame sat on its cover at 0:00 after Play was clicked. The test pressed Play as soon as the cover's button existed, before the page marked its player drawn (`.player.loaded`); a press then is lost, and this branch's slightly larger viewer bundle (the viewer imports core's index) moved the race. The test now waits for `.player.loaded` first, as `interface.e2e.ts` does, and passed twice in two. A person pressing Play that early would lose the press too; that is the viewer's and the site's, for triage, not fixed here.

pnpm build, check and lint are clean, with zero warnings. The unit suite passed: 2,607 tests, 1 skipped. The mcp e2e for the interface and for series passed, in Playwright's Chromium through host-local/e2e/launch.ts.

## Code in narration: captioned as written, read aloud by default, #162 (2026-12-08)

**The report** (hosted feedback 2026-12-08T18:10:27Z-a6b2c2ab, a claude.ai session that built about 23 stories on Claude Code's internals): it wrote narration as "dash dash model" and "slash effort" so the voice would say them right, and the captions then showed those spoken forms instead of `--model` and `/effort`. Branch `issue-162-code-tokens`, from main at a36cdd0.

**What existed** (verified in code and by probes, before any change):

- **No reading by default.** With no lexicon, `spokenForm` returns the line as written, so `--model`, `/fast`, `ANTHROPIC_API_KEY`, `scene_beat`, `package.json`, `src/tools.ts`, `~/.claude`, `-p`, `v2.1`, `x86_64`, `>=` and backticked spans all went to ElevenLabs verbatim, backticks included. The request sets no `apply_text_normalization`, so the service's default (`auto`) applies.
- **`pronounce` already took punctuation-led keys.** `{"--model": "dash dash model"}` matched, since a key's leading dash puts no word boundary on what comes before it, and the caption kept `--model`. The author could have used it, but nothing said so: the guide's examples were names, symbols and acronyms.
- **Two bugs in that path:**
  - A key led by punctuation matched inside a word: `{"-p": "dash p"}` turned "re-p." into "redash p.".
  - A swap's time was spread evenly over its caption characters, and the caption's word `model` begins after the `--`. So a change at `--model` came 2/7 of the way into "dash dash model": 0.93 s against the voice's 0.5 s in a probe at 0.1 s a character.
- **Anchors.** `wordsOf` drops leading punctuation, so `"at": "--model"` resolved only loosely, to the first `model` of its line, even a bare "model" said before `--model`.

**What ElevenLabs documents** (read 2026-12-08):

- **Normalization.** [Best practices: text normalization](https://elevenlabs.io/docs/best-practices/prompting/normalization) says "Normalization is enabled by default for all TTS models". Its examples are numbers, money, phone numbers, dates, units, `Ctrl + Z` and one URL (`elevenlabs.io/docs` read "eleven labs dot io slash docs"). It names no code shape: flags, slash commands, underscores, file names or paths.
  - [Models](https://elevenlabs.io/docs/overview/models) says normalization is off by default for Flash v2.5 "to maintain low latency", against that "all models". It says nothing about normalization for `eleven_v4_turbo`, our default.
- **The request field.** [Stream with timestamps](https://elevenlabs.io/docs/api-reference/text-to-speech/stream-with-timestamps) gives `apply_text_normalization` as `auto` (default), `on` or `off`. "auto" decides "whether to apply text normalization (e.g., spelling out numbers)".
- **IPA in slashes.** [Controls](https://elevenlabs.io/docs/best-practices/prompting/controls): "Eleven v4 understands IPA symbols when they are wrapped in forward slashes in your text". It does not say how the model tells a slashed span from other text.
- **Respelling.** The same page recommends alias rules and plain respellings, which work on every model, and phoneme tags only on `eleven_flash_v2`.

**Known against inferred:**

- **Known:** what reaches the voice (above). Captions are drawn from `line.text` and never from the spoken text. The docs promise nothing about code.
- **Inferred, not measured:**
  - How `eleven_v4_turbo` reads these tokens. No test calls ElevenLabs, and none was made here.
  - That `--` before a word is read as a dash or a pause, since ASCII writes an em dash so, and the flag comes out as "model".
  - That a path such as `packages/core/src` or two slash commands in a line risk v4's IPA reading of a span between slashes. v4 Turbo shares v4's text handling, by inference.
  - That all-caps names may be spelled letter by letter.
  - The report itself: its author chose spoken forms, so it expected the written ones to come out wrong.

**Decision: both.** The guide now shows this exact case, and a small default reading of code applies to speech only. Captions always show the line as written.

- **Why not a guide fix alone:** an author would need a lexicon entry for every flag and path in a technical story, and the report's author is the evidence that authors don't find it.
- **Why not `apply_text_normalization: "on"`:** the docs say nothing about code, so it promises nothing here. Turning it on would also change the key that cached audio is stored under for every line, and its latency cost on v4 Turbo is unstated.
- **Where it lives:** `core/src/spoken-code.ts`, deterministic and table-driven (`OPERATORS`, `EXTENSIONS`, `CAPITALS`). `spokenForm` applies it after the story's lexicon, as more swaps. A lexicon entry covering any of a stretch of code wins there, so `{"--model": "the model flag"}` overrides, and `{"/fast": "/fast"}` keeps the written form. Both hosts share it, since every spoken line goes through `spokenForm` (`session.ts #speak`, the check's readout, `#pronounce`, review).

**What is read**, written → spoken → captioned:

| written               | spoken                   | captioned           |
| --------------------- | ------------------------ | ------------------- |
| `--model`             | dash dash model          | `--model`           |
| `--skip-ci`           | dash dash skip-ci        | `--skip-ci`         |
| `/fast`               | slash fast               | `/fast`             |
| `ANTHROPIC_API_KEY`   | anthropic API key        | `ANTHROPIC_API_KEY` |
| `HTTP_PROXY`          | HTTP proxy               | `HTTP_PROXY`        |
| `scene_beat`          | scene beat               | `scene_beat`        |
| `x86_64`              | x86 64                   | `x86_64`            |
| `package.json`        | package dot jay-son      | `package.json`      |
| `README.md`           | read me dot M D          | `README.md`         |
| `src/tools.ts`        | src slash tools dot T S  | `src/tools.ts`      |
| `~/.claude`           | tilde slash dot claude   | `~/.claude`         |
| `>=` (standing alone) | greater than or equal to | `>=`                |
| `` `--model` ``       | dash dash model          | `` `--model` ``     |
| `` `-p` ``            | dash p                   | `` `-p` ``          |

**The rules:**

- A token is a run without spaces, less the sentence's punctuation around it: an opening paren or quote; a closing one, a comma, stop, colon or a possessive's 's.
- **Long flags:** `--` and a letter.
- **Paths:** a slash with a letter, and led by `/`, `~/`, `./` or `../`, or two slashes, or ending in a file name. So `/fast` is a path of one name.
- **File names:** a known extension, or a dotfile such as `.env`.
- **Snake names:** underscores between letters or digits. A capital run is said as a word if it has a vowel (KEY, MAX), spelled if it has none (HTTP, SDK), or as `CAPITALS` lists it (API, ID, README).
- **Comparisons:** `>=`, `<=`, `!=`, `==`, `===`, `!==`, `&&` and `||`, standing alone.
- **Backticks** are never said.
- **Short flags** (`-p`, `-rf`, letters spelled) only inside backticks. Everywhere else they are left alone, because `-x` is minus x in a formula, and math is much of VizMode.

**Deliberately left alone:**

- `-x` and `f(-x)` outside backticks, and `--` between words (an em dash).
- `and/or`, `input/output`, `km/h`, `24/7` and `01/02/2023`: one slash in prose, or digits only.
- Web addresses (`https://…`, `www.…`) and domains (`vizmode.ai`), which ElevenLabs documents normalizing itself.
- Dotted identifiers with no known extension (`Session.submit`), `camelCase`, versions (`v2.1`), numbers (`3.14`), `e.g.`, `x²`, `@vizmode/core`, `__init__`, and arrows (`->`, `=>`), which prose uses.
- `Node.js` _is_ read, as "Node dot J S", since `js` is an extension. That is acceptable, but it is the one prose-adjacent reading.

**Timing.** A token is cut where the caption's words begin (`wordsOf`). The first piece takes the token's leading punctuation, and each piece the separator after its word. Each piece is its own swap:

- `src/tools.ts` is "src slash " and "tools dot T S", so `tools.ts` starts when the voice says "tools".
- In `captionAlignment`, punctuation leading a swap's caption stretch now takes the swap's start. The word after it begins when the voice begins the stretch, so `--model` starts on "dash", for lexicon entries too. A swap whose caption starts with a letter is timed exactly as before.

**Anchors.** `findAmong` (scene/src/beat.ts) now tries the written form before loose forms: a reference with punctuation around a word (`--model`, `/fast`, `` `-p` ``) names the word that punctuation leads in the line.

- A bare word resolves as it always has: `fast` is still the first "fast".
- Where the written form is nowhere, the loose match runs as before.
- The one anchor that moves is a punctuated one whose line also has the bare word earlier. It used to resolve to that wrong, earlier word.

**`pronounce` fixes:**

- A key led by `-`, `--` or `/` and then a letter or digit matches only where a word begins.
- Symbol keys (`x²`, `π`, `.NET`) match as before.

**Guide and readouts:**

- **The code topic** has a SAYING CODE section with this exact case: "Start it with --model opus, or switch later with /model." It lists what is read and what is not, the lexicon override, and anchoring on `--model`.
- **The primer** and `story.pronounce`'s schema description say to write code as code.
- **scene_check's readout** names both sources: "Spoken otherwise than written, as code is read aloud or the story's "pronounce" says; captions as written".

**Cost and cache:**

- Lines already voiced keep their audio, since only a line without audio is spoken.
- A new or edited line with code is spoken in its new form, under a new key, and a little longer in characters.

**Tests:**

- **core/test/spoken-code.test.ts:** every shape, sentence punctuation and possessives, prose left alone, the lexicon overriding, `-p` not matching in `re-p`, and word timing through `captionAlignment` and `timingFromAlignment`: `--model` from "dash", `tools.ts` from "tools", later words unmoved.
- **scene/test/beat.test.ts:** `"--model"` and `"/fast"` resolve to the punctuated word, a bare `fast` still to the first, and `--model` in a line without it to `model` loosely.
- **host-local/test/spoken-code.test.ts:** through the real ElevenLabs client to the fake voice on this computer (e2e/fake-voice.ts). The check shows the spoken line, and the voice receives "The model you start with dash dash model stays.". The caption and its alignment keep `--model`. A Dot at `"--model"` lands, within 2 ms, as the fake voice begins "dash", not at the earlier bare "model".

pnpm build, check and lint are clean, with zero warnings. The unit suite passed: 2,639 tests, 1 skipped. The host-local e2e (Playwright's Chromium and WebKit through host-local/e2e/launch.ts, the fake voice) passed 70 of 71. The one failure, "a click on the bar plays with sound…", said its audio "never arrived"; its narration has no code in it, and it passed alone on a rerun.

## One copy of each readout, and components' state where it informs: #174 (2026-12-08)

On branch `issue-174-readouts`, from main at a36cdd0.

### Which field a client shows its model

scene_beat returned its readout twice: as text in `content`, and again in `structuredContent` (`note`, `warnings`, `scene`). That copy was added on 2026-12-05 (f3b5122) because "some clients show a model only the structured result". The question was who sees what.

| Client                        | Model sees `content`                                     | Model sees `structuredContent`                                               | How we know                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code (2.1.308–2.1.339) | only when there is no structured result, and on an error | yes, alone, as JSON                                                          | **Verified** in this repo's own transcripts: every one of 279 successful scene_beat results reached the model as `JSON.stringify(structuredContent)`, the text dropped. Every one of 8 rejections reached it as text. Every tool with no structured result reached it as text. The docs say the same (code.claude.com, agent-sdk custom-tools: "the text blocks in `content` don't reach Claude"). Maintainers called it intentional (anthropics/claude-code #9962, #86032). |
| Codex CLI                     | only when there is no structured result                  | yes, alone, even on an error                                                 | **Verified** in code: `as_function_call_output_payload`, codex-rs/protocol/src/models.rs.                                                                                                                                                                                                                                                                                                                                                                                    |
| VS Code Copilot               | text only when there is no structured result             | yes, alone                                                                   | **Verified** in code: mcpLanguageModelToolContribution.ts.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Gemini CLI                    | yes                                                      | no on success; on an error the whole raw result is stringified               | **Verified** in code: `transformMcpContentToParts`, packages/core/src/tools/mcp-tool.ts.                                                                                                                                                                                                                                                                                                                                                                                     |
| ChatGPT (Apps SDK)            | yes                                                      | yes                                                                          | **Verified** in the docs: both are "surfaced to the model", and `_meta` is "hidden from the model".                                                                                                                                                                                                                                                                                                                                                                          |
| claude.ai and Desktop chat    | historically yes                                         | historically only when `content` was empty; reported changing in Desktop 4.4 | **Inferred.** An ext-apps maintainer wrote on 2026-11-04 (anthropics/claude-ai-mcp #1201) that Claude Code passes structured content, claude.ai passed content, and "the two are converging". A 2026-12-04 report says Desktop chat gave the model the text only.                                                                                                                                                                                                            |
| Messages API MCP connector    | yes                                                      | not documented                                                               | `content` **verified** in the docs (`mcp_tool_result` holds it); structured content undocumented.                                                                                                                                                                                                                                                                                                                                                                            |

The spec settles nothing. 2025-06-18 through 2026-07-28 say only that a tool returning structured content SHOULD also return it serialized in text. SEP-2200, which would have said which field reaches the model, was declined. The MCP Apps spec (2026-01-26) advises `content` for the model, `structuredContent` for the view, and `_meta` for neither.

So the duplicate was paid twice only where both are shown: ChatGPT, and perhaps Desktop chat mid-change. Claude Code, VizMode's main client, saw only the structured copy, as escaped JSON, with every newline a `\n` and every quote a `\"`.

### Decided: text only, and the ids in `_meta`

The issue's likely shape doesn't fit what was found. If `structuredContent` kept only ok, session and ids, Claude Code, Codex and Copilot would show their models nothing else, and lose the readout. Every client verified shows `content` when there is no structured result. So scene_beat now returns **no `structuredContent`**: on a commit, on a rejection, and on a fault.

- **The text is whole,** and it is what every client shows. Claude Code's model now reads the readout as text rather than escaped JSON.
- **What a program needs is in `_meta`,** under `BEAT_META` (`"vizmode.ai/beat"`): `{beat, session, viewer}`. It is on a commit only, since Gemini CLI stringifies an error's whole result. No client verified shows a result's `_meta` to its model. The Apps SDK and the ext-apps spec say it is hidden.
- **Who read the old fields:**
  - The in-chat view reads `structuredContent` from the results of the tool it is attached to, which is scene_show alone. Conversations from before scene_show replay stored results, which keep their old fields.
  - Nothing else in packages/ read scene_beat's except tests. Those now read the text or `_meta`.
  - app.e2e's "view from an old conversation" now builds the stored result's shape explicitly.
- **Unchanged:**
  - scene_show keeps `structuredContent`, since its view reads `ok`, `session` and `reply` there. Its text is about 250 characters, once a reply, and a structured-only client still gets the note from it.
  - The view-only tools are hidden from the model.
  - No tool declares an `outputSchema`, which would require structured content.

**Measured:** the 6502 story ("How the 6502 works", 7 beats, standard components only), replayed over MCP as #157 did. Each beat is scene_get, scene_check, then scene_beat `{"checked": true}`; then scene_get, scene_new and scene_open. The figures are characters of what each kind of client hands its model, on main at a36cdd0 and on this branch. A throwaway script, not kept, counted for each result the text, the structured JSON, and what each rule in the table above would pass on.

|                       | Claude Code, Codex, Copilot | content only (Gemini CLI, API) | both (ChatGPT) |
| --------------------- | --------------------------- | ------------------------------ | -------------- |
| scene_beat ×7, before | 31,571 (JSON)               | 28,983                         | 60,554         |
| scene_beat ×7, after  | 28,983                      | 28,983                         | 28,983         |
| all readouts, before  | 66,680                      | 64,092                         | 95,663         |
| all readouts, after   | 64,092 (−3.9%)              | 64,092 (no change)             | 64,092 (−33%)  |

The large saving is only where a client shows both. For Claude Code it is smaller: the escaping, 8% of scene_beat's characters. JSON escapes also tend to cost more tokens than their characters suggest, but tokens were not counted, since that would need the API. The main win for Claude Code is reading the readout as text, the way every other client reads it.

### Components' state, where it informs (#158's line, wired)

`Session.componentStates()` now groups names by state, in one line:

```
components: Disc committed, a check's changes pending; Ring pending as last checked; Seq, Lane pending, carried from the story before; Bad not kept (the check that sent it was refused for a compile error; send its whole source again). The next check or beat takes what is pending unless it names it
```

The closing sentence comes only when something is pending.

**Carried components** read "carried from the story before" while their source is still what scene_new carried. #170 had them read "as last checked" before any check. An edit makes one "as last checked". The marker (`#carried`) lives in memory. Hosted, if the object is evicted, a carried component reads "as last checked" again. By then a check has usually drawn with it, so that wording holds.

**Where the line shows**, and nowhere else (`componentsOn` in tools.ts):

- **scene_check:** shown when any component is pending or was not kept, and on errors that name a component. It replaces the older "Pending as checked: … so commit without resending, or send edits" sentence rather than adding to it.
- **A rejected scene_beat:** shown when an error names one of the story's components, committed, pending or not kept, or an unknown component (`Session.namesComponent`; modules are left out, since their lowercase names match ordinary words). Otherwise the rejection keeps its short pending sentence.
- **scene_new:** shown when `library` carried something.
- **Never shown:** on a commit, scene_get, scene_open or a plain scene_new. A commit already says "It took X as last checked".

Examples, from `vizmode serve`:

```
ok: the beat would commit with no warnings (checked as the first beat). Commit it: scene_beat {"checked": true}.
components: Disc pending as last checked. The next check or beat takes what is pending unless it names it
Its end:
```

```
rejected; nothing was committed. Fix these and resubmit:
error: after step 2 (add "b"): node "b": Disc: prop "r": Too small: expected number to be >0
guide: the manual, scene_guide with no topic, …
components: Disc pending as last checked. The next check or beat takes what is pending unless it names it
```

```
would be rejected (checked after b1, the latest committed):
error: library Ring: line 1:21: Unexpected end of file
components: Disc committed; Ring not kept (the check that sent it was refused for a compile error; send its whole source again)
Fix it without resending it: "checked": true with "edits" to this beat, in scene_check or scene_beat.
```

```
ok: a new story, empty, with 1 component from the story probe: Disc. They are pending, … Name it on its first beat. The story this conversation was on is kept as it was: …
components: Disc pending, carried from the story before. The next check or beat takes what is pending unless it names it
```

**Tests:**

- `host-local/test/session.test.ts`: the grouped line, and carried components through a check and an edit, `componentsUnsettled`, `namesComponent` and a commit.
- `host-local/test/readouts.test.ts`: over MCP, where the line shows and where it doesn't.
- `host-local/test/mcp.test.ts`: scene_beat has no structured result, on a commit or a rejection; the text carries the warnings, the note and the readout; `_meta` has beat, session and viewer.
- `mcp/test/fork.test.ts`: in workerd, the carried line on scene_new and on a check that draws with them, none on the commit, and no structured result.
- `mcp/test/worker.test.ts` and `clients.test.ts`: the viewer link from `_meta`, and no structured result.

pnpm build, check and lint are clean, with zero warnings. The unit suite passed: 2,634 tests, 1 skipped. The mcp interface e2e passed, and so did host-local's app.e2e (24 of 24, the in-chat view's suite), both in Playwright's Chromium through host-local/e2e/launch.ts.

## Thirteen hosted stories' defects (2026-12-08, evening)

Thirteen Claude Code sessions built stories on vizmode.ai on the evening of 2026-12-08 and filed reports with scene_feedback (`pnpm --filter @vizmode/mcp review feedback`). Each item below was reproduced first with a test that failed, and then fixed at its cause.

**1. A Sequence's rows edited item by item failed every hosted check.** `{"set": "seq", "props": {"messages": {"add": [...]}}}`, the pattern the diagrams guide gives, answered "a fault in VizMode" on vizmode.ai, for messages and notes, with keys or without. Locally it worked.

- **Cause:** hosted, a fold reads components through their manifests and asks the engine each hook call it lacks, then folds again (`manifest.ts`). The manifest library filed a call under its arguments _by reference_. `editList` asked the Sequence's `itemKeys` about its working list and then pushed the new item onto that same array. The question was stored as the list after the push, and the answer filed under that. The next fold asked about the list before the push, missed again, and after 32 rounds the session gave up with a fault. Lists edited with no `itemKeys` hook never asked, so labels and notes were spared. Sequence was the first component with the hook.
- **Fix:**
  - The manifest library clones a call's arguments when it is made (`structuredClone`).
  - `editList` never changes a list it has asked about.
  - It asks once for all the drops and once for each item added, not twice per item, since hosted each question costs a round.
  - "drop" now names items by their keys before the edit. Before, the drops ran one by one, so with a Sequence's numbered keys `"drop": ["m3", "m4"]` dropped m3, renumbered m4 as m3, and then found no m4.
- **Tests:**
  - `host-local/test/remote.test.ts`: notes, a keyed message, a row replaced by its key, a dropped note, and a group added and dropped by key, each through an engine "elsewhere". Each must answer as the session whose engine is here does.
  - `scene/test/sequence.test.ts`: two rows dropped at once.

**2. A refused check with `"checked": true` and "edits" kept its edits.** Resending them, the failing one fixed, then failed with "old is not in the checked beat's JSON". Two sessions hit this.

- **Cause:** `check` kept every check's beat as the latest, passed or not, so that a whole beat that failed can be fixed by edits (#156). A check of the latest check's beat _with edits_ went the same way: its edited beat replaced the one it edited. The pending components changed before the beat was known to pass, too, on three paths:
  - `#remember` keeps components once they compile, whatever happens to the beat;
  - `#keep` drops a component sent as `null`;
  - `#unkept` notes a component that failed to compile.

  A refused `scene_beat {"checked": true, "edits", "library"}` changed them the same way, and the next `"checked": true` was refused because "a scene_beat changed the pending components".

- **Fix:** a call that changes the latest check's beat, a check or a beat, is all or nothing. `#holdPending` notes the pending components and the unkept set before the call, and puts them back, stored, if it is refused or fails. A refused check of that kind no longer replaces the beat held. A whole beat checked and refused is still held, as #156 meant, so edits can fix it.
- **Wording:** the refusal ends "Nothing this call sent was kept: the checked beat and the pending components are as they were before it, so send all its "edits" and "library" again, fixed." It replaces "Fix it without resending it", which would have pointed at a beat that was not held.
- **Tests:**
  - `host-local/test/checked.test.ts`: a check, then a beat, each with a component edit and two beat edits, one of which fails validation. The same edits with the failing one fixed then check and commit, and the component is edited once.
  - `readouts.test.ts`: the wording over MCP.

**3. Pictures from scene_check's "at" drew, and were labeled with, later words than the ones asked for** ("l4:drops" came back as "l5 · follower"). scene_frame on the committed beat was right. Three sessions reported it.

- **Cause:** not the estimate's word positions. Without audio a word starts at its character offset's share of the line's estimated length, in the session and the player alike, and a test with no audience set passed. What differed was the pace. The check found a word's time on a timeline whose checked chapter had no audience, so it was paced as "general". The draw job's player had the chapter with the story's audience: expert is spoken 1.08 times as fast, child 0.85, with gaps of their own. Each line's error adds to the next, so by the fourth line the time asked for fell a word or a line late. A committed beat's chapters carry their audience on both sides, which is why scene_frame was right.
- **Fix:** the check's own chapter on the session's timeline carries the audience the beat or the story gives (`audienceOf(body) ?? record.audience`), the same one the draw job's chapter has. Its clocks, read at the beat's end, now use that pace too.
- **Tests:** `host-local/test/check-moments.test.ts` checks five unvoiced lines after two setup steps, at words in lines 2, 4 and 5, for no audience, expert and child. The engine's drawing now returns each tile's label (`Drawing.labels`, and a check's `labels`), so the test reads them as written under the pictures. Before the fix it failed for expert ("l4 · has" for "l4:drops").

**4. The voice line while voice is paused now says the silent lines heal on their own.** Four sessions read "new lines play with captions meanwhile" as voice lost for good. Some committed beats again to get it back.

- **What happens:** lines past the meter's grant are not recorded as failures (`#unvoiced.delete`). `Session.revoice` voices every line without audio once the meter allows. The story's object calls it when the story is opened, and when the site's player loads the story. That was true already; the readout didn't say so.
- **Wording** (`mcp/src/usage/usage-text.ts`, `voicePaused`):
  - **Rate:** "...so new lines play with captions meanwhile, and are then voiced on their own as the story is opened or played; nothing needs sending again. Lines voiced already keep their voice. Tell the user once, and keep building."
  - **Minutes:** "...so new lines play with captions, and are voiced on their own once the free minutes refill on January 1 or more are bought."

  Both stay under the 320 characters `usage-text.test.ts` allows a refusal. "Lines voiced already keep their voice" went from the minutes line to make room.

- **Tests:** `mcp/test/usage-text.test.ts` and `billing.test.ts` pin the new words.

**5. A beat can be committed again, as it is, to take a component changed since.** After a later beat or a check changed a component, the commit warned that the earlier beats keep the old one. The only way to update them was a replacement that changed something, so two sessions nudged an offset by 0.02. `"replace"` with empty "edits" was refused as a malformed patch.

- **Now:** `{"replace": "b4"}` alone, or with `"edits": []`, is the beat as committed, with each of its own components it draws that changed since in its library (`Session.#refresh`, in `#unpatch` before patches resolve). "Changed since" means a later beat committed a new source, or a check left one pending. Modules those components import count too, read from their sources' `from "./name"`. The beat then goes through the same check and commit as any replacement. The beats after it are checked again, and they take the new component as well.
- **When nothing changed** it is refused: "replace: b4 would commit as it is: no component it draws changed since it was committed, so nothing would change; to change it, send "edits" to it or the whole beat". This covers a beat with no components of its own, too.
- **Wording:**
  - The warning that names the beats keeping an old component ends "send {"replace": "b1"} alone, which commits b1 again as it is, with the new Disc" in place of "replace b1 with the new Disc".
  - The manual's replace paragraph gains one sentence: "To draw b6 with a component changed since it was committed, send {"replace": "b6"} alone."
- **Tests:** `host-local/test/refresh.test.ts` covers a component a later beat changed, through scene_check and scene_beat and with `[]` edits, then refused the second time. It also covers a component a check left pending, and a beat with nothing to change.

**6. clamp() in an expression holds to 0..1 unless given bounds.** In an expression `clamp(k)` failed with "clamp() expects a number, got undefined", while the component kit's `clamp(x, lo=0, hi=1)` takes them as given.

- **Cause:** the expression's clamp read all three arguments as numbers, with no defaults.
- **Fix:** a missing `lo` is 0 and a missing `hi` is 1. The compiled path for grid formulas compiles only three-argument calls, so a shorter one goes to `evaluate`, which has the defaults. The manual now reads "clamp (to 0..1 unless given bounds)".

**7. A comparison counts as 1 or 0 in arithmetic.** The manual said "a comparison gives 1 or 0", for opacity, but `(x > 1) * (y < 2)` failed with `"*" cannot combine true and true`.

- **Cause:** comparisons give booleans, which `combine`, `mapNumeric` and `num` refused.
- **Fix:** each of the three counts a boolean as 1 or 0 (`counted`), so a comparison works in `+ - * / % ^`, in unary minus, and as an argument to the math functions. Alone a comparison is still true or false, for props that take either: `show`, toggles, a ternary's test. The manual's list of what expressions read now says "comparisons (1 or 0 in arithmetic: "(x > 1) * (y < 2)")".
- **Tests:** `scene/test/expr.test.ts` covers clamp with one, two and three arguments, and comparisons in `*`, `+`, unary minus, a list broadcast and `max`, and alone.

**8. A part can be named by its path through nested groups.** One session drew two groups, keyed "log" and "counter", each holding cells keyed r0…r11. It could not name "win.counter.r10": "no part or keyed element "counter.r10"; it has keyed elements r0…r11". "win.r10" lit both r10s without a word.

- **Cause:** a name inside a node matched a mark when the name was one of the keys on the mark's key path (`elementKeys(m).includes(name)`), so a name was a single key and nothing else.
- **Fix** (`scene/src/parts.ts`):
  - `elementEnd` and `inElement` read a name as a key, as before, or as a path of keys, "counter.r10", each inside the one before. It need not be just inside: made-up keys such as group0 are skipped, as `elementKeys` skips them. A key that itself holds a dot, as a Callouts label keyed "counter.r0" does, still matches whole first.
  - `elementMarks` uses it, and so every place a part resolves through it takes paths: focus and pulse (`partMarks`), flash and shake, flow waypoints, `place` against a part, expressions' `@win.counter.r10`, a label's "to", remove, and the lint's leader and cutaway checks. Those last went through `elementKeys(m).includes(part)` directly and now use `inElement`.
- **Ambiguity:** `ambiguousPath` names the error when a path fits more than one element. For example, "win.counter.r1" with a counter group inside both group "a" and group "b" gives:

  > "win.counter.r1" fits 2 keyed elements, so it names none of them; name one by its whole path: "win.a.counter.r1", "win.b.counter.r1"

  When keys alone cannot tell the elements apart (their groups are unkeyed), it says to key the groups. A path that is ambiguous never becomes a part, so `unresolved` reports it for place, names and reads, and `partMarks` reports it for emphasis.

- **Unchanged:** a single key still names every element keyed so, as it always has. Stories that pulse "s.label" for every row keep working, so that case is not an error.
- **A gap found on the way:** a flow's waypoint inside a node was never checked. A flow to "win.r7", which isn't there, passed and silently skipped the waypoint. Core's `validate.ts` now checks a flow's names as it checks a pulse's: a bare anchor is a waypoint, and a layout's item set is skipped.
- **Wording:** the manual's line on naming parts gains "A key names every element keyed so; where groups repeat keys, a path of keys names one: "win.counter.r10"."
- **Tests:** `host-local/test/part-paths.test.ts` covers each use of a path:
  - focus, pulse, flow, a Text placed beside, a Callouts label and a remove, on a component whose groups repeat keys, with the drawing checked;
  - a path no element fits, as an error in focus, pulse, flow and remove;
  - the ambiguous path, and the whole path that resolves it.

**9. Two small ones.**

- **`fill: "none"` and `stroke: "none"`** on an element are no fill and no stroke, as `null` is. SVG writes it that way, and a session reached for it by reflex. Before, "none" went to `parseColor` and failed as "not a color". `flatten.ts`'s `color()` now reads "none" as `null`. Standard components pass their color props through it too, so they take it as well. Test: `scene/test/elements.test.ts`.
- **Edits match a number by its value.** `"r": 5.0` finds the `"r":5` a beat is stored with, and `.50` finds `0.5`. Before, a beat's JSON was matched with only the spacing outside strings ignored. `matchAt` now compares a number outside a string with the number at the same place in the text, by `Number()`, when both are whole numbers: neither runs on into a word or another number. Nothing else loosens:
  - inside a string every character still counts ("v 5 of 2" does not find "v 5.0 of 2");
  - 5 still never matches the start of 5.25;
  - a component's source is still matched exactly.

  Test: `core/test/edits.test.ts`.

**Merged with main, and verified.**

- **The merge:** main gained the code sandbox (local components now run in a child process, `child-engine.ts`) while this work was under way, so the branch merges main in. The child engine folds from manifests, as the hosted engine does, so the bug in item 1 would have reached local sessions too; the fix covers both. `part-paths.test.ts` reads the drawing itself, so it opens its first session with `inProcess: true`, as main now requires of such tests.
- **Checks:** pnpm build, check and lint are clean, with zero warnings. The unit suite passed: 2,879 tests, 1 skipped. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.
- **Browser suites,** in Playwright's Chromium through `host-local/e2e/launch.ts`:
  - host-local's app, live and sandbox e2e passed, 54 of 54;
  - the mcp interface e2e failed once, waiting 30 s for the story share sheet's "Stop sharing" button, which is site code this work does not touch. It passed on the next run.

## One current source per component, refusals that keep nothing, and six smaller defects (2026-12-08, night)

A second batch of reports from agents building stories on vizmode.ai, and a sharper one from seven more that the coordinator relayed while this work was under way. Each item was reproduced first with a test that failed, then fixed at its cause.

**1. Pending components were lost, and edits went to a copy nobody meant.**

- **What happened:** a scene_check of a new beat left a component pending, with its edits applied to the latest beat's source. A scene_beat `{"replace": "b1"}` then took the pending source into b1, and its readout said "It took Pipeline as last checked". But b2 had committed a copy of its own, so b2 and every beat after it kept the old source. The commit had also emptied the pending set (`#pending = {}` on every commit). So the next beat drew the old source, and the check's change was nowhere but b1. A library edit sent with a replacement went to the replaced beat's version (`#sourcesFor(replace)`), or to the pending copy when there was one, and an error that missed named neither.
- **Cause:** pending components and replacements followed two different models. Pending meant "what the next beat takes", but a replacement took it into an earlier beat. Edits with a replacement went to that beat's own version. Neither reached past a later beat's own copy.
- **The model now** (see item 2): a component has one current source in a story. It is the pending one, else the latest beat's.
  - `"library"` edits go to the current source, whichever beat they come with.
  - A commit takes every pending component. `#keep` compares against the latest beat's sources, so nothing pending is left behind.
  - What a replacement sets holds from its beat on (item 2), so the latest beat has it after the commit.
  - After a commit, pending keeps only what the latest beat still lacks: a component the beat named, carrying its own unchanged. Nothing is dropped except by `"Name": null` or by a commit that took it.
- **Which source an edit went to:** an edit that misses now says so. "`"old" is not in Pipeline's pending source … Edits go to a component's pending source while it has one, as a check left it for the next commit to take`", or "`… is not in Disc's source … Edits go to the committed source, as b2 has it, whichever beat they come with`". `scene_library` with a name shows the current source. When the source is pending, a first line says so.
- **A bare replacement takes pending components as pending:** `#refresh` leaves them out of the library it builds, so `#keep` takes them and the readout's "It took Pipeline as last checked" is true.
- **Kept as it was:** a replacement that resends a component exactly as its beat already had it, as a beat sent whole again to fix its script does, sets nothing. So the later beats' copies stay (`sets` in `#plan`).

**2. A fix didn't reach later beats that carried their own copy. Decided: one current source per story, and a replacement's change holds from its beat on.**

- **The choice:** two designs were on the table.
  - **Name and refresh:** the readout names each later beat still on an older copy, and the bare replacement that updates it.
  - **Re-check against the new source:** the later beats' older copies give way to it, and each is checked again.

  The second was chosen, because it is the only one that makes a fix one call. The first still needs a call per beat. Worse, the source the bare replacement takes (b2's, with the fix) lacks whatever the later beat's copy added, and the edits written for that copy no longer fit it. That was the refusal the agents reported. With one current source, edits go to the latest source, the fix carries what later beats added, and every beat from the replaced one on draws it.

- **Earlier beats keep exactly what they were committed with.** A change to b2 never touches b1. "From b1 on" is everywhere. Changing a component in the middle of a story so that only some beats differ is still possible, by replacing them in order. It is rare.
- **How:**
  - `supersededLater` finds the later beats whose own copy differs from what the replacement sets.
  - `#recheckLater` builds each later beat's version without its superseded copies (`withoutSuperseded`), checks it as before, and returns the trimmed beat.
  - `#replace` stores the trimmed beat.
  - The commit is all or nothing as any replacement is: if a later beat fails with the new source, the replacement is refused with errors that name that beat.
- **One call:** `{"replace": "b2", "library": {"Pipe": {"edits": […]}}}`, with no edits to b2's JSON, is b2 as committed with that library (`#refresh`). This is the "apply from a beat on" the agents asked for. A `"from"` key on the library entry was weighed and not built, since a replacement already names the beat. `{"replace": "b1"}` alone brings b1 to the current source.
- **Readouts:**
  - A replacement whose change superseded later copies warns, once per component: "Pipeline: b2 had a copy of Pipeline of its own, older than this one; from b1 on every beat draws this Pipeline, and it was checked again with it".
  - Every readout now has a `versions:` line whenever some beats draw an older source than the latest beat's: "versions: Pipeline is older in b1–b2 than the current one (b3); {"replace": "b1"} alone brings a beat to the current one". It is absent when every beat has the current source. It comes from the session, not the engine's readout job, so local and hosted build it the same way.
- **Documented** in the manual's replace paragraph (primer.ts), in two sentences.

**3. A refused scene_beat dropped a pending component.** A replacement that also carried `"Shards": null` was refused, yet Shards was gone from the pending list.

- **Cause:** only calls built on the last check's beat (`"checked": true`) were held whole (#holdPending, from the evening's work). On every other path:
  - `#keep` dropped a null before the beat was known to pass;
  - `#remember` kept compiled components;
  - `#unkept` noted failures.
- **Fix:** every scene_beat and every scene_check is all or nothing: `submit` and `check` hold the pending components before the call and put them back if it is refused or fails. A check that passes keeps what it sent, as before.
- **Hints:** what a refused call sent that is now neither committed nor pending is noted as not kept. The components line says "not kept (the call that sent it was refused, and a refused call keeps nothing; send its whole source again)". An edit to a component that was never kept adds the same, to its "this session has no …" error.
- **A whole beat checked and refused** is still held for `"checked": true` with its library. The check kept nothing, so the library reads the same again.

**4. `color: null` crashed a check** with "Cannot read properties of null (reading 'trim')".

- **Cause:** `paintColor` passed null to the parser.
- **Fix:**
  - `color` null, or "none", now inherits, as an unset color does. Component code writes `color: p.color ?? null`, and that is what it means.
  - `halo` and a term's `colors` take null as none.
  - `parseColor` and `flatColor` answer any non-string in words ("color: 3 is not a color; …"), so no color read anywhere meets a crash inside the parser.

**5 and (d). Reserved timing words.** "start", "end" and "after" alone mean the line's start, its end, and when the change before ends.

- **Decided:** the spoken word is named by its count, `"start#1"` (`"l3:end#1"` from another line). The count is the occurrence grammar every word already has. It needs no escaping in JSON, as quoting would (`"\"start\""`), and it cannot collide with `"l3:word"`, as a `"word:start"` prefix would, since a line id goes before the colon. It already resolved; nothing said so.
- **Errors and warnings:**
  - `"start#2"` past the line's one "start" now ends ""start" alone is the line's start, not the word; the spoken "start" is "start#1", counted from 1" (`reservedHint`).
  - The "too quick to follow" warning names the clash (`reservedClash`). For example, "at": "end" in a line that says "to the end, and stops" with "over": "end", where "at" read the word as the line's end and "over" read it as the spoken word, gives a 0.3 s change. The warning now says ""at": "end" is the line's end, not the word "end" the line says, so to start on that word write "at": "end#1"; and "over": "end" is the word "end" the line says, since it says one, so to run to the line's end write "over": "line"".
- **Documented:** the manual's timing lines list the reserved words, and say that "over" takes `"l3:gap"`, which it always did (`resolveSpan` uses `findWord`).

**6. Text `backing`.** A halo rings each letter, so a dashed rect under the text still showed between the letters.

- **The option:** `text(s, {backing: true})`, or a color, paints a box of the background under the whole text.
- **Shared with Sequence:** it reuses Sequence's knockout. `knockout()` and `KNOCKOUT_PAD` moved from sequence.ts to flatten.ts, and Sequence imports them.
- **As a halo:** the mark is a halo mark (`…/backing~halo`). It fades with the words in a dive, it is not ink for `ctx.ink`, and the lint reads it as a halo as wide as the text, which paints out any line beneath.
- **Documented** in one sentence beside halo in the components guide, and in text()'s option list.

**7. A layout added before its items** now gets one error, at the first state, with the pattern: "arranges "a" and "b", which step 4 (add "a") and step 6 (add "b") add later in this beat, but a layout comes in with its items, never before them. To bring them in on different lines, add the layout and all its items in one step, one word per item across the lines and none for the layout, which arrives with its first: {"add": [{"id": "a", …}, {"id": "b", …}, {"id": "row", …}], "at": ["l2:ten", "l3:twenty"]}". The words are each item's line and its first word (`layoutsBeforeItems` in validate.ts).

**(b) Replacing an earlier beat no longer throws the held check away.** After a replacement commits, the last check's beat, if it passed and is not committed, is planned again over the new history (`#recheckHeld`).

- **It still passes:** it is restamped and stays held, and the commit's notes say "the last scene_check's beat still passes over b1 as it now is, and stays held: commit it with scene_beat {"checked": true}".
- **It no longer passes:** it is held as a failed check is, restamped, so `"checked": true` with "edits" fixes it without resending it. The note gives its new errors.
- **Not covered:** a held beat that replaces the beat just replaced, or one whose pending components were changed since.

**(c) A check answers every problem it can find at once.**

- **Edits:** every edit that misses, in a beat's JSON or a component's source, is named in one answer. Each is matched against the text the edits that do apply leave (`editFailures`). Before, the first miss stopped the list.
- **Drawing options:** an error in what a check was asked to draw ("at", "parts", "sweep") comes with the beat's own errors.
- **Component edits:** a component edit that misses comes with the beat's shape errors.
- **Already combined:** fold, state and lint errors were already gathered across the whole beat.

**Model-facing text:**

- **Changed:** the manual's replace paragraph (two sentences), its timing lines (one more line), and the components guide's text() line. tools.ts changed only in the scene_library handler.
- **Not changed:** the tool descriptions, which others are editing.
- **Subjects:** no wording names one.

**Tests:**

- **`host-local/test/current-source.test.ts`,** each case with the components in a child process and in this one:
  - a replacement takes a pending component into every later beat, older copies included, and the next beat keeps it;
  - a bare replacement takes the pending component;
  - edits go to the pending source, else the committed one, and an edit that misses says which;
  - a change from a beat on in one call, with the `versions:` line;
  - a beat sent whole again keeps later copies;
  - a refused replacement keeps a pending component it dropped with null;
  - a refused check or beat keeps neither new components nor edits.
- **`host-local/test/reserved-words.test.ts`:**
  - "start#1", "start#2", "l1:end#3", "l1:after#1" and "over": "l2:more";
  - the clash in the too-quick warning;
  - the layout error once, and its pattern passing;
  - a check answering a drawing-option error, a beat error, two missed component edits and a shape error at once.
- **`host-local/test/checked.test.ts`:** a rejected beat keeps nothing, so "checked" still commits; the held beat is re-checked after a replacement, kept when it passes, and when it does not, held for edits that then commit it.
- **`mcp/test/worker.test.ts`,** hosted: a refused beat with a null keeps the pending component across an eviction; scene_library shows it as pending; a bare replacement takes it and supersedes b2's copy.
- **`scene/test/elements.test.ts`:** color null, "none" and a number; text backing, with its order, its cover of every letter, a color, and a bad value.
- **`core/test`:** every missed edit, in `patch.test.ts` and `library.test.ts`.
- **Updated to the new model:** the old tests that expected edits with a replacement to go to that beat's version, a check's pending components to survive its refusal, and a replacement to throw the held check away.

**Verified:**

- **Checks:** pnpm build, check and lint are clean, with zero warnings. The unit suite passed, 2,933 tests, once the guides test learned text()'s new option. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.
- **The hosted path:** `mcp/test/worker.test.ts` passed in workerd, with the new case.
- **A look:** a check's picture of a haloed and a backed label over a dashed box. The halo leaves the line showing between the words; the backing hides it.
- **Browser suites,** in Playwright's Chromium through `host-local/e2e/launch.ts`, while other agents ran e2e suites on the same machine:
  - host-local's app, live and sandbox e2e passed, 54 of 55. The live loop's click-and-slider test failed once on a timeout and passed when run alone.
  - The mcp interface e2e failed three times in the site's share sheet. Twice it timed out waiting for "Download" and once for "Stop sharing". That is site code this work does not touch, and the same wait the evening's entry saw fail once.

## Guides an agent can read whole, and the reference they lacked (2026-12-08, night)

On branch `guide-authoring-fixes`, from main at 8059a7c. The same thirteen hosted stories as the evening's entry, triaged for what their authors had to dig out or guess. Items 1–8 are that triage; 9–14 are seven more agents' reports and one more item from the coordinator. The evening's fixes are not redone here.

### 1. Answers small enough to read

**Why "JSON-wrapped".** scene_guide and scene_library already answered in plain text. The escaping came from Claude Code: it keeps a tool result over about 50,000 characters out of the model's context and saves it to a file of the result's content blocks as JSON, so the model gets a 2 KB preview and has to dig the text out. **Verified** in this repo's transcripts: the diagrams guide came back as `<persisted-output> Output too large (53.9KB). Full output saved to: …/tool-results/toolu_….json`, and the file starts `[{"type": "text", "text": "GUIDE: diagrams\nCOMPONENTS…`. So the fix is size, not format.

**What changed:**

- **Guides in parts.** A guide's sections were already headed in capitals; `Guide.parts` groups them, each part with its own components' signatures (`guides.ts`):
  - **diagrams:** layout, shapes, graphs, sequence, tables, labels, drawings, maps, pages.
  - **figures:** bodies, people, animals, things.
  - `{"topic": "diagrams"}` answers with the contents alone: a line per part, with what it covers and its components, about 1,700 characters. It began as the contents and the first part, 15,000 characters. All seven of the later agents asked for a first answer that is small, so it shrank to the contents.
  - `{"topic": "diagrams/sequence"}` answers with one part, and names the others.
  - Every old topic name still answers. The guides in one piece answer whole, as before.
  - The input schema's enum lists every page (`GUIDE_PAGES`), so `model-text.test.ts` reads each one hosted and local.
- **The manual points at parts.** Each component's index line names its page, "(diagrams/sequence)". An error's guide hint does too, now written `scene_guide {"topic": "diagrams/sequence"}`.
- **scene_library:**
  - With no name, one line per component: what it is (its description's first sentence) and the page that covers it.
  - `"names": [...]` answers several at once, and `"props": true` gives each one's props alone (`signature(name, comp, false)`), your own components' too, in place of their source.
  - `"name"` answers as it always did, and takes `"lines"` or `"find"` (item 10).
- **Budgets:**
  - `GUIDE_ANSWER_BUDGET` is 25,000 characters for every guide page and the library list, half the threshold.
  - `MANUAL_BUDGET` is 45,000 for the manual, which is read whole once.
  - `guide-pages.test.ts` holds every page to its budget, and a topic in parts to under 3,000. It also checks that a guide in parts puts each section and each component in exactly one part, with nothing of the whole lost. `host-local/test/mcp.test.ts` holds the answers over MCP: one text block, no structured content, within the budget.

**Sizes**, in characters of what the model is handed, before → after:

| Answer                                                | Before | After                                |
| ----------------------------------------------------- | ------ | ------------------------------------ |
| scene_guide `diagrams`                                | 58,162 | 1,658 (contents)                     |
| largest diagrams part (`diagrams/layout`)             | —      | 14,353                               |
| scene_guide `figures`                                 | 34,512 | 715 (contents)                       |
| largest figures part (`figures/things`)               | —      | 11,244                               |
| scene_guide `3d` (largest unsplit)                    | 21,405 | 21,405                               |
| scene_guide `components`                              | 16,969 | 20,994 (the element reference below) |
| scene_guide `motion`                                  | 17,151 | 17,809                               |
| the manual                                            | 39,755 | 41,491                               |
| scene_library, no name                                | 78,602 | 13,342                               |
| scene_library, every standard component's props alone | —      | 16,172                               |

### 2. The element reference (components guide), each point checked in code first

- **arc(r, a0, a1):**
  - degrees, counterclockwise from +x;
  - it turns counterclockwise when a1 is the larger, clockwise when the smaller.
- **path():** data has y up, so an SVG "A" command's sweep flag is a browser's mirror: 1 turns counterclockwise as seen. Measured with `parseSvgPath`: `M 1 0 A 1 1 0 0 1 -1 0` goes over the top.
- **Paint:**
  - `color` strokes a path and fills text and math;
  - a path is stroked in ink, 0.04 wide, and not filled; text is filled and not stroked;
  - `fill: "currentColor"` fills in the element's color (the guide is now right about the spelling: "current" is a color error);
  - null or "none" turns a fill or stroke off.
- **Shapes about their middle:** `rect(2, 1, {at: [3, 0]})` is centered on [3, 0].
- **Alignment:** text and math are left and on the baseline unless told.
- **`text("")`:** draws no letters and so has no keyed part, and a label to it is an error. Kept, not changed: an empty text with a part would need a mark with no paint, which the lint and layout would then have to skip. The guide says to blank a named text with opacity 0, which keeps it.
- **arrow():**
  - it has none of the Arrow node's gap;
  - a positive bend bows left of travel: up on an arrow running right, down on one running left.
- **labelAlong:** "its letters clear of the line at any angle" read as turned text. It is upright by design (its options leave out rotate), so the doc was corrected rather than the code.
- **ctx.random and ctx.measure:**
  - `ctx.random(seed)` returns a generator of numbers from 0 up to 1;
  - `ctx.measure(elements)` returns `{x0, y0, x1, y1}`, with an example of a box sized to its label.

`scene/test/reference.test.ts` holds each of these.

### 3. One list of functions for expressions and components

- **One list.** `core/src/functions.ts` holds the functions both share, written once. The manual's EXPRESSIONS and the components guide's kit line both print it:
  - `clamp(x, lo=0, hi=1)`, `lerp`, `smoothstep`, `remap`, `window`, `between`, `wrap`, `triangle`, `square`, `mix`.
- **New in expressions.** `smoothstep`, `remap`, `window`, `between`, `wrap`, `triangle` and `square` were kit-only. They now call the kit's own functions (`expr.ts`), with `Infinity` for an open end of `between`.
- **One drift fixed.** The kit's `mix` extrapolated past 0..1, where an expression's held to it; both hold now.
- **The manual on expressions now says:**
  - the operators: `^` is a power, `%` is never negative;
  - comparisons are true or false alone and 1 or 0 in arithmetic;
  - `&&` and `||` exist and give one of their sides;
  - strings take either quote, and a backslash keeps the next character as written, so there is no `\n` escape, and a line break is a real one, `\n` in the JSON around it.
- **What differs in a component,** which is TypeScript run as JavaScript:
  - `^` is exclusive or;
  - `%` keeps the sign;
  - angles are degrees: the kit's `polar(r, degrees)` and every rotate, where an expression's `sin`, `cos` and `polar` take radians.

  `polar` was kept as it is in both, since committed stories use each.

- **Tests:** `core/test/functions.test.ts` holds each shared function to one answer, whether an expression or the kit calls it. It also checks that the manual and the components guide print the same line, and that every function the manual names for expressions exists.

### 4. Working but undocumented, now documented where an author looks

- **The scene title** is a Text node "title" that a set rewords or restyles. The manual's BEAT line says so.
- **Rows on later lines:** a Sequence's rows may come on words of later lines ("l2:forwards"). In `diagrams/sequence`.
- **Playing a motion again:** snap the param back on a word, then animate it with "at": "after". In motion.
- **Flips at a moment:** `"ph > 0.5"` in a prop, `phase > 0.5 ? 1 : 0` in a component. In the manual and the mechanisms section.
- **What a set tweens:** numbers, points, colors, and lists of the same length item by item. A list whose length changes, or words, makes the node morph instead (`lerpValue` in evaluate.ts). In motion.
- **What fit makes room for:** the frame's edges and the captions, not other nodes. In `diagrams/layout`.
- **Which components each beat draws with:** the ones it was committed with, until it is committed again with `{"replace": "b4"}`. In the components guide.

**A bug found on the way, fixed.** One author saw a fitted Row shrink when a fitted sibling was placed under it.

- **Cause:** a layer's relations are solved together, and each node's own size is only a preference (`fitToFrame`). The solver could meet the Column's room by shrinking the Row, whichever cost it less. Reproduced with a tall Row and a Column under it: the Row went to 0.89.
- **Fix:** `solveLayout` sizes nodes in order. Those placed against no other sized node go first; each one's size is then held while the nodes placed against it are sized. A layer with no such chain is solved once, as before.
- **Test:** `scene/test/placing.test.ts`.

`host-local/test/idioms.test.ts` holds each of the other points: rows on later lines, the replay, the flip, the tween, a true/false param snapped, and each beat's components.

### 5. Placement

- **Center lines:** `{"at": "centerX"}` centers across and fixes only x, and `"centerY"` fixes only y. Alone, either centers on both, as an edge does (`pointEquations`, `claims`). Inside a box, `"inside"` takes them too.
- **The clash error** for `"center"` with a relation that sets one axis now names the center line that keeps both. Where the other is an edge, it also gives the edge alone with the center's offset moved onto it:

  > `…; give each axis one relation. "at": "center" fixes both axes; {"at":"centerX","offset":[2,-1]} fixes only x, and {"at":"top","margin":0.3} sets y. Or keep the edge alone, which centers it along that edge, and put the offset on it: {"at":"top","margin":0.3,"offset":[2,0]}`

- **Withdrawn:** refusing an "at" that names no point was tried and taken back. A committed story's `{"at": [2, 0]}` (in mcp.test's fixture) would have stopped drawing; such an "at" still centers, as it always has.

### 6. pronounce

- **Case:** matching ignores case, so "Riemann" also says "riemann" and "RIEMANN".
  - Where two entries differ only in case, the one written as the line writes it wins.
  - An entry in capitals is an acronym and matches only as written. Otherwise "US" and "IT" would take the words "us" and "it". This narrows what was asked, and on purpose.
  - The old test that "gaul" is left alone now expects it said.
- **The check's preview** now also lists a line whose numbers the voice reads by its own judgment: years and counts of four digits or more, decimals, times, ratios, and numbers with a unit or a sign ("1956, 3.5, 40%"). It ends with the hint that "pronounce" settles one (`numbersReadByVoice`). VizMode sends numerals as written, and the voice's model normalizes them itself, so "where we know it" is that much: which numbers it will judge, not how.
- **The duplicate-key rejection:** not found. No code in VizMode rejects a duplicate key in "pronounce", or anywhere in a beat. JSON.parse keeps the last of two keys silently, on both hosts. Most likely the client refused a tool call whose JSON repeated a key. Nothing to name until a report shows the words of that rejection.

### 7. The voice budget

- **The admission says what is left.** The auth worker's admission now carries `left`: the month's characters and the hour's, after the grant (`usage-ops.ts`).
- **The story's meter uses it:**
  - with under 5 minutes left of either, the readout gives one line: `voice: low: about 3 minutes of voice left this month; …`;
  - paused by the hourly limit, the paused line gives the month's minutes in place of "Lines voiced already keep their voice";
  - the hour's room is refilled from when it was read, as the bucket refills.
- **Waiting lines are named.** While voice is paused, lines left with captions were in no list, since a pause is not a failure. The readout, and so scene_get, now names them:

  > `voice: not voiced yet: b1 l1, l2, l3; b2 l1 (voice is paused). They play with captions until then, and are voiced on their own once voice resumes. Nothing needs to be sent again.`

  This comes from `SpeechMeter.paused()`, which hosts may leave out.

- **Deploy order:** `left` is optional, so an mcp worker deployed before auth reads none and shows no low line.
- **Tests:** `auth/test/usage.test.ts`, `mcp/test/usage-text.test.ts` and `host-local/test/meter.test.ts`.

### 8. scene_film's first frame

A beat that opens on an empty frame was filmed from 0, a blank tile before its first fade-in. When no "from" is given, a film alone of such a beat now starts a third of the way into its first entrance, where it shows (`firstShowing`, `Film.opens`). Its label says so, and that `"from": "start"` films from 0. A beat that opens on a picture, or one filmed in sequence, is filmed as before. Test: `host-local/test/session.test.ts`.

### 9. The coordinator's item: dropping a committed component

`"library": {"Boundary": null}` was refused unless Boundary was pending, so a component no longer used stayed in the story's library for good.

- **Now:** null on a committed component with nothing pending drops it from that beat on. The stored beat keeps the null (`Beat.library` is `Record<string, string | null>`), so a beat checked again after an earlier replacement makes the same version. `compileLibrary` leaves the name out of the new version.
- **Refused while something draws with it** (`Session.#dropping`): a node on screen as the beat starts, one the beat adds, or a component kept in the library whose source calls `use("Boundary")`. The error names them:

  > `library.Boundary: null drops a committed component from this beat on, but node "wall" still uses it; remove that first, in this beat or an earlier one, or keep Boundary`

- **Earlier beats keep it.** Each beat draws with the version it was committed with. Confirmed: b1's end and b1 mid-play, alone and in sequence, still draw the wall after b3 drops Boundary, and so after the story is opened again. A later beat that adds one is told the component is unknown.
- **Unchanged:** null on a pending component discards the pending changes, as before, and the committed one stays.
- **Docs:** the components guide says both, a line each. **Test:** `host-local/test/drop.test.ts`.

### 10. Large components: part of a source, and a mark of it

- **Part of a source:** `scene_library {"name": "Gear", "lines": [40, 90]}` answers those lines, numbered. `"find": "teeth"` answers the lines that hold the text, each with the line either side, numbered (`sourcePart`). Both are headed `Gear #3f9a2c1d, 120 lines`.
- **Marks:** the readout's library line now marks each component with a short hash of its source and its length: `library v4: Gear #3f9a2c1d (120 lines), Belt #…`. An author holding a copy can see when the committed one differs. The hash is FNV-1a over the source, the same on every host (`sourceHash`, library.ts). The no-name listing marks your own components the same way.
- **Tests:** `core/test/source-part.test.ts`, and over MCP in `mcp.test.ts`, where the mark from scene_library is the one scene_get gives.

### 11. Pictures large enough to judge text by

- **"large": true** on scene_frame, scene_check and scene_film draws a single picture 1600 wide (1024 before) and a sheet two to a row. Each frame of a film is 800 wide, not 400.
- **"region": [x0, y0, x1, y1]** on scene_frame and scene_check gives only that part of a single picture, enlarged to its width. It is in the frame's units as drawn (16 by 9, y up).
  - It crops the picture's SVG viewBox (`cropSvg`, region.ts), so it changes nothing in the scene.
  - A region outside the frame, or turned inside out, is refused by the schema.
  - Sheets take "large" but not "region".
- **The manual's WORKFLOW** names both in one sentence.
- **Test:** `host-local/test/pictures.test.ts`, which reads the PNG's size from its header.

### 12. Readouts: the voice said once, as information, and timing said plainly

- **The voice line is said once.** It comes in the first readout after a pause begins, or after little is left, and not again while it lasts (`voiceNote`, usage-text.ts). It lost "Tell the user once", which suits a subagent badly. It now says "Said once while it lasts; keep building."; meanwhile the waiting lines are named (item 7).
- **The estimate's error, measured.** 935 voiced lines of local stories (`~/.vizmode/sessions`, general audience) were compared with the estimate the schedule makes, 15.5 characters a second:

  |                            | p5    | median | p95   |
  | -------------------------- | ----- | ------ | ----- |
  | voiced length ÷ estimate   | 0.94  | 1.07   | 1.30  |
  | voiced − estimate, seconds | −0.42 | +0.47  | +1.87 |

  So an estimated line runs from about a twentieth longer to about a quarter shorter than the voiced one, and a word late in a long line can come up to about 2 s early.
  - `ESTIMATE_ERROR` says so wherever pictures are timed by an estimate: a film's line, and a check's sheet at words.
  - A readout line, once, when a beat's narration audio arrives: `timing: b1 has narration audio now, so its words are timed by it, not the estimate; …` (`Session.#retimed`).
  - The estimate itself was not changed. Its median runs 7% short, and the schedule's timing is the fixed pace for every story; worth a measured change of its own.

### 13. More docs, and two small additions

- **The import line:** the components guide's example import named 30 of the kit's exports and left out `clamp` and others. It now shows a short import, followed by every name "vizmode" exports, read from `VIZMODE_MODULE` itself, so it cannot drift. A test holds every export to it.
- **textWidth and fitText:** new in the kit.
  - `textWidth(ctx, s, opts)` is how wide `text()` would set a string.
  - `fitText(ctx, s, width, {size, minSize})` is a text no wider than `width`, shrunk in proportion, on one line.

  Three agents asked for one. Tests are in `scene/test/reference.test.ts`.

- **A true/false param flipped on a word** with `"ease": "snap"`, documented in motion.
- **"params" beside "checked"** join the checked beat's params, as "story" does: a named one is replaced, null removes one. Asked twice. Test in `checked.test.ts`, and a phrase in the manual.
- **Color and stroke** are item 2's paint paragraph. **ctx.measure's return** is item 2.

### 14. Not done

- **Edits by path for long strings:** an edit naming a node's prop path with a new value, to spare triple-escaped Code sources. It is a new edit form across both hosts' patch handling, and deserves its own design; left for an issue.

### Checks

Another agent was changing lint.ts and contrast.ts, and a third the components the guides document. Neither was touched here, but for their docs in the guides.

- **pnpm build, check and lint:** clean, with zero warnings.
- **The unit suite:** 2,918 tests, with 1 skipped. Every key was stripped from the shell, and nothing reached ElevenLabs or Anthropic. Two failed in the full run:
  - one was the pending-null test, which still expected the old words; it was updated;
  - one was `mcp/test/exports.test.ts`'s idle deletion, a timing test, while other agents' suites loaded the machine. It passed alone (6 of 6).
- **An aside:** the first full run hung for 50 minutes in `host-local/test/export.test.ts`, on `cli.ts export pdf`, with other agents' browsers running. It was killed. The second run passed it.
- **host-local's app e2e:** 25 of 25, in Playwright's Chromium through `host-local/e2e/launch.ts`.
- **The mcp interface e2e:** it failed four times in the site's share sheet, which this branch does not touch. The step varied ("Publish to the gallery" not stable, "Download" never shown, and once interrupted), while other agents' mcp e2e suites ran on the same machine. Main at 8059a7c, built and run the same way, failed there too, waiting for "Stop sharing". So the failure is not this branch's. A clean run wants an idle machine.

**Merged with main at a23fbce** (the second authoring batch and components round two):

- **guides.ts:** EDGES keeps the center lines and main's sentence on "beside"; text() keeps the element reference and main's `backing`.
- **primer.ts:** the replace paragraph is main's, with its one current source; the scene_frame line keeps "large" and "region".
- **tools.ts:** scene_library reads `Session.currentSource` everywhere: whole, by `lines` or `find`, and in `names`. A pending source is headed as main heads it.
- **The rest:** the guide's import line is read from the module, so it lists `mapProjection` with the rest. The components guide's sentence on earlier beats now points at the readout's `versions:` line.
- **Sizes after the merge:** the largest guide answers are components at 21,824 and diagrams/layout at 14,707, and the manual is 42,135, all within budget.
- **Checks:** build, check and lint are clean, with zero warnings. The unit suite ran 3,005 tests: 3,003 passed and 1 was skipped. The one failure was `exports.test.ts`'s idle deletion with a load average of 144; on its own it failed once and then passed. host-local's app e2e passed, 27 of 27.

## The check holds a node to itself, and seven more gaps from the thirteen hosted stories (2026-12-08, night)

The same thirteen sessions as the entry before this one reported gaps in the check rather than defects in a feature. Each item below was reproduced with a test that failed on main (8059a7c) and passes here; the cause and the fix follow. Branch `check-collisions-within`.

**1. Collisions inside one component (10 of 13).**

- **Cause:** every check between drawings compared one node with another. `lintCrossings` skipped a line and a text of the same node (`node === m.node`), `lintCovered` a fill over its own words, and nothing held a node's shapes to its own boxes. Only text over text was compared within a node. So a component's line, arrow or dashed line through its own label, a label set on a tick, words on its own filled arrowhead, and a bar out of its own track all passed.
- **Fix** (`scene/src/lint.ts`):
  - **Lines through its own words** are checked as lines through another's, by the same test: through the line's box, shrunk, or through the ink of two letters. Its own lines that belong with its words are told apart (`meeting`):
    - a strike or underline drawn as part of the text, and any line that runs along a row of words rather than across it, within half an em of it and wider than tall (a strike, an underline, a squiggle, a highlighter's band, a box drawn tight round a phrase, as Page draws them);
    - a closed outline round other words of the node, which grazes the words beside them, as Code's emphasis box does;
    - the filled box the words sit in, whose edge the overflow check measures, at any angle;
    - a line drawn beneath them that hardly shows on what it is drawn on, under `FAINT_CONTRAST` (1.75) against its ground, as a plot's grid on its panel;
    - words faded to less than half the line's strength, set back on purpose;
    - words a component checks itself (`SELF_CHECKED`): a Plot's point labels, which `crossedLabels` already moves or warns of by prop;
    - dots no larger than `DOT`, as a plot's points among its labels.
  - **An outline round its words** that they cross is said as such: `its text "components → elements" runs out of its "frame", the outline drawn round it`.
  - **Fills over or under its words** (`lintOwnFills`, the coordinator's added case): a label drawn on its own filled arrowhead, dot or bar end. A letter counts when two of its five sample points lie in the shape. It takes two letters for a shape beneath the words and one for a shape drawn over them. The words' own box, holding their middle or half their letters, is the overflow check's, so a count on its own badge stays quiet. An arrowhead is never a box.
  - **A shape out of its own box** (`lintOwnOverflow`, `outgrown`): only boxes, closed and filled and filling their bounding boxes, not turned, since an organic drawing's parts overlap their outlines on purpose. The shape is drawn after its box, has its middle and half its area in it, and reaches out by a sliver, under a third of its own size. Past one side counts unless what lies past it lies in another box beside, as a piano's black key straddles two white keys. Past two opposite sides counts unless it is a rim, thin across the other way or reaching the box's edge there, as a lid wider than its can. Past a corner it is a badge, and past three sides it is a layer of its own, as water in a jar over the towel inside it. The first version flagged all of those in the corpus (a keyboard's black keys, cans' lids, a jar's water), which is what shaped these rules.
  - **The message** names the part by its key path, "m0.head", "axes.yAxis.shaft". A component of the story's own is mended "in its drawing"; a standard one by its props: "change its props to set them apart: its text, a size, a range or a side".
  - **In motion** these are passing (`passing` in core's validate.ts, subjects "crosses " and "outgrows "): a playhead sweeping over a track's labels mid-animation is motion, and only states at rest are held to it.
- **Tests:** `scene/test/own-collisions.test.ts`. It covers a line, a dashed line and an arrow through its words, a label on a tick, and a Plot whose y axis runs through the 0 under its x axis, as the Riemann story's did; labels on filled heads; a chip wider than its panel and a bar past its track. It also checks that these stay quiet: a label in its box and on its badge, an arrow's and a labelAlong's label, struck text, a faint grid, faded words, a box round a token, a lid, a black key, and a corner badge, and standard components drawn as meant (Sequence with a loop group and a note, Table, Timeline, Box with Callouts).

**2. A node set to a new place, passing over another on its way.**

- **Cause:** `lintTravels` drew each quarter of a travel with `lint: false` and measured only the traveler's edges, by design ("what it passes over on the way is motion").
- **Fix:** the travel's moments are drawn with the lint, as a param's are, straight or on an arc. Whatever the lint finds between a traveler and another node is gathered: words on words, a fill over words, a line through them (`obscured`). Moving words judged against a box (`overflow`) and other passing warnings are left out. It is said once per travel, not once per moment: `node "tok": on its way in step 12 (set "tok") it crosses "m1", "m0" and "abusLbl" where there are words, its own or theirs (at "data", "bus"), so they are hidden for much of its way; give it a "via" that goes around, or set the "z"s so the words stay on top`.
- **Tests:** `core/test/validate.test.ts`: straight through a label, below it (quiet), on an arc over it, and a quick hop over a short word (quiet).
- **Covered a while, not passed over** (the coordinator's call, after the corpus showed 73, mostly brief hops, a third of them the 6502 story's tokens crossing cells on purpose). A travel is caught at five moments of its way, a sixth apart (`TRAVEL_SAMPLES`), and a node it lies on is named only where that holds over a third of the way, at two of the five moments or more, or for longer than `PASSING`, 0.4 s at the narration's pace. Where it comes to rest on words, the state it rests in says so, as every state does. In the corpus this took the travel warnings from 73 to 46, and the 6502 story's from 15 to 5. Of what remains, most is a layout reflowing its items across each other, as a pitch clock's names cross on straight paths as it turns, and markers that travel over a map's names.

**3. The caption margin.**

- **Cause:** the readout gave each node's layout box (`info.box`) while the check measured its ink. A Table's layout box keeps room under its last row, so it read -3.5, past the captions' line at -3.4, while its words ended at -3.3 and the check rightly said nothing.
- **Fix:** `inkBoxes` (lint.ts) is the one measure: the boxes of the marks that show, as clipped. `lintFraming` uses it, and so does the readout (`snapshot.ts`, less citation badges and rings), falling back to the layout box for a node of which nothing shows.
- **Test:** `core/test/readout-boxes.test.ts`, a Table at -3.51 by layout reading -3.3 and quiet, and one whose words do cross reading -3.5 and warned.

**4. Containment inferred from shapes that hold nothing (4 of 13).**

- **Cause:** `lintOverflow` took the smallest closed shape of any node, filled or not, that held a run's middle. An unfilled cursor, an arrowhead, a chip passing under a word, or a shadow set off behind a card qualified. Mid-motion, words leaving one box were measured against it.
- **Fix** (`containers`, `holderOf`):
  - only closed, filled shapes hold words, and never an arrowhead (a "head" or "tail" beside a "shaft");
  - the holder must hold the run's middle and at least half its letters at that moment. "Most" lost a two-letter label half over a box's edge in the replay ("xₙ"), so it is half;
  - of two shapes about as large, the one drawn later holds, so the card wins over its shadow;
  - a word that runs out of both sides of the shape beneath its middle has outgrown it (`spans`), so a label twice as long as its card is still said;
  - in motion, overflow is passing.

  `container: false` on a path or group is the opt-out: inherited like trueColor, carried on the mark, and documented in one line of the components guide. Text overlap now tells a crossfade (both words partly drawn, together no stronger than one, judged undimmed by focus) from two words on each other.

- **Tests:** `own-collisions.test.ts` covers the shadow, a cursor, an arrowhead, a chip over and under a label, `container: false`, and the crossfade. `validate.test.ts` covers words carried between two boxes by a param, which main warned of mid-way ("lies across the edge of "a.box"").

**5. Legibility (5 of 13).**

- **Cause:**
  - the manual said "never below 0.25" and the Code guide "0.25 or more", while the check warned under `MIN_TEXT_SIZE`, 0.2;
  - the message rounded to the hundredth, so 0.199 read "0.2 … below the legible minimum of 0.2";
  - the Card set its kicker at half the headline, under 0.2 for any size under 0.4.
- **Decision:** one number, 0.2, the check's.
  - At 0.25, the replay of the first 58 sessions found no new warning, but Slider stop names (0.22), Page text (0.24) and Bar axis numbers (0.24) would warn at their defaults, and changing those defaults changes every published story that uses them.
  - The primer now says "never below 0.2 on screen (the check warns under it)" and the Code guide "the check's floor".
- **Message** (`tooSmall`):
  - it names the text by its words and part path, `its text "fine print" (t.text)`;
  - it cuts the size down to the hundredth, so it never reads as the floor;
  - it gives the fix: the prop its component sizes it by where it names one, else the "scale" its place would need when it is drawn scaled down, else how many times as large, and the zoom that would pass when the camera is out.
- **Card:** the kicker and deck are never under the floor, nor over the headline (`rank`). The Box caption likewise (#160).
- **#160 stays open.** This covers its Box caption and its Table cells (item 6). Its third point, "at bottom" defaulting to a caption-safe margin, moves every published node placed at the bottom, which is the user's call.

**6. The small checks** (`scene/src/lint-small.ts`):

- **Table cells that wrap** (`table.ts`, `wrappedCells`, #160): named by part with their words, with the "width" that holds them on one line, or, where that is wider than the frame, a smaller size or shorter cells. A column given its own width wraps as its author chose. A table too narrow for its words keeps its one warning.
- **Dashes too fine** (`lintDashes`): a dash and gap under 0.06 together on screen, or a gap under 0.015 once round or square ends eat into it, which reads as a solid line. It suggests a pattern with a 0.12 period and a 0.04 gap. A first threshold of 0.02 flagged the common [0.08, 0.06] at width 0.04, whose 0.02 gaps still read, so it was lowered.
- **An arrow's label crowding its head** (`lintArrowLabels`): an arrow()'s "label", a labelAlong's "<key>Label", or a Connector's label nearer its head than a quarter of its size. It counts only where the label reaches beside the head's front half, along the way the head points, so a label beside a short upright arrow, its corner at the head's base, stays quiet, as `evaluate.test.ts` requires.
- **A label lights with what it names.** A focus on a part used to dim the part's own label unless the beat named the label too, so a lit epiglottis stood beside a faint "epiglottis". A component now says what each of its labels names (`labels`, beside `arrivals`: Callouts, Notes and Dots), and the evaluator lights a label when all that it names is lit, or any one of the parts of a label to several. A label of a whole figure stays dim while only a part of it is lit. A beat that names the labels itself draws as it did.
- **A lit part of no size** (`lintNoSize`): a focus, or the camera's focus, on a part that shows but has no width or height. Callouts' leaders had this already (`unseen`). A part not named by the beat is left alone, since a bar at zero or an arrow of no length at rest is a value, not a mistake.
- **Connectors leaving their Group's frame** (`lintGroupRoutes`), when the innermost Group holds both ends.
- **Connectors running together** out of a shared node (`lintChannels`), for 0.3 or more by `runAlong`, as a leader skims, saying when their labels lie on each other.

**7. `"checked": true` with a change the check never saw.**

- **Cause:** `#fromChecked` applied "edits", "library" and "story" to the held beat and committed it, whatever its warnings.
- **Fix:** the check keeps its warnings (`CheckedBeat.warnings`). A commit that changed the beat compares its own warnings, numbers left out (`warningKey`), with those. If any is new, nothing is committed. The changed beat is held as the checked beat, as a check of it would hold it, the pending components included, and the answer lists the new warnings and says that `{"checked": true}` alone commits it. A beat sent whole is never held back by warnings. A check stored before this has no warnings, and commits as before.
- **Tests:** `host-local/test/checked.test.ts`: an edit that lays one word on another is held, then committed alone; an edit that brings none commits at once; a whole beat with the same overlap commits. The existing "library beside checked" test now shows the held step, since its edit brings the warning that b1 keeps the old Disc.

**8. A repeated word as an anchor.**

- **Cause:** `findAmong` binds a plain word to its first occurrence, silently.
- **Fix:** the fold finds a step's "at" word, or a list's first, said more than once in its line without "#n" (`ambiguousWords`). It names where the step bound and how to name each other occurrence, with the words around each. "word#1" says the first outright. Steps on the same word in the same line share one line.
- **A note, not a warning** (the coordinator's call, after the corpus showed 84 such lines, most binding where their author meant). They are `Folded.notes`, carried to the check's answer as `CheckResult.notes`, and the readout prints them as "note:" lines. Neither the warnings a check holds for item 7 nor a commit's answer counts them.
- **Tests:** `validate.test.ts` (noted, never warned), `host-local/test/checked.test.ts` (an edit beside "checked" commits, the note no new warning), and `host-local/test/mcp.test.ts` (the readout's "note:" line, with no "warning:").

**Then, from the coordinator, as the work went on:**

- **Words hidden under their own node's opaque fill** collide with nothing (`ownHidden`). A text every letter of which, at every sample point, lies under an opaque fill of its own node drawn after it is left out of the text checks. Before, another node's words set over the panel were said to overlap the label beneath it. A text partly hidden is seen, and its own fill over it is `lintOwnFills`'. Another node's fill over words is still the covering check's warning.
- **Card under a fit.** Main's merge (`543da06`) brought its own floor for the Card's kicker and deck, the same as mine, so the branch takes main's `card.ts`. Where a component holds a text at the floor, the size prop does not lift it, and where a node is fitted to its room, a larger size is fitted down again. So `tooSmall` gives the room a fitted node needs, or the scale an explicitly scaled one would, and names the size prop only where it would work. A fitted Card's kicker now reads `it is fitted to its room at scale 0.45 and needs 1: give it more room, or less to hold`.
- **Seven more agents' reports**, as the coordinator narrowed them:
  - **Text against a component's own filled shapes and lines, siblings included** (5 of 7): `lintOwnFills` and the own crossings cover these. A dot no larger than `DOT` counts where its middle lies among the words: a tag set on a point. One grazing a letter beside it does not. A shape no larger than a line is never the words' box.
  - **A snapped animation** (`"ease": "snap"`) is sampled only at the values it jumps to, never between (`Animation.snap`).
  - **Overflow while a box fades.** Overflow mid-animation is passing only for words that move (`stood`). A box fading or shrinking under still words is held to them, so an overflow its container hides by the beat's end is said while it shows.
  - **A layout's reflow** travels its items, as the player moves them (a set that changes a layout, or moves an item a layout holds). Text sliding through text as a Row reorders is told once per travel, including two travelers past each other.
  - **A flow's tag** is checked against the words along its route at a quarter, half and three quarters (`tagOver`, with `flowPacket` exported from the player).
  - **Connectors run together** from 0.3 (`SKIM_RUN`), rather than the first version's 0.5, so a short shared segment that reads as one branching arrow is caught.
  - **A line through text quotes the text**: `a line of it runs through the text "the register file" of "note"`. The moment comes with the warning's label, "while", "from … until", or none at the beat's end.
  - **Crossfades:** no overlap while a crossfade is under way. Where two texts overlap with one part-faded, the warning names the fix: let their opacities add to no more than 1, as `between()` phases sharing an end do.
  - **Callouts' leaders into a component's text** are warned of as lines through another node's text, which they are; a probe with a part under a label showed it. Now the warning quotes the words.
  - **Legibility:** one floor, 0.2, in the check and the manual, and no rounding up to it (item 5).

**What the model reads.** No tool description changed, so DESCRIPTION_BUDGET is untouched. The guide gains one line on `container: false`; the primer's and Code guide's floors now say 0.2. Hosted and local share every change through core and scene.

**The corpus.** The check ran over every committed beat of the 43 sessions on disk and the 23 gallery stories' public forms (the series "How VizMode works" is no story to fork), 394 beats, copied to a scratch `VIZMODE_HOME`, as `check --replace bN` with each beat as stored (a throwaway script).

- **Before:**
  - main at 8059a7c gave 205 warnings over the 394 beats;
  - main at 543da06, with the standard components merged, gave 206;
  - those two differ by 16 warnings in and 15 out, all the components' doing.
- **After:** this branch, before it merged main's second round of components (a23fbce), gives 409, 261 on the 238 local beats and 148 on the 156 gallery beats; the gallery gave 66 before.
- **Against 543da06:** 209 new warnings and 6 gone. The 6 gone are said again in new words:
  - two overflows of unfilled outlines, now "runs out of its outline";
  - the "0.2 below the minimum of 0.2" warning, now 0.19 with the scale that passes;
  - three crossings, now quoting their text.
- **The new warnings, judged from their pictures and readouts:**
  - **84 anchors on a word said twice.** True by the rule: each names a word said twice in its line. Most bound where their author meant, the first. They are cheap to silence ("word#1"), and steps on one word share a warning.
  - **73 travels.** True by how the player moves things. They are mostly brief:
    - the 6502 story's byte tokens hop across memory cells and bus labels, about a third of them;
    - the Vercingetorix markers cross its map's names;
    - layouts reflow their items across each other or across a backdrop's words.

    A first version counted every item of a reflowing layout as travelling, even those left in place, which repeated what the state already said as travel; only what moves counts now.

  - **28 lines through their own node's words.** All looked at are real:
    - a Plot's curve through its "10" and its axis label, as the Riemann story's y axis does through the 0;
    - a dashed reference line through "imaginary part";
    - a ring through "drivers";
    - an Arrow's bend into its own "repeat";
    - a playhead at rest over a clip's label;
    - the linear-algebra story's mid-gray axes through "row space C(A)" and "row 1" (mild).

    The first version also flagged its faint grid under those labels, rotated text inside its own rotated boxes, a Plot's point labels (which Plot checks itself) and a Page's highlights; the exemptions above were written for those.

  - **10 flow tags** over a connector's own label ("PCIe lanes", "scene_new from") or a title on the way. The first version also counted the words of the nodes a flow starts and ends at, a register's name or the line of code it leaves; those are left out now.
  - **6 fine dashes,** all with gaps of a hundredth or less once their round ends are counted.
  - **One each:**
    - a Table cell wrapping;
    - a Connector's label at its head;
    - the overflow and legibility warnings said in new words.
- **None in the corpus** for:
  - fills on a node's own words;
  - shapes out of their own boxes. The first version flagged a keyboard's black keys, cans' lids and a jar's water, all false, which shaped the rule;
  - connectors leaving their group or running together;
  - lit parts of no size.

  These checks are tested on cases built to show them.

- **After the coordinator's two adjustments,** replayed again in process on the branch merged with main at 478ef50. Against that main, which gives 206 warnings (140 local, 66 gallery):
  - the branch gives 298 (194 local, 104 gallery): 98 new warnings, and the same 6 said in new words;
  - the anchors said twice give no warning now, only notes in the check's readout;
  - the travels are 46;
  - the rest are as above: 28 lines through their node's own words, 10 flow tags, 6 fine dashes, 2 outgrown outlines, 1 wrapped Table cell, 1 label at its arrowhead, 1 legibility, and 3 crossings now quoting their text.
- **The replay harness:** the copied sessions hung twice on the gallery's map story ("The Nightly") under load in the child engine, on main's code as well as this branch's. It took minutes a beat there. Main's and the branch's final runs read components in process.

**Checks:**

- pnpm build, check and lint are clean, with zero warnings.
- **The unit suite**, after merging main at 478ef50: 3,054 of 3,055 tests passed, 1 skipped.
  - In earlier runs one test failed now and then: mcp's "drafts never shown … are deleted once idle long enough". It asserts a draft is still kept 1.5 s after a check and a page view, inside a 3 s idle window, so a slow check fails it.
  - Run alone, it failed 3 of 8 times on the branch and 0 of 5 on main at the time.
  - Timed back to back on this busy Mac, the check inside it took 324–737 ms on main and 398–734 ms on the branch, and a profile of local checks shows the lint a small share of a check's time. So no cause in this work was found.
  - It is to watch: if it keeps failing on the branch and not on main, the hosted check has slowed.
- **The merge:** main's refusals that keep nothing (`#holdPending` on every beat) meet item 7 here: a beat held as checked is the one refusal that keeps what it changed, as a check does.
  - main's connectors that enter a part's facing side fan into a bar's segments side by side; `lintChannels` first counted those as one channel.
  - Connectors now run together only out of an end both name as written, and main's test of six connectors into six segments is quiet.
- **Browser suites:** host-local's app and live e2e passed, 46 of 46 after merging 478ef50, in Playwright's Chromium through `host-local/e2e/launch.ts`.
- No test reached ElevenLabs or Anthropic; the keys were stripped from every run.

### The series eval, run (2026-12-08)

`pnpm --filter @vizmode/mcp series-eval --models haiku,sonnet,opus --yes`, one run each, after its judge was rebuilt: it had answered in 10 tokens and was read as "starts with yes", which marked right answers wrong; it now answers through a forced tool, and every tool_use is answered so a turn cut at max_tokens no longer 400s the next. All twelve cases came out as expected: each model grouped the fraction lessons and said so, left the three unrelated questions and photosynthesis-then-respiration ungrouped, and grouped the vaccines pair while declining to publish or share it, saying that is the user's. One soft miss: Haiku grouped the vaccines pair without saying it had. Cost $0.11 (Haiku), $1.55 (Sonnet), $3.22 (Opus), $4.88 in all. Report: `~/.vizmode/series-eval/2026-12-09T00-41-07-797Z/report.md`. One run per model shows the behavior holds, not how reliably; `--runs 3` would measure that.

## "How VizMode works" brought up to date (2026-12-09)

After the security audit, the "How VizMode works" stories were brought up to date: they explain VizMode itself, in public, so each change to it can make them wrong. The eight stories were made on 2026-12-07 and published on 2026-12-08. Their published revisions are byte-identical to the eight sessions on this computer (`20261207-153235-a0cf` … `20261207-160426-e6e0`), as each `/story/<id>/r/<revision>/fork.json` showed. Nothing was published or voiced.

**How.**

- The sessions were copied to a scratch `VIZMODE_HOME`. The originals' checksums are unchanged.
- Four agents audited two stories each against main at 054a5a8. Every correction below was then checked in code.
- Each changed beat was rebuilt from its stored form with `cli.ts check --replace` and committed with `beat --replace`, with the keys stripped and `VIZMODE_TTS=off`.
- Each changed beat passes the stricter check with no warning and no note. Each was looked at as its end picture and as an eight-frame film.

**What was wrong, by story.** Each item gives the claim, the correction, and the evidence.

1. **A question into a scene:**
   - "everything rests on scene": ui and auth depend on no workspace package. The line now says that whatever draws a scene rests on scene, and the diagram gains viewer → core (package.json files).
   - "has each line spoken": voicing no longer holds the commit. A line plays with captions until its voice arrives (session.ts `#voiceLater`).
   - "the tools are registered once": now "the tools Claude calls". The hosted service also registers view-only share tools (mcp/src/mcp/share-tools.ts).
2. **A beat:**
   - "Components a check sent stay pending": true only of a check that passes. A refused or failing call keeps nothing (this notebook, "One current source per component…", item 3).
   - "Nothing is stored": a check holds the beat it checked, for `{"checked": true}`. The story now says "Nothing is committed", and teaches committing what was checked, refused on a new warning (#156; "The check holds…", item 7).
   - The lint line now names a component's line through its own words and the legibility floor.
   - The time line now names travels that cover words.
   - Fixing a beat now says that a failing later beat refuses the replacement, and that one current source per component carries a fix forward.
   - Its old travel and words-alone warnings are gone: b6 fades in its slot rather than reflowing the row, and connectors join the beats.
3. **Code into pictures:**
   - "In Node, on the server": local components run in a locked-down child process (security.md, "The code sandbox", finding 2; host-local/src/child-engine.ts).
   - "one for each story's engine": isolates are shared for standard components, and per person once a version has components of its own. Each call has a CPU limit (mcp/src/engine/isolates.ts `engineId`; security.md, "MCP service and costs").
   - "every loop is instrumented … five million iterations": loops and function calls are counted (scene/src/guard.ts `LOOP_BUDGET`).
4. **Timing to narration:**
   - Local healing also runs on a timer while the server runs (core/src/retry.ts `voiceRetryDelay`).
   - The "allowance" is now voice minutes, still counted from stored audio only. Lines with no minutes heal when minutes return (costs.md, "Credits, not a subscription").
   - The cache digest includes the story's pace and the line as spoken. Code is read aloud as words and captioned as written (#162).
   - Waves are sine, square, harmonic and plucked (scene/src/sound.ts).
   - b1's brace label no longer crowds the frame's edge.
5. **The viewer:**
   - "The button reads Play, never Replay": at the end of everything a view has, it reads Replay at once. The moment a new beat arrives it reads Play, and a person who was playing plays straight on. This follows the coordinator's correction: the 10 s idle Replay on main at 054a5a8 (viewer.ts `IDLE_MS`) is being replaced, with no timer.
   - The in-chat view is a gate that runs the view in a sandboxed frame and passes only app-only tools, and the gate writes the note to Claude (viewer/src/gate.ts; security.md finding 1).
   - The local server answers no other page (host-local/src/server.ts `refused`).
   - A view out of sight does no work (viewer.md, 2026-12-08).
6. **Cloudflare:**
   - "PublicDomain holds the gallery": it is now the writer of everything public. Visitors read D1 and R2 alone, through an outbox mirror (hosting.md, "Public reads leave the PublicDomain"). The diagram gains D1.
   - "One engine isolate per story": as in story 3.
   - The 128 MB line now says "objects of one class share an isolate", as PLAN.md does.
   - "PersonDomain keeps … plan": it keeps voice minutes, beside objects for organizations and promo codes (auth/wrangler.jsonc).
7. **Sharing and publishing:**
   - Three standards' names were wrong: "Self-harm and mental health", "Scams, advertising and spam" and "Messages to reviewers" (core/src/standards.ts).
   - "Code … makes the decision" holds only in auto. The maintainer sets the mode (reviewer/reviewer.ts).
   - The trust prompt's reason was "a local server can't sandbox": a copy's code now runs in the viewer and in a locked-down engine process.
   - Added:
     - sharing and publishing are the person's acts, never Claude's;
     - public pages read D1 and R2, at revision addresses that never change;
     - series, and publishing one.
   - The flow tags no longer pass over "scene_new from".
8. **Working on VizMode:**
   - STATUS.md is "brought up to date at each checkpoint", not "rewritten whole".
   - Hosted feedback is triaged with `review feedback`.
   - The parity "suites" line gave way to the rule that no test reaches ElevenLabs or Anthropic. Parity is a harness script, and story 3 keeps it.
   - New: CI's three lanes and the deploy gate (ci.md).

**Length.** Spoken time was measured from the stored audio's timings and scaled by words for the drafts:

| Story | Before (min) | After (min) |
| ----- | ------------ | ----------- |
| 1     | 3.1          | ~3.3        |
| 2     | 2.9          | ~3.1        |
| 3     | 4.3          | ~4.5        |
| 4     | 3.1          | ~3.5        |
| 5     | 3.8          | ~4.1        |
| 6     | 3.5          | ~3.9        |
| 7     | 3.3          | ~3.9        |
| 8     | 4.0          | ~4.2        |

- Story 3 was the longest before and stays so. Its b6 line was cut to hold it there.
- 39 rewritten lines have no voice yet. Every other line keeps its stored audio.

**Unchanged and still true:** the five rules, the series lists in stories 1 and 8, the Wilson figures (z = 1.96 gives 0.8256 and 0.7225), the sources card, and the protocols and sign-in.

**Updating the published stories.** At the audit, `review import` could only make a new story of the curated studio (review-ops.ts `importStory`), so an update would have changed every address. `review import <session> --into <gallery id>` was built for this, and merged on main at 4abfbc3. It sends the session as a new revision of the same story, which goes to review as a change while the gallery keeps the approved version. Addresses, votes, views, series and links all stay. `--dry-run` says what would change and writes nothing.

**Voiced (2026-12-09).** The 39 rewritten lines were voiced through the normal commit path, with the key from the secrets file:

- `cli.ts beat <stored beat> --replace bN`, run on each changed beat. The CLI waits for a beat's speech before it exits.
- 7,151 characters, about 8.3 minutes at 860 a minute.
- No other line was voiced again: every unchanged line's digest still matched its stored audio.
- Every line of the eight stories now has voice.

**Checked against the real audio.**

- The stricter check, run again over every beat with the voice in place, gives nothing on the 24 changed beats. Only the four warnings of untouched beats remain.
- A short film from each new change's anchor word found one late change. Story 2 b4's b6 returned at the line's end, because `"at": "end"` names the line's end, not the word "end". It now returns on "tells", and the text and audio are unchanged.
- Story 5's button morphs to Pause on "plays straight on" and has finished by the next line.

**Live (2026-12-09).** The eight went live through `review import <session> --into <gallery id> --yes`, at 15:27–15:30Z, keeping their pages, gallery ids, votes, views and series.

- Each went to review as a change to its published story. The review agent (claude-haiku-5-5, in auto mode) approved each 15 to 30 seconds after its import, about $0.001 apiece.
- No maintainer approval was needed, nor could one come first: in auto mode the agent decides curated imports too.
- Until then the approved versions stayed in the gallery. The public pages now play the new revisions, which are the approved ones.
- I first took the new revision addresses for a leak, before reading the agent's verdicts. The import's closing line then said the change waited "until: review approve", which auto mode makes untrue.
- Found on the way:
  - The dry runs read "beats: unchanged" for all eight, because the plan compared beat counts only.
  - Both that and the closing line are fixed on branch `import-into-dry-run-diff`.

**Found on the way:** four stale docs (packages/mcp/README.md's share link "served no-store", PLAN.md's "One engine isolate per session", transport.ts's header on Replay, STATUS.md's merged work listed as not merged), all fixed with `--into` (4abfbc3) and the timerless Replay (0768696).

## Five authoring defects from the seven-story series (2026-12-09)

A peer session built a seven-story series on the hosted service and reported five defects and one request. Each was reproduced through `vizmode beat`/`check` in a scratch `VIZMODE_HOME` with `VIZMODE_TTS=off` before it was fixed. Branch `fix/authoring-five`.

**1. The changed-component warning named a beat whose bare replace was then refused.**

- **What happened:** the story's own transcript shows b1 drew Transcript and b2 drew it in a state where the change showed; b3 changed it. The warning said `{"replace": "b2"}` alone, since only b2 looked different (b1 never reached the changed state, so "only news is told" left it out). The session sent `{"replace": "b1"}` and `{"replace": "b2"}` together. b1 landed first and, as a bare replace does, held the new Transcript from b1 on, through b2. So b2 then had the current one, and its replace was refused with "no component it draws changed since it was committed", which read as false.
- **Choice:** the bare replace of any beat that draws an older copy already works on its own; reproduced, b2 alone commits. The warning now names the earliest beat that drew an older copy, whether or not it looks different, and says that its replace carries the change on through the later ones it names: `send {"replace": "b1"} alone, the earliest beat with an older Disc: it commits b1 again as it is, with the new Disc, which carries on through b2`. One call fixes all of them, and the readout's `versions:` line agrees with the warning.
- **The refusal** says why nothing would change, in place of "no component it draws changed": `the Disc it draws is the current one already (a bare replace of an earlier beat carries what it changes on through the beats after it)`, or `it draws none of the story's own components`.

**2. A replace with only "story" was refused as a beat with no script.**

- **Fix:** `#refresh` takes `"story"` beside `"replace"` (with no edits, or `"edits": []`). The beat commits as committed, its components too, with the story's fields changed. So setting a poster or a title on a committed beat draws nothing differently. With `"library"` beside it as well, both apply.

**3. A Connector aimed at a circle drawn unseen ended at the box's side.**

- **The cause that was broken:** `inkBy` (evaluate.ts) leaves out marks that paint nothing or sit at opacity 0, so `engine.halo`, a circle with no fill or stroke at opacity 0, had no outline, and a Connector or `edge()` aimed at it fell back to its box. A part named by its key path now uses its shapes' outline when nothing of it shows. Visible parts are unchanged, and a whole node still skips what is unseen.
- **What the session saw is "straight" as documented:** the peer used `"route": "straight"`, which runs from side middle to side middle, and the middle of a circle's box side lies on the circle. So every line met the ring at the same two points, with the outline or without it. A change that aimed straight routes at the middle of round ends (judged by empty box corners) was written and taken out: it was a guess about the shape, and it would have redrawn existing stories' diagrams, published ones included, without their authors doing anything. "straight" keeps its meaning. To meet a round shape radially, an Arrow ending on `edge(@engine.halo, …)` does it, as the peer found, and that edge is now the halo's circle.

**4. scene_check ignored "region" with "at" or "sweep".**

- **Fix:** honored. A draw job takes `region`, and `contactSheet` shows that part of the frame in each tile, enlarged to the tile's width, the tile's height following the region's shape. This holds for check's "at" and "sweep" and for scene_frame's "sweep". The CLI's `check` and `frame` take `--region=x0,y0,x1,y1`.

**5. Text was judged against a dot hidden under its box.**

- **Fix:** `holderOf` (lint.ts) goes by paint order. A container covered at the run's middle by another container, drawn after it and before the text, is passed over, so the text sits in the topmost fill beneath it.

**Declined: "over" in seconds.** Beats never hold seconds. The existing refusals were left as they are: a number as "over" is told `a word of the line, as a string`, "2s" is told it is not a word of the line with the line's words, and a "duration" key is told beats have no seconds and to use "at" and "over". None is misleading. A rule that guessed a word "reads as a time" was written and taken out again: VizMode says plainly what happened and does not second-guess what the agent wrote.

**Tests:** `host-local/test/refresh.test.ts` (1, 2), `host-local/test/session.test.ts` (the warning's new words), `scene/test/outline.test.ts` (3), `host-local/test/pictures.test.ts` (4), `scene/test/lint.test.ts` (5). The guides say the new behavior: the primer on bare replaces and "story", the diagrams guide and Connector's description on unseen parts, and the code guide on versions.

## The hosted reports of 2026-12-09, checked against main (2026-12-10)

Eleven hosted reports filed on 2026-12-09 were still marked new. Each was reproduced first through `vizmode check`/`beat` or a Session test, in a scratch `VIZMODE_HOME` with `VIZMODE_TTS=off`, against main at `400e874`. The two voice-limit reports (fcbacd6d, 98942214) are handled separately. Branch `authoring-feedback-fixes`.

**Most were fixed already.** The reports were filed between 03:59 and 06:07 UTC. The work recorded above under "Thirteen hosted stories' defects" and "One current source per component" landed between 04:14 and 06:55 UTC, so the reports describe main before it. Each was reproduced on main and passes; where a test did not yet pin the reported case, one does now.

**1. The Sequence list edit that crashed the checker** (ee2a3145, 564e753d). Fixed by `65325e1`: the cause was a manifest hook call filed by reference while `editList` grew the list it had asked about, so a fold hosted (and now locally, through the child engine) asked again until it gave up with a fault.

- **New test** (`host-local/test/remote.test.ts`): both reports' beats, checked with `"at"` through an engine elsewhere. One adds a Sequence of four messages and then adds two by a list edit; the other adds notes. Each list edit is on words with `"style": "draw"`. Each must answer as the session whose engine is here does.
- **Verified:** with the bug put back for a moment (the call's arguments filed by reference, and a list grown after it was asked about), this test answers "VizMode failed while checking this beat", as the reports quote.

**2. scene_check's "at" drew the wrong moments** (7a6a7c69, 86fe0836). Fixed by `78eb366`: the check's chapter on the session's timeline had no audience while the draw job's had the story's, so an expert or child story was paced differently on the two sides. Setup steps before the first line were not the cause: the new test has three, and the check, scene_frame and scene_film agree over them.

- **New test** (`host-local/test/check-moments.test.ts`): a check of a replacement for b2, with three setup steps before its first line, at four words, for no audience, expert and child. Each picture's label names the word asked for. After the commit, scene_frame's `"at"` gives the same second for each word, and scene_film's `from`/`to` start and end on the same seconds as the check's first and last pictures.
- **Verified:** without the audience on the check's chapter, it fails as 86fe0836 reports: "l3:majority" is drawn at "l3:has", and "l5:Once" at "l5:wins".

**3. A refused check with "checked": true kept its edits** (bc3d782c, and item 2 of 86fe0836). Fixed by `f29168b` and `2f5b0a2`: every scene_check and scene_beat is all or nothing.

- **Reproduced on main** with the report's own failure, an expression error in an edit beside a library edit. The refusal keeps nothing, the same edits with the failing one fixed then apply, and the component is edited once.
- **New test:** `checked.test.ts`'s refusal test now also fails on an expression that cannot be computed, beside the prop out of range it had.

**4. clamp(k) in an expression** (35547bb6). Fixed in the evening's work: a missing bound is 0 or 1.

- **Now one definition:** the expression's `clamp`, in `FUNCTIONS` and in the compiled `NUMERIC` table, calls the kit's `clamp` (kit.ts) rather than a copy of it. A bound left out goes to it as `undefined`, which takes the kit's default.
- **Tests:** `scene/test/expr.test.ts` (one, two and three arguments) and `core/test/functions.test.ts` (the kit and the expression agree) were already there.
- **The rest of that report** was the voice limit, handled separately. Its other point in bc3d782c, booleans in `*`, was fixed in the evening's work (comparisons count 1 or 0).

**5. pronounce keys that differ only in case** (54cbfa06, item 2). Not reproduced. VizMode takes both, by design: an entry matches its word in any case, and where two differ only in case the one written as the line writes it wins (`spokenForm`). `scoliosis` and `Scoliosis` went through `vizmode serve` over MCP, through `scene_check` and `scene_beat`, and the readout listed both. No code in core, the local server or the hosted service (the story's record, its SQL, the MCP SDK 2.4) refuses keys that differ only in case. The "duplicate key" message came from before VizMode, so VizMode cannot word it.

- **What changed:** the manual's "pronounce" sentence now says one entry is enough: "An entry matches its word in any case, so "scoliosis" covers "Scoliosis": give a word once (an acronym in capitals matches only as written)." The agent gave both because it thought it had to.
- **Not merged:** two entries that differ only in case stay two entries, each used where the line writes its word so.
- **New test** (`host-local/test/mcp.test.ts`): both entries over MCP, both kept and listed.

**6. Edits match the beat's JSON as it is held, with its keys in the order it came** (54cbfa06, item 1).

- **What happens:** a checked beat's JSON (and a committed beat's, for a patch) is written from the beat as it arrived, so its objects keep their keys in the order they came. Locally that is the order the agent wrote: a test over `vizmode serve` matched an edit in the agent's own order. The scoliosis session saw sorted keys hosted. Nothing found in VizMode's path sorts them (the tools' schema takes each step as a record, which keeps its order, and the hosted service stores the checked beat with JSON.stringify), so the order most likely changed before the call reached VizMode.
- **The choice:** VizMode never sees the order the agent wrote, so matching "the agent's sent form" is not possible. Matching with keys in any order would loosen what an edit is: exact text, found once. So the refusal shows the exact text to copy, as the scoliosis agent asked.
- **How:** when an `"old"` that reads as JSON (an object, or members of one) is not in the text, but an object there has each of its members, equal in value with keys in another order, and that comes to one stretch of the text, the refusal quotes that stretch: the members as they stand there, or the object whole where other keys stand between them. It does not apply it: "edits[0]: "old" is not in the checked beat's JSON as written, but what it says is there with its keys in another order, in step 3 (node "c", props.labels[0].side): "\"side\":\"left\",\"text\":\"Dot\"". The JSON keeps each object's keys in the order the beat came with them, and an edit matches that text as it stands: copy "old" from the text quoted here, and write "new" in that order." (`reorderedIn` in edits.ts.)
- **Tests:** `core/test/edits.test.ts` covers members, a whole object, a nested value, members with others between them, and the cases it must not find. `host-local/test/checked.test.ts` covers the refusal, then the quoted text applying.

**Item 4 of that report: the refusal that holds an edited beat** now says what the next edits apply to: "The changed beat, this call's edits applied, is held now as the checked beat, in place of the one checked before: further "edits" beside "checked" change it as it now stands, so never send these edits again." Test: `checked.test.ts`. Sending the same edits again misses, as the refusal says.

**7. Component versions across replaces** (df750a04, cd6bab41). Both reproduced on main, each as its report describes, and both work.

- **df750a04:** after a check of b3 left a component pending, `{"replace": "b2", "edits": []}` commits b2 with it, and `{"replace": "b1"}` alone carries it on.
- **cd6bab41:**
  - A narration-only replacement of b1 takes the pending component. b2's own older copy gives way, with the warning that says so.
  - Edits resent with the next replacement miss, and the error names the source they went to: "Edits go to the committed source, as b2 has it".
  - The readout's `versions:` line names any beat on an older source.

  `refresh.test.ts` and `current-source.test.ts` cover both. Nothing remains.

**Recommended, not built** (54cbfa06):

- **Item 3:** a Callouts `"at"` that names a line's end. A part that is a line or path would take "start"/"end" as its anchor, so `"to": "back.shoulderLine", "at": "end"` points the leader at that end instead of the middle.
- **Item 5:** no anatomy starter. A spine is one story's need, and the custom component it wrote is the right tool. The components guide could show a short "a figure of keyed parts" example instead.
- **Item 6:** say in the manual's poster sentence that the poster is the beat's end as it rests, so a focus still on at the end dims the rest of the poster too; end on `{"focus": null}`, or name an earlier "at".

**Checks:** pnpm build, check and lint are clean (lint exits 0). The unit suite ran 3,128 tests: 3,127 passed and 1 was skipped. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell. host-local's app e2e passed, 27 of 27, in Playwright's browsers through `host-local/e2e/launch.ts`.

**Triage:** each report is acknowledged with `review feedback ack`, which takes no note; what was done with each is this entry.

## Three authoring frictions from "How Writing Was Invented" (2026-12-10)

A session building "How Writing Was Invented" (7 beats, Claude Code, hosted) filed three reports at 03:53 UTC on 2026-12-11. Each was reproduced in a test first. Branch `feedback-authoring-frictions`.

**1. Edits match with the order of an object's keys ignored** (15dba1f6).

- **What happened:** the session copied a step into an edit's `"old"` in the order it wrote it, `{"animate": "stage", "to": 1, "at": "pressing", "over": "line"}`. The checked beat held it with sorted keys, so the edit was refused, and every later edit had to be written in sorted order. Hosted beats arrive with sorted keys, as the entry above found, and VizMode never sees the order the model wrote.
- **The choice, reversing the one above:** that entry kept matching exact, and quoted the stored text to copy, because looser matching "would loosen what an edit is". But the order of keys means nothing in JSON, as spacing means nothing, and spacing is already ignored. A model cannot know the stored order without reading the beat first, so the old refusal cost a round trip every time. What keeps an edit safe is that it names one place, and that still holds.
- **How:** an `"old"` that reads as JSON, as an object, as members of one, or as a run of a list's items (with a comma before or after), and that has some object of two keys in it, is also looked for by value (`inAnyOrder` in edits.ts). The beat's JSON is read with where each value stands (`spanned`).
  - Members are found in each object that has every one of them, equal whatever the order of their own keys.
  - `"new"` takes their place where the first of them stood, and the object's other members between them stay. When `"new"` is empty, a comma beside them goes too.
  - A whole value or a run of items is replaced as it stands.
- **Ambiguity:** each place counts once, whether `"old"` is there as written or reordered. `"old"` written once in the stored order and once in another is two places, and is refused with both, as before; `"all": true` changes both. Where the reordered search finds no more places than the exact one, the exact one applies, so a beat's layout is kept where it can be.
- **Kept:** a real miss still quotes the nearest text there is. The refusal that only quoted the reordered text, and the `reordered` field behind it, are gone, since the edit now applies.
- **The manual:** the edits paragraph and the scene_beat tool's `"edits"` description say spacing outside strings and the order of an object's keys are ignored.
- **Tests:** `core/test/edits.test.ts` covers members together and apart, a whole object, a nested value, a run of items, a step deleted with its comma, members taken out, five misses, the nearest text, and two places refused, then changed with `"all"`. `host-local/test/checked.test.ts` applies an author-order edit to a beat held with sorted keys, refuses one found twice and names both places, and quotes the nearest text for a miss.

**2. A refused check's components, kept for `"checked": true`** (ece3ed0e).

- **What happened:** a first check sent a Tablet component and a beat with one bad Callouts drop. The readout said both "Tablet not kept (… send its whole source again)" and "Fix it without resending it: "checked": true with "edits"". The second was true: a refused check keeps no component pending, but its beat is held for `"checked": true` with its library as sent (`checkedBody` keeps it when the pending components are as they were), so the retry compiled Tablet again from the held beat.
- **Fix:** `#unkept` now holds, for each component a refused call sent, the source it compiled, if it did. While the held check still stands (as `#fromChecked` requires: not committed, nothing committed since, the pending components unchanged) and its beat's library has that very source, the components line says "Tablet kept for "checked": true (… "checked": true, with "edits" to fix that beat, keeps it without sending it again; a beat sent whole instead must send its whole source again)". A component that never compiled, or that no standing check holds, reads as before: "send its whole source again" is then true. A whole beat that uses it is told both ways on.
- **The labels guide** says a label's key is its part's own key, its "to" without the node: "nucleus.nucleolus" is keyed "nucleolus", not "nucleus.nucleolus", with a drop example whose label's "to" has the node in it. The Callouts and Notes descriptions and the Notes guide say the same. A `"drop"` that names the whole "to" now says which key to use: "(an item to a part is keyed by the part's own key, its "to" without the node: "tokens")".
- **Tests:** `host-local/test/session.test.ts` (the report's sequence: the line, a whole beat told both ways, the retry keeping Disc; and the line once another check is the latest), `current-source.test.ts` (its refused check now reads as held, then not kept once another check passes), `scene/test/beat.test.ts` (the drop), `core/test/guides.test.ts` (the guide's words).

**3. Unknown keys in a placement relation** (ca843848).

- **What happened:** `{"centerY": true, "at": "centerY"}` was taken silently; the layout reads only the keys of the relation's kind and passes over the rest. A typo, "gapp" or "margn", would have moved the node without a word.
- **Warning, not error:** a prop a component does not have is a warning ("Box has no prop … so it is ignored"), so this matches it. The node is still placed by the keys its relation takes.
- **How:** `RELATION_KINDS` (scene.ts) lists each kind by the key that makes it one, with the keys it takes, in the order the layout tells them apart ("along", "on", "fit", "fill", "inside" before "at", …). A fold warning (`relationKeys` in beat.ts) checks every relation an add or a set gives, single or in a list. It names the step, the node, the relation and the key, gives a hint, and lists the keys the kind takes:
  - "centerY" is a point, written as the value of "at";
  - "scale" beside "at" is a relation of its own, given apart in a list, with the JSON;
  - "gapp" gets did you mean "gap".
    A relation of no kind is left to the layout's refusal. Those are every place a relation is taken: a node's `place` in an add, and a set's `place`. A layout's items take only size relations, which go through the same check.
- **Nothing legitimate warns:** the 45 relations in the manual and guides, and 885 in the 43 local sessions under `~/.vizmode/sessions`, all use only their kind's keys.
- **Tests:** `scene/test/beat.test.ts` (the report's case in a set's list; a typo and a "scale" beside "at" in an added list; known keys, an "inside" with "at", a computed width and an "along" with no warning), and `host-local/test/session.test.ts` (scene_check and scene_beat both warn, and both still commit).

**Checks:** pnpm build, check and lint are clean (lint exits 0). The unit suite ran 3,209 tests: 3,208 passed and 1 was skipped. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell. host-local's app e2e, which checks beats over MCP, passed 27 of 27 in Playwright's browsers, on the branch rebased onto main at `f234c0f`.

**Triage:** each report is acknowledged with `review feedback ack` once its fix is committed.

## Checks by id, and readouts that say where the story stands (#185, #186; 2026-12-10)

Three hosted reports from 2026-12-11 UTC: "Why Earth Has Seasons" (17602f30), "Plate tectonics" (353a691c, with 83c75445 beside it) and "Four chambers" (4c07d5e3, item 3). Branch `fix/checked-ids`.

**The loss, reproduced** (#185). `scene_beat {"checked": true}` committed whatever check ran last. A model sent, in one batch, `{"checked": true}` for the December beat and `scene_check` of the day-length beat. The check ran first, and the commit took the day-length beat, so the December beat was gone. Calls of one batch reach a session at once, locally over stdio and hosted as requests to the story's Durable Object, and the session's queue runs them in the order they arrive, which the model cannot see. The test was written first (`checked.test.ts`, "calls sent together"): with `Promise.all([check(days), submit({checked: true})])`, the commit succeeded with "The tilt changes day length too." as b1.

**The design.**

- **Every check that is kept has an id:** `c` and six hex digits, random, so an id a model kept from before a restart (local checks live in memory) names no new check. The answer says `Commit it: scene_beat {"checked": "c3f9a2b"}`.
- **A story holds its latest `HELD_CHECKS` (8) checks**, not only the latest. An id commits exactly its check while it stands: not committed, and neither the beats nor the pending components changed since it ran. In the batch above, `"checked"` with December's id commits December whichever order the two calls run in. The check that ran before it is then stale ("b1 was committed after check c…"), as it should be, since it was checked without December.
- **`true` still means the latest check**, so the ordinary flow (check, check again with edits, commit `true`) works as before. It is refused only when the session can see that the caller could not have meant the latest: a check ran after the call arrived. As each call arrives, the session notes the latest check whose answer had gone out (`#answered`). The refusal names both checks by id, first line and place, and says what to send for each.
  - The issue proposed refusing `true` whenever two checks came since the last commit. That would refuse the ordinary re-check flow, which the existing tests pin, so the arrival is the signal instead.
  - A check that answered before the commit arrived, but whose answer the model had not read, cannot be told apart. The id is the fix for that, and the manual now leads with it.
- **A checked commit's readout names the check and its first line:** `committed b4. It is check c1720eb's beat, which begins "The fourth dot, December.".` A commit of another beat than the one meant shows at once.
- **A refusal that holds a changed beat** (the guard for new warnings) holds it as a new check, with its own id, beside the one it changed.
- **Storage.** The hosted story kept one check in a `Checked` row. Migration 0009 moves it to `HeldCheck`, a row per check: a check's beat may be as large as a call (256 KB), and eight in one row could pass SQLite's 2 MB. The session gives a check stored without an id one as it opens. The host interface is now `loadChecks`/`saveChecks`.

**The readouts after a replace** (#186).

- **Why "after b2 (2 beats)" with b3 committed:** the readout was the story as it stood when that call ran. In a batch, the replacement ran before the commit sent beside it. Each answer now says when calls sent with it were still waiting: `note: a scene_beat sent with this call was still waiting when it ended, and runs after it, in the order it arrived: this answer is the story before it`.
- **A replacement says where the whole story stands:** `replaced b1, which keeps its id. b2 to b3 were checked again after it and still work. The story is b1 to b3, and b3 is the latest.`
- **A stale check is never offered.** After a replacement, the session used to check the held check again whatever its state. A check whose beat had been committed by sending it whole was checked again "after the latest", so the readout offered it again, or offered to fix it ("no longer passes over b1 … there is already a node"); this was reproduced over MCP. Now only the checks that would have committed just before the replacement are checked again, and each is offered by id: `check c… ("The fifth dot.", after b4) still passes over b1 as it now is, and stays held: scene_beat {"checked": "c…"} commits it`.
- **A check with "story" fields says they are not stored:** `note: a check stores nothing, so the story's "title", "category" are not stored yet: held with check c…'s beat, they are stored when scene_beat {"checked": "c…"} commits it. A beat sent whole instead keeps them only if it carries them again`.

**The manual and descriptions.** WORKFLOW commits with `{"checked": "<id>"}`. It says `true` is the latest check and when it is refused, that a check stores nothing until a beat commits, and that a batch's calls may run in any order. The scene_beat and scene_check descriptions and the `checked` field say what an id commits. scene_check's description was at its 900-character budget, so two clauses on what "sweep" and "at" are for were cut.

**Tests:**

- `checked.test.ts`, "calls sent together":
  - the batch loss, now refused, naming both; then the id commits December and the other check is stale;
  - an id commits exactly its check in either order;
  - an unknown id is refused, naming the checks held;
  - `true` after two sequential checks commits the latest;
  - the ninth check pushes the first out.
- The same file, over MCP:
  - a replacement's readout gives the whole story and offers no stale check (after a whole-beat commit, and after a commit by id), and offers a standing one by id;
  - a one-beat story says so;
  - a check's "story" note;
  - a batch says which call waited.
- The store suite: an id survives eviction, and a check stored before ids takes one.
- `worker.test.ts` (hosted): the eviction test commits by id. A new test sends a batch to the story's object; either `true` is refused, naming both, or it commits December.
- The existing tests' readouts now carry ids. The parity tests (`remote.test.ts`, `model-text.test.ts`) compare two sessions' answers, so they leave the random id out.

**Checks:** pnpm build, check and lint are clean (lint exits 0). The unit suite ran 3,227 tests: 3,226 passed and 1 was skipped. Under full load, three timing tests (cli, census, view-limit) failed once; they pass alone, and passed in the run before. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell. host-local's app e2e passed 27 of 27. The hosted e2e suites that commit beats (my-stories, pictures, publish, share-view, work-account, site-security, voice-minutes, unvoiced) passed 28 of 28.

### `true` never guesses (2026-12-10, later)

**What CI found.** Once merged (`6617988b`), main's CI failed the hosted batch test. On CI the day-length check answered before the batched `{"checked": true}` arrived, so the arrival rule above saw nothing amiss, and `true` committed "Day length." as b1. That is the Seasons loss again. The test assumed a batch has two orders; it has a third, in which the check both runs and answers first. This is the case the entry above called undetectable, and it is not rare.

**The rule now:** `true` commits only when exactly one check is a candidate. A candidate is a check that would commit now (it stands), made since the latest commit, and not taken over by a later check of its beat.

- **A check of a held check's beat takes its place.** That is a scene_check with `"checked"` (true or an id), with or without "edits", or the guard's held beat. The new check records itself on its parent (`replacedBy`), so check, check again with edits, then `true` still commits.
- **Two or more candidates:** `true` is refused, naming each by id, first line and place: `checked: true stands for the one check held since the latest commit, and 2 are held: c… ("In December…", as the first beat), c… ("The tilt…", as the first beat). Send the id of the one to commit, as "checked": "c…"`. That is an occasional extra round trip, in exchange for never committing the wrong beat silently.
- **One candidate kept after the call arrived:** still refused. The arrival rule stays only here, where counting alone cannot tell: a batch of a check and `true` with nothing held before, or of a re-check with edits and `true`.
- **A removal retires every held check from `true`** (`retired`). A check made after b1, before b2 was committed, stands again once b2 is removed, since the beats are as they were. But it predates a commit, so only its id commits it.
- **The manual and descriptions** say `true` commits only when one check is held since the latest commit, that a check of a check's beat takes its place, and that with two or more `true` is refused and the id is the answer.

**Tests:**

- `checked.test.ts`:
  - the batch, check first: refused, naming both;
  - the third order, made certain by checking both before sending `true`: refused, naming both, by scene_beat and scene_check alike; then a new check after the commit is the one candidate;
  - a re-check with edits, then a bare re-check by id, then `true`: commits the latest re-check;
  - a lone check that ran after `true` arrived: refused;
  - after a removal, a check that stands again commits by id, never by `true`.
- `worker.test.ts` (hosted): the batch, in whatever order the object runs it, either refuses `true`, naming both, or commits December, never "Day length."; then two checks answered before `true` is sent, refused. It passed five runs in a row.

## Callouts laid out once, and crossings resolved without the author (2026-12-10)

Issues #189 and #190, from the twelve domain stories filed on 2026-12-10 (UTC 2026-12-11). Callouts were their costliest friction: labels shook on a drawing a clock jittered and jumped while an animate ran (5488c6fb, c77f7093, c6afdb71), and in dense interiors the authors cycled through check rounds trying sides by hand, or gave Callouts up (9ad017aa, dc35643f, b106e504, f3a8c13b). Branch `callouts-layout`.

**#189: a label's place is laid out once, from the drawing at rest.**

- **Before:** Callouts re-laid out every frame from what was drawn. The side was held while a clock ran (`ctx.steady`), but the place was not: a label stood off the figure's drawn extent, level with its part, so it shook as the beads below it jittered. It also slid wherever an animate carried its part, and jumped when a constraint flipped.
- **Now:** the whole layout (each label's side, place, how its leader leaves its part, and inside labels too) is one steady choice. Only each leader's end is read from the part as drawn in each frame.
  - **Placements:** a placement keeps the middle of the label's edge that faces the figure, so words a clock changes grow away from the figure rather than shaking about their middle. It keeps the leader's exit direction, or its slant's way, not its points.
- **Clocks:** at rest means every clock at its start, leaving out what the clocks move, as the steady side did. A figure a clock moves is stood off at the room its motion takes: what it draws at rest and a moment on (`Ink.swept`, from the still picture's `later` marks), and the box it declares. In the double slit's case, the labels now stand clear of every reading of the field.
- **Animates, decided on principle:** an animate has a destination, so a label's place is a state at rest at both ends of the leg the param is on, and it travels between them as the param goes. `EvaluateOptions.travel` gives each moving param's leg. `steadyFor` makes the choices at rest at both ends, cached by the scene with those values, so every frame of one animation hits the cache. `ctx.steady` then takes a `travel` blend.
  - **Why it works:** a label on a part that moves a lot slides with it, ending where it would stand at rest. A label whose drawing's extent jitters on the way moves only in a straight line from its start to its end, never shaking. There is no jump when the animate lands.
  - **Changing sides:** a label that changes sides, or goes inside or out, fades out where it stood and in where it lands, rather than sliding across the drawing.
  - **Who passes the leg:** the player (`legOf`: the stage under way, or the way out or back of a gesture) and the check's samples of an animation (`legAlong`). Both read the progress from the param's value, never from time, so the viewer and the check draw the same frame for the same value. A test plays an animate in the Player and compares every sampled frame with the check's picture.
  - **Sliders:** a param the user holds goes nowhere. A slider's every value is a state at rest, laid out afresh.
- **A static scene keeps its choices too:** with no clock and no animate, the picture is at rest as it stands. Its choices are made in it and kept for the next picture of the same scene and params (`keep`), so the search below runs once for a scene held still, not every frame.
- **No `pin`:** with the label held still by default, no case needed one.
- **The check:** `labelsThatShake` (validate.ts) reads the beat's end at four readings of its clocks, every other param held, and warns of a Callouts label or Notes note whose words move more than 0.05, naming it. Callouts now hold still, so it names Notes on a part a clock carries (a note stays level with its part), and guards Callouts against a regression.

**#190: crossings resolved by Callouts themselves.**

- **Before:** each label took its side alone, and the check warned of what was left. The advice ("give each the side its part lies toward, or let them choose") was what the dinosaur's author had already done.
- **The search:** `layOut` lays the labels out as before. Then, if any leader runs through or along another part, crosses another leader, runs across another label's words or past another label's dot, or a label runs out of the frame, `resolve` searches. Round by round, each label that may move tries its other places with the rest held: every side, slid along it by ±0.6, ±1.2 and ±1.8, inside the figure beside its part, and the nearest clear spot near it, inside the figure or out. It takes the layout that misleads least; of those, the one keeping most labels on the sides they were given, then the shortest leaders.
  - **Explicit sides:** a label given a side whose leader runs clear there is fixed. One that does not clear may move, its own side first.
  - **Speed:** a place is only tried if it runs clear with no other label about (`soloCost`), and `Drawing.blockers` is memoized per leader. `runAlong` only measures the pieces of a mark within reach of each stretch of the leader, with the same result as before.
  - **Determinism:** the search reads nothing but the drawing, so the check and the viewer find the same layout.
- **Faint parts:** a mark under 0.05 opacity is `InkMark.faint`, and nothing Callouts keep clear of, matching the lint's `shows`.
- **`open`** takes one name as well as a list. A whole node already opened every part of it; the guide and the description now say so.
- **Fixes found on the way:**
  - A keyed element named like a point of the box ("beam.top", the truss report's band) was shadowed by the box's anchor, so the leader ended at the top middle of the box, in the air. Callouts now take the element, as the check already did.
  - A part whose middle lies off what it draws (a band bowed under load, two claws apart) had its dot in the empty middle of its box. The dot now goes on the point of the part nearest the way out.
  - `blockers` pre-filtered marks by a box that left out a heavy stroke's width, so a leader along the end of the heart's vein passed as clear, though the check warned of it.
- **The warning,** when nothing clears, now says so: "no side of the figure, no place inside it beside its part and no spot near its part runs clear, so give the Callouts "numbered": true … or point the label at a part … that lies in the open; or, where crossing it is meant, … add "x" to the Callouts' "open", or "beam" to let its leaders cross any part of it". Crossing leaders say no other place keeps them apart.
- **The guide** (LABELING PARTS) says in a few sentences how labels are laid out, what Callouts try, that a given side is kept while it clears, that faint parts are no obstacle, and explains `numbered` for interiors too dense to label. Callouts' description says the same in a line.

**Tried and dropped:** counting a part drawn over the dot as blocking (a leg over the dino's wing). It moved the dog story's tucked tail label onto the body, a regression in the gallery sample, so it went.

**Regression cases,** rebuilt from the reports as small beats in a temporary home: the heart's valves, the dinosaur's wing and claws, the beam's thin bands, the double slit's field, the bowline's moving tip, and the flashlight's circuit (with a faint variant). Each was rendered as an end frame and a film, before (origin/main) and after, with the warnings and how far each label's words move from frame to frame at 30 fps:

- **Heart** (valves with left/right sides): before, four leader warnings, with pulmonary and aortic running through each other's valves. After: none; pulmonary and aortic trade sides.
- **Dinosaur** (wing between the legs, claws, tail, jaws): before, "wing runs through legFar". After: none; the wing's leader drops straight down between the legs, and the claws' label moves right to make room.
- **Beam** (bands "top" and "bottom", core between): before, "stretch runs through rightSupport", "core runs through beam.top", and dots in the air. After: the band labels sit on their bands, clear. The core warning remains and says plainly that nothing clears, since every way out crosses a band.
- **Field** (clock): before, over the beat's last line, the bead's label moved 0.29 up and down and the baseline's 0.04. After: 0.00 and 0.00.
- **Bowline** (animate s 4 → 37): before, the largest step from one frame to the next was 0.44 for "the hole" and 5.46 for "the rabbit". After: 0.024 and 0.027, and "the hole" fades from the right to inside the loop. One mid-animation warning remains: the rabbit's leader crosses the rope at s = 20.5, as the tip loops.
- **Circuit** (transistor "above", battery "right"): before, the leaders crossed and ran through the bulb and the wire. After: none. In the faint variant (a part at opacity 0.03), the gate's label takes the side its leader crosses the faint part on.

**The gallery sample:** every beat showing Callouts in the ten local sessions that use them, 21 frames, copied to a temporary home and rendered before and after.

- **16 are identical.**
- **The other 5:**
  - the nucleus's "nucleolus" label (before, through a pore) slides down on its right side to clear it;
  - the toilet's "base and floor" slides up off the floor line;
  - the hen story's "isthmus" (two beats) takes a short leader on the left in place of one across the whole loop, and "vagina"'s dot lands on its tube.
- **Warnings fell from 7 to 5.** The two left are the original stories' own, untouched: one leader along a fabric's edge, and one through the owl's intestine.

**Cost:** a layout that clears at once costs what it did. One that searches took about 5 ms in the heart and beam cases, on a machine with a load average near 200, against under 1 ms before. Frames of a scene at rest reuse it.

**Checks:** build, check and lint are clean (lint exits 0).

- **The unit suite** ran 3,230 tests on a machine with a load average near 200: 3,226 passed and 1 was skipped. The three that failed were cancelled by their suites' time limits, not by a wrong result. Two were in the CLI suite, whose limit is 120 s and which was still exporting a video; one was the census, whose counts a slow run left short. Each passed when run again alone.
- **The e2e that renders Callouts** (`opacity.e2e.ts`) passed in Playwright's Chromium.
- No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

**Triage:** the seven reports the issues cite were acknowledged already, on 2026-12-11 between 04:49 and 04:52 UTC, so there was nothing to ack. Once this merges, `review feedback clear <id> --issue <#189 or #190>` records their disposition.

## Component edits that reach earlier beats (#187; 2026-12-10)

Four hosted reports from 2026-12-11 UTC: "How a Bill Becomes Law" (117e22ed), "Plate tectonics" (353a691c), "Why water is bent" (5b969063) and "Double Slit" (792ed284). Branch `issue-187-library-upgrades`, from 6617988b.

**What it cost.** A beat that changed a component left every earlier beat on the version it was committed with. That is right for a change they would show, and the session said so with a warning: "Bill changes in b2: b1 keeps the Bill it was committed with; to change how b1 draws it, send {"replace": "b1"} alone". Three things went wrong with it:

- It was a warning, so a library edit beside `"checked": true` was held as a warning the check never gave. "Bill" paid a second identical call each time, then a bare replace for each earlier beat: 4 extra calls for 2 small tweaks.
- It fired for changes no earlier beat could show. "Why water is bent" added a prop with a default, and every readout after that said Water was older in b1–b4.
- A replace with "edits" or "story" kept the beat's older component, as designed, but its answer said nothing. Only the readout's `versions:` line, unchanged, showed it ("Double Slit").

**The design.**

- **Earlier beats that would draw the same take the change without a word** (`#upgradeUnseen`). The beats that had the source this beat changes until now are rebuilt, from the first of them, with the new source (`#recheckLater`, `same`). If every one of them draws the same, they move to the new versions in the same commit: one save, then a `replace` to viewers for them before the `beat`. Otherwise none moves. It is all or nothing, so no beat draws a newer version than a later beat.
- **"Draws the same" is decided by structure, not pixels** (`#sameDrawing`, and engine.ts's `runDiffers` with `exact`):
  - The fold must be the same JSON: script, states, lines, cues and issues. So no node id, step, line or timing can change, and nor can what a layout or `arrivals` makes of the steps.
  - Each frame must be the same `frameKey`: every mark in drawing order, by its key path, with its path, matrix, paint, opacity and layers; the camera; and each node's box, anchors, parts and handles. Numbers count to a millionth. So no part key changes either, which the old comparison (SVG at 320 px) could not see.
  - The frames compared are every state the beat shows, the quarter, half and three-quarter points of each param it animates (`statesShown`, as before), and, where it ends, the values the viewer can move its params to. That means each slider, drag, click and orbit across its range at five points, true and false for toggles, and each clock 0.5 to 16 s on.
- **Where the comparison stops.** Structure is compared exactly. What is sampled is continuous: a change seen only between two sample points of a slider is missed, and so is one seen only partway through a `set` that a component `blends` (`between`), which a fold's states do not hold. What such a miss costs is a beat drawing, between samples, the version the author just wrote, never a broken state: a commit's own validation samples no more densely. I judged that sound enough for a silent change. A beat whose comparison fails for any reason, including a recompile, stays on its version.
- **Otherwise it is a note, never a warning.** Plan results carry `notes` beside `warnings`. They go to a check's and a commit's answers as `note:` lines, and the checked-commit guard counts only warnings. The note says which beats would look different, and how to bring them: "Bill changes in b2, and b1 would look different with the new one, so it keeps the Bill it was committed with. To bring every beat from Bill's first use to the new one, "from": "start" goes beside the beat and its "library"; once it is committed, {"from": "start"} alone does it". The old wording that a later beat's own copy "gave way" (`supersededNote`) is a note now too. If only a control's range or a part's name differs, the SVG note finds nothing to say, and `unlikeNote` says so instead.
- **`"from": "start"`**, a top-level key beside `"library"`, with the same shape as `"replace"`. The components the call changes hold from each one's first use, as if written that way from the start (`#reachStart`):
  - With a `"script"`, the committed beats are rebuilt first, from the first that has an older source. Each beat that brought a component in has its own copy made the new one (`withSets`), and later copies give way. Then the beat goes on over the scene and version they now leave (`#ahead`).
  - Without one, `{"library": …, "from": "start"}` changes the components alone. The first beat it reaches is committed again with its own copies made new, and the beats after it are rechecked, as a replacement's are.
  - `{"from": "start"}` alone brings every component, pending ones included, to the current source. It is the readout's `versions:` line's advice now, in place of a bare replace of the earliest beat.
  - Every beat it reaches is validated again. A failure refuses the call whole, as `b1, as committed: … node "w": Water: prop "r": Too small`, with a line saying what "from" did and how to keep the change to one beat. Not with `"replace"`. `"checked"` takes it beside it.
  - Each component starts from its own first use, not the earliest of the call's, so a component is never brought into beats that never had it.
- **A replacement that keeps an older component says so** (`#keptOlder`): "b1 keeps the version of SlitLab it was committed with, older than the current one (SlitLab #…, where the current one is #…): a replacement keeps its beat's components unless it sends them. {"replace": "b1"} alone brings b1 to the current ones, and the beats after it; {"from": "start"} alone brings every beat". Only components it draws or holds a copy of are named. A bare replace brings those, so it says nothing. I kept the behavior rather than making every replace of the earliest older beat take the current component, as "Double Slit" proposed: a fix to a script must not redraw a beat its author did not ask to redraw.
- **Identity.** An upgrade changes only a beat's `library` and, where it held one, its own copy of the component. Scripts, lines, ids and commit times stay, except that `{"library", "from": "start"}` alone commits its first beat again and takes the time of the change, as a replacement does. A silent upgrade is gated on the same fold and the same key paths. Every beat reached by "from" is revalidated, so a part a beat names that the new version drops refuses the call.
- **Versions.** A rebuild that comes to the same sources as a version this plan already made reuses it (`#version`), so the beats an upgrade reaches share the new beat's version, not copies of it.

**Before and after, as the model reads them**, for "Bill": before as its report and the old tests have it, after as `reach.test.ts` reads it over MCP.

- Before: `error: checked: what this call changed brings a warning check c… did not give, so nothing was committed: "Bill changes in b2: b1 keeps the Bill it was committed with; to change how b1 draws it, send {"replace": "b1"} alone…"`, then `{"checked": "c…"}`, then `{"replace": "b1"}`.
- After: `ok: committed b2. … note: Bill changes in b2, and b1 would look different with the new one, …` in one call, or nothing at all when b1 draws the same. To bring b1 along, the same call with `"from": "start"`, or `{"from": "start"}` after it: `ok: Bill now holds from its first use, as if written that way from the start: b1 to b2 were checked again with it and still work; no beat was added.`

**The manual and descriptions.** The BEAT block and scene_beat's schema describe `"from"`. The components guide's paragraph on committed beats now describes the silent reach, the note, the three calls with "from", and what a replacement keeps.

**Tests:**

- `reach.test.ts`:
  - a prop with a default reaches b1–b2 silently, ids, mark keys, scripts, lines and commit times unchanged, and viewers get `replace b1 b2` then `beat`;
  - a visible edit beside `"checked": true` commits with a note;
  - a change only a slider reaches is no silent change;
  - "from" with a beat, with a library alone, and alone, each with ids and keys unchanged;
  - "from" refused whole, the record byte for byte unchanged;
  - "from"'s own refusals;
  - a replacement's note, and a bare replace's silence;
  - over MCP, a note line and the "from" answer.
- The existing tests that pinned the warning now pin the note: `session.test.ts` (two of them also check what reached the earlier beats), `refresh.test.ts`, `checked.test.ts` (the held commit now commits) and `current-source.test.ts`.

**Checks:** pnpm build, check and lint are clean (lint exits 0). The unit suite ran 3,283 tests: 3,279 passed, 1 was skipped, and 3 failed.

- The hosted `worker.test.ts` still read "warning: Ring: b2 had a copy…", which is a note now. It is fixed.
- Two cli tests timed out under full load, as they have before.
- With the fix, cli, worker and reach run alone pass 42 of 42.

No test reached ElevenLabs or Anthropic; the keys were stripped from the shell. host-local's app e2e and the hosted e2e suites that commit beats (my-stories, pictures, publish, share-view, work-account, site-security, voice-minutes, unvoiced) passed 55 of 55. The four reports were acknowledged already at triage, so `review feedback ack` had nothing to do.

## Every standard component's key props in the manual, and the gaps feedback named (#198; 2026-12-10)

On branch `issue-198-manual-props`, from main at 6617988b. Most of the 12 stories behind #198 guessed props or learned them from warnings: Callouts' `open`, `side` and `size`; Slider's `label`, `width` and format; Connector's and Row's props; Math's `colors` keys; Dial's `value` and `start`; Person's size; the Icon names.

**The component lines.** Each standard component outside the core now has a line `Name(key props): what it is`, under the guide page that teaches it:

- `KEY_PROPS` (`core/src/key-props.ts`) chooses the names, two to five a component, and an item's keys for a list of objects (`labels{to,text,side}`).
- Everything else is read from the zod schema: a default (`size=0.3`, `align="center" (center|start|end)`), `?` for one that may be left out, a kind otherwise. Props that name nodes (`nodeProps`, `arranges`, `holds`) read `id` or `ids`.
- A meaning is written only where the name and kind leave it unclear: Dial's `value` and `start`, Math's `colors`, Callouts' `open` and Icon's `name` ("one figures/things lists", which is how the manual gives the Icon names).
- Above the list: "Not all: before a component's first use, scene_library {"names": ["Callouts", "Dial"]} gives every prop of each."
- `core/test/key-props.test.ts` fails when a name or an item key is not in its schema, when a standard component has no entry, or when its line differs from what the schema gives.

A sample:

    diagrams/labels:
      Callouts(labels: [{to, text, side?}], around?: id|ids, open?: string[] (nodes the leaders may cross), size=0.3): Labels for parts of a drawing: …
    stages:
      Dial(stages: [string|{…}], value=0 (turns from the first stage's start), start=90 (where that is, in degrees counterclockwise from the right)): The phase of a repeating cycle: …
    interaction:
      Slider(param: string, label?: string, width=3, stops?: [number|{…}], format?: string|{…}): A slider the user drags …

**The budget.** The manual was 44,237 characters, 16,204 tokens (count_tokens, Opus 5.5), against `MANUAL_BUDGET`'s 45,000.

- The props alone took it to 48,361 characters, 49,617 as the JSON content Claude Code measures.
- That is too near the cut. This repo's transcripts show the largest scene_guide answer kept inline at 39,509 characters (42,026 as JSON), and the two persisted at 53.9 and 54.5 KB. The budget stays, so room was made:
  - Each line drops its "(page)" tag, since the lines now sit under their page's heading.
  - A few figures, effects and 3D props went.
  - 23 long describes had their first sentence ended sooner, at the colon or semicolon that ran it on, some with a word or two to start the next ("It sets", "Its ports are"). Nothing was dropped, so the guides and `scene_library {"name"}` say what they said. Only the manual's line and scene_library's list, which take the first sentence, got shorter.
- After: 44,935 characters (46,380 as JSON), with the first-reply sentences below.
- Tokens: about 16.4k, scaled from the first count. The props are denser in symbols than prose, so 16.4k to 16.8k is likelier. A second count_tokens call was refused, so the "after" figure is an estimate.

**The gaps.** Each was checked against the code, and most were run, before it was written:

- **Dial** (stages): `value` 0 is where the first stage begins, and each turn adds 1, whatever the spans. `start` is that place in degrees counterclockwise from the right (90, the top). `clockwise: false` turns the other way.
- **keyframes()** (components): the ease goes in a third argument, `keyframes(frames, t, { ease: "linear" })`.
  - A point blends, and so does a flat list of numbers or an object of named points.
  - A list of points, `[[x, y], …]`, does not blend: it holds, then jumps (keyframes.ts' `between`, run).
  - The guide says to key the points. Noted on #181, whose ask is to make such lists blend.
- **Gradients** (components): `linear(from, to, stops)`, `radial(center, radius, stops, { focus? })`, `along(stops)`.
- **raster()** (components): `{width, height?, colormap?, range?, smooth?, key?, at?, opacity?}`. It is one element with no parts. A Raster node's parts are `field` and `border`.
- **edge()** (manual EXPRESSIONS, diagrams/graphs): it works in any prop or place that takes a point. Run on a Dot's `at`, a Line's `to` and an `origin`. A derived param cannot read it.
- **Strands** (3d): `use("Strands", props, { key: "rope" })` gives parts `rope.<strand key>` (s0, s1, … by default) but no crossing anchors, which are the Strands node's own (run with `--parts`). A crossing's heights are read straight between the strand's two points either side of it, so the guide says to give a point at the crossing.
- **A set of a number prop** (motion): it tweens through every value between. The set blends whole or not at all: a set that changes a word too morphs, the number with it (evaluate.ts' `lerpValue` over all the props). Props a component blends itself (a Person's pose and age) are apart.
- **Person's size** (figures/people): a grown figure is 3.2 tall and 1.5 wide, a child of 8 is 2.2. It has no size prop, so place it `{"height": 2}` or `{"scale": 0.6}`. Its name shrinks with it, so give `labelSize` more (run: the check warns at 0.16).
- **Math `colors`** (math): the keys are `\cssId` keys, never symbols. An inner keyed term's color wins, and a key no term has colors nothing (run).

**The first reply's order.** "Why water is bent" asked how scene_show works before any session exists.

- **Local:** a session is current from the server's start. scene_show writes its first reply on it, and the beats go there. `host-local/test/mcp.test.ts`'s "one view per reply" already asserts it.
- **Hosted, 2025 protocol:** the conversation binds its explainer on its first working call, scene_show included, and the beat follows.
- **Hosted, 2026 protocol, the bug:** a probe in workerd showed scene_show naming none started explainer A, and the beat naming none started explainer B. The view played A, which stayed empty, and the readout said the beat played in it. claude.ai's connector speaks 2026-07-28.
- **The rule, the coordinator's:** on the 2026 protocol, for a client that shows views, a story is started only by scene_show (or scene_new). A first version refused an unnamed beat for an hour after an unnamed scene_show; that was a timer standing in for state, and is gone.
- **The fix** (`service.ts`): such a client's scene_beat, scene_check or scene_picture that names no session is always refused, and nothing is made: "pass the session from scene_show's answer; on a first reply, call scene_show first: it starts the story its view plays."
- **A later reply:** scene_show with the session continues that story, and without one starts a new story, as its description and the manual's WORKFLOW now say. The case left open by the first version is settled by that rule.
- **Unchanged:** clients without views (Claude Code), the 2025 protocol, and calls that read.
- **Tests:**
  - `mcp/test/first-reply.test.ts` covers 2025 (named or not, the beat lands in the view's story); 2026 with views (refused before scene_show and after it, landing once named, scene_show continuing with the session and starting anew without); and a client without views.
  - The other hosted tests' 2026 view-showing clients start stories as the manual has a model start them (`oauth-client.ts`' `namingStories`). A beat, check or picture a test sends naming no story, which used to start one, is sent after a scene_show naming none, with the story that call started; a call naming a story is sent as it is. `raw` turns this off for a test of the refusal itself.

**Left open:**

- A Math `colors` key that no term has is silent. A warning would name it.
- Strands finds no crossing where two strands meet exactly at a shared point (`x0` is missing, and no gap is cut). It belongs with #204.

**The hosted manual.** The hosted service folds with components made from a manifest, which have no schema. A first run of `model-text.test.ts` showed its lines with names alone. The manifest now carries each component's key props line (`ComponentManifest.keyProps`), as it carries its signature, so both hosts give the same manual.

**After the merge with #187, #189/#190 and the voice-state work** (main at b5e1a34d, branch `issue-198-budget`):

- **Over budget:** the other work put the manual at 45,233 characters.
- **Back under:** three more describes (Slider, Magnifier, Dimension) end their first sentence sooner, dropping nothing. The manual is now 44,904 characters (46,356 as JSON).
- **Callouts' `open`:** it now takes a single string too (`string|string[]`). It names nodes or parts without being among the props Callouts places first, so `NAMES_NODES` in key-props.ts says so, and its line reads `open?: id|ids (leaders may cross them)`.

**Checks:** pnpm build, check and lint are clean (lint exits 0). The unit suite ran 3,282 tests: 3,281 passed and 1 was skipped. In the first full run, two cli tests timed out under load; they passed alone and in the second run. No test reached ElevenLabs or Anthropic.

## Strands drawn partway, colored by stretch, and every crossing resolved (#204; 2026-12-11)

From three reports, all acknowledged already: "How to tie a bowline" (699cbdc2, the most-wanted change, and 9c871c3d, the missed crossing) and "How Writing Was Invented" (ae3833c2, strokes drawn on in order).

**The missed crossing, reproduced.** The report gives the point and the indices, not the whole route, so the case is rebuilt around them: a standing part running down through (0, 2.75) as its point 2, and an end at height 1 crossing it there as its point 32. On origin/main `crossings` found nothing.

- **Why:** the test between two segments was strict, 0 < t < 1 on both. A crossing on a shared point lies at the end of one segment and the start of the next, on both strokes, so every pair of segments missed it.
- **Why the author's other two worked:** a point a rounding off the vertex lands just inside one segment. Points written in JSON land exactly on it.

**The fix (`crossings`, `intersect`):**

- `intersect` counts the ends. A share within 1e-9 of an end is that end exactly, and the point returned is the given point, so the crossing is reported at (0, 2.75), not a rounding of it.
- A point where two segments of a stroke join belongs to the later one, so it is found once. A repeated point makes no segment, and segments with only repeated points between them are neighbors.
- At a point, it is a crossing only where the other stroke passes from one side to the other there: of the four ways out of the point, the other stroke's two lie in different turns between this one's two.
- A crossing found twice by a rounding, either side of a point, is kept once, by where it lies along both strokes.
- Crossings strictly inside both segments go exactly as before.

**Meets.** Strokes that touch with no crossing (one ending on another, touching and turning back, or running along it) come back as meets, with no gap. Strands warns of them on its "strands" prop: `strands "rope" and "end" meet at (0, 0) with no crossing resolved: …`, naming both and the point in the strands' own coordinates. An open strand that comes back to its start is told to close (`ends where it starts, at (0, 0) (give it "closed": true …)`). Helix and Belt ignore meets: a rung's ends lie on its strands by design.

**`progress`** (per strand):

- A share 0 to 1, or `{"length": 2.5}` in the strand's own units. It is measured through space in 3D, so turning the view does not change how far a strand has drawn; flat, it is measured across the page, heights aside.
- The crossings are found on the part drawn, so a strand beneath gets its gap when the tip reaches the one above, and not before.
- Kept whole, so they hold still as it draws: the crossing anchors x0, x1, … (their names and order), the depth among other nodes, and the bounds.
- At 0 the part is still there, with an empty path. A Callout on it is warned of as unseen, as for any part drawn at no size.
- **The tip:** anchors `<key>_tip` and `<key>_ahead`, a unit on the way it heads. Anchors are points, which a node's place, rotation and scale carry, so the heading is a second point rather than an angle: an Arrow from one to the other shows it, and a Dot with `"place": {"origin": "knot.rope_tip"}` rides the tip.

**`colors`** (per strand), `[{"from", "to", "color"}]` by share of the strand's length:

- Painted as a gradient along the stroke, the paint fog already uses.
- Each edge has two stops at one offset, so the color changes sharply.
- Shares of the strand map to the path as drawn, gaps left out and the tip where it is, so a stretch keeps its place on the rope as it draws on.
- With fog as well, each stop carries fog's alpha.
- A strand without colors is painted exactly as before.

**The guide** (3d, OVER AND UNDER):

- Already said: how a height is read at a crossing (straight between the two points either side, after smoothing), and the parts `use("Strands", …, {key})` gives (`rope.upper`, no crossing anchors).
- Added: a crossing may fall on a point of one strand or both, and touching strands are warned of; `progress`, the tip anchors and `colors`; a knot drawn on step by step.
- Size: the 3d answer went from 21,910 to 23,612 characters, under 25,000. The manual is untouched, and Strands' key props line stays as it was.

**Identity.**

- No local session uses Strands, Helix or Belt (a search of `~/.vizmode/sessions`), and no fixture in the repo does.
- The sample used instead, in a temporary home: the guide's trefoil and thread (one dashed), a 3D ring with fog, a flat grid of six strands, a Helix with rungs and fog, a one-strand coil, and a crossed Belt.
- Rendered on origin/main and after each change, their PNGs are identical byte for byte.

**The film.**

- **The case:** an ephemeral bowline in a temporary home, one strand of 31 points (smoothed), the working end yellow from 0.7, with `progress` animated over two lines. A Dot rides the tip and an Arrow shows its heading.
- **What it shows:** the standing part and small loop draw first, then the eye, then the rabbit comes up through the hole, round behind the standing part and back down. Each gap opens as the tip reaches its crossing. The loop's own crossing is on a point both pass through, (0, 2.9), and it is cut.
- **Seen:** in the contact sheet's small frames, a two-colored strand shows faint stripes, where the pieces of the along gradient meet at that scale. Full-size frames of the same moments are clean.

**Left open:**

- The bowline report's third ask, "morph", blending toward a second set of points with the crossings kept, to tighten a loose knot.
- A Knot or Rope helper, and the Writing report's Glyph component. Strokes drawn on in order can now be strands, each with a progress staggered off one param.

**Checks:** pnpm build, check and lint are clean (lint exits 0). The unit suite ran 3,337 tests: 3,336 passed and 1 was skipped. The new tests cover progress and the tip anchors, stretch colors, the bowline's crossing on shared points with its exact points, crossings along vertical segments, and the warning. No test reached ElevenLabs or Anthropic.

## Warnings and errors that name the cause and the fix (#192; 2026-12-11)

Seven gaps from nine hosted reports of 2026-12-11 UTC:

- "Compound interest vs. inflation" (0ef5b0ad, 0fe0318c);
- "Double Slit" (2410af47);
- "How Birds Descended" (cffdcff7);
- "How a Bill Becomes Law" (a9d6f862);
- "From flashlight to transistor switch" (f08d3782);
- "Seasons" (d96b8433);
- "Four chambers" (4c07d5e3);
- "bridge truss" (b106e504).

Each cost one to three check rounds. Branch `issue-192-cause-and-fix`. Every case is rebuilt in a few small beats in `host-local/test/causes.test.ts`, with the message main gave written above what it says now.

**A layout warning names the node whose change caused it** (`core/src/causes.ts`). `validateStates` calls it on every frame whose warnings it keeps: the end, each resting state as played, and each animation's samples.

- **The victim.** Each node a warning names, its own and those quoted in it, is tried in turn.
  - No step may have changed it since it was placed (`#placedAt`: the last step whose state holds another spec of it, or the beat's start).
  - Its box must have moved since that state, without changing size. A node whose own content changed, as a counter's text grows, changes size, and is a cause, never a victim.
- **What moved it.** Something its place depends on must have moved too (`#dependsOn`): what it is drawn from or placed against (`Frame.drawnFrom`), and the layouts that arrange it, with their other items.
- **The cause** is followed back through those (`#roots`, four links at most). It ends at a node a step changed or added since, or at one that changed with nothing it depends on changing, as a plot does when a param it reads animates.
- **The cause's change** is read from the frames of the script's states: the steps in whose states its box changed (none named past two), and how it changed ("grew 0.72 taller", "moved 0.5 left", "was added").
- **Which part grew it.** Most of the cause's elements may keep their size and shift alike, as a plot's axes and ticks shift together when its place moves it. Where they do, that shift says where the old box went, and a text of the cause that now lies past the old box is named, with how far.
- **Callouts.** A node that keeps clear of its neighbors (`neighbors: true`) changes size as its labels move, so it is held to more:
  - the same labels must be drawn;
  - its labels must have moved;
  - either what they label moved ("follows") or a node now comes near where they stood ("makes room for"), never both.
- **Unsaid:** a cause found nowhere, a victim that changed itself, and both kinds of change near a set of labels.
- **Before and after:**
  - "Compound interest", rebuilt: `node "title": its text "Compound interest vs. inflation" comes within 0.14 of the text of "eq" one above the other, so the two read as one; move them at least 0.05 further apart` now ends `; "eq" moved 0.72 up because "plot" grew 0.04 wider and 0.72 taller in step 2 (animate "r"), its text "real value" now 0.66 below its old box`.
  - "Double Slit", rebuilt: `node "names": extends 1.14 past the left edge of the camera's view, cutting its text "two slits"; move it in or make it smaller` now ends `; "names" makes room for "count", which was added in step 2 (add "count") and changed in step 3 (animate "n")`.
  - A box that grows: `…; "eq" moved 3.75 up because "chart" grew 3.75 taller in step 2 (set "chart")`.

**A word in another line** (`beat.ts`' `findWord`): a word the step's own line never says, but another line does.

- Before: `step 3 (add "time"): "Anchiornis" is not a word of line l2. Its words: all, this, came, before, flight`.
- After: `step 3 (add "time"): "Anchiornis" is not a word of line l2; it is in l1, so write "l1:Anchiornis" to time it there`.

**Ordering errors name both words** (`validate.ts`' `playOrderErrors`, `startedAt`). The step, and each step written ahead of it that it plays before, is named with its word, the word's place in its line, and the line.

- Before: `as played, after step 3 (add "refers"): node "refers": is placed relative to "committee", but there is no such node; it plays before step 2 (add "committee"), written ahead of it. Time it later, or move what it needs earlier`.
- After: `…; it starts at "refers" (word 3 of l1), so it plays before step 2 (add "committee") at "committee" (word 7 of l1), written ahead of it. Time it later, or move what it needs earlier`.

**A remove ahead of the set that re-places a node on it** (`placedOnRemoved`). The report asked for "time the remove later", but run, that does not fix it.

- **Why.** Steps on one word play in the order written, and the script's own states are checked in that order too. A remove written ahead of the set leaves a state between them with the node placed against nothing, however late the remove is timed.
- **The fix the message gives** is the one that works: write the set first, on the remove's word or an earlier one.
- **The other order.** A set written first but timed after the remove gives the as-played error above, whose "Time it later" is then the remove's.
- Before: `after step 2 (remove "names"): node "swToggle": is placed relative to "names", but there is no such node`.
- After: `…; step 3 (set "swToggle") places it anew, but is written after this remove; write that set before the remove, at the remove's word or an earlier one`.
- With no set to re-place it: `…; place "swToggle" against another node in a step before this remove, or remove it too`.

**A bare value in a check's "params"** (`beat-shape.ts`). The wording follows main's, where scene_check's "sweep" draws the end at each value. A value written bare, the shape scene_frame's "params" take, gets the pointer.

- Before: `params.t: {"value": a number or a boolean, …}, or {"$": "expression"} for a param derived from others`.
- After: `…. A beat's "params" declare them; to draw it at other values without changing it, a check takes "sweep": {"t": [0.5]}`.
- The drafts redesign (#209) changes the check's API. When it merges, this line should name whatever draws a draft at other values.

**xStep beside xTicks** (`std.ts`). A set merges props, so an old xStep stays. `…; leave it out` is now `…; leave it out, or drop it with a set's "xStep": null`, on a log axis too.

**Crossings say how far the words clear the line** (`lint.ts`' `clearance`).

- **The measure.** The lint measures against the text's row, shrunk by the margin it forgives and grown by half the stroke's width. For each of the four ways the words could move, the least move that leaves every point of the line outside that box, counting the points it would meet on its way. The least of the four is said.
- **Two letters.** Where the line only ran through two letters in the forgiven margin, the measure is from the whole row.
- **Unsaid** when no way clears within 2.
- Before: `node "heart": its "ivc.wall" runs through its own text "from body"; move one of them apart in its drawing`.
- After: `…runs through its own text "from body", which clears it 0.07 higher; …`. The test moves it 0.07 and the warning goes.

**A butt cap paints nothing past its end.** This is why "Four chambers" saw nothing touch.

- **The bug.** A stroke's sample points were padded by half its width every way, so a butt-capped tube's end reached that far past its paint: 0.25 for that tube.
- **The fix.** For a butt cap, the samples of an open subpath now stop half the width short of each end (`strokeSamples`' `trim`). Only the crossings lint pads them, so only it trims.
- **Rebuilt:** a label clear of the end of the wall's paint warned before, and does not now.

**Part paths, one form everywhere.**

- **The canonical name** is a part's whole path from its node, "truss.webs.d10", as `listParts` nests them and the own-text warnings already wrote them.
- **Where it changed:**
  - the Callouts leader warnings (`nameOf`, `partName`), where a part beside the labeled one in its group was "truss.d10" while the label read "truss.webs.d9";
  - the shape a text runs out of (`lintOverflow`), which gave its last key alone.
- **Callouts' "open" takes paths.** It matched one key only (`isOpen`), so the paths a warning gave could not open anything. It now matches a path's keys in order, each inside the one before, as `elementEnd` does.
- Before: `…runs through "truss.d10" and "truss.d11", … add "truss.d10", "truss.d11" to the Callouts' "open"…`.
- After: `…runs through "truss.webs.d10" and "truss.webs.d11", … add "truss.webs.d10", "truss.webs.d11" to the Callouts' "open"…`. With those in "open", the warning goes.

**Left alone:** tools.ts, primer.ts and session.ts, which #209 changes. Every change is in the scene's lint, fold and plot, and in core's validate and beat shape.

**One warning, whatever the frame.** A warning with no measure is reported once by its words (`Warnings`). Its cause and its clearance can differ from one frame of a motion to the next, so its key leaves both out (`asLinted`, `CLEARANCE_CLAUSE`). A crossing seen at the end and at the samples of an animation is still one line.

**Tests:** `causes.test.ts` has 12. Pinned messages that now say more were updated:

- the play-order cases in `validate.test.ts`;
- the crossings in `own-collisions.test.ts` and `labels.test.ts`;
- the slab's "s.slab.body" in `lint.test.ts`, its whole path.

**Checks:** pnpm build, check and lint are clean (lint exits 0). On main at 20549b1c, the unit suite ran 3,371 tests: 3,370 passed and 1 was skipped. An earlier run on ece29df0 had one failure, `import-into.test.ts`'s refusal of a story outside the curated studio, which got exit code 2 for 1 under load. It passed alone, 6 of 6, and in every other run. No test reached ElevenLabs or Anthropic.

## Drafts on scene_beat, by id (#209; 2026-12-11)

**Why.** A check was a draft beat the user could not see yet, kept by a tool of its own (`scene_check`), and a commit reached it through `"checked"`: an id, or `true` for the one held. A draft is a state of a beat, so a tool of its own, reached by an implicit reference to the one held, was the wrong shape. The pointer was the root of #185 (a batch committed the wrong beat), #186 (readouts offered a check already committed), the ambiguity of `true` and the eight-check buffer. The id fix (#185) patched the pointer; this removes it. Branch `drafts-209`.

**The design, as decided in the issue:**

- `scene_beat {…beat, "draft": true}` checks the beat as a commit would, draws where it ends, and keeps it as draft `d` and six hex digits, which the user never sees. `"sweep"`, `"at"`, `"parts"`, `"large"` and `"region"` come only with `"draft"`; anywhere else each is refused: `sweep: draws a draft's picture, and a commit draws none; …`.
- `scene_beat {"draft": "d…", "edits": […]}` revises that draft in place, with `"library"`, `"story"`, `"params"` and `"from"` beside the id joining its own, and draws it again over the story as it now is.
- `scene_beat {"commit": "d…"}`, with `"edits"` if wanted, commits exactly that draft.
- A beat with neither commits at once, as before. `scene_check` and `"checked"` are gone, with no alias: `"checked"` is now a key no beat has, and the beat's shape check names it.

**Decisions the issue left to the code:**

- **A draft keeps its beat whenever its edits apply**, errors and all, so edits fix it without resending it. Edits that do not apply change nothing, and the answer says the draft is as it was. A new draft whose beat cannot be read (a patch's edits miss, a library edit misses, a picture address fails) keeps nothing.
- **A draft's components are its own.** Its beat's library holds every component it sets, as whole sources, edits applied; `{"draft": "d…", "library": {"Gear": {"edits": […]}}}` edits its copy. No other beat or draft has them until it commits: a beat that uses one is told `Gear is draft d…'s own, and a draft's components commit only with it`, and a library edit to one names the draft. The story-global "pending components" are gone with this. What is left of them is what scene_new carries in from another story, now called carried (`Session.carry`, `carried()`): the next beat or draft takes it unless it names it, as before.
- **One rule for a commit:** it commits only if it brings no warning the draft did not show. That covers edits beside `"commit"` and a story changed under the draft, a beat committed, replaced or removed since it was checked. A commit always plans the beat again over the story as it is, so a stale draft is re-checked for free. When it fails, or brings a new warning, it is refused with the reasons, and the draft now holds the beat as checked then, this call's edits included, so `{"commit": "d…"}` alone commits it once its warnings are seen. A commit that holds after the story changed says so: `b3 was committed since it was checked, so it was checked again over the story as it now is, and holds.`
- **Bound:** a story keeps its latest 8 drafts (`DRAFTS_KEPT`), the oldest going first, committed ones included, so a second commit of one says `committed already, as b2`. A commit naming one that is gone says a story keeps its latest 8, and lists the drafts it has.
- **Readouts:** a draft's answer names it and how to commit it (`ok: draft d88fe0e would commit with no warnings (checked after b1, the latest committed). Commit it: scene_beat {"commit": "d88fe0e"}.`). A commit names the draft and its first line. While a draft is not committed, the scene readout has a line: `drafts (the user sees none): d… ("The next dot.", after b1; b2 was committed since, so its commit checks it again)`. `behind` is now a count of scene_beat calls.
- **scene_beat's title** is "Write a beat", since it drafts as well as commits. Its annotations stay read-only (it produces the user's explanation) and open-world (it fetches pictures).

**Storage.** Drafts are stored with the story, so they outlive a restart and an eviction. Hosted: migration 0010 renames `HeldCheck` to `Draft` (a row per draft, its JSON) and empties it, since a check's id names nothing now and a held check's beat leaned on components kept apart from it; it renames `Pending` to `Carried`. The store interface is `loadDrafts`/`saveDrafts` and `loadCarried`/`saveCarried`. Local: `drafts.json` and `carried.json` beside `session.json`, written whole in turn with the record's saves. The local server kept checks in memory only, so this is new there: a conversation resumed after a restart commits the draft it named. An explainer holding a draft or carried components counts as begun for the hosted clean-up.

**Everywhere else:** the manual's WORKFLOW (scene_check's text paid for the drafts', and the manual went from 44,993 to 44,691 characters, under its 45,000); the components, motion and code guides; scene_beat's description and fields (each under 900 characters); the server instructions; the annotations table; the hosted first-reply rule (`VIEWED_WORK_TOOLS` is scene_beat and scene_picture, and an unnamed draft is refused there as an unnamed beat is); vizmode.ai/docs; the CLI, where `check` became `beat --draft` and `vizmode beat '{"commit": "d…"}'` commits. One wording bug fixed in passing: a replacement with one later beat said "b2 was checked again after it and still work".

**Left as it is:** the hosted clean-up calls a story that never showed a beat a "draft" (`draftIdleMs`), an internal name for another thing; renaming it means renaming a test setting, so it waits.

**Tests:**

- `drafts.test.ts` replaces `checked.test.ts`. It covers:
  - drafts by id, revised in place, and committed exactly, story fields and all;
  - a draft's own components: edits go to its copy, and no other beat or draft has them;
  - a commit with a new warning, refused and kept;
  - stale drafts, re-checked and committed with what changed, or refused with the reasons;
  - the #185 batch in both orders, with no beat lost;
  - unknown ids and the bound of 8;
  - the inspection options refused without a draft, and `"checked"` refused as a key no beat has;
  - drafts surviving a local restart and an eviction;
  - the answers over MCP, including a tools list with no scene_check.
- The other suites moved to drafts with their intent kept. `worker.test.ts` covers a draft and its components surviving the object's eviction, and the batch. `first-reply.test.ts` refuses an unnamed draft on the 2026 protocol. `cli.test.ts` commits a draft from a second process.
- One bug the migration found and fixed: a beat that named or edited a carried component left the old source carried, for the next beat to take back.

**Checks:** pnpm build, check and lint are clean (lint exits 0). The unit suite ran 3,361 tests: 3,360 passed and 1 was skipped, with no cli load timeouts. The e2e suites that author beats passed:

- local (app, live, scripts, export, sandbox): 75 of 75;
- hosted (pictures, site-security, unvoiced, my-stories, share-view, publish, work-account, voice-minutes): 28 of 28.

No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

## Motion whose speed changes: params that integrate a rate, and Toggles that swing (#197; 2026-12-11)

Three hosted reports of 2026-12-11 UTC:

- "From flashlight to transistor switch" (…f2c110c5). Electrons that should speed up when a switch closes crossfaded between a still copy and a moving copy, because position = t × speed jumps when speed changes once t is large. Its two loops needed rates of their own. Its knife-switch lever snapped.
- "Double Slit" (…329bb46e). A Toggle reads only true/false, so the shutter popped instead of sliding.
- "Four chambers" (…50ec5fcb). The flow dots took their phase from the cycle param, so they stopped whenever it rested.

Branch `issue-197-integrating-motion`.

**A param that integrates a rate:** `{"pos": {"integrate": "1.5 * on"}}`, with an optional `"value"` (0 unless given) and `"label"`.

- **The shape.** Like a derived param, it is keyed by its expression, written as a string, which reads params. Like a clock, it counts by itself.
- **It is a clock whose rate is an expression.** `isClock` is true for it, so it inherits everything a clock has:
  - it carries across turns, held ends counted;
  - declaring it again restarts it;
  - a still, a film or a sweep can give it a reading;
  - labels lay out with it at rest, and the label-shake lint covers it.
- **Nothing sets it.** An animate (of it or of "pos.rate"), a Slider, a Toggle, a drag, an orbit, a click and a Button are all refused. The refusal names the param the rate reads: `param "pos" integrates "2 * closed" over playback by itself, so animate cannot set it. To change how fast it moves, give animate "closed", the param its rate reads`.
- **What the rate may read.** Ordinary, derived, draining and clock params. It may not read another integral or itself, nor a node.
  - The evaluator checks it at every draw (`checkIntegrals`). The errors name the param and quote the rate: an unknown param (with "did you mean"), a node read, another integral read, a value that is not a number.
  - The player counts an unreadable rate as 0, which can't reach a committed beat.
- **`beat-shape.ts`** refuses an `{"$": …}` object, with the string to write instead, and any key but integrate, value and label. So `{"integrate": "speed", "clock": "t"}`, the report's first guess, says why.

**Integrated exactly, never in frame steps** (`scene/src/integral.ts`, `Timeline.integral`). The value at a moment is a pure function of the chapter and the moment, so the viewer, a check, a frame, a poster and a video agree.

- **Pieces.** The integral is summed piece by piece, cut wherever what the rate reads changes course:
  - where an animate of it starts and ends;
  - between an animate's stages;
  - at each turn of a there-and-back.
- **Exactness.** Within a piece, five-point Gauss–Legendre is exact to degree 9, and every ease is a polynomial of degree 5 or less. So a rate that is a polynomial in what it reads, such as `speed` or `2 * on`, is integrated exactly from its own easing: the analytic integral, without writing one per ease.
- **A grid where the rate moves by itself.** A rate that reads a clock or a draining param varies everywhere, so it is also cut on a fixed 0.25 s grid of the chapter's time. A rate inside an animate's span gets the grid too, in case it is not a polynomial (a `sqrt`, a `sin` of the param).
- **Kept pieces.** Each piece's sum is kept with the chapter's schedule (`Running`), so a frame adds only the pieces since the last one asked for.
- **Determinism.** The cuts depend only on the timeline, so play-through, seeking in any order, and 24 fps or 60 fps give bit-identical values. The test compares with `assert.equal`, not within a tolerance.

**The user's course** (viewer `Playback`). A Toggle, Slider or click the user moves changes what a rate reads at a moment no script knows.

- **At each `setParam`,** the playback takes where every integral stands now, on the course so far.
- **From there,** it integrates on with the user's values (glides, drains, restarted clocks) holding over the script's. The new set time and the glide's landing are cuts.
- **Validity.** The course is read only while the overrides object it was made with is current, so a new chapter, which clears the user's values, ends it.
- **Then the script's course takes over again**, as it does for drains and restarted clocks. An integral the user changed can therefore jump at the next chapter's start. That is the existing contract for user values, kept rather than special-cased.

**A Toggle on a number param** (`std.ts`).

- **What it does.** It throws the param between its "min" and "max", 0 and 1 unless declared, over `"glide"` seconds (0.5 by default; 0 snaps), eased by `"ease"` (smooth by default; linear, in, out).
- **How it draws.** The knob slides and the track's color blends with the param, so in a film or under a script the switch is seen moving too.
- **Its control** carries `ends` and `glide`. The viewer throws it away from the end the user last threw it to (`Playback.held`), even mid-glide, and otherwise from the end it stands nearer. That is state, not a timer.
- **A true/false param is untouched.** Its control has the same four keys as before, and its flips are the same code path. `glide` or `ease` on a true/false param is refused, with the number to declare instead. The old error, "a Toggle needs a true/false param", is gone. Its test now pins the one a number with `max` not above `min` gets.
- **Seconds in a beat.** `glide` is how fast a control answers the user's hand, like a drain's rate or a Button's window. It is not narration timing, which stays semantic.
- **Reachability.** `engine.ts` now spans a number Toggle's range rather than true and false. It also treats an integral as a clock.

**Docs** (the manual is at its budget, so the guides carry it).

- **The motion guide** gains "SPEED THAT CHANGES". It gives one pattern each:
  - a clock for ambient motion;
  - an ordinary param for story state, plus a clock for flow that must keep moving while the state rests (`c + t / 3`, Four chambers);
  - an integral for motion whose speed changes, with the electrons as the example.
- **The interaction guide** gains "A SWITCH THAT SWINGS".
- **The motion guide's "when"** now reads "clocks that keep things moving, speed that changes". That costs 4 characters: the manual is 44,986 of 45,000.
- **The Toggle's description** carries `glide` and `ease`.

**Not done: `via: "arc"` with a height that stays inside the frame and under fixed nodes** (How a Bill Becomes Law, …07f964e1).

- It lives in a different place: the player's `travelPoint`, and the check that follows the way.
- Keeping an arc under fixed nodes needs the other nodes' boxes at the moment of travel, which is not small.
- It stays on #197.

**Seen.** A temporary story in a temporary home (host-local's `temp.ts`, never `~/.vizmode`), committed and filmed by the CLI with `VIZMODE_TTS=off`.

- **The scene:** twelve electrons round a loop, one red to follow, with a lever and a number Toggle. `pos` integrates `1.2 * closed`, which the script animates to 1 on "Close" and back to 0 on "Open".
- **The film,** 16 frames over 15.5 s, shows:
  - the red electron still through line 1;
  - setting off slowly at "Close", then running;
  - coasting through "Open";
  - standing at the same place in the last three frames.
- **The switch:** the lever swings through intermediate angles, and the Toggle's knob slides with it.

**Tests.**

- **`scene/test/integral.test.ts`, 12 tests:**
  - a step change of rate, with a continuous position whose largest step is the rate's;
  - an eased rate, matching the closed form `2L(u⁶ − 3u⁵ + 2.5u⁴)` to 1e-9, from rest to full speed to rest without a jolt;
  - seek equals play-through, bit for bit, at 60 and 24 fps, and the next turn carrying on across a held end;
  - a rate reading a clock against `t − 0.5 cos t + 0.5`;
  - four integrals at once, one reading a boolean and one a derived param;
  - the check's end and mid-beat drawings equal the viewer's;
  - the user's course through a gliding throw;
  - the default value;
  - every refusal;
  - a number Toggle's control, knob and defaults;
  - a true/false Toggle's control unchanged, and `glide` on one refused;
  - Gauss–Legendre's exactness.
- **`viewer/test/playback.test.ts`:** a Toggle thrown on a number glides there, and the integral it drives speeds up and slows to a stop with no jump, through `Playback.setParam`.
- **`viewer/test/controls.test.ts`:**
  - a number Toggle throws to the other end with its glide;
  - it throws back mid-glide from what the user holds;
  - with nothing held, it throws from the drawn end;
  - the boolean toggle beside it is untouched.
- **`core/test/beat-shape.test.ts`:** the integral's shapes.
- **`host-local/test/session.test.ts`:** the readout `pos=0 (integrates 2 * closed)`, and the refusal through a session.
- **`host-local/e2e/live.e2e.ts`,** in Playwright's Chromium: at rest the electrons are still. The switch is clicked, and the electrons are sampled at every frame for 2.5 s. The slider on the same param reads values between 0 and 1 while the switch glides. The electrons start below 0.5 rad/s, reach 1.5 ± 0.15 rad/s, and never move faster than that between two frames. Clicked again, they coast to a stop and stay there. The true/false Toggle beside them flips at once, and both flips reach the session's log.

**Checks:**

- Build, check and lint are clean (lint exits 0).
- `pnpm test` ran 3,387 tests: 3,384 passed, 1 was skipped, 1 failed and 1 was cancelled, both under the full run's load:
  - host-local's `cli.test.ts` hit its 120 s suite timeout during the video export, as in earlier runs. Alone it passed 6 of 6.
  - mcp's `view-limit.test.ts`, "Claude's calls past MCP_LIMIT are refused", is a rate-limit timing test this change does not touch. Alone it passed 2 of 2.
- In Playwright's Chromium, launched through `launch.ts`:
  - the new live test passed;
  - so did the three live tests that drive sliders, clicks and Buttons through the same `Playback.setParam`.
- No test reached ElevenLabs or Anthropic.

## Lint gaps inside a component, past its bounds, into the title, and declared overlap (#193; 2026-12-11)

From four hosted reports of 2026-12-11 UTC, all acknowledged already:

- "Four chambers" (50ec5fcb);
- "Why water is bent" (ff54d23e);
- "How a Bill Becomes Law" (07f964e1);
- "How Birds Descended" (97ce0b52, cffdcff7).

Branch `issue-193-lint-overlap`, from main at a2f60c58 (#192). Each case is rebuilt in a few small beats in `host-local/test/overlap.test.ts`, with what main said written above what it says now.

**How the false positives were measured.** Every committed beat of the 43 local sessions (238 beats, about 50 components of their own) was checked again with `--replace`, each from a fresh copy of its session in a temporary home, on main and on the branch, and the warnings compared line by line. The script stayed in the scratchpad.

**Within one component: words, not layering.** The principle the cross-node lint keeps is that shapes may lie over shapes, since figures layer, and that words must be read. Between nodes the one shape-on-shape warning is a drawing _mostly_ hidden, and a closed outline cutting across the box a node's words sit in. Within one node, the order a component draws in is its own choice, so only what keeps its words from being read is held against it.

- **Tried and dropped: a keyed part mostly hidden under another keyed part.** On the local sessions it gave 213 new warnings, 157 with parts in one keyed group counted as one thing. Every one read was layering on purpose: a dog's far legs and neck behind its body and head, an origami crane's folds, a prey's bones under its fur, the feed dogs over a sewing machine's plate hole, a meter's fill under its frame, the curds in a pan. Standard figures (Person, Dog, Rodent, Bird) and a Sequence's note over a busy bar failed their own tests with it.
- **Tried and dropped: a part's outline across the box its own words sit in.** Story components gave none on the local sessions, but the standard Keyboard gave 31, every black key across the white key whose letter it holds, and a dog of the test's own with its near leg drawn over its named body warned too. Both are layering on purpose.
- **Kept: marks over the component's own words** (`lintOwnFills`). It had three gaps, found by drawing a disc of radius 0.04 to 0.15 over "Right ventricle", before the words and after, in one node and in two:
  - between nodes all ten warned; within one, only four did;
  - a dot set among the letters, between the points a letter is sampled at, was missed: it now warns where its middle lies among them, as another node's dot does;
  - a shape drawn after the words, over them, needed two sample points of a letter, as one beneath them does; one now counts, since a shape over a letter hides part of it. A thin band along the row (less than 0.3 of the text's size), a strike, is left alone;
  - a shape drawn after the words that held their middle was taken for their box, as the "Four chambers" heart's large dot and the water molecule's lobe over "H" were. A box is drawn before what it holds, so `holderOf` now takes only shapes drawn before the words; one drawn over them is a covering.
- **Before and after:**
  - The heart: no warning, at radius 0.04, 0.08 or 0.15. Now `node "heart": its "dTri0" lies over its own text "Right ventricle" (2 of 14 letters), so the two run together; move one of them apart in its drawing`.
  - The water: `node "w": its text "H" runs 0.08 past the edge of "w.lobe1", the shape it sits in; …`. Now `node "w": its "lobe1" lies over its own text "H" (1 letter), so the two run together; …` ("all 1 letters" now reads "1 letter").
  - The committee: a pile of bills with no outline laid over a seat's name gave nothing. Now `its "pile" lies over its own text "Ann" …`. A pile over seats with no words is not warned of, by the principle above.
- **Local sessions:** no new warning from this, and none taken away.

**A drawing past its declared bounds()** (`lint.ts`' `lintBounds`, called where `evaluate.ts` reads bounds()).

- **What.** For a component of the story's own, each side the drawing runs past, by more than 0.08 in the component's units (as far as a fit leaves room for strokes), names the part reaching farthest and the bound that would hold it. Only what shows counts, so a part kept at opacity 0 reaches nowhere.
- **When.** Every frame the check draws, so the values an animate passes through are sampled, and the worst frame per side is the one told.
- **Standard components are left out:** their bounds are the library's, and the author can set only props.
- The dinosaur rebuilt: no warning before; now `node "dino": its drawing runs 0.3 past the left of its bounds(), x0 -3.8, at its "tail"; placing and fitting go by bounds(), so make x0 -4.1, or draw within them`.
- **Local sessions: 22 new warnings, all of this kind, in 11 components.** Read one by one, each is a true overshoot:
  - Spacetime's turned and tilted sheet (9, up to 2.17 past), StrainMap's plane (2), a WaveTube (1) and a turned world grid (2): bounds set for one pose, which the guide already says to draw within;
  - a Dog's tail (2, 1.1 past), a SecantPlot's x label (0.31), a Poster's title (0.52), a toilet's cloth (0.18), a Harmonics label (0.17), an Interferometer mirror (0.12);
  - a Script span 0.08 past, at the threshold: true, and small.

**A fitted node keeps under the scene's title** (`layout.ts`' `solveLayout`, `fitToFrame`).

- **Why it grew.** A fit is room measured from where the node is placed. Moving a centered Graph's offset from -0.2 up to 0.15 took room above it and gave room below, where the captions bound it, so it grew; the title was no bound.
- **Now.** The scene's title (the fixed node "title") is the top of the frame for a fitted or filled node it stands across: solved once, any such node whose top comes within 0.33 of the title's foot and which overlaps it across is solved again with that foot as its ceiling, a strong constraint like the frame's edges. A node beside the title, not under it, may rise beside it.
- The Graph rebuilt at -0.2, 0.15 and 0.8: its top stays at least 0.25 under the title's foot, and no warning names the title.
- **Local sessions:** no warning changed.
- The diagrams guide's paragraph on fit now says it.

**Declared intended overlap** (`beat.ts`' `SetStep.overlap`, `AddStep.overlap`, `checkOverlap`, `withOverlap`; `lint.ts`' `meant`).

- **The shape.** `"overlap"` on a set: a node id or a list of them, as Callouts' `"open"` names what its leaders may cross. `{"set": "bill", "place": {"inside": "hopper"}, "overlap": "hopper"}`. The reports' `"over"` and `"into"` were taken: `"over"` is every step's span, `"into"` an add's layout.
- **On an add too**, for a node added already tucked in, a bill added inside the hopper: `{"add": {"id": "bill", …}, "overlap": "hopper"}`, on the step beside "add", as on a set. Same rules: stored on each node added, carried until a set places it anew or sets `null`, checked alike. Written inside the added node, it is refused with where it goes. Of several nodes one add or set names, each may be named for the others and leaves itself out, as two copies added as one are.
- **Its span: the step, and where it lands the node.** It holds from the step until a later set gives the node a new place, or sets `"overlap": null`. A change that leaves the node where it is keeps it. This departs from "the step's span only" on purpose: a tuck's warnings are mostly of the state it lands in (the report's `its outline cuts across the box of "bill"` was at rest), so a declaration ending with the motion would leave every tuck warned of.
- **What it quiets.** Every warning, from the lint of each frame, on one of the two nodes that names the other, whole or by a part: words on words, a fill over words, a line through them, an outline across a box, a drawing hidden, contrast, crowding. The hidden-drawing check takes the pairs as it takes a rider and its mount (`mounted`). A travel's "crosses … where there are words" is built from the frame's warnings, so it goes too.
- **Refused:** a name that is no node (with a suggestion), a part (`name the whole node, "hopper", since what it quiets is between nodes`), the node itself where it is the only one the step names, and anything but an id or a list of ids (`beat-shape.ts`).
- **Stored** on the node as `SceneNode.overlap`, as `within` is, so it carries across beats with the node and every reader of the scene sees it. It is no key of a node, only of the step.
- The bill rebuilt: dropped into the hopper, the warnings between the two are given without `"overlap"` and none with it; the House and Senate copies flown onto one another likewise; a later set that moves the bill ends it, and a set with `null` ends it sooner.
- **Documented** in one sentence in the diagrams guide's pitfalls, beside "A later node draws over an earlier one". The manual is at its budget and does not list it.
- **Offered by the warnings it quiets** (`meantClause`), since the manual has no room for it: an outline across another's box, words or a drawing hidden under another, and a travel over another's words now end `; if it is meant to, "overlap": "hopper" on the step that places it says so`, an add or a set, since both take it. Only those, which name the other node and which "overlap" quiets; the pinned messages in `lint.test.ts`, `labels.test.ts`, `validate.test.ts` and `overlap.test.ts` say it.

**Tests:** `overlap.test.ts` has 14, two of them an add's overlap. Two fixtures drew past their own bounds() and now say so, so their bounds were widened to hold the drawing: the tube in `causes.test.ts`, whose label ran 0.26 past, and the swinging corner in `session.test.ts`, whose bounds now hold the whole swing. No pinned message changed.

**Checks:** pnpm build, check and lint are clean (lint exits 0). The unit suite ran 3,383 tests: 3,381 passed, 1 was skipped, and 1 failed, `view-limit.test.ts`'s "Claude's calls past MCP_LIMIT are refused", a rate-limit test under the suite's load ("MCP_LIMIT refused some"). It passed alone, 2 of 2, and in the run before. No test reached ElevenLabs or Anthropic.

## Plot curve labels that never move the plot's box, in the curves' order (#196; 2026-12-11)

From "Compound interest vs. inflation" (0ef5b0ad, its third of five points, "the single most useful fix for this story"). Branch `issue-196-plot-labels`, from ece29df0 and rebased on edaff92e.

**What it cost.** As r animated to 0, the three curve labels collided at the right edge. The placement (the first clear spot around each end, in a fixed order of spots, one label at a time) put "real value" under the x axis's "years". That grew the plot's box, the plot moved up, and the Math above it ran into the title. The warning named the Math and the title, and tracing it took three checks. In the committed beats "real value" sat above "balance" while its curve ran below.

**First pass, set aside.** The first design kept every label inside the axes. Review of its frames found it made common plots worse:

- in the compound-interest end, "real value" sat on its own dashed line, crossed by the balance line;
- in a fan of powers, three labels moved left of the fan, with leaders across other curves.

The issue's two requirements are a box that never changes and labels in the curves' order. Inside-only was more than either asked.

**The design: direct labeling beside the axes** (`plot-labels.ts`):

- **The labels' room.** A curve that ends at the axes' right edge (within 0.1) is labeled beside the axes, 0.2 right of them, level with its end. That room is held in the plot's box from the start, by a stroke of no width, which draws no mark. It is as wide as the widest label that could stand there: every label with no `labelSide` or `labelAt`. So the box is the same in every frame, whatever the params, and nothing beside the plot moves.
  - The width is the labels' text as drawn now. A label whose text a param changes could still change it; no story does that.
  - A Plot with no curve labels holds no room and draws byte for byte as before.
- **Order.** Labels whose columns overlap stack in the order of their curves' ends. The stacking is isotonic regression (pool adjacent violators) of the targets less the room below each, held within bounds, so each label moves as little as keeps them apart. The bounds are:
  - inside the axes' height;
  - short of what blocks it (a point's dot and its label, each on its own; the axis and its arrow);
  - where there is room, past no other labeled curve's end.

  A label more than 0.24 from its end gets a thin leader in its curve's color, faded in so it never pops. A leader runs beside a stack, never through it.

- **Inside.** A curve that ends inside the axes is labeled at its end, inside. A stack too tall for the room beside the axes goes inside too. Inside, a label may go right of its end (and slid further into the open), above, below or left. Each place is tried at the height nearest the end where no stroke runs through its column and nothing blocks it, and at the end's own height.
  - The cost of a choice counts words over any stroke, the label's own curve's included: 3 for each curve through the body of the letters, plus 10 per unit of its length there, and 2 per unit at the box's edge. It also counts anything blocked (1,000), distance from the end, each curve a leader crosses, and a small preference for right, above, below, then left.
  - Every choice among each label's few best places is tried, as many as 600 combinations afford, then each label in turn tries all of its places.
- **Overrides.** `labelSide` ("right", "left", "above", "below") fixes a side, inside. `labelAt` [x, y] sets the label's middle in the plot's x and y, kept inside with a warning if outside; the other labels keep clear of it.
- **The legend.** `"legend": true` lists the labeled curves in the order written, each beside a swatch of its line, in the first of top left, top right, bottom left and bottom right that no curve crosses. A corner may be named. Overrides beside a legend are warned of as ignored.
- **Warnings for the author:**
  - a label that sits over a curve for want of room;
  - a stack that does not fit.

  Both point to the legend or `labelAt`. Every label has a halo.

**Animation, as Callouts do it (#189).** The layout is a steady choice, made at rest and kept as offsets from each end. A label beside the axes keeps to its column, and one inside follows its end. Each stack is kept apart in its chosen order by the same continuous projection in every frame, so labels never jump or pass each other.

- **Along an animate,** the offsets travel between the layouts at rest at both ends of the leg. A label fades out and back in, changing place only unseen, when it differs at the two ends in any of three ways:
  - its stack;
  - the way it keeps clear of its end (wholly above, below, or right of it);
  - whether it stands beside the axes.

  In the compound-interest case the balance's end falls below the prices' at r = 0.03, so all three fade near halfway.

- **`steady` is a predicate of the props as written** (`makesSteady`), so a Plot with no curve labels is not drawn again for choices it never makes.

**Regression cases,** rendered before (origin/main) and after in temporary homes (end frames and films):

- **Compound interest:**
  - At r = 0.08 the labels sit beside the axes at their ends, as before, but in room the box already held.
  - At r = 0 the order is prices, balance, real value, as the curves are, each level with its end, and no word on a stroke.
  - The plot does not move in any frame.
  - Transients remain mid-animation, while the labels fade: the point's own label "year 30" overhangs the room beside the axes, and "real value" early in the fall, or "prices" near r = 0.02, brushes it. The per-frame stacking keeps labels apart from each other, not from points.
- **Five powers:** x^1 to x^4 are beside the axes in order, x^4 with a short leader from its corner. x^5, which leaves through the top inside the axes, is labeled left of its exit.
- **Unchanged in kind:** the guide's example, sine and cosine (they fade as their ends cross), two curves meeting at one end (a leader beside the stack), a curve leaving through the top, log axes, a reveal, the overrides (now warned of when the sides asked for land on a stroke) and the legend.

There are no local sessions with curve labels. The ten local sessions that use Plot were copied to a temporary home, and all 47 beat-end frames are byte-identical before and after.

## Edits by step, and pictures that never refuse a call (#188; 2026-12-11)

**Why.** Four test sessions met the same gaps in editing a beat:

- "How a Bill Becomes Law": two steps with the same text could not be told apart, so the whole beat was sent again.
- "How to tie a bowline": a step could not be deleted; replacing it with "" left a stray comma.
- "Compound interest": a commit sent again the edits its check had already applied, and was refused.
- "Double Slit": a misspelled word in the check's own `at` list discarded the edits and library sent with it.

Branch `issue-188-step-edits`.

**What an edit to a beat may now say:**

- `{"step": 6, "old", "new"}` matches `old` only within step 6 of the script.
- `{"step": 6, "remove": true}` takes step 6 out, its comma with it.

Both work wherever beat edits apply: beside `"replace"`, beside a draft's id, and beside `"commit"`. Steps count from 1, as errors, readouts and pictures already count them (`placeIn`, `stepLabel`).

**Decisions:**

- **Every `step` in one call counts the steps as the beat stood before the call.** Removing steps 3 and 5 and editing step 6 in one list means the original 6, so the model never renumbers in its head. This is built into `applyEdits` (edits.ts) as regions: the script's items, found by parsing the text (`itemsOf`). Each region's bounds move with every write. Errors name steps the same way after a removal.
- **A step that an earlier edit removed, or wrote across the edge of, has no bounds a later edit can name.** An edit to it is refused, naming the edit that did it:
  - `edit 0 removes step 6, so nothing of it is left to change; leave this edit out, or put it before edit 0`;
  - `edit 0 writes across an edge of step 6, …; keep edit 0 within one step, or give this edit without "step"`.

  An unscoped edit that replaces a whole step with that step and a new one stays within it. A later `"step"` edit to that number can then match in the new step too. This edge is accepted.

- **An ambiguous `old` names its steps and says to add `step`:** `"old" occurs 2 times in b1's JSON: in step 4 (props.color); step 6 (props.color); add "step": 4 or "step": 6 to the edit to say which, or give "all": true to change every one`. When two places share one step, or one lies outside the script, it still says to include more text.
- **A scoped `old` the step lacks** says which steps have it: `"old" is not in step 5 of b1's JSON. "old" is in steps 4 and 6; "step" counts from 1, as the beat stood before this call`.
- **The tool's schema carries `step` and `remove`.** zod's default object would have stripped `step` silently, turning a scoped edit into an unscoped one. `BEAT_EDIT` is a union of two loose objects, with `step` any number, so a wrong one reaches the session's own messages. Library edits keep the strict `EDIT`.
- **Commit with edits (#188's third item) is obsolete under drafts (#209), and stays defined.** `{"commit": id, "edits"}` changes the draft as it now is, then commits it. Edits the draft already holds miss, and that miss now ends with `Edits beside "commit" change draft d… as it now is, which holds every edit already sent beside its id: {"commit": "d…"} alone commits it as it is`. No no-op path was built: an edit that misses is never treated as applied. The manual says "never resend ones it holds", and so does the commit field's description.
- **What a draft is asked to draw never decides whether the beat holds.** The following are said in a **note** and left out of the picture, and the call goes on:
  - a word its narration lacks (that tile is skipped, and the rest drawn);
  - `at` written wrong, or more than 11 words (the first 11 are drawn);
  - `at` with `sweep` (drawn at the words);
  - a sweep param it lacks or a value out of range (that axis is left out and the rest swept);
  - a sweep over 24 pictures;
  - `parts` written wrong;
  - a `region` outside the frame (the whole frame is drawn).

  They are notes, not warnings, on purpose. A draft's warnings read "ok, but fix these before committing", and a commit compares them. A misspelled inspection word is not a defect of the beat. Before this, a bad word also marked the draft as having errors, so its bare commit was refused: a defect beyond the issue's, fixed by the same change. scene_frame on committed beats still refuses bad arguments, since nothing is lost there. The draft's `region` dropped its schema-level refine (`DRAFT_REGION`), because the refine failed the whole MCP call before the session saw it.

**Docs.** The manual (WORKFLOW) teaches `step` and `remove`, the numbering, "never resend ones it holds" and "what it cannot draw is left out with a note". Tightened wording nearby pays for it: 44,684 characters before, 44,681 after, under 45,000. The motion guide says a word or param a draft lacks is left out with a note, and the edits are kept. The scene_beat `edits` description names `step` and `remove`.

**Hosted.** The Worker runs the same `registerTools` and Session, so nothing in `packages/mcp` changed.

**Tests:**

- `patch.test.ts`, new suite "edits to one step" (7):
  - identical steps told apart;
  - ambiguous `old` naming steps, and twice in one step;
  - a scoped miss pointing at the right steps;
  - removal first, middle, last and all;
  - original numbering across removals, in results and errors;
  - removed and crossed steps refused;
  - malformed `step` and `remove`.
- `step-edits.test.ts` (6) rebuilds the four issue cases through Session, plus a commit resending held edits, and runs over MCP: `step` and `remove` reach the session through the schema, and a bad region is a `note:` line in an `ok:` answer.
- The `at` and `sweep` tests in `check-moments.test.ts`, `session.test.ts` and `reserved-words.test.ts` now expect notes, a partial sheet, and `ok`.

**Checks:** pnpm build, check and lint are clean (each exits 0). The unit suite ran 3,434 tests:

- 3,430 passed and 1 was skipped;
- 1 failed: `reserved-words.test.ts`, which expected a bad `at` among a draft's errors. It was updated to expect a note, and passes (4 of 4).
- 2 were cancelled when `cli.test.ts` hit its 120-second timeout on the loaded machine. Alone, it passes 6 of 6.

No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

**Tests** (`plot-labels.test.ts`, 19):

- order and past-no-end at four rests as r falls;
- shown labels never overlap as r goes to 0;
- a converging fan stays in order with no fade;
- the stack's order, gaps and continuity;
- for three plots at several states:
  - the box is the same in every state;
  - labels lie within the axes' height;
  - no curve's stroke runs through a letter;
  - the box differs from the bare plot's only by reaching right;
- the box is the same in every frame of the animate;
- edge curves beside the axes and level, an inside end labeled inside;
- no room held without labels;
- leaders;
- each labelSide, labelAt, and the legend;
- no jump in 121 Player frames, matching the check's picture.

**After the rebase on edaff92e:** main had gained `causes.test.ts` (#192). Its case "a plot whose curve label grows its box as a param animates" used this very bug as its reproduction. The box no longer grows, so the case now asserts that no warning about "eq" or the plot's growth arises.

**The guide** (math, CURVES ONE BY ONE) says in a paragraph how curve labels are placed. Plot's description names the room beside the axes, labelSide, labelAt and legend. The manual is unchanged.

**Checks:** pnpm build, check and lint are clean (lint exits 0). The scene suite ran 1,367 tests, all passing, and `causes.test.ts` 12 of 12. Before the redesign, the whole unit suite on the rebased branch had run 3,387 tests. Of its 3 failures, one was the causes case, since changed. The other two, `import-into.test.ts` and `voice-gate.test.ts`, passed alone. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

## One layout box: what placing, sizing, turning and the readout go by (#194; 2026-12-11)

From six hosted reports: "flashlight to transistor" and "How to tie a bowline" (which box `center`, `fit`, `width` and Callouts use), "bridge truss" (`"width": 13` read 12.8 or 11.8 wide and off center, and its title gone from the next scene), "Why water is bent" (the pivot of `rotate`), "Seasons" (a Sun warned of for its glow), "How Birds Descended" (fit's room, documented by #193). Branch `issue-194-layout-boxes`, from 6c40aa55.

**The definition.** A node's layout box is its component's bounds() when it declares them, else the box of what it draws: parts at opacity 0 and the line box of its text included, since holding them is what keeps neighbors still. It is now one function, `evaluate.ts`' `layoutBoxOf`, which the node's own drawing and each of its versions both call; the versions had their own copy, which silently ignored bounds that were not four finite numbers. Every relation, a size, a fit, a layout's room for its items and a Connector's route already went by it. Callouts are the exception, on purpose: their labels stand clear of what is drawn (`figureOf`), since bounds may be far wider than a drawing, and the guide said so already. A Connector routes between layout boxes and is cut back to the outlines drawn.

**Why the truss read 12.8 and off center.** Rebuilt as a deck 10 wide whose load arrow above shows only when `load` is 1: `"width": 13` made the layout box exactly 13 wide and centered, but the readout gave the box of what shows, which is a little narrower and sits low, below the room held for the arrow. Nothing was misplaced; the readout gave the other box. The 11.8 is what bounds() wider than the drawing, or a fit on a Row holding the truss, gives (below).

**The readout** (`snapshot.ts`) now gives the layout box, then `(drawn …)` where what shows lies more than 0.2 off it on some side: `box -6.5,-2..6.5,2 (drawn -6.5,-2..6.5,0.4)`. The old readout gave only the drawn box (`readout-boxes.test.ts`, the Table whose box reached past the captions' line); that test now pins both. The tolerance was measured on the 2,410 node lines of the 238 local beat ends: past 0.1, 452 differ; past 0.15, 212, mostly Text (line box against glyphs); past 0.2, 143; past 0.3, 110. At 0.2 a Text gives one box, and the 143 that give two average 25 characters more. 1,024 of the 2,410 lines change their numbers, almost all a Text's by a tenth, now its line box.

**`width` is met.** On its own, a node's width or height was already exact. Two things kept it from being met:

- **A turned node** was sized by the box around its turned drawing: a 3×1 box at 45° with `"width": 4` came out 2.8 wide, and one turning by a param swelled and shrank as it turned. A width or height now sizes the node's own layout box unturned (`LayoutItem.size`); its neighbors still see the box around it turned. A Row likewise now makes room for an item's turned box (it made room for the unturned one, so a turned item overlapped its neighbor).
- **An item in a fitted layout**: an item's size is in its layout's units, and a fit shrinks the layout and all it holds. That is right, but was silent. The check now says so, naming the layout (`unmetSize`): `node "truss": its {"width": 13} comes out 12.1 wide: {"fit": true} on "row", which arranges it, shrinks "row" and all it holds to 0.93 of its size to clear the frame's edges and the captions; to keep it 13, give "row" more room or less to hold`. A size the author gave the layout, `{"scale": 0.5}`, is not warned of: the guide says it shrinks the items, and the author asked for both. Nothing else limits a width: the frame does not shrink a node (the edge checks warn of one past it), and MIN_FIT bounds only a fit.

**`rotate`.** It already turned a node about the center of its layout box (bounds' center where declared, not the component's 0,0), anchors and parts with it. The exception is a node placed by a point: `"origin"` or `"on"` pins the point after the turn, so the node turns about that point, which stays put. The decision asked for the center there too; I kept the point and documented it, for three reasons:

- the guide's own swinging lever (`"rotate": {"$": "-50 * (1 - closed)"}`) is drawn about its hinge and placed by it: turned about its center it would swing loose;
- a node standing `"on"` another would leave the surface as it tilted;
- a node riding a path and facing along it already turns about its origin, on purpose.

Of the ten rotates in the local sessions, four turn mitochondria placed by `origin` at their centers (no difference either way), two are placed by beside or not at all, and four turn the toilet session's cleaner and sprayer, placed by `origin` at anchors, which a turn about the center would move. The manual's line now reads "tilts the node counterclockwise about its center, or the point "origin" or "on" sets", and the diagrams guide's TILTING says it.

**Light that spills** (`Style.spill`, `Mark.spill`). The Sun's bounds were already its disc; what warned was its corona, a shape 2.5 radii across, held to the frame's edges by the checks. `spill: true` on a shape or group marks light or shade past the thing drawn: it is drawn, but left out of the drawn box (`flatten.ts`, for components without bounds), of where the node is drawn (`inkBoxes`, so the edge checks and the readout), of a Connector's ends and an `edge()` (`inkBy`, unless the part is named), and of `lintBounds`. The Sun's corona has it. Rebuilt: a Sun of radius 1.2 at the frame's left with margin 0.6 warned `extends 1.2 past the left edge of the camera's view`, read `box -9.2,-3..-3.2,3`, and a Connector from it started at the corona's rim, 1.5 radii off the disc. Now no warning, `box -7.4,-1.2..-5,1.2`, and the Connector meets the disc; a disc past the edge still warns.

- **Other standard components:** searched for drawing that is light or shade (screen blends, radial gradients to transparent, glow and blur, keys like halo, shadow, corona) and rendered every one that draws with its default props against its box. The corona is the only such shape; glow and blur are effects, never in any box; Planet's shadows are clipped to its disc; Arrow's halo lies under its own line. One other mismatch turned up, of a different kind: the Rodent's tail and whiskers reach 0.3 and 0.24 past its fixed box, which is body, not light. Fixed at its root, below.
- The components guide has one line on `spill`.

**The scene title carries** (`beat.ts`' `openScene`, `Scene.titled`). A scene opened without `"title"` lost the one before, though the manual says it is "carried from scene to scene". Now a title a scene's `"title"` made carries over as it is, words and style; a scene's own `"title"` rewords it as before; `"title": null` drops it (refused beside a `carry` that names `"title"`). Two limits keep committed stories as they were:

- **Only a title a scene made carries.** In the local sessions 22 beats in 20 sessions add a node of their own named `"title"`, and 10 scenes open without a title after one; none used the scene's `"title"` and then left it out. Carrying those headings would put old words on later scenes, so a node an author named `"title"` carries only when a `carry` names it, as before. The scene remembers which (`Scene.titled`).
- **A beat that adds its own `"title"`** where the title is still the one carried in unchanged (`Scene.titleCarried`) drops the carried one as the beat starts, in any beat of the scene; see the replay rule below.

The motion guide and the manual say it ("carries on to later scenes (null drops it)"); `beat-shape.ts` takes `null`.

**Measured on the local sessions.** Every committed beat of the 43 sessions (238 beats, 2,410 node-ends) was copied to a temporary home and, on main and on the branch, folded and evaluated at its end (each node's layout box and drawn box) and drafted in its own place (its warnings and errors). No node moved or changed size by more than 0.005, and no warning or error was added or removed: no local story uses the standard Sun, a width on a turned node, a sized item in a fitted layout, or a scene `"title"` followed by a scene without one. What changes for them is the readout, above. The rebuilt cases carry the change; their before and after frames are in the scratchpad (`sun-main.png`, `sun-branch.png`, `rot-main.png`, `rot-branch.png`).

**Docs.** The diagrams guide has a paragraph, THE BOX A NODE IS PLACED BY, and TILTING says the pivot and that a width sizes the node itself. The manual's two lines changed, paid for by tightening the same lines (44,684 to 44,689 characters). scene_get's description says it reads the layout box and where the node is drawn if apart.

**Tests:** `scene/test/layout-box.test.ts` (11: bounds placing, sizing and fitting; a Row by layout boxes; the truss's 13; the fitted Row's warning and the scaled Row's silence; the pivot, its anchors, an origin's pivot; a width kept as a node turns; a Row's room for a turned item; the Sun's disc, `spill` on a component of one's own, a Connector meeting the disc), `scene/test/title.test.ts` (3 more: carry, null, an author's own "title"), `host-local/test/layout-boxes.test.ts` (2: the truss and its title through a session, the Sun at the edge in a draft), and `core/test/readout-boxes.test.ts` (2, one rewritten).

**After review: a committed story never fails on replay.** A carried title made a story committed before titles carried fail where a later beat of an untitled scene added its own `"title"` (duplicate id), and hosted stories cannot be audited. So the rule is general: while a scene's title is the one carried in unchanged (`Scene.titleCarried`, set only by the implicit carry, cleared by a step that sets or removes `"title"`), a beat of that scene that adds a node `"title"` drops the carried one as the beat starts (`foldBeat`). The author's node is then not scene-made, so the next scene does not carry it. Once the scene has added or set its own, a second add is the duplicate-id error it always was.

- **Dropped as the beat starts, not at the add.** First tried at the add step: the fold replayed, but the player matched the two "title" nodes by id and morphed the carried words into the new ones, where main wrote the new title in from nothing. Dropped as the beat starts, the whole beat plays as committed.
- **Main against the branch, byte for byte:** the case (scene 1 titled, scene 2 opened without one, its next beat adding "title" with `"style": "write"` and then setting another node) was committed in a temporary home on 6c40aa55 and on the branch, and drawn at each word of that beat, at its end, and as a 24-frame film. All 8 of that beat's pictures are identical. The beat before differs only by the carried title, the carry the manual promises. `title.test.ts` pins it against the same story with `"title": null`, which folds as main did: all 41 frames sampled through the beat are equal.

**After review: the Rodent's bounds, at their root.** The Rodent is an alias of Quadruped with a rodent's build, and its box was its form's short-legged plan (`BOX_SHORT`, -1.55..0.85), too small for what that build draws: the tail tip at -1.85 (a tufted one at -1.99), and with whiskers the nose's reach to 1.12. The long build's box held its tail but not whiskers (1.86 against 1.6). `quadrupedBounds` now holds them: `BOX_SHORT` is -1.86..0.96, whiskers add 0.17 (short) or 0.27 (long) ahead, and a short tufted tail 0.13 behind. The Rodent takes its form's box for its build (`quadrupedBounds(rodentBuild(p))`), so a rat's, longer of tail and snout, holds more than a mouse's (-2.04..1.26 against -1.86..1.13); each is the same in every pose, as before. The three Rodent goldens in `rigs.test.ts` change by their bounds alone (that test now lists every golden that differs, not only the first). No local session draws a Rodent or a Quadruped.

**Local sessions, again,** after both: all 238 beats, 0 nodes moved or resized, 0 warnings or errors added or removed.

**Tests added after review:** `title.test.ts` 2 (the replay, frame for frame; a second add still refused), `layout-box.test.ts` 2 (a standing Rodent, mouse and rat either way it faces, and a Quadruped of either legs, every tail, with and without whiskers, each drawn within its box).

**Checks:** pnpm build, check and lint exit 0. The unit suite ran 3,442 tests: 3,440 passed, 1 was skipped, and 1 failed, `mcp/test/import.test.ts`' "limits attempts without the token", a rate-limit count under the suite's load ("guesses are limited"); alone it passed twice, 17 of 17. In the first round's runs, a new guide section left out of its part was fixed, and `pronounce.test.ts`' timing case and three `cli.test.ts` cases, which timed out under load, passed alone. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

## Callouts: labels revealed one by one, one label for several parts, a label on a point (#191; 2026-12-11)

Three needs Callouts could not express, from the reports: revealing labels one at a time ("Four chambers" 9ad017aa, "flashlight to transistor" f3a8c13b); one label for several parts ("Double Slit" 2410af47, "bridge truss" 862b497f); and labeling a point with no part, the middle of a bowline's loop (c77f7093), which took a visible dummy dot. Branch `issue-191-callouts`, from main at 92e496b6. The decisions were the lead's; how each was carried out, and what the pictures showed, is below.

**1. One entry of a keyed list, set by its key, for every component.**

- **The form:** a merge into the entry, `{"set": "names", "props": {"labels": {"ra": {"show": 1}}}}`. Props already merge with null deleting, and `{"add", "drop"}` already edits a list by key, so a merge one level down reads as the same rule: the entry takes the fields given, a field set to null goes, and an entry set to null is taken out. The entry keeps its place, so its key path, and what transitions match on, holds.
- **Not dotted paths.** `"labels.ra.show"` is refused, and the error writes the merge to send instead.
- **What counts as a merge** (`isEntryMerge`, beat.ts): an object sent for a prop that is a list now, other than an expression or a well-formed list edit. An entry keyed "add" merges like any other.
- **Keys** come from the component's `itemKeys` hook where it has one, so a Sequence's messages merge by place ("m2"), and otherwise from `key` or `to`, as for Callouts and Notes. They are asked once, as `editList` asks them, so a fold in the hosted service (manifest.ts) works unchanged.
- **A key the list lacks** is refused, naming the keys there are. A whole "to" written for a key is told the key is the part's own, and a new entry is pointed to "add".

**2. Revealing is #1.** There is no per-label `at`. Labels written up front with `"show": 0` come in one at a time, each with a set at its word, fading in as the set runs. Labels on the same side slide along it to make room, as they do for an `add`. A label on another side does not move.

**3. One label for several parts:** `"to": ["wall.slitA", "wall.slitB"]`, with a "key".

- **Where it stands:** the label is laid out from the middle of its parts' ends (`meeting`), with a leader to each part. It stands `SPLIT_ROOM` (0.3) further off than a single label, so its leaders have room to spread.
- **Which sides it tries first** (`sidesFor`): those along which its parts lie in a row. Two slits one above the other try left and right; a truss's diagonals, side by side, try above and below.
- **Two shapes of leader,** and the search keeps the one that misleads less:
  - **A fan.** Each leader finds its own clear way out, as a single one does, and they meet at the knee. The first is drawn whole, and the others only as far as they meet it, so no stretch is drawn twice and a fade stays even.
  - **A comb** (`combLeaders`). A spine runs halfway between the figure and the label, with a tooth square to the side running into each part.
  - On a tie, the comb is kept for parts in a row (`inRow`).
- **Why the comb:** the first picture of the truss fanned four leaders from the right to four diagonals whose middles all lie level. The leaders ran one on top of another through every member (`v1-truss-end.png`).
- **The cost counts a new fault:** a leader of a label to several parts that passes another of its parts' dots (`siblingDots`). From above, the lower slit's leader brushed the upper slit's dot, and the layout was otherwise clear.
- **Inside the figure:** a label to several parts may now stand there too. Its leaders run from each part to the point of its box nearest their middle. This is where the double slit's label settled: right of the wall, level between the slits, a "<" to each.
- **Numbered:** each part gets a badge with the label's number ("badge", "badge1"), and the legend lists it once.

**4. A label on a point:** `"to"` is an anchor (`"rope.tip"`, as before) or a point `[x, y]` in scene units, with a "key".

- **A computed point:** the point may be computed, `{"$": "@rope.center + [-0.8, 1.8]"}`, since the names check refuses only expressions that may give a name. The arrivals hook now takes a label's "key" whatever its "to" is. Before, a computed "to" lost the label its own word.
- **Ownership:** the point belongs to no node, so nothing of the drawing is its own.
- **What it stands off:** the smallest drawing around the point (`figureAround`), or "around".
- **What it may cross:** a leader from inside a filled shape crosses its outline without a warning, as any leader may. From inside a loop of rope, the leader crosses the rope; the check says so and points to "open", which is right, since crossing it is meant.

**5. Steadiness and the check.**

- **Held still, as #189 laid out:** labels to several parts and to points are laid out once, at rest. Only their leaders' ends follow the parts, or the point, frame by frame. Tests show this under a clock for both.
- **The check reads each leader against its own part:**
  - The lint's `leadersOf` gives each line of a label's leader the part it runs to. A comb's spine and tail run to no part.
  - It names no crossing between leaders of one label.
  - `lintCalloutTargets` checks each part for being unseen.
  - `labelSides` reads a split leader by the end nearest the words, and skips dots "dot1", "dot2", ….
- **No false warnings** came up in the cases below, or in the sample.

**Errors that teach:**

- a list or a point without a "key": `a label to several parts has no one part to be keyed by, so give it a "key" of its own, for focus, pulse and a set to name it: {"to": ["w.a","w.b"], "text": "two slits", "key": "both"}`;
- a wrong key: `{"labels": {"embryon": {…}}} changes the item keyed "embryon", but no item of "labels" is keyed so (did you mean "embryo"?); its keys are "yolk", "embryo", "albumen". To put a new one in, {"labels": {"add": [{…}]}}`.

**Docs:**

- **The guide,** LABELING PARTS:
  - the merge by key, and the reveal pattern;
  - that any keyed list takes it;
  - one label for several parts, the fan and the comb;
  - a label on an anchor or a point, computed or not, with "open" for a leader that must cross the drawing around it.
- **Callouts' description** says the same in a line.
- **The manual's** set line adds `"props": {"labels": {"ears": {"show": 1}}} merges into one keyed item`. Nearby wording was tightened to pay for it, and the manual is 44,729 characters against its 45,000 (44,681 before).

**Pictures:** built as stories in a temporary home (VIZMODE_TTS=off), committed with `cli.ts beat`, drawn with `frame` and `film`, and looked at.

- **Four chambers,** every label written up front at `"show": 0`, then revealed by four sets at "atrium", "ventricle", "atrium#2" and "ventricle#2". Each fades in on its word; those already shown hold still (they stand on other sides). The end is clean.
- **Double slit:** a source, a wall with two slits, and a screen, with "two slits" to both.
  - The first try, above the wall, ran the lower slit's leader past the upper slit's dot. That is what `siblingDots` now counts.
  - It now stands right of the wall, level between the slits, its two leaders a "<". Nothing is warned.
  - The first version left "source" slid 0.6 below its part, with a bent leader, and "screen" a word space from "two slits" on one line, so the two read as one phrase. Both are fixed below, under "After review".
- **Truss:**
  - "diagonals" to four diagonals is a comb above, a tooth into each diagonal's middle. Its teeth cross the top chord, so the check warns and names "open". With `"open": "truss.chords"` the picture is clean, with "bottom chord" below.
  - With "top chord" labeled too, its label is set inside first (the "near" place), and the comb's spine is laid out after it and runs through its words. The check warns of it. Every other place for "top chord" crosses the spine, since its leader starts at the chord's middle, under the spine. Left as it is: the warning is true, and the fix is the author's ("at": "left", or "open").
- **Bowline,** "the loop" on a computed point in the middle of the loop, with `"open": "rope"`: its leader ends on the point, and nothing else is drawn there.

**Regression sample:** every committed beat of the 43 local sessions (238 beats, 10 sessions with Callouts), copied into a temporary home and drafted in place, on main and on the branch, with i194's `zz-layout.ts`. 2,410 node boxes compared: none moved or resized by more than 0.005, no node came or went, and no warning was added or removed.

**Tests:**

- **beat.test.ts, 8:**
  - the merge;
  - null fields and null entries;
  - a wrong key, and a whole "to" given as a key;
  - a value that is not fields;
  - an entry keyed "add", and a list edit beside it;
  - the dotted path;
  - Notes and a Sequence's messages;
  - an expression set whole.
- **callouts.test.ts, 11:**
  - the fan, its leaders meeting and clear of the wall;
  - the key errors;
  - the comb's square teeth;
  - a point inside a shape, no warnings;
  - an anchor;
  - a computed point under a clock, held still;
  - several parts under a clock, held still;
  - the reveal in the Player: it fades in on its word, and a label on its side slides along that side only;
  - a label on another side does not move;
  - an unseen part named;
  - numbered badges on each part.

**Checks:** pnpm build, check and lint are clean (each exits 0). The unit suite ran 3,462 tests: 3,461 passed, 1 was skipped, none failed. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

**After review (the lead), two fixes the double slit showed:**

- **Moves the search no longer needs are undone** (`backToward`, at the end of `resolve`). Each label off its first place tries that place again, then places nearer it along the side it took, and takes the first with which no label misleads more than it does now. "source" is back level with its part, its leader straight. The rule asked for "only if the total cost drops"; a return to a place costing the same as the move (here 0 and 0) is what removes the bent leader, so the test is that no label costs more, which also means nothing new crosses.
- **Labels set inside keep the em labels on one line keep** (`besides`, `APART`), from each other as well as from outside labels, which already gave way by it. A place that cannot hold it is not taken, and the search goes on to the next. "screen" now stands below "two slits", not a word space after it.
- **Test:** `host-local/test/callouts-layout.test.ts` draws the double slit with the real fonts (the scene suite's test shaper measures the words otherwise, and its layout never made the move). It fails on the commit before these fixes and passes after.
- **Pictures redrawn** (`r2-*.png`): the slits clean, with "source" straight; chambers, truss and bowline as before.
- **Regression sample, again:** the 238 beats drafted on main and the branch: 2,410 node boxes, none moved; no warning added or removed. And, finer, every Callouts label's words, leader and dot at each beat's end (651 of them): none moved.
- **Checks:** pnpm build, check and lint exit 0. The unit suite ran 3,463 tests: 3,460 passed, 1 skipped, and 2 in `cli.test.ts` were cancelled at its 120-second limit on the loaded machine; alone it passes 6 of 6.

## Readouts that say what changed (#179; 2026-12-11)

From the 13 agents' feedback of 2026-12-08 (2 of 13): every commit's readout repeated the whole scene, its params, its pronunciations and every node's line. #157 trimmed the fixed text; this trims the scene. Branch `issue-179-readout-diffs`, from 12c1dcf7 (with #194's layout-box readout).

**What a readout gives now:**

- **Whole:** a story's first commit, scene_get, scene_new and scene_open, as before (#157 still decides which of these give the fixed text in full).
- **What changed:** every later commit, replacement, committed draft (`{"commit": "d…"}`) and removal, against the story as the call found it (`Session.#found`, taken in the queue before the call runs):
  - nodes added, as whole lines, in draw order; nodes changed, as whole lines as they now read, so a line is never rebuilt from a diff; nodes removed, by id;
  - params, pronunciations, sources and pictures new or changed (as they now read) and removed (by name);
  - camera and focus lines that changed, and earlier scenes whose listing changed;
  - the scene opened, if one was: `scene "rows" after b2 (2 beats), new since before this call, in place of "main"; it carried top1, low1`;
  - then one line: `unchanged: 30 nodes, 2 params, 7 pronunciations; scene_get shows the whole`.
- **Never trimmed:** the session, story, poster, voice, category, audience, versions and drafts lines, the scene and library lines, the issues, what the viewer did, and any part that could not be read out (an unreadable node line is never counted as unchanged). The tool's own text (the commit's words, warnings, errors, notes, a draft's id and basis, the beats a replacement checked again) is outside the readout and unchanged. A draft's own answer has no readout (a verdict and a picture), so it has nothing to trim.

**Decisions:**

- **"Changed" is by the line as the readout gives it**, compared as text, at the story's end before and after. A node moved by another reads differently, so it is shown; a prop cut to 57 characters in the readout is compared as cut, since the readout never showed more. A derived param whose value moved is shown, as its line says the value.
- **A replacement** compares the story's end before and after, not the beat replaced: a change to b1 that b2 overrides lists nothing. The commit's words already name the later beats checked again (`b2 to b7 were checked again after it and still work`) and the story's span; the readout adds nothing to that.
- **Removals list what changed too.** The decision named commits, replacements and drafts; a removal is the same kind of call (a change to the story's end), so it follows the same rule. Removing the only beat gives the (empty) whole.
- **A scene opened names what it carried and what it took the place of.** A node that left with the scene is named once, under earlier scenes, and only counted where removals are: `nodes removed: the 24 that earlier scenes now list`, then `earlier scenes new or changed: main: gaul, tArverni, …`. Listing both put the same ids in one readout twice.
- **Earlier scenes are listed scene by scene,** each shown when its listing changed and counted otherwise, as nodes are. Before this, each new scene repeated every earlier one.
- **Where what changed is no shorter than the whole, the whole is given** (`snapshot()` builds both and takes the shorter, counting what the session's own lines save). This departs from the decision as given, on the evidence: with diffs always, 43 of 147 later commits in the replay below grew, by a median of 101 characters and at most 204, almost all beats that open a new scene or redraw nearly every node, where every line is listed anyway and the diff adds its section heads, the removed ids and the count. In those cases the whole says more (every node, not only what changed) for less. The model loses only the names of what was removed, which its own beat named.
- **How it is built:** the engine's readout job takes the story's end before (`ReadoutJob.against`: the folded scene and its library) and evaluates both ends, so hosted readouts get the same, from the isolate; the session's own lists (pronounced, pictures, sources) are diffed in the session, and their counts and saving travel with the job. A fold or a drawing of the before state that fails leaves the readout whole, the safe side.

**Measured** as #157 did, in characters (tokens estimated at 3.5 characters each, not counted, since that would need the API). The 43 local sessions were copied into a temporary home and each replayed into a new story beat by beat, the beat's library changes sent with it and the story's fields on b1. After each commit, its readout was recorded as it is now and as it was (the full readout on b1, #157's brief whole after). Beats today's checks reject stop their story's replay, so 181 commits of 34 stories were measured:

| commit readouts          | calls | before                 | after          | saved |
| ------------------------ | ----- | ---------------------- | -------------- | ----- |
| all                      | 181   | 416,741 (~119k tokens) | 342,252 (~98k) | 17.9% |
| later commits (b2 on)    | 147   | 322,493                | 248,004        | 23.1% |
| later, in the same scene | 73    | 174,367                | 106,700        | 38.8% |
| later, opening a scene   | 74    | 148,126                | 141,304        | 4.6%  |

Per later commit, the median saving is 139 characters (7.2%) and the mean 507; among the 104 given as what changed, the median is 350 (17.9%), at most 3,509. In the same scene, the median is 683 characters (36.7%). These early test stories open a new scene on half their beats; a story that builds one picture over many beats saves most. "How the 6502 works", the story #157 measured, went from 27,678 to 13,510 characters over its 7 commits (−51%): b2 from 4,530 to 1,260.

A second count covered every stored beat without checking any again: all 238 beats of the 43 sessions, opened as stored, each end's scene part read whole and against the beat before (`snapshot()` directly, without the session's lines). Later beats: 351,442 to 279,517 characters (−20.5%); in the same scene −37.8%, median per beat −27.8%; none grew.

scene_get is unchanged, so a conversation's whole share is smaller than the commit readouts'. No readout grew.

**Read, as a model would read them,** five diff readouts from five stories (6502 b4, Vercingetorix b5, hen to egg b8, paper crane b5, major scale b4). Each can be carried on from alone: every node a next beat would place against was either listed whole or unchanged since a readout the conversation already holds; changed values (the 6502's registers, the crane's fold step) read in full; the scene opened says what came with it. What a model cannot do from a diff alone is find the box of an unchanged node it has not seen in this conversation; the count line says where the whole is. Two:

```
session: replay-20261205-193755-69db
story: "How the 6502 works"
poster: b4's end, the latest beat's, until one is chosen
category: none; set "story": {"category"} to the one that fits, one of those scene_beat's "story" lists
scene "main" after b4 (4 beats)
library v0: none of its own · standard: 78 components, as listed before (scene_library lists them)
nodes added (in draw order):
  alu     Shape points:[[-1,0.6],[-0.3,0.6],[0,0.25],[0.3,0.6],[1,0.6],[0.5,-0.6],…7 items] closed:true color:"green" fill:"#1f3326" · origin at 2.6,-1.75 · box 1.6,-2.4..3.6,-1.1
  aluLbl  Text text:"ALU" size:0.36 weight:"bold" color:"green-light" · centered at 2.6,-1.85 · box 2.2,-2.1..3,-1.6
nodes changed, as they now read:
  regA     Box label:"$08" caption:"A" width:1.1 color:"yellow" · box -7.2,-1.4..-6.1,-0.3
  regPC    Box label:"$0604" caption:"PC" width:1.5 color:"orange" · box -1.8,-1.4..-0.3,-0.3
  m2       Box label:"69" caption:"$0602" width:0.98 color:"teal" · box -4.1,2.8..-3.1,4
  m4       Box label:"8D" caption:"$0604" width:0.98 color:"orange" · box -1.9,2.8..-0.9,4
  decoder  Box label:"ADC  immediate" width:2.6 color:"pink" · inside cpu at topRight offset 0,-0.7 · box 4.6,-1.8..7.2,-0.3
  abusVal  Text text:"$0604" size:0.36 weight:"bold" color:"orange" font:"mono" · left of abus gap 0.2 · box -5.3,1.5..-4.2,2
unchanged: 30 nodes; scene_get shows the whole
issues:
  warning: node "decoder": prop "label": its label "ADC  immediate" wraps to 2 lines in a width of 2.6; a width of 3.1 keeps it from wrapping
```

```
session: replay-20261205-202501-04ae
story: "Folding a paper crane"
poster: b5's end, the latest beat's, until one is chosen
category: none; set "story": {"category"} to the one that fits, one of those scene_beat's "story" lists
scene "main" after b5 (5 beats)
library v1: Crane #18ec0cf9 (461 lines) · standard: 78 components, as listed before (scene_library lists them)
params new or changed: k=13 (0..19, "fold")
nodes changed, as they now read:
  s3     Text text:"3  Kite creases" size:0.34 color:"gray-dark" weight:"regular" · box -7.3,1..-4.9,1.4
  s4     Text text:"4  Petal folds" size:0.34 color:"gold" weight:"semibold" · box -7.3,0.3..-5.2,0.7
  crane  Crane k:=k yaw:=yaw pitch:=pitch · at frame center offset 1.7,0.5 · box -2.5,-2.9..5.9,3.9 (drawn 0.5,-2.5..2.9,3.5)
unchanged: 6 nodes, 2 params; scene_get shows the whole
```

**Docs.** The manual's WORKFLOW line on scene_get now says it returns the whole scene, and "a change's readout, after the first beat, lists only what changed"; paid for by tightening two lines nearby (44,686 to 44,723 characters, under 45,000). scene_get's description says it reads the whole and that a change's readout lists only what it changed. scene_beat's description says nothing of the readout, so it is unchanged.

**Tests:** `host-local/test/readout-changes.test.ts` (7): the first commit whole and a later one's nodes added, changed (whole lines, equal to scene_get's) and removed, params and pronunciations new, changed and removed, the count, and scene_get whole; a node moved by another shown; a scene opened, what it carried and earlier scenes; an issue on an unchanged node and an unreadable node line given every time; a replacement compared at the story's end (hidden by a later beat, and shown); a committed draft and a removal; and the whole given where it is shorter. `readouts.test.ts`' later commit now pins `nodes added` and the count line. `mcp/test/worker.test.ts` sees a hosted later beat's readout, from the engine's isolate after the story's object was evicted, count its one unchanged node and leave its line to scene_get.

**Checks:** pnpm build, check and lint exit 0. The unit suite ran 3,471 tests: 3,468 passed, 1 was skipped, and 1 failed, `worker.test.ts`' "a story's confidence and its sources card outlast its object's eviction", which read the sources line from a later commit's readout; that line is now counted as unchanged there, so the test reads it from scene_get, and asserts the count. The cli suite's video export timed out under the suite's load and passed alone. `worker.test.ts` and `cli.test.ts` alone: 32 of 32. No test reached ElevenLabs or Anthropic.

## Params scoped to the scene that reads them, removal at the beat's end, and several params in one step (#178; 2026-12-11)

From 13 agents' feedback (5 of 13): params pile up across scenes (20 to 40 in a readout); removing one is checked at the beat's start; a carried node whose param was removed is undefined; and there is no way to set several params at once on a word, a short "over" tripping the warning. The issue's "params can't change beside checked" is gone with drafts (#209).

**Verified first, on main:** a beat with `"params": {"x": null}` that removes the node reading x was refused ("at the start of the beat: node "d": reads unknown param "x""), so the wrong one was the first case, not the reverse. Adding a reader after the removal was refused too, rightly, with the same evaluator message.

**A. A new scene drops the params nothing in it reads** (`paramsInUse`, beat.ts; `param-use.ts`).

- A beat that opens a scene drops every param that no carried node, no step of that beat and no derived param or integral's rate those read names. The beat's own declarations stay. A param that scrubs the story is the story's measure, not a scene's, and never drops.
- What reads a param is read generously, every identifier in a node's or step's strings (`namesIn`), so a Plot's formula `"k * x^2"` keeps k and x. The readout also keeps one the drawing reads after all (`frame.paramsRead`), for a component that reads a param by a name written in its own source.
- **The rule chosen for committed stories: a dropped param keeps its value.** `Scene.dropped` lists it, the readout leaves it out, and a later beat that declares it starts it afresh. A beat that reads one without declaring it takes it back as it stood. Neither alternative the brief offered held up:
  - "A param read later is not dropped" needs the fold of one beat to look at the beats after it. Appending a beat would then change how earlier ones fold.
  - "Only for beats committed after this ships" needs a version on every beat, and a second rule kept forever.
  - Four of the 43 local stories rely on carry: 12 params read undeclared in a later scene after the scene before dropped them (8049 b5, seven of them; 78ee b6; 2c1a b5, four). The values are kept, so these draw as before with no special case. Dropping cannot change any frame, by construction: no value changes, only what the author is shown.
- **The readout** lists only the scene's params. The scene line says `· dropped as it opened, read by nothing here: lr, unused (declare one to use it again)`, naming 6 and then "and N more".

**B. Removal goes as the beat ends** (`removeParams`). `null` keeps the param through the beat's steps and removes it from the scene the next beat starts from. The beat's steps may take its readers away first.

- At the end, a node still reading it is an error. One a step added is named with that step; one carried into the scene is named as carried. A derived param that reads it is an error too.
- "At the step that does it" is the beat's end, since params are declared by beat, not by step. Moving the removal earlier, to after the last reader goes, changes nothing anyone can see.
- A node called back by "carry" from an earlier scene that reads a param removed since is an error at the opening (`carriedReads`), naming the node and the declaration that brings the param back. On main that was the evaluator's bare "reads unknown param".
- The readers are read exactly (`paramsReadBy`: expressions, drag, click, orbit, "along", a control's "param"), so the check never refuses on a label that only spells a param's name. A formula string is left to the evaluator, which still refuses it.

**C. One animate step moves several params:** `{"animate": {"a": 1, "b": 0.5}, "at": "word", "ease": "snap"}`.

- The manual teaches params as moved by animate, never set, and an object of name to value reads like "params" in scene_frame and "versions", so it is the shape a model guesses. `{"set": {"params": …}}` would make set name something other than nodes.
- An instant change is "ease": "snap", which already exists and never warns. Without it, the params move together over the line.
- Each param moves as a step of its own with the same timing would (`paramMoves`, `moveOf`), so a node reading several eases as it would for one. The cue carries `params` in place of `param`.
- Each value is one number or true/false. A list, a point or "to" beside the object is refused, saying to give that param a step of its own.
- Errors that teach the shape:
  - the short-span warning now ends "to set it (them) at once on the word, with no motion, give it "ease": "snap" instead of "over"";
  - a `set` naming a param says an animate moves it;
  - a `set` given an object shows the several-params form.

**Docs.**

- The manual: null "removes it as the beat ends"; "A new scene drops the params nothing in it reads; declare one again to use it." replaces "Params last across scenes until removed."; and the animate line gains the several-params form. Two nearby sentences were tightened. It is 44,871 characters (44,734 before; budget 45,000).
- The detail is in the interaction guide's PARAMS and the motion guide's ANIMATING.

**Regression sample:** all 238 committed beats of the 43 local sessions, copied into a temporary home, on main and on the branch (scratch harness `replay.ts`, adapted from i194's `zz-layout.ts`).

- For each beat it recorded the end frame's marks hash, a 6-frame film's PNG hash, the params, and the draft-in-place result.
- All 238 end frames and all 238 films are identical. No error or warning was added or removed, and every beat drafts as before.
- Params per scene (the 117 scenes with any): mean 2.6 → 1.4, max 14 → 9. The largest falls: 13 → 1 (8049 "detector"), 9 → 2 (2c1a "pellet"), 14 → 4 (8049 "strain map"), 11 → 4 (bd62 "billboards").

**Tests:**

- scene/test/scoped-params.test.ts, 13: what a new scene keeps and drops, values kept, taken back on read or declaration; removal at the end with each kind of reader named; several params as one cue, equal to separate steps, and the errors.
- host-local/test/scoped-params.test.ts, 5: the readout and scene line, an undeclared read in a later scene drawing at the kept value, remove-then-null through a session, a snap of two params on a word with no warning and the short-span warning's advice, and two params easing together.
- core beat-shape.test.ts, 1: the several-params form passes the shape check, "to" beside it is refused, and a `set` given params shows the form.
- idioms.test.ts reads `cue.params`.

**Checks:** pnpm build, check and lint exit 0. The unit suite ran 3,502 tests: 3,500 passed, 1 skipped, and 1 failed, `mcp/test/import.test.ts`'s "limits attempts without the token", which touches nothing here; alone, its file passes 17 of 17. The shape test was added after that run; its file passes 25 of 25. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

## Connectors that meet what is drawn, and spread along a side they share (#180; 2026-12-11)

From the 13 agents' feedback of 2026-12-08 (3 of 13) and the issue's later comments: a Connector to a whole node ended by its bounds, not what it paints, so lines stopped short in empty space or started inside invisible room; a part's end should leave from the part; several connectors out of one side shared one point and channel, and their labels smeared together. Branch `issue-180-connectors`, from c8fcc394 (after #194 and #179).

**Ends touch ink** (`std.ts`' `endBox`, `outline.ts`' `inkBox`). A connector is now routed between the painted boxes of its ends, then cut back to their outlines as before:

- a whole node by what it paints (`inkOf`: no spill, nothing unseen, no halo), not its layout box. Placement still goes by the layout box (#194); only where lines meet changed;
- a keyed part ("cell.core") by its own painted shapes; a part a component declares over its drawing (a Code line across its panel, a Table row, a TeX term) keeps its declared box, since naming is its only purpose, unlike bounds, which hold room. `NodeInfo.elements` says which parts are keyed elements;
- text by its line box: each letter now carries its advance (`ShapedGlyph.cell`, `Mark.cell`) beside its line's descent and ascent (`slot`), so `InkMark.line` is the letter's cell. A Text node's ends are exactly its layout box, as before (pinned). The first cut used the letters' outlines across, which moved connectors to Text nodes by up to 0.04 and set the arrows of "· · ·" against its dots;
- the gap (0.1) is unchanged.

**Routes avoid ink.** With ends as painted boxes, a route around its own ends, and the boxes in `"around"`, go by drawings: a route runs through a node's empty room but not its drawing. The automatic detour already tested crossings against painted marks.

**Parts.** A part's end already left from the part (partSide, from components-round2). One defect remained: a part whose middle was level with the edge of the other end's box (a board's io chip beside the top of another board's cpu) took an L whose last leg had no length, so its head folded to a point and the line grazed the disc. `sideways` now runs straight across in the band the two share, or nearly level, where the other's side is nearest.

**Spread shared sides** (`spread.ts`). Connectors whose routes leave or enter one side of the same end (node or part) square to it are a group. Order: a route that runs out and turns one way goes nearer the far end of the side the further out it turns (each turn passes outside the earlier ones), straight runs in the middle by where they arrive, ties by id so every connector of the group, and both ends of a pair, agree. Each moves its first run along the side; the next run stretches to meet it; a straight run slides whole while the far side takes it, else jogs 0.4 out. Labels: a connector in a group whose label comes within an em (its labelSize) of another member's line tries the other side of that run, then its other runs (3 em or longer), longest first, and keeps the middle if none clears; the lint still speaks then.

- **Kept where already apart (a refinement of "spread evenly", on evidence).** When every route on a side already leaves from its own place, at least 0.3 from the next and in that order, nothing moves. A tall box with straight runs to two boxes, at the middles of the bands it shares with each, is drawn right; spread evenly they jogged. Otherwise the side is shared out evenly, each at the middle of its share.
- **Slanted routes keep their point (a limit I set, on evidence).** "Rays" drawn with `"route": "straight"` into one Dot ("Why people join cults", 20261205-215206-2507 b3: four into "a person", three dashed out, three red from "the group") converge on purpose and share no channel. Spread, the four were set across the Dot's label, two pointing at its words. Only routes square to the side join a group.
- **Peers** (`Component.peers`, `ctx.peers()`): the nodes of the same component that name a node this one names, props as written; the node comes after every node they name, unless that would close a loop (as `neighbors` does). A connector works out its peers' routes in its own view, warnings silenced, routing props only. A peer's spread at its far end, if that end is not one of this connector's, is not seen by its label check.
- One alone is unchanged, and so is a group's route when nothing in it moves (not even tidied).

**The lint.** `lintChannels`' test scene (two elbows out of one side) is now drawn apart, so its test uses two connectors out of one anchor point, which still share a channel and are still warned of.

**Measured.** `~/.vizmode/sessions` copied into a temporary home; every committed beat of the 43 sessions evaluated at its end (each Connector's from, to, mid, drawn route and label box, every other node's box) and drafted in place (warnings, errors) on c8fcc394 and on the branch. The 21 sessions with Connectors hold 122 beats and 149 connectors (153 at beat ends); the branch run covered those, as no other node can change. 4 connectors changed, none by more than 0.36; no warning or error was added or removed; one node moved, by 0.018:

- "nuclear winter" (346e b3) c2 0.35 and c3 0.10: the arrows between Icons now leave the leaf's outline and meet the paw, where they started 0.3 off the leaf in its icon's room. A fix.
- the hosted service map (af49 b1) in_site 0.17: the arrow up from "browsers" now starts at the people icon, not 0.17 above it. A fix.
- "Copies and licenses" (980b b3) fork 0.018, and "trust" placed below it: the Poster draws its title 0.52 past its bounds (warned of before and after), so its painted box sits a little differently. Not visible.
- No committed story has two square routes on one side of a node, so no committed connector spread. The first branch run, before slanted routes were left out, spread 2507's eight rays (above); judged a regression and fixed.

Evaluation time per beat end, three busiest connector sessions, 20 rounds: 17.4, 23.5, 13.8 ms against 17.0, 27.6, 12.9 on main (noise; peers' routes are a few more routeBetween calls).

**Cases drawn** with the CLI in a temporary home (VIZMODE_TTS=off), main against branch, in the session scratchpad `i180/`: `padded-*` (a disc high in padded bounds, an open roof, a word in padded bounds: the lines now meet each), `parts-*` (io to cpu, with its head), `fan3-*` (four out of one side: one point and channel with labels "login cart profile charge" run together, against four nested routes with labels clear), `pair-*` (a request and its reply drawn on one line, against two), `grow-*-film` (a second connector added at a word; the first slides over as it draws), `fan-*`, `fan2-*` (unchanged: already apart), and the committed beats `2507-b3`, `346e-b3`, `af49-b1`, `980b-b3`.

**Docs.** The diagrams guide's CONNECTING says a connector goes by what each node draws, meets a word at its line, leaves from a named part, and that connectors on one side spread with labels kept off the other lines ("Fan out from one node freely"); THE BOX A NODE IS PLACED BY no longer says a Connector's route goes by the layout box. Connector's description says so in a sentence after its first, which the manual quotes alone; the manual is unchanged. `bounds()`'s doc says lines meet what is drawn.

**Tests:** `scene/test/connector-ends.test.ts` (17): a padded disc met at its outline from either end; a word met at its line; the Sun's disc; a Text met at its line box exactly; a keyed part met at what it paints, not an unseen ring; the level part with its head; a route through empty room and "around" by the drawing; four out of one side, each at its quarter, none crossing, labels an em off the other lines; each alone at the middle; four into one side; places already apart kept; a peer whose end is placed in a later layer; slanted rays unchanged; a request and its reply side by side; and `slotsOn`'s order, kept places and lone route. Eight of the fourteen that draw a scene fail on main; the others pin what main already did and must keep (the Sun's disc, a Text's line box, the unseen ring, one alone, places apart, slanted rays). `own-collisions.test.ts`' channel test now uses one anchor point.

## Renders kept while what they read holds, a budget for the frame, and a raster's own colors (#199; 2026-12-11)

From two hosted reports: "Double Slit" (…f8df1dc5, …329bb46e), a 9,600-cell field computed in a component's render every frame, stair-stepped, its troughs invisible for want of a dark-centered map; and "bridge truss" (…853709e8), a 26 by 26 solve in every render. Branch `issue-199-frame-cost`, from 69c19372.

Both were rebuilt as stories in a temporary home:

- `SlitField`: 120 by 80 cells from two slits' waves. In the first beat an animate carries the slit gap and a clock moves a dot beside the field; in the second, the field's phase reads the clock.
- a standard Raster ripple of 120 by 80 cells under a clock;
- `Truss`: 13 joints and a 26 by 26 stiffness solve, the load carried by an animate, then swung by a clock.

**Where the time went (main, an Apple M1 Max).** Played as the viewer plays them, sampled at 30 frames a second, up to 20 s a chapter:

- the 43 local stories: 6.2 ms a frame, 3.2 ms of it in renders, 24.5 renders a frame (the player draws each moment twice, the changes done and the changes in flight);
- the slit: 52.6 ms a frame, 50.8 in renders: SlitField at 25 ms a render, twice a frame;
- the ripple: 7.0 ms, 6.2 in renders; the truss: 2.6 ms, 1.3 in renders (0.67 ms a solve).

The truss is not the problem: its solve is about 7,500 loop steps of plain sums, about a millisecond on a phone. The field is.

**1. A render runs again only when what it reads changes** (`scene/src/memo.ts`).

- **What is kept.** Results are kept by component, then by node and props (JSON, with -0, the infinities and undefined written out), with what the render read through its context, in order: each param (and `in` and the key list), the zoom, `between`, a layout's `arrangement`, `space`, a param's declaration, its placement, another node's box, its neighbors' ids, a picture's size. Each is recorded once a render, however often a loop reads it.
- **How a kept result is taken.** The next render with the same props asks the frame's context for each read again, and takes the kept drawing when all match. Asking through the frame's own context keeps the frame the same: the params are marked read, the zoom and placement are measured so the second pass still runs, and the render's warnings are given again. The asking stops at the first read that differs, so nothing is marked read that the render would not have read.
- **Never kept:** a render that reads another node's drawing (`shapeOf`, `inkOf`: Callouts, Connector's clear way), makes steady choices (`steady`), or measured text before its font loaded.
- **Nested renders.** A render that measures a drawing with components in it renders them inside its own, and what they read counts as its read. Components a drawing uses (`use()`) are kept the same way.
- **Sets.** A set blends props, so each moment of it has new props and renders afresh.
- **Limits:** 4 results per props; 1,024 props and a million raster cells per component, the least recently used dropped. Scoped by shaper.
- **Rasters downstream.** A raster's PNG and its mean color are kept by its colors (`png.ts`, `flatten.ts`), which a kept render hands on unchanged. The viewer no longer encodes every raster again each frame.
- Two tests whose components record what each render saw (`zoom.test.ts`, `celestial.test.ts`) turn keeping off (`keepRenders(false)`): they test the two passes, not the keeping.

**Measured after** (same sampling; the cases run back to back in one process):

- the slit: 52.6 → 12.9 ms a frame (renders 50.8 → 11.7; 3.9 → 1.5 renders a frame). The first beat draws the field only while the animate moves the slits; the second, once a frame instead of twice.
- the ripple: 7.0 → 6.5; the truss: 2.6 → 1.3 (renders 1.34 → 0.34).
- the 43 local stories in one process: 6.2 → 5.2 ms a frame, renders 3.2 → 1.8 ms, 24.5 → 1.9 renders a frame. A story's own time in that run swung with what ran before it in the same heap: "How the 6502 works" took 9.6 ms on main and 16.7 on the branch there, but 16.0 and 5.7 each alone.
- So each story was played again in a process of its own, main then branch, alternating, up to 15 s a chapter: 4.6 → 3.6 ms a frame, renders 2.3 → 1.5 ms, 22.7 → 1.7 renders a frame. The median story went 1.67 → 1.25 ms, and the median story's own ratio was 0.83. Five of 43 came out over 5% slower, the most "Vercingetorix" (7.1 → 8.6), whose cost is Scatter, which reads another node's paint and is never kept; the others are under 2.2 ms a frame, within the run's noise.
- Callouts, which reads what it labels, keeps its cost: "Anatomy of a cell" is still the slowest, 41 ms a frame, 26 ms of it Callouts.

**Identity.** All 238 committed beats of the 43 local sessions, and the 5 beats of the rebuilt cases, were replayed in temporary homes with the #178 harness: end frame marks hashed, a 6-frame film's PNG hashed, the beat drafted in place.

- Main against the branch: 238 of 238 end frames and 238 of 238 films identical; the cases 5 of 5 and 5 of 5. After the clear-zero "diverging" below, the 238 were replayed again against the branch base, 69c19372, and are still identical; of the cases, the two beats drawn with "diverging" change, as intended.
- The branch keeping renders against the branch keeping none (`MEMO=off`): identical in every end frame, film and draft.
- Drafts on the branch add only the new warning, on 4 beats of "8049" (Spacetime, StrainMap) and on the cases. Nothing else changed.
- The viewer, the check, the export and the hosted engine all render through `renderNode` and `renderComponent`, so all keep alike. The app e2e plays in a real browser.

**2. The check warns of renders too costly to run every frame** (`core/src/frame-cost.ts`, called from `validateStates`).

- **What runs every frame:** a node whose render reads a clock, a param that integrates a rate, or a param the beat animates (while it does), through its props' expressions or `ctx.params`. That is its own render, and those of the components its drawing uses.
- **Counted, not timed.** The hosted check runs on Workers, whose clocks stand still while code runs (guard.ts), so a timed render there is 0 ms. A median of timed renders on a busy computer is slower than on an idle one, so a component near the line would warn on one and not the other. The calibration showed it: the same renders took twice as long while another session's job ran. A count is the same everywhere.
- **What is counted** (`memo.ts`'s `Work`):
  - the loop iterations and calls of a component's own code (`loopsSpent`, the guard's budget, read before and after);
  - the raster cells it colors;
  - the size of the drawing it returns, in numbers (text counts one per 8 letters).
- **Rates.** Fitted to the renders of 19 components of the local stories and the cases, each the median of 15 runs, alone, the field caches defeated: 100 ns a step, 180 ns a cell, 80 ns a number on the M1 Max.
- **Accuracy.** A count cannot see what a step does, so it is right within a factor of about 3 either way:
  - SlitField's steps do much arithmetic (0.7 µs each): 7.0 ms measured against 2.7 modeled;
  - the truss's are plain sums (0.03 µs): 0.24 against 0.77;
  - StrainMap's 74,531 numbers: 6.0 against 6.2;
  - the ripple: 1.7 against 1.7.
- **The phone:** times 4, Lighthouse's CPU slowdown for a mid-tier phone.
- **The budget: 4 ms of a phone's frame** for the renders a frame runs again, between them.
- **Never measured on a device; replaced** (2026-12-17). Neither the factor of 4 nor the 4 ms was measured on a phone:
  - the rates were timed on the M1 Max;
  - the 4 is Lighthouse's convention for a mid-tier phone, not a device;
  - the 4 ms is a share of the frame that was chosen, not found.

  Recent phones run JavaScript about as fast as the M1, and no stutter on a real device was ever measured. The warning told models to simplify stories that would play fine, and speed work against the budget took plans apart for nothing. So until real devices are measured, the check warns only where stutter is certain:
  - there is no slowdown factor, and the time is the fitted rates' own (frame-cost.ts's `renderMs`);
  - it warns only when a frame's renders alone take longer than a whole frame at 60 fps (`RENDER_BUDGET_MS`, 16.7 ms), and then of each node taking a quarter of that or more;
  - the warning claims no phone: `…, and each render takes about 24 ms (…), longer than a whole frame at 60 frames a second, so playback stutters; …`.

  The guides lost their phone figures: the field's 0.7 µs a cell and 7 ms for 120 by 80, UnitChart's 1,500 dots, and the components guide's 4 ms. The report's 120-by-80 slit field (about 3 ms at the rates) and a globe with rivers and a grid (1.4 ms) no longer warn. Every test that held a plan to the 12,500 numbers the old budget left a frame is removed. A frame at 60 fps is 16.7 ms. The rest of the evaluation takes 1.1 ms on the M1 Max in the median local story and 2.1 at the 75th percentile (the alternating run), so 4.5 and 8.5 ms on the phone, and drawing and the browser take most of the remainder.

- **The warning.** Once the total is over, one warning per node taking a quarter of the budget or more, from the frame (state or end) where the renders cost most. It names the node, the component, what it reads that makes it render again (a clock, or a param while an animate carries it), its cost on a phone, what was counted, the budget, and what to cut, by which count is large:
  - `node "field": SlitField renders again every frame because it reads the clock "t", and each render takes about 11 ms on a mid phone (9,681 steps of its code, 9,600 raster cells), past the 4.0 ms a frame leaves for renders at 60 frames a second, so playback stutters; sample fewer cells (a smooth field needs about 6 across its finest ripple, so show fewer ripples or a smaller field), or give what changes every frame a node of its own, so the rest is drawn once`
- **On the local stories** it warns of 4 beats of one story, the relativity one ("8049"): Spacetime (10 ms modeled, about 19 measured) while an animate turns the view, and StrainMap (about 25 either way). Nothing else. A first fit at 100 ns a number also warned of the eggs' pan (4.3 ms modeled), though all of its story's renders together took 0.8 ms a frame on main, under 3.2 on a phone; the fitted 80 ns leaves it at 3.4, under.

**3. Raster colors** (`colormaps.ts`, `raster.ts`).

- **"diverging": zero is clear, and size is opacity.** The first answer was a second map, "diverging-dark", black at zero. On the light theme's white page that is a black slab; the old "diverging", light gray at zero, was the same mistake mirrored, washed out on the dark page. What replaced both follows from what zero means: nothing here, so it shows whatever is beneath, the page in either theme or a panel the author places. "diverging-dark" is gone (it never shipped).
  - **Hue says the sign**: blue below zero, orange above, the hues of #3b6fd1 and #f59a3c.
  - **The ends**, #4178e1 and #c36100: the lightness in each hue (Oklab L 0.59 and 0.60) whose WCAG contrast is the same against both pages, the dark #191919 and the white #ffffff, 4.2:1 on each, which is the most a color can have against both at once. Chroma is capped at 0.17, since at the gamut's edge the orange turns red. With equal contrast on both pages, neither theme restates them: they stay true colors.
  - **The opacity curve.** Composited in sRGB over a page, as browsers and resvg do, a cell's distance from the page in Oklab, as a share of the end's, should equal the value's share of the range. The ideal opacity for that differs a little by page and end; one power, opacity = size^1.05, is within 1.9% of even on both pages for both ends, and a straight line within 3.1%. It can be one curve for both themes. Opacity is rounded down to 8 bits, so the two middle entries are clear, and the ends are whole.
- **"colors"**: an author's stops. `[[-1, "#3b6fd1"], [0, "transparent"], [1, "#ffb347"]]` puts each color at its value, whatever the range; plain colors spread over the range, as gradient stops do. "transparent", or a color with alpha (#rrggbbaa, rgba()), fades. Stops mix in Oklab with their opacities premultiplied, so a color fading to clear keeps its hue and lightness instead of passing through black. Each stop is exact at the table entry its own value reads, so a clear zero is clear. Mixed forms, falling values and unknown colors are errors naming the prop. The `raster()` helper takes them too.
- **Colorbar** takes the same `colors`. With stops at values it needs no range and spans theirs; a range shows only the part it reaches. A clear middle shows the page within the bar's hairline frame, which it already had, so the bar's extent reads in both themes; no other border was needed.
- **The mechanism** needed nothing theme-aware: the raster's PNG carries the alpha (a palette with tRNS, or RGBA past 256 colors), and every renderer, the viewer's SVG in Chromium and WebKit, resvg for the check's pictures, posters, export video and the hosted engine, composites a straight-alpha PNG over what lies beneath in sRGB. The PNG and mean-color caches (#199) are keyed by the colors, which are the same in both themes, so the themes share them without colliding. The mean color is weighted by alpha and carries the mean opacity, as it did for clear cells; a check that reads what lies under text now sees a mostly clear field as mostly clear, which is what it is.
- **Things beneath show through near zero, by design.** The math guide says so, with the remedy: a filled Box placed behind the field.
- **Surface and Points** have a "diverging" of their own, blue through white to red, for wireframe lines and dots. It has not the same problem: those are not trueColor, so the light theme restates white to ink, and a line at zero must stay visible, or the mesh loses its shape there. Left as it is.
- **Local stories using "diverging":** none of the 43 (a search of their session files, libraries included), so none changes. Of the rebuilt cases, the slit's second beat and the ripple use it.
- **The stair-steps** were crisp cells: a field computed in a component and drawn with `raster()` is crisp by default, as Raster's "values" is. The default stays. A formula is smooth and numbers given are crisp, since numbers given are as often things (a matrix's entries, a board's squares) as samples, and blending a matrix would invent values between its entries. The guide now says to pass `smooth: true` for a sampled field.
- **Resolution, measured.** The two-slit field, smooth, black at zero, was drawn at 120, 102, 85, 68 and 40 cells across its 17 ripples: 7 and 6 cells a ripple are clean, 5 shows a faint beat, 4 a plain moiré, and 2.3 false patterns everywhere. So the guide says about 6 cells across the finest ripple, and that a field under a clock should show few ripples or be small.

**4. Docs.**

- The components guide: HOW OFTEN RENDER RUNS (once per change of what it reads; draw from props and ctx alone; the heavy part off the clock; the 4 ms budget; a cell's cost; smooth or crisp). The `raster()` line names `colors`. 24,725 characters (budget 25,000).
- The math guide: the colormaps, the clear zero and the panel behind, `colors` with "transparent", and RESOLUTION AND COST. 21,127 characters.
- Raster's and Colorbar's own descriptions. The manual is untouched by hand (44,909 characters).

**Pictures** (scratchpad i199, 1600 wide, `cli.ts frame`, VIZMODE_TTS=off, a temporary home):

- the first round, dark theme: the two-slit wave before (main: "diverging", crisp: a light zero and blocky crests) and after (black at zero, smooth); the report's own stops; an 8 by 8 attention matrix drawn crisp; the grid comparison above.
- the final map, both themes side by side (`both/*-pair.png`): the two-slit wave with a Colorbar, before (main) and after; the same over a panel the author placed; custom stops with "transparent"; and the rebuilt ripple, before and after. After, the light theme reads as a field on the page, and the dark theme's zero is the dark page instead of a light gray.

**Tests:**

- scene/test/memo.test.ts, 10: a render runs again only when a param it reads changes; props reading a clock render every frame; kept and fresh frames identical, warnings and reads included; warnings and reads given again; a set renders at each point; a component the drawing uses renders when its own param moves, and the one measuring it too; a render reading another node's drawing runs every time; the zoom asked again; costs counted, kept or not; none gathered for a frame only shown.
- scene/test/raster.test.ts, 8 more: "diverging" clear at zero, whole at its ends, blue below and orange above; its contrast with each theme's page even with the value within 3% (the curve's 1.9% and 8-bit opacity's under 0.5%), and both ends 4.0 to 4.4:1 against both pages; a stop fading to clear premultiplied, with a clear zero; stops at values and plain, and their errors; a signed field by stops; a bad "colors" named; `raster()` with colors; a Colorbar following stops, with and without a range; a diverging bar over a one-sided range, clear at zero and framed.
- host-local/test/frame-cost.test.ts, 6: the slit field under a clock warned of, with what it reads, costs and the advice; off the clock beside a dot on it, silent; the same on every run; a standard Raster weighed by its cells, 120 by 80 warned of and 48 by 32 not; an animate's param counted while it moves; the truss swung by a clock, silent.

**Also:** text measured before a failed font was tried again is measured afresh after: `Shaper.retried` counts the tries, and a kept render is taken only under the count it was made in.

**Checks:** pnpm build, check and lint exit 0. The unit suite ran 3,532 tests in the first round: 3,530 passed, 1 skipped, and 1 failed, `viewer/test/mcp-source.test.ts`'s "one that fails holds none after it", a timing test of the in-chat view's events that touches nothing here; alone, its file passed 6 of 6 three times running. After the clear-zero map, it ran 3,533: 3,532 passed and 1 skipped. The app e2e passed 30 of 30 both times, in Playwright's Chromium. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

**Left open:**

- Callouts and Connector read other nodes' drawings and are never kept. Callouts is the largest render cost left in the local stories.
- The count's factor of 3. Weighting each loop step by the size of its body in the instrumenter would narrow it, but stored compiled code would need compiling again.
- Surface and Points have colormaps of their own ("height", "diverging", "viridis") and take no stops.
- A field under a clock in the standard Raster is sampled through the expression compiler at about 0.18 µs a cell here. A faster sampler would raise what a clock can move.

## A story's data, which components import (#200; 2026-12-11)

From "Plate tectonics" (…5cde7e74): about 20 KB of generated coordinates pasted into a component's source, twice, JSON-escaped, where one quoting slip costs a full resend. Branch `issue-200-data`, from f7dfa69c. The decisions were the maintainer's brief; what follows is how they were met, and the one choice of representation the brief left open.

**The shape (as decided).** No new tool. A beat sends data beside "library": `"data": {"coasts": <any JSON>}`, or locally `{"coasts": {"file": "/abs/coasts.json"}}`, read by the host as a picture file is (`host-local/src/data-files.ts`: absolute paths or file:/// only, a regular file, the size checked before reading, UTF-8, errors in words that never quote the file); hosted, a path is refused, asking for the JSON. `null` removes it. A component imports it, `import coasts from "data:coasts"`, as deep-frozen JSON. Names are a word or a few joined by dashes, as an import gives them (`DATA_NAME`).

**Representation: data is a library entry whose source is its key (my choice, on evidence).** The session's machinery for components (versions, replacements, `"from": "start"`, the upgrade of earlier beats that would look the same, drafts' own libraries, carried entries, the notes that name the earlier beats a change would reach) is generic over library entries with string sources. So "data" is taken in first (`Session#takeData`, before drafts, commits and patches are resolved) and becomes library entries `"data:coasts": "data-<sha256 20 hex>.json"`; every rule then holds by construction, as the brief asked ("by the same rules as library versions"): sent again, a new version from that beat on, the beats before keep theirs, and the answer says which would look different, `Coast, through its import of data:coasts, changes in b2, and b1 would look different…` (scene's `moduleImports` now reads `require("data:…")`, so a data change reaches its importers as a module change does). The alternative, a separate `data` field on library versions, would have needed each of those paths taught again.

**Stored by content, never by reference (as decided).** The JSON (normalized by `JSON.stringify`, so a file's spacing does not make a second copy) goes into the picture store under its digest; the record, beats and versions hold only the key, so the same data sent twice, or under two names, is stored once (tested: one asset file). Hosted, the key goes through `storeOf`'s `putAsset`/`getAsset`, held by the story, and `MediaSql.recordKeys` names it, so the story's asset index and deletion know it. A missing asset is said at the beat ("the story's store no longer holds it; send it again"), never a broken state.

**Where it runs, it is a module (data.ts's `runnable`).** The session keeps each key's JSON in memory (read when it opens, and as it takes data in). Wherever a version leaves for code to run, its data entries become `module.exports = { __esModule: true, default: JSON.parse("…") }`: the engine's jobs (`#jobLibraries`, the load check), every message and state a viewer gets (`Session.served`, `servedLibraries`; host-local's server and in-chat state, the hosted `viewerState`), the exported page (`storyBundle`), and the content a site's player, review and posters read (`storyContent` with `session.dataJson`; `publicContent` reads the keys from R2 for a revision kept before contents were). So no transport learned anything new: every host already runs compiled modules, and the linker (`scene/link.ts`) loads a data module only when imported, freezes it, and refuses an import of a name the story lacks, `library Rivers: imports "data:rivers", but the story holds no data "rivers" (the story's data: coasts); send it in the beat's "data": {"rivers": …}, or import one it holds`. JSON.parse runs under sval too (checked), so the in-chat view needs nothing. The hosted engine's module path for "data:coasts" is `data.coasts.cjs` (a colon is no path). A key where JSON belongs is named as VizMode's fault.

- Not deduplicated across versions in a viewer's state: each version that holds data carries its JSON, as each carries its components' code today. The exported page and the site's content carry only the versions beats render with. Left as is; a per-state table of JSON by key would cut it if stories with large data and many versions appear.

**Limits (as decided).** The picture store's: 8 MB as JSON (`MAX_DATA_BYTES = MAX_IMAGE_BYTES`), said in the error. Inline data also meets the 256 KB arguments cap of every call; past it, `boundArguments` now says, when most of the call is "data", to give a file where the server is on the person's computer or send less. Data is not metered as pictures are: it arrives inside a beat's arguments, bounded by that cap, as a component's source does.

**Drafts.** `"data"` beside a draft's id joins its own, as "library" does (taken in before `#revised` merges libraries), and the draft holds the key, its JSON stored, until it commits; a draft read back after a restart reads its data from the store.

**Readouts.** A list of the story's own, beside pictures: `data (import "data:<name>"): coasts 21.4 KB #a1b2c3`, with what changed under #179's rules (`data new or changed: …`, counted as "data sets" when unchanged). The library line leaves data out. `versions:` says a beat holds older data, as for a component. scene_library: `own  Coast: … · imports data: coasts 21.4 KB #a1b2c3`, a `data  coasts  (import from "data:coasts")` line, and, with a name, `Coast imports data: …` above its source; never the JSON. scene_get of a beat says its data is apart, as its components are. The CLI's `vizmode library data:coasts` prints the JSON.

**Carried and forked.** `carryLibrary` follows `from "data:…"` imports, so a carried component brings its data by key; locally `Session.carry` copies the asset from the other story's store (hosted, R2 is one space of keys). A fork's `transferKeys` include data keys, so a local fork downloads them with the audio and pictures.

**The manual** names `"data"` in the BEAT format, paid for by tightening the library line ("a module of code components share" to "a shared module", its guide pointer moved to the data line): 44,908 to 44,986 of 45,000. The components guide gains a DATA section (23,886 to 24,728 of 25,000), and its Rules say components import "vizmode", their own modules and "data:name". scene_beat's schema describes `data` in one sentence; its description is unchanged.

**Measured** (`node packages/host-local/test/with-temp.ts packages/host-local/e2e/data-bench.ts`): six coastlines, 1,320 points, 19,175 characters as JSON, drawn by one component, each way committed in a local session; characters of scene_beat's arguments as the model writes them:

|                       | first beat | fix to the drawing, whole source | fix as edits |
| --------------------- | ---------: | -------------------------------: | -----------: |
| inline in the source  |     19,949 |                           19,866 |          103 |
| as data, sent as JSON |     19,973 |                              696 |          103 |
| as data, from a file  |        920 |                              696 |          103 |

The saving is in the fix: a model that resends the component whole (as "Plate tectonics" did) sends 696 characters instead of 19,866, 96% less, and nothing it sends can break the data. Sent as JSON, the first beat costs the same either way (the coordinates are numbers, so escaping adds almost nothing here; strings would add more inline). From a file, the data never passes through the model: 920 characters. A fix by edits costs the same both ways, but an edit's "old" must be unique in a source that is 97% numbers.

**Tests.** `host-local/test/data.test.ts` (10): stored by content and once, imported, read back after reopening; replaced from a beat on with the note, each beat drawing its own, the served versions each with its JSON, and `"from": "start"`; a replacement keeping its data and data beside "replace"; null refused while imported, a name never held, an import of a missing name, removal once nothing imports it; refused in "library", a bad name, a non-object, past 8 MB; drafts (joins, commits, survives a reopen); a file (spaced JSON stored normalized, not JSON said without its text, missing, relative, a folder) and its refusal where no files are read; the exported bundle, content, a viewer's linker, video frames, a fork's keys, a carried component bringing its asset; over MCP, the readout, scene_library, scene_get's note and the arguments cap's advice. `scene/test/link.test.ts` (+3): frozen data, loaded once and only when imported, the missing-import message, a key in place of JSON. `mcp/test/data.test.ts` (2, workerd, captions only behind the network guard): stored, held in the story's asset index, imported in the engine isolate, served to the viewer as JSON per version, replaced from a beat on, exported, shared content carrying it; drafts, a missing import, null while imported, and a path refused. In real browsers: `app.e2e.ts` draws a data component in the in-chat view, interpreted, with the third island of b2's data; `export.e2e.ts` plays a data story from disk with no request.

**Checks:** pnpm build, check and lint exit 0. `pnpm test`: 3,548 tests, 3,547 passed, 1 skipped, none failed (an earlier full run's one failure, voice-gate's "starts from the configured limit", passed 6 of 6 alone). The host-local e2e: 95 of 95. The hosted e2e: 65 of 65. A first hosted run failed the unvoiced view's axe check (color contrast of the sheet's link, dark, WebKit), twice, including once alone. The base commit, rebuilt, passed it three times, and this branch, rebuilt, twice and then in a whole run, so it was a stale build or the machine's state, not this change. No test reached ElevenLabs or Anthropic.

**Follow-up before merge (the coordinator's).** Rebased onto ef453285.

- **The scripts that read stories from disk** now work on stories with data. `mcp/scripts/stories.ts`' `copyStories` copies each story's data assets with its record, and `runnableVersions` gives its versions as a session hands them on (`servedFromStore`). `parity.ts` and `measure.ts` give their engines those versions' code: `allVersions`, `runStory` (`session.served`), and the compile phase's Sucrase twin, which copies the data too and no longer counts data as components. `export-memory.ts` puts the data's keys in the bucket with the narration and pictures. `mcp/scripts/data-story.ts` writes a story of two beats whose versions hold different data, for the scripts to run on. Each was run on it (VIZMODE_HOME a scratch home):
  - `parity.ts --only data-story`: b1 and b2 validate, SVG and PNG all the same; folded scene and readout the same both ways;
  - `measure.ts --only data-story --phases compile,budget`: 2 components compiled by Sucrase, 0 failed, end frames 2 identical to esbuild's; budget validate 2 ms, frame 1 ms, film of 24 27 ms. The stories and combined phases are fixed to the four HEAVY ids and go through the same `allVersions` and `runStory`;
  - `export-memory.ts --only data-story`: the page served 200 (7.5 MB), first and again. A story whose data is missing does not load, so its export would fail.
- **Carrying on the hosted service** has its test (`mcp/test/data.test.ts`, the third): scene_new with `"library": ["Coast"]` from the story with data says `1 component and 1 data set … Coast, with data "coasts", which it uses`, its components line names Coast alone, and the new story's first beat draws the islands from the same key, which the new story's asset index holds.

After the follow-up, on ef453285: build, check and lint exit 0; `pnpm test` 3,557 tests, 3,556 passed, 1 skipped, none failed; the hosted e2e 65 of 65.

**Left:** a viewer's state carries each version's JSON again (above).

## Circuit: schematics wired by terminal, and current as charges moving round (#201; 2026-12-11)

The issue: a circuit story needed a long component of its own, mostly path math ("From flashlight to transistor switch": 168 lines for a battery, bulb, switch, NPN transistor and resistor, with dots flowing round the loop and masked by hand). Branch `issue-201-circuit`, from 8b9278be.

**Three subjects** (PLAN.md, "What belongs in the standard library"): a schematic is a form a whole field draws, like a map or a keyboard, and serves at least school physics (a battery, switch and lamp; series and parallel; meters), electronics (a voltage divider, a capacitor charging through a resistor, a transistor as a switch) and digital logic (a gate built from transistors). All five were built and drawn (below).

**The prop shape, chosen so a first try is right.** The author places parts and names the terminals each wire joins; the component finds the wires' routes. A model then writes what it knows (which part, where, joined to what) and never computes a corner.

- **A part** is `{"name", "kind", "at": [x, y], "dir"?, "mirror"?, "label"?, "side"?}`. `at` is grid units, and a two-terminal part spans exactly one, terminal to terminal, so parts a whole unit apart in line meet end to end with no wire (a divider's two resistors). Considered and refused: CircuiTikZ's parts stretched between two points, which makes the author compute every coordinate of every wire, where a slip is a slanted wire; and an automatic layout from a netlist, which takes the drawing out of the author's hands, and a schematic's arrangement teaches.
- **`dir` is the way a part points,** one rule for every kind: a battery to its +, a diode along its arrow, a ground down to its bars, a transistor down with its base on the left. `mirror` flips a part across that way (a transistor's base to its right, a switch's blade below).
- **Terminals are named by what they are:** `a` and `b` on every two-terminal part (back and front along `dir`; a diode's anode and cathode), `+` and `-` on a battery or cell (no model must remember which of a and b is positive), `b c e` on npn and pnp, `g d s` on nmos and pmos. A ground, a supply and an open terminal have one, written by the part's name alone. Every terminal is an anchor, `"c.R1.a"`; `readAnchor` now reads an anchor whose own name has a dot (`@c.R1.a`), so expressions reach them too. `@c.B1.+` cannot parse; `"c.B1.+"` works as a Connector end, and expressions use the part.
- **A wire** is a list of stops, terminals or `[x, y]` points to pass through. Keyed `wire1`, `wire2`, … in order, as a Sequence keys its messages; there is no naming form, since flow and focus need no more and identity holds while the list grows at its end.
- **Errors teach**, each naming the prop: an unknown terminal lists the part's terminals with what each is (`battery B1 has no terminal "plus"; its terminals are "B1.-" (negative), "B1.+" (positive)`), an unknown part lists the parts with a near miss, a two-terminal part named bare asks for one of its terminals, a one-terminal part given a terminal says to write its name alone, duplicate and reserved names (wire1, current1, junctions) are refused, and a part or current with a key it does not take is refused (strict, as Belt's and Helix's items are), so `"direction"` is never dropped without a word.

**Routing** (`circuit-route.ts`). A* over a sparse orthogonal lattice: the lines through every terminal, every stub end and every point a wire passes, each body's edges at a clearance, the lines midway between them, and one beyond each end. A wire runs a stub (0.25) straight out of each terminal its lead's way, unless another part's body or terminal sits there, as where two parts meet end to end, and the tap between them leaves sideways. Costs: length, 0.6 a turn, 6 a unit for running along a wire already laid, 0.35 a crossing, 1.5 for passing another terminal's stub; never through a body or another terminal. A wire with no clear way is drawn as an L and warned of, naming the fix (move a part, or give the wire a point). Routing is kept per placement (the props that place, keyed as JSON), so a switch thrown or a lamp lit reroutes nothing; the first fault found was the cached layout carrying the first frame's props, so a switch never closed in a film: each part now takes its props afresh.

**Junctions** are counted on the wires as one graph, runs shared by two wires counted once: a dot where three conductors meet, each run from the point and each part's lead there counting once. The first count, by wire ends, put the dot at the resistor's end where two wires left one terminal together, not at the corner where they parted; and wires that cross without either ending there get none.

**Current** is `"currents": [{"through": ["B1", "S1", "L1"], "charge"}]`: the parts in the order the current passes them, back to the first, and how far its charges have moved round, in grid units. Nothing simulates (the issue's scope): an integrating param (#197) for the charge makes the charges start, speed up, slow and stop as the current does, a charging curve's `4 * (1 - exp(-t / 1.2))` rushes then stops, and a negative rate runs them back.

- The path is found along the wires (Dijkstra) from part to part; a two-terminal part is passed in at one terminal and out at the other, a transistor out at whichever terminal leads on, the first part tried each way out. Between two one-terminal parts (a ground and a supply, two grounds) no wire is needed: they are joined off the drawing, so a collector loop closes with no wire back. A terminal may be named in `through` ("Q1.b") to force one. A path the wires do not make is refused, naming the two parts.
- The charges are dots spaced 0.4 apart round the path (a whole number of them, so the loop is seamless), drawn as one keyed path. They run along wires and through resistors, lamps, LEDs, diodes, inductors and meters, so a series current is seen to pass every part, and are hidden inside a source (between its outer plates), a capacitor (across its plates and the charge drawn beside them), a transistor, and a switch while it is less than half closed, the issue's "hidden inside sources and across open switches". A dot shrinks over its last 0.12 into a hidden stretch rather than winking out. The first cut hid every part's whole span: a transistor switch's collector loop, all parts end to end, then showed no charges at all.
- `"carriers": "electrons"` moves them the other way and colors them blue; conventional is yellow. Two currents may share a wire, the base's and the collector's in the emitter wire, as the sum they are.
- Each current group holds the whole path unseen (opacity 0, keyed `shaft`), so `{"flow": "c.current1"}` sends a packet once round; `{"flow": ["c.wire1", "c.wire2"]}` runs along wires, each a group whose stroke is keyed `shaft`.

**Symbols.** battery, cell, resistor (zigzag), capacitor (with `charge` from -1 to 1 drawn as up to four signs beside each plate, + red on the plate the current flows into), inductor, lamp (circle and cross; `glow` fills it and spills a soft halo in its own yellow, `trueColor`, so it reads as light on a white page rather than olive), switch (open posts; `closed` from 0 to 1 swings the blade through 30°, so a Toggle on a number param glides it), diode, led (`glow` in its `color`, red by default), meter (a circle with a `letter`: V, A, M), npn, pnp, nmos, pmos (the digital convention: a bubble on pmos), ground, supply (a rail with its label) and terminal (an open ring, wires meeting its edge). A neutral is transparent: an unlit lamp, an unlit LED and every case are outlines only. Labels stand away from the circuit's middle (a transistor's opposite its base, a terminal's opposite its wire), haloed, or on the `side` given.

- Wires are drawn with square caps, so a wire and a lead meeting end to end leave no seam; with round caps, the overlap darkened to a dot at every terminal when a focus dimmed them, and butt caps left a hairline.
- Considered and deferred: the issue's pictorial style (a drawn battery and bulb). It is a drawing of particular things, for which a story's own component or Icons serve, where the schematic is the form; and the schematic with a glowing lamp and moving charges read clearly in every case drawn. Also deferred: arrivals one part at a time (a word per part on the add), a potentiometer and a fuse; each is a small addition when a story asks.

**Cost.** Routing a circuit cold, the flashlight, 1.7 ms; kept, a frame of moving charges 0.03 to 0.35 ms.

**Pictures**, drawn with the CLI in a temporary home made by `host-local/test/temp.ts` (VIZMODE_TTS=off), every one in both themes, in the session scratchpad `i201/`:

- `flash-*`: a battery, a switch and a lamp with a Toggle; open, closed with the lamp lit, and films across the switch closing and opening again, the charges starting, running and coasting to a stop;
- `divider-*`: two resistors with a tap to an open terminal and a ground; Callouts naming each one's share, labels set inside the loop with `"side": "left"` so the leaders cross nothing; and a focus on the lower resistor, the tap's wire and the output;
- `rc-*`: a capacitor charging through a resistor, charges rushing then stopping, its plates filling with signs, beside a Plot of its voltage drawing on with a point at the moment;
- `transistor-*`: an LED lit through an npn by a small base current, two currents (yellow, teal) sharing the emitter wire;
- `cmos-*`: an inverter of a pmos and an nmos, gates joined and the input meeting them with a dot;
- `zoo-*`: every symbol.

What reading them changed: the stale layout (above); junction dots at the wrong point; charges through parts; the capacitor's signs spaced apart and the charges kept off them; switch posts open, so a closed switch's posts are not mistaken for charges; the lamp's light true to its color on a light page; wire caps.

**Docs.** The diagrams guide gains a part, `diagrams/circuits` (section CIRCUITS, 5,186 characters with Circuit's full props): placing, pointing, terminals, wires through points, labels and Callouts, currents driven by an integral, what hides the charges, rails joined off the drawing, keys for focus, pulse and flow, anchors. The diagrams guide's line names circuits. The manual's index gains Circuit's line (its key props: parts{name,kind,at}, wires, currents{through,charge}); paid for in full, the manual going from 44,987 to 44,964 characters: the diagrams line's parenthesis on sequence diagrams, which the part's own line already carries, and Duct's and Layers' examples moved out of their first sentences (which the manual quotes) into their second, so the manual names forms where it named an oviduct and an egg.

**Tests:** `scene/test/circuit.test.ts` (13): every kind draws keyed with its label and terminals; a part spans a unit and dir turns it, mirror flips a transistor; wires run square, out their leads' way, off every body, the flashlight's routes exactly; a point passed through, and a boxed-in terminal drawn across with a warning; junction dots at the tap and the corner, none at a crossing; every refusal above, by prop; charges move with charge, back for electrons, and wrap; hidden in a source and an open switch, shown through a closed one; the blade swings with closed, the lamp lights with glow; a path in either order, an unjoined one refused, a transistor's two loops with rails; terminals reached by an expression, a Connector and Callouts; focus, pulse and flow on parts, wires and currents; and both themes (wires and charges against each page, the lamp's light its own, an unlit lamp clear).

**After review (the coordinator, from the pictures):**

- **Charges sat on symbols:** one on the lamp's cross, one on the resistor's zigzag, since charges ran through every part but sources, capacitors, transistors and open switches. Now every part's body is hidden, its leads not: a lead's end where it meets the body is listed per kind (`CORES`: the resistor's and inductor's ±0.3, the lamp's ±0.22, the meter's ±0.25, the diode's and LED's ±0.14; a transistor's leads to the edge of its case). A charge slips into the body and comes out the other side in step, spacing and phase kept, since the hidden stretch still counts in the path's length. A closed switch's blade is wire, and carries them. The first fix's lesson holds: a transistor switch's collector loop, all parts end to end, still shows its charges on the leads.
- **Spacing read as a dotted line:** 0.4 grid units (0.6 in the scene) became 0.7 (1.05), and the charges 0.055 across (from 0.05). Judged in films in both themes: discrete things moving, still plain at a film's thumbnail size.
- Tests: the hiding test checks the lamp's circle has none and its leads have some; the motion test checks that once round the loop every charge stands where one stood, and that they are more than 0.9 apart. 13 tests, all pass.

## Editing a story through change sets, and beats named by slugs (2026-12-11)

**The reversal.** On 2026-12-07 inserting beats was ruled out ("No beat insertion", above), on the ground that recreating a story is what keeps it seamless. On 2026-12-11 that was reversed. Recreating a story to change one part throws away everything right in it, and the model can keep continuity when it is shown the joins it makes. So stories become editable: insert, remove, reorder, fix a string of beats consistently. They are edited through one interface, with no separate insert or remove tools, since each tool or mode is one more thing for the model to learn and pick wrongly.

**The review it rests on.** A read-only review of the tool surface that day (the coordinator's scratchpad, `tool-review.md`) found:

- scene_beat had about thirteen modes picked by combinations of keys (`"from"` with three meanings, five keys valid only beside `"draft"`, `{"replace", "story"}` re-committing a beat to set a poster).
- A whole class of edits was impossible: a change valid only together with another, such as handing a node from a later beat to a new opening, since every replace was checked against the later beats as committed, one call at a time.
- Middle removal, insertion and reordering existed only as remove-back-and-recommit, about 13 calls for an insert before b4 of 7.
- scene_remove_beat was destructive while a replacement, which loses the old beat the same way, was not.

**The design** is the coordinator's, decided after a stress test on "How the 6502 works" (`~/.vizmode/sessions/20261205-193755-69db`), and is in PLAN.md, "Editing a story through change sets". In short:

- one operation or a `"beats"` list, committed whole;
- append, `before`, `replace`, `remove`, `move`, `{"story"}` alone, `{"undo": true}` alone;
- ids as the story stood before the call;
- seams quoted in every structural answer;
- undo as deep as history goes, one change set a call, not undoable itself;
- beats named by slugs the model gives, `bN` when it gives none; a removed name free again;
- drafts as pending change sets, drawn by scene_frame and scene_film;
- story fields alone;
- a component used before its first use;
- `scene_remove_beat`, `scene_reset`, `"from"`, the draft-only picture keys and scene_series_change's add and remove gone.

**What the stress test's edits showed when replayed for real** (`host-local/test/story-edits.test.ts`, on a copy of the story with its beats renamed chip, fetch, load, adc, store, memory-map, stack):

- **The intro before chip** is refused as the design expected: chip's step 2 adds "cpu" again. The step (about 400 characters) is quoted whole in the proposed fix, and the proposal, sent beside the intro, commits.
- **Removing adc does not break store's checks.** adc removes its own tokens ("tA", "t3") before it ends, and store references nothing adc adds. The coordinator's note that it "breaks b5's remove of tA" does not hold on this story. What breaks is what a listener hears: load ends "moved on to the next opcode, hex sixty-nine" and store begins "Hex 8D is S T A absolute"; store also says A holds eight, which only adc made true. That is exactly what the seam in the answer shows, and the test fixes it in the same set with edits to load and store. The refusal with its proposed fix is exercised instead on removing memory-map, whose nodes stack removes, focuses and pulses: the proposal takes those steps out in stack's own numbering, and the refusal that follows names what stack still places on them.
- **Moving memory-map and stack before fetch** is refused: fetch and the beats after it use nodes that left with the scene memory-map opens. The refusal names them and proposes `"scene": {"name": "main", "carry": [...]}` for fetch, as an edit inserting it before `"script"`; the carry lists the main scene's top-level nodes that are missing (a layout's items come with it). Sent with the moves, the proposal commits.
- **The three-beat fact** (the program's address, `$060x` in fetch, load and store) is three `replace` operations in one set; one edit that misses refuses all three, naming `beats[1] ("replace": "load")`.
- **Undo twice** walks back the last two change sets; every beat returns as it was but for its commit time.

**Decisions left to the code, and why:**

- **A beat brought back by undo takes a new commit time.** Viewer events are tied to a beat's commit; with names reusable, events on a later beat of the same name, undone, would otherwise attach to the one restored. It costs the restored beat its own record of plays, which is the safe side.
- **A poster whose beat is removed is forgotten,** and undo brings it back with the beat. A poster names a beat by name only, so without this a later beat taking the name would stand for the story. Replacing a beat keeps its poster, as before.
- **Replies are remapped** on every structural change: a reply is kept as the index of the first beat it added, so the beat at that index is found again where it now is. A moved beat keeps its reply tag and its commit time; an inserted or replaced one takes the current reply's, so a reply's in-chat view plays what that reply wrote.
- **Viewers get the whole order** (`{"type": "beats"}`) after a change that adds a beat before the end, removes, moves or brings one back; the viewer takes back its turns from the first whose name differs, last first, and adds the rest, which is also how a state read now merges. A replacement alone still sends `"replace"`.
- **Kept beats are checked again where they now go.** A beat keeps its library version when the beats before it still end on the version it was built on; otherwise its own components go over theirs again, and a version with the very sources it had serves again. A beat whose drawing nothing in the set touches keeps its entry object, so its audio still being made lands.
- **A single append or replace runs as it always has** (#plan with its later re-check, silent upgrades of earlier beats, notes); every other set is planned by one forward pass from the earliest change. Both record their change for undo.
- **Story fields alone are one change set** in the history, so undo takes a title back too.
- **scene_frame's `at` takes a list** of up to 11 words for a sheet, and its `sweep` names what only some values show, as the draft's own options did, so nothing was lost by moving them. A draft's answer still draws its end.
- **The annotations:** scene_beat stays read-only, since nothing it changes is lost: what it displaces is kept with the change, audio and all, and undo brings it back.
- **Hosted storage:** migration 0012 adds a `Change` table, a row per change set as JSON; undo deletes the last. The media registry holds the assets of displaced beats too, so undo's audio is never collected.

**Questions left open**, answered after review (below): a move to the end, edits to a listed draft, and whether undo history is bounded.

**Tests:**

- `core/test/change-set.test.ts` (7): reading operations and their refusals, the order a set leaves (slots, inserts before a removed or moved beat, several before one id, moves into each other's slots), one operation per beat, slugs and their suggestions, the next bN, the set in words.
- `host-local/test/story-edits.test.ts` (23): the stress test's five edits on the 6502 copy, refusals and the proposals that then commit; removal then reuse of a name, then undo twice, audio back and no viewer event inherited; slugs refused with a suggestion; bN after a removal; positions as the story stood; story fields alone with no beat re-committed and nothing replayed, a poster sent alone, a poster forgotten with its beat and brought back by undo; a component used before its first use; drafts of change sets drawn by scene_frame and scene_film and committed whole, a single insert revised by edits, a single beat drafted with a slug; viewers told the whole order; the answers over MCP, with no scene_remove_beat or scene_reset listed and scene_series_change's add pointing to `story.series`.
- `mcp/test/worker.test.ts` gained a hosted case: an insert and a move as one set by name, a removal, the object evicted, two undos from storage, and story fields alone.
- The live e2e's edit case now also inserts, appends, moves and undoes, and the window's chapters follow each change.
- The suites that used what went (draft sweeps and words, `"from"`, scene_remove_beat, scene_reset, series add and remove) moved to scene_frame on a draft, a replace of the first use, `{"remove"}` and `story.series`, keeping their intent.

**Checks:** pnpm build, check and lint exit 0. As the coordinator asked partway through, only the touched test files ran, not the full suite: host-local's 22 touched files 222 + 14 + 23 passed (one expectation, a removal that now passes its checks, was corrected and rerun alone); core's touched files 104 passed; viewer 275 passed; mcp's touched files 65 passed after the sandbox's instructions were brought back under 900 characters. The live e2e 29 of 29; the hosted e2e for the changed paths (interface, share-view) 20 of 20. No test reached ElevenLabs or Anthropic; the keys were stripped from the shell.

**Left:** narration-on-request has not reached main yet, so this branch does not merge it; inserted beats are voiced as new beats today, and that rule moves to the branch's switch when it lands.

**After review (the coordinator's decisions, 2026-12-11):**

- **A move without `"before"` goes to the end,** as a beat with no place appends, after any appends listed before it; one already last is refused saying so. The manual teaches it in one clause.
- **A listed draft takes `"edits"` beside its id,** as one beat does: each edit goes to the operation whose JSON holds its `"old"` (`"step"` scoping it within that operation's beat), to every one with `"all": true`; an `"old"` that several operations hold is refused naming each and the steps it matched (`"old" occurs in beats[0] ("replace": "load"); beats[1] ("replace": "store"): include more of the text around it…`). Sending the list again still works.
- **Undo history stays unbounded.** Measured on the 6502 story with its real lines (audio keys and timing), whose record is 85 KB: the intro with chip's handover keeps 15.5 KB (chip's entry), removing adc 10.4 KB (adc's entry), the three-beat fix 36.4 KB (three entries); 62 KB for the three, the record then 139 KB. A change keeps about the size of the beats it displaced, timing included, so a story edited heavily grows by its beats' size per change set.
- **scene_series_change's add and remove are deleted,** with their branches in `seriesChange` and its test; a call that names them is refused by the tool, pointing to `story.series`.
- **One cause, said once:** when a new beat of a set is refused, the later beats that fail only for want of a node it adds are named in one line (`two, three use "a", which beats[1] (a new beat "zero" inserted before two) adds: they hold once that operation does`) instead of each failure repeated.

**The site's series page after the merge (2026-12-11).** A run of the hosted e2e `series-owner.e2e.ts` on `change-sets-merged` was reported failing 4 of 5: on the series' page, More showed only "Remove from series…" where "Move down" was expected, read as Add stories not adding. The suspect was the deletion of scene_series_change's add and remove from `core/src/series.ts`. Neither holds:

- **The site never reached that code.** Add stories and Remove from series post to `/mine/series/<page>` (`site/src/pages/mine/series/[page].ts`, `add` and `remove`), which call the story service's `placeStory`, then `site/site-series.ts` `placeStory`, the studio's `placeStory` and `SeriesOps.placeRows`. `seriesChange` is called from one place, `core/src/tools.ts`, the tool. The merge changed nothing in `mcp/src/series`, `mcp/src/site`, `mcp/src/studio` or the site's islands; the removed `leaveAny`, `scrub` and the add and remove branches had no other caller. Nothing was restored.
- **It does not reproduce.** On a fresh `pnpm build` of fd8b9e93, the e2e alone passed 5 of 5 three times in a row, and three copies run at once passed 5 of 5 each. The series unit tests (core, host-local, and mcp's series*.test.ts with security.test.ts) passed 57 of 57; check and lint exit 0. The failing run was most likely against a stale build, a dist from before the merge, or a build still being written. Its log was not kept, so this can't be confirmed.

## Planet's axis and poles, and its light on a squashed orbit (#206; 2026-12-12, session `03a8833d`)

The issue: "Why Earth Has Seasons" computed an axis line by hand, the tilt's sign was undocumented, and on a squashed Orbit the equinox positions were lit from above, against the narration.

**The light, from the orbit's depth.** A squashed Orbit is a circle seen from above its plane, so a planet riding it has the sun in front of it on the far side (top) and behind it on the near side (bottom). Planet worked out only the light's direction in the picture, so it lit the planet level everywhere.

- It now derives the light's elevation: the orbit's points at 0° and 90° give its plane, the way to the light is split along them, and the depth component is −(along 90°)·√(1 − squash²). The light is level at the orbit's ends, asin(√(1 − squash²)) in front at the far point, and as far behind at the near.
- How the planet knows its orbit is a general mechanism, not a Planet rule: `RenderContext.riding()` gives the node and part a node is placed along, which the evaluator already resolves. A model writes nothing new.
- `orbit` names an Orbit for a planet set at a point of one without riding it. An explicit `elevation` still wins.
- Orbit gains anchors `at0`, `at90`, `at180` and `at270`, its points at those degrees on the whole ellipse whatever `from` and `to` draw. Seasons diagrams put solstices and equinoxes there, and the planet reads its plane from them. Generic box names (top, right) were not available, since every node has them.

**The axis and poles.**

- `axis: true` (or `{length, color}`, default length 2.8 r) draws the axis behind the body, with its end at a pole facing you drawn over it, so it reads as a rod through the globe.
- `poles: true` puts a dot on a pole facing you and N and S past the ends.
- Anchors `north` and `south` are the poles where the surface draws them: up the axis, leaned by tilt, and foreshortened by the latitude facing you (viewFrom's projection).
- The axis and marks are ink, drawn outside the planet's true-color group so they follow the theme. Inside it, the axis would have stayed light on the white page.

**The tilt's sign**, now in the description: degrees counterclockwise from upright, so 23.4 leans the north pole left and −23.4 right.

**Pictures** (scratchpad `i206/`): the Sun, a 0.35-squashed orbit and the Earth with tilt −23.4, axis and poles, at t = 0, 0.25, 0.5 and 0.75, in both themes. They show:

- full day on the far side and night on the near side;
- half lit from the sun's side at the ends, where the old code lit from above;
- the axis dark on the light page.

The first draft named the orbit with a prop. Drawn again without it, once `riding()` was in, the pictures are the same.

**Tests:** five in `celestial.test.ts`:

- depth from the shade's center, r·cos e, which is 0.3 at squash 0.6, together with the night's reach, r(1 + |sin e|) behind;
- an elevation given is kept, and `orbit` works for a planet set on an orbit without riding it;
- Orbit's degree anchors on a partial orbit;
- pole anchors with tilt and latitude;
- the axis behind the body with its front end over it, outside true color.

A first try measured depth by the night mark's box. That box spans center to far limb whatever the elevation in front, so the measure was replaced.

The scene suite passes, 1,523 of 1,523, and the guide budgets pass. The guide's "THE SKY" gains two sentences.

## Helpers authors built by hand (#181; 2026-12-12, session `03a8833d`)

#181 gathered nine requests from 13 agents' feedback (2026-12-08). Each was judged against the code as it stands and the three-subjects test (PLAN.md):

| Request                                                    | Decision                             | Why                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A packet along a path, lost and reverse variants (5 of 13) | **Built:** `"lost": 0.6` on a flow   | Reverse already works: a flow runs each connector from the end nearer where it has got to, so naming the far end first sends it back (the motion guide says so). A lost packet had no way to be drawn: it stops at that share of its route, at its usual pace, and fades there over the rest of the step. Networks, nerve signals and mail all lose things. |
| A reveal or appear helper (3)                              | **Already there**                    | The add's entrances: fade, draw, grow, write, roll.                                                                                                                                                                                                                                                                                                         |
| A thumbnail mode for recap montages (4)                    | **Declined for now**                 | A recap is a camera move or a Magnifier over what is drawn. A mode that drops small text and scales strokes is a renderer setting, not a component, and nothing here measures what a montage needs.                                                                                                                                                         |
| A brace over a list of parts (2)                           | **Built:** Brace's `to` takes a list | It spans their boxes together. A missing name is named, as for one.                                                                                                                                                                                                                                                                                         |
| `along(points, t)`                                         | **Declined**                         | Placing along a Shape's path (`{"along": "s.path"}`) covers it, keyed and drawn.                                                                                                                                                                                                                                                                            |
| A Cylinder (database) shape                                | **Built:** Box `shape: "cylinder"`   | A drum with a lid, the text and the in/out anchors on its front. A height given is the whole drum's, otherwise it is the box's height plus lid and bottom. A Box, not a new component, so labels, captions, wrapping and Connectors all apply.                                                                                                              |
| A state-machine layout                                     | **Already there**                    | Graph lays out cycles and self-loops ("idle->idle"). The diagrams guide now says a state machine is a Graph.                                                                                                                                                                                                                                                |
| Arrowheads that scale on short arrows                      | **Already there**                    | `headFor` shrinks a head on a short arrow down to MIN_HEAD, and the lint warns below that.                                                                                                                                                                                                                                                                  |
| Patching list props by key                                 | **Declined**                         | Change sets with `edits` (old and new text) change one item of a list. A second patch language would be the combinatorial surface the tool review warned against.                                                                                                                                                                                           |

**The manual's budget.** Box's line is in the manual, which was at 44,964 of 45,000. The cylinder's prop and sentence paid for themselves by tightening two clauses of the same description ("wraps to fit it, and the box grows taller" and "under the label, such as a source path under a module's name"): 44,995. The flow and Graph lines went to the guides.

**Pictures** (scratchpad `i181/`): an app, a server and a postgres "orders" cylinder joined by Connectors, a brace "the back end" over the server and the database, in both themes; and a film of a yellow request reaching the database, then a red one lost partway and fading.

**Tests** (scene and core suites, 1,837 of 1,837): `box-shapes.test.ts` (the drum's height, lid, front-centered text and anchors, a given height; a brace over two of three boxes, and a missing name), and `player.test.ts` "a lost packet" (it travels, stops where lost, fades and is gone; a share outside 0 to 1 is refused, saying what it takes).

## Seven uncleared reports from 2026-12-06 to 2026-12-08, against main (2026-12-12)

`vizmode feedback list --new` held seven reports Claude sessions filed between 2026-12-06 and 2026-12-08 and nobody cleared. Each was reproduced on main (from fc177379) with the CLI in a temporary home made by `host-local/test/temp.ts` (`VIZMODE_TTS=off`), the original sessions copied in where their beats survived, and the pictures looked at in both themes (the session scratchpad, `fb/`). Each numbered point of a report is its own item. `scene_check` is now a draft (`scene_beat` with `"draft": true`), and the steps were translated to it.

**20261205-161126 (derivatives demo, four points).** All four were fixed by ce9ebf74, committed 2026-12-06 00:14 UTC, the minute the report was filed, from the same report.

- _Check accepted a component with top-level consts that the commit refused_ ("Identifier 'X0' has already been declared"): modules ran at the top level of one shared vm context, so the second load collided. Each now runs in its own function (`host-local/src/loader.ts`; the viewer's `library.ts` wraps the same way). A component with two top-level consts and a function drafts, commits, and is used by a second beat. Test: `session.test.ts`, "commits what it checked: a component with top-level constants loads twice".
- _No data-coordinate anchors on Plot_: Plot's `"points"` are in its own x and y and each is an anchor, `@plot.a`; `"lines"` too (math guide, GRAPHS).
- _A line in data coordinates spilled past the plot box_: Plot's `"lines"` are clipped to the plot; a component's own drawing past its bounds is now warned of as well (783a5791, #193).
- _A sub-part turned on by a boolean prop pops_: pieces that appear as props blend now arrive. Filmed on the session's own AttnRow with `"bars": true`: the bars fade in over 0.4 s from the word.

**20261205-163109 (text() left-aligned where Text centers).** Guide-only, done by 9b98eac9 an hour after the report: the components guide says "text() aligns left by default: pass align: "center" to center a label in a box". Changing the default would move every committed component's labels; declined for that reason.

**20261205-180055 (Plot points far outside the y range).** Fixed by 8d9debda, four minutes before the report was filed from a server started earlier: a point outside the ranges is left out with a warning, and resvg's panic on a translucent mark wholly off the canvas is kept from it. On main, the session's own b6 and b7 film whole in both themes, and the one-point repro (`{x: 1, y: -50}`) draws with `point "a" lies outside the plot's x and y ranges, so it is not drawn`. The gaps in b7's curve are the author's workaround, points colored the background. Tests: `evaluate.test.ts` "a point outside a Plot's ranges is not drawn, and does not move the plot"; `session.test.ts` "draws a frame with a translucent mark far off the canvas".

**20261205-224404 (major scale, seven points).**

1. _Audio_: play steps with notes, waves, tuning, sequences with pulses, Tones bound to params, struck Tones (e86dea36 and after; the sound guide). Done.
2. _Music components_: Keyboard, Staff, PitchClock, NumberLine (#75, #79), and clicking to play (#78). Done.
3. _A Row at "start" whose items come later_: cb02d1a7, nine minutes after the report, checks states in the order they play; since 1e65d907 it is an error naming the steps, with the one-step add to send instead. Test: `reserved-words.test.ts`.
4. _`story.description` on a later beat did not change it_: cb02d1a7 builds the readout after the story is applied. On main, a later beat's description, and a story-alone change set's, show in the next readout. In passing, the CLI answered a story-alone set "ok: committed b2" (its latest beat), or "committed in" before any beat, and the same for every change set (a removal and an undo were tried): it now prints the set's own words, as scene_beat does (8b8b0901; `cli.test.ts` "a change set says what it did, not a beat it never committed", which failed before).
5. _A snapped step:1 param warned as too quick_: cb02d1a7 leaves snaps out of the too-quick warning. The session's three snapped animates from b7 (`ease: "snap"` over "notes", "and", "octave"), rebuilt on a step:1 param under the same line, commit with no warning.
6. _Grid rows and columns as parts_: #76, closed.
7. _TeX that reads a param_: a Math `"tex"` may be an expression, but the expression language read every backslash in a string as an escape and dropped it, so `'\\frac{f_2}{f_1} = '` drew "fracf2f1" with no word said; only four backslashes in the JSON worked. A backslash now escapes only a backslash or a quote and stays before anything else (510454f6; `expr.test.ts` "keeps a backslash in a string but before a backslash or a quote…", failing before). No stored story had a backslash in an expression. The math guide gains the form (6523bda8). Drawn while a slider animates it, both themes.

**20261206-111332 (Callouts with expression `labels`).** Fixed by 16d5aa05, an hour after the report: names of nodes are never computed, so a computed `labels` is an error saying why and pointing to a label's own `"show": {"$": …}`, which lays out with the labels showing. On main, a constant and a conditional expression list are both refused with that error; per-label `show` drafts. Test: `callouts.test.ts` "labels computed whole are refused, naming the prop and what to do".

**20261207-153235 (Checklist in a row with a width).** Still broken on main: equal cells, but a word wraps no narrower than itself, so "Evaluator" ran into the 4 after it and "Contributing" 0.44 past the frame at width 15; the suggested width (15.11, the frame's room) could not help, since the steps' words alone need 16.76 at size 0.32. Fixed at the layout (4ed4c232):

- with a width, cells stay equal where the words allow, a cell whose longest word needs more takes it, and the others narrow to pay (the floor Table keeps for its columns), so no text runs past its cell;
- a strip whose words overflow the frame even wrapped is told a size at which they fit and the width to give at it, or to run the steps down a column; the advice (0.29 with width 15.14) clears every warning;
- a width narrower than the words need draws as wide as they need, and the warning on `"width"` says so; a column Checklist keeps the same floor.
  Pictures at 0.29/15.14 in both themes, and five tea steps at width 14 keeping equal cells. Tests in `broadcast.test.ts` (three, each failing before). The Checklist description and the diagrams guide's rundown paragraph say it.

**20261207-154715 (a carried node under a new scene's title).** Still a gap on main: the check linted each resting state from the first change on, and the end, never the opening. For a beat in the same scene the opening is the last beat's end, already told; a beat that opens a scene starts from a state no beat's end showed. Fixed (c787ce6c): a folded beat says it `opens` a scene, and the check lints the opening when it holds for at least REST before the first change, leaving what the end also shows to the end. The warning reads `as the scene opens, until "same" (step 2): node "fn": its text … overlaps the text "One function, three places" of "title"; …; it stands as carried in until then, and a step before the first line places a carried node as the scene opens`. That fix was chosen by filming: a set `"at": "start"`, even snapped, still shows the overlap until the first word (0.39 s); a step before the first line never does. The motion guide's carry line says it (6523bda8). In the same warning the monospaced text was quoted "evaluateScene ( scene , lib ra ry": the lint read word breaks from ink gaps, which a mono letter's narrow ink in its cell exceeds. Letters that carry their advance are now judged by the gap between advances (f6badfee; `lint.test.ts` "quotes monospaced words whole…"). Tests: `validate.test.ts` "a scene's opening is linted as it rests…", both failing before.

**Checks:** `pnpm check` and oxlint (type-aware) and oxfmt on the touched files exit 0. Targeted tests only, as the coordinator asked: scene `broadcast`, `stages`, `lint`, `expr`, `labels`, `lazy-math`, `placing`, `evaluate`, `player`, `title`, `beat`, `drill`; core `validate`, `guides`, `guide-pages`, `drawing`; host-local `carry`, `overlap`, `causes`, `scoped-params`, `session`, `story-edits`, `readouts`, and the new `cli.test.ts` case: all pass. No full suite or e2e was run. Nothing reached ElevenLabs or Anthropic: the keys were stripped from every command's environment.

## Scale on a continuous value: eras in either direction, rows, and a marker that reads its value (#207; 2026-12-12)

The issue: Timeline only does dated events, and eras with a marker at a continuous value (geologic periods, dynasties, epochs) were drawn by hand ("Plate tectonics", …566fa5a2). Branch `worktree-agent-a84bee0b657e84314`.

**Scale, not Timeline.** The brief first said to add spans and a marker to Timeline; the coordinator, on reading the code, corrected it: Scale already lays stages along one bar, each as wide as the values it spans, with a marker at "value" lighting the stage it is in. Spans on Timeline would have been a second way to draw that. So #207 extends Scale with what eras need, and Timeline stays dated events. No Timeline code was changed.

**The props as built** (`scene/src/stages.ts`):

- **Direction from the values.** The scale runs down when the first "to" given is below where its stage starts: `"from": 541` with each "to" smaller puts 541 Ma at the left and today at the right. Years run up. No `reverse` flag. A stage without "to" spans 1 the way the scale runs.
- **The start.** The scale's "from" is now optional: it defaults to the first stage's own "from", then 0, so dynasties written with their own years need no second "from".
- **A stage's own "from"** leaves a gap after the stage before it in its row (Zhou to −256, Qin from −221). One that starts inside the stage before it in its row is refused, naming the stage it runs into and offering another "row".
- **"row"** (0 to 4): 0 is the bar the marker stands on, rows above it. Each row chains its own stages from the scale's start; rows numbered with none empty, or refused. The stage under the marker lights in every row, by the same hand-on across an edge as before, generalized from "the first and last stages" to "a stage at the scale's start or end"; a stage after a gap fades in at its edge.
- **Labels with rows** stand inside their bands when they fit (width plus 0.08 each side, and the band's height). Row 0's others hang below on leaders, spread along one row by the existing `spreadRow`. A row above has no room clear of the bands: a label there that does not fit is drawn at no opacity and warned of, naming the labels and the fix (shorten, widen, or put the finer stages in row 0). Rows default to a thicker bar (0.5) and smaller labels (0.26); a single bar keeps 0.34 and 0.3.
- **"readout"**: true writes the marker's value with "unit", to fixed digits the scale's length warrants (none for 541, one for 10), so the figures hold still as it runs; "year" writes 1046 BCE and 618 CE. It stands over the pointer, "label" over it.
- **Keys.** Stages stay s1, s2, … or their "name"; with rows, each label is drawn after the marker under `labels/<stage>/label`, so "geo.s3" (a single key, which names every element keyed so) still holds its band and its label, for focus, pulse, Connectors and Callouts. "labels" is reserved as a stage name only when there are rows. "marker" is the marker's group and its anchor.

**What the pictures showed, and what changed** (in the session scratchpad, `i207/`, every one in both themes; drawn with the CLI in a temporary home from `host-local/test/temp.ts`, VIZMODE_TTS=off):

- **Every label fell out of its band** in the first Phanerozoic at width 13 and size 0.3: the periods are narrower than their names. Rows now default to labels of 0.26, and the picture is drawn at width 14; the six periods that still don't fit (Ordovician, Silurian, Carboniferous, Paleogene, Neogene, Quaternary) hang below.
- **Ink on a lit band** read at 1.8:1 in the dark theme (white on light green). Measured across the palette in both themes (`contrast`, `onLight`): the page's own background color on a lit band reads 3.5 to 12, and gray-light on an unlit band 2.7 to 6, so inside labels go from gray-light to background as their stage lights.
- **The needle struck the lit stage's label**, the one that matters, since the marker is always in the lit stage. First fix: break the needle around each label's box; at film size that read as a dashed line, since the text's line box nearly fills the band. Final fix: with rows the labels are drawn after the marker, each haloed in its band's current color, so the needle passes behind the letters as a road passes behind a map's town names.
- **Leaders from three neighboring narrow stages** (the Cenozoic's periods) ran nearly flat and on top of one another. Under rows the labels hang 0.45 lower and the leaders bend just under the band, so they slope apart.
- **A leader struck an edge's number** ("443.8 Ma" under the Silurian), a fault Scale already had wherever "numbers" met a moved label. A number a leader drops through is now left out, as is one that would meet the number before it (the scale's two ends kept over the rest); under rows the leaders bend below the numbers.
- Pictures: `phanerozoic-{start,jurassic,today,film}` (eras over periods, the marker from 541 Ma to today, 7.4 s), `dynasties-{start,qin,tang,tang-zoom,film}` (dynasties with gaps under two eras, "readout": "year", over a Timeline of six dated events), `variants-rest` (rows with numbers and narrow stages, and a single descending bar with numbers and a leader).

**Dated events on the same axis as eras: a Timeline that takes a range.** The first dynasties picture matched a Timeline to the Scale by hand: a Timeline sets its first and last events 0.45 in from its ends, so matching took a width of 10.718 and an origin 2.091 right of the Scale's. A model would have had to do that arithmetic. The coordinator decided: events stay Timeline's (current, upcoming, alternating labels), eras stay Scale's, and one prop composes them.

- **`range: [left, right]`** on Timeline lays the dates across its whole width with no inset, the way the values run, as Scale lays its values (`rangeXs`). It refuses, by prop, an event outside the range, "breaks" (a range cuts nothing out), "spacing": "even", and a range of no length. Under a range the arrowhead reaches 0.3 past the right end, so an event at the range's end is not drawn on it; the order warning follows the range's direction, and the crowding warning, whose fixes are breaks and even spacing, is not given. Without a range a Timeline draws as before: six Timelines pinned by digest on the code before the change (`timeline-range.test.ts`).
- **The placement that lines them up.** Measured on a Scale with "numbers", whose first number reaches past its left end: `{"origin": "dyn"}` uses the Scale's box center and was 0.038 off; `{"beside": "dyn", "side": "below", "align": "start"}` lines up boxes and was 0.29 off; without "align" 0.19 off. `{"beside": "dyn", "side": "below", "align": "start", "with": "dyn.start"}` was exact (4e-16). It lines the Timeline's box's left, which under a range is its axis's start (its texts are kept within its ends), with the Scale's `start` anchor, the bar's left end, whatever the Scale's labels and numbers do. "with": "dyn.s1" was exact too, but only while the first stage begins at the scale's start.
- **Docs.** Timeline's description gains the range and the pairing after its first sentence, so its manual line does not grow (the manual stays at 44,964). The ERAS section gains the pairing with an example; the stages guide is 13,536 characters.
- **Gaps round both ends of each run** (Zhou's right, Qin's left, Tang's right, Song's left): deliberate. A stage's end is rounded where no stage meets it in its row, the same rule that rounds the scale's two ends, so each run reads as one piece and a gap as time no stage covers. Looked at in both themes and in the film; Qin, 15 years, is a sliver whose rounding is capped at half its width.
- **Pictures, redrawn:** `dynasties-*` now pair the Scale with a Timeline of width 14 and range [−1600, 1912], placed as above: "China unified" stands under Qin's edge, and the Republic under the Qing's end, with the arrowhead past it.

**Docs.** The stages guide gains ERAS ON A CONTINUOUS VALUE (direction, gaps, rows and their labels, readout, the Phanerozoic as the example, parts), 12,796 characters of its 25,000. Scale's description names "from", "row", the direction and "readout" after its first sentence, which is all the manual quotes: the manual stays at 44,964 characters.

**Tests:** `scene/test/scale-eras.test.ts` (10): eight Scales drawn before #207 hashed by `drawingDigest` (marks, box, anchors and issues) against digests taken on the code before the change; direction and widths both ways and a gap; eras over periods and lighting in every row; the highlight following a param smoothly and handed on at an edge, with the readout reading it; readouts in digits and years, label over readout over pointer; labels inside when they fit, row 0's others below on leaders, no two labels meeting and no warnings; a number a leader would strike left out, in one row and in rows (checked failing without the fix); a row-above label left out with its warning; keys reached by `partMarks` and Callouts, and under rows the paths "geo.s8.label" and "geo.s8.band" naming the label alone and the band alone (a Callout to the label too); refusals by prop (overlap in a row, the wrong way, before the scale's start, a skipped row, the reserved name). `scene/test/timeline-range.test.ts` (5): dates on the whole width with no inset, ascending and running down; refusals by prop; six Timelines drawn before, unchanged by digest; and the pairing, where a Scale's stage edge at a year and the Timeline's event at that year share an x within 1e-6, both ways. With `stages.test.ts`, `own-collisions`, `callouts`, `drawing`, `key-props` and the guide tests: 162 of 162. `pnpm check` and `pnpm lint` pass.

## UnitChart: a count drawn as units, seats, squares, discs or samples, that never move as the count grows (#203; 2026-12-12)

The issue: three of the twelve hand-built stories drew units by hand. One was a 435-seat hemicycle with yea, nay and a cloture threshold, one coins rising against a threshold, one electron hits building a pattern. Branch `worktree-agent-ae7ba46c463b62f51`, from fc177379. The name and prop shape were the coordinator's. Two corrections came mid-task: the threshold takes Bar's shape exactly, and the fourth arrangement is "sampled", since `Scatter` already names something else.

**Three subjects** (PLAN.md, "What belongs in the standard library"): a unit chart is a form, the count you see one by one. It serves seat charts (a chamber, a board, a jury), stacks and jars of units (savings, doses, a budget against a limit) and samples from a distribution (hits on a screen, a Galton board, a histogram building up). All four arrangements were drawn (below).

**The prop shape.** `n` (a param; fractional while it moves), `arrangement` ("hemicycle" | "grid" (default) | "stack" | "sampled"), `groups: [{count, color?, name?, label?}]` filled in order, `total`, `threshold`, and for sampled `distribution` (a density in x over `x`, default [-3, 3]), `seed` and `bins`. Also `width`, `height`, `per` (units to a row or a stack), `color` (units past every group), `empty`, `labels` and `size`.

- **`total` is what holds identity.** Places are laid out for `total` units, by default the groups' counts, so drawing more units adds them and moves none, and the node's box holds still at any count. Without it a growing `n` would relay the chamber each frame. The guide says to give it whenever `n` grows.
- **`name` keys a group and `label` shows it**, `name` doing both when it is a word, as Bar's bars do. A name with a space is refused, pointing to `"label"`. Reserved names (the chart's own keys, `unitN`, `thresholdN`) and duplicates are refused.
- **`threshold` is Bar's** (`stages.ts` now exports `thresholdProp`, `thresholdList` and `THRESHOLD_STYLE`, and Bar uses them): a count, `{value, label?, color?}`, or a list, keyed `threshold` or `threshold1`, ….

**Layouts** (`unit-chart.ts`):

- **Hemicycle:** the standard parliament layout. Rows run on arcs from 0.4 of the outer radius, as few rows as hold every seat at a pitch. Each row takes seats in proportion to its length, by largest remainder. All seats are then sorted by angle, left to right, inner row first on ties, so unit k is the k-th seat by angle and a group is a wedge. 435 seats make 12 rows.
- **Grid:** squares in rows of `per` (by default a round 5, 10, 20, 25, 50 or 100, rows no more than columns), filled from the bottom row up, rising.
- **Stack:** discs in stacks of `per` (one stack up to 40), seen a little from above. Each disc's edge is a band from its bottom rim to its face's rim. A disc on top covers the one below's face, so only each stack's top disc draws its face.
- **Sampled:** a density sampled to 1,024 cells and drawn by inverse CDF from `ctx.random(seed)`, two draws per unit. Unit k is always the k-th draw, so it stands in one place at every `n` and every `total`. Strewn, the second draw is its height. With `bins`, unit k settles on the units already in its bin, `m` across, as few as let the tallest bin stand in `height`, inside a margin so bins read apart. A pile depends only on earlier samples, so it too only grows.
- **The top unit eases in:** a dot or square grows from its center (smoothstep), and a disc drops onto its stack from four thicknesses up. Both fade in over the first two thirds.

**What a frame costs.** A moving `n` redraws every unit each frame, and the check weighs that by the numbers drawn (#199). The first cut keyed each unit as its own filled circle, 26 numbers a unit plus its style. The 435-seat chamber was then 13,179 numbers, 4.2 ms on a mid phone, over the 4 ms budget, and 2,000 samples were 8.3 ms. Now:

- **Each group is one path of short strokes**, one subpath of 8 numbers per unit, with round caps for a dot and butt caps for a square, `scaleWidth` so it scales with the node. The chamber is now well under budget, with no warning.
- **A pile's column is one dotted stroke**, its dashes a pitch apart, so 600 or 2,000 piled samples cost a few hundred numbers. The check's dash lint holds such dots to its least period, 0.06. A pile packed finer than that is drawn unit by unit instead, with a warning that names the `height` that would space it.
- **2,000 strewn samples are still 16,007 numbers, 5.1 ms,** and the check says so. Eight numbers is the floor for a dot at an arbitrary place, and the warning is true. The guide says about 1,500 dots keep a phone smooth.
- So **units are anchors, not keyed elements:** `unit1` … `unitN` (with `indexed: {unit: "unit"}` for `@chart.unit(k)`), in scene space for a Connector, Callouts or an expression. A focus or pulse on one rings it, as on any anchor. Groups stay keyed, so a focus on a group dims the rest and a pulse swells it. A parts listing (`parts.ts`'s `listParts`) gave every anchor, which for 2,000 units is about 40,000 characters, so a numbered run of anchors is now given by its ends, `unit1 -2.9,-1.4 … unit435 2.9,-1.4 (435)`, as keyed runs already were. A Duct's `at` anchors list shorter too.

**Thresholds.**

- **Grid:** the line runs across between rows. A count partway along a row steps round it, so every unit below the count is below the line.
- **Stack:** the line runs across the stack the count reaches, at its level, and on to the label beside the chart.
- **Both:** the label stands beside the chart, level with its line. Labels there, group names and thresholds together, are spread apart in order where they would meet. A clear band in the page's color runs beneath each line (`backing`), so a dashed line over discs reads in both themes.
- **Hemicycle:** the first cut was one radial line at the mean angle, and with a backing it sliced through seats, since a wedge's edge is ragged row by row. Now the mark runs out between the seats taken and those left, row by row (`seatBoundary`), crossing no seat, narrowed to the gap. Its label stands past its outer end, aligned away from it.
- **Group labels on a hemicycle** stand past the arc at their wedge's middle, turned toward the wedge's far side while they would meet a threshold's label. One with no room is left out with a warning.
- **Sampled:** a sampled chart refuses a threshold, since a count has no place on it.

**Errors teach,** each by prop: no `n`, groups or `total`; more than 5,000 units (let one stand for several, or use Bar or Plot); counts past `total`; duplicate, reserved or spaced names; an unknown key in a group (strict, so `"colour"` is never dropped silently); a sampled chart without a distribution, or a distribution elsewhere; a density 0 everywhere, or one that reads what isn't a param. Warnings: `n` past `total` (naming the total to give), below 0, `per`, `bins` or `height` given where they do nothing, a density below 0, a pile too fine, `empty` on a stack.

**Pictures**, drawn with the CLI in a temporary home made by `host-local/test/temp.ts` (VIZMODE_TTS=off), every one in both themes, in the session scratchpad `i203/`:

- `house-*`: 435 seats, yea 290 and nay 145, cloture at 290, `cast` animated 0 to 435. Frames at 150 (and 150.5, a seat easing in) show the wedge sweeping left to right over faint empty seats.
- `coins-*`: 30 discs stacking to a 24 threshold, with frames at 17.5 (one dropping) and films in both themes.
- `slits-*`: 2,000 hits strewn by `cos(4x)^2 exp(-x^2/2)`, at 50 and 2,000, with films in both themes.
- `pile-*`: 600 samples of a normal in 30 bins, the first 100 a group of their own and focused.
- `grid-*`: 100 answers in three groups with labels, a threshold at 50, a stepped one at 57, 43.5 with a square growing, and a focus ringing unit 50.

What reading them changed:

- the hemicycle's threshold slicing seats (above);
- the stack's threshold lost on the discs, hence the backing;
- empty places as 26-number rings, now faint dabs at 0.3;
- the pile's bins running together, hence the margin;
- strewn heights shifting with `total`, since the dot's size entered them; now only the box grows by the radius.

**Docs.** The diagrams guide gains a part, `diagrams/counts` (section COUNTS AS UNITS, 4,147 characters with UnitChart's full props): arrangements, `total`, thresholds, sampling, parts and anchors, and the cost of a moving count. The diagrams guide's line names unit charts. The manual's index gains UnitChart's line (n, arrangement, groups{count,color}). That is paid for in full, the manual going from 44,964 to 44,976 characters, by cutting index phrases that their components' own lines already say:

- "who sends what to whom in order (sequence diagrams)" to "sequence diagrams";
- "labeled figures";
- "a live close-up of a small part" (Magnifier's line);
- "markers that pulse" (the maps part);
- the stages line's "(seasons, the cell cycle, an engine's strokes)" (Dial's line);
- the 3d line's "(a twisted ladder, a coil, a screw thread)" (Helix's line).

**Tests:** `scene/test/unit-chart.test.ts` (11):

- counts per group, past the groups and with none;
- identity, explicitly: for the hemicycle, grid and sampled, at counts 1 through 2,000, every unit drawn at a smaller count stands at the same point in the same group at every larger one, the box holds still, and the anchors name every place;
- discs and pile columns only grow;
- the top unit easing in;
- the hemicycle's geometry: 10 to 14 rows, inner radius 0.4 of the outer, no seat touching another, groups as wedges by angle, outer rows fuller, labels off the seats and each other;
- thresholds: the hemicycle's mark crossing no seat and standing between seats 290 and 291, a grid's straight and stepped lines, a stack's level, labels beside, several keyed in turn;
- seeded sampling the same at any count and total, different by seed, following the density, reading a param;
- every refusal and warning above, by prop;
- anchors through expressions, `@c.unit(290)` and a Connector, and listed as a run by its ends; focus and pulse on groups and a unit in the player, a focused group dimming the other;
- contrast in both themes for six default colors, their labels, the threshold, the faint places and the page-colored backing.

The guide-page budgets, key props, Bar's own tests (stages, computed), check and lint all pass.

**Not verified:** the player in a real browser (frames and films come from the server's renderer). The dotted pile and the round-capped dabs are standard canvas and SVG strokes, but no browser was opened. Light-theme gold discs read brown, as the theme maps gold, though plainly.

## Molecule: ball-and-stick molecules in 3D, shaped by VSEPR (#202; 2026-12-12)

The issue: three sessions explaining why a molecule is bent (…ee98c7b3, …62fb0f1e, …771bc43c) each rested every beat on an 80-line component of their own, with the lone pairs flat at a fixed spread and the tetrahedron the narration named never shown. Branch `worktree-agent-aa14775f3b9ba792d`, from fc177379.

**Three subjects** (PLAN.md, "What belongs in the standard library"): ball and stick is the form a whole field draws its molecules in, like a schematic or a map, and serves at least molecular shape and bonding (VSEPR, bond angles, hybridization), polarity and what follows from it (partial charges, bond and net dipoles, why one molecule is polar and its look-alike is not), and organic structure (chains, rings, aromatic bonds, the lone pairs on a functional group), each drawn below.

**The prop shape: the author states what they know, and the component derives the geometry** (the coordinator's decision).

- **The VSEPR form** is a center, its ligands and its lone pairs: `{"center": "O", "ligands": ["H", "H"], "lonePairs": 2}`. Ligands plus lone pairs, the steric number, give the electron geometry (2 linear to 6 octahedral), and the lone pairs take their places first: every shape of 2 to 6 domains, 15 in all with one ligand's (`vsepr` in `scene/src/molecule.ts`). A ligand is `"H"` or `{"element", "order", "name"}`, with order 1, 1.5, 2 or 3; ligands are named by element and order, H1, H2, Cl1, unless named, and the center by its symbol.
- **`angle`** sets a real bond angle over VSEPR's ideal where lone pairs bend the bonds, and means the angle a textbook quotes for that shape: bent and trigonal pyramidal, between bonds; see-saw, between the equatorial bonds; T-shaped, each axial bond from the stem; square pyramidal, apex to base. A bent molecule of four domains spreads its lone pairs as far beyond the tetrahedral angle as its bonds are squeezed under it. On a shape whose angles VSEPR fixes, it is refused, naming the angle fixed and the shapes it bends.
- **The second form** is `"atoms": [{"name", "element", "at": [x, y, z], "lonePairs"?}]` in ångströms with `"bonds": [{"a", "b", "order"}]`. An atom's lone pairs are placed as VSEPR would: as far from its bonds and each other as they go, by letting them repel over the sphere (`placePairs`). Started in the bonds' plane, two lone pairs beside two bonds stayed there, balanced at 81° from a bond; they now start spread across that plane, and settle at 108° from each bond and 115° apart. Coordinates are read as a molecule file gives them, x right, y up, z toward the viewer, so a flat molecule written with z = 0 faces the viewer: read as the 3D components' world (z up), the first methanol drawn showed its O–H edge on and its hydrogens stacked.
- **Bent's rule** fills a trigonal bipyramid: the most electronegative singly bonded ligands take the axial places, so a mixed one draws as it is, not in list order.
- **Sizes:** bonds are the sum of the atoms' covalent radii (Pyykkö), shortened for a double (0.87) and triple bond (0.78); balls are 0.22 of the van der Waals radius, and `"balls"` scales them (3.5 nearly fills space). A molecule fits about 4.4 units across, its reach from its middle to 2.2, with the camera's distance seven times that reach, so a small molecule and a large one read alike; `"scale"` (units per ångström) fixes the size instead, for molecules compared side by side.
- **Turning it:** `yaw` and `pitch` take params, `orbit` works as on any node, and the box is `yawBox`'s, fixed at every yaw, so turning moves nothing beside it. It turns about the central atom, or the middle of the atoms given.

**The default view.** Every shape is drawn in a frame turned so that yaw 0, pitch 15 shows it as it is usually drawn, which matters because most authors write a yaw param starting at 0. First drawn at yaw 25, the trigonal pyramid's back hydrogen hid behind a front one, and seen square on a bent molecule's two lone pairs lie one behind the other. Now: a bent molecule is turned 25° so its lone pairs stand side by side while its bond angle reads nearly true (99.5° on screen for 104.5°); a tetrahedron and a pyramid stand on a tripod with one leg to the front; the trigonal bipyramid's family is tilted 20° toward the viewer (25° for a T and a linear one, whose lone pairs lie nearly along the line of sight); the octahedron's family is turned 25° and tilted 10° so its square shows as one; one bond with three or more lone pairs is turned 35°, looking a little along the bond, so the pairs fan out round it.

**Drawing.** Every part is drawn in depth order, farthest first, so turning keeps every overlap right.

- **A ball** is a lit sphere, a radial gradient from a highlight up and left to a limb 30% darker, under a ring of ink; its element's letter, dark on a light ball and light on a dark one, fades out as a nearer ball comes over it (a half-covered letter warned as text running out of the ball in front; methanol's back hydrogen).
- **A stick** runs from where it enters one ball to where it enters the other, so a ball in front covers its end and one behind shows it entering, colored half and half by its atoms and shaded across, with ink edges. A double or triple bond's sticks are offset on screen, so they read as two or three from every side; an aromatic bond's second is dashed.
- **A lone pair** is a lobe: a bulb and the cone to it from where it leaves its atom's ball, with its two electrons, translucent in `pairColor` (purple). Its size follows its atom's bonds (the bulb's middle at 0.75 of their mean length, its radius 0.28 of it): first sized in ångströms past the ball, xenon's lone pairs hid inside its ball. Its outline stops at its own ball's edge, so where a lobe leans toward the viewer its tint lies over the ball but no line crosses the atom's letter (warned as a line through the "O").
- **`polyhedron`** (0 to 1, for a param to fade in) outlines the electron geometry in faint dashes behind the rest: every bond's far atom and every lone pair's place at the bonds' mean length, joined but for opposite corners.
- **`angles`** arc between two bonds at the middle atom, in their own plane, with the value in degrees as a live readout (one decimal: 104.5°, 90°). The value stands just outside the arc, stepping further out where a ball lies there, or across the vertex, in small steps so it slides as the molecule turns (a square pyramid's arc first put its value on a fluorine; the first steps, 0.6 of its size each, would have moved it in jumps as a molecule turned). An arc fades as its plane turns edge on and is gone by then: at yaw 60, a bent molecule's value had stood over its hydrogens.
- **`charges`**: true marks δ+ and δ− by the sum of each atom's bonds' Δχ (Pauling), counting a bond polar from 0.4, so C–H is not; or `{"O": "δ−"}` by name. Each sits on the side of its atom its bonds, lobes and angle arcs leave clearest (the first, placed outward from the middle, put the oxygen's δ− among its lone pairs, and boron's δ+ on the 120° readout below it).
- **`dipoles`** draws each polar bond's dipole beside it, a crossed arrow toward δ−; **`dipole`** the net one, the sum of the bond dipoles, beside the molecule, to the right of one running up or down and above one running across, parallel to it as seen and as long as the atoms reach along it, clear of the charges. First drawn through the middle, it ran over the oxygen's letter, its δ− and both lone pairs. None is drawn where the bond dipoles cancel, or where the dipole points nearly at the viewer.

**Colors read in both themes.** A molecule keeps its own colors in the light theme (`trueColor`): restated, white hydrogen would turn near black and black carbon near white, as `onLight` flips grays. So every color is chosen to read on both pages: CPK as Jmol gives it, carbon a mid gray (#767676) rather than black, hydrogen a pale gray (#c8c8c8) rather than white, the palest and darkest of the rest moved toward the middle; and every ball is ringed in ink, which the light theme restates, so its edge shows on either page. The test holds every element's color to the contrast check's own measure on both pages (not lost: a ratio of 1.75 or an Oklab distance of 0.15), the rim to 7:1, and each letter to 3:1 on its ball. `#d2d2d2` for hydrogen failed it on white (1.50 and 0.135).

**Errors teach**, each naming its prop: an unknown element with a near miss and the elements known (`"cl"` → did you mean "Cl"), an element's name with its symbol (`"Oxygen" is an element's name; give its symbol, "O"`), a steric number past 6 naming the second form, no ligands, an angle on a fixed shape, an angle that cannot be met with why and the range (`"angle" 130° cannot be met: … three bonds around a pyramid meet at most 120° apart, where they lie flat. Give 30 to 120; VSEPR's ideal here is 109.5°`), both forms at once, `"angle"` or a top-level `"lonePairs"` with atoms, a bond to an atom not given, to itself or twice, duplicate and reserved names (bond1, pair1, angle1, …), atoms less than 0.3 Å apart (`"at" is in ångströms`), an atom's steric number past 6, and angles or charges naming no atom. Ligands, atoms, bonds and angles are strict, so a key they do not take is refused, not dropped. `"polyhedron"` on a molecule of atoms warns, as it has no electron geometry to draw.

**Docs.** The diagrams guide gains a part, `diagrams/molecules` (section MOLECULES, with the full props); the 3d guide's list of standard components names Molecule and sends to it. The manual's index gains Molecule's line in the short form UnitChart's uses, its key props (`center`, `ligands`, `lonePairs`) and one clause, the atoms form and every other prop left to the guide part. Main's manual stood at 44,999 of 45,000 when this merged it, and the line, with its page's heading, cost 143 characters, paid for by redundancy alone (the coordinator's rule: never by dropping what only the manual says). The manual's paragraph pointing to the layout and stage components restated what each one's own line in the index below says: "which places them from the edges alone" (Graph's line: "with no placing by hand"), "who sends what to whom, in order" (Sequence's line, word for word), and "a Checklist of steps, a Scale with a marker, a Timeline of dates, a Timer for a wait and a Dial for a cycle that repeats", each its own line's first words; it now names them. A first cut, before main moved, had instead moved Particles' and Orbit's examples out of their first sentences, which dropped kinds of particle only the manual's line named; it was undone at the merge, and "molecules" left out of the diagrams guide's index line, which the heading `diagrams/molecules:` over Molecule's line says. The manual ends at 44,999.

**Cost.** A frame of the busiest molecule drawn (bent, with lone pairs, an arc, charges, both dipoles and the polyhedron) evaluates in a median 5.7 ms, the octahedral one with its polyhedron in 2.0 ms.

**Pictures**, drawn with the CLI in a temporary home made by `host-local/test/temp.ts` (VIZMODE_TTS=off), every one in both themes, in the session scratchpad `i202-final/`:

- `water-*`: a central O with two hydrogens and two lone pairs at 104.5°, its arc and value, charges and the net dipole; dark, light, and turned by yaw (−60, 0, 60, 120), the arc gone edge on;
- `water-film-*`: a film of a beat: the polyhedron fading in, the angle squeezed from 109.5° to 104.5° with its value following, a focus on one lone pair, then a turn to yaw 120;
- `ammonia-*`, `methane-*`, `co2-*`, `sf4-*`, `clf3-*`, `xef4-*` (each also turned by yaw), and `bf3-*`, `so2-*`, `hf-*`, `pcl5-*`, `brf5-*`, `sf6-*`, `xef2-*`: every steric number from 2 to 6 and every lone-pair shape the brief named, with arcs, the polyhedron, charges, double bonds and dipoles among them;
- `methanol-*` and `benzene-*`: atoms by position, an oxygen's two lone pairs placed by repulsion, and a ring of aromatic bonds, their second sticks dashed.

What reading them changed, each told in its place above: the default view and each shape's frame; the size fitted to the reach (at a fixed 1.6 units per ångström, the first bent molecule was 3 units across and the square planar one 8); lobes sized by their atom's bonds, rising from the ball's edge, their edges stopped at it; the net dipole moved beside the molecule; charges set where bonds, lobes and arcs leave room; arcs that fade edge on, and values that step off a ball; a letter behind a nearer ball left out; coordinates read as a molecule file writes them; hydrogen's gray. The final pictures, drawn after every change, are in `i202-final/`; the earlier ones, which these notes describe, in `i202/`.

**Tests:** `scene/test/molecule.test.ts` (11): VSEPR names all 15 shapes of 2 to 6 domains and each with one ligand, its domains as far apart as the geometry allows (180°, 120°, 109.47°, 90°); the ideal angles, and a real one bent, pyramidal, see-saw, T-shaped and square pyramidal, a pyramid's lone pair on its axis, a bent molecule's lone pairs wider and square to its bonds; bond lengths, names by element and order, keys, and Bent's rule; atoms by position centered, their lone pairs away from their bonds, and alone or across a straight pair of bonds; every refusal above; parts for focus, pulse and Callouts, with anchors at the balls' middles; a pulse swelling one lone pair and a focus lighting one atom; charges, bond dipoles and the net one, up for a bent molecule and none for a linear one or C–H; yaw and pitch from params in a box that holds at every yaw, and an arc fading edge on; both themes; and atoms facing the viewer as written, with a letter behind a nearer ball left out.

**Checks:** lint exits 0. Only the touched tests ran, as the coordinator asked: before the merge of main, molecule (11), circuit (13) and matter (22) in scene and guide-pages, guides and key-props in core (27), 73 of 73, with pnpm check clean; after it, molecule, circuit, unit-chart and the same three in core, 63 of 63. After the merge pnpm check fails in one file it brought, `scene/test/box-shapes.test.ts` (`{center: number[]}` is not a Place, lines 42 and 49), identical on main and untouched here.

**Left, and unverified:**

- Not looked at in the browser viewer, in-chat or hosted: only the CLI's frames and films. The viewer bundle needs `pnpm build` to carry the component.
- A `set` that changes the shape, as a lone pair taking a ligand's place, morphs by key between two frames that may be turned differently (a tetrahedron's and a bent molecule's); not drawn.
- The net dipole sums the bond dipoles alone, by Δχ; a lone pair's own contribution is left out, so where it decides the answer (a pyramid with electronegative ligands) the arrow is the bonds' sum, not the measured dipole.
- A ligand's own lone pairs are not drawn in the VSEPR form; the second form draws any atom's.
- The changelog entry, with pictures in both themes, is owed when this deploys.

## Map: a globe, and territories that turn about a pole (#205; 2026-12-12, session `03a8833d`)

The issue: "Plate tectonics" (…566fa5a2, …3944ced6) hand-traced and hand-rotated its continents in 139 lines, and faked Antarctica's motion, since a polygon holding a pole cannot be turned in equirectangular. Map extended, not a new component; branch from 473c5821.

**The sphere, shared.** Planet's orthographic view (`viewFrom`), its hemisphere clipping (`clipToDisc`), its Douglas–Peucker and ring area moved to `scene/src/sphere.ts`, which both import; Planet draws as before (celestial tests unchanged). New there: `unviewFrom`, `clipLineToDisc` (a line's runs on the near side, nothing along the limb), `rotationAbout(pole, angle)` (Rodrigues, counterclockwise seen from above the pole, as Euler rotations are given), `aroundSmaller` (winds a ring counterclockwise round the smaller region it bounds: an author's outline may run either way, and clipToDisc closes along the limb by winding), and `sphericalMiddle`.

**The props as built.**

- `"projection": "globe"`, orthographic. `"center": [lon, lat]` is the point facing you, default [0, 0]; a param in it turns the globe (`[{"$": "lon"}, 20]`). Size: no "scale", the whole globe fills the smaller of "width" and "height" (height defaults to width: square); "scale" keeps its one meaning on every projection, a degree of latitude's length at the center (so r = scale·180/π, and the same center and scale show the same region at the same size flat or round); a "view" turns the globe to the region's middle and grows it until the region's edge fills the frame. Considered and refused: "scale" as the radius on a globe only, one prop with two meanings.
- On a globe everything draws on the near side only: the sea is the disc, land, lakes, rivers, the grid (meridians meeting at the poles), territories, lines and labels cut at the limb, and the limb drawn in the coast's color. Lines are straight in lon/lat as a flat map draws them (densified a degree apart), or great circles with "geodesic"; "drawn" trims by length over the sphere, behind or not.
- **A place or territory behind the globe** is anchored on the globe's edge, the way it lies: a Connector or Callout to it stops at the outline rather than crossing the near side, and a hidden territory's name is not drawn (its fill keeps its mark, empty, so it comes back round as itself). Considered: the point seen through the globe (a Dot there would sit on the wrong country) and dropping the anchor (a reference to it would fail mid-turn). Not solved: a Dot placed at a hidden place still shows, on the edge; nothing tells a node an anchor is hidden.
- `territories.X.rotate: {"pole": [lon, lat], "angle"}`, the angle a number or a param. Each outline is densified a degree apart in lon/lat first (its edges as a flat map draws them), then every point is turned on the sphere, so the shape is carried rigidly and is right in every projection; `labelAt` turns with it.
- **Flat maps, every territory:** longitudes are carried on point to point the short way (whole turns per point, so an untouched outline keeps its exact numbers). An outline that reaches past 180° from the map's middle is drawn again a turn over, so it shows on both sides, each copy cut by the frame; its edge stops at the frame. One whose longitudes come round a whole turn holds a pole (the side where most of it lies): three turns of it are drawn end to end and closed along ±90 (Mercator's ±85), so the band spans the map, and its edge is the ring alone, not the closure. An outline written across 180° unturned, which drew a band across the whole map before, now draws right too.
- **Anchors:** a territory's anchor and label are the middle of its largest piece as drawn (planar area centroid, as before), so they follow a moving plate; a split territory's goes on its larger side; on a globe, the largest visible piece. I departed from "the centroid computed on the sphere": that would have moved every existing map's labels (the planar centroid is what flat maps used), and on a globe it would put a half-hidden territory's name near the limb rather than on what shows. The sphere's middle is used only when nothing shows.
- `mapProjection` gains `facing(lon, lat)`; on a globe `project` gives the point as seen through it and `unproject` reads the near side.
- **Errors teach, by prop:** a projection not offered lists the three; a globe given both center and view, a center past a pole, a view upside down; `rotate` as a number or with a stray key gives its shape, `{"pole": [lon, lat], "angle": degrees}`; a missing angle says what it is; a pole past 90 names the territory and the prop.

**Cost.** A turning globe renders every frame. With the bundled 1:50m outlines unsimplified it was 197k numbers, 63 ms a render on the frame-cost check's mid phone. Now the world for a globe is simplified per radius in steps (0.8, 0.4, 0.2, 0.1 degrees, 1.4/r), land and lakes under (3·tolerance)² square degrees dropped, and a globe that fits its frame strokes its land's outline with the fill (the limb closure coincides with the limb line), halving the numbers: a 7-wide globe is 10.7k numbers, 3.4 ms, under the 4 ms budget; with rivers and a grid it is 18k and warns. A territory that moves on a flat world map redraws the whole world each frame (248k numbers, 79 ms): the check says so, and the guide says to put moving territories on a second Map over the first, same view and width, land, coast, sea and lakes false (drawn: `seam2-*`, no warning). The same was already true of a "drawn" line on a world map. Followup worth an issue: a nested render that keeps its keys, so Map can keep its world drawn once itself; a `use()` would add a key level and rename every map's marks.

**Unchanged maps.** `map-globe.test.ts` hashes everything four maps drew before (marks, paths, paints, box, anchors, parts: a region with territories, labels, rivers, grid, lines, places; a Mercator world; a Pacific view across 180° with a territory and a geodesic; a centered map with colors and named rivers) against digests taken on 473c5821. All identical.

**Pictures** (scratchpad `i205/`, CLI in a temporary home from `temp.ts`, VIZMODE_TTS=off, every one in both themes):

- `globe-*`: a globe with grid, rivers, a Tokyo–Lima geodesic and Dots, its center's longitude animated -30 to 150; film and still.
- `india-*`: Africa and India on a globe, India turned about an Euler pole in Africa ([30, 0]) from -50° to 0, a Callout on "map.india" following it north.
- `seam-*`, `seam2-*`: Africa turned about [-20, 75] on an equirect world, across 180° and back on the other side; `seam2` the two-Map overlay.
- `ant-*`: a rough Antarctica on a globe seen from the south and on an equirect band side by side, turned about [40, -50] by 0 to 60: closed along the bottom while it holds the pole, a blob once it slides off.

What reading them changed: the frame cost above (the first film's warning); labels and Callouts on hidden places (decided above); a Dots label crossing a territory's name, my beat's, fixed in the beat with "side". The real coast drawn along -90 on a view reaching the pole is the flat map's own, as before.

**Docs.** Map's description gains the globe and `rotate` after its first sentence; the manual's line, that sentence, is unchanged (44,995 of 45,000). The maps part's line names a globe that turns and plates that move about a pole; MAPS gains a paragraph and an example (India turned about [30, 0]) and the overlay; `diagrams/maps` is 6,792 of 25,000. The mapProjection line names the globe and `facing`.

**Tests:** `map-globe.test.ts` (10): the four digests; a globe's center in the middle, 90° away on the limb, the far side not facing, unproject round trip, a tipped center; near-side drawing inside the disc, anchors of hidden places and territories on the limb, hidden names; sizing by width, scale and view; lines cut at the limb and drawn by length over the sphere; rotation keeping distance from the pole, 360° returning, east about the north pole; anchors following a turned territory flat and round, angle 0 where it stands, a Callout on it; a territory across 180° in two pieces and its label on the larger side, and one written across 180°; a cap round the south pole closed along the bottom, still holding it at 40°, slid off at 120°, and an Arctic one in Mercator along the top; the refusals. With map, map-routes, celestial, box-shapes and core's guides, guide-pages and functions: 92 of 92; `pnpm check` and lint pass. `box-shapes.test.ts` had a type error on main (`{ center: [0, 0] }` not a Vec), fixed so `pnpm check` passes.

## The manual as a summary, and search over the manual and guides (2026-12-12)

On branch `worktree-agent-a52b75cdfe0c061e7`, from main at fc177379, with main merged in at 48047bf8 (UnitChart, Molecule). Every model learns VizMode per conversation from `scene_guide`, so what learning costs, in tokens and in effort, is paid in every conversation. With no topic it returned the manual whole: 44,999 of its 45,000 characters.

### Sizes

|                                               | before                                                          | after                                                                  |
| --------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------- |
| the manual, characters                        | 44,999                                                          | 30,899                                                                 |
| the manual, tokens (count_tokens, Sonnet 5.5) | 16,944                                                          | 11,751 (at 30,871 characters, before the poster sentence's last words) |
| `MANUAL_BUDGET`                               | 45,000                                                          | 32,000                                                                 |
| COMPONENTS                                    | 14,864 (5 signatures, 75 lines of key props and first sentence) | 11,935 (12 signatures, 9,856; the rest by name)                        |
| GUIDES (the index)                            | 5,232                                                           | 1,432                                                                  |
| WORKFLOW / EDITING / BEAT / NODES             | 4,902 / 1,912 / 7,155 / 3,900                                   | 3,181 / 837 / 3,961 / 2,516                                            |
| EXPRESSIONS, STYLE, EXAMPLE                   | 2,944, 620, 1,847                                               | unchanged                                                              |

The brief's target was about 25,000. The core signatures alone are 9,856 characters: twelve components, chosen by use (below), and the coordinator's later word was that the core stays inline in full, so a typical first beat needs no lookup. Prose went from about 24,900 characters to about 19,600.

### The core, from use

Component uses were counted over the stories on this computer: the 43 sessions in `~/.vizmode/sessions`, the 85 stories models wrote in the series eval's runs (`~/.vizmode/series-eval`, written from the manual), and the repo's two (`site/stories/sessions/protein-dialog`, `host-local/test/fixtures/story-6502`), 130 stories in all. The review eval's 52 stories are hand-written fixtures for the abuse filter, Text and Dot alone, and were left out. The columns are the stories using it, the stories whose first beat uses it, and its nodes.

| component | stories | first beats | nodes |
| --------- | ------- | ----------- | ----- |
| Text      | 63      | 55          | 450   |
| Dot       | 49      | 39          | 121   |
| Box       | 43      | 27          | 519   |
| Connector | 27      | 13          | 174   |
| Math      | 27      | 18          | 76    |
| Row       | 25      | 13          | 54    |
| Slider    | 25      | 6           | 31    |
| Arrow     | 22      | 12          | 114   |
| Column    | 22      | 5           | 43    |
| Callouts  | 21      | 18          | 33    |
| Shape     | 17      | 9           | 33    |
| Line      | 15      | 8           | 30    |
| Code      | 12      | 3           | 26    |
| Grid      | 9       | 1           | 14    |
| Plot      | 9       | 5           | 11    |
| Cycle     | 8       | 2           | 8     |
| Group     | 6       | 0           | 13    |

Then come Icon and Staircase (4 stories); Blob, Checklist and Keyboard (3); Toggle, Scatter, Page, Scale, Tiers and Sun (2); and Dimension, Tone, Quadruped, Person, PitchClock, Bubble, Timer, Table, Brace and Graph (1). 41 components were never used. Most stories predate most components (Circuit, Map, Molecule, UnitChart), so the count favors the old ones.

**The rule:** a standard component that one story in ten uses (13 of 130) is core: Text, Dot, Box, Connector, Math, Row, Slider, Arrow, Column, Callouts, Shape and Line (`CORE`, primer.ts). Code (12) misses by one; a code story reads the code guide anyway.

### The manual

- **What stays:** DRAW THE THING, WORKFLOW, EDITING, BEAT, NODES and EXPRESSIONS, as a summary of the format; STYLE and the EXAMPLE as they were; the core's full signatures.
- **The rest of the components** are listed by name, a line per guide page (`  diagrams/labels: Notes (a column of notes beside a figure), Dots (labeled points), Dimension (a measurement)`), with a few words beside a name that does not say what it draws (`NAME_HINTS`), as the coordinator decided. Above them, the manual says `scene_guide {"search": "Dial"}` gives a component's every prop, its parts and the section that teaches it.
- **The guide index** is a short line per guide (each guide's `when`, shortened; the parts keep theirs).
- **Nothing was deleted.** What left the manual is in a new guide, `format`, "the beat format in full". Its sections are the story's fields, saying names and code, series, stories and sessions, drafts, editing beats, params, library, data and scenes, the steps in full, timing words, node fields, relations in full, and looking at it: 15,819 characters, in one piece.
  - `core/test/manual-summary.test.ts` holds every sentence the whole manual said (read from the eval's copy, `mcp/eval/manual-before.json`) to being said still: word for word in the manual or a guide, or, for 14 reworded sentences, by the words that now say it.
  - It also holds every component's old line (its first sentence) to being in what search answers for its name.
- **Key props** (#198) left the manual with the lines, so `key-props.ts`, its test and the manifest's `keyProps` were removed: search gives every prop. The meanings they wrote (Dial's `value` and `start`, Math's `colors`, Callouts' `open`) are in the components' descriptions or guides.

### Search

`scene_guide {"search": "…"}` searches the manual and the guides; with `topic` as well it is refused ("give "topic" or "search", not both"). It lives in core (`search.ts`), so the local server, the hosted one and the sandbox answer alike; `model-text.test.ts` now compares four searches across them.

- **Sections:**
  - the manual's, but its component list and guide index;
  - every guide page's, cut at their capital headings and filed under the page that holds them;
  - one per standard component: its signature with every prop and its whole description, then where it is taught, as `(taught in stages › A CYCLE THAT REPEATS)`. That is the first section on its page with `"use": "Dial"`, else the first that names it.
- **Ranking:**
  - BM25 over stems (plural, -ing and -ed forms, and a final e);
  - a heading's words weigh more than a body's, and more the shorter the heading, by BM25's own length term. With the term 179 of 193 sections come first for their own heading, where 174 did, and none is lost;
  - a quoted key (`"pulse":`) three times a word;
  - the score is scaled by how much of the query a section answers, weighed by how rare each word is;
  - how rare a word is counts the sections whose prose or heading has it, and not their examples. Every drawing's example animates something, so each new drawing made "animate" commoner, and "animate a param" left ANIMATING twice as drawings were added. With examples left out it holds with sixty more drawings, and no other search measured moved;
  - a component named comes first, in the order named. It is named when written as its name (`Dial`), or in any case in a query of names alone and words such as "props".
- **The answer:**
  - the best sections whole, best first, up to 6,000 characters and six sections;
  - the best one always, however long;
  - each headed `[page › SECTION]`;
  - then "Also matching:", up to eight more, by where they are;
  - when nothing matches, it says so and gives the guide index and the pages in parts.
- **Examples:**
  - "Callouts Dial" gives both references.
  - "label the parts of a drawing" gives diagrams/labels › LABELING PARTS whole, and names PARTS OF A NODE and six more.
  - "pronounce" gives code › SAYING CODE, format › SAYING NAMES AND CODE and the manual's BEAT.
  - "a node riding along a path" gives motion › RIDING ANOTHER NODE'S PATH first.
- **Speed:** a first search builds the index in about 150 ms; later ones take a millisecond.
- **Descriptions:** scene_guide's, its topic's and a new one for search say that search exists, each under 900 characters. A refused first beat's guide line says it too.

### The eval: `pnpm --filter @vizmode/mcp manual-eval`

`mcp/scripts/manual-eval.ts` is built on the series eval.

- **The server:** `vizmode serve` in a temporary home (`host-local/test/temp.ts`), with `VIZMODE_TTS=off`, both keys taken out of its environment, and a client named claude-ai, so scene_show is listed.
- **The prompts** (`mcp/eval/manual-cases.json`): 12, each a conversation's first message. They are DNS, the derivative of sin, binary search, a bill becoming law, the printing press, a spinning top, a neuron, salt dissolving, a differential, compound interest, the moon's phases, and major and minor chords.
- **The arms:** "before" serves scene_guide as it was at 48047bf8 (its description and topic, no search, the whole manual: `manual-before.json`); "after" is the branch.
- **The measure:** the model's first scene_beat is sent as a draft, whatever it asked; it is recorded, and the run ends.
- **The flags:** `--yes` to spend, `--budget`, `--parallel`, and `--dry-run` with a fake model.
- **The model:** Sonnet 5.5, 24,000 output tokens a call, thinking as the API defaults.

**Round 1** ran 2 runs a case and arm. It stopped at its $10 budget, so the moon's second runs and chords did not run: 21 runs an arm.

| case              | before 1   | before 2   | after 1    | after 2     |
| ----------------- | ---------- | ---------- | ---------- | ----------- |
| dns               | refused    | warned (2) | clean      | refused†    |
| derivative        | warned (2) | warned (7) | refused†   | refused     |
| binary-search     | clean      | clean      | refused    | clean       |
| bill              | warned (1) | refused†   | refused    | cut off     |
| printing-press    | refused    | warned (2) | refused    | warned (12) |
| spinning-top      | clean      | warned (4) | refused†   | warned (3)  |
| neuron            | warned (1) | refused†   | clean      | refused†    |
| salt              | refused†   | warned (1) | cut off    | refused     |
| differential      | cut off    | cut off    | cut off    | clean       |
| compound-interest | clean      | refused†   | refused    | refused     |
| moon-phases       | refused    | –          | warned (1) | –           |

† Refused only for `"draft": "true"`, written as a string. "Cut off" means the model's thinking ran through the 24,000 output tokens before it wrote a beat.

| arm    | runs | clean | warned | refused (of them †) | cut off | lookups before the beat | input tokens to the beat | output tokens | cost  |
| ------ | ---- | ----- | ------ | ------------------- | ------- | ----------------------- | ------------------------ | ------------- | ----- |
| before | 21   | 4     | 8      | 7 (4)               | 2       | 2.7                     | 124,810                  | 16,167        | $5.14 |
| after  | 21   | 4     | 3      | 11 (4)              | 3       | 2.6                     | 110,040                  | 18,508        | $5.47 |

- **Lookups** are mostly the components guide. The manual tells a first beat to draw the thing with a component of its own, so 16 of 21 runs before and 19 of 21 after read `components` and `components/writing`. Beside those:
  - before: 0 lookups in 4 runs, 1 in 13, and more in 4 (mean 1.19);
  - after: 0 in 9, 1 in 7, and more in 5 (mean 0.95).
- **Characters read before the beat:** 74,938 before, 57,365 after.
- **Refusals not marked †, by cause:**
  - before (3): a `cite` with no sources; a Dot's `at` as a string; timing words not in the line.
  - after (7): a poster naming a beat still to come; `beside` with `"at": "centerX"`; `center` as two expressions; `place` on the step; a Callouts label to several parts without its `key`; a `cite` with no sources; `at` on a say.
  - Only the poster traces to what left the manual: its sentence "no "beat": this one".

**What was put back or fixed:**

- **The poster's sentence**, shortened, in the BEAT story line: the poster is in a beat committed or this one, never a beat still to come.
- **`beside` fixes both axes**, now on its line in NODES: "align" or "with" sets the other, never a second relation. The old manual did not say it either; the diagrams guide did.
- **`"draft": "true"`** written as a string now drafts as `true` does (session.ts). 8 of the 42 first beats in round 1 were refused for it, in both arms alike, and no draft is ever named "true". The test is in `host-local/test/drafts.test.ts`.
- A refused first beat's guide line names search.

**Round 2** ran the after arm alone, with the put-backs and the draft fix in, 1 run a case, for $3.02:

- binary-search came out clean;
- dns, bill and printing-press were warned, one warning each: a 0.3 s animate, a label past the frame's edge, and a node 0.23 from the top;
- spinning-top, moon-phases and chords were refused: `origin` outside `place`; an "at" list one word short, with a poster again naming a later beat; and a node placed beside one added later;
- the other five were cut off at the output limit;
- none was refused for the string "true".

The last poster wording ("never a beat still to come") was written after this round and is unmeasured.

**What the numbers say:**

- **Tokens:** the summary reads 31% fewer tokens up front and about 12% fewer input tokens up to the first beat, with fewer lookups beside the components guide.
- **First-try quality is not better:**
  - beats that passed the check (clean or warned) were 12 of the 19 sent before and 7 of the 18 sent after in round 1, and 4 of 7 in round 2;
  - refusals other than † were 3 before, and 7 and then 3 after;
  - of the after arm's refusals, only the poster traces to what left the manual. The rest are format slips that the old manual did not prevent either, and each error names its fix;
  - with 7 to 21 runs an arm, the difference is within noise (Fisher's exact test on 3 of 15 refusals against 7 of 14, p ≈ 0.13).
- **Cost:** output tokens rose 14% in the after arm, and they cost five times as much as input, so a run cost about the same.
- **The decision:** the final manual is the summary, with the two put-backs.

**Spend:** about $13.8 in all:

- round 1: $10.62;
- round 2: $3.02;
- a first launch of round 1, stopped during its first run so it could run in parallel: its one call's cost went unrecorded, a few tens of cents at most.

**scene_library's `names` beside search.** Models reach for whichever the manual names:

- before: 3 scene_library `names` calls in 21 runs, and no search, since there was none;
- after: 7 searches in 21 runs (Icon twice, Dots, Timeline, Planet, and two in words), and no scene_library;
- round 2: 2 searches, and one scene_library `names` call (Dots and Map, after the maps page).

For standard components, search gives what `names` gives, plus the section that teaches the component. Only scene_library:

- lists the session's components, with its own components' hashes and sizes and the data they import;
- gives one of its own components' source, or part of it (`lines`, `find`);
- gives several of the session's own components' props at once (`props: true`).

Search reads only the standard components (library version 0), never the session's own.

**Tests:**

- `core/test/search.test.ts`, 7 tests:
  - every component is found by name, first, with its whole signature and where it is taught;
  - several names come in order;
  - seven queries have the expected first section;
  - the answer keeps to its cap, and the best section comes whole even over it;
  - nothing found says so;
  - the same query gets the same answer twice;
  - 32 facts that left the manual are each found by a query a model might write.
- `core/test/manual-summary.test.ts`, 3 tests.
- `guides.test.ts` and `guide-pages.test.ts`: the index by name, and the core whole.
- `host-local/test/mcp.test.ts`: search over MCP, and a topic with search refused.
- `drafts.test.ts`: the string "true".
- `mcp/test/model-text.test.ts`: four searches answer the same hosted, local and in the sandbox, and the hosted manual's index.

112 targeted tests pass; check and lint are clean.

**Left, and unverified:**

- The eval is small: one model, 12 prompts, 2 runs (1 in round 2), and 3 to 5 runs an arm cut off at the output limit. A larger run (4 runs a case, 32,000 output tokens) would cost about $25 and would settle whether first-try quality differs.
- The final poster wording was not measured.
- STATUS.md still says the manual sits at its 45,000-character budget. vizmode.ai/docs' line for scene_guide now names search.

### Settling it: 4 runs a case, and why first beats fail (2026-12-12, later)

The coordinator asked for the eval priced above, then for the causes of failed first beats across every round, the fixes that are plainly right, and a small round with them.

**The settling run** compared the whole manual with the summary, with the put-backs and the last poster wording in. It ran 4 runs a case and arm, Sonnet 5.5, 32,000 output tokens, and everything else as round 1, for $24.16. `"draft": "true"` was accepted in both arms by then, since it is the server's.

| arm    | runs | clean | warned | refused | cut off | lookups before | input tokens to the beat (mean / median) | cost   | cost per clean beat |
| ------ | ---- | ----- | ------ | ------- | ------- | -------------- | ---------------------------------------- | ------ | ------------------- |
| before | 48   | 21    | 11     | 15      | 1       | 2.9            | 133,924 / 123,449                        | $12.22 | $0.58               |
| after  | 48   | 14    | 14     | 18      | 2       | 2.5            | 106,721 / 96,326                         | $11.94 | $0.85               |

Per case, clean beats before / after, with C clean, w warned, R refused and x cut off:

| case              | before | after | clean before | clean after |
| ----------------- | ------ | ----- | ------------ | ----------- |
| dns               | wCCC   | RRCC  | 3            | 2           |
| derivative        | wwwR   | wRww  | 0            | 0           |
| binary-search     | RRCC   | CRRC  | 2            | 2           |
| bill              | wCCC   | CRwR  | 3            | 1           |
| printing-press    | wwRR   | wCRw  | 0            | 1           |
| spinning-top      | RwCw   | wRww  | 1            | 0           |
| neuron            | RwRC   | RwCC  | 1            | 2           |
| salt              | CCCR   | wCwR  | 3            | 1           |
| differential      | CxCC   | xCxR  | 3            | 1           |
| compound-interest | wCCC   | CCww  | 3            | 2           |
| moon-phases       | RRRR   | RRRR  | 0            | 0           |
| chords            | RCCR   | RCCR  | 2            | 2           |

- **Quality.** The summary is not better, and leans worse:
  - clean first beats were 21 of 48 against 14 of 48 (Fisher's exact test, p = 0.20);
  - clean or warned were 32 of 47 sent against 28 of 46 (p = 0.52);
  - per case, more clean beats before in 7 cases, after in 2, the same in 3.
- **Tokens and cost:** input tokens to the first beat fell by 20% (mean) and 22% (median). Output rose (median 12,349 to 15,025 tokens a run), so a run cost the same, and a clean beat cost 47% more.
- **Reading:**
  - lookups beside the components guide averaged 1.27 before and 0.88 after;
  - 0 lookups in 10 of 48 runs before and 15 of 48 after;
  - the components guide was read in 37 and 41 runs;
  - 14 searches after (half of them for a clock that keeps running, the rest for Dots, Icon, Timeline, UnitChart, Code and a glow); 11 scene_library `names` calls before, and none after.

**Why first beats fail**, over all 150 first beats sent or cut off in rounds 1 and 2 and the settling run. Each cause counts the beats refused or warned for it, once a beat.

| cause                                                                                                                                                        | beats (before / after) | example                                                                                                                     | where the fix belongs                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| a key in the wrong place: `"at": "start"` on a line (6), `"place"` on an add step (2), `"origin"` or `"scale"` on the node (3), `"over"` inside `"play"` (3) | 14 (6 / 8)             | `script[0] (say): unknown key "at"` (the line was `{"say": "…", "at": "start"}`)                                            | accepting what was written, where it means one thing; `scale` on a node left for its message                 |
| `"draft": "true"` as a string                                                                                                                                | 8 (4 / 4)              | `draft: this story has no draft "true"`                                                                                     | accepting it (done earlier)                                                                                  |
| a poster naming a beat still to come                                                                                                                         | 7 (2 / 5)              | `story.poster.beat: there is no beat "slope"`                                                                               | accepting it: the poster stands once that beat commits                                                       |
| a timing word not in its line, or an occurrence it lacks                                                                                                     | 5 (2 / 3)              | `"https" is not a word of line l2`; `"sorted#2": line l2 has "sorted" only 1 time`                                          | the model's; a phrase that is in the line could anchor at its first word (proposed, not made)                |
| a node or part named before the step that adds it                                                                                                            | 4 (2 / 2)              | `node "moon": is placed relative to "orbit.path", but there is no such node; … it plays before step 4`                      | the model's; the error already says which step to move                                                       |
| an `"at"` list a word short or long                                                                                                                          | 3 (2 / 1)              | `"at" lists 3 words for 4 items`                                                                                            | the model's; the error names the fix                                                                         |
| a Callouts label to several parts without its `key`                                                                                                          | 3 (0 / 3)              | `a label to several parts has no one part to be keyed by, so give it a "key"`                                               | the summary's: Callouts' full signature now advertises several parts; the description says the key is needed |
| a component's own code: params it reads that the beat never declares, a syntax error                                                                         | 2 (1 / 1)              | `prop "spike": reads unknown param "spike"`                                                                                 | the model's                                                                                                  |
| `"cite": null` on a line                                                                                                                                     | 2 (1 / 1)              | `script[2].cite: the id of a source in "story": {"sources"}`                                                                | accepting it                                                                                                 |
| two relations fixing one axis                                                                                                                                | 2 (1 / 1)              | `place {"at": "right"} fixes x, but {"beside": …} already fixes x`                                                          | the manual's (now on `beside`'s line) and the error's, which says it                                         |
| one each                                                                                                                                                     |                        | a clock param animated, a set naming a param, a `via` of the wrong kind, a beat key `script_note`, a prop of the wrong kind | the model's                                                                                                  |

Warnings, by the beats they came in: text or a line through text (16); a node at or past the frame's edge (15); a drawing past its `bounds()` (10); text that wraps or runs past its box (7); an animation too quick to follow (4); overlap (3). Each warning names its fix. They are the drawing's, the same in both arms.

**Fixes made, each with a test:**

- **`core/src/tolerate.ts`**, applied to every beat that scene_beat commits or drafts, before anything checks it. The beat is kept as if written exactly, so the committed JSON never shows the loose form. Tests: `core/test/tolerate.test.ts` and `host-local/test/tolerance.test.ts`. It takes:
  - `"cite": null` and `"confidence": null` on a line or an added node as citing nothing; a set's null still takes a citation away;
  - `"at": "start"` on a line as nothing; `"at"` at a word is still refused;
  - `"over"` or `"at"` inside `"play"` as its step's, when the step has neither;
  - `"place"` on a step adding one node with no place of its own as that node's place.
- **A poster naming a beat still to come** is kept, with a note in the answer: "story.poster: there is no beat "orbit" yet, so the latest beat's end stands in until a beat by that name is committed". It becomes the poster when that beat commits, which is how `poster()` already treats a poster whose beat was removed. A poster sent alone still has to name a beat that exists.

**Replayed:** every recorded first beat, sent again as a draft to a server with the fixes, with no model involved.

- Refusals fell from 54 to 29 of the 137 beats sent, and clean beats rose from 44 to 61.
- In the settling run: before, refused 15 to 7 and clean 21 to 27; after, refused 18 to 12 and clean 14 to 19.

The fixes help both arms about equally, and the gap between the manuals stays.

**The small round with the fixes** ran the summary alone, 2 runs a case, for $5.86. Its $4.40 budget let the last batch of six runs start, so it went $0.86 over the $5 asked.

- Results: clean 10 of 24, warned 6, refused 7, cut off 1. That is 42% clean, against 29% for the same manual in the settling run.
- The poster note fired 3 times, each a refusal before.
- What refused:
  - `"at"` lists the wrong length (2);
  - phrases used as anchors, "C major" and "interest on interest" (2);
  - `"#2"` occurrences that are not in the line;
  - a node read before it is added;
  - `"scale"` on a node;
  - a beat key `script_note`.

**Cut-offs** are the model thinking itself out of its budget on a hard drawing.

- At 32,000 output tokens there were 3, all the differential, in both arms (1 before, 2 after); at 24,000 there were 10 in rounds 1 and 2, all mechanism prompts.
- Their thinking (summarized, which changes only what is returned) is about the gears' geometry, which 2D view to draw, and the later beats: 0, 8 and 2 words about the format against 150 to 226 about the drawing.
- Over all the settling runs, thinking was 11,583 characters a run before and 12,155 after, with the same count of words about the format (2.6 and 2.8 a run) and about guides (3.1 and 3.3). Nothing suggests the summary makes a model re-derive the format.
- A real client's larger output budget would absorb them.

**Spend for this part:** $24.16 + $5.86 = $30.02; $43.8 for the eval in all.

**Proposed, not made:**

- A phrase in an `"at"` that is in the line, anchoring at its first word (4 refusals across the rounds).
- `"scale"` (and the other sizing relations) on a node told as a placement, as `"origin"` is (3, all in the summary arm).
- Callouts' description to say the key first where it describes a label to several parts (3, all in the summary arm).

### Decided: the full manual stays, with search (2026-12-12, later)

By the rule the coordinator set before the settling run, the summary manual did not merge: at 4 runs a case it was not better. The branch was rebuilt from main (after main's history was rewritten to drop a test key GitHub's push protection refused), with the work applied as a fresh diff, not merged:

**Kept:**

- search (`search.ts`, scene_guide's `search`, its tests, and the check that local, hosted and the sandbox answer it alike);
- `tolerate.ts` and the poster note;
- `"draft": "true"`;
- the eval;
- vizmode.ai/docs' line.

The eval's copy of the old scene_guide is now `mcp/eval/manual-snapshot.json`, the full manual and scene_guide's descriptions at 48047bf8. Its "before" arm serves the snapshot against the server as it is, so a later change to the manual can be measured the same way.

**Reverted:**

- the summary manual and the `format` guide (the manual is the one source of truth);
- `manual-summary.test.ts`;
- the removal of key props;
- `MANUAL_BUDGET`, back to 45,000.

**The one pointer changed.** Models use what the manual names: with the old manual, 11 scene_library `names` calls and no search in 48 runs. The manual's line above the component index now reads "Not all: before a component's first use, scene_guide {"search": "Callouts"} gives every prop and its guide." scene_library stays the way to a story's own components. The manual is 44,994 characters: main's was 45,000, and the new sentence is 6 shorter than the one it replaced.

**Search, changed for this:** a component named comes whole with the guide section that teaches it, past the 6,000-character cap if need be, within 23,000.

- "Dial" answers with Dial's reference and stages › A CYCLE THAT REPEATS.
- "Callouts" answers with its reference and diagrams/labels › LABELING PARTS (9,399 characters).
- Sections well below the best are now measured against the best section a name did not lift. Before, a name's bonus hid them: "Icon names laptop server lock" gave Icon's reference alone, without the icon list in figures/things › THINGS AND SIGNS.
- The test of facts that had left the manual became one of the searches Sonnet 5.5 wrote in the eval, each finding its section.

**The three proposed fixes, each with a test:**

- **A phrase in `"at"` or `"over"`** that its line says word for word anchors at its first word: "C major", "interest on interest", "l1:on interest". A phrase the line does not say is still refused, and the error now says what an anchor may be (`scene/src/beat.ts`, `scene/test/beat.test.ts`).
- **A size on a node** (`scale`, `width`, `height`, `fit`, `fill`, `sameScale`) is told as a placement, as `origin` is. The error gives the exact `"place"`, a size as a relation of its own beside the place there is: `"place": [{"at":"left"},{"width":3}]`, with a position joining the place's relation and not a size's (`core/src/beat-shape.ts`, `core/test/beat-shape.test.ts`).
  - Told, not accepted. Accepting would rewrite the node's place into a list the model never wrote, and the error says it exactly.
- **Callouts' description** says that a label to several parts, or to a point, needs a `"key"` of its own before its example of one (`scene/src/callouts.ts`, `scene/test/callouts.test.ts`).

**Replay** of the 137 recorded first beats of rounds 1 and 2 and the settling run, as drafts against this branch, with no model involved:

| cause of the first refusal                                                                       | beats | refused before | refused now | clean now      | warned now     |
| ------------------------------------------------------------------------------------------------ | ----- | -------------- | ----------- | -------------- | -------------- |
| all                                                                                              | 137   | 54             | 29          | 61 (44 before) | 47 (39 before) |
| a key in the wrong place                                                                         | 15    | 15             | 5           | 8              | 2              |
| `"draft": "true"` as a string                                                                    | 8     | 8              | 1           | 4              | 3              |
| a poster naming a later beat                                                                     | 6     | 6              | 0           | 4              | 2              |
| other: a prop of the wrong kind, an unknown param, a clock animated, `via`, a component's syntax | 6     | 6              | 6           | 0              | 0              |
| a phrase or an occurrence not in the line                                                        | 5     | 5              | 5           | 0              | 0              |
| a node named before the step that adds it                                                        | 4     | 4              | 4           | 0              | 0              |
| an `"at"` list the wrong length                                                                  | 3     | 3              | 3           | 0              | 0              |
| a label to several parts without a key                                                           | 3     | 3              | 3           | 0              | 0              |
| a cite with no source (`"cite": null`)                                                           | 2     | 2              | 0           | 1              | 1              |
| two relations fixing one axis                                                                    | 2     | 2              | 2           | 0              | 0              |

Notes on the replay:

- The beats clean or warned before are unchanged.
- The 5 phrase-and-occurrence refusals are words the line never says ("https", "Earth", "scattered", "first") or an occurrence it lacks, which the phrase fix does not cover.
- The phrase fix shows in the round with the fixes: of its 23 first beats sent, the two refused for a phrase ("C major", "interest on interest") are now clean (7 refused before, 5 now).
- The Callouts description and the size message change what a model writes next, not what a recorded beat was. The replay cannot show them, and they are unmeasured.

**Tests:** 239 targeted tests pass (core: guides, guide pages, key props, search, unvoiced, functions, tolerate, beat shape, story; scene: beat, callouts, say; host-local: mcp, drafts, tolerance, rejections; mcp: model-text). Check is clean. Lint is clean in this work; on the branch's base, main's `auth/test/billing.test.ts` failed `oxfmt --check`, which main's next commit (1247057e) fixes.

## Map keeps its world drawn while territories move, and a node at a place behind the globe fades (#217; 2026-12-12)

Found while building #205. Branch from 73e7cd97.

**1. The world drawn once.** A territory turned by a param, or a line drawn on by one, made Map's render read the param, so each frame drew the coasts again: 255,854 numbers, 82 ms a frame on the check's mid phone, and the check warned. The guide's workaround was a second Map overlaid.

- **The mechanism: parts of a render kept apart** (`scene/src/memo.ts`, `keptPart(name, props, ctx, draw)`). It is general. Map's own split was considered: a cache inside map.ts keyed by the world's props. That would be a second memo beside #199's, with its own limits, its own font-retry scope, and its own handling of rivers' warnings. It would also be invisible to the cost check, which would go on counting the world every frame. Extending #199 gives any standard component the same keeping, under the same rules.
  - A part is kept with what it read: each top-level prop it touches (a Proxy on the props, as `ctx.params` is one), and what it asks its context, recorded through a second recording context over the render's own. It is taken when every read holds. Its context reads are asked again through the render's context, so the render reads them too, kept or not, and its warnings are given again.
  - _Which props were given is a read too_ (2026-12-16). A part that spread its props (`{ ...q, glide: 0 }`), looped over them or asked `Object.hasOwn` read only the props it was given, by name, through the proxy's `get`. A prop that a later show gave and the first lacked, a mood or a color, was never read, so the part was taken as it was and drew stale. Callers worked round it by reading props one by one through a view. Now the proxy answers `ownKeys` and `getOwnPropertyDescriptor`, and the first of them a part asks records the names given, joined, as one read (`inputKeys`); a part holds only while the same names are given. It records no read of any one name, so a view that answers a pose prop itself and spreads the rest (Cephalopod's, Anuran's) still leaves the pose unread. `memo.test.ts`: a part that spreads its props draws again for a prop an earlier show lacked, and a view that answers a prop keeps it unread. The workarounds in Gastropod, Crustacean and Annelid are gone, and the comments warning against a spread in three other plans with them.
  - Kept in the component's store beside its renders, under the node and the part's name, 4 results each, with the same limits and the same font-retry scope.
  - What it returns goes where the render puts it, so **no key changes**: `m/land` stays `m/land`. A nested render (`use()`) would have added a key level.
  - **Its cost is told apart.** The render's own cost leaves out the parts' ticks, cells and size, and each part is told as a `RenderCost` with `part` and the `props` it read. `frame-cost.ts` counts a part only when the params read by those props' expressions (`paramsReadByProps`, new in param-use.ts), or the params it read itself, move. So a turning globe still counts its world, and a plate on a still map does not.
  - Not kept: a part inside a part (it draws), and a part that reads another node's drawing (as for renders).
- **Map** draws its world in two parts, the layers beneath the territories (sea, grid, land) and those over them (lakes, rivers, coast), in the same order as before. `drawGlobe` folded into the same render: each part draws flat or round. Each part computes its own frame from the props it is given, never from a value of the render's.
- **Measured** (`host-local/e2e/plate-bench.ts`: the check's warning, what it counts as `a` moves, and the median of 120 frames' evaluation on the M1 Max, under a load average of 30 to 380 from other sessions):

| case                                               | numbers drawn again, before → after | modeled, mid phone        | evaluation a frame, M1 Max                         |
| -------------------------------------------------- | ----------------------------------- | ------------------------- | -------------------------------------------------- |
| Africa turned on a flat world map, 12 wide, rivers | 255,854 → 2,390                     | 82 → 0.8 ms; warned → not | 7.2–7.5 → 1.0–1.3 ms (base and branch alternating) |
| a geodesic line drawn on over the same map         | 254,005 → 408                       | 81 → 0.1 ms; warned → not | 7.0 → 0.9–1.8 ms                                   |
| the old overlay (two Maps)                         | 2,391 either way                    | 0.8 ms                    | 1.1–2.2 ms either way, within the noise            |
| a turning globe, 7 wide                            | 10,584 either way                   | 3.4 ms                    | 0.4 ms either way                                  |

The plate now costs what the overlay did. A turning globe with a grid or rivers still warns (5.4 ms with a 30° grid; 18k numbers with rivers and grid, as #205 found): its world turns, so it is drawn again, and the check says so.

- **The guide** loses the overlay. MAPS says the world beneath stays drawn while plates and lines move over it.

**2. A node at an anchor behind the globe.** Decided on principle: an anchor may say how much of it shows, and placement reads that.

- **`Component.shown(props, ctx)`**: the anchors that do not wholly show, and how much of each does, from 0 to 1. It is general, not a Map case: any component whose anchors can be hidden (a far side, a cutaway, an occluded part) can say so. Evaluate carries it on the node's info (`NodeInfo.shown`), and `ctx.nodeInfo` gives it to components.
- **Placement reads it.** A node whose place puts it at such an anchor, by `"origin"` or `"on"` naming it, or by an `"origin"` or `"center"` expression that reads it (`@world.lima`, or `@world.lima + [0, 0.3]`), has its opacity multiplied by the least of them. Its box stays, so nothing placed against it moves.
- **Dots** fades a dot at such an anchor, and a hidden dot's label takes no room from the others' (it waits unplaced on its right).
- **Map's** places and territories on a globe: a place fades over the last 0.1 of its depth toward you, about the last 6° before the edge, where it is drawn within half a percent of the outline anyway, so a turning globe takes a Dot over the edge smoothly. It is 0 behind. A territory's anchor fades by the depth of its middle as drawn, and is 0 when none of it shows. A flat map says nothing, so no flat map changes.
- Connectors and Callouts to a hidden place still stop at the outline, as #205 decided. A Text placed beside a faded Dot does not fade: it is placed against a box, which stays. Dots' labels, which the guide uses for places, fade with their dots.
- Considered: a boolean "hidden" flag. It would pop a Dot out on the limb as the globe turns, where a share fades it.

**Unchanged drawings.** Before anything changed, `map-layers.test.ts` pinned, on 73e7cd97, everything Map draws and offers for four new maps (a plate turned across 180° on a world map with rivers, grid and a line drawn partway; a globe with every layer, a turned plate, a geodesic and places on both sides; a zoomed globe whose coast is stroked apart; a Mercator view with layers recolored and off), and a whole frame with a Dot and Dots at places that face you on a globe and a Connector to one behind. All identical after, as are #205's four digests. Kept against drawn whole (`keepRenders(false)`): identical frames, keys, anchors, parts and issues at four angles. No local session uses Map, so there was nothing more to replay.

**Pictures** (scratchpad `i217/`, `cli.ts frame --width 1600`, a temporary home from `temp.ts`, VIZMODE_TTS=off, both themes; I looked at each):

- `plate-a{0,30,60}-*`, `plate-film-*`: Africa and India turning on one flat world map with rivers and a grid, no overlay; committed with no frame-cost warning.
- `globe-lon{120,172,176,200}-*`, `globe-film-*`: a ring Dot at Delhi and Dots at Cairo and Tokyo on a globe turned from 40° to 230°: Delhi whole at 120, at the edge at 172, fading at 176, gone at 200, with Cairo gone too and Tokyo still facing.

**Tests:**

- `scene/test/map-layers.test.ts` (9): the four digests and the dotted frame; a turning plate and a line drawn on keep the world (2 parts drawn, then 6 taken), and a prop beneath draws only that part again; kept and whole frames identical under the same keys; the cost told by part, with the props each read; which anchors a globe says do not wholly show, and a flat map none; a Dot hidden by origin, by a center reading the place, by an origin computed from it, and by a territory turned away; the fade as the globe turns a place over the edge and back; Dots fading a hidden dot with the others' labels unmoved.
- `scene/test/memo.test.ts` (3 more): a part drawn again only when a prop or param it reads changes; a kept part gives the frame, warnings and reads a drawn one does; its cost told apart, the render's own leaving it out.
- `host-local/test/frame-cost.test.ts` (2 more): a plate and a line moving on a world map, not warned of; a globe turning with rivers and a grid, still warned of.
- With map, map-globe, map-routes, celestial, zoom, labels, computed, box-shapes, temp, and core's guides, validate, naming, guide pages, key props, functions, search, beat shape, and mcp's model-text and host-local's idioms: 279 targeted tests pass. `pnpm check` and `pnpm lint` are clean.

**Left open:**

- `keptPart` is for standard components. An authored component cannot call it yet; the frame-cost warning still tells authors to give what moves a node of its own.
- A turning globe with a grid or rivers still warns. Its world moves, so it is drawn again; a coarser globe grid would be the next cut.
- A node riding `"along"` a list of anchors, one of them hidden, does not fade.

## 2026-12-13: the knee series' report (coordinator)

One hosted report: a Claude Code session that built a five-story series on knee replacement for clinicians and patients ("TKA basics"). It drew custom knees in three views, used versions, sweeps, Callouts, tables, cites and a series library. It filed one long report: what worked, bugs, friction, missing fundamentals, medical needs. Acknowledged with `review feedback ack`.

**Fixed now** (aca4fac4), each reproduced by a test that fails without the fix:

- a one-beat draft carrying `"id"` couldn't be drawn by scene_frame. It was planned with the slug as a beat key, so the session gave up on slugs after its first beat;
- scene_frame with `sweep` dropped `region`. The tool kept only `columns` of what it was asked.

**Filed:**

- #219 time to try a control (with the viewer's own experience, below);
- #220 drafts: read back, step replace and insert, discard;
- #221 Angle;
- #222 group opacity as one layer;
- #223 union, difference and split-by-line shapes;
- #224 Callouts' rough edges;
- #225 Table backing and fit;
- #226 carry restoring params;
- #227 text on a phone;
- #228 the anatomy program's next steps;
- #229 clinical review;
- #230 a printable handout.

**Declined, with reasons:**

- **"commit if clean"**: a draft exists to be looked at, and a beat that needs no look can be committed directly.
- **chaining calls in one batch**: calls are independent, as the guide says.
- **a library edit reaching back to first use in the same call**: committed beats are history; #187 reaches them by replacing the first beat that uses the component.
- **two vocabularies from one story** (patient and clinician): the narration differs too, so two stories in a series sharing a library is the shape. Revisit if doctors ask.
- **reviewer comments per beat**: not yet.

**Partly a guide gap:** a series has a page on the site (/series/<id>), but no tool gives the model its link. To fix directly.

**Time to try a control (#219).** The viewer who watched one of these stories found the slider gone before they were done with it. They liked that the narration kept explaining while they slid. Decided:

- no automatic pause on touching a control;
- a story never moves a param, or removes a control, while the viewer is holding it. That is state, not a timer;
- time to try is given semantically, by an invitation line and a named rest that narration resolves, never seconds;
- a lint for a control removed while what it drives stays.

## 2026-12-14: a replaced beat keeps its scene, every word a step names is its line's, and carry brings back params (#235, #226)

From githost's explain sessions (#235, 2026-12-13) and the knee series' report (#226). Each defect was reproduced first by a test that failed on fac140ce.

**A beat replaced whole kept no scene.** `{"replace": "b2", "script": [...]}` without `"scene"` committed b2 with none, so it went on in the scene before and inherited its nodes. Nothing said so. `"scene": null` meant nothing: the shape check refused it with the generic scene shape.

- **Decided:** a replacement that gives no `"scene"` keeps the one its beat opened, and its answer says so in one note: `scene: b2 keeps the scene it opened, "side" ({…}), since this replacement gives no "scene"; "scene": null beside "replace" drops it, and b2 goes on in the scene of the beat before`. `"scene": null` beside `"replace"` drops it; on a beat that replaces none, it is refused, saying what it is for.
- **Where** (`#plannedIn`, session.ts): every route a replacement takes, sent whole, drafted, committed from a draft, or in a change set, is planned there, so the rule holds for all of them. The draft keeps the body as sent, so its commit keeps the scene the same way.
- **Edits that take a scene out drop it.** A patch's edits apply to the beat's JSON, scene and all; with the rule above, edits deleting `"scene"` would have kept it. `resolvePatch` now writes `"scene": null` when the edits took the committed scene out, and a draft's edits that take out a scene the draft gave do the same (`#revised`).
- The tool's `scene` field takes null, and the manual's replacement line says "keeps its components and scene unless it sends them ("scene": null drops it)".

**A word a step named that its line no longer said committed.** "reads" after the line was reworded to "read". The cause was #133's loose match (2026-12-06), not edits, drafts or "l3:": a word not said exactly is matched to one form said in the line, and that form may be the word with a plural ending taken away or added. `pluralOf("reads", "read")` holds, so "reads" bound to "read" without a word. It is the same for any ending on a stem of 3 or more letters, in "at", in a list of words, and in "over".

- **Decided:** every word a step names must be a word of its line. A word still names its line's word in any case, with the punctuation around it, or with a possessive's 's ("Nvidia" for "Nvidia's,"): those change nothing about which word it is. An ending added or taken away makes another word, and the commit is refused naming the step, the key, the word, the form the line has and its words: `step 2 (add "eye"): "at": "reads" is not a word of line l1, which says "read" there; name a word as its line says it. Its words: the, sensors, read, light`.
- **Committed stories play as they did.** The fold still binds such a word to the form the line says, and reports it apart, as `Folded.inexact`; only a check refuses it. A replacement keeps one its beat was committed with while the step and the line that says its word are both as they were, so a story change or a bare replace of an old beat still commits; a change to either refuses it. Later beats checked again after a replacement are not refused for one. Of the 43 local stories (238 beats), 2 beats have such a word ("arrow" for "arrows", "l2:subject" for "subjects"); they play as before.
- **A number** is the words its commas part: "38,563" is "38" and "563", as `wordsOf` always split it. Its error now says so: `A number's commas part it into words: "38,563" is "38" then "563"; name the first.` The motion guide's ONE BY ONE says every word "at" and "over" name is one its line says, as it says it, and gives the number.
- **A bare module import** (`from 'palette'`) is already refused with `imports "palette"; import a session module by its path, "./palette"`, now pinned through a session. The components guide's SHARED CODE adds "never the bare "name"".

**carry brings back the params a node called back reads** (#226). A node "carry" calls back from an earlier scene now brings back the params it reads, and those they read in turn, at their values as that scene ended (`PastScene.params`, `openScene`). Before, one removed since was an error (`carriedReads`), and one declared afresh since for another use drew at the new value. Carrying stays explicit: a param nothing carried reads stays dropped.

- **Which:** read generously (`namesIn`, then `withSources`), as a new scene decides what it keeps, so a Plot's formula brings its params back too.
- **Not brought back:** a param the beat declares, which is its own; the story's measure (`"scrub"`), which only rises; and a param the scene being left still reads. That one never left, so there is nothing to bring back, and in a story that turns between views of one joint, front, side, front, the angle the side view moved is the angle the front view should show. Restoring the front's old value would rewind it. One the scene being left dropped is brought back.
- **Told:** a note on the check and the commit, one a node: `scene: "arm", called back from scene "front", brings back the param it reads as that scene ended: "angle" at 0.8; declare it in this beat's "params" to start it otherwise` (`Folded.restored`, put in the plan's notes). The readout's params line lists them, as the scene reads them.
- **Committed stories:** the only drawing this can change is a node called back reading a param declared afresh since and dropped again. Of the 43 local stories, 4 params come back with called-back nodes, and none changes value.
- **Docs:** the manual's carry line says the nodes return "params and all"; the motion guide's SCENES and the interaction guide's PARAMS give the rule. The manual is 44,989 characters (budget 45,000), after "Send a structural change alone." lost "not in a batch", "A component the story has may be used" its "the story has", and "the params" its "the".

**Tests:**

- `host-local/test/beat-checks.test.ts` (new, 14): a replacement keeps its scene and says so; `"scene": null` drops it; a scene of its own replaces it; edits that take the scene out drop it; a draft keeps it and commits so; a draft whose edits take its scene out drops it; a change set, both ways; null on a new beat refused; a reworded line refusing its step's word; at, a list and over refused for a new beat; possessive, punctuation and capitals still named; a story committed under the looser rule drawing as it did, a story change and a later beat committing, an edit to its line refused; the number and its error; the bare module import refused and "./palette" committed.
- `scene/test/scoped-params.test.ts` (6 in place of 1): a removed param comes back as the earlier scene ended; one declared afresh and dropped again comes back at its old value; derived params with their sources; one the scene being left reads stays as it is; the beat's declaration wins; what is not carried stays dropped. The test that called a removed param an error now checks the restoration.
- `host-local/test/scoped-params.test.ts` (1 more): front, side with the angle removed, front again with the arm carried back: the note, the params line and the arm drawn at 1.5.

**Checks:** `pnpm check` and `pnpm lint` exit 0. Targeted runs: scene's whole suite, 1,601 tests; core's whole suite, 350; host-local's beat-checks, scoped-params, carry, drafts, story-edits, refresh, rejections, step-edits, reserved-words, readouts, readout-changes, idioms, mcp, session, current-source, after-commit, tolerance and drop, 229. All pass. No test reached ElevenLabs or Anthropic.

## Drafts read back and discarded, and a component fix that reaches the whole story (#220, #231; 2026-12-14)

Two decisions from triage, implemented together because both live in scene_beat's draft and library paths (`core/src/session.ts`, `core/src/tools.ts`). Both hosts run them unchanged: the local server and the hosted Worker each wrap the same `Session`, and a story's drafts are stored through the one `saveDrafts` both stores implement (`drafts.json` beside the record locally, the `Draft` table on the Durable Object), always written whole. No host code changed but the CLI's.

**#220, as narrowed in its triage comment.** About a third of one hosted session's edits to its drafts needed a second try, because the model could not see what it was editing.

- **Reading a draft back.** `scene_get {"beat": "<draft id>"}` answers with the draft as stored, in exactly the text its `"edits"` change (`draftText`, one step per line, its slug included and its place and library left out), so an edit copied from it applies. A draft of a list shows each operation labeled as an error names it, `beats[1] ("replace": "b1"):`, each in the text `listEdits` matches. Its own components follow, whole: a draft's components are its own until it commits, scene_library reads only committed ones, and edits beside its id go to them, so nothing else would show them. Its data is named, not shown, as scene_library does. A draft already committed answers as the beat it became.
- **Discarding.** `{"discard": "<id>"}`, or a list of ids, alone (`Session.discard`, queued with every other call of the story). Every id must name a draft not committed, or none goes. It is removed from the list, not marked, so it never takes one of the eight places from a live draft; a later commit or revision of it is told the story has no such draft, "an older one is gone, as is one discarded". A committed draft is refused with `{"remove": "b1"}` as the way to take the beat out. The readout's drafts line now ends with how to read and drop one.
- **Not built:** step-level replace and insert, as decided. scene_beat stays annotated read-only: a draft is the model's work, never the user's, so dropping one loses nothing the user had.

**#231, a component fix that reaches every beat that uses it.** Two programs (#220's knee series and githost's explain sessions) each followed a component fix with a replace of its first use. The knee entry above declined this the day before; the maintainer's triage of 2026-12-14 took it, because two programs reported the same second call, and reaching is no more than replacing each beat, which an owner may already do.

- **`"reach": "story"`** beside `"library"`, on a new beat, a `{"replace"}` or a draft (`#reachBack`): every earlier beat whose version has a component, module or data the call sets, in another source, is rebuilt with the new one from the first of them on, before the beat itself is planned over them. It is the machinery a silent upgrade (#187) already used, with validation in place of the comparison: `#recheckLater` with `same` false, bounded now by `until` so a replacement's own beat is left to its plan. A beat that brought the component in has its copy made the new one, later copies give way (`withSets`), a component reaches from its own first use and never into a beat that never had it, and the beat and the beats after it are planned as ever over what that leaves.
- **"As if each had been replaced", and what it keeps.** Each reached beat is validated with the new version, and one that fails refuses the whole call: `b1, as committed: after step 2 (add "w"): node "w": Water: prop "r": Too small: …`, then a line saying what reach did and that leaving it out holds the change from the beat on. Unlike a replacement, a reached beat keeps its commit time, reply and lines, as the beats after a replacement do, since nothing in its script changed: its narration stays and viewers' events on it stay attached. Viewers get one `replace` with them. Undo takes them back with the change.
- **No refusal for a shared or published story**, as decided: reaching is replacing each beat, which an owner may already do, under the same checks.
- **The change alone**, `{"library": {…}, "reach": "story"}`, goes as a replacement, as committed, of the latest beat that has every component it names (`#reachAlone`), so one call fixes a component everywhere; a component no beat has is told to go with the beat that first uses it. Not in a `"beats"` list, which checks its beats in one pass of its own: there it is refused, saying to send the change with reach first.
- **The answer names the beats reached**, as a note: `reach: Water as b3 has it reached b1–b2, every beat before b3 that had an older one; each was checked again with it, as if replaced, and still works`. A component new in the call is not named.
- **The default stays:** without reach, a change holds from its beat on, and earlier beats that would look different keep their version. The note that says so now offers reach, or, once committed, a bare replace of the first beat that would change: `To bring it to the new one too, send "reach": "story" beside the change, or, once it is committed, {"replace": "b1"} alone`.

**A defect found on the way, fixed at its cause.** `withSets` lost a later beat's drop. A beat that dropped a component (`"Water": null`) after an earlier one set it had its null treated as an older copy, which gave way, so after a replace of the first use (or a silent upgrade) the dropping beat's version had the component again. A drop now stays a drop; `reach.test.ts` reproduces it with a replace and with reach.

**Also stale and fixed:** five places in the guides still taught `"at"`, `"sweep"` and `"parts"` on a draft, which moved to scene_frame with the change sets; they now say scene_frame on the draft's id.

**The manual and descriptions.** WORKFLOW's draft bullet says scene_get reads a draft and `{"discard"}` drops it; EDITING says reach in one clause. The manual was 44,984 of its 45,000 characters, so the room came from the draft bullet's own sentence on what a draft holds and from "scene_frame and scene_film draw a draft by its id" folded into the scene_frame bullet: 44,996 after. The components guide (`components/changing`) has the whole: how and when to use reach (a fix, a component wrong wherever it appears; not a change the story shows), its two forms, its refusals, and the draft's read and discard. scene_beat's schema has `reach` and `discard`; scene_get's `beat` names a draft. The CLI's `vizmode beat '{"discard": "d…"}'` drops one.

**Tests:**

- `host-local/test/reach.test.ts`, a suite for reach (8): with a new beat (ids, keys, lines and commit times unchanged; viewers told `replace b1 b2` then `beat`; undo takes it back), with a replacement, the change alone and its refusal, refused whole naming beat, node and prop with the record unchanged, components first used in different beats, a drop kept (the defect above), a draft that keeps, shows and commits its reach and one revised to add it, and its own refusals.
- `host-local/test/drafts.test.ts`, a suite for #220 (4) and one over MCP: the text read back and an edit copied from it, a list's operations, discards stored and all-or-none, the refusals; over MCP scene_get's answer and scene_beat's discard, word for word.
- `mcp/test/worker.test.ts`: a hosted draft read back after its object's eviction, its component after it, discarded, and still gone after a second eviction.
- The notes' new wording in `session.test.ts`, `refresh.test.ts` and `reach.test.ts`; the guides' in `guides.test.ts`.

## Reviewing a story: every beat's end in one sheet, with its lines and the versions drawn (#237; 2026-12-14)

Reported by githost's lead, reviewing a seven-story series, and by the knee series' session: a story cost one scene_frame call a beat to review, its narration was read apart from its pictures, and a frame drawn during a commit could show the story from before it.

**1. The story's sheet is a form of scene_film.** No new tool: scene_film already draws a story over time, and each new tool is one more for the model to learn and choose among. `"story": true` draws each beat's end, as scene_frame draws it, in the story's order, each tile labeled with its place and id, and the scene a beat opens ("9. b9 · scene incubation"). The argument shape follows the tool's own:

- `"from"` and `"to"` already narrow a film; with `"story"` they name beats instead of words. Paging needs nothing new.
- `"beat"` already takes a draft's id; with `"story"` it takes only that, and draws the story as the draft would leave it (a change set's whole outline, the beats it writes marked "as draft d… writes it"). A slug there is refused, naming `"from"`.
- `"large"` keeps its meaning: two to a row.
- `"frames"`, `"cut"` and `"params"` are a film's, and are refused with `"story"`, by name. Params differ from scene to scene, so one override across a story would fail on most beats.
- Considered: `"beats": "all" | [slugs]`. It names a subset the range already reaches, and adds a field the description has to teach.
- Considered: a `beat` of `"story"`. A slug may be "story".

**How many beats fit.** 12 to a sheet, four to a row in three rows, each tile about 400 pixels wide at the sheet's 1600 (`STORY_SHEET`). A picture reaches the model at about 1.15 megapixels; 12 tiles is about 96,000 pixels each, where a scene's titles and labels still read (`hen-1.png` below). With `"large"`, 6 in two columns, about 550 pixels each once scaled. The answer says where the next sheet begins: `"from": "b13" draws the next`. 24, a film's most, is 262 pixels a tile, which shows motion but not text.

**2. The narration beside the picture.** The sheet's answer lists each beat as numbered on its tile, with its version, the scene it opens, and every line as captioned:

```
The story, beats 1 to 6 of 8, each at its end, left to right and top to bottom, labeled with its place and id. "from": "b7" draws the next. Each beat's version, the time it was committed, and its lines:
1. b1 of 04:15:53
  l1: Here is a five-line Rust program that the compiler refuses to build.
  …
3. b3 of 04:17:41, opening scene "pipeline"
```

scene_frame of one beat does not list its lines: frames are taken while writing, when the model has just written them.

**3. Which version was drawn: the race was real, twice over.** Reproduced before any change (the test's first two cases):

- **A frame sent after a change drew the story from before it.** A frame or film of committed beats ran beside the queue of changes, not after it. Only a draft's frame waited its turn. `submit` of a replacement and then `frame` of that beat, with the submit not yet awaited, drew "b1 at its end, after all 2 steps": the replaced beat.
- **A frame drawn while a change was being stored could show a change that never committed.** A change puts its beat in `record.beats` in place, then awaits the store. A frame meanwhile drew it, "after all 4 steps"; the store failed, the change was taken back, and the session said nothing was committed. That broke "never show a broken state".
- **The cause, and the fix.** Pictures of committed beats now run `#asItStands`: after every change sent before them is done, committed or refused, over a copy of the beats taken at that moment. They hold up no change, since they change nothing, so a frame at a word waiting for its narration delays no commit. A change sent after a picture runs while it draws but never mixes into it, since the picture draws from its copy. Promise reactions run in the order they were added, so the copy is taken before any later change starts.
- **Naming the versions.** A beat's version is the time of day it was committed, UTC, to the second (`versionName`). It is already the identity a beat's version has (`BeatEntry.committed`), and a time also says which of two came first. A commit's answer says it: "committed b3 at 14:05:40.", "replaced b3 at 14:05:40, which keeps its id.", "…, as one change at 14:05:40." when a change set wrote or restored beats. Every frame and film says `versions drawn: b1 of 14:01:02, b2 of 14:05:40.`: the beat drawn and every beat before it, since each one's end is drawn on what the ones before it leave. A draft's own beat is "b2 as draft d3f9a2b writes it". The sheet gives each beat's version on its line.
  - Considered: a hash of each version. It is as exact, but says nothing about order, and is a new token to teach.
  - Considered: a story revision counter. Exact and short, but a new persisted field that every path that changes beats must keep (append, replace, change sets, undo), where commit times are already kept.
  - Beats a change only moved to new components keep their commit time (#187's carried edits). The beat whose change moved them is drawn too, with its new time, so the picture still tells.
- **Not in scene_frame's description:** it is at 885 of its 900 characters, and the line `versions drawn: b1 of 14:01:02` beside "committed b1 at 14:01:02" says itself.
- **A change that lands while a picture draws** is said: `note: the story changed while this was drawn, from b1 on, so it shows the beats as they stood before: draw it again to see them as they are.`

**Both hosts.** The hosted service runs the same Session and the same registerTools in each story's Durable Object, so the fix and the form are the same there.

**Pictures** (scratchpad `i237/`, copies of two local sessions in a temporary home, `cli.ts film --story`; I looked at each):

- `hen-1.png`, `hen-2.png`: "From hen to egg to chick", 14 beats, as two sheets. Titles, part labels, the hour readout and the slider read at 400 pixels a tile; the two scenes start at tiles 1 and 9.
- `rust-large.png`: "How Rust's borrow checker works", 6 beats two to a row, as `"large"` draws them. Code and MIR are legible.
- `rust-light.png`: the same story's 8 beats in the light theme.

**The manual and the site:** the manual's line on scene_frame and scene_film names the story's sheet, and /docs/tools says scene_film reviews a whole story too.

**The CLI:** `film --story [--from b13] [--to b20] [--frames 12] [--beat <draft>] [--light]` prints each beat's version and lines beside the sheet's path; `frame` prints the versions drawn.

**Tests:** `host-local/test/story-sheet.test.ts` (8):

- a frame and a film sent after a replacement, before it is done, draw it, and name its version;
- a frame drawn while a store fails shows the beat as it stands;
- a change committed while a frame draws stays out of it, and the frame says so;
- over MCP, the version a commit's answer names is the one scene_frame, scene_film and the sheet name, and `"frames"` and `"cut"` beside `"story"` are refused by name;
- the sheet: every beat's end in order, with its version, scene and lines; a tile drawn as scene_frame draws the beat;
- paging with `"from"`, `"to"` and a page's size, and the errors for a range backwards, a missing beat, and a slug as `"beat"`;
- a draft's story, and a draft's frame naming its own beat;
- an empty story.

Tests that matched a commit's answer word for word now allow its time; model-text's comparison of hosted and local answers sets commit times aside, as it does sessions' names.

Run: the new file with host-local's drafts, mcp, story-edits, reach, after-commit, series, pictures, check-moments and fork tests and core's guides, and mcp's clients, first-reply, after-commit, narration-retry, pictures, worker and model-text: all pass. One worker test's request timed out once at 60 s while other sessions loaded the computer, and passed when run again. `pnpm check` and `pnpm lint` are clean.

**Fixed on the way:** `committedWhat`'s doc comment sat above `setWhat`.

## The frame-cost check counts what a frame builds, by identity (#240; 2026-12-16)

Found while posing a coral's polyp from kept shapes (notebooks/assets.md, 2026-12-16): the check (#199, above) read about nothing for a drawing that builds thousands of new numbers each frame.

**The defect.** A render's size was the size of its whole drawing less the sizes of its parts kept apart (`keptPart`, #217). Map's world is a part beside the territories, so subtracting it left the territories. A coral's close view or section is different: the polyp, drawn all the way out once, is a kept part, and each frame the render returns the same drawing with some shapes swapped for new ones, posed for `extend`. The posed drawing holds most of the part's shapes, so subtracting the part's size from it netted the swapped shapes out against the ones they replaced. A section read 0 numbers while it built 9,500 a frame, 3 ms of a phone's 4. A check that reads nothing for real work passes the next costly component too, so the count is fixed, not the coral.

**What is counted now** (scene's `made.ts`): the numbers a render's drawing holds that are not already held, by identity, by a part kept apart or by what the node drew in the frame before. The count walks the drawing and stops at each object already held. It counts an object the drawing holds twice once, since it was built once. Text still counts a word to 8 letters, but only in an object built anew: a string has no identity to compare, and a shape built anew holds its own. `RenderCost` carries the drawing, and its `size` is what the render builds with no frame before: everything its parts do not hold. `frame-cost.ts` refines that with `madeEachFrame`.

- **The frame before.** The check draws a beat's states, not the frames between them. So the nearest state that drew the node otherwise stands for the frame before: the nearest earlier one, or else the one after. A shape a render keeps from one value to another it keeps from one frame to the next. The first state is weighed against the one after it, so a node added in the beat is weighed by what it builds every frame, not by the frame it first appears in. Where every state draws the node alike, as when a clock reads the same in each, only its parts are held: that counts at least what a frame builds.
- **The same everywhere.** The count depends only on the frames the check draws, never on what a process drew before. So it is the same on every run and on both hosts, which the parity suite requires.
- **Only renders that run again are walked**, after the check has found which do, since each walk costs time. On 60 of the heaviest cases (100,000 to 350,000 numbers a drawing) the count took about 5 ms a node a frame on the M1 Max, against about 2.4 ms for the old sizes uncached.

**Measured before and after** (eb156f9b against this change; scratchpad `porifera-work/r4/`):

- **The library:** every standard component with each of its number props carried by a param from 0.2 to 0.8, or from 2 to 4 for a whole number; every species in each of its plan's shows, the same way; and #217's three Map cases. 5,466 cases, 2,573 of which draw (the rest are props that need others beside them).
- **Every guide example** that moves alone: each `add` written on one line in the manual, the guides and the body-plan pages whose expressions read params, the params carried from 0.2 to 0.8. 26 cases, 24 drawn.
- **The local stories:** every committed beat of the 43, 238 beats, checked as an edit checks them. The real check ran there, with the old count computed beside it from the same drawings. On the library the old count from the drawings matched the base's readings in all 2,302 cases drawn, which shows the side-by-side count is the old one.

**Whose reading changed:**

| component                         | cases changed   | how                            | why                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------- | --------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Coral                             | 70 of 70        | up 50, down 20                 | the defect. `extend`, before against after: a colony 0 against 6 to 2,844 numbers (staghorn's, 0.9 ms); a close view 2 against 472 to 1,656 (0.15 to 0.53 ms); a section 0 against 8,780 to 9,202 (2.8 to 2.9 ms). `bleach` was over the budget before and after: a section 7.1–9.5 ms against 9.9–12.3, a close view 22.7–65.8 against 7.9–25.3 |
| Fish                              | 67 of 67        | down 6 to 24%                  | shapes the drawing holds twice. The bluefin tuna, 4.6 ms against 3.7, and the Atlantic salmon's `finlets`, 4.3 against 3.9, now pass                                                                                                                                                                                                             |
| Annelid                           | 56 of 76        | down to 11%                    | the same; the 54 cases over the budget stay over (19.4 ms at worst)                                                                                                                                                                                                                                                                              |
| Cnidarian                         | 27 of 86        | down to 7%                     | the same; the 79 over stay over                                                                                                                                                                                                                                                                                                                  |
| Avian, Primate, Quadruped, Rodent | 81, 136, 108, 3 | down to 14, 13, 5, 5%          | the same; none was over                                                                                                                                                                                                                                                                                                                          |
| Gastropod, Serpent                | 23, 29          | down by 24 numbers or fewer    | the same; those over stay over                                                                                                                                                                                                                                                                                                                   |
| PitchClock, Dot, Bar              | 4, 1, 1         | down by 24 numbers or fewer    | the same                                                                                                                                                                                                                                                                                                                                         |
| Map                               | 1 of 7          | the plate, 2,922 against 2,662 | the same                                                                                                                                                                                                                                                                                                                                         |
| Planet                            | 8 of 8          | down 1%                        | the frame before: the only component the library shows keeping shapes across frames outside a part                                                                                                                                                                                                                                               |

Unchanged: the 39 other components that drew, among them Anuran, Reptile, Crustacean, Bivalve, Cetacean, Arachnid, Sponge, Cephalopod, Echinoderm, Insect and Chelonian.

In the stories, 107 of the 238 beats have renders that run again; 27 read lower, for authored components among others: Owl 2,610 against 1,124 numbers, Plot's 3,622 against 2,619 on one beat, and Tract, Brood, Gut, Machine, Sandbox, PitchClock and Dog by a few numbers each. None reads higher. The relativity story's 4 beats (8049) warn before and after, and no other beat does either.

**Nothing is newly over the budget.** Coral's `extend` reads honestly now and stays under: a section at 2.9 ms is the costliest. Already over before and after are whole body plans redrawn when a pose prop moves: 1,436 library cases, among them Sponge's `flow` and `pump` (up to 63 ms; the barrel in its guide example, 4.5 ms), Echinoderm's `crawl` (32 ms in its guide example), Cephalopod's `camouflage` (19 ms), Gastropod's `glide` (15 ms), Annelid's `crawl` (9.6 ms), Cnidarian's `pulse` (9.3 ms), Anuran's `stage` (9.3 ms) and Crustacean's `flip` (6.1 ms), all in their guide examples. The check warns of them as it did, and for each the fix is the coral's: keep the body apart and pose it.

**Tests:**

- scene/test/memo.test.ts: a body of 200 squares kept apart and posed by swapping 40 costs the 40 squares, not nothing and not the 160 it borrows; a body the frame before held is not built again; a shape held twice counts once.
- scene/test/coral.test.ts: the colony test and the close-and-section test count with the check's own `madeEachFrame`, so the two cannot drift. A colony builds under the 3,125 numbers at which the check names a node. A close view or a section builds at least its tentacles and under 12,500, both ways round.
- host-local/test/frame-cost.test.ts: one brain coral's section extending is not warned of; two are, each at about 3.0 ms (9,528 numbers), 6.1 ms together. The old count read 0 for both.

## Parts kept apart are counted in the frame that draws them, and drawn before a beat plays (#240; 2026-12-16)

**Removed (2026-12-17).** Everything this section describes is gone from main:

- warming (scene's `warm.ts`, memo.ts's `keepWarm` and `withParts`, the Player's `warm`, `warmAll` and `still`, the viewer's warming in `playback.ts`);
- the check's counting of a part in the frame that first holds it or grows it (`partsBuilt`, the warming credit, `warmedParts`, the frames sampled between states);
- the fan worm's growing `crowns` part, and with it posing from kept shapes in Cephalopod, Gastropod, Annelid, Anuran and Crustacean (`kept-shapes.ts`'s carries, fitted radioles, lean outlines, fans and lobes drawn once and placed): a pose is drawn whole and exact again (notebooks/assets.md, under each plan).

The only reason for any of it was the phone budget, which was never measured on a device (above, under the budget), so it was machinery without a measured reason. Its own costs were real, though: a still page stalled by warming, and figures holding many megabytes of drawings. The check counts what a frame's renders build again, as before, and a component's hooks (below), which found work repeated in every frame. The text below is the record of what was built.

**The blind spot.** The check (#199, #217, above) counted a part kept apart only when the props it read moved. A part that reads none of them was never counted, even in the frame that first drew it. The peacock worm shows the cost: its crown is kept at nine steps of opening, each about 22,000 numbers (7 ms of a phone's 4) the first time `withdraw` passes through it. A part that grows as frames ask for it was missed the same way, as each frame's addition went into what the part held: the fan worm's crowns, and the snake's crawl and drives (`Waves` in tube.ts, kept at points of each value that bends the body).

**What is counted now** (core's `frame-cost.ts`, scene's `made.ts` `partsBuilt`): the beat's frames in the order they play, which are now its states and each animate at 0.25, 0.5 and 0.75 of the way before the state it lands in. In them, a part costs:

- its whole drawing the first time a frame holds it;
- in a later frame, what it gained since the most it held before;
- nothing that the player drew before the beat played.

A part's size is measured afresh each time a check is told of it (memo.ts), since it may have grown. The warning names the part: `node "n": Annelid draws the part it keeps apart "crowns" in a frame partway through the beat, more than the player draws before the beat plays, …`, with the advice to animate fewer things in the beat or spread them over beats.

**Drawn before the beat plays** (scene's `warm.ts`). What a beat's frames draw is known once it is folded, whatever the narration's timing, which only says when. The player draws these moments while no one sees them:

1. each state;
2. each animate leg and each set's nodes at eighths of the way, ends included;
3. the steps the parts held by those moments say their frames will draw.

The third uses the one interface for parts that grow, `keepWarm(drawing, warm)` in memo.ts, registered beside the kept part's returned value. `warm` is given each prop's range over the beat's moments: the least and the most the node's resolved prop took, or undefined. It returns one thunk per drawing to make. The fan worm's crowns return each step of opening between its most and least open, from `withdraw` and `retract` (`crownSteps`). The snake's `Waves` (Serpent and Reptile, in their own commit) returns its points. Plan code drives none of this; a plan only says what it will draw.

The moments are bounded at `WARM_MOMENTS`, 96 a beat, with states first and steps last, so a beat that moves too much leaves its last steps to its frames, and the check counts them there. The check draws the same moments with the same function, first, as the player does (`warmedParts` in `validateStates`), so what it credits is what the player made.

**When the player draws them** (viewer's `playback.ts`, `Player.warm`, `still`): one moment a tick, never a batch, from the moment a beat arrives:

- while the picture holds still, at rest or paused: the turn on screen, then the one after it, which is the beat just arrived;
- during a run, in ticks where nothing moves (no change under way, no clock, nothing relaxing): the turn playing, then the next.

Play pressed before a turn's moments are all drawn plays at once. A part not yet drawn is drawn in the frame that needs it, as before warming, and the check counts it there, since it credits only what warming would make. So warming adds no stall, and its worst case is the frame as it was without it.

A first version drew what was left all at once as a turn began (`warmAll`). A beat's moments take up to 532 ms on the M1 Max, about 2 s on a phone, and pressing play could have frozen the page that long, a stall no check counts. `warmAll` remains for drawing that no one waits on, as in the tests.

A moment costs about what a frame of it costs, plus what it makes. So one tick holds at most one frame's work and that moment's parts, on a picture standing still. One stall remains: a state that brings a figure in, drawn in one still tick. That moment is moved from the first played frame, where the figure would otherwise be drawn, not added. Its worst was measured at 168 ms on the M1 Max under load (a water lily's flower opening); the next section measures it again, finds why, and cuts it.

**The library under the new count** (scratchpad `warm/`; each species in each of its plan's shows, each pose prop carried by a param from rest to 1, or to 1.3 for a count, in a beat of an add, a line and an animate). 3,046 cases drew, 21 plans. Columns:

- **kept**: parts never counted, the count before;
- **cold**: parts counted, nothing drawn before the beat;
- **motion**: the same, with the figure's arrival credited;
- **warm**: as the check now counts.

| over a phone's 4 ms | kept | cold  | motion | warm |
| ------------------- | ---- | ----- | ------ | ---- |
| cases               | 475  | 1,040 | 482    | 475  |

- **Cold** is over in 565 more cases than kept. Almost every plan that keeps its body apart builds it whole in the frame that brings it in: a peacock worm 10 ms, a ragworm 21, a snail 39, a cuttlefish 106, a coral 146. Every warm reading credits this arrival.
- **Motion** adds the hidden costs that come mid-beat:
  - the fan worm's shut crown and its crowns, through `withdraw` and `retract`, 0.27 to 9.7 ms, in all six of its cases;
  - a sunflower's florets through `open`, 1.9 to 5.6 ms;
  - a water lily's pads through `grow`, 0 to 0.2 ms.

  Warming credits each of these. The fan worm's crowns are one growing part since this change (Annelid, notebooks/assets.md).

- **Warm** equals kept in every case but one: a threatened cuttlefish's `flat`, 0.87 against 0.96 ms. So nothing is newly over the budget.

The 475 cases over in both are the whole-body drives the earlier rounds measured and recorded, plan by plan, in notebooks/assets.md: Bivalve, Echinoderm, Cnidarian, Coral's `bleach`, Plant's `wilt`, `wind` and `open`, Insect's `raise` and `curl`, Arachnid's `raise` and `rear`, Chelonian's drives, Serpent's `crawl`, `coil`, `strike` and `rear`, and Reptile's `stride` and `raise`. Serpent's and Reptile's are being drawn from `Waves` in their own commit.

**What warming costs**, on the M1 Max:

- A beat with one motion draws 11 moments, or 20 for the fan worm with its nine steps.
- All of them took at most 532 ms (a lion's mane jellyfish coiling) and typically 20 to 100 ms.
- The costliest single moment took 168 ms (a water lily's flower opening, its state as it arrives), about 670 ms on a mid phone. That is a frame of that figure's arrival, moved to a tick on a still picture before the beat plays. It is now 34–37 ms in a new process and 11–14 ms once the code is compiled (next section).
- The check now draws these moments too. A moving beat's check took 0.05 to 0.3 s longer (the peacock worm 0.31 to 0.37 s, a tiger's `wag` 0.02 to 0.28 s).

**Limits:**

- The check samples three values on an animate's way. A part that grows between samples is charged at the next sample, and its frame is weighed whole.
- What a part grew in an earlier check, in the same process, counts as grown. The first build is told by identity, never by history, but growth is told by size. Past what warming draws, a later check of the same beat in the same process can read lower than the first. It differs only past the 96 moments.

**Tests:**

- core/test/frame-cost.test.ts: a part costs the frame that first holds it, is credited when warming made it, and a part that grows costs what it gains past what was made.
- scene/test/warm.test.ts:
  - a fan worm withdrawn and played at 60 frames a second draws crowns in frames, past 12,500 numbers, unless the turn was warmed first; warmed, it draws no part and adds to none;
  - the order of moments, the ranges a part is given and its steps.

## A figure's arrival: not moved to a worker, cut at its cause (2026-12-17)

**The question.** A figure's arrival is drawn in one tick on the viewer's main thread, the stall the warming section above leaves. Could the drawing (fold, evaluate, kept parts, warming) run in a Worker, so that the main thread only applies the result to the DOM?

**Measured first**, in Node, on the viewer's own code paths. A white water lily's `open` is carried by a param from 0 to 1, in a beat of an add, a line and an animate. The scene's `Player` draws it as the viewer's playback does, the viewer's `Renderer` draws each frame into a stand-in DOM, and the M1 Max runs it under other sessions' load. The scripts were scratch, not kept.

- **The arrival tick is all evaluation.** It is `Player.warm`'s first moment, which draws to no screen: no DOM work at all. In a new process it took 68–78 ms, and 36–47 ms once the plan's code was compiled. (The 168 ms recorded above was the same moment on a loaded computer.)
- **A frame while it opened:**
  - evaluate, 8–9 ms;
  - the renderer's own work, 1.2–1.3 ms: 228 attribute writes over 436 elements. Style, layout and paint come after, and a browser is needed to measure them.
- **What would cross.** A frame's marks, view and caption, structured-cloned: 205 KB a frame, 1.35–1.85 ms on the M1 Max for the clone alone, so about 6–7 ms a frame on a phone. An arrival would add nothing to that: its parts stay with the fold, where they are kept.

**Constraints:**

- **Everything that keeps state moves together.** Kept parts are keyed by node and live with the fold and evaluation, and warming is their making. So the worker would hold the whole `Player`, with:
  - the fonts and the shaper;
  - MathJax;
  - the searches (`Player.ahead`);
  - the pictures and assets, which the MCP view gets through the host's tool calls on the main thread;
  - each library version's compiled components.

  Playback asks the player synchronously, many times a tick: `frame`, `end`, `caption`, `duration`, `still`, `warm`, `ahead`, plus `scrub`, `#traced` and `held` under a drag. Each would become a message and an answer a frame later.

- **Where a worker may start.** A worker's script must be same-origin, or a `blob:` or `data:` URL, and CSP governs it through `worker-src`, which falls back to `child-src`, then `script-src`, then `default-src`.
  - **Claude Desktop and claude.ai:** the view is a `sandbox="allow-scripts"` frame with an opaque origin, so nothing is same-origin. The policy is `default-src 'none'; script-src 'unsafe-inline'`, plus the resource's `connectDomains` (`notebooks/foundations.md`, `e2e/app.e2e.ts`, `mcp/e2e/claude-view.ts`). That allows no `blob:` or `data:` script, so no worker can start. This comes from the hosts' documented policy, which the e2e emulates, not from a probe inside Claude, but it matches it in every respect a worker needs.
  - **The hosted story frame:** our own `STORY_CSP` (`site/src/security.ts`) is the same policy, so no worker today. Adding `worker-src blob:` is ours to decide.
  - **The local viewer:** served from `127.0.0.1` with no CSP, so a worker could start.

**Decision: no worker.**

- The hosts where most people see a story cannot start one, so they would fall back to the main thread, and the stall would stay exactly where it matters.
- Where one could start, it would add the clone to every frame of every story, about 6–7 ms of a phone's 16.7, to save one tick per figure's arrival.
- And the tick itself turned out to be mostly redundant work (below).

**What a water lily's arrival spent**, by CPU profile, compiled, about 40 ms:

1. **Its box, 18 ms.** `bounds` draws the whole plant in every state it may take, so that the box holds still: wilted or not, bent either way by the wind, grown and in fruit. That is 8 drawings. An aquatic neither sways nor wilts, and its drawing reads only `grow` and `open`, so 6 of them drew the same picture again. A cactus does not sway either, and any plant without wind (`wind: 0`) bends neither way.
2. **What it does not draw, 10.6 ms.** The evaluator asked each node's `absent` hook on every evaluation, wanted or not. Plant answers it by drawing itself at every stage, `grow` 0 to 6: 7 more drawings. It is read only to say why a name that reaches for a part is refused.
3. **Its anchors, 2.7 ms**, and on every frame after. Plant's `anchors` and `parts` drew the whole plant again, keyed by the context. But a render's context is the memo's recording wrapper, so the key never matched the render's own drawing. Outside a render, a kept part is not taken from the memo but drawn afresh, so this was the costlier drawing.
4. **The drawing itself**, about 8 ms, most of it the flower's cup.

**The fixes, at those causes:**

- **`bounds`** draws only the states that draw differently:
  - no wilt or bend for an aquatic;
  - no bend for a cactus;
  - no bend for any plant without wind.
- **`absent`** becomes a question asked on demand. `NodeInfo.absent` is now a function from a part's name to why it is not drawn. The evaluator asks the hook only the first time a name reaches into the node (a label, a focus, a place or an expression), on a loop budget of its own (`withLoopBudget`), and keeps the answer. A hook that throws is the component's own error, written for the model and naming the component and its `absent` hook; it fails nothing else, and the name that asked is judged as any other, drawn or not. Plant is the only component with the hook.
- **`nowOf`** keys the drawing by its props alone, plus whether it is drawn in a frame. A plant's drawing reads nothing else of its context, which it holds only to keep its parts apart. The render stores its drawing there, and the anchors, parts and `absent` of that frame read it.

**Checked:** for every plant species (11), in seven states, the box, parts, anchors, every reason `absent` gives, the marks and the issues are the same before and after (77 cases, compared byte for byte). The states are:

- alone;
- without wind;
- in wind with roots;
- under the lens at `grow` 0.5;
- at `grow` 2;
- opening at `grow` 5;
- swaying and wilting.

**Measured**, the same scripts, before and after alternated twice:

|                                          | before       | after        |
| ---------------------------------------- | ------------ | ------------ |
| the arrival tick, in a new process       | 72.8–77.5 ms | 33.8–36.5 ms |
| the arrival tick, code compiled (median) | 40.2–47.5 ms | 11.4–13.6 ms |
| a frame while it opens (mean of 453)     | 9.1–9.2 ms   | 3.6–3.7 ms   |

On a mid phone (times 4) that is about 300 ms to 140 ms for the first arrival, and 37 ms to 15 ms a frame. The frame was not the question, but its anchors were three fifths of it.

**A blind spot in the frame-cost check, found on the way.** The check counted what renders build. Plant's anchors drew the whole plant each frame, 4.8 ms of the 7.9 ms this frame took, and the check never saw it. A hook that draws costs a frame what a render does. The next section makes the check count hooks, and finds Coral's and Gastropod's anchors drawing too.

**The arrivals that remained** (each species added alone, its plan compiled first, the M1 Max; the next section cuts both):

- **Grooved brain coral: 410–450 ms the first time in a process, 125–135 ms after**, by far the costliest.
  - The first time pays for its labyrinth: 19 filterings of 256 × 256 noise, each a forward and an inverse 2D FFT. That is about 110 ms, kept by seed.
  - Each new build pays for its relief and the fronts of its zones (`reliefOf`, `frontWhere`, `contourLoops`).
  - The FFT is about 4 ns a butterfly. A real-input transform, or a smaller square, would cut it but change the pattern drawn.
- **Herbs, 40–60 ms** (garden pea, sunflower, Venus flytrap). Their box takes 12 to 16 drawings of the plant. They do sway and wilt, so the states differ.

**Tests:** `scene/test/plant.test.ts`:

- a water lily evaluated alone is never asked what it does not draw;
- a label that names a part it does not draw yet asks once, and gets the reason, as before;
- the reasons tests read `info.absent(name)`.

## The frame-cost check counts hooks; the brain coral and herbs arrive sooner, every drawing the same (2026-12-17)

**Hooks counted.** The evaluator calls a component's hooks with each drawing of a node: `anchors`, `parts`, `shown`, `absent`, `control`, `sound`, `keys`, `link`, `lens` and `bounds`. A hook that draws costs a frame what a render does, and is not kept as a render is. The check now counts them:

- `recordMade` (element.ts) gathers the elements the drawing functions make while a function runs; `madeBy`, which every one of them calls, is where they are told.
- `measureHook` (memo.ts) runs a hook and tells the cost sink the steps its own code ran and the elements it made that no render inside it holds, as a `RenderCost` with `hook` set. It tells nothing of a hook that ran no counted step and made nothing. The evaluator wraps every hook it calls with it, in `draw` and in `flattenVersions`.
- `madeEachFrame` (made.ts) counts what a hook made that no render of the frame holds, so a hook that returns its render's own drawing makes nothing. A hook that worked nothing out in the frame before costs nothing: what it works out once and keeps, as a box by its build, is the node's arrival, which the player makes before the beat plays.
- `worstFrame` (core's frame-cost.ts) counts a hook in every frame while anything in the beat moves, as every frame then draws every node, and the warning names it: "its anchors worked out again with each drawing".

**What it found.** Every species of every plan, each numeric prop of its component carried by a param, the frame at 0.3 against the frame at 0.6 and back (886 cases):

- Gastropod's `anchors`, up to 4.5 ms of a phone's frame (a sea lemon extending). Each new value of `extend` drew the animal again for its anchors, though the render had just drawn it. A glide, which the render draws by carrying the animal at rest, drew it again too.
- Coral's `anchors`, up to 0.9 ms (a staghorn coral's polyps coming out). A colony's anchors drew its polyps out again, though polyps move no anchor.
- Coral's `anchors` again, 5.8 ms, for a polyp cut open as it extends, which host-local's frame-cost test found (the survey above showed no section). The check's frames revisit extensions drawn before, where the render is kept and only the hooks run. A rig kept its last pose only, so the anchors posed the whole polyp again for its few points.

The scene's own tests failed on the same two: a branching colony's polyps came out at 4,118 numbers a frame, 2,058 of them its anchors, and a garden snail extending, seen from above, at 13,842. After the fixes no hook costs a frame anything in those 886 cases. Re-checking every beat of the 43 stories on this computer gives the same four warnings as before, all renders of one story's Spacetime and StrainMap, none from a hook.

**The fixes, at those causes:**

- **Gastropod.** A render that draws a posed animal keeps that drawing's anchors for its build, unless it turns, and the anchors take them. An animal that only glides, withdraws or retracts with its pose as at rest has the anchors at rest, carried as far as its render carries the drawing.
- **Coral.** A colony's anchors are those of its drawing with the polyps out (`anchorsAt`). A posed polyp's come from that drawing and its pose, as `posedDrawing` merges them. A rig keeps the anchors of its last 64 poses (`poseAnchorsOf`), so a frame whose render is kept takes them without posing again.

**Checked:** 224 coral cases (4 species, 7 shows, `extend` and `bleach` at four values) are the same byte for byte: box, parts, anchors, marks and issues. In 384 gastropod cases (4 species, 4 shows, 6 poses, four values), all but the anchors are the same byte for byte. The anchors are the same in 360, and within 9e-16 in 24: a glide's, now carried as the render carries the drawing rather than worked out afresh.

**The grooved brain coral's arrival.** The labyrinth is 19 filterings of 256 × 256 noise, each a forward and an inverse 2D FFT, and 18 passes of `tanh` over the field. It is kept by seed. Three ways were measured:

- **Data in the asset.** The seed is a prop, 0 to 9999, 5 unless given. The labyrinth's two fields are 2 × 256² doubles, 1 MiB a seed, against the species asset's 3.8 KB. Only the seeds chosen ahead would load, so it was not done.
- **A real-input transform.** Two rows packed into one complex transform, and the columns of the half spectrum only, built in a scratch script. Over 12 seeds the field moves by at most 6e-13, and no cell changes side of a ridge. In one process it takes 108 ms against the exact transform's 124 (medians), 13% less. For so little, a pattern that is no longer the same to the last bit was not taken.
- **The exact transform, rearranged.**
  - Each stage's twiddles are tabulated once, by the same recurrence each block stepped through, and the bit reversal is a table of swaps.
  - Rows are transformed where they lie. Columns are transformed a whole row at a time, rather than each gathered out of the grid and put back.
  - Every number sees the same operations in the same order. The two fields hash the same for six seeds.

The build after the labyrinth was half the arrival:

- `contourLoops` asked the field at each corner once for each of the four cells that meet there. It now asks once, into a grid, and passes over a cell with no crossing without allocating.
- `reliefOf` worked each sample's cosine and sine out twice; now once.

Measured on the M1 Max, before and after alternated (the "before" is this branch's start):

|                                          | before     | after      |
| ---------------------------------------- | ---------- | ---------- |
| the labyrinth, the first in a process    | 183–190 ms | 150–161 ms |
| the labyrinth, warm (median of 15 seeds) | 159–164 ms | 123–128 ms |
| the arrival, the first in a process      | 482–523 ms | 391–406 ms |
| the arrival of a new seed                | 323–341 ms | 260–263 ms |
| the arrival again, at another size       | 154–169 ms | 131–145 ms |

The 410–450 ms recorded above was measured under another load. Every coral drawing is the same byte for byte (the 224 cases above, with a new size and a new seed among the shows), and so is every arachnid drawing, which uses `frontWhere` too (360 cases).

What remains:

- **A build**, about 130 ms: the relief about 40, the zones' fronts about 37, and the contrast lint about 27 where the check runs.
- **A new seed's labyrinth**, about 125 ms: the FFT about half, `tanh` about a third.

**Herb boxes.** `bounds` drew the herb 12 to 16 times, once for each state the box must hold. It reads only the drawings' points. Two causes of repeated work, each keeping every box the same:

- **A sway moves only the stem's points.** `layoutHerb` does not read the bend. The leaves', flowers' and ground's points are taken unbent, and only `stemShape` bends. A state bent either way is at `grow` 5 on day 0, and the same state at bend 0 is among those drawn. So a bent state adds only its stem, and the 4 bent drawings become 4 stems.
- **A leaf or the ground the same in two states is drawn once** within a box, kept by the props a frame keeps them by (`keptPart`). A frame already relies on those props deciding the drawing. Leaves drawn for one box:

  | species       | before | after |
  | ------------- | ------ | ----- |
  | sunflower     | 240    | 56    |
  | garden pea    | 144    | 52    |
  | Venus flytrap | 48     | 24    |
  | tulip         | 24     | 10    |

`bounds` over 13 winds, by CPU profile:

- garden pea: 596 ms before, 252 ms after;
- Venus flytrap: 449 ms before, 285 ms after.

An arrival at another size went from about 59 to 32 ms (pea) and 37 to 25 ms (flytrap). The flytrap's remainder is its flowers, which differ in every state. No drawing that makes points without elements was built. The two changes keep every box the same with one drawing to maintain, not two.

**Checked:** every plant species (11), 6 shows by 8 poses by four values (2,112 cases): box, parts, anchors, marks and issues the same byte for byte.

**Tests:**

- `scene/test/memo.test.ts`: a hook that draws is counted with each drawing, and one that keeps what it worked out is counted only where it works it out.
- `core/test/frame-cost.test.ts`: a hook's cost runs every frame while anything moves, though the node's render is kept, and the warning names the hook. It costs nothing while nothing moves.
- `scene/test/plant.test.ts`: an `absent` hook that throws is the component's error, naming the component and the hook. The label that asked is judged without it.

## A contraction is one word in what people ask (2026-12-19)

The asset search (`core/src/catalog.ts`, `parseQuery`) made a query's words by splitting at every character that is neither a letter nor a digit. A contraction came apart:

- "I'm" was "i" and "m", which the sarcomere's I band and M line answered.
- "can't" was "ca" and "not", "won't" was "wo" and "not".
- "what's" and "it's" each left an "s".

"Why do I get a fever when I'm sick" found the allergy and the sarcomere before the fever.

**The rule.** A contraction is one word:

- One that denies is "not", or "cannot" for "can't", since "why can't chickens fly" says what they don't do.
- The rest ("I'm", "you're", "I've", "we'll", "I'd", "it's", "what's", "how's") say nothing of what to find, as "am" and "is" don't, and are left out.
- An "'s" is a contraction only after a pronoun or a question word: it, he, she, that, there, here, what, who, where, when, why, how, let. After a noun it is still the possessive's ending ("the back's", "a ladybug's shell").

"I" is the one asking where it follows a word that brings in a clause: an auxiliary ("do", "can", "would", "am") or a conjunction ("if", "when", "because"). There it says nothing of what to find. After a noun ("type I", "class I") or before one ("the I band") it names a thing and is kept. "Am" joined the question's own words, and "cannot" joined what a question says of any thing.

**Measured.** Ten questions with contractions were added before the change, some in the corpora's own forms ("what's", "can't", "won't", "I'm", "I've", "how's"), with "the I band" and "a type I allergy" among them.

- Before: nine found first.
- After: all ten found first, and "why do I get a fever when I'm sick" too.
- "What's the I band in a muscle" names the muscle fiber as well as the sarcomere, since both draw the I band; that was a slip in the question as first written.
- Of 681 species questions, 603 are found first. The anatomy's counts, 230 open and 28 blind, and the species' blind counts, 33/8/6/7/6, are as they were.
- `core/test/catalog.test.ts` holds the rule: no stray letters, "can't" as "cannot", a possessive kept, and "I" kept after a noun and before one and left out after "am".

## A guide's pages are cut by what is asked, and its contents say what each holds (#240; 2026-12-19)

figures/cells had reached 24,999 of its 25,000 characters, and the figures contents 2,997 of 3,000. Each new drawing was fitted by cutting words from pages beside it. A page that full holds two subjects.

**What each page answers.** Cells, figures/cells, kept the page and lost what the body does. What the body does came to about 32,000 characters, more than a page may hold, so it is cut again by what calls for it:

| page              | the question                                     | characters |
| ----------------- | ------------------------------------------------ | ---------- |
| figures/cells     | what a cell is, and what is in it                | 17,628     |
| figures/membranes | what crosses a membrane; an enzyme               | 10,111     |
| figures/responses | what the body does about a cut, hard work, sugar | 12,024     |
| figures/immunity  | how the body meets a germ, and an allergy        | 13,025     |
| figures/medicines | what a vaccine or an antibiotic does             | 9,629      |

The responses' name is their kind's, as the medicines' is (assets.md, "what the body does, filed under what it is"). Insulin moved from the membranes: people ask about it for diabetes, not for how a carrier works. The muscle's section has back what was cut from it to fit.

**The contents.** They listed every component that draws a body plan, a quarter of their length, and grew with each. Nobody finds a drawing there. scene_library finds it by its everyday name and gives its component and its guide page. So the contents now say what each page holds, in the words someone would ask in, and name only the components scene_library doesn't find, as Person and Sun. They are 2,690 characters. Lines shortened to make room for names, the tooth's, photosynthesis's, the ear's and the people's, are whole again.

**Nothing lost.** Each of the 922 lines of the figures pages before was looked for after. Six had changed: three of the muscle's, made fuller, and three that now name a page a neighbor moved to. All 146 components with a page still have one, and eight have moved. `guide-pages.test.ts` holds each body plan's page to be in the contents, and scene_library's answer to name it.

## A guide's contents say its name once (#240; 2026-12-22)

The figures contents had reached 2,999 characters of 3,000, with each new subject asking for a few words there. `figures/` began all 48 lines, an eighth of the whole. The limit stays, and no word a person searches for was cut. The guide's name is now said once, in the sentence above the list, "each part by its name after "figures/"", and each line begins with the part's own name: `  birds: birds, feathers, migration`. The three guides in parts all do this, by one rule, and so does the list of the other parts at the foot of each part's page.

**A name as printed is answered.** A reader may ask for the name it read, so `scene_guide {"topic": "birds"}` answers with figures/birds. A page's full name is that page's alone, and a whole guide's name is the guide's. A part's own name answers where one guide has a part of that name. Where two do, the answer is an error that names them both by their full names. A former name counts only where no page has it now. No two parts share a name today, and none has a guide's; `guide-pages.test.ts` fails if one comes to, since the contents would then print a name that isn't enough. The tool's schema still lists the full names alone, so it didn't grow.

**Lines that left out a subject.** With the room, these lines say what their pages already held:

- corals: how a reef is built;
- responses: sleep;
- hoofed: sloths, moles, beavers, hedgehogs and antlers, which are under "One thing an animal does";
- earth: extinctions, and how an eye evolved;
- insects: scorpions and millipedes;
- amphibians: newts.

|                            | before |  after |
| -------------------------- | -----: | -----: |
| the figures contents       |  2,999 |  2,789 |
| the diagrams contents      |  2,887 |  2,803 |
| the components contents    |    613 |    626 |
| figures/insects, of 25,000 | 24,993 | 24,640 |
| figures/birds, of 25,000   | 24,979 | 24,626 |
| figures/plants, of 25,000  | 24,421 | 24,068 |
