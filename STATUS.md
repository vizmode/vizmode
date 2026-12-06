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
- **Since then, merged after review:**
  - agents H, I and J (authoring polish, layouts and motion, mechanisms), and the story timeline with Safari audio recovery (`notebooks/authoring.md`, `notebooks/scene.md`);
  - the overlay's Play now plays, a click off the chapters menu only closes it (a modal Radix menu), and a scrub snaps only within 8 px of a turn boundary.
- **Published:** github.com/vizmode/vizmode, public, MIT. History was cleaned before the first push (`notebooks/publishing.md`).
- **The backlog lives in GitHub Issues** (#1–#76), filed from the test sessions' reports. Small fixes are made directly, without an issue: a batch of 26 landed in `ec1a1e0` (`notebooks/authoring.md`).
- **A story can name its poster** (`"story": {"poster": {"beat", "at"}}`), for a gallery later (`notebooks/viewer.md`).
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

Five agents in worktrees, at most five at a time; each merges only after review. Issues being worked carry the "in progress" label.
- **Procedural audio:** one synthesizer in core for the view, the MP4 and the HTML page; a `play` step timed to words; a `Tone` node bound to params; narration ducking; ElevenLabs requests queued and retried under its concurrency limit.
- **Hosted step 1** (PLAN.md step 9): the engine seam in core, `packages/mcp` running jobs in a Dynamic Worker under wrangler dev, a parity suite over every committed beat, memory and latency under the real limit, and a verdict on the design.
- **Expressions:** #40 opacity and color by param, #54 derived params, #43 a node at a computed point, #9 indexing a layout's items, #42 Code line anchors and a cursor.
- **Outlines:** #65 connectors ending on real outlines, #56 keyed elements as points, #17 Callouts leaders, #18 L-routes.
- **Structures:** #5 Checklist, #4 Scale, #66 Timeline, #46 Bar, #6 timer.

**Next, in order**, each group to one agent as a slot frees:
1. **Motion:** #13 oscillation for a span, #52 keyframed animate, #12 along a path, #35 clock rate (slow motion), #14 parts that come and go, #8 a value that travels, #11 emphasis on a changed value, #37 shake and flash.
2. **Graph layout and layout gaps:** #25 layered graph layout (asked for by four reports, CFGs and proof DAGs among them), #60 add into a layout, #76 Grid rows and columns as parts, #15 beside with alignment to a part, #48 fit to height, #70 labels aligned to parts, #74 tiers, #71 scene titles.
3. **Check gaps and text:** #16 transient states (a fill covering a drawing, a node cut off mid-travel), #63 text halos, #64 point-label placement, #49 a brace under a term.
4. **People and things:** #58 figures, #59 bubbles, #2 props and icons, #61 images, #57 Dimension.
5. **Effects:** #31 glow and blending, #32 gradients, #33 trails, #34 and #1 particles and pouring, #3 stuff.
6. **Interaction:** #73 draining params and clickable nodes, #36 Button, #53 Slider stops.
7. **Subject kits:** #75 music, #62 maps, #41 spans beside code, #68 Page, #69 Funnel, #23 Table and Module, #44 and #45 Plot.
8. **Then the rest:** #7, #10, #19, #20, #21, #22, #24, #26, #27, #38, #39, #47, #50, #51, #67, #72, and #28 (Safari, needs a person).

Hosted steps 2–6 continue as their own line after step 1's verdict.

## Tree

- **Committed** on `main`, pushed to `origin` (github.com/vizmode/vizmode).
- **Local only:** a backup branch of the history before the cleanup. It holds what the cleanup removed, so it must never be pushed.
- **Local only:** `packages/host-cf/`, the Cloudflare spike. It is ignored by git and excluded from the pnpm workspace until step 9 commits it on purpose, so installs leave the lockfile alone.
