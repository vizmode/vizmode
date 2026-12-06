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

At most five agents in worktrees; each merges after review. Issues being worked carry the "in progress" label; merged ones close from their merge commits.

**Merged on 2026-12-06** (each recorded in `notebooks/scene.md` or `notebooks/hosting.md`):
- procedural audio (a synthesizer, `play` steps, Tone nodes, ElevenLabs queueing);
- hosted step 1: the engine seam and the workerd measurements;
- staged structures (#5, #4, #66, #46, #6);
- expressions (#40, #54, #43, #9, #42);
- outlines (#65, #56, #17, #18);
- the WebKit fix: the limiter joins the output only once the audio context runs;
- check gaps and text placement (#16, #63, #64, #49);
- graph layout and layout gaps (#25, #60, #76, #15, #70, #74, #71, and part of #48);
- people and things (#58, #59, #2, #61, #57);
- motion (#13, #52, #12, #35, #14, #8, #11, #37);
- interaction (#73, #36, #53);
- effects (#31, #32, #33, #34, #1, #3);
- documents and code (#41, #68, #69, #23);
- hosted step 2: `vizmode-mcp` serves MCP locally under `wrangler dev`, and Claude Code drove it end to end. Nothing is deployed (part of #29);
- authoring (#39, #67, #72, #27, #10);
- plots, maps and music (#45, #44, #62, #75), after one round of fixes;
- depth and 3D (#50, #26, #19), and controls that no longer force a layout every frame;
- drill-down, counterfactuals, Dial and fill (#22, #7, #20, #48), and the check now rejects a picture broken partway through an animation;
- hosted step 3: `vizmode-auth`, sign-in, owned explainers and a session handle per conversation. Nothing is deployed, and the user must create the OAuth apps first (`packages/auth/README.md`; part of #29);
- raster, sources, code links and audience (#21, #47, #24, #38);
- lint at zero, which found two text bugs (Code columns, narration timing).

On main at `85e6a2e`, 1020 unit tests and 21 browser tests pass, and lint prints no warnings. Browser runs under a load average above about 100 have failed on timing alone.

**Building:**
- hosted step 4: HTML export and posters in Workers, cleanup of empty explainers, and #77 (an asset key must belong to its explainer, needed before any deploy);
- folding and growth (#51, #55).

**Left in the backlog:**
- #28 (Safari, which needs a person);
- #29's later steps (5, the video Container; 6, the Astro app);
- #30 (sharing and a gallery, after hosting).

New issues come from the user's test sessions.

## Tree

- **Committed** on `main`, pushed to `origin` (github.com/vizmode/vizmode).
- **Local only:** a backup branch of the history before the cleanup. It holds what the cleanup removed, so it must never be pushed.
- **Local only:** `packages/host-cf/`, the Cloudflare spike. It is ignored by git and excluded from the pnpm workspace until step 9 commits it on purpose, so installs leave the lockfile alone.
