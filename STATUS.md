# Status

**Phase: building.** The user approved the plan on 2026-12-05.

- **Done:** steps 1 to 7, and most of step 8.
  - **Claude Code:** the local loop works end to end. `vizmode serve` is the stdio MCP server. A browser window follows the session and plays every turn as one continuous video, so a turn arriving mid-play follows on instead of cutting in.
  - **Claude Desktop:** works. Each committed turn renders as an MCP App carrying the whole viewer, with no network. Turns from one reply play in order across their views, keyed on the views' own open, play and ended events.
  - **The player:**
    - a bar below the scene: one play/pause/replay button, a scrubber, captions, mute, fullscreen, and a chapters menu that marks the current chapter;
    - light and dark themes, following Claude's theme or the system's.
  - **Controls are scene nodes** (`Slider`, `Toggle`), placed and scripted like any other node. Any node can also be dragged directly (`"drag"`), following the path its props trace, such as a point along a curve. Moving any of them doesn't pause playback.
  - **Sessions survive restarts.** Every scene readout names its session, and `scene_open` reopens one by name.
  - **Feedback:** `scene_feedback` writes a Claude session's report to the server log.
  - **Diagrams and code**, from vizmode-test-2's report:
    - layout nodes (Row, Column, Grid);
    - Connector by id;
    - emphasis steps (focus, pulse, flow);
    - a Code component with animatable emphasis;
    - identifier word anchors;
    - a text-overflow lint (`notebooks/authoring.md`).
- **The record:** the user's sessions in Desktop and Claude Code have acted as authoring probes, and the feedback they produced is fixed (`notebooks/viewer.md`, `notebooks/scene.md`).
  - **Teaching on demand:** a small core in `scene_beat`'s description plus `scene_guide(topic)` for diagrams, code, math, interaction, 3d, motion and components (`notebooks/authoring.md`).
  - **3D:** `camera3d` and element `depth` for components, and `orbit` on any node, so the user turns a drawing by dragging, pinching or scrolling.
- **How testing works now:** the user asks other sessions to explain varied subjects with VizMode and forwards their reports. Each report is worked through in value order, then the session is told what shipped. See `notebooks/authoring.md`.
  - **Merged from delegated agents** (reviewed, checked and looked at; see `notebooks/authoring.md`):
    - clock params;
    - frames at a word, scene_film and param overrides;
    - Surface, Points and Axes3D;
    - the lint measuring drawn geometry, including mid-animation;
    - `at` offsets;
    - Plot reveal and clipping;
    - the vanishing-Plot and resvg-crash fix.
  - **A stale viewer bundle** reloads itself (browser) or says so (in-chat).
  - **Unknown props** are warned about.
- **Since then, all merged after review** (notebooks/authoring.md):
  - beat editing (replace any beat, remove the latest);
  - lint gaps: camera noise, crossings, hidden text, `within`, `inside` overflow, short arrows;
  - diagram parts: Callouts, `"node.part"` everywhere, `origin`, focus and pulse on parts, `rotate`, edge-side `at`;
  - story names (title the page);
  - the Play overlay tied to the audio lock;
  - a waiting turn rests at its start;
  - arrowheads ride their lines.
- **Backlog from the test sessions**, grouped as the next agents get it (sources in parentheses: t2…t8 = vizmode-test-2…8):
  - **Authoring polish:**
    - per-curve Plot entries with color, from/to, dash and an end label (t8);
    - plain-text axis labels (t8);
    - a Box subtitle and label wrapping (t7, t8);
    - stagger by a list of words (t8);
    - Code languages C, C++, Rust and Go (t7);
    - scene_frame stating what it drew (t5);
    - an error for focusing a node added later naming the step (t8).
  - **Layouts and motion:**
    - a Group container that sizes to its contents with a title (t7);
    - Cycle, Quadrant and Staircase layouts (t8);
    - labeled bands for layered stacks (t7);
    - carrying a layout carries its items (t7);
    - Connector routes above or below (t7);
    - a marker that travels between nodes and rests (t8);
    - a flow carrying a shape, or along anchors (t5);
    - moving a node into another layout with the source reflowing (t7).
  - **Mechanisms and organic shapes:**
    - Blob, and scatter inside a region (t5);
    - ctx.zoom for level of detail (t5);
    - clip on group() (t6);
    - an easing and phase kit (t6);
    - patch edits to library components (t6);
    - scene_check over several param values (t6);
    - over/under crossings and belts (t6);
    - a cycle dial (t6).
  - **From vizmode-test-9 (cooking):**
    - pour, stream and sprinkle motion between two objects;
    - everyday props (bowl, pan, burner, cup, board) and "stuff" primitives (a heap of pieces, a liquid fill, bubbles);
    - an `ellipse` element;
    - a staged Scale with a marker driven by a param;
    - side-by-side counterfactuals of one component;
    - warnings on unknown element options;
    - leaving elements following their node's motion;
    - lints at the moments transient nodes exist;
    - Callouts avoiding all neighbors;
    - `beside` with cross-axis alignment to a part.
  - **From vizmode-test-10 (a how-to):**
    - a node following a path in another node's frame (`{"along": "toilet.scrubPath", "param": "s"}`);
    - motion that oscillates only for a span (shake, scrub, stir);
    - adding and removing a keyed part of a component (`{"remove": "toilet.brush"}`);
    - particle effects (spray cone, drip along a path, swirl), with test-9's pour and stream;
    - a prop and icon vocabulary for how-tos, with test-9's everyday props;
    - a Checklist with a current step and check marks;
    - a timer visual for "let it sit";
    - Callouts: a lint for crossing leaders and leaders through filled parts, and side choice that avoids both;
    - edge warnings naming every edge exceeded.
  - **Larger:**
    - the raster mark for per-pixel shading, plus a Colorbar (t3; supported, not a priority, per the user);
    - drill-down, zooming a box into its inner diagram (t2, t7);
    - Table and Module components (t2);
    - links to code (t2);
    - layered auto-layout (t2);
    - depth across nodes (D);
    - pictograms (t8);
    - shared modules between components (t3).
- **Next:**
  - **Step 9:** `host-cf`. The spike in `packages/host-cf/` is uncommitted. Don't deploy without asking.
  - **After step 9:** sharing, forking and a moderated public gallery (PLAN.md).

## Established

The evidence for each point is in `notebooks/foundations.md` and `notebooks/viewer.md`.

- **Voice.** The default is Elise (`EST9Ui6982FZPSi7gCHi`) on `eleven_v4_turbo`, the user's choice.
- **Narration.** ElevenLabs `stream/with-timestamps` returns a whole line with character timings in 0.46–1.0 s. The voice's pace is about 2.9 words a second.
- **Math.** MathJax 4 renders TeX to SVG paths with keyed terms in 2–9 ms, and resvg rasterizes the result, so the evaluator is isomorphic.
- **MCP Apps in Desktop.** The host:
  - makes a view per tool call, often only after the whole reply has finished;
  - runs two server processes (claude-ai and local-agent-mode);
  - allows no `unsafe-eval` and no network from the view, so components run under sval there;
  - reports `theme` and `displayMode` in the host context.
- **Claude Code** does not render MCP Apps. Its browser window is the viewer.
- **Desktop caches the viewer** from when its server started. A rebuilt viewer shows only after quitting Desktop (⌘Q) and reopening it.

## Open

- **iOS.** Unknown whether the Claude iOS app renders MCP App views. A local server can't serve it in any case.

## In flight

Nothing.

## Tree

- **Committed** on `main`, with no remote.
- **Uncommitted:** `packages/host-cf/`, the Cloudflare spike, kept out of commits on purpose.
