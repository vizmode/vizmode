# Status

**Phase: building.** The user approved the plan on 2026-12-05.

- **Done:** steps 1 to 8, and the hosted service is live at vizmode.ai (see In flight).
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

Updated 2026-12-07, early morning. Agents work in worktrees, up to five at a time, and each merges only after review of its pictures and tests. Every merge is recorded in `notebooks/`.

**Live at vizmode.ai:**
- **Story pages:** the single story page, with the visitor's and owner's Share and Delete; the loaded player; keyset paging; Creative Commons licensing.
- **Sharing:** Share inside the claude.ai view; video downloads; theme and captions memory; the fullscreen fill layout with Claude's chrome kept clear.
- **The gallery:** search on FTS5, with seven published stories; ten shelves, now including World and society.
- **Accounts:**
  - the header account menu and the Account page;
  - handles: neutral and generated, changeable, with 90-day redirects;
  - public profiles at /@handle, with "Shared by @handle";
  - account deletion, which cancels any subscription first;
  - Plan and usage.
- **Billing groundwork:** metering and hourly limits in PersonDomain; Stripe built but off until keys exist; production's monthly allowances an interim 1,000,000 characters.
- **One design system** (Radix, tokens, `system.test`), with axe finding nothing.
- **Tonight's authoring merges:**
  - whole-node opacity;
  - correctness fixes and quieter warnings;
  - forgiving timing words, anchor rings, part-name and reach messages;
  - patching a beat (`edits`);
  - component helpers (labelAlong, between, sweep);
  - figures (grounded poses, riding, small herds, young builds, moods);
  - 34 icons;
  - maps that travel, a Card, a rundown and ring markers;
  - the scene-spanning scrubber;
  - menus that open to a finger on iPad.

**Running:**
- morph turns about pivots (#98);
- narration recovery in real Safari (#28), plus the silent-switch setting;
- citations (#139), rebasing onto the design system;
- feedback triage on the Worker (#114);
- votes, view counts and gallery ranking (#143).

**Next:**
1. the standard library in cached chunks;
2. a grouping node (#142);
3. MathJax fonts in the view (#144);
4. a readout that never reads as an internal error (#145);
5. the grant lag at deletion (#146);
6. the two-player cache race (#147);
7. icon polish (#148).

**Waiting on the user:**
- **Stripe:** a test-mode account and keys, the price and the free allowance (steps in packages/auth/README.md, "Billing"). Creating the product, price and webhook needs the user's yes.
- **The asset sweep:** a yes on `review assets seal`, which is permanent.
- **A real iPad:** confirming video downloads and Share in claude.ai.
- **The terms:** the operator's name and jurisdiction, and the lawyer's list in notebooks/hosting.md.
- **ElevenLabs:** the resale terms.

## Tree

- **Committed** on `main`, pushed to `origin` (github.com/vizmode/vizmode).
- **Local only:** `packages/host-cf/`, the first Cloudflare spike, ignored by git and outside the workspace; superseded by `packages/mcp`.
- **Local only:** a backup branch of the history before the cleanup. It holds what the cleanup removed, so it must never be pushed.
