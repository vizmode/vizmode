# The viewer and the live loop

`packages/viewer` is the page that plays a session. `host-local`'s server serves it, and `vizmode serve` runs Claude's stdio MCP server beside it.

## 2026-12-05 — building it (session `03a8833d`)

### The viewer

- **Renderer.** One SVG `<path>` per mark key, kept from frame to frame. Only attributes that changed are set, and draw order is rebuilt only when it changes. Geometry is transformed to screen space in JS, so stroke widths stay in scene units.
- **The clock.** The `AudioContext` clock is the playback clock, so the picture cannot drift from the voice. Each line's MP3 is decoded once and scheduled at its start time, starting part-way into the line when playback starts mid-line.
- **Without speech,** captions run on estimated timing. There is no fallback voice.
- **Sound needs a click.** Browsers block audio in a window nobody has clicked, so the first play may show a Play button. Headless tests pass `--autoplay-policy=no-user-gesture-required`.
- **Waiting for narration.** Only a turn committed in the last 30 s waits (up to 4 s) for its narration. A past turn without audio plays at once on estimates. The server reports whether the session speaks.
- **Controls.** Controls appear only for params the turn's picture actually reads. The evaluator now records every param read, including through `ctx.params` inside components, by handing out a proxy. A slider left over from an earlier scene therefore disappears, a problem the probe predicted.
- **Freeze on error.** A node that fails while a slider is dragged keeps its last good marks, dimmed, and the failure is reported to Claude once as an event.
- **The menu.** It lists each turn with Play this turn and Play from here, plus captions and mute. A pinned view also offers to open in a window.

### A race the e2e found

The first version of the page opened its WebSocket only after boot: fonts, shaper, state, even the first play. A beat committed while the page was still booting came in through the state fetch, but its narration then arrived as live messages nobody was listening for. The page waited 4 s and played silently.

The live-loop e2e failed with zero audio requests, and the server record showed both lines spoken. A plain Node WebSocket client against the same server saw `beat` and `line` frames arrive, which located the fault in the page.

The fix:

- listen first, queuing messages until the state is in;
- on every (re)connection, catch up by merging the state: new beats, and line audio the page lacks.

This matters in practice, because Claude commits the first beat the moment the window opens.

### Verified

- **MCP end to end** (`host-local/test/mcp.test.ts`). `vizmode serve` over stdio, with a real MCP client:
  - it lists the six tools;
  - `scene_check` commits nothing;
  - `scene_beat` commits, and is rejected with a suggestion on a typo;
  - `scene_get`, `scene_frame` and `scene_library` answer.
- **The live loop** (`host-local/e2e/live.e2e.ts`, opt-in, needs Chrome). The viewer is opened, then a beat is committed over MCP. The page receives it live, fetches both lines of real ElevenLabs narration, draws the plot on at "bowl", writes the equation at "step" with η colored by `colors`, and places the note against the η term. It runs with no page errors.
- **In real Chrome**, the probe's 10-beat session renders, and a narrated turn of the dev session plays with captions lit word by word on the audio clock.

### Not verified

- Nobody has listened to the audio in the browser; the tests confirm it is fetched and scheduled, nothing more.
- No session has been run from Claude Code itself. That needs a new Claude Code session, which loads `.mcp.json`.
- The MCP App in Claude Desktop is step 7, not started.

## 2026-12-05 — the MCP App (step 7)

- **The resource.** `scene_beat` links `ui://vizmode/scene.html`, a single self-contained shell of 523 KB, built by `vite.shell.config.ts`. Its CSP declares the local server's origin, under both `127.0.0.1` and `localhost`, as frame, resource and connect domains, plus `ws:` for the socket.
- **The shell.**
  - **What it shows.** It frames the viewer pinned to the turn the call committed (`?beat=bN&embed=1`). A rejected call renders nothing.
  - **Fullscreen.** A button requests fullscreen.
  - **Fallback.** If the framed viewer hasn't reported ready within 8 s, the shell offers to open the scene as a page.
  - **Model context.** It turns the viewer's events (slider moves, clicks, replays) into `updateModelContext` text, collapsing repeated moves of one param.
- **Verified in Chrome** (`e2e/app.e2e.ts`). A host page drives the shell through the SDK's `AppBridge` in a sandboxed iframe, under a CSP built from the resource's declaration, exactly as a host would. The test confirms:
  - the shell frames the viewer, and the viewer draws the turn;
  - the shell reports ready;
  - a slider drag reaches the host as "the user set lr to 1.1 (on b1)".
- **Round slider steps.** The test found 1.1 snapping to 1.098, because the default step was range/200 = 0.006. Steps now default to a round 1, 2 or 5 × 10ⁿ.
- **Not verified:** Claude Desktop itself. Whether its sandbox allows framing `http://127.0.0.1` is the one open fact. If it doesn't, the shell shows its fallback link, and the inlined viewer with server-side evaluation from `PLAN.md` gets built.

### Claude Desktop's first try: "The scene could not be shown here" (same session)

The gradient-descent prompt was run in the Claude Code tab of Claude Desktop. Desktop rendered the shell, but the framed viewer never reported ready, so the shell fell back.

I reproduced the failure in the app e2e by sandboxing the shell's iframe without `allow-same-origin`, as Desktop evidently does. Nested frames inherit that sandbox, so the viewer's origin becomes opaque (`null`). The viewer's own module script is then a cross-origin request, and the console showed: `Access to script at 'http://127.0.0.1:4794/viewer/assets/index-….js' from origin 'null' has been blocked by CORS policy`.

**The fix.** Every response now carries:

- `Access-Control-Allow-Origin: *`;
- `Access-Control-Allow-Private-Network: true`, for Chromium's local-network check;
- and OPTIONS preflights are answered.

Both sandbox variants now pass the e2e.

**For the next failure.** The server logs each request to `~/.vizmode/logs/server.log`. If the viewer fails to start, it posts the reason to the shell, which shows it in its fallback message.

**Not yet known:** whether this was the only obstacle in Desktop. A retry in Desktop will tell.

### Desktop allows the view no network at all: the view carries everything (same session)

**The measurement.** On the retry after the CORS fix, Desktop showed "the viewer did not answer within 8 seconds". The server's request log held no request from the view. A request of my own did appear, so the logging worked. Desktop's view therefore never reaches `127.0.0.1` at all; the frame is refused before anything is sent. No header can fix that, so framing the local viewer is dead in Desktop.

**The redesign.** The in-chat view now carries the whole viewer.

- **The session** comes through hidden, app-only tools that the host forwards to the server: `scene_view_state`, `scene_view_asset` (audio in 96 KB base64 pieces), `scene_view_event` and `scene_view_report`. There is no socket, so the view polls for its turn's narration for up to 20 s.
- **Fonts.** HarfBuzz subsets them to Latin, Greek, punctuation, arrows and maths: 1.4 MB instead of 4 MB.
- **Maths glyphs.** The common MathJax glyph files are built in; rarer scripts are left out.
- **Components** run natively where `new Function` is allowed. Where it isn't, they run in `sval`, a JavaScript interpreter written in JavaScript that itself uses no eval. Wrapping each module as a function of its imports avoided a clash ("Identifier 'exports' has already been declared") between the injected globals and esbuild's declarations.
- **The view** is one 6.3 MB HTML file, 2.4 MB gzipped.
- **Model context.** It reports how it ran ("components run interpreted") to the server log, and the user's moves both to the model's context and to the server.

**One source abstraction.** A `Source` interface separates the two transports: HTTP plus WebSocket for the browser window, MCP for the in-chat view. The rest of the viewer is shared (`startViewer`).

**Gating the hidden tools.** Hidden tools are registered only for clients that render MCP Apps, or are not Claude Code. Claude Code would otherwise show them to the model as ordinary tools. The server logs what each client advertises.

**Verified** (`e2e/app.e2e.ts`). The test runs Desktop's restrictions in Chrome: an opaque-origin sandbox, `connect-src 'none'`, `frame-src 'none'`, no `unsafe-eval`. It confirms:

- the view loads the turn over MCP and runs a custom component in the interpreter, then draws it;
- a slider move reaches both the model's context and `scene_get`;
- there are no CSP violations and no page errors.

The browser-window e2e still passes.

**Not verified:** Desktop itself (the next retry); `sval`'s speed on heavy components; and whether Desktop advertises the MCP Apps capability, which the log will show.

### Desktop runs two server processes (same session)

On the next try the view sat on "waiting for the first turn…". The server log showed that Desktop had started two processes for the same server, one for its chat (client `claude-ai`) and one for its agent mode (`local-agent-mode-vizmode`). Both advertised MCP Apps support.

Claude's `scene_beat` went to one process and committed into its session. The view's calls went to the other process, whose session was empty.

**The fix.**

- **Sessions by id.** Every view tool now names its session, which comes from the `scene_beat` result, and any process serves any session from disk.
- **A shared event log.** Viewer events moved out of the in-memory record into an append-only `events.jsonl`, which any process may append to. The snapshot reads it, and "played" is derived from it.
- **Unique session names.** Names were second-resolution timestamps, so two processes started in the same second shared and overwrote one session. Names now carry a random suffix.

A unit test starts two server processes, commits through one, and reads and reports through the other.

**The view reads as part of the conversation it sits in.**

- **Background.** It now matches Claude's dark conversation background, `#191919`, sampled from a screenshot of Desktop. It was `#111318`, a different dark that framed the view as a foreign box.
- **Neutral grays.** Panel and caption grays are neutral, and the palette's grays lost their blue tint, which clashed with Claude's neutral chrome.
- **American English** everywhere, the project's one spelling, so a name is never guessed two ways. The palette's `gray*` names are canonical, with `grey*` kept as aliases so beats that use them still draw.

### The player, rebuilt from its first real use in Desktop (same session)

The first real use in Desktop turned up a list of problems.

- Controls covered the captions and the picture.
- The fullscreen and menu buttons were misaligned.
- The menu did not close on an outside click.
- Clicking paused but a second click did not resume.
- The controls looked and behaved like a rough draft, not a finished player.
- Then: two turns committed in one reply played at once.
- Then: submenus made reaching a turn slow and fiddly.

**What changed.**

- **The chrome is React, with Radix and Lucide.** It uses Radix UI (dropdown menu, slider, switch, tooltip) and Lucide icons, so the controls get the focus, keyboard, dismissal and screen-reader behavior of a maintained library instead of hand-rolled code: an outside click that closes a menu and a press that toggles are what such a library already gets right. The scene's SVG stays outside React, and a small store feeds the chrome.
- **A player bar below the scene.** Nothing in it covers the picture. A transport row holds play/pause, replay, a scrubber with elapsed and total time, captions, mute, fullscreen and the turns menu. Below it sits a row of the turn's controls on a grid that wraps cleanly. Only the captions, a status line and the Play button sit over the scene.
- **Real pause, resume and seek.** Clicking the scene or pressing Space toggles playback, and the scrubber seeks while playing or paused.
- **A flat turns menu.** It has no submenus: choosing a turn plays from it through the current turn. Replaying the current turn is the transport's ↺ button.
- **Turns play in order across views.** Views cannot talk to each other, but all of them talk to the server. Each view reports when its turn starts and ends ("play" and "ended" events). A view waits while the turn above it is playing, or was committed less than 30 s ago and hasn't started, and shows "Plays after the turn above" with Play now. Several turns in one reply therefore play as one narration.
- **Less text after a beat.** Claude used to recap each turn at length. The `scene_beat` result now says the user is watching and asks for one sentence at most, and the viewer URL is no longer in the text Claude reads.

### Feedback from the Claude session in Desktop

That session could not message this one; the user pasted its report. It made four points.

1. **A bug: check passed, commit failed** ("Identifier 'X0' has already been declared").
   - **The cause.** Component modules ran at the top level of one shared `node:vm` context, so a top-level `const` became a context global, and loading the same module twice (check, then commit) collided.
   - **The fix.** Each module now runs inside its own function, as the browser path already did. A test checks and then commits a component with top-level constants.
2. **Nothing attaches to a Plot's points.** Plot now takes `points` (named, in its own x/y, each an anchor `@plot.a`) and `lines` (segments, or `extend: true` for a whole secant or tangent), clipped to the plot area.
3. **No clipping.** Plot lines are clipped now. A general clip remains future work.
4. **Parts of a component pop in.** When a change interpolates a component's props, pieces that appear or vanish now arrive and leave with the change's entrance animation.

**A direct channel.** A `scene_feedback` tool now lets a Claude session report problems straight to the server log, and the primer asks for it.

### A resumed conversation lost its scene (same session)

Claude Code was restarted and resumed a conversation that had used VizMode. Claude found the scene empty and rebuilt from scratch, and it took this to mean the session had been wiped on restart.

- **Nothing was wiped.** The earlier work is intact on disk in `20261205-155819-ceca`: three turns and `SecantPlot`. Each `vizmode serve` process opens a fresh session, though, and MCP gives no way to tell a process which conversation it serves. So the restarted server could not know which session to load.
- **The fix.** The conversation itself carries the name. Every scene readout (the results of `scene_beat`, `scene_check`, `scene_get` and `scene_open`) now begins with `session: <name>`. A new `scene_open` tool reopens a session by that name, refusing names that are not on disk or are not plain names. An empty `scene_get` tells Claude to reopen the earlier session instead of rebuilding, and so does the primer. Results from before this change carry the name in the viewer link (`/s/<name>`), and the hint says so.
- **New conversations still start fresh.** That is right: a new conversation should not inherit another one's scene.
- **Not done.** If Claude never reads the hint, nothing reopens on its own. A server cannot see the conversation, so this cannot be automatic.

### Turns from one reply still played at once (same session)

The rule from the player rebuild did not work in Desktop. The log of `20261205-155819-ceca` shows b4 and b5 committed at 00:20:23 and 00:20:29. Desktop made both views at 00:21:33, after the reply had finished, and both played at 00:21:33.49.

- **The cause.** The view for b5 saw that b4 had not been played, and that b4 had been committed over 30 s earlier. It took that to mean nobody would play b4, so it didn't wait. The commit time says nothing about when the host shows a view.
- **The fix.** Each pinned view now reports an `open` event when it appears, next to `play` and `ended`. `holdForTurnAbove` (in `core/src/order.ts`, which imports nothing, because the viewer bundles it) holds a turn in these cases:
  - while the turn above is playing (up to its length plus 15 s);
  - while its view is open but has not played yet (up to 10 minutes);
  - for a 4 s grace while that view may still be appearing.
- **Tested.** The tests include this exact timeline.
- **The menu** is now named Chapters and uses Lucide's `ListVideo` icon.
- **Bundle size.** Importing through `@vizmode/core`'s index pulled 120 KB into the in-chat bundle. The viewer now imports `@vizmode/core/order` directly.

### Controls are nodes of the scene (same session)

Controls sat in a row of sliders below the player bar, apart from the picture they change, the same for every moment of a turn, and absent from any still or video. A control belongs in the picture: as an ordinary visual element it sits beside what it moves, and the beat decides when it shows, as it decides for everything else.

- **`Slider` and `Toggle` are standard components.** They are drawn from ordinary marks (track, fill, thumb, label, value), placed with the same relations as everything else, and enter and leave with the script. A slider's thumb moves when its param animates. Each one binds to a param by name. The param's declaration still holds the range, step and label, so there is one source of truth.
- **The hook is generic.** A component may define `control(props, ctx)`, which puts the control on its node's info. The viewer finds controls that way, not by component name, so a session's own component can be a control too. Components can now read param declarations through `ctx.paramDef`.
- **The viewer makes them interactive.** `viewer/src/controls.ts` lays an invisible, focusable element over each visible control's box, with `role=slider` or `role=switch`. It takes the pointer (projected onto the track between its `start` and `end` anchors, so it still works with the camera zoomed or rotated), the keyboard, and screen readers.
- **The row below the player bar is gone.** A param's `control` flag is now an error that names the replacement node. Beats stored before the change still read, but their params no longer show a control.
- **Tested.** The in-chat browser test drives the scene's slider with the keyboard (End gives 1.2) and with a mouse drag past the track's start (gives 0), and checks that Claude's context records both.
- **Also fixed:** `{"align": <node>, …}` without `"with"` used to produce `unknown node "undefined"`. It now names the correct form.

### Light mode, endless follow, and controls that don't pause (same session)

**Light mode.** The view follows Claude's theme: the MCP host's context gives `theme`, and the browser window falls back to `prefers-color-scheme`. Scenes are still authored in the dark palette. The renderer restates every color through `onLight` (in `scene/src/color.ts`, working in Oklab), so hex colors and colors mid-blend are covered too.

- **Near-neutral colors flip.** The `#191919` background becomes `#ffffff`, which is Claude's light background as measured from a screenshot of Claude. Ink becomes near-black, and tinted box fills become pale tints.
- **Saturated colors don't flip.** A first version flipped everything and turned yellow `#f2d360` into a brown `#4d3100`. Saturated colors now move into a mid-lightness band that keeps their order: blue becomes `#2577b6`, yellow `#a38500`, red `#ba3934`. Colors in between mix the two by chroma.
- **The chrome** has a light set of CSS variables.

**An endless video in the browser window.** A turn arriving while another plays used to call `begin` and cut the first one off.

- **Runs can be extended.** `Playback.extend` lets a run carry on through a new turn whether it is playing, paused, or still starting (waiting for its first narration). A paused run resumes through the new turn.
- **Boundaries wait for narration.** If a turn's voice is still being generated, playback holds the last frame for up to 4 s rather than play it silent.
- **Each chapter keeps its play mode,** so pausing and resuming doesn't shift a scene cut.
- **The browser test** commits b2 while b1 plays and checks b1 ends (after more than 5 s) before b2 starts.

That test failed about one run in four. The timestamps were in the right order (b1 ended at 21.080, b2 started at 21.081), but the file had them swapped. `FileStore.appendEvent` is two awaits, so a later event could overtake an earlier one. Appends are now queued per session directory, which also covers the separate store objects the view tools create. A unit test with 200 concurrent appends fails without the queue.

**Controls.**

- Dragging a scene control no longer pauses playback. The user's value holds over the script's until the next chapter starts, or until the turn is replayed from its start.
- The chapters menu marks the chapter on screen with ▶, accent text, a tinted row and `aria-current`.
- The separate replay button is gone. The one play button pauses, resumes, and, once a turn has ended, replays it (reported to Claude as a replay).

**The caption band.** A screenshot from the test showed captions covering a slider placed at the bottom of the frame. The lint now warns about any node within 1.1 of the bottom of the view (scaled by zoom), where two lines of captions sit, and the primer asks Claude to keep that band clear.

### Direct manipulation, and the bar's order (same session)

**Dragging the thing itself.** Any node can take `"drag": {"param": "a", "anchor"?: "center"}`, which lets the user grab that anchor to set a number param with a min and max. `set` can add or remove a drag (`null` removes it).

- **The evaluator** checks the param's range and the anchor's existence, then puts a `DragHandle` on the node's info: param, anchor, current value, range, step and label.
- **The viewer** lays a 36 px handle over the anchor. It covers the anchor only, not the node's box, because the node may be a whole Plot. On pointerdown, `Playback.trace` evaluates the moment on screen at 49 values across the range, keeping the user's other values, and records where the anchor lands for each. The drag then projects the pointer, offset by where it grabbed, onto that path and interpolates the value.
- **The case it was built for:** a Plot point at `{"x": {"$": "a"}, "y": {"$": "a^2"}}` with `"drag": {"param": "a", "anchor": "pt"}` slides along the parabola, whatever expression places it. A slider is the special case where the path is straight.
- **Tested.** The browser test drags such a point 160 px right. `a` rises above 1, the handle moves up the curve, and playback keeps going.
- **Cost.** Tracing costs one evaluation per sample, about 50, once per drag, at pointerdown.

**The bar's order.** The transport's order (captions, mute, fullscreen, chapters) matched no player people know, so each control was somewhere a hand didn't expect it. It now follows video players: play, mute, the scrubber and time, then captions, chapters, and fullscreen at the far right. The browser window now has a fullscreen button too, through the standard Fullscreen API. Before, only the Claude view had one.

One full browser run had the in-chat test fail in 15 s, against a normal 11–12 s. The details were lost to a filtered log, and it then passed 12 times alone and 3 times in the full suite. The likely cause is in the test, not the product. After Escape closes the chapters menu, Radix moves focus back to its button asynchronously, and the test focused the slider immediately, so the late focus move could take the End key. The extra time matches the 5 s wait timing out. The test now waits for the menu to be gone and focus to be back on Chapters. This is a reading, not a confirmed cause.

### A viewer older than the server (2026-12-05)

vizmode-test-3 saw "camera3d is not a function": a browser page still running a bundle from before the 3D work, against a server that already had it. A reload fixed it, but a component error was the first sign of a version mismatch.

- **One build id.** Every build is stamped with an id (`viewer/scripts/build-id.ts`, written to `packages/viewer/.build-id`, which is gitignored). The id is compiled into both bundles.
- **The server reports the id on disk**, read fresh on each state request, so a rebuild under a running server counts too.
- **The viewer compares** at startup and on every reconnect. A browser window that finds a newer build reloads, at most once per build id, so a half-failed build can't loop it. The in-chat view can't reload its own code, so it shows a standing notice in its own overlay line, which status messages can't overwrite. A first version put the message in the status line, and startup cleared it.
- **Tested.** A browser test puts an id on disk that no bundle carries and checks for one reload and then the notice.

**Fixed ports in the browser tests.** With several worktrees running them at once, two processes bound the same port and a run hung for over 15 minutes. Agent C found it. The tests now take free ports.

### Stories have names, and a waiting turn rests at its start (2026-12-05)

**Story names.** A session names its story and describes it briefly, and the name is the standalone page's title. A page, a tab and later a gallery need something to call a story by, and the author is the one who knows what it is about.

- **The beat.** A beat may carry `"story": {"title", "description"}`. The beat check validates it (title up to 80 characters, description up to 400) and keeps it out of the stored beat, since it names the session, not the turn.
- **The record.** The session record holds the story, and it persists across later beats until renamed. Commits broadcast it to viewers.
- **The readout** begins with the story, or with "untitled" and how to name it. Both state endpoints report it.
- **The page** sets `document.title` and its description meta from it, live.
- **The primer** asks for a story on the first beat.
- **A silent drop, again.** The first browser test failed because `scene_beat`'s input schema stripped the unknown `story` key before the session saw it. That's the third silent-drop of the day, after props and Arrow's dash. The schema now passes unknown keys through, so the beat check names them, and a test holds that.

**A waiting turn rests at its start.** A page loading before the narration was ready showed the play bar at the end of the beat. While waiting, `play()` had left the chapter held at its end. It now rests at its first moment, with the scrubber at 0:00, until the voice arrives. Pressing play during the wait takes over from the pending start and keeps every turn it was to play.

**The Play overlay was not wired to the audio state (same day).** It appeared while the sewing-machine story's second turn was already playing. Pausing and resuming didn't remove it; only its own button did.

- **The cause.** `needsStart` was set when a turn started while the audio context was suspended, and cleared only by the overlay's button. Nothing tied it to the lock or to playback. A page left in the background while narration generates can have its audio suspended by the browser, so the next turn raised the overlay.
- **Now:**
  - a turn about to start first tries to resume audio itself, which works on a page that has already had a gesture;
  - any unlock clears the overlay and releases the held turn: the bar's play button, Space, or the context resuming on its own (`Narration.onUnlocked`);
  - a released turn joins what is playing rather than restarting it;
  - the overlay never shows while playing;
  - a turn waiting for sound rests at its start (`Playback.cue`), so the bar offers Play, not Replay.
- **The browser test, and three tries to make it fair.** Chrome under Playwright starts audio running whatever the flags. It also reports a user activation before any click, and that defeated the first emulation. The test now injects the real policy: contexts start suspended and resume only after a counted pointer or key press. Then it clicks the bar's play button and expects the overlay gone and playback running.

### A film that killed the server (2026-12-05)

vizmod-test-5's `scene_film` on b4 of the cell session (camera zoomed on a mitochondrion) took the MCP server down twice, the second time after a restart. It was the same resvg panic agent B had met (`geom.rs:27`), on a different input. Agent B's guard, leaving out marks wholly off the canvas, didn't cover it.

- **Bisected, one process per try,** since a panic aborts whatever runs it. The trigger needs two marks inside a film tile: a translucent filled circle and a long stroked curve, both written with element `opacity`. The same two at top level render. A `<g>` with a clip path in place of the nested `<svg>` still panics. Writing translucency as `fill-opacity`/`stroke-opacity`, which needs no compositing layer, renders the whole sheet. It's the same picture for VizMode's marks, which are fill-only or stroke-only.
- **The guarantee.** resvg now runs in a child process (`rasterizer-child.ts`). A panic rejects only the pending pictures, with an error that names the panic and says nothing was lost, and the next picture forks a fresh child.
- **A mistake of mine, caught.** My first version hung the CLI: a parent stays alive through the child, its IPC channel and its stderr pipe, and I had released only the child. Now all three are held only while work is pending.
- **Tests.** One feeds the panicking SVG (a fixture) and checks for the error and that the next picture renders. Another checks that pictures never write element opacity.

### A story's poster (2026-12-05)

A story names a poster frame in its metadata, beside its title and description, so a gallery view later shows each story by a picture its author chose as telling, not one guessed.

**The design.**

- **Shape.** `"story": {"poster": {"beat": "b4", "at": "word"}}`. A poster names a moment the way the rest of VizMode does, a beat and a word of its narration, never seconds. Without "beat", it means the beat being committed. Without "at", the beat's end.
- **Checked like the rest of the beat.** In `#plan`, before anything commits, so `scene_check` reports a bad poster too. The beat must exist or be this one. The word goes through `findBeatWord`, the same lookup `scene_frame`'s "at" uses, so the error lists the beat's words.
- **Stored resolved,** as `record.poster = {beat, at?}`. A poster with no beat is stored with the beat it was committed with, because "this beat" means nothing later.
- **Edits never break it.** `Session.poster()` falls back:
  - to the latest beat's end, if the poster's beat was taken back;
  - to the beat's end, if a replacement no longer says the word.

  Until a beat names one, the poster is the latest beat's end, so a gallery always has a picture.

- **Shown and drawn.**
  - The readout gives a `poster:` line under the story, which nudges toward choosing one while it's still the default.
  - `/api/sessions/<id>` carries the poster.
  - `Session.posterFrame()` and the CLI's `vizmode poster` draw it.
- **Not built:** an HTTP route for the poster image. It would need a session opened just to render, which a gallery on the hosted service will do its own way.

Tests:

- the life cycle: the default, choosing, refusing a missing beat or word, drawing, and both fallbacks;
- a commit through the real `scene_beat` tool, to confirm the poster survives the tool's schema (as `story` once didn't).

### Exporting a story as a web page (2026-12-05)

A story exports two ways: as a video, which plays anywhere video does, and as a standalone web page, which keeps the story's controls and chapters and needs no server. Merged the web page, `a79c29b` from an agent; the video is still being built.

- **The page.** One HTML file plays the whole story with no server and no network, from disk or any static host. It embeds:
  - the viewer, as a third single-file build (`export.html`);
  - only the library versions the beats use;
  - each line's audio with its timing;
  - fonts cut to the characters this story draws, 1.08 MB against about 5 MB whole.
- **Opening.** The page rests on the poster, dimmed under the title, description and a Play button, and never autoplays.
- **Head tags.** It carries the story's title, description, and Open Graph and Twitter tags. There's no og:image: sharing services fetch images by URL, and a file on disk has none.
- **Sizes.** 8 to 10 MB for the real stories, about 4 to 5 MB gzipped. The viewer's script and math glyphs are 4.3 MB of it; narration is the rest.
- **Reuse.** The assembly lives in `core/src/story.ts`, so the hosted service can reuse it.
- **Where it's exposed.**
  - `vizmode export html`;
  - `scene_export` with `"format": "html"`;
  - `GET /api/sessions/<id>/export.html`;
  - a Download menu in the browser window's bar, which offers the video too.
- **A fix elsewhere.** The in-chat build's fixed font cut dropped ⟨ ⟩ and box drawing; it now keeps them.
- **On merge.** The export unit tests need the built template, so `pnpm build` must come before `pnpm test`. CLAUDE.md already ordered it so; the README's Development section didn't, and now does.

The agent saw a live window once rest at the story's end showing Pause, and couldn't reproduce it. It's noted here, unconfirmed.

### Exporting a story as a video (2026-12-05)

Merged `c00af86` from an agent, completing the story's export.

- **The video.** An MP4 of the whole story as the viewer plays it in sequence, scene cuts and running clocks included:
  - H.264 at 1920×1080 and 30 fps by default;
  - narration placed to the sample, and AAC audio;
  - captions as a mov_text track, or burned in as the viewer draws them;
  - faststart, so it plays as it downloads.
- **Same timeline as the viewer.** The story timeline moved from the viewer into `core/timeline.ts`, so the viewer and the video lay turns out by one definition. A test plays a real `Playback` on a hand-moved clock and requires the video's exact frame at each moment.
- **Speed.** 89–156 frames/s at 1080p, so a two- to three-minute story exports in 35–45 s, 8–18 MB.
  - Up to four rasterizer processes, and frames identical to the one before are reused.
  - A defect it fixed on the way: resvg loaded every system font on each construction, 150 of 155 ms a frame. Rasterizing now passes `loadSystemFonts: false`, safe because text is drawn as outlines, and scene_frame, film and check got faster with it.
- **ffmpeg.** Found on PATH, then the Homebrew locations, because Claude Desktop starts servers without the shell's PATH. If missing, the error says how to install it.
- **Checked by hand.** The streams with ffprobe; a frame from the cell video; a burned caption.
- **Left out:** a light-theme video; parallel frame evaluation (the next speedup for heavy scenes).

A viewer defect it found: the caption highlight splits words on whitespace while word anchors count differently, so after "—" or in "input/output" the highlight runs one word off. Fixed next.

### One view per reply (2026-12-05)

Each reply gets one view of its own, so the conversation reads as a visual dialog: each turn's picture sits beside its words, and a reader never scrolls back to an earlier view to see what a new turn drew. I first said the host would keep creating a view per call and proposed collapsing the extras. Both were wrong. A view shrunk to nothing leaves a hole in the conversation where a picture should be, and the premise was false: a view attaches to a tool through `_meta.ui.resourceUri`, and nothing requires that tool to be `scene_beat`. PLAN.md records the decision.

Merged `c6a8d3d` from an agent:

- **The tools.** `scene_show` declares the view and is offered only where views render. Each call adds an entry to `record.replies`, and beats committed after it are tagged with the reply. `scene_beat` declares no view.
- **The reply's view** plays its own beats as they arrive and stops at the reply's end, over the whole story's timeline. Before its first beat it shows "The scene is on its way". While its reply is the latest it checks for beats every second, lapsing after 5 minutes.
- **Order across replies** works through `replyTimes`, which treats the reply above as one turn.
- **Why tags, not boundary indices alone:** a reply that replaces an earlier beat plays it in its own view, not one far up the conversation.
- **Graceful failure:** if Claude forgets `scene_show`, the beats join the latest reply and play in the view above, and the beat's note asks Claude to call it. In a very first reply with no `scene_show` they have no view in chat.

On merge, I reworded the primer's "One beat per turn", which contradicted replies of several beats.

**Not verified in Desktop or claude.ai.** In particular: does a host render past `scene_beat` calls from their stored `resourceUri`, or from the tool's current metadata? If the latter, past conversations show those calls without views. 424 unit tests and 13 browser tests pass.

**A reply's view replayed the story (2026-12-05, found in Desktop).** A follow-up reply's view played from b1. Its session's record showed why: the follow-up had replaced b1, so b1 was tagged with the follow-up reply, and the view's range, first to last tagged beat, ran b1–b8, taking in the first reply's b2–b4. The harness hadn't caught it because no test replaced an earlier beat.

The rule now:

- A reply's own turns are the ones it added, by position, from its `scene_show` to the next reply's.
- A reply that only fixed earlier turns plays its last run of fixes.
- A view starts playing only turns its own reply committed within that range, so an earlier view whose turn was fixed updates quietly.
- "The reply above" uses the same ranges.

The test reproduces the session: it fails on the old code, replaying b1 and b2, and passes on the new.

### Procedural audio (2026-12-06)

Audio came before the hosted version. Sound changes what the core carries (steps in the timeline, a mix in the export), and the hosted service wraps that core, so building sound first meant porting the core once rather than twice. Merged `e86dea3`:

- **One synthesizer**, in `scene/src/sound.ts` rather than core, because the fold checks notes and core depends on scene. It covers notes (C4, G#3, ratios to a root), equal or just tuning, and voices (sine, harmonic, pluck). It's deterministic, and shared by the viewer, the MP4 export and the HTML page.
- **A `play` step** timed by words: chords on one word, sequences one note per word, an optional pulse per note.
- **A `Tone` node** whose pitch follows params, which draws nothing. Decision: at rest it sounds only while the user moves what it follows, so a finished turn doesn't drone.
- **Mixing:** narration dips to about −8 dB under notes; a soft limiter on the mix is shared by viewer and export; the video export mixes notes and Tones offline.
- **ElevenLabs:** one request queue per process (3 at a time, `VIZMODE_TTS_CONCURRENCY`), and 429s and 503s retried with backoff. This fixes lines being dropped at the "max 5 concurrent" limit.

Its example, the fifth against the tritone, was verified without listening: energy at each note's frequency in the MP4, Tone pitches following the slider in the exported page.

On merge:

- I fixed the export test's race: its helper now awaits narration before a test takes audio away.
- The e2e script got a per-test timeout (`--test-timeout=300000`), after a full run hung for 50 minutes on a browser launch under five agents' load. The same tests passed alone in 53 s.

Full browser suite: 15 of 16; the failing one is the WebKit test, fixed on its own branch.

### The WebKit audio test, and a false interruption on every Safari load (2026-12-06)

The WebKit e2e ("sound cut off mid-turn…") failed from 2026-12-05 on. Merged the fix (`6ac980f`, `b89c03f`). It had two causes, one in the environment and one a real defect:

- **The environment.** With the clamshell display asleep, Playwright's WebKit 2388 maps synthetic mouse clicks through screen coordinates with a 10/9 scale, so the click on Play landed on `<html>`. Proven on a blank page: webkit-2359 maps exactly, 2388 doesn't. The test now checks that nothing covers Play (`elementFromPoint`) and presses it with Enter, a trusted gesture with no coordinates. As the agent noted, Playwright's WebKit lets audio resume without any gesture, so this test never proved a gesture was required; Enter is the faithful choice if it ever is.
- **A real defect from the audio merge.** The procedural-audio mix joined its limiter to `ctx.destination` as soon as the context was made. WebKit puts a context with a path to its destination, before the page may sound, into "interrupted", the same state as a lost audio session. So every Safari load reported a false interruption, and the first click threw away a context that had never played. Shown on a blank page:
  - a context connected to its destination goes "interrupted" within 2–8 ms;
  - an unconnected one stays "suspended".

  The mix now joins the destination when the context first runs. The unit test's fake context reproduces the WebKit behavior, and 6 of 12 audio tests fail against the old code.

On merge, 570 unit tests passed, and the WebKit test passed three times alone.

### Controls no longer force a layout every frame (2026-12-06)

The depth agent found that `SceneControls.update` read `getBoundingClientRect` of the controls' layer and the drawing on every frame, right after the renderer's attribute writes, forcing a layout per frame in every scene: 130–250 ms over a 120-step orbit drag. Both rectangles move only when the page lays out again, so they are now measured once and kept until a ResizeObserver on either element, a window resize or a scroll marks them stale.

**Verified:** all 19 browser tests passed, including the slider, drag, stop-snapping and orbit tests in Chrome and WebKit.

**Not done:** I did not re-measure the time saved.

**A known gap:** the drawing moving without resizing, with no scroll and no resize, would leave the cache stale. Nothing in the viewer does that now: the bar and overlays are positioned over the stage.

### The voice never ducks; the music ducks under it (2026-12-06)

The voice keeps a constant volume, and what plays beneath it ducks. The narration carries the explanation and the notes accompany it, so when both sound, the accompaniment makes room, never the words: a listener who misses a word can lose the point, and one who hears a note softly loses nothing.

**What it was.** The procedural-audio merge had it backwards: the narration dipped to 0.4 while notes sounded, so the notes would be heard.

**What it is now.**

- **Viewer:** the music bus (notes and Tones) dips to `DUCK` (0.4, about 8 dB) while a line with audio is spoken, falling 0.06 s before it and rising over 0.25 s after it. Lines closer together than that are one dip. The voice bus has no gain automation at all.
- **Video:** the mix adds the voice untouched and multiplies the music by the same levels, computed from the narration's spans (`Narration` gained `end`).
- **Not affected:** a line without audio dips nothing, since there is no voice to make room for.
- **The sound guide** now says notes and Tones dip under speech, and that a note meant to be heard in full belongs between lines.

**Tests:**

- The viewer test asserts no events on the voice bus and the dip on the music bus around the line.
- The video test decodes the MP4: the voice keeps its level within 10% while a note sounds, and a Tone under the second line sounds at the dip level against its level after the line.

1029 unit tests and 21 browser tests passed.

### Playback follows the user's intent across beats and views (decided 2026-12-06)

On claude.ai, the hosted in-chat view stopped after b1 showing Replay, and a follow-up reply's new view showed the overlay Play instead of continuing. The rule that settles it: playback preserves the person's intent. A person who pressed Play asked to watch the story, and the story arriving in pieces is the player's problem, not theirs; a person who left while it waited has missed the moment, and it waits for them.

- If the last state the person chose was playing, and the page has not lost focus since, the next beat to arrive plays on, in the current view or a later one.
- A scene reaching its end is not a request to stop.
- Switching tabs doesn't pause the player. But if the player reached an implicit pause point, losing focus makes the pause explicit, even if the person comes back before the next beat loads.

Where a browser requires a gesture to start sound, the overlay Play stays: no page can start sound without one.

**What follows from it:**

- The end of the available beats is an implicit pause point, shown as Play, never Replay, while more may come. (Superseded 2026-12-09: the button shows the true state at once, never a guess about what may come, so at the end of everything it has, it is Replay, and a beat that comes turns it back into Play; notebooks/security.md, "The code sandbox".)
- The intent and the focus-loss fact carry across a conversation's views as prefs do.
- Being built with the fix for the stopped view.

**One more fault, the same day:** if the player reached its end and a new beat then loaded, Play restarted the story instead of resuming it, and the person lost their place. Nothing a person didn't ask for may move their place in the story, and play state handled in several places could not keep that promise. So the play state becomes an explicit state machine in one module, where every transition is deliberate and can be tested.

- **The states:** playing, paused by the user, waiting at the end of what has arrived, finished, blocked on a gesture, and scrubbing.
- **The button's face:** it always says what pressing does.
- **The invariant:** no event the user didn't ask for moves the playhead. Only a scrub, a chapter pick, or Replay from finished does.

**Built (merged `ba78d23`).**

The cause was not the hosted routing, which was my hypothesis: the view's calls reach the right explainer. It was in viewer code every host shares. A play waiting for sound kept two records of how far to play; an arriving turn raised one, and a click played to the other, so only b1 played and the button read Replay.

**`packages/viewer/src/transport.ts` is now the one place** that decides what an event does and what the button shows: `step(state, event)` returns the next state and its effects. It tracks the user's intent and their head.

- **The states:** playing, paused, waiting at the end of what has arrived (Play), finished (the only Replay), blocked on sound, behind an earlier view, and scrubbing.
- **The invariant:** nothing the user didn't ask for moves the head. A replaced turn now keeps its moment instead of restarting.
- **Across views:** a hidden `transport` event, scoped to the explainer and kept out of scene_get, carries intent and head across views. A view opens where the user was.

**Departures from the literal rule, by the agent, and why:**

- **"Lost focus" is the page hidden** (visibilitychange), not window blur. An in-chat frame never has focus while the user types, and Claude Code's window loses focus to the terminal on every reply.
- **The local window never shows Replay,** since Claude can always add turns.
- **The overlay waits 300 ms,** so a context that starts by itself doesn't flash it.

**On claude.ai,** a follow-up's new view can't start sound without its own click: user activation is per frame, and ext-apps' allow attribute never delegates autoplay. So the overlay remains there, the one case the rule leaves to the browser.

**Tests:**

- 49 unit tests, including a property test of 400 random event sequences that never move the head;
- browser tests of all three reported sequences, on the local and hosted stacks;
- 1393 unit tests passed after the merge.

## Video downloads in the browser (2026-12-06)

Merged `1440a66`, part of #115. A hosted story downloads as a video as well as a web page: a video plays on any device and in any app, and it is the form in which people keep, send and present what they watched.

**Measured before building:**

- **(a), the person's own browser:** WebCodecs plus our own MP4 muxer, inside the story's sandboxed page. Chrome, WebKit and real Safari 26.4 all encode H.264 and AAC in an opaque-origin `sandbox="allow-scripts"` frame under the story CSP.
  - A 2:22 story takes 26 s in Chrome against 38 s locally with ffmpeg, and 103–176 s with the CPU slowed 4–6× as a phone proxy.
  - SSIM against the local video is 0.999+, the captions match cue for cue, and Chrome's sound is sample-aligned.
  - Files are about 2× the size of x264's.
- **(b), a Cloudflare Container running the local exporter:** about $0.008 per export, plus a Dockerfile, an image, a Container DO, a job queue and R2 caching (800–1200 lines).

**Decided (a):** the same output, no server cost, no infrastructure, and the sandbox untouched. The button appears only where `canMakeVideo()` holds.

**Built:**

- `packages/viewer/src/video/`: the encoder, the muxer (faststart, BT.709, a tx3g caption track) and the frame protocol;
- `@vizmode/viewer/video`;
- core's `videoOf` and `mixBlock`, shared with the local exporter;
- the site's `VideoDownload` capability, with progress and Stop.

**Fixed on the way:** ffmpeg's upmix put mono narration 3 dB low per ear in every local video. A `pan` filter fixes it, so local and browser videos now agree.

**Untested:** real phones, Firefox (the button stays hidden) and Windows Chrome.

## Share from the in-chat view, Claude's fullscreen header, and two site faults (2026-12-06)

**Share** (merged `c6ce74a`). A story is shared from where it was made: the in-chat view, without first finding the story on the site.

- **What it does:** a Share button in the hosted view's bar opens `vizmode.ai/mine/<id>?share` through MCP Apps' open-link, and the share sheet opens there.
- **Why a query and not a fragment:** `?share` survives sign-in, which drops a fragment.
- **Where the values come from:** the story id comes from the server's own `scene_show` result, and the site's origin from a meta tag the service writes. Both are checked. Local views have no Share.

**Claude's fullscreen header.** claude.ai lays an absolutely positioned header over its fullscreen view, which covers the top of the picture. The view must keep clear of it, so it needs to know when it is in claude.ai.

- **Two ways, both used:**
  - the view honors the host context's `safeAreaInsets` in fullscreen only;
  - where `hostInfo.name` is Claude's and it reports no top inset, the view keeps 72 px clear.
- **Data for the fallback:** each view logs its host's name and the insets it sent (search vizmode-mcp's logs for `: host in fullscreen:`). That will confirm or retire the 72 px.

**A strip under the bar on vizmode.ai.** On an iPad, gallery story pages showed excess padding below the control bar.

- **The cause:** the export page asks for safe areas (`viewport-fit=cover`), and iPad Safari reports the home-indicator inset even to a frame mid-page.
- **The fix:** a framed viewer drops the insets except in full screen.
- **Seen:** reproduced and the fix checked in the iPad Pro simulator, before and after.

**The owner's player loaded nothing in production** (found by the Share agent).

- **The cause:** the site's middleware is meant to answer `/api/*`, but no route matched, so production served the prerendered 404 page first.
- **The fix:** a catch-all `/api/[...path]` route hands the request to the viewer API.
- **Every deploy now checks** that `/api/explainers` answers 401 JSON when signed out.

**Still unexplained, with no repro:** the iPhone pause bug. On an iPhone, pausing a home-page story left only a restart. In emulated Chrome and WebKit, and in real Mobile Safari (iOS 26.5 simulator), every sequence resumes: the button, the picture, and scrubbing back from the end. The exact sequence that causes it is not yet known.

## Pause that stopped answering, and fullscreen in frames (2026-12-06)

Merged `5dbebf9`. Both bugs were reproduced with real UIKit taps in iOS 26.5 Safari in the simulators, driven headlessly through `safaridriver` (`platformName: iOS`, `safari:useSimulator`). The scripts are in the session scratchpad.

**The report:** on an iPhone, a story once paused could not be played again; later, in the site's frame, pause itself sometimes did nothing, while scrubbing still worked.

- **My lead was wrong.** I guessed a tap toggled twice; it doesn't.
- **The cause:** a scrub that never ended. Radix's Slider calls `onValueCommit` only when the value changed, and ignores `pointercancel`. A finger that settled where it began, common at a turn boundary, left the transport in `scrubbing`, which ignores every press.
- **The fix:** a scrub ends on pointerup, pointercancel or lost capture, and any press ends an open scrub first.
- **A second, rarer case fixed:** a pause while the voice was still decoding was dropped.
- **Test:** an e2e with CDP touch events fails before the fix and passes after.

**Fullscreen in a frame:** `allow="fullscreen"`'s default allowlist is the frame's own address, which Safari compares with the sandboxed frame's opaque origin, so it never matched. `STORY_ALLOW = "autoplay *; fullscreen *"` grants the features without touching the sandbox. The button now appears only where `fullscreenEnabled` holds.

1626 unit tests and the export, sandbox and app e2e passed.

## Players follow the system theme; captions remember (2026-12-06)

Merged `40f18ac`. Two faults: players on the site stayed dark on a light system, and a person's choice of captions was never remembered.

**Theme.** My earlier decision to keep every story dark on the site is reversed: players follow `prefers-color-scheme`, live. A dark player on a light page is a black slab in it, and the player belongs to the page it sits in, as the in-chat view already follows Claude's theme.

- **Posters** are drawn in both themes (`posterFrame(…, {light})`), served as `poster-light`, and chosen with `<picture>`. Migration `poster/0002` marks old posters stale, so their light versions are drawn on request.
- **Fixtures** gained light posters matched to the same beats.

**Captions.** Story frames are opaque-origin sandboxes with no localStorage, so the choice never stuck.

- **On the site:** the page around the frames keeps the choice and relays it (`{vizmode:"prefs", captionsOn, muted}`, validated both ways), across the page's frames and tabs.
- **In Claude's view:** the person's studio already kept it, and a workerd test now proves it.
- **Forced on** when nothing can be heard: no voice in the story, a line without narration, or the player muted. Captions are then the only way to follow the story. The agent extended this from a story with no voice to the player's own mute, and I kept it, for the same reason. The stored choice is untouched.

**A muted device:** no web API exposes system mute or the iPhone's silent switch.

- **Worth trying:** on iOS, Web Audio is "ambient", so the silent switch silences narration while the player looks like it's playing. `navigator.audioSession.type = "playback"` should fix that. Untested on a real phone; queued.

**Merge:** conflicts with the tap and fullscreen fixes and with deletion were resolved keeping both sides (STORY_ALLOW with the posters, `pageFullscreen()` with the theme, deletion's `yes` with `light`).

1649 unit tests, plus the export, sandbox, app, share-view and sharing e2e, passed.

## Video on iPad (2026-12-06)

Merged `f743d08`. On a real iPad, the downloaded MP4 was invalid, and choosing Download instead of View failed too: the iPad didn't recognize the file as a video at all.

**What was proven, in the iPad simulator, through real taps via safaridriver:**

- **Simulator Safari's encoder hangs:** it claims H.264 High and Main, takes frames, and returns none. The export waited forever at frame 11.
- **The 60 s blob revoke** gave "WebKitBlobResource error 1" if the person answered later. That's a different symptom from the real iPad's.
- **The export sorted samples by display time:** with a reordering encoder, ffmpeg found 114 decode errors.

**The real iPad's bad file, likely but unconfirmed** (no device here): WebKit's `RTCVideoEncoderH264.mm`, asked for `avc` format, copies a frame as one contiguous block. A frame the hardware hands over in pieces becomes garbage, with a valid structure.

**Fixed:**

- **Annex B output:** the encoder now emits Annex B, converted in `h264.ts`, which also builds `avcC`. Every frame is checked whole, or the export fails with a message.
- **Profiles chosen by trial:** `codec.ts` tries High, then Main, then Baseline with 16 real frames, and `canMakeVideo()` uses it.
- **A 30 s stall timeout,** counting only while visible.
- **The encoder's own order is kept.**
- **The blob lives until unload** or the next save.

**Result:** a simulator video (Baseline) plays in Safari, decodes with no errors, and its SSIM against Chrome is 0.9986.

**Owed:** a check on a real iPad. Also, Mac Safari pauses an export while its window is hidden.

**Merge:** `client.ts` conflicted with the loaded player. I kept both sets of imports and the video branch's save handling.

1700 unit tests and the video, export, sandbox and sharing e2e passed.

## Share inside the in-chat view (2026-12-06)

Merged `9da1b04`. Share in the view sent the person to the stories page on the web instead of opening a share popover in the view, and nothing required it to. Sharing by link needs nothing the site has: the link, its switch and the embed code fit in the view, so the person shares without leaving the conversation. Only downloads and publishing still go to the site.

**The popover** (`ui/SharePopover.tsx`) in the hosted view's bar:

- **The link** with Copy;
- **"Anyone with the link"** with a line saying what it means now;
- **The embed code,** only while shared or published;
- **"More on vizmode.ai"** for downloads and publishing, which opens `/mine/<id>?share` so it passes through sign-in.

**The tools,** hosted only:

- `scene_view_sharing`, `scene_view_set_sharing` and `scene_view_embed`, with `_meta.ui.visibility: ["app"]`;
- **never the model's:** a test filters with ext-apps' `isToolVisibilityAppOnly`;
- **ownership** is checked by the Worker, the story and the studio;
- **the view** accepts only a `/story/<page>` link on its own site and a single `/embed/` iframe.

**Copying** (`copy.ts`):

- **The order:** the clipboard API, then `execCommand("copy")`, then the text left selected with a hint.
- **Chrome, in a Claude-like sandbox:** the API is refused but execCommand works.
- **WebKit:** the API works.
- **Unverified:** claude.ai's real frame and real iOS.

## One design system for the site and the player (2026-12-06)

Merged `78842c2`, `204bccf` and `2f5b1f4`. The site and the player had grown hand-built components inlined where they were used, each with its own look and its own gaps. They move onto one design system on Radix, so every control looks and behaves the same everywhere, gets a maintained library's accessibility, and is fixed once for every place it appears; a test keeps hand-built ones out.

**One component set:** the site and the player's controls are now built from `@vizmode/ui`'s components on Radix:

- Popover, and Menu built from parts;
- IconButton and IconToggle;
- TextField, CheckRow, FieldValue, Checklist, List/ListRow, Progress and one CopyField.

**The player keeps Claude's palette** through its own token file (`viewer/src/ui/tokens.css`), with the same token names. A test holds both token files to the same names.

**Enforcement:** `ui/test/system.test.ts` fails on:

- hand-built ARIA widgets, hand-built dismissal, and Radix imported outside the system;
- raw `<input>`, inline styles, and raw CSS colors or sizes.

Its allowlist covers only the progress fill and the timeline's positions.

**Accessibility:** axe (WCAG 2.2 AA) found real defects before, including a menu holding a progress bar, focusable controls under `aria-hidden`, low-contrast light-mode time text, and copy buttons whose names didn't contain their text. It finds none now, on every page and surface, at desktop and phone sizes, in both themes (`mcp/e2e/interface.e2e.ts`).

**At merge, license.e2e failed every time:**

- **The cause:** a Chrome cache race. The page's player and the hidden video frame loaded the same ~8 MB player file at once, and Chrome fails the second with `ERR_CACHE_WRITE_FAILURE` above about 6.8 MB, reproduced outside VizMode.
- **Why it hid:** the old test counted the Video row before it appeared, so it often never made a video at all.
- **The fix:** the video frame loads the player at `…/frame?video`.
- **Open:** two visible players at once is #147.

**My additions:**

- the Download menu's Stop icon is a stop circle, not an empty square that read as a checkbox;
- by hand, the gallery lede says "the controls the AI put in it", and /mcp says "Each story the AI makes", linking "My stories".

## A measure the viewer drags across scenes: #87 (2026-12-07)

Merged `18965a3`.

- **The model, (b):** a param declared `"scrub": true` is the story's own measure (hours, years, stages). The script carries it forward and it only rises, so each value names one moment. Its Slider or drag moves the story to the first moment the param holds the value asked for, in whatever scene, as the story scrubber does.
- **Why not (a), a story-wide value with a control in the bar:**
  - every component would have to become a function of the measure;
  - the user's value would fight the script;
  - it can't cross a cut;
  - a bar control is the row apart from the picture that controls as scene nodes replaced, and it vanishes from videos.
- **What holds:** every moment reachable is a narrated, already-checked one, so there's never a broken state and timing stays late-bound. The control is a scene node, carried into the scenes it spans, so videos show the marker riding along.
- **What I checked:** on the owl story, dragging to hour 12 lands on the pellet waiting in the "out" scene with its caption, at desktop and phone sizes.
- **Replay:** 199 beats identical.

## Citations a viewer can tap: #139 (2026-12-07)

Merged `d1b9c0a`.

- **Footnote marks:** cited captions carry raised marks [1], [2] in order of first citation. A mark with an http(s) source opens it (open-link in Claude, a new tab with noopener elsewhere); others are dim.
- **The sources card:** `"story": {"sourcesCard": true}` ends a story on a card of every source.
  - **On screen:** it shows once the story has played to its end, built on a new system `Panel` (a non-modal Radix Dialog that never takes the focus).
  - **In a video:** it's held after the last line with every address written out.
- **Node badges:** declined the whole-node link and the drawn ↗ (it would take the pause tap, and means nothing in stills or video). A cited node's confidence badge becomes the link instead.
- **Default confidence:** a story-level default, `"story": {"confidence": …}`.
- **The guide** says beats' sources merge into the story's.
- **Sent back once:** it was built before the design-system merge, so it was rebuilt on its components, passing system.test with no allowlist additions. The card and marks are in the share-view axe e2e.
- **Accepted addition:** a visually hidden `<h1>` naming the story while it plays (axe's page-has-heading-one failed during playback).

## The player split by weight: #144 (2026-12-07)

Merged `0eafbd7`.

- **Measured first** (source-mapped, brotli share of 2.26 MB): fonts 33%, MathJax 31%, runtime libraries ~20%, all scene code ~15%, and every component family together under 10% (5–30 KB each). Only 8 of 36 stories typeset. The family split the plan named would cost more requests than it saves, so the split is by weight (PLAN.md updated).
- **The chunks:** math (MathJax and its glyphs, 710 KB brotli), loaded with a story's first formula or as a typesetting story opens; fonts (one binary, 524 KB), stable across deploys. The core is 790 KB.
  - **How they load:** hosted pages fetch chunks once and relay them into the sandboxed frames, which check each against the digest in its name. The frame's CSP is unchanged (it fetches nothing), and this sidesteps #147.
  - **Where they don't:** exports and the in-chat view stay single files.
- **Faster first frames,** cold at 4× CPU: a small story from 2.3 to 1.2 s, a 14-turn story from 2.7 to 1.8 s.
  - **Caught by the bench:** math stories on slow 4G first doubled, from narration downloading alongside the math chunk. Narration now waits for chunks, at low priority: 14.1 s becomes 12.9 s.
- **Never broken:**
  - a picture waiting on a chunk isn't drawn;
  - a failed math chunk leaves only its formulas out, says so, and retries;
  - deploys keep chunks named by any build of the last 30 days, probed live.
- **#144:** one `MATH_FONT_FILES` list bounds what every shaper typesets, `\mathsf` and `\mathtt` were added, and glyph files load with retries, never failing the whole view. Exports cut fonts to every drawable character.
- **Next:** ext-apps out of the site player (100 KB); in-chat chunks only with an MCP fallback.

## In-chat playback events in true order (2026-12-07)

Found by the votes agent while chasing an intermittent hosted app.e2e failure. The in-chat view sent each playback event as its own `scene_view_event` call, and the hosted server stamps arrival time, so under load Claude could read "play b2" before "ended b1". Main failed 6 of 6 loaded runs. `McpSource.send` now chains calls; a call unanswered for 10 s stops holding the rest. The site's player was never affected: it uses one ordered socket, with browser timestamps.

## The site's player carries no in-chat code (2026-12-07)

Merged `d702e87`.

- **The split:** the site's player now has its own entry, `player.ts`, which starts only the relayed view; the relay code moved to `relayed.ts`. `shell.ts` is only the in-chat MCP App, and still handles `#relay` for the video e2e.
- **The saving:** 43 KB brotli, not the ~100 KB estimated. ext-apps carries its own zod and MCP SDK, which brotli mostly matches against the player's own copy. Still, 532 KB less code is parsed, and first frames are 20–300 ms faster.
- **Not moved:** zod (components receive the whole `z`), and sval and acorn (the site's CSP forbids eval too).
- **A follow-up:** the core barrel pulls server tool schemas into both viewers (~1 KB).

## Narration in real Safari, and pages that let go of the audio output: #28 part (2026-12-07)

Merged `a7fcbb6`.

- **What was verified:** iPadOS Safari in the simulator, with real touches and an analyser on narration.
  - A voiced story plays.
  - About 10 minutes of idling never suspended the context (no iOS idle threshold).
  - Another tab's audio mixes in.
  - Backgrounding interrupts the turn, which pauses and reports, and the next tap opens a fresh context that resumes mid-line.
  - A turn with no gesture waits on the Play prompt.
- **What was fixed:** a running context holds the audio output even silent. Simulator Safari showed a finished story as "playing", and `pmset` showed WebKit media-playback assertions held for hours. With the iOS session set to "playback", it would also have silenced the person's other audio. The page now suspends its own context after 5 s with nothing to sound, never reported as an interruption, and resumes without a gesture.
- **The silent switch:** `navigator.audioSession.type = "playback"` is set where it exists, now guarded, since a frame may be refused it.
- **Not verified:** macOS Safari, which refuses WebDriver until "Allow remote automation" is on (the user's password).
  - The original incident (a reload didn't help, a new window did) is unexplained. A suspect is Safari's per-tab mute.
  - Real devices are needed for the silent switch and Mac sleep.
- **The deploy probe** now retries the home page's framing for 30 s, since the edge may serve its cached copy a moment after a deploy.
- **A test failing for environment reasons:** share-view's WebKit clipboard test fails at three commits including one that passed earlier, so the environment changed. It's being diagnosed.

## The in-chat view without its fonts and MathJax (2026-12-07)

On the Claude iPad app, a view appeared only well after the reply finished. The server serves the resource in 0.4–2 s, so the time went to claude.ai relaying the page to the device and the device parsing it. The page was 8.3 MB, all inlined: fonts as base64, MathJax and its glyphs, the runtime, and the scene code.

**What claude.com's MCP Apps docs say** (read 2026-12-07; the troubleshooting and design-guidelines pages):

- All external origins are blocked by default. `connectDomains` allows `fetch`, and `resourceDomains` allows scripts, images and fonts. Claude drops an entry it can't read and applies the rest. Only `frameDomains` must be allowed per connector (a Verified listing, or the user's approval).
- A tool result over about 150,000 characters is written to the sandbox's files instead of reaching the view.
- On iOS, requests from the view carry `Origin: {hash}.claudemcpcontent.com` and no `Referer`. vizmode.ai's `/viewer/lib/*` answers any origin.

**Measured before choosing.** The sizes were source-mapped from the shell's build, before minifying:

- fonts: 1.97 MB of base64;
- MathJax and its glyphs: 3.2 MB;
- ext-apps' `app-with-deps`, carrying its own MCP SDK and zod: 0.62 MB;
- zod: 0.60 MB;
- react-dom: 0.54 MB;
- fontkit and its Brotli decoder: 0.57 MB;
- sval and acorn: 0.39 MB;
- core's guides: 0.14 MB, pulled in through the core barrel by the video code;
- earth.ts: 0.14 MB.

**Decided: (b), falling back to (a), plus three cuts from (c).**

- **(b) Direct fetch.** The hosted resource declares the site's origin (`VIZMODE_APP_ORIGIN`) in `_meta.ui.csp.connectDomains`. The view fetches `/viewer/lib/<chunk>` from there, the same digest-named chunks the site's player uses.
  - Why the site rather than mcp.vizmode.ai: the site keeps every build's chunks for 30 days with CORS open and an immutable cache, so a host's cached older shell still finds its chunks.
  - Why it is fast: the bytes come compressed from Cloudflare's edge to the device, and the device keeps them across views and conversations. This build's chunks have the same digests as main's, so vizmode.ai already serves them.
- **(a) Through the host.** A new app-only tool, `scene_view_chunk`, takes `{file, offset, encoding}` and returns 96 KB gzipped pieces in base64. Each answer is under 140,000 characters (a test holds it to that).
  - The view asks for the first piece, then the rest four at a time. It checks the size of every piece, gunzips with `DecompressionStream`, and checks the bytes against the digest in the file name.
  - The tool names no session and is in `EXPLAINER_FREE_TOOLS`, so the view asks for its fonts as soon as it connects, before the tool result arrives.
  - When it is used: the local server's view always uses it, since Desktop allows no network. So does a hosted view whose site fetch fails or is refused, after which that view stops trying the site.
  - Where the chunks come from: locally `viewer/dist-chunks`; hosted, the Worker's own assets (`/viewer/lib/`, this build's only), gzipped once per isolate.
- **(c) Cuts to the page itself:**
  - the shell imports `@modelcontextprotocol/ext-apps` rather than `app-with-deps`, so it shares the viewer's zod and MCP code: 389 KB raw;
  - the video code imports `@vizmode/core/video` and `/engine` instead of the barrel, which drops the guides and primer from both players: 275 KB;
  - fontkit's WOFF2 decoder is replaced by a stub (`no-woff2.ts`) in both frame players, since the fonts chunk holds only TrueType and OpenType and `build-chunks.ts` now fails on anything else: 89 KB.
- **Never broken.** The loader (`chunks/loader.ts`) is the one the site's player uses, with the same rules:
  - a picture waiting on a chunk isn't drawn;
  - a failed math chunk leaves only formulas out and retries;
  - a story with no formula never asks for MathJax (the e2e checks the log);
  - the fonts are now retried twice, 1 s and 3 s apart, before the view says it could not open.
- **Logged for real hosts.** Each view reports how each chunk came and how long it took (`chunk fonts-… from the site in 120 ms`, or `… through the host`). This is the evidence for what claude.ai and the iPad actually do.
- **Unchanged:** exports stay single files, and the local browser viewer is unchanged. `#relay` still works: the shell framed by a site page gets its chunks from that page, as the player does, and the video e2e's stand-in site now serves them.

**Sizes** (main `12533ec` → this branch):

|               | raw                          | gzip -9                    | brotli 11                  |
| ------------- | ---------------------------- | -------------------------- | -------------------------- |
| in-chat shell | 8,330,413 → 2,464,931 (−70%) | 3,158,327 → 808,271 (−74%) | 2,353,134 → 677,553 (−71%) |
| site player   | 2,683,278 → 2,319,056        | 928,717 → 774,201          | 754,587 → 647,805          |

The chunks are unchanged:

- `fonts-caeb98a442e9aa0f.bin`: 1.48 MB raw, 524 KB in brotli, 788 KB gzipped, which is 9 pieces through the host;
- `math-3e197662bbf4fe8f.js`: 3.13 MB raw, 800 KB in brotli, 1.11 MB gzipped, which is 12 pieces.

Through the host, a story's first view moves 1.05 MB of base64 (fonts only), against the 5.1 MB of inlined fonts and MathJax before.

**Time to first frame.** The figure is the median time from the host setting `srcdoc` to the view's `ready`, which comes once the first picture is drawn whole.

- **The setup:**
  - Playwright's Chromium, with sandboxed frames kept in the page's process (`--disable-features=IsolateSandboxedIframes`), so that CDP's CPU throttling reaches the view;
  - a story with a dot and a title;
  - a fresh browser context per run, then a second view in the same page;
  - 7 runs each;
  - the old shell is main's, served by the same servers.

|                                                                | srcdoc load         | first view            | second view         |
| -------------------------------------------------------------- | ------------------- | --------------------- | ------------------- |
| local, 1× CPU: old → new                                       | 360 → 178 ms        | 505 → 296 ms          | 264 → 156 ms        |
| local, 4× CPU                                                  | 1590 → 819 ms       | 2271 → 1331 ms        | 1063 → 716 ms       |
| hosted, 1×: old → new (site) / new (refused, through the host) | 355 → 179 / 183 ms  | 502 → 280 / 408 ms    | 275 → 168 / 269 ms  |
| hosted, 4×                                                     | 1487 → 751 / 733 ms | 2112 → 1096 / 1257 ms | 1052 → 507 / 698 ms |

What the bench leaves out:

- **The relay.** It hands the page to the frame through CDP, so it can't show the real cost: claude.ai relaying 8.3 MB to an iPad and the iPad parsing it. That is where most of the 70% should show.
- **Network latency.** The fetch from the site and the tool calls are answered locally. On a phone, a host-relayed tool call costs a round trip through claude.ai's backend: fonts need 1 call, then 2 rounds of 4.

**The hosted rate limit.** A 10-run bench stopped once, partway through the hosted runs. The view said "could not open the session: too many requests; wait a minute": the bench had opened about 70 hosted views in a few minutes as one person, against `MCP_LIMIT`, 300 calls a minute.

- **Only the host path adds calls:** 9 for the fonts and 12 for MathJax. Every view already polls its state often in its first 20 s.
- **For a person,** it is far from the limit. If many fallback views come at once, `scene_view_chunk` could be exempted from the limit, since it reads only static assets.

**Verified:**

- `pnpm check`, `pnpm lint` (zero warnings) and `pnpm test` (2321 passed, 1 skipped);
- all 57 host-local e2e tests;
- all 19 mcp e2e tests, including share-view, whose host refuses all network, so its views take the host path;
- **new tests:**
  - app.e2e on both backends: the fonts come before the first turn draws, by the expected way, and MathJax comes only with the first formula;
  - a hosted view whose host refuses the site still gets fonts and MathJax through the host;
  - a unit test of the tool's pieces, their size, the gzip round trip and the digests;
  - unit tests of the view's choice of way, damaged bytes, pieces that don't fit, and a host that reports its allowed origins.
- **The e2e host page** now builds its CSP from the resource's declared `connectDomains`, as a host that honors them does. Before, it used a fixed `connect-src 'none'`.
- **The `_headers` file:** the mcp Worker's assets get one (`/viewer/lib/*`, open CORS, immutable), and wrangler's harness parsed it.

**Not verified** (nothing here can run real claude.ai, the iPad app or Desktop):

- **claude.ai's CSP.** Whether claude.ai applies `connectDomains` for this connector. If it doesn't, the host path works, at about +130 ms locally and more over a real relay.
- **Host capabilities.** Whether claude.ai reports `sandbox.csp` in its host capabilities. If it reports a list without the site, the view skips the fetch.
- **Caching.** Whether the iPad's WKWebView keeps the chunks across views as Chromium does.
- **Compression.** Whether claude.ai's backend compresses the resource it relays.
- **Desktop's tool calls.** How long a host-relayed tool call takes in Desktop for a local server.
- **A rebuilt local server.** Desktop keeps the shell from when its server started. After a rebuild that changes a chunk's bytes, such a view gets "no chunk" until Desktop restarts, as with any stale viewer. The view says so and retries. It doesn't draw.
- **How to check:** after deploy, the `chunk … from the site` and `through the host` lines in vizmode-mcp's logs from real views.

**Next candidates, measured but not split:**

- sval and acorn, about 230 KB minified. They are needed only for stories with components, but `libraryFor` is synchronous, so splitting them means a chunk that playback waits on.
- earth.ts, 135 KB.
- zod and react-dom stay: components receive the whole `z`, and react-dom draws the player.

## An older view warns only when it can't draw the story (2026-12-07)

**The report.** An in-chat view in claude.ai said "VizMode was updated since this view opened; reopen Claude to see the scene as it is now". The notice sat over the scene's title, though the scene played fine.

- **Why it showed.** claude.ai keeps a conversation's view page (the `ui://` resource) from when the chat first showed it. The old check compared the server's `state.build` with the page's `__VIZMODE_BUILD__`, so after every deploy, which happens several times a day, every older chat warned.
- **Why the warning was wrong.** An older view draws any story that uses only what it knows exactly as a new view would.

**Decided:**

- **The warning.** A view warns only once it meets a turn its build can't draw as the server committed it, and only while the server runs another build (`viewer/src/stale.ts`). A build difference alone says nothing. A turn the same build can't draw is a fault, and goes to the server's log.
- **What "can't draw" means.** Each check runs as a turn arrives or is replaced, and again for every turn after a replaced one (Playback's `#check`):
  - a step its fold refuses, such as a step kind it doesn't know;
  - a node whose component its library lacks;
  - a prop of a standard component that the committing build knows and this build's component doesn't (below);
  - a library version whose compiled code won't link here, such as code that calls a kit function at load. Before, that threw out of `Playback.add` and stopped the view. Now the turn draws with the standard components alone, and says why.
  - **While it plays:** a node that fails as drawn, but only at the script's own values. A failure at a value the user set, or for want of a chunk that didn't load (`LOAD_FAILED`), doesn't count.
- **Unknown props need the server's word.** A component's schema drops a prop it doesn't know without a word, and the server accepts a misspelled prop with a warning. So a view can't tell a prop its build lacks from one no build has. The server now lists what each turn uses:
  - `runValidate` lists the standard components a beat's states use, with the props each is given that the component knows (scene's `standardProps`);
  - the session keeps that list on the entry as `standardProps`;
  - a view checks the list against its own standard components (`unknownUses`);
  - a session's own component of a standard name is skipped, since its code comes whole from the server.

  Turns committed before this have no list, and get the other checks.

- **An unknown element kind** now fails as a render error in `flatten`, rather than drawing nothing without a word. The server's check therefore rejects a component that returns one.
- **Never a broken state.** A turn shows what it can, as the viewer already handled failures: a node that fails is frozen at its last good marks or not drawn, and the rest is whole. The notice says part of the scene is missing.
- **The state key is renamed** from `build` to `viewerBuild`, on all three servers (`scene_view_state`, the hosted `viewerState`, the local `/api/sessions/:id`). Views from before this read `build`, so once this is deployed, every view already cached in a conversation stops warning. The cost: those old views will never warn, even when they truly can't draw a turn. That is the better trade: a false warning in every older chat after every deploy teaches people to ignore the warning, while an old view that meets a turn it can't draw still shows the rest of the scene whole.
- **Where it shows.** The notice is now a strip at the top of the player bar, above the controls, using the design system's attention note (`vm-note[data-tone=attention]`) with an Info icon. It never covers the scene. The in-chat view sizes itself (`autoResize`), so the host grows the frame to fit it. The old `.notice` over the scene is gone.
- **What it says, by place:**
  - in Claude: "This view is from an older VizMode and can't show part of this scene. Reopen the conversation to see all of it.";
  - in the site's player: "This player is from an older VizMode and can't show part of this story. Reload the page to see all of it." The page is reloaded once per build first, as before;
  - in a local browser window: "This window is from an older VizMode and can't show part of this scene. Reload it to see all of it." It reloads itself once per build first, as before, but no longer on a build difference alone.

**Not verified:**

- **Reopening.** Whether reopening a conversation in claude.ai fetches the current view page. If claude.ai keeps the page for the life of the conversation, the advice to reopen won't help. The wording would then have to point to a new conversation instead.
- **The site player.** Its stale path has no e2e. It is the same `viewer.ts` code with its own wording.

**Verified:**

- **Unit tests** (`viewer/test/stale.test.ts`):
  - a build difference alone says nothing;
  - a turn it can't draw says so only against another build, and never when the server names none;
  - known turns report nothing, with or without a list;
  - an unknown component, a prop from the newer list, and an unknown step kind each report;
  - a misspelled prop the server only warned about doesn't;
  - Playback reports per turn as turns arrive and are replaced, for a component calling a kit function this build lacks (as drawn), and for a library version that won't link.
- **Unit test** (`host-local/test/remote.test.ts`): the list is kept the same with the engine in process and elsewhere. A misspelled prop and the session's own component stay off it.
- **E2E, app suite:**
  - an AppBridge host whose answers name a newer viewer build plays a story of known features with no notice and no errors;
  - with b2 using a `Hologram` component and Dot's `glow`, the bar says so, below the scene, and both dots draw.
- **E2E, live suite:** a window with a newer build on disk:
  - plays a known story with no reload and no notice;
  - on a session holding an unknown component and prop, it reloads once, then the bar says so and the dot draws.
- **Screenshots** of the in-chat view, desktop (960 px) and phone (390 px), in light and dark: `older-view-{desktop,phone}-{dark,light}.png` from the app e2e.

## The sources card turns in pages, never scrolls (2026-12-07)

On an iPad, the sources card at the end of a story couldn't be scrolled with a finger.

**Why it couldn't scroll:**

- **The host.** In claude.ai and Claude's apps on an iPad or a phone, an inline view can't scroll inside itself. Claude's design guidelines ("Scrolling and gestures") say a vertical pan that starts in an inline app goes to the conversation, and the host cuts off what runs past the view's height. Sideways gestures and taps reach the app; fullscreen allows its own vertical scroll. The card was `overflow: auto` with its height capped at the scene's, so a long list ran out of reach.
- **Not the viewer's touch handling.** `touch-action: none` is only on the scrubber and the scene's controls, neither an ancestor of the card. The `preventDefault` calls in `controls.ts` and `Scrubber.tsx` are on pointer events, which never cancel a scroll, and `viewer.ts`'s are on keys and link clicks. Nothing listens to `touchstart` or `touchmove`.

**The decision: the card never scrolls, anywhere.** It pages instead, on every surface (inline, fullscreen, the side panel, the site's player, the local window). Scrolling only where a host allows it would mean two behaviors, and a nested scroller in an overlay over the scene fights the page's own scroll even where it works. In fullscreen most lists fit on one page anyway.

- **When the sources fit,** the card shows them all, as before, with no pager.
- **When they don't,** it shows as many whole sources as fit, never cutting one, with:
  - Previous and Next, 44 px targets (`--vm-touch-target`);
  - a "2 of 5" marker;
  - the arrow keys anywhere in the card (Panel now passes `onKeyDown`);
  - a sideways swipe of 40 px or more. The card's body is `touch-action: pan-y pinch-zoom`, so the sideways pan is the card's and an up-and-down one still scrolls whatever holds the view.
- **Measured, not guessed.** Before anything is drawn, the card lays out every source with room kept for the pager, and splits them at the rows' real heights. When the view changes size (rotated, opened to fullscreen) it measures again, keeping the first source it showed in sight. A paged card keeps its full height on every page, so the pager stays under the finger. A title runs to at most three lines (two in a small view), so one source always fits a page.
- **In a small view** (a phone, or an inline strip), the pager moves into the card's head, beside Close, leaving the sources the card's whole height. A phone's inline scene is about 200 px tall: there one long source fits a page, and three short ones take two.
- **Accessible.** The buttons are named "Previous sources" and "Next sources". At either end a button stays focusable with `aria-disabled` rather than dropping the focus. A visually hidden polite live region says "Page 2 of 5: sources 4 to 6 of 14". A turn from the keyboard with the focus on a row moves the focus to the new page's first row. The card still never takes the focus when it opens.
- **The design system.** `.vm-icon-button[aria-disabled="true"]` is drawn as disabled. `.vm-list-text` is now a `minmax(0, 1fr)` column: a long byline or address had widened the row past its end, which on a phone ran the title under the link icon and off the card. The cause predates this change (the grid's `auto` column took the hint's unwrapped width), though it showed only with long sources on a narrow card.

**The video's card had the same overflow.** With 14 long sources it shrank to 0.6 and dropped five, ending "and 5 more in the story's Sources", a menu a video doesn't have. It now pages in time (`core/src/card.ts`):

- pages of at most seven (`CARD_PAGE_MOST`), evenly filled: 14 is 7 and 7, 8 is 4 and 4;
- seven of the longest a card draws fit the picture at its smallest size, so none is left off;
- each page is held for its own sources (`cardSeconds`), the first fading in, with "1 of 2" beside the heading, every page at one size in a panel of one height;
- the mark's gutter widens for two-digit marks, where [10] had touched its title.

**Verified:**

- **Unit** (`core/test/card.test.ts`): page sizes and timing, and every page of 14 of the longest sources fits the picture in panels of one height.
- **E2E, app suite** (Playwright's Chromium and WebKit with `hasTouch` and `isMobile`, an iPad at 1024×768 with a 720 px inline view, and a phone at 390×844 with a 358 px one):
  - 14 long sources, inline then fullscreen. Every page is whole (no row cut, nothing hidden, the card inside the scene), and each source appears once across the pages.
  - Next to the end and Previous back, by tap. An end's button is tappable and turns nothing.
  - A swipe left and right turns the page; one up or down doesn't.
  - A link on page 2 opens through the host, and a swipe opens nothing.
  - The arrow keys turn the page and move the focus. Fullscreen measures again and keeps the shown source.
  - 3 sources show whole with no pager, except in a phone's inline strip, where they take two pages.
  - Chromium's swipe is a real touch through CDP, so `touch-action` is exercised. WebKit under Playwright has only taps, so there the swipe is the pointer events a finger makes, dispatched in the view.
- **Not verified:** a real iPad, and the Claude app itself. The simulator wasn't run this time.
- **Screenshots** from the app e2e, `card-{chromium,webkit}-{ipad,phone}-{inline,fullscreen}-{first,last}-{dark,light}.png` and `card-three-…`.

## The live e2e never calls ElevenLabs (2026-12-08)

No test calls ElevenLabs or the Claude API. A real call spends money and depends on a service being up, and proves nothing about VizMode's own code that a fake in the real endpoint's shape doesn't, which runs the same paths repeatably and offline.

`host-local/e2e/live.e2e.ts` was the one suite that spoke through the real API: with `ELEVENLABS_API_KEY` in the shell its servers inherited the key, and without it three tests skipped and the WebKit one ran without sound. Now:

- **A fake voice** (`e2e/fake-voice.ts`) answers `stream/with-timestamps` on 127.0.0.1 in the real endpoint's shape: JSON lines, MP3 as base64 in three pieces, alignment on two of them and empty on one, absolute character times at about 2.9 words a second. The MP3 is silent, MPEG-1 Layer III mono frames at 128 kb/s, 44.1 kHz. Chromium and WebKit both decode it. Servers reach it through a new seam, `VIZMODE_ELEVENLABS_URL` (core's `ElevenLabs` takes a `url`), with a key only it accepts.
- **No keys and no network** (`e2e/offline.ts`). The suite deletes `ELEVENLABS_API_KEY` and `ANTHROPIC_API_KEY` from its own environment and from every server's. Each server is preloaded with a guard on `net.Socket.prototype.connect`, through which fetch, https and everything else on TCP pass. It refuses any host but this computer and writes the attempt to a log, and the browsers' pages are watched the same way. The suite's `after` hook fails if the log holds anything. A first test proves the guard works: a preloaded process with keys in its environment finds them gone, and is refused on both api.elevenlabs.io and api.anthropic.com.
- **Nothing skips for a key.** The audio tests, the WebKit "sound cut off mid-turn" test and the speech paths always run. The first test now asserts both lines' audio was fetched, every time.

**The rest of the repo**, audited:

- Two unit tests (`carry`, `rejections`) built a local host with no `tts`, so `localHost` took the voice from the environment. With a key in the shell, `pnpm test` would have voiced their lines through ElevenLabs. `LocalHostOptions.tts` is now required, so a host states its voice and the type checker catches one that doesn't. `cli.ts` now calls `ttsFromEnv()` itself.
- The mcp e2e harnesses now blank `ANTHROPIC_API_KEY`, as `test/stack.ts` already did. Their network guard already refused any call.
- Everything else was already safe:
  - every spawned `vizmode serve` sets `VIZMODE_TTS=off`;
  - the hosted suites run behind `VIZMODE_NO_NETWORK` with recorded narration and the fixture reviewer;
  - the benches have no voice.
- The review eval (`pnpm --filter @vizmode/mcp review-eval`) is the one deliberate run against a real model. Nothing imports it or chains into it, it stops for `--yes`, and it builds its stories without a voice.

**Verified:** check, lint (no warnings) and 2512 unit tests (2511 pass, 1 opt-in parity skip as before), with the real key in the shell. Every host-local e2e file through `launch.ts`, once with `ELEVENLABS_API_KEY` set in the shell and once with it unset: 65 of 65 pass both times, nothing skipped, the same tests, and no refused connection in either log. The live suite alone takes about 3.6 minutes, with WebKit.

## Stories do no work while they can't be seen (2026-12-08)

A story that can't be seen does no work. A page may hold many stories, and a tab may sit in the background for hours, so what no one is watching must cost the device nothing: no frames, no timers, no fetches, no audio output held.

**Measured first.** `host-local/e2e/visibility-bench.ts` exports four stories with a speech stub and frames them where a person might not see them, in Playwright's Chromium:

- a still Plot;
- a tub of 24 dots circling on a clock;
- a Tone whose pitch follows a clock;
- three turns of about 4.6 s each.

A probe in every frame (`e2e/visibility.ts`) counts animation frames, timers, fetches, audio nodes and narration sources started. The viewer counts its own ticks, scene evaluations and draws for a page that asks (`viewer/src/work.ts`). Each row is a 5 s window, after the story was put in place and a second's settling.

- **A hidden page is made by hand.** Headless Chromium never hides a page, whatever the tabs or windows: `bringToFront`, `Browser.setWindowBounds` minimized and a background target all stay `visible`. A background tab and a minimized window are both a hidden document to the page, so the bench makes one: the document says it is hidden, fires `visibilitychange`, and the probe runs no animation frames, as browsers do.
- **Main-thread time is too noisy to compare.** CDP's TaskDuration read 47–200 ms/s for the same in-view row across runs on this shared machine. The counts are exact, so the comparison rests on them.

**What a story cost, before and after.** Frames, evaluations and draws were always equal. Evaluations are per second; narration lines are those started in the 5 s window; audio nodes are those made as the page opened.

| where                            | doing         |  evaluations/s | Tone sounding | narration lines | audio nodes at open |
| -------------------------------- | ------------- | -------------: | ------------: | --------------: | ------------------: |
| in view, top or framed           | any           |        60 → 60 |         1 → 1 |           1 → 1 |                 4–7 |
| sandboxed frame, scrolled away   | rest, clock   |          0 → 0 |               |                 |                     |
| sandboxed frame, scrolled away   | tone          |          0 → 0 |     **1 → 0** |                 |                     |
| sandboxed frame, scrolled away   | playing       |          0 → 0 |               |       **0 → 1** |                     |
| same-origin frame, scrolled away | clock         |     **60 → 0** |               |                 |                     |
| same-origin frame, scrolled away | playing       |     **60 → 0** |               |           1 → 1 |                     |
| hidden page                      | tone          |          0 → 0 |     **1 → 0** |                 |                     |
| hidden page                      | playing       |          0 → 0 |               |       **0 → 1** |                     |
| frame set to display:none        | tone, playing |          0 → 0 |     **1 → 0** |       **0 → 1** |                     |
| frame shrunk to 0×0              | clock         |     **60 → 0** |     **1 → 0** |           1 → 1 |                     |
| frame never in view              | poster        |          0 → 0 |               |                 |           **4 → 0** |
| frame 0×0 from the start         | poster        |     **60 → 0** |               |                 |           **4 → 0** |
| 20 frames, the first in view     | poster        | 60 → 60 in all |               |                 |          **80 → 4** |

What it says:

- **The browser already stops some of it.** Chromium runs no animation frames in a cross-origin frame out of view or not shown, nor in a hidden page. But a same-origin frame out of view, and any frame of 0×0, drew 60 frames a second for no one.
- **Where the browser stopped the frames, it broke two things.**
  - A Tone kept humming its last pitch for ever, since nothing told it to stop.
  - A story playing stopped its narration at the end of the turn on screen, since the next turn started from a frame. On return it caught up a turn a frame, each starting part-way.
- **Twenty frames to a page** opened twenty audio contexts and loaded, compiled and decoded all twenty stories, though only one was drawn. Their timers fired 2.4 times a second; now none do.
- **The page's own load stays about 3.5 s of main thread either way**: twenty copies of a 5.5 MB exported page take that long to parse. The site's player is one cached 790 KB page, so there the parse is far smaller, and no real page frames twenty exports.

**The rule, as built** in `viewer/src/visibility.ts`, `playback.ts` and `viewer.ts`. One implementation serves the local window, the view in Claude, the site's pages and embeds, and an export.

- **Not visible** is any of these:
  - outside the viewport: an IntersectionObserver on the stage, which inside a frame, cross-origin too, measures against the top page's viewport;
  - the document hidden (`visibilitychange`);
  - the stage without size: a ResizeObserver, since WebKit calls a 0×0 frame's content intersecting, and in Chromium a display:none frame's observers say nothing at all.
- **Unseen, nothing is scheduled.** The playback asks for no animation frame and works out no frame. At rest that is all of it: no timer is set while unseen, and the e2e counts `setTimeout` calls to show it. Timers set while it was seen may still come due, such as the one that lets the audio output go 5 s after sound stopped.
- **Seen again, it draws now's moment at once** and goes on. Nothing is caught up, since a picture depends only on its moment.
  - It draws within the visibility callback itself rather than at the next frame. A page shown and a stage resized are both told before the browser paints, so the first picture shown is now's.
  - An IntersectionObserver is told only after a paint. So a story scrolled back in shows its old picture for one frame, in the sliver at the viewport's edge.
- **A story playing keeps its narration going** out of view and in a hidden page, as a video and an audio element do. It advances by the audio clock on one timer a chapter (`#follow`: at the chapter's end, or every 0.25 s while the next turn waits for its voice), and draws nothing.
  - **Why a hidden page too:** every browser keeps media playing in a background tab, and the rule of 2026-12-06 (playback preserves the person's intent) is that switching tabs never pauses the player. A story that reaches its end while hidden now says so when it does, so the transport takes it as the explicit pause that rule asks for, rather than learning it on return.
  - **The timers, hidden:** Chromium exempts a page playing audio from timer throttling, so the turns follow on as they would. A muted story, hidden, may be throttled to one timer a second, so a turn can start up to a second late, which no one is there to hear or see.
  - **It does not pause a muted story.** Pausing would change the person's state behind their back, which costs more to explain than one timer a turn.
- **Tones go quiet** when unseen, playing or not (`Narration.quiet`). A Tone follows the picture frame by frame, and with no frames it can only drone a stale pitch. The next frame drawn sounds it again, as tones.ts's rules say.
- **A story never near opens nothing**: no fonts, no shaper, no state, no compile, no narration fetched, and no audio context, which Narration now opens when first wanted.
  - It opens when it comes within a screen of the viewport (`NEAR_MARGIN`), shown and sized. A browser applies that margin only within one origin, so inside a cross-origin frame it opens on coming into view.
  - **One exception:** a view that may start playing with no press of its own opens at once. That is the session's own window, and the conversation's latest reply or turn, which takes up the story from the view above as that one ends. What it plays is heard wherever it is. An in-chat view not near within 250 ms reads its state once to learn which it is; an older reply's view then waits.
  - **Why the exception:** without it, a person watching one reply's view play, with the next reply's view below the fold, would hear the story stop at the end of the first.

**A press on Play before the player has loaded**, from the coordinator the same day. Two agents found it lost on the site: `.player:not(.loaded) iframe { pointer-events: none }` gave the press to a poster that took no click. Deferred opening widens that window. Now:

- **Before the player's page has loaded,** a transparent button over the poster takes the press, and the pill says "Starting the story…" with a spinner.
  - The player asks as it opens whether a press is held (relay.ts's `pressed`), and plays when told yes.
  - Its sound starts from the page's press, which Chromium allows a frame the page lets autoplay (`allow="autoplay *"`).
  - WebKit allows a frame sound only on a gesture of its own. There the story starts and waits on its Play for sound, as any story does whose sound has yet to start.
- **Once the player's page has loaded,** the frame takes the press itself. It holds it while the story still loads, before there is a view (`relayed.ts`, `primeAudio`), or while the view opens (`viewer.ts`'s `held`). The sound starts within the press, so it plays in WebKit too, and the page shows the same pending state (relay.ts's `held`).
- **Measured on the way:** Chromium sends no input to a cross-origin frame at opacity 0. Until it has drawn, the frame is at opacity 0.01 instead, which shows nothing over the poster and takes the press.
- **The embed page** holds a press the same way.

**Tests:**

- **Unit**, with fake observers, frames and timers (`viewer/test/visibility.test.ts`, `playback.test.ts`, `audio.test.ts`):
  - unseen, a playback draws nothing, asks for no frame, and sets no timer at rest;
  - seen again, it draws now's moment at once;
  - playing unseen, it starts each next turn's lines at its chapter's end on one timer, says `ended` and `play` in order, and rests at the end;
  - a pause clears the timer, Tones are quieted once, and no audio context opens until wanted.
- **`host-local/e2e/visibility.e2e.ts`:**
  - scrolled away in a sandboxed frame and a same-origin one: zero frames, evaluations and draws, and no timer set; then resumed, the dots where they are now;
  - a hidden page: zero ticks and evaluations, the Tone quiet, then humming again;
  - playing: the next turn's line starts out of view and again hidden, drawing nothing, and the bar reads where the story is on return;
  - 20 frames: the page costs one story's evaluations, the 19 unseen frames made no frame and no audio node since opening, and the tenth opens when scrolled to;
  - WebKit: zero work scrolled away.
- **`mcp/e2e/interface.e2e.ts`** presses before load on the full local stack:
  - Chromium runs with `--autoplay-policy=document-user-activation-required`, the policy people get, and presses on the poster and on the frame;
  - WebKit presses on the frame, then on the poster and then on its Play for sound;
  - each time, the pending state shows, the story plays, and its audio context runs.

**Verified** after rebasing on main (`afe0294`): build, check, lint (no warnings), 2632 unit tests (2631 pass, 1 opt-in skip as before), every host-local e2e file (71 of 71, none skipped), and mcp's interface and share-view e2e (6 of 6).

**Not verified:** a real background tab or minimized window (headless can't make one), Firefox, Safari itself, and the in-chat view in claude.ai, where only the latest reply's view now opens unseen.

## The site's player draws pictures, from their bytes (2026-12-10)

**The fault.** A peer session put an Image with an https `src` in a story on vizmode.ai. The beat passed its check and the picture was stored, but the site's player showed a blank box. The new `mcp/e2e/pictures.e2e.ts` reproduced it on the local stack, for a picture given as data as much as for one fetched, on the owner's page as on a visitor's. The player's console said `picture image-86fd0aee98e515f585e7.png could not be loaded: not an asset key`.

**Why.** The page around the sandboxed player answers its calls (relay.ts). Before it fetches an asset for the frame, it checks the key the frame names (`assetKey`). Its pattern took a dot in every path segment but the first. Narration's keys, `audio/<digest>`, have no dot in the first segment, so they passed. A picture's key, `image-<digest>.png`, is one segment with a dot, so it was refused. No picture ever reached the frame, and the stage drew the gray it shows until a picture arrives. No test of the relay had asked for a picture.

**Fixed:**

- `assetKey` takes a dot in any segment. It refuses a segment that is all dots (`.` and `..`), an address, a space and a leading slash.
- **Pictures travel as bytes, as narration does.** The frame's CSP (security.ts's `STORY_CSP`) loads images only as `data:` or `blob:`, and the frame's origin is opaque, so it can load no address. The page used to fetch the picture and turn it into a base64 `data:` URL for the frame. Now it hands over the bytes and their type, transferred rather than copied, as it does narration's. The frame makes one `blob:` URL of them for each picture (`PictureUrls`, `pictures.ts`). It revokes them when its document goes for good (`pagehide`), not when the document is kept for going back. A large photograph no longer crosses as base64, a third larger, nor sits in the DOM as an attribute's text. No CSP is widened.
- `Source` gains `picture(key)`, the bytes and the type. Each source draws from them as its document may:
  - **the site's player** (`RelaySource`: the owner's page, a visitor's, a shared link and the embed): a `blob:` URL made in the frame;
  - **the page around it** (`ContentSource` for a finished story, `Connection` for the owner's live one): fetches the bytes from the site's own origin and hands them over;
  - **in the conversation** (`McpSource`): a `data:` URL from the bytes, since Claude's sandbox allows images only as data, with no `blob:`;
  - **an exported page** (`StaticSource`): a `data:` URL of the bytes it carries, as before;
  - **the local browser window** (`Connection`): the server's own address, which its own page loads, since nothing sandboxes it;
  - **a video** (`video/frame.ts`): a `data:` URL from `picture()`. A frame is drawn as an SVG image, which loads nothing from outside itself, a `blob:` URL included.
- A picture's type is the one its source gives, or its signature's when that is missing or generic (`pictureType`), so a server's `application/octet-stream` never leaves it undrawn.

**Verified:**

- `mcp/e2e/pictures.e2e.ts`, on the hosted stack (vizmode-mcp, vizmode-auth and the site under wrangler's harness, the site behind a real port), in Chromium and WebKit. A story shows a 64 by 48 blue picture given as data and the test web's 4 by 3 red one by its https address, and is published through review. On the owner's live page, a visitor's page of the published story and its embed page, the player draws both:
  - each `<image>` has a `blob:` URL;
  - loaded again in the frame, under its own CSP, each has its true size, and its middle pixel is its color;
  - each is drawn at a size on the stage;
  - the player reports no picture it could not load.
- Before the fix, the same test timed out on the owner's page, with the console line above.
- `viewer/test/pictures.test.ts`:
  - `assetKey` takes narration's and pictures' keys, and refuses climbing, dots, addresses and non-strings;
  - a type is taken or sniffed, and a `data:` URL carries the bytes;
  - one `blob:` URL is made per picture, a failed load is tried again, and a revoked URL no longer fetches;
  - `ContentSource` fetches a picture's bytes from `<base>/assets/<key>`, and makes its `blob:` URL once.
- A screenshot of the owner's page, looked at: the blue picture on the left and the red on the right, drawn whole.

## Fullscreen on an iPhone: the player fills the window (2026-12-10)

**The ask.** On an iPhone the player had no fullscreen button, so a story couldn't be watched fullscreen in landscape, the way a phone shows any video. A phone's fullscreen player has a standard its owner knows from every other one: it keeps its controls clear of the notch and the home bar (the device's safe area), and its bar runs seamlessly to the edges, with the safe area inside the bar, not around it. The first screenshots were held to that.

**Why there was none.** iPhone Safari has no fullscreen of an element; only a `<video>` goes fullscreen. So `document.fullscreenEnabled` is false (in mobile WebKit's sandboxed frame the API is missing altogether), `pageFullscreen` returned nothing, and the bar hid the button.

**The design.** Where the browser has no fullscreen of an element, the Fullscreen button still shows, and fills the window. Where it has one (desktop, iPad, Android Chrome), nothing changes.

- **The site's player, owner or visitor** (`StoryPlayer`, every page that frames it). The frame asks the page through the relay, as it asks for bytes (`fill-able`, `fill`, and a live `fill` event with whether the page fills and the safe area). The page (`site/src/fill.ts`) then:
  - marks the root and the player `data-filling`;
  - lays the frame over the whole screen, edge to edge (`position: fixed`, `100dvw` by `100dvh`);
  - adds `viewport-fit=cover` to the viewport while it fills, without which iOS letterboxes the page and gives every inset as 0;
  - hides everything else (`visibility: hidden` on the body, the frame visible), and stops the page scrolling (`overflow: hidden`, `overscroll-behavior: none` on the root and the body).

  The player's own box stays in the page's flow, so the page beneath keeps its layout and its scroll. A first version fixed the whole `.player`, which took its box out of the flow: the page grew shorter and WebKit clamped its scroll (317 read as 203 while filled). Leaving restores the viewport tag and scrolls back to where the page was.

- **The safe area, inside the player, as a native player.** iOS gives a frame every `env(safe-area-inset-*)` as 0; only the top document has the real ones. So the page measures them: a probe padded by `--fill-safe-*` (each `env(safe-area-inset-*, 0px)`, a seam a test can set), read as it fills and again on `resize` and `orientationchange`. It sends them with the fill state. The player sets them as `--vm-safe-*` on its root with `data-filled` (`pageFill`), and clears them when it leaves. Inside (style.css):
  - the viewer's ground runs to every edge;
  - the stage, the scene's controls and the overlay keep clear of the top, left and right insets, so the 16:9 scene is centered in the room clear of all four;
  - the bar's background runs to the bottom and both sides, under the home bar, and its controls are padded by the bottom inset and the side ones.

  A version between put the frame inside the safe area on a backdrop. It was turned down: a native fullscreen player runs its bar to the edges, and a band of the page showing around it reads as a page, not a player.

- **Leaving.** The same button, now Exit fullscreen, or Escape: in the frame (`pageFill`) or on the page (`windowFill`), unless something took the key first, as an open menu does (Radix prevents its default). The button follows the page's answer, never the ask (state, not timers). Share leaves the fill first, then opens the sheet in the next task.
- **An exported page** (`documentFill`). Opened alone, the viewer already fills the window, so filling hides what else the page shows: a published story's license notice, which the site adds. A plain export holds only the player, so it gets no button. Framed, it gets none either.
- **Embeds on other sites.** The embed page passes no `fill` to `serveRelay`, so its frame is told no. The button shows only where the browser grants its own fullscreen.
- **The in-chat view** (`shell.ts`, `inChatFullscreen`). The host's own fullscreen comes first. Claude's keeps the conversation's message box, which is the native experience and what the button did before. Where the host offers `fullscreen` in `availableDisplayModes` (or the view is fullscreen already), the view asks for it with `ui/request-display-mode`. It follows the host's context or its answer, whichever came last, and never reads `document.fullscreenEnabled`. Only where the host offers none does it use the browser's own fullscreen, if the host's frame grants it; style.css and frame.css lay the view out in `:fullscreen` as in the host's fullscreen. With neither, there is no button. The host log line now ends `modes [...]`.
  - A version between preferred the browser's own wherever the frame granted it, and was turned back. Besides losing Claude's message box, it had to read `document.fullscreenEnabled` in every view. In WebKit, a frame not granted fullscreen then logs "Permission policy 'Fullscreen' check failed" as a console error, and share-view's WebKit test, which asserts a clean console, failed on it. Now the browser is asked only where the host offers no fullscreen.
- `FullscreenHost` gains `available()` and now lives in `fullscreen.ts`, with `fullscreenButton`, which shows the button only while the host offers it.

**Verified:**

- `mcp/e2e/sharing.e2e.ts`, new test "on an iPhone…", in Playwright's WebKit at 390×844 (`isMobile`, `hasTouch`). The page is told it has no fullscreen of an element, and the test checks that neither the page nor the player's frame says it has one:
  - the button shows, and a tap makes the frame cover the whole screen, with `viewport-fit=cover` on, the header hidden, the root and body `overflow: hidden` with `overscroll-behavior: none`, and the page still scrolled where it was (60);
  - with no insets, the scene is 16:9 and as large as fits above the bar: 390×219 in portrait, 613×345 at 844×390;
  - with an iPhone's insets set through `--fill-safe-*` and a resize (portrait top 59, bottom 34; landscape left and right 59, bottom 21), sent through the page's probe and the relay, the player says them back as `--vm-safe-*`. The bar's box touches the bottom and both sides. Its controls sit inside the insets. The scene is 16:9, as large as fits and centered in the room clear of all four;
  - Exit fullscreen puts the page back, header shown, scrolled to 60, its viewport tag as it was, and the player holds no insets; Escape leaves too, with the scroll kept;
  - the story's embed page shows no Fullscreen.
- Screenshots, looked at: in portrait and landscape, with and without the insets, the story covers the screen. With the insets, the bar runs flush to the bottom and side edges, its controls inset from the sides in landscape and lifted above the home bar, and the scene's ground runs under the notch: no band, nothing floating, as a native fullscreen video player. Back, the page is as it was.
- An exported page in mobile WebKit, by hand: a plain export has no button. With a license footer added, the button hides the footer, and Escape brings it back.
- `viewer/test/fullscreen.test.ts`:
  - `pageFill` is offered only once the page says it can, is active only as the page says, and leaves on Escape unless the key was taken;
  - it sets the insets the page says on the player's root and clears them when it leaves, and `safeInsetsOf` takes only numbers from 0 to 200;
  - in the in-chat view, the host's fullscreen is used where the host offers it, and `fullscreenEnabled` is never read, whether or not the browser has its own; where the host offers none, the browser's own, where the frame has it; with neither, no button.
- The existing desktop fullscreen tests pass: sharing's Share out of fullscreen in Chromium, export's WebKit menus inline and fullscreen, and the in-chat app and share-view fullscreen tests.
- Build, check, lint (exit 0), the viewer's 251 unit tests, and the e2e files mcp interface (14), sharing (4), share-view (5), host-local export (6) and app (27), none failing.

**Not verified:** a real iPhone (Playwright has no notch, so the insets are simulated, and `viewport-fit` changes nothing there), whether claude.ai's frame grants fullscreen or sends `availableDisplayModes`, a real swipe on the held page (Playwright's mobile WebKit takes no wheel or touch scroll), and the bar's menus as sheets from the bottom while filled, which may still reach under the home bar.

## Download moves into Share (2026-12-10)

**The decision.** The player's bar keeps play, mute, the timeline and time, captions, sources (when the story has them), chapters, Share and fullscreen, and the voice pill when it applies. Download leaves the bar everywhere: taking a copy away is a way of sharing a story, done rarely, and the bar's room, scarce on a phone, goes to what a person reaches for while watching. Mute stays on phones: the player sets the iOS audio session to "playback", so the silent switch no longer silences a story, and Mute is how a person does.

**Where the downloads went.** The bar's Share holds them, as `UiState.share` and the context decide (`Chrome.tsx`):

- **A story's page on the site, owner's or visitor's** (`share.by === "page"`). Share opens the page's own sheet, which already has a Download row: the owner's `ShareSheet.tsx`, the visitor's `StoryShare.tsx`, each with the web page and the video. The bar's Download just goes. A video on its way shows its progress under the bar's Share and in its name ("Share: making the video, …"), as it did under Download, since the sheet's job and the player's are one (`site/src/video.ts`'s `relayVideo`).
- **Claude's in-chat view** (`by === "view"`). The view has no files of its own (`shell.ts` gives it no `downloads` and no `video`), so SharePopover is unchanged; its "Open on vizmode.ai" says "Full size, download, publish".
- **Anywhere else with something to offer** (`ShareMenu`). The local browser window (`main.ts`, with `downloads`) and a relayed view framed by a page without a share sheet (`by === "site"`, with or without `downloads`): Share is a menu. It holds "Share on vizmode.ai" where the site holds the story, and the Download menu's own items ("Download the story as": web page, video, its progress and Stop), unchanged.
- **Neither sharing nor files**: no Share. That is the embed (the embed page passes no `video` to `serveRelay`, and the view no `share`) and the exported page.
- While the page around a relayed view has yet to say whether it has a share sheet, `share` is `{ by: "asking" }` and the bar shows no Share. Before, `null` meant both "asking" and "none", which was harmless while Download was its own button; now a view with `downloads` would have shown the menu for a moment, then the page's Share.

**Verified**, in Playwright's Chromium and WebKit, 1280 and 390 wide, light and dark, by two scripts written for this and not kept:

- Bars, as the buttons that show:
  - owner and visitor pages: 6 (play, mute, captions, chapters, Share, fullscreen) at 390, in both engines;
  - Claude's view: 6;
  - the local window: 6 (5 in mobile WebKit, which has no fullscreen there);
  - the embed: 5 (4 in mobile WebKit);
  - the exported page: 5 (4 in mobile WebKit).
    None has Download, and the embed and exported page have no Share.
- The downloads from their new places, at 1280 in light, in both engines. The owner's and the visitor's sheets, opened from the player's Share, gave the web page (`three-dots-in-a-row.html`) and a made video (`three-dots-in-a-row.mp4`); meanwhile the player's Share said "Share: making the video, Loading the story". The local window's Share menu gave `gradient-descent.html` and links the MP4.
- axe-core (WCAG 2.2 AA and best practices) found nothing in any of them: the players and the sheets' Download level, the embed, Claude's popover, the local window and its menu, and the exported page.
- The e2e tests that pressed the bar's Download, or its "Share on …" button, now go through Share:
  - `export.e2e.ts`: the window's Share menu, and WebKit's taps on its bar menus;
  - `sandbox.e2e.ts`: the framed view's Share menu, "Share on <host>" first, then the web page and the video;
  - `sharing.e2e.ts`: the gallery's video, made from the page's sheet, with the player's Share busy;
  - `interface.e2e.ts`: the player has no Download, and its sheet's Download level was already audited.
- Build, check, lint (exit 0) and the unit tests. Four unit tests failed while two browser runs loaded the machine (cli, exports, view-limit, voice-gate) and passed when run alone. The e2e files mcp interface (14), sharing (4), share-view (5) and publish (3), and host-local app (27), export (6) and sandbox (10), none failing.

## The player waits on the server's word of each line's voice, not a clock (2026-12-10)

**Why:** beats twice played without their voice in production. Production voices a beat in about 3.6 s at the median, and in over 4 s about 1 time in 5 (`notebooks/hosting.md`, "Narration latency after the voice gate", 2026-12-10). The player waited at most `NARRATION_WAIT`, 4 s, for a fresh beat's audio, then played it with captions. It also took a beat committed more than 30 s ago as having no voice to come. Both were timers guessing state, which the project's rule forbids: a player that guesses is wrong both ways, playing silent a voice that was seconds away and holding for a voice that will never come. So the player waits on the server's state of each line, and a line that won't be voiced plays with captions at once.

**The server's word: `speaking`.** A session now keeps the lines whose voice is on its way (`Session.speaking()`, as `beat/line`). A line enters when its beat's speech starts and leaves when its audio is stored and told (`line`), its speech fails, or the meter holds it back. Lines the meter holds back already, while voice is paused, never enter: they play with captions from the start. With no TTS (`VIZMODE_TTS=off`, a request to `/unvoiced`), nothing enters. Counted per key, since a beat removed while it is voiced and the beat committed after it under the same id may voice a line by the same name.

- **From the moment the beat can be read.** A commit or a replacement claims its lines as it puts the beat in the record, before storing it (`#claim`), and its speech takes the claim when it starts. A claim no speech took, because the save failed or the speech step faulted, is let go (`#unclaim`). The first version claimed when speech started, after the save. The live e2e caught a view reading the state in between: it got the beat with nothing on its way and played it with captions 206 ms after the commit.
- **Views are told** with a new message, `{ type: "speaking", lines }`, whenever the set changes. A beat's claim is told before the beat is broadcast. A line's `line` message goes before the `speaking` that drops it.
- **Views read it** in the state as `speaking`, from all three servers: the local server's `/api/sessions/<id>` (a session not live there voices nothing), `scene_view_state` (for the session itself, and in its stamp, so a look sees a line fail), and the hosted story's `viewerState`, read after `opened()`, which may set lines voicing.

**The player** (`playback.ts`). `NARRATION_WAIT` and the 30-second freshness test are gone.

- A play waits while any line of its turn has no audio and is on its way, however long that takes, saying "narration is on its way…". It looks again whenever something it depends on changes: the set, a line's audio arriving, the turn replaced or removed, the play superseded (pause, resume, another play), or the sound muted (`recheck`). Then it waits for the audio in hand to load or fail, with no cap.
- A run at a turn's end holds for the next turn's voice the same way, for as long as it is on its way.
- A line without audio that is not on its way plays with captions at once.

**Play, pressed while a voice is on its way, plays at once.** A press is the person's explicit request to watch now, and waiting on past it overrides them; captions carry the lines until the voice is there.

- **While the player waits**, for a play's first turn or for the next turn of a run held at the end of the one before (`Playback.waitingForVoice`), nothing plays. So the button says Play, and the view is told as the wait starts and ends (`PlaybackView.waiting`).
- **A press ends the wait.** Play, Space, a click on the scene or the overlay's Play all call `playNow`. The turn plays at once, with captions for its lines still without audio, and the button says Pause as it plays. Nothing but a press ends the wait early.
- **No voice part-way.** The voice doesn't join part-way, since timing resolves against the audio and the turn would jump. A line that began a chapter without audio stays captions-only to the chapter's end (`#silent`), and its timing is put off (`#deferred`), also while the chapter is paused part-way. A resume keeps the captions.
- **The next play is voiced.** The timing is taken once the chapter is left, or played, sought, cued or held again. Its next play, a replay or a seek back, is voiced on the voice's timing.
- **The caption's "no voice" mark** follows the same rule (`captionsOnly`).

**Every context:**

- **Local browser window:** the socket and the state. The socket closing is the connection lost (`Source.listen`'s new `onLost`), so the view takes nothing to be on its way, and a waiting beat plays with captions at once. Reconnected, it catches up from the state.
- **The site's live owner page:** the same `Connection`, held by the page around the sandboxed player. The relay carries `onLost` across as a `lost` live event (`relay.ts`).
- **Claude's in-chat view, local or hosted:** the state tool. A look that fails is the connection lost. The next look answered catches up even if its stamp is unchanged, since what changed meanwhile went unheard.
- **A shared, published or embedded story** (`ContentSource`), **an exported page** (`StaticSource`), and **`vizmode view`** of a session on disk: their state has no `speaking`. A line's audio exists or it doesn't, so nothing waits on a voice; audio in hand still loads before its turn plays.
- A failed `catchUp` (the state not answered) counts as lost too.

**A request that hangs has failed** (added at the coordinator's review). Since the player now waits for as long as the server says a line is on its way, a speech request that never answers and never fails would hold its beat forever. Core's ElevenLabs client gave its `fetch` no signal and no deadline. Now:

- **The deadline:** it aborts a request once nothing has arrived for `SPEECH_STALL_MS`, 20 s. That covers no headers, and no further piece of the body. An `AbortController` timer is set before the request and reset on the headers and on each piece.
- **Silence, not length:** a long line still streaming never trips it, and ElevenLabs' first piece comes in about 0.2 s.
- **The failure:** the abort throws `SpeechStalled` ("ElevenLabs sent nothing for 20 s, so the request was given up"). It goes the existing failure path, so the line leaves `speaking()` and the readout names it.
- **No immediate retry:** `whenToRetry` reads it as `later`, a failure that may pass. A retry now would hold the line another 20 s; instead the line plays with captions and the session voices it again later.
- **Shorter deadlines for tests:** the deadline is an option (`ElevenLabsOptions.stall`), and `VIZMODE_TTS_STALL_MS` sets it for a local server, as `VIZMODE_ELEVENLABS_URL` moves its voice.

**The speech path:** a line's audio and its timing (`<key>.json`) are now stored at once (`Session.#store`), not one after the other. They aren't wholly independent: the timing is what a later lookup finds speech made before by. So where the timing landed and the audio didn't, the timing is overwritten with `null`, which a lookup reads as nothing made. A key whose speech is held in memory (`#made`, made but not stored) skips the lookup and is stored whole. Either way, the line's speech is stored on the next try without asking the voice again. The bucket and the auth record's region are unchanged.

**Tests:**

- **The fake voice** gains these controls, and lets go of held answers when it closes or when the server that asked has gone:
  - `delay`: ms before it answers each line;
  - `refusing`: a 400, which is not tried again;
  - `stalling`: `"silent"` sends nothing, `"headers"` sends headers and then nothing;
  - `pace`: ms between the pieces of its answer.
- **`host-local/e2e/live.e2e.ts`**, three new tests in Chromium:
  - a beat whose voice takes 10 s shows "narration is on its way…", has not played at 9.5 s, and plays voiced (`sound: "on"`) once it lands;
  - a beat whose voice is refused after 6 s plays with captions on the refusal, not before it (the old player played at 4 s), and a session with no voice plays its beat at once;
  - with the voice a minute away, closing the page's socket from the server side (`routeWebSocket`) plays the waiting beat with captions at once.
  - with the voice stalled, silent and after its headers, and the server's deadline at 1.5 s, the beat plays with captions once the voice is given up, not before.
  - The bounds on "at once" are loose (seconds), since the machine ran at a load average of 60 to 110 from other work; each test is built so that the old player fails it on its lower bound or on its order.
- **`viewer/test/playback.test.ts`**, a new suite: waits past 6 s and plays voiced; a line not on its way plays at once with no status; the set emptied (failed, held, or lost) ends the wait; muting ends it; a run holds at a turn's end past 6 s, then plays the next turn voiced; a pause ends the wait and a play waits again.
- **`viewer/test/playback.test.ts`, "Play pressed while a voice is on its way":**
  - a press during the wait plays at once with captions, and the view hears the wait start and end;
  - the voice arriving part-way leaves the duration and the captions as they were, and the next play is voiced on the voice's timing;
  - voice arriving while paused part-way keeps a resume captioned, and a seek back plays it voiced;
  - a run held at a turn's end plays the next turn at once with captions.
- **`host-local/e2e/live.e2e.ts`, "Play pressed while a voice is on its way…":** the voice is 15 s away. While "narration is on its way…" shows, the button reads Play. A press makes it read Pause at once, and the turn plays with captions (`sound: "off"`) within 3 s of the press. The voice lands and the page fetches it, the turn ends, and Replay plays it voiced (`sound: "on"`).
- **`viewer/test/mcp-source.test.ts`:** a failed look says lost once, and the next look answered catches up with the same stamp.
- **`host-local/test/stall.test.ts`**, against the fake voice with a 300 ms deadline:
  - a stall, silent or after its headers, rejects with `SpeechStalled` after the deadline, read as `later`;
  - a line streaming in pieces 200 ms apart, over 400 ms in all, is never given up;
  - in a session, the stalled line is told on its way and then not, has no audio, and the readout says "not voiced yet: b1 l1 (making the speech failed: ElevenLabs sent nothing for 0.3 s, so the request was given up)".
- **`host-local/test/speaking.test.ts`:**
  - the set is told before the beat and again after each line;
  - a beat being stored (its save held) is already read with its lines on their way;
  - a failed line leaves it;
  - a partial grant drops the rest once admitted, and a paused meter claims nothing;
  - no TTS tells nothing;
  - the two writes start together;
  - an audio write that fails clears its timing, and the next `narrate` stores both with one request to the voice.

**Verified** (local; nothing pushed or deployed), at the final commit:

- `pnpm build`, `check` and `lint` exit 0.
- `pnpm test`: 3,211 tests, 3,210 pass and 1 skipped.
- e2e, the last run of each: live 22 of 22, app 27 of 27, share-view 5 of 5, interface 15 of 15, voice-minutes 6 of 6, unvoiced 1 of 1.
- Flakes on the way, all under load averages of 60 to 295 from other work on the machine, and all passing when run again:
  - live's "played notes" and "a turn that arrives while the window waits" timed out waiting 15 s for the Play overlay, in sessions with no voice;
  - axe found the sheet's link low in contrast mid-animation, in unvoiced (phone light WebKit) and in voice-minutes (desktop dark WebKit);
  - voice-minutes' 5-second wait for the "voicing" pill ran out once.

**Since, under still heavier load (load averages 120 to 270):**

- **Commands:** build, check and lint exit 0.
- **`pnpm test`:** 3,219 tests. The failures were all timing under load, none in code this changes:
  - the CLI suite's two-minute limit;
  - two voice-gate tests whose slots wait 300 ms;
  - an import CLI exit code.
    Run again, import-into passed. The gate test and the CLI suite failed again on their timeouts.
- **The viewer's and the speaking and stall unit tests:** 282 of 282.
- **The live e2e:** 23 of 24. The one failure was again a 60 s wait for the Play overlay, in "sound idle…". It passed alone, along with the other overlay tests that had failed before.

**Not verified:** production. The in-chat view learns a change at its next look, every half second for 20 s after any change and every 4 s after that, so it plays a voiced beat up to a look later than the socket's views do.

## Fonts for the world's scripts (#208, 2026-12-10)

**The report.** "How Writing Was Invented" (feedback `…6c6f3f68`) showed no writing. Hebrew, Arabic, Devanagari, CJK, kana, IPA letters and Phoenician were all missing; nothing said which scripts draw; and the check named one missing character at a time, so the session gave up trying.

**What draws now.** Beyond what every player's fonts draw (`FONT_RANGES`: Latin, Greek, symbols), text and captions draw:

- extended Latin (Vietnamese, African letters), IPA, spacing modifier letters and combining marks, polytonic Greek and Cyrillic. They come from the faces every player carries, which have them (Inter, New Computer Modern, JetBrains Mono), in every weight, and from Noto Sans for the rest and for a letter whose marks none of those places;
- Hebrew and Arabic, right to left; Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada and Malayalam; Phoenician, cuneiform and Egyptian hieroglyphs. One unhinted Noto face each, regular weight;
- Chinese, Japanese and Korean, from Noto Sans CJK SC cut to the unified and compatibility ideographs, kana, Hangul, CJK punctuation and full-width forms: 6.3 MB in the repo, of 16.4 MB.

All are OFL 1.1. Their notices are kept in `scene/fonts/Noto-LICENSE.txt` and `NotoSansCJK-LICENSE.txt`, which also say where each file came from and how the CJK one was cut.

**Loaded only when a story uses them.** `SCRIPT_FONTS` (scene's `font-files.ts`) lists each script's faces and the code points each draws.

- **Chunks.** Each face is a chunk of its own, cut to its code points and named by its digest, as the fonts and MathJax chunks are (`build-chunks.ts`, 62 chunks).
- **Loading.** A face loads the first time the shaper needs it. Until then the frame is pending, as it is for MathJax.
- **A face that fails to load** stays failed, as state, not on a clock. Its text is drawn without that script's letters, and the frame says so with a warning (`FONT_LOAD_FAILED`), which the player shows as its part-failed status. It is tried again only at a real need (`Shaper.retryFonts`): in a player, a new turn (Playback's `add`), the connection's return (`online`) or a reload; in the hosted engine, the next job. The texts drawn without it are then shaped again. The loaders keep no wait of their own: the chunk loader's `loadOnce` for a face retries at once when asked, and the local window drops a failed fetch. The base fonts and MathJax keep their timed retries, which this change leaves as they were.
- **Choosing a face.** The shaper picks the face for a character from the ranges each face may draw, before it loads anything. So the choice is the same on the server, which reads whole files, and in every player, which loads the cut chunks. `font-parity.test.ts` now shapes every script both ways and gets the same keys, picture, boxes and issues.
- **CJK slices.** CJK is too large to load whole (5 MB of brotli), so it comes in slices:
  - kana and punctuation (70 KB brotli);
  - the common ideographs, the first levels of GB 2312 and JIS X 0208 (920 KB);
  - the next most common, their second levels and Big5's first (1.1 MB);
  - the rest in six slices by code point;
  - common Hangul (KS X 1001, 190 KB) with the jamo, and the rest of Hangul.

  The levels are read from the browser's own decoders (gbk, euc-jp, big5, euc-kr), so no table of them is carried.

- **How each player gets them:**
  - the local window: whole files from the local server's `/fonts/`, as it gets the others;
  - the in-chat view: chunks from the site or through the host (`scene_view_chunk`), as with its fonts and MathJax;
  - the site's player: chunks from the site, which serves and keeps every chunk the manifest names;
  - an exported page: each face the story's text needs, cut to the characters it writes (core's `storyScriptFaces`). A page with no other script carries none;
  - the video: the server's shaper, which draws the burned-in captions too;
  - the hosted service: its engine and exporter isolates fetch a face only when a story uses it, through a binding the service gives them (`env.FONTS`, `ScriptFontFiles` in mcp's `engine/script-font-files.ts`), which reads the service's static assets. The engine fetches the player's chunk by its digest, so it draws as the players do. The exporter fetches the whole file, so its cut is the same bytes as the local export's. Each keeps a face once loaded. A first version bundled the files as modules instead; it is measured below.

**Shaping.**

- **Right to left.** `bidi.ts` is a compact form of Unicode's bidirectional algorithm. A paragraph runs the way its first strong letter does. Numbers, and Latin inside Hebrew, run left to right. Neutrals take the direction around them. Each line's runs are reordered, and brackets are mirrored. Glyphs keep reading order, so keys and reveals follow the text.
- **Marks.** A letter and the marks after it are one cluster, drawn from one face, so the marks sit on their letter (t̪, ɑ̃, Hebrew points). Arabic's dots, which Noto draws as glyphs of no character, go with their letter.
- **Line breaks.** With `maxWidth`, Chinese and Japanese break between characters, never before a closing mark or small kana, nor after an opening mark.
- **The lint.** Its reading of a text, for its messages and rows, now handles right-to-left lines, and a mark above its letter no longer starts a new row.
- **Captions.**
  - In the player, a caption is `dir="auto"`. The player gives the page the face of each script a caption is written in, as a font family captions list (`--caption-scripts`), so a caption reads where the system has no font for it.
  - The video's burned-in captions set their words in bidi order, as the player's do.

**The warning** names a script that no font draws, whole: `text "བོད་ཡིག" is written partly or wholly in Tibetan, a script no bundled font draws, so that script is left out (the manual lists the scripts Text draws, under Text)`. Symbols, and stray letters of a script that does draw, such as emoji or a rare ideograph, are listed as before. The manual's line on text sizes is followed by one listing the scripts.

**Measured.** The base is main at `546f90b` and the branch is built on it; sizes are raw (brotli, quality 11).

|                                | before                | after                 | change             |
| ------------------------------ | --------------------- | --------------------- | ------------------ |
| the local window's script      | 2,449,069 (720,960)   | 2,462,727 (725,769)   | +13.7 KB (+4.8 KB) |
| the in-chat view, `shell.html` | 2,745,125 (722,095)   | 2,761,978 (727,655)   | +16.9 KB (+5.6 KB) |
| the site's player              | 2,564,347 (687,478)   | 2,580,961 (692,826)   | +16.6 KB (+5.3 KB) |
| the export template            | 5,792,201 (1,545,688) | 5,806,184 (1,549,933) | +14.0 KB (+4.2 KB) |
| the fonts chunk                | 1,477,479 (523,890)   | unchanged             | 0                  |

- **Where the 5 KB goes.** The script table and Unicode's script names for the warning (3.1 KB of brotli), bidi (1.2 KB), and the manifest's 62 more chunk names (1 KB). A story in English fetches nothing more: the e2e tests assert it in the local window and the in-chat view.
- **First render of a Latin story.** `load-bench.ts` ran the site's player, alternating base and branch three times, five runs each. The bytes on the wire went from 1,211,368 to 1,216,807 (+5.4 KB), all of it the player's own file; no font or chunk more was fetched. The time to the first frame could not be told apart from the machine's noise: its load average was 150 to 200, from other sessions. The base painted in 455, 292 and 635 ms (medians of five), the branch in 283, 538 and 383 ms. A slowed run (`--cpu 4 --net fast4g`) taken earlier under less load painted in 1,996 ms before and 2,029 ms after, on bases a few commits apart.
- **The cost of shaping Latin.** Measured as CPU time, which the load disturbs less: 2,000 different Latin sentences shaped with the base shaper and with the branch's, alternated ten times. They took 1,513 ms and 1,572 ms (medians), +4%, about 0.03 ms more a text. The new work is the pass that groups a letter with its marks and checks each script's fonts. The bidi and CJK line-break passes are skipped where a paragraph has no right-to-left or CJK letter.
- **Script chunks, brotli at quality 9.** Phoenician 3 KB, Hebrew 7 KB, Gurmukhi 11 KB, Tamil 15 KB, Malayalam 25 KB, Kannada 31 KB, Telugu, Gujarati and Odia 40 KB each, Bengali 43 KB, Arabic 49 KB, Devanagari 55 KB, kana 70 KB, Greek's regular sans 9 KB, Cyrillic's 22 KB, IPA's 33 KB, common Hangul 191 KB, hieroglyphs 303 KB, cuneiform 346 KB, common ideographs 922 KB.
- **The hosted Worker.** In the production deploy's dry run, `vizmode-mcp` is 27.78 MiB (9.34 MiB gzipped), against 27.71 (9.32) before. With the fonts bundled as modules, it was 36.67 MiB (15.68 MiB gzipped).
- **The hosted isolates' memory** (mcp's `scripts/script-memory.ts`). The stack ran under `wrangler dev`, and workerd's inspector read the heap and buffers. Each story was checked, a frame drawn, then exported, in one explainer, after a full collection unless the reading is a peak. The base is `24a0be7`.

  |                                          | base                            | fonts as modules | fonts on demand |
  | ---------------------------------------- | ------------------------------- | ---------------- | --------------- |
  | English story, engine                    | 17.2 MB heap, 18.3 MB buffers   | 17.3, 27.3       | 17.4, 18.4      |
  | English story, exporter at its peak      | 30.3, 18.5                      | 30.4, 27.4       | 30.4, 18.5      |
  | English story, exporter after            | 0.5, 4.1                        | 0.5, 13.1        | 0.5, 4.1        |
  | every-script story, engine               | 18.1, 18.3 (draws none of them) | 37.9, 27.3       | 27.4, 22.4      |
  | every-script story, exporter at its peak | 32.8, 18.7                      | 37.2, 28.6       | 37.0, 20.2      |

  Data modules are resident: every isolate held the 9 MB of the scripts' fonts whether a story used them or not. Fetched on demand, an English story costs what it did before. The every-script story's check, on demand, raised no font warning, so the engine drew every script; the base's raised one for each.

- **An exported page.** The every-script test story carries 54 faces, 383 KB (511 KB as base64). Most of it is the extended Latin, IPA, Greek and Cyrillic faces, every weight cut to a few letters, plus Devanagari's and Kannada's layout. Hebrew alone is 2.6 KB.

**Verified.**

- `scene/test/scripts.test.ts` covers:
  - which fonts each script's characters belong to;
  - a story in English loading none, and Hebrew loading only Hebrew;
  - right-to-left order, numbers in it, a Hebrew word in English, and mirrored brackets;
  - Arabic joining with no glyph of no character;
  - Devanagari's vowel sign before its consonant;
  - a combining mark drawn from one face;
  - CJK line breaks;
  - waiting for, and failing to load, a face;
  - the grouped warning.
- `viewer/test/font-parity.test.ts` checks every script, whole files against cut chunks.
- Core's `story.test.ts` checks which faces a page carries.
- mcp's `subset.test.ts` checks that the hosted exporter cuts the scripts' faces to the same bytes as the local export, CJK without its alternates.
- `scripts.test.ts` checks a face that fails to load: it stays failed, with no further try at later frames or texts, its letters left out and said, until `retryFonts`.
- `host-local/e2e/scripts.e2e.ts`, in Chromium and WebKit, covers:
  - the local window: the scripts story, and an English one that fetches no script font;
  - an exported page from disk, with no network;
  - an MP4 with burned-in captions, one frame per captioned line.
- `app.e2e.ts`'s "text in every script, in the in-chat view" covers the local server through the host, in Chromium and WebKit, and the hosted service from the site.
- **On the first version:** build, check, lint (exit 0, no warnings) and the unit tests, 3,287, none failing; and the e2e files `scripts` (3), `live` (20), `app` (30), `export` (7) and `video` (2), none failing.
- **After the fonts on demand and the retry by state**, rebased on main at `24a0be7`:
  - build, check and lint (exit 0, no warnings);
  - the unit tests: 3,298, the leak check (`temp.test.ts`) among them. Under load, `cli.test.ts` timed out and `voice-gate.test.ts` waited short; both passed when run alone (12 of 12);
  - the e2e files `scripts` (3), `app` (30, the hosted service's views among them), `export` (7), and mcp's `sharing` (4), `share-view` (5) and `interface` (15), none failing.
- A production deploy's `--dry-run` builds the site for production, and the unit tests then refuse to run until `pnpm build` is run again. `scripts.e2e.ts` failed twice at first while the machine's load average stood near 200: a press of Play landed while the window was still opening. Its waits now press Play until the story plays, as `app.e2e.ts`'s do.
- **Looked at**, in every capture: right-to-left order, and numbers and mirrored parentheses in Hebrew and Arabic; Arabic joining; Devanagari's conjuncts (क्ष, न्द) and pre-base vowel signs; Bengali's and Gujarati's pre-base signs; and Kannada's conjunct (ನ್ನ). All of these were checked in the scene and in the captions. A probe of fontkit, before any of this was built, also showed the lam-alef ligature, Devanagari's reph and Tamil's two-part vowel shaped right. The video's Hebrew caption first set its words left to right; it now matches the player's.

**Limits.**

- One weight for the Noto scripts: bold Hebrew draws regular.
- No Thai, Tibetan, Ethiopic, Georgian, Armenian, Sinhala or CJK Extension A and beyond: they are left out, and the check names them.
- A right-to-left paragraph keeps the `align` it is given. The manual says to give it `"right"`.
- An exported page carries only the script letters its story writes. A letter that a component makes as it runs, of a script the story never writes, is left out there.
- On the hosted service, a face reaches an isolate through one more RPC to the service, the first time a story draws from it.

## The base fonts and MathJax retry by state, not a clock (#211, 2026-12-11)

#208 made a script's face that fails to load stay failed until a real need. The base fonts and MathJax still retried on clocks, five of them:

- `FONT_RETRIES` (1 s, then 3 s) on the fonts chunk;
- `loadOnce`'s `RETRY_AFTER` (5 s) on the math chunk;
- the shaper's `MATH_AGAIN_AFTER` (10 s) on MathJax;
- MathJax's own glyph files, each with `RETRIES` (0.25, 1 and 3 s) and `AGAIN_AFTER` (10 s);
- and under all of them on the site, `fetchChunk`'s `CHUNK_RETRIES` (0.5 s, then 2 s).

**Now none of them keeps a clock.** A part that fails to load is a known failure, said at once, and it stays failed until a real need tries it again. The needs:

- in a player: a new turn (Playback's `add`), a press of Play or of the view while it opens, the connection's return (`online`), or a reload;
- in the hosted engine and the local one (host-local's `engine-child.ts`, which had none): the next job.

**What changed:**

- **The shaper.** `Shaper.retryFonts` became `retryFailed`. It forgets a failed script face, a failed MathJax and the failed glyph files (`MathEngine.retry`). A formula that needs a failed part is left out with `LOAD_FAILED`, at every frame, until then. Afterwards the next formula that needs a glyph file starts loading it and waits for it, as a pending frame, rather than failing again at once.
- **The base fonts.** Nothing is drawn without them, so the view opens only once they load (`needs.ts`'s `untilLoaded`). A failure sets the part-failed status at once and reports `the fonts did not load: …` to the server log. The view then rests until a press or the connection's return. Before, after 4 s it gave up with "could not open the session", for good.
- **`loadOnce`.** It shares a load in flight, keeps a success, and forgets a failure. The next ask tries again at once. Whoever asks decides when.
- **`fetchChunk`.** A failed fetch is made once more at once, past the browser's cache. That answers a known failure, Chrome's `ERR_CACHE_WRITE_FAILURE` (2026-12-07), not a guess at time, so it stays. Past that the chunk has failed.
- **The local window** now checks the fonts' status, where it used to take a 404's body for a font.
- **The status** said "Try again in a minute.", which promised a clock. It now says "Part of this story could not be loaded. Press play to try again." That is true in every host: a press of Play is a real need. It reads well on the rendered page, with the Play button in view, whether the formula or the fonts failed (sandbox e2e screenshots).

**No fetch deadline was needed.** Each request settles on its own, by answer or by network error. Nothing here waits on a timeout to give up.

**Tests:**

- Unit tests check that the failed part stays failed with no timer set (`setTimeout` mocked, `Date.now` moved an hour on), with the failure said, and that a real need loads it:
  - scene's `lazy-math.test.ts` (MathJax);
  - `math-glyphs.test.ts` (a glyph file; `MathEngine.retry`);
  - `scripts.test.ts` (renamed);
  - viewer's `needs.test.ts` (the base fonts' wait for a need);
  - `chunks.test.ts` (`loadOnce`, and `fetchChunk`: once, then once past the cache, with no try of its own).
- host-local's `sandbox.e2e.ts`, in Chromium, plays the site's player with a chunk that never arrives:
  - with MathJax missing, the view says so and draws nothing half-made. After 11 s nothing more has been asked. Once the chunk is back, a press of Play draws the formula whole and the status goes;
  - with the fonts missing, the view says so. After 6 s nothing more has been asked. A press on the view opens the story and draws it.

**On this change** (branch `issue-211-212`, on main at `6c40aa55`):

- build, check and lint all exit 0;
- the unit tests: 3,429 run, 3,427 passed, none failed. `cli.test.ts`'s suite hit its 120 s limit under load, and passed alone (6 of 6);
- `app.e2e.ts`: 30 of 30;
- `sandbox.e2e.ts`: 11 of 11.

## A turn committed while the window connects was lost (#210, 2026-12-11)

The race of "A race the e2e found" had a second half. The view listens before it reads the state, and catches up on every (re)connection, but only once it is ready: an `onOpen` that came while the state was still being read was dropped. The server tells a turn only to the viewers it has when the turn is stored. So a turn committed after the server read the state for the page, and before the page's socket reached the server, was in neither the state nor a message. The window showed nothing and logged nothing, and stayed so until the next turn.

That is the "b1 never ended: []" the live e2e reported on a loaded machine, an empty event log. Claude commits its first turn the moment the window opens, so this is the case that matters.

**The fix** (viewer.ts's `boot`): an `onOpen` that comes while the state is being read marks the view behind, and the view catches up once more when it is ready. The in-chat views have the same gap, closed the same way: `McpSource`'s first look, answered before the view was ready, was dropped, and later looks catch up only when the stamp changes. `McpSource` still calls `onOpen` once as it starts listening, before the state is asked for. That call needs no catch-up, and it is ignored as before.

**The test** (`live.e2e.ts`, "a turn committed between a window's read of the story and its connection opening plays"): Playwright holds each step until the one before it is done. The server reads the state, a turn is committed, then the socket connects, and only then does the page get the state. Against the viewer before the fix it fails with "b1 never ended: " and an empty log. With the fix, b1 plays and ends.

**And a catch-up could take a turn away.** Catching up made the next fault common. A catch-up reads the state while the socket goes on bringing messages, and it applied each message as it came. The server may read the state before a turn is committed, then send the turn before the page has the state. Merged afterwards, the older state lacks the turn, and `merge` takes away a turn the state doesn't have. The turn vanished mid-play: "play b1" and never "ended". On reconnecting this was rare. Once every boot whose socket opened early caught up, it happened under load: most likely the two live e2e failures that waited out their two minutes in one loaded run, a page showing no turn at all. **The fix:** while a catch-up's state is being read, live messages wait, and follow the state, as they already did at boot. Its test, "a turn heard while a window catches up stays, not taken away by the older story it reads", holds the catch-up's read until the turn's message has been dispatched in the page. Against the viewer with only the first fix it fails with "b1 never ended: play b1". With both fixes it passes.

**And a missed word played a turn unvoiced.** The session tells views a turn's lines are on their way (`speaking`) before it tells them the turn. A socket that reached the server between the two heard the turn and not the word. The turn played at once, with captions, while its voice was coming. That was the live e2e's "a voice that stalls" failing with the play 205 ms after the commit, where the stall comes at 1.5 s. Holding messages wasn't enough, since the word never came at all. And held messages put back after a state could now be older than it. A "speaking" sent before the read but heard after it would undo the state's newer word, and the view would wait for a voice that had failed.

**The fix: numbered messages.**

- host-local's `SocketChannel` numbers every message it sends (`seq`, core's `NumberedMessage`).
- The state says the count it holds the messages up to. The server now reads the record, the lines on their way and the count at one moment, with nothing awaited between them. Every message tells of a change the state holds by the time it is sent.
- The view drops a message its state already holds. A message that comes after one the view never heard waits, and the view catches up first.
- A catch-up reads one state at a time, and once more if asked meanwhile, so an older state never lands after a newer one.
- Sources that number nothing are unchanged: in-chat views, which look for changes, and the hosted service.

Its test, "a window that missed the word that a turn's voice is on its way waits for the voice all the same", keeps the first `speaking` from the page with the voice held. Against the viewer without numbers, b1 played and ended at once with captions. With them, the window says the narration is on its way, and plays b1 voiced once the voice is let go.

## Symbols of UIs and terminals (#161, 2026-12-12)

**The report.** A session drawing Claude Code's terminal found that ✻ didn't render, and it avoided ↯, fast mode's icon. Both are in `FONT_RANGES`, so every player may draw them, but none of the three faces every player carries has them. The check warned, and the symbol was left out.

**Measured first.** These are the blocks UIs and diagrams write in, counted in assigned code points. A symbol counts as drawn when, in every style (regular, italic, semibold, bold), one of the faces the shaper falls back through has it: Inter, New Computer Modern or JetBrains Mono.

| block                               | assigned | drawn before | drawn now | still left out                      |
| ----------------------------------- | -------- | ------------ | --------- | ----------------------------------- |
| Arrows (2190–21FF)                  | 112      | 43           | 112       | 0                                   |
| Miscellaneous Technical (2300–23FF) | 256      | 122          | 249       | ⎺ ⎻ ⎼ ⎽ ⏫ ⏬ ⏰                    |
| Box Drawing (2500–257F)             | 128      | 128          | 128       | 0                                   |
| Block Elements (2580–259F)          | 32       | 32           | 32        | 0                                   |
| Geometric Shapes (25A0–25FF)        | 96       | 44           | 96        | 0                                   |
| Miscellaneous Symbols (2600–26FF)   | 256      | 16           | 256       | 0                                   |
| Dingbats (2700–27BF)                | 192      | 24           | 180       | ✅ ✊ ✨ ❌ ❎ ❔ ❕ ➕ ➖ ➗ ➰ ➿ |
| Supplemental Arrows-A (27F0–27FF)   | 16       | 6            | 16        | 0                                   |
| Supplemental Arrows-B (2900–297F)   | 128      | 3            | 128       | 0                                   |
| all                                 | 1,216    | 418          | 1,197     | 19                                  |

- JetBrains Mono already draws all of Box Drawing and Block Elements, and ✓ ✗ ⏎ ⌘ ⚠. Those stay its own, and the fallback carries none of them.
- Of the issue's symbols, ✻ ↯ ⏵ ⎿ ✔ ✘ were missing. ✓ and ✗ were drawn already: JetBrains Mono's in code, Inter's in text.
- Three symbols (⌢ ♀ ⚲) were drawn in some styles and not others. The fallback holds them, and a face every player carries still draws them where it can.
- The 19 left out are emoji, which Noto draws only in color, and the terminal's scan lines. No font here has them. The check still names each one, as before.

**The fonts.** No one OFL font covers the blocks, so three are used, each for what it has and the one before it lacks:

- Noto Sans Symbols 2 2.008 (`dingbats`): dingbats, geometric shapes, media controls (⏵ ⏺ ⏸) and most signs, 319 characters. It is first for every block but the arrows.
- Noto Sans Symbols 2.003 (`symbols`): the rest of the technical block (⎿ ⎯, the dentistry and APL symbols) and of the signs (⚙, the planets), 235 characters.
- Noto Sans Math 3.000 (`arrows`): all of Arrows and Supplemental Arrows-A and -B (↯ ⇄ ⤴), 225 characters. It is first for the arrow blocks, so their arrows match one another.

All three are OFL 1.1, from the source #208's Noto fonts came from, the unhinted TrueType files:

| file                         | URL                                                                                                                        | SHA-256 of the whole file                                          |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| NotoSansSymbols2-Regular.ttf | https://github.com/notofonts/notofonts.github.io/raw/main/fonts/NotoSansSymbols2/unhinted/ttf/NotoSansSymbols2-Regular.ttf | `c4a0a80f0041ce4be81e2478faad22776d23edb98ae3f0d19bd37044820ecf9d` |
| NotoSansSymbols-Regular.ttf  | https://github.com/notofonts/notofonts.github.io/raw/main/fonts/NotoSansSymbols/unhinted/ttf/NotoSansSymbols-Regular.ttf   | `6eea9cb4cd39269ea9f95ba5c2735f80ae74049dfc9e1a7c932a5cfc8f0c3030` |
| NotoSansMath-Regular.ttf     | https://github.com/notofonts/notofonts.github.io/raw/main/fonts/NotoSansMath/unhinted/ttf/NotoSansMath-Regular.ttf         | `b127e84699212b6b2ef50aff58e0ebebeec04ffe6db1b9eb9e209c8c3d97b4aa` |

**The cut.** `packages/scene/scripts/cut-symbols.ts <dir of the whole files>` works out each font's share, as above. It cuts each with HarfBuzz's `hb-subset --no-hinting --no-layout-closure`, as the CJK font was cut, and writes the table of what each keeps (`src/symbol-ranges.ts`, 127 lines). The cut files keep their fonts' names and their name tables. `Noto-LICENSE.txt` says that they are cut, how, and to what.

**In the machinery #208 built.** The three are entries of `SCRIPT_FONTS` (`SYMBOL_FONTS` in `font-files.ts`), so they have no loading path of their own. Each is a chunk, loaded the first time the shaper needs it, and so is each player's way of getting them: the local window, the in-chat chunks, the site, an exported page, the server's shaper, the hosted engine and exporter. Two things are new:

- `scriptFontsFor` used to give nothing for a character of `FONT_RANGES`. Now, for one in 2190–297F, it gives the symbol font that holds it. The shaper still tries the faces every player carries first, so a symbol any of them draws in the text's style comes from that face.
- **Exports.** Core's `storyText` adds every character of `FONT_RANGES` to every page's text, for what a component may make as it runs. That would have put all three symbol fonts in every page, so it now leaves out the characters a symbol font holds. A page carries a symbol font only where its story writes one of that font's symbols, cut to those symbols, as with a script's letters. No standard component writes any of them as text (searched: only ♮ appears, and the Staff draws it as a path).

**Looked at, and fixed.**

- **The first picture.** A Code node with a Claude Code transcript (`✻ Thinking… (esc to interrupt)`, `⏺ Read(…)`, `  ⎿  Read 3 files`, `✔ 2 tests passed  ✘ 1 failed`, `↯ fast mode  ⏵⏵ accept edits on`), with a line of Inter under it. Every symbol drew. But in the code, each Noto glyph kept its own width: ✻ is 0.75 em, ⏺ 0.91 and ✔ 0.93, against JetBrains Mono's 0.6 em cell. The columns broke: "Read" after ⏺ stood half a cell right of the ⎿ below it.
- **The fix.** A new field, `ScriptFonts.cell`, which the symbol fonts set. In monospaced text, each of their glyphs takes one cell of the mono face, as a terminal sets a symbol its font lacks. The glyph is centered in the cell. If it is wider than 0.86 of the cell, it is shrunk to fit, toward the middle of a capital, so it stays on the line. Proportional text keeps the glyphs' own widths.
- **After the fix.** The transcript's columns line up, and each symbol sits on the row with the text: ✻ about a capital's height, ⏺ and ⏵ centered, ✔ ✘ smaller than in Inter but whole. In Inter, ✻ ↯ ⏵ ✔ ✘ ☐ ☑ ⚙ ⇄ ⤴ stand on the baseline at about cap height, with ✔ ✘ heavier than Inter's own ✓ ✗, as the heavy marks are. Both themes are clean.
- **The exported page**, opened from disk with no network: in Chromium (an offline context) and in WebKit, dark and light, it drew the same symbols as the server's frames, before and after Play. No request left the page, and the page logged no errors. It carries the three faces cut to the story's symbols: 2,382 bytes (dingbats), 1,389 (symbols) and 1,665 (arrows).
- **Noto's ⎿** runs from the baseline to a capital's height, an L. In the transcript, under a ⏺ line, it read as a capital L, not an elbow from the line above. The next section takes it up.

**Pieces that join across lines** (the same day, from what the pictures showed).

- **The principle.** Characters Unicode made to join across lines span their row's whole height in monospaced text, as a terminal draws them. These are:
  - the pieces of tall brackets, braces, integrals and sums (U+239B–23AE, 23B0–23B3: ⎛ ⎜ ⎝ ⎮ ⎲);
  - the dentistry symbols, "light vertical and …" (U+23BE–23CC: ⎾ ⎿);
  - box drawing and block elements (U+2500–259F).

  ⎯ (U+23AF), the horizontal line extension, joins along its line instead. In a cell its advance is fitted to the cell, so a run of ⎯ is one line; before, each was shrunk to 0.86 of a cell and they stood apart. The scan lines ⎺⎻⎼⎽ would join too, but no font here draws them. Proportional text keeps every glyph as its font draws it.

- **Why box drawing and block elements too.** The coordinator took JetBrains Mono's box drawing as the model, so it was measured. The face draws its brackets and blocks to its own line, descender to ascender, 1.32 em. It draws its box drawing 0.1 em past that line at each end, 1.52 em. Code's rows are 1.55 em apart. So in Code a stacked bracket broke by 0.23 em at every line, a column of █ was striped, and a box's sides broke by 0.03 em at every line. That last break showed as notches when zoomed in (`pics5/dark-brackets.png`). It is the same principle, so they span their row too.
- **The row.** A shaped text now knows its row as its line step, `leading` times its size, centered on the middle of the mono face's line. Code passes its own step, 1.55 (`ROW` in `code.ts`), on each token's text. Before, a token was one line, and its leading changed nothing. A piece reaches 1% of its row past each end, so stacked pieces overlap instead of meeting at a seam that antialiasing shows. That overlap is 0.03 em, under the lint's 0.1 em for letters that collide.
- **The stretch** (`stretch` in `shape.ts`). It maps a piece's ends onto its row's ends:
  - A band at each end and one about the middle, each 12% of the piece's height, move whole. The middle's band goes to the middle of the row. So the foot of ⎿, the hook of ⎛, the point of ⎨, and the bar of ─ or ├ keep their shape and place. ├'s bar stays level with ─.
  - Between the bands, a cubic (Hermite's) lengthens the straight strokes, as steep as the bands where it meets them, so a curve through it does not kink.
  - A piece from the mono face spans its face's line, or its own ink where that reaches further about the line's middle. So all of JetBrains Mono's pieces keep their places about one middle. A piece from a symbol font spans its ink.
  - A symbol font's pieces have their advance fitted to the cell, so the foot of ⎿, drawn to its advance's edge, meets the next cell. Its ink reaches 0.01 em past the cell, as JetBrains Mono's └ reaches past its own.
- **A first cut** stretched JetBrains Mono's box drawing from its line, as for its brackets. That carried its 0.1 em overhang past the row, and the lint then called each line of a box an overlap with the next. Taking the source extent about the line's middle, as above, fixed it.
- **Looked at** (`pics6`, `pics7`), in both themes:
  - In the transcript, ⎿ hangs from the bottom of the ⏺ line's row to the bottom of its own, and its foot turns right under the next column: an elbow from the line above, as in the terminal.
  - ⎛⎜⎝ and ⎞⎟⎠ are one bracket over three lines; ⎾⏋ over ⎿⏌ make a box; ⎰ over ⎱ is a brace; ⎮⎮ is one bar.
  - ┌─┬─┐ │ ├─┤ └─┴─┘ and ╔═╗ ╚═╝ have unbroken sides with their bars where they were. █ stacks solid, and ░▒▓ keep their patterns.
  - ⎯⎯⎯⎯ is one line, thinner than JetBrains Mono's ────, as Noto Sans Symbols draws it.
  - In Inter, ⎿ is still Noto's L, since proportional text keeps every glyph as its font draws it.
  - The exported page, from disk with no network, in Chromium and WebKit, dark and light, draws the same, before Play and after.

**Bytes** (raw, then brotli at quality 9 and 11). Base `fc177379`.

|                                    | raw       | brotli 9  | brotli 11 |
| ---------------------------------- | --------- | --------- | --------- |
| `dingbats` chunk                   | 65,676    | 38,495    | 37,240    |
| `symbols` chunk                    | 37,012    | 23,003    | 22,371    |
| `arrows` chunk                     | 28,928    | 14,096    | 13,487    |
| the fonts chunk every player loads | 1,477,479 | unchanged |           |

- The three files in the repository come to 131,636 bytes.
- A story that writes all three kinds of symbol fetches 75.6 KB (brotli 9) more, once. That is between Bengali's chunk (43 KB) and Devanagari's (55 KB) for one font, and far under the common ideographs' 922 KB. A story that writes none fetches nothing more.
- The fonts chunk is the same bytes as before.
- The players' bundles gain the table and the cell code. Minified, the table is 1,421 bytes (387 brotli). The cell code and three more names in the chunk manifest come to well under a kilobyte more. The builds were not measured against a base build.
- The build now writes 65 faces of scripts' fonts, against 62.

**Tests.**

- `scene/test/symbols.test.ts` (13, new) covers:
  - which font each symbol belongs to, and that ✓ ✗ ⌘ ⏎ ─ █ → stay with the faces every player carries;
  - coverage of the nine blocks, each symbol in at most one font, and exactly the 19 left out;
  - each symbol font drawing everything its table gives it, and nothing the faces every player carries draw in every style;
  - `scriptsIn`;
  - a text with ✓ ✗ → ⌘ ⏎ and box drawing loading no symbol font, in sans and in mono;
  - ✻ ↯ ⏵ ⎿ ✓ ✗ drawn with nothing missing, loading exactly the three fonts;
  - each symbol's ink centered near a capital's middle, no taller than a line, on it, in sans and in mono;
  - in mono, a symbol taking one cell, so the next column is where it would be, its ink inside its cell (⎿'s foot to its edge), while in sans ✻ keeps its own width;
  - in Code's rows, ⎿ spanning its row within 0.03 em of its top and bottom, as └ on the same line does at the top. ⎿ meets the row above, and in Inter it stays Noto's, on the baseline;
  - stacks with no gap and no more than 0.05 em of overlap, at leadings 1.3, 1.55 and 2: ⎛⎜⎝, ⎡⎢⎣, ⎧⎨⎩, ⎾⎿, ⎰⎱, ⎮⎮⎮, │├└, ███ and ║║;
  - ─ drawn as on a line of its own, and ├'s bar level with it, at each leading, and ⎯⎯⎯ meeting;
  - a Code node of brackets, boxes, blocks and the transcript raising no issue at all;
  - the check giving no missing-glyph warning for ✻ ↯ ⏵ ⎿ ✓ ✗ in a Code node and a Text, and still naming ✅ (U+2705).
- Core's `story.test.ts` (one added): a story with ✓ → ⌘ carries no symbol font. One with ✻ ⎿ ↯ carries each of the three, cut to its own symbol.
- `font-parity.test.ts` now shapes a symbols line in sans and a transcript in mono, whole files against the cut chunks: the same keys, picture, boxes and issues.
- mcp's `subset.test.ts` adds ✻ ⎿ ↯ to its text, so the hosted exporter cuts the symbol fonts to the same bytes as the local export.
- **Run on this change:**
  - the scene and viewer packages' tests, core's `story.test.ts`, mcp's `subset.test.ts` and host-local's `export.test.ts`: 1,803 run, none failing; and core's tests, 335, none failing;
  - `scripts.test.ts` (#208's), unchanged and passing;
  - `pnpm build`, `pnpm check` and `pnpm lint` exit 0.

  The full suite and the e2e files were not run; the merge gate runs them. `scene/scripts/` has a tsconfig of its own, checked by the scene package's `check`, as mcp's scripts are.

**Limits.**

- One weight: in bold text, a symbol is drawn regular.
- A joining piece fills its row only in monospaced text, and the row is the text's line step. A component that sets its lines of mono text apart by more than its `leading` says leaves gaps there. Code passes its row.
- The dentistry symbols with a shape on their stroke (⏀ ⏃ ⏆) stretch it where it falls outside the bands; they are rare.
- The 19 above are left out. Emoji would need a color font.
- The manual does not mention the symbols. It stands at 44,962 characters of its 45,000 budget. The clause first tried in its line on scripts put it 18 over, and a shorter one would leave 9 for everyone else, so it was left out. The check warns of a symbol no font draws, as before.
- The prefetch loads a symbol font for ⌢ ♀ ⚲ even in a style whose own face draws them. It is harmless, and only those three.
- The cost of shaping was not measured again. The new work is a range check for code points 2190–297F, and the cell fit for symbol glyphs in mono.
- The hosted service was not deployed or exercised. It reads the same `SCRIPT_FONTS` and serves `/fonts/*.ttf` and the chunks as for #208, and `subset.test.ts` covers its exporter's cut.

## 2026-12-12, evening: the sources card's swipe, measured to the finger's last move (coordinator)

The card read a swipe from `pointerdown` to the `pointerup`'s point. On an iPad simulator, WebDriver's touches arrive with every `pointerup` at (0, 0), though their moves are right (notebooks/ci.md, the Safari lane). Whether a real finger's does the same in iPadOS Safari is unknown; if it did, the card's swipe never worked on an iPad. It now measures to where the finger was last seen moving (`swipeTurn` in ui/sources.ts, unit-tested), which is where a finger lifts either way. app.e2e's touch test now also sends swipes whose `pointerup` says (0, 0): against the old card all four engine and device cases failed (it turned on to page 3 where it should have gone back to 1, or didn't turn), and with the fix all four pass. A real finger on a real iPad is still the one manual check.

## 2026-12-12, evening: a muted story started with no gesture plays (coordinator)

The transport lets a muted story play with no gesture (`soundReady` is `!locked || muted`: muted, no sound is wanted), but the picture's clock was the audio context's, and a context no gesture has let run counts nothing: Play pressed by a script while muted showed Pause over 0:00, for good (seen in real Safari by the #169 lane, and in Chromium under e2e/autoplay.ts's policy). `Narration.now()` now counts on the page's clock while the player is muted and the context isn't running, and hands back to the context's clock, carrying the time across, once it runs or the player is unmuted (`#count`, at every reading, on the context's statechange and on the mute). Muted, nothing is scheduled on the context, so nothing is out of step. Unmuted in another view (`adoptPrefs`, no gesture here) while sound can't start, a turn playing now pauses with the Play that asks for the click (`soundLost`), rather than Pause over a clock that stopped; muted there, a view waiting for sound plays on (`unlock`), as `setMuted` already did. Unit tests (audio.test.ts) of the clock fail against the old `now()` and pass; export.e2e's "muted, a play started with no gesture moves on" timed out on the old build at the clock and passes on this one. The clock was written by the second #169 follow-up agent (52a23553, untested there); the adoptPrefs half, the tests and this entry are mine.

## 2026-12-13: Up next beside the sources, and what comes after it (coordinator)

**Asked:** at the end of a story partway through a series, a clear way to play the next, without taking the place of the sources. Perhaps the next one to three stories as thumbnails, the next clearly marked; the story page surely, embeds maybe, never in chat.

**What was there** (33c8b192): an Up next card with one story, Play next and Replay. It showed only when no sources card was over the end. A story that closed on its sources showed Up next only after the card was closed.

**What the end is for,** in order of how often it is wanted:

1. go on to the next;
2. see what this story rested on;
3. see what is still to come, and now and then skip ahead.

Replay is already the bar's first button, and closing the end is rare.

**Decided:**

- **Sources and Up next show together, as one group in the middle**: the card, then the row. The card pages to the room the row leaves it, its paging unchanged. Without sources, the row alone sits in the middle, larger.
- **The row holds the next and up to two after it** (UP_NEXT_MOST), each its poster, length, place ("Up next · 4 of 8", "5 of 8") and title. The next is marked by a ring in the cue color and Play on its poster. A press on any plays that story. Showing more than one is less for skipping than for saying what is to come, and skipping comes free.
- **Nothing counts down, and nothing plays by itself,** as before.
- **Replay left the end card**: the bar's Replay does the same, one button away.
- **A phone-sized player has no room for posters:** one "Play next · title" button along the foot, under the sources card if there is one.
- **Where it shows:**
  - the story's page;
  - its embed on another site, where a press plays that story in the embed itself, since a series is its author's intended sequence. The embed's edge entry carries the series' tag, so a change to the series purges it.
  - **Not** in a Claude conversation, where Claude decides what comes next, nor in an exported page, which is a finished thing.
- **The relay:** the page sends `{"stories": [...]}`, and `next` takes the place pressed. An older page's single story still reads as one, and an older page ignores the index and goes to the next.
- **The shelf keeps its place in the tree in every end state.** A press on a tile closes the sources card, an outside press, and the tile must survive that re-render, or its click would be lost.
- **A false lead:** my first screenshots at 2× of vizmode.ai looked cropped, with the title off the edge. launch.ts's note explains it: a 2× launch needs a 2× page as well. It was the harness, not a product bug.

**Seen:** series.e2e, desktop and phone, light and dark, with "Lesson one" now closing on a source so the grouped end is drawn.

**Never more than the viewer may see** (added mid-work). Up next is a new way for a page to name other stories, and a link or an embed must never reveal a story its viewer couldn't open, nor that one exists. So Up next is built only from the series as the service gives it to whoever is looking (site-series.ts's storyInSeries):

- **anyone but the owner** gets the public reads, by the story's own access. A published story lists only published stories; a shared story lists what its link may watch;
- **the embed** asks as no one;
- **places are numbered with no gap**, so "5 of 8" can't hint at a hidden story;
- **the story page** is cached at the edge only for a signed-out, non-owner view.

series.e2e now asserts that, with a private Lesson three between a shared Lesson two and a published Lesson four, Lesson three is named nowhere on Lesson two's page or embed. Once the series is published, Lesson one's embed offers Lesson four alone, and neither page nor embed names the others.

**The split:** the Worker typechecks the site's embed module, so Up next's data (viewer's up-next.ts, site's up-next.ts) holds no browser code. The poster fetching is up-next-player.ts.

**Also:** exports.test.ts's idle-deletion check slept to 1.5 s after a draft and asserted it was still kept, a race a busy machine lost (it failed in the full suite, passed alone). Now the empty-explainer suite shows the keeping by the clean-up's own work: an empty story made _after_ the draft is swept, so the sweep has passed over the draft, which stays. The 6-second suite asserts only that the draft goes in the end.

## 2026-12-14: A rest after a line, and the story holds while a control is held (#219)

A second decision on #219 (its last comment) replaced the first: under the first, the story never paused for a control, and a viewer still dragging lost the control to the next beat. A control the narration invites the viewer to try is part of the explanation, and trying it takes time the narration doesn't give. Now a line may rest, and a control in hand holds the story.

**A rest after a line.** A say step takes `"rest": true`. After that line comes `REST`, 2.5 s of quiet, in place of the breath between lines (0.35 s, or 0.9 for a child), or of the 0.6 s tail when it is the beat's last line. The scene stays live and its controls usable.

- **One length, the player's** (`scene/src/schedule.ts`). The beat says where a rest goes, never how long. It is the same for every audience, since a viewer needs the same time to reach a control whoever the story is told to.
- **Resolved late, as every timing is.** `schedule()` puts the rest after the line's end, which comes from the line's real audio when it has some and from the estimate until then. It is the same path as the audience's gap. A step at the line's "end", or "after" one that is, starts in the rest. A step timed to the next line moves with that line. The beat's length includes the rest, so the timeline, the scrubber, the exported page and the video all count it the same way. Every host draws from `Player.schedule`, and the video plans its narration and captions from it too.
- **The caption stays up through the rest**, the line's last word lit, straight into the next line's caption. A viewer reading captions, or with captions only, still sees what they were invited to try while they try it. `video.ts` does the same for the video's cues. Narration and captions-only time a rest identically: only the line's own length differs.
- **Checked:** `rest` is true or false on a say step. Anything else is refused: `script[0].rest: true or false, not 4. "rest": true leaves a short quiet after the line, for the user to try the control it invites them to; the player sets how long, since beats have no seconds`. On another step, or as `"hold"`, `"pause"` or `"wait"` on a line (the reporting session asked for `{"hold": 4}`), the unknown key names `"rest": true` on the say step.
- **The manual and the interaction guide:** bring a control in on the line that invites the user to try it, with `"rest": true` on that line alone, and nowhere else; the story waits while a control is held. The manual was 16 characters under its 45,000 budget, so the WORKFLOW bullet "Name the story on its first beat" went: the BEAT section says the same under "story". No unvoiced swap was needed, since the new text promises no voice.

**The story holds while a control is held** (`viewer/src/playback.ts`'s `inHand`, `controls.ts`'s grip).

- **What holds:** a pointer down on a Slider, a Toggle, a Button or a clicked node, a node with `"drag"`, or a drawing being turned. While any is held, the run stands at the moment it was taken (`Run.holdAt`). Its narration and notes stop, and nothing in the script moves. The picture still answers the hand: the user's value draws at once, and the transport's Play/Pause doesn't change. When the last hand lets go, the run's origin is set so that it goes on from that moment, and its lines and notes are scheduled again from there, part-way through the line where it stood.
- **It is no pause.** Claude hears of nothing, and the button never shows Play. A pause pressed meanwhile (with a second finger) pauses where the hold stood, and stays paused after the let-go. A play or a seek made while a control is held begins held. That covers a Slider on a param that scrubs the story, which seeks as it is dragged: the story stands where the slider took it until it is let go.
- **A tap holds only for the press**, from pointerdown to pointerup. The pointer is captured, so the let-go comes wherever the finger lifts, and `lostpointercapture` lets go when no pointerup does. A control held stays among the live controls even when a frame leaves it out. The keyboard holds nothing.
- **Not keys.** A Keyboard's, PitchClock's or Staff's keys are an instrument played along with the story, and a glissando needs the pointer uncaptured. Holding the clock under them would stop the music the story itself plays.
- **Clocks stand still too.** A clock param counts the story's time, and a hold stands that time still. Keeping clocks running through a hold mid-chapter would need `Holds` within a chapter, through every integrating param. A hold means narration and animation both wait, since a clock running on under the hand would move the scene the viewer is trying to read, and a still picture answering the hand reads as held. A run that rests at the story's end keeps its clocks running, as before.
- **The boundary wait of bf7a832c** (the next chapter waits for a hand at a chapter's end) is now reached only when a hold is taken while a run already waits at a chapter's end for the next voice. It stays, so that such a run can't move into the next chapter while held.

**Tests.**

- `scene/test/schedule.test.ts`: the rest's quiet, what moves with it and what doesn't, real audio, a child's rest, a last line's rest, and `false`.
- `scene/test/player.test.ts`: the caption through the rest.
- `core/test/beat-shape.test.ts`: the refusals.
- `viewer/test/controls.test.ts`: a drag holds once, a tap for its press, a lost capture lets go, another button and the keyboard hold nothing.
- `viewer/test/playback.test.ts`: the hold stands and resumes from its moment, two hands, a play and a seek begun held, a pause while held. The old #219 test, which expected the run to reach the chapter's end while held, is replaced.
- `host-local/e2e/live.e2e.ts`, "a line that rests leaves a quiet before the next…": in Chromium voiced by the fake voice, and in WebKit with captions only. It times the second line's caption against the schedule from the session's own alignment, and checks the first line's caption stays through the rest. It then holds the slider 1.5 s during the next line: the playhead stays, the button still offers Pause, and the narration's sources stop (voiced). On release the playhead goes on from where it stood and the narration starts again. Claude's log holds only "play b1, ended b1".

## 2026-12-17: a story whose sound never starts plays in silence

**Found from a failed browser test** (notebooks/ci.md, "a view that waited for sound that never came"): on GitHub's macOS runner a view showed Play at 0:00 for two minutes. What a person would meet there, read from the code:

- **Before a press,** the Play over the scene, for as long as the context doesn't run. The view asks it to resume as it opens, again when the Play first shows, and once 0.3 s later; if it ever runs, the story starts by itself. That is true, and stays.
- **After a press, with a voice,** Pause over 0:00 for a second (`RESUME_WAIT`), then Play over the scene again, as `play()` found the context not running and took it for one still waiting for a click. Every press did the same. The story could not be played.
- **After a press, with nothing to sound** (no voice and no notes), Pause over 0:00 for good. `play()` returned before it looked at the context, and the picture's clock is the context's.

Both are broken states. The muted clock (2026-12-12) already had the mechanism: where no sound is wanted of a context that isn't running, the page's clock counts. Two more cases now count as no sound wanted (`#count`):

- **Nothing to sound.** A turn none of whose lines has audio still to play, and with no notes, never waits for the context.
- **Sound given up** (`Narration.silent`). The person pressed here, and the context did not run: its resume was refused, or had not settled in `RESUME_WAIT`. The turn plays on in silence, later turns follow without asking for another click, and captions show whatever the captions setting, as for a line with no voice. If the context runs later, the clock passes back to it and what is playing is scheduled again from where it is, so a line under way is heard from part-way through. Claude is told the turn played without sound and why, and hears of the play again, with sound, if sound comes.

**The second's wait stays.** It is not a guess at the state: the picture waits for a sound that is starting, since played on ahead it would cut the start off the first word. An output that takes longer than the second (a Bluetooth one waking, perhaps; not measured) now loses the words between, which are captioned. Before, the story stopped and asked for a second press.

**Only the person's own press here gives sound up.** A press on the page around the view is handed on to it, and WebKit doesn't take that for a gesture in the view, so there a click in the view is what sound is waiting for and the Play must ask for it. So `Narration` counts a press only inside the handlers of a trusted click or key in its own page. `navigator.userActivation` was not used: Chromium under automation reports an activation before any click (2026-12-05), and WebKit's rule for audio is the event being handled, not a recent one.

**Not changed:** a story with nothing to sound still waits for the first click where the browser holds sound. It needn't, but its notes, Tones and later voices would, and starting by itself is a separate decision.

**Tests:** audio.test.ts's "when a press starts no sound" has a context that never runs, one that refuses, one that runs late, one within the wait, and one with no press here. export.e2e.ts plays a story in a browser whose context never resumes until told to.

## 2026-12-25: Players that share a page load one after another

**Found from a browser test that stalled.** On GitHub "every page and island works under the site's CSP" twice ran out of time in Chromium, on the home page, waiting for the page to settle. The frame it waited on was in view, and its document was still "loading" more than 15 seconds later, once for more than a minute: a player half read, for good. A person would see "Loading the story…" until they reloaded.

**The cause** is the race of #147. The home page's three players are one file, told apart only by the fragment. Started together, two join a load still being written to Chrome's cache, and Chrome can leave one that did so waiting. In a stalled load the server had sent the player once, whole; one frame finished, and the other two stopped at 3.1 and 4.2 MB of 6.6.

**Why now.** #147 was closed when the player was split by weight (#144, above): the race had been reproduced from about 6.8 MB up, and the core was 3.2 MB. Its drawings have since made it 6.6 MB, and here it stalls below that figure. So the size was never the fix, only room.

**The fix** (`site/src/load-in-turn.ts`): players that share an address load one at a time, each starting when the one before it has loaded or has left the page. It is state, with no timer and no size in it. Waiting costs a later player nothing, since it needs the same bytes.

**Measured on GitHub's Macs,** home page visits in Chromium with a player stalled past 12 seconds:

|                             | visits | stalled |
| --------------------------- | ------ | ------- |
| before, kept by the browser | 72     | 8       |
| before, `no-store`          | 24     | 0       |
| after, kept by the browser  | 72     | 0       |

It wasn't tried on vizmode.ai itself, which sends the same file over HTTP/2.

**The video's frame** keeps its own address (`?video`), since it loads while the page's player is in use.

**Found on the way: the player and its chunks went out uncompressed.** `/viewer/*` carries `no-transform`, which keeps the analytics beacon out of the story document and also turns off the edge's compression.

- **The chunks** no longer carry it. A chunk is no page, so nothing is injected into it. MathJax goes from 3.1 MB to 1.1, as vizmode-mcp's copy of the same file, served without it, already arrives. The fonts are a binary the edge doesn't compress.
- **The player** still does, at 6.6 MB where Brotli would make it 1.9: #243, next.

## 2026-12-25: The player is sent compressed (#243)

**What changed.** The build keeps a Brotli copy beside the player (1.90 MB of 6.61, 3.5 times smaller), and the site's Worker sends it to a browser that takes Brotli (`site/src/player-serve.ts`), the whole file to any other. It keeps `no-transform`, so the analytics beacon stays out: the edge passes on a file that arrives compressed and doesn't compress one that doesn't.

**What it costs.** The player was a static file and now runs the Worker, once for each build in a browser that keeps it. It isn't counted against an address's page limit, as it wasn't before.

**Three things to know:**

- The edge rewrites `accept-encoding` to its own before the Worker sees it, and gives the browser's in `cf.clientAcceptEncoding`. Both are read.
- The player is answered before the middleware copies a response, or it would be compressed twice.
- Miniflare, asked as Chrome asks, turns Brotli into gzip on the way out, so a local run can't show what production sends. In the browser tests the proxies ask for no Brotli and get the whole file. Every deploy checks the live player instead: compressed, sandboxed, kept for good, with no beacon.

**The check's first run failed, and the player was fine.** For a moment after a deploy the edge still runs the last Worker, which doesn't know the new address and sends it to its own build's player. The check followed, and judged that one. It now asks until this build's player answers, for up to 2 minutes, and fails if it never does. Before, it could as easily have passed on the last build's.

## 2026-12-26: Only the drawings a story uses (#244)

**The problem.** Every player carried every drawing. The player had grown to 6.84 MB, 1.98 MB as Brotli, and grew with each drawing added, though most stories use none of them.

**Measured first,** in the built player:

| part                                           | raw      | as Brotli |
| ---------------------------------------------- | -------- | --------- |
| the player before                              | 6,842 KB | 1,976 KB  |
| the scene's code in it                         | 5,284 KB |           |
| of that, modules only drawings use (about 336) | 4,140 KB |           |
| the sources' credits (`sources.ts`)            | 379 KB   | 114 KB    |
| npm's packages                                 | 1,315 KB |           |
| the viewer's own code                          | 143 KB   |           |

- **What a player never uses** is little: the credits, of which a story owes a handful, and the components' descriptions (199 KB raw), written for the model. Taking those out would not have been enough, and the drawings would have gone on growing, so the split is worth making. The credits are split the same way.
- **What a story needs.** The home page's featured stories use no drawing but `Code`, 18 KB. Of 19 stories in the gallery, 11 use none and 8 use one.

**What divides the library** is the build (`viewer/scripts/drawings.ts`), from the modules as they are. A new drawing is divided with nothing said about it.

- A player carries every module that something besides a drawing needs, each component a beat is folded with, since a story is folded without waiting, and each component that adds little (under 16,000 characters).
- Every other component is a drawing, 164 of them. It stands in the player's library by its name, props and all, as the engine's body plans do (`scene/src/lazy.ts`), and its picture waits for its code.

**The grain.** Drawings share much of their code, so three divisions were measured:

| division                                         | requests for a drawing, mean | Brotli for a drawing, mean |
| ------------------------------------------------ | ---------------------------- | -------------------------- |
| a chunk for each module                          | 19.5                         | 82 KB                      |
| modules grouped by the drawings that use them    | 10                           | 82 KB                      |
| the same, small groups joined to the next larger | 5                            | 86 KB                      |

The last is built: 174 chunks, 1.53 MB as Brotli in all. A drawing takes 3 requests and 59 KB at the median, and at most 22 requests or 386 KB. The credits are 32 more chunks by a hash of the source's id, 4 KB each.

**After:**

|                                    | before    | after    |
| ---------------------------------- | --------- | -------- |
| the site's player, as Brotli       | 1,976 KB  | 647 KB   |
| the in-chat view, as Brotli        | 2,009 KB  | 676 KB   |
| an exported page's player, raw     | 10,069 KB | 5,812 KB |
| an exported page of one `Dot`, raw |           | 7,782 KB |
| the same with an earthworm         |           | 7,978 KB |

An exported page is still mostly MathJax and the fonts, which it carries whole or cut as it did.

**Which drawings a story uses** is worked out in one place, `drawingsOf` in `scene/src/drawings.ts`: the components its beats name, those named in the code of its own components, and those its assets name. A drawing that draws another by name brings that one's chunks too. A name put together while the code runs can't be found that way. A player loads it when it is drawn; an exported page can't, and leaves it out and says so.

**One loader, and where each host finds the chunks** (`viewer/src/chunks/get.ts`), each named by a digest of its bytes and checked against it:

- **The local window** fetches them from its own server, `/viewer/lib/`.
- **The site's player** gets them as it gets MathJax: the page fetches, and relays them into the sandboxed frame.
- **The in-chat view** gets them from the site, or through the host where the host's policy refuses the site, as it gets the fonts.
- **An exported page** has no network, so it carries its own story's.
- **The video's frame** loads all of its story's before it draws the first frame, and a video whose drawing can't be loaded fails.

**Never half drawn.** The chunks are asked for as a story opens or a beat arrives, not when a node first draws. A picture that still waits on one isn't drawn, and the last one stays. If a chunk fails, its node is left out and the view says so, until Play, a new turn or the connection's return asks again; no clock does.

**Held by tests** (`viewer/test/drawings.test.ts`): each drawing is loaded alone, from the chunks as built, and draws what the whole library draws; and every component and every catalog entry gets the drawings it needs.

**To know:**

- A chunk's name comes from its own bytes, so a change to one drawing renames only the chunks its code is in, and the player, which names them all, is new with every such build.
- `vite build --watch` doesn't divide the library again; it says to run the build when `std.ts` changes.
