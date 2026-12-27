# Plan

VizMode is meant to answer one question: can Claude explain things through a live, narrated, animated scene that it edits turn by turn, well enough that the user reads far less text? The founding brief is `notebooks/opening.md`. This plan is the derivation the build rests on. Where it departs from the brief, it says why.

The question splits into four parts, taken in order of risk:

1. **Can Claude author scenes in this substrate reliably?** This is the substrate's legibility to its one author: components as code, scenes as data, layout as relationships, timing as anchors. If Claude can't write good beats in a turn or two, nothing downstream matters.
2. **Can the runtime turn Claude's intent into motion that looks deliberate?** That means derived transitions, solved layout, and narration-clocked timing.
3. **Can it render wherever Claude is?** That means a browser window beside Claude Code, an MCP App in Claude Desktop and on the web, and a hosted page.
4. **Does the loop close?** What the user does in the scene should reach Claude's next turn.

## The principle: quality is fixed, placement varies

The goal is the best visual medium for AI, not the best that fits in a browser. So what VizMode can show and how well it shows it are held constant. Where each piece of the work runs is free to vary:

- the viewer, or the local server;
- the hosted Worker, or a Dynamic Worker.

Client-side is preferred wherever it gives the same result, because it is faster to respond and simpler to host. Where the client can't do something as well, whether because of a host's sandbox, its CSP, or its compute, the work moves to the server and the result is sent down. The capability is never cut back to fit. The final render always happens in the view.

Every design below is judged this way. A choice that trades away quality to keep work in one place is the wrong choice.

## The decision everything rests on: one evaluator, everywhere

A scene is evaluated by a single pure function: library code plus scene data plus params give a tree of keyed primitives in absolute coordinates. That function runs unchanged in three places:

- in Node, for validation, dry-runs and `scene_frame`;
- in the browser, so a dragged slider re-evaluates at 60 fps;
- in a Cloudflare Dynamic Worker, for the hosted validation path.

Text and math become vector paths inside the evaluator, so nothing in it depends on a DOM. Math is TeX rendered by MathJax 4 to SVG paths, with `\cssId{key}{…}` giving every term its key. Text is shaped by a bundled font through opentype.js. A frame is the primitive tree written as SVG and rasterized by resvg's WebAssembly build, `resvg-wasm`, on both hosts, so a picture the model judges is the same picture locally and hosted; the native build, `resvg-js`, rounds a few edge pixels otherwise, and draws only a local video's frames, which the service never draws (notebooks/ci.md, 2026-12-17).

This answers the brief's §8 "where to dry-run" with neither of its options. There is no headless browser and no viewer round-trip. Validation needs no viewer, both hosts produce identical pixels, and video export later is just resvg frames fed to ffmpeg. The measurements behind this decision are in `notebooks/foundations.md`: MathJax renders keyed TeX to pure paths in 2–9 ms in Node, resvg renders it, and Worker Loader runs code loaded at runtime on Cloudflare. Playwright drops out of `host-local`.

The cost is that text is drawn as paths, not `<text>`. In return, each glyph is addressable, which the brief's morphs require anyway, and rendering is deterministic.

**The renderer is not fixed either.** A primitive tree says nothing about how it is drawn. SVG comes first because it is enough for paths, text and math. A scene that needs more takes a Canvas or WebGL backend for that layer, and nothing about the scene's description changes. Examples are dense point clouds, video frames, or 3D at scale.

Expensive work that only feeds the render can be computed on the server and sent down, the same way, wherever it gives a better result:

- morph correspondences between unrelated shapes;
- layout of very large graphs;
- precise alignment of narration.

## Packages

The brief's layout gains one package, `scene`, because the evaluator is shared by the browser and the server and so belongs to neither.

- **`scene`** (isomorphic, no DOM, no Node APIs):
  - beat, patch and timeline types;
  - the expression language;
  - the evaluator, which expands component elements into keyed primitives;
  - text and math shaping;
  - the constraint layout (kiwi);
  - layout lint;
  - timeline compilation to symbolic events;
  - model-readable errors.
- **`runtime`** (browser):
  - the reconciler, which diffs the previous and next primitive trees by key;
  - interpolation, including path morphing by resampling to matched cubic segments;
  - enter and exit;
  - the scheduler, which resolves anchors against the audio clock;
  - narration playback on Web Audio, with captions;
  - the SVG renderer;
  - controls.
- **`viewer`** (Vite app) wraps `runtime`. It is a plain page at `/s/<session>` and also builds the MCP App shell.
- **`core`** (host-agnostic):
  - the session: beat log, immutable library versions, params and events;
  - the commit transaction and validation pipeline;
  - the snapshot format;
  - TTS orchestration;
  - the MCP tool definitions and handlers.

  It depends only on host interfaces:
  - `SessionStore`;
  - `ViewerChannel`;
  - `Compiler`: esbuild natively, esbuild-wasm on Cloudflare;
  - `Evaluator`: `node:vm` locally, a Dynamic Worker on Cloudflare;
  - `Rasterizer`;
  - `TTSProvider`;
  - `openViewer?`.

- **`host-local`** provides:
  - the `vizmode` CLI, with `serve` (a stdio MCP server plus local HTTP and WebSocket) and offline `beat` and `frame` commands for development;
  - file persistence under `~/.vizmode/sessions/<id>/`;
  - a browser opener.
- **The hosted service, `packages/mcp`,** wraps the same core. It uses a Durable Object per session, built in the workspace's aspect-decomposition pattern (the `backend` skills): DO SQL for the log, R2 for audio and library bundles, WebSocket hibernation for viewers, a Worker Loader for evaluation, and the remote MCP endpoint.

Tooling:

- a pnpm workspace with strict `tsconfig` (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`) and `.ts` imports run directly by Node 26;
- `node --test` for unit tests;
- oxlint with type awareness, and oxfmt.

## Design at the altitude of its decisions

**Beats are JSON, and a beat is a script.** A beat has an optional `library` (component name to TS source), optional `params`, and a `script`. The script is one ordered list that mixes narration lines (`say`) with changes (`add`, `set`, `remove`, `animate` a param, `camera`).

A change belongs to the most recent line before it and starts with that line, unless it says otherwise:

- `at` names a word of the line, or its start or end, or "after" the previous change;
- `over` stretches it across the line.

There are no seconds anywhere.

The brief kept the patch and the timeline apart. I merged them while designing the fold, for three reasons:

- The script reads in the order it is heard, so it is easier to write and to review.
- Most cross-references by id disappear.
- Every state inside a beat is explicit, so validation checks each one, not only the end state.

A beat either extends the current scene or opens a new one. An opening beat names the new scene and may state the transition into it and the nodes it carries over from the scene before. Params are session-wide and survive a scene cut.

A beat is a transaction:

1. compile;
2. validate the script's structure and references;
3. evaluate the state after every step;
4. lint the end state's layout;
5. commit, or reject with every error found.

JSON follows the brief's suggestion. The evaluator carries all the code, so a beat never needs to.

**Components** are TS modules with a default export `component({ props, render, anchors? })`. A component renders to an element tree of primitives and other components. Composition happens through elements, not imports, so each module compiles alone and library versions stay simple. `std` supplies:

- the primitive constructors;
- vector and color helpers;
- a seeded RNG;
- a zod-backed prop schema, which `scene_library` exports as JSON Schema.

Keys are required wherever siblings could be confused. The evaluator rejects duplicate keys among siblings.

**Expressions** are strings in a small, safe language inside `{"$": "…"}`. Bare identifiers are params (`lr * 10`). `@node.anchor` references another node's anchor or box (`@solver.out`, `@bowl.box.top`). A fixed math library is available. JSON stays JSON, dangling references are caught statically, and the browser can re-run the expressions cheaply on every slider move.

**Layout** is a set of constraint nodes in the scene, such as `beside`, `stack`, `align`, `inside`, `gap` and `sameScale`. They are solved with kiwi over each node's evaluated bounding box. A component renders in local coordinates, and layout only places it. Explicit coordinates stay possible. The camera is a node, and the logical frame is 16:9, fitted to any viewport down to 320 px wide.

**Transitions are derived.** Primitives are matched by their key path (`node/key/key`) and interpolated. Unmatched primitives enter and exit by default. Timeline events override only stagger, ordering, emphasis, easing and the camera path.

**The session is one narrative, and each beat is a chapter of it.** Playback is a single continuous timeline across every beat. Splitting the session into separate views or turns never shows in what plays. The state at any moment is a pure function of the position in that timeline: the beat, the line, and the progress through the line. So any point can be sought, played forward without a seam, or rendered to video, and none of these depends on what was played before.

- **An extension beat** continues its scene. Played alone or in sequence, it starts from the previous beat's end state.
- **An opening beat** starts a new scene and has two ways in:
  - Played alone, it builds its scene from empty, with no trace of the scene before.
  - Played in sequence, a scene transition runs first, from the previous scene's end state into the new one. By default the old scene exits and the new one enters. Nodes that the opening beat carries over keep their identity across the cut and morph into place. This lets an equation, say, travel from one scene into the next.

  The transition is stored with the beat. Only sequential playback plays it.

- **Between chapters** the narration takes a natural breath and joins without a seam. Each beat's first line is synthesized with the previous beat's last line as its context, so the voice's prosody runs on across the boundary.

**Timing is semantic and late-bound.** Events attach to `line`, `line:word`, `after`, or `with`. On commit, core sends each line to ElevenLabs on its own request (`/stream/with-timestamps`, PCM written out as WAV) and caches it by a digest of text, voice, model and neighboring lines. The default voice is Elise (`EST9Ui6982FZPSi7gCHi`, a shared Voice Library voice) on `eleven_v4_turbo`, chosen for its inflection: the narration carries the explanation, so how it sounds outweighs the latency it costs, measured next. The first request for that voice after it has been idle takes about 5.5 s, so the server sends a one-word warm-up request in the background when it starts. Measured, a 6–7 s line arrives whole in about 1 s on it, with timings quantized to 80 ms, which is fine for word anchors. So the viewer waits for each line's complete alignment before playing it. The model is a setting, and Flash v2.5 (0.46 s, millisecond timings) stays available where latency matters more than voice. Lines are synthesized in parallel. Without audio, the scheduler estimates durations from the measured pace of about 2.9 words a second and shows captions. Nothing ever falls back to a browser voice.

**A view in the conversation is a reply.** A conversation is read as a dialog, top to bottom, so each reply's picture belongs beside that reply's words: one view per reply, and a new view for the next, so no one scrolls back to an earlier view to see what changed. A view in the chat appears for each call to a tool that declares one (MCP Apps attach a view to a tool by its `resourceUri`), so the view belongs on a tool Claude calls once per reply, not on `scene_beat`. Claude calls `scene_show` at the start of each reply that adds beats; that view plays every beat the reply commits, as each arrives, and stops where the next reply's view begins. `scene_beat` declares no view. Until 2026-12-05 every `scene_beat` call opened a view pinned to its one beat, which split one answer of three beats across three views. If Claude forgets `scene_show`, the reply's beats play in the view above, the graceful failure. In Claude Code, which renders no views, `scene_show` isn't offered.

Scrolling back through the conversation scrolls back through the visual dialog. Earlier views keep showing their own turns and never collapse. One menu in the corner reaches the rest of the session:

- earlier and later turns;
- open in a window;
- later on, export.

The interface never says "beat".

**The browser window follows the session.** The window beside Claude Code, and the hosted page, play each new turn as it commits, with the same menu.

**Every view is stateless.** A view holds a session id and, if pinned, a beat id. It fetches the log up to its beat from the server and folds it, so the host may unload and remount it freely.

**Narration plays once on its own.** A view autoplays only the newest turn not yet played, which the server records. Remounting an old view, or scrolling past it, is silent until the user presses replay. A `BroadcastChannel` stops any other view's narration when one starts.

**Controls in a pinned view explore that turn's state.** Their events carry the beat they happened on.

**A rejected beat should leave no trace.** A rejected `scene_beat` call also creates a view, and it should render as nothing or as one quiet line. Step 7 measures whether Claude lets a view take no height. If it doesn't, validation moves to a separate tool that has no view.

**The MCP App is a thin shell.** It frames the real viewer page from the session origin, declared in `_meta.ui.csp.frameDomains`. The viewer then runs under its own CSP, where loading library modules and opening a WebSocket are ordinary. The shell only bridges display mode and model context. If Desktop refuses a framed `localhost`, the viewer is inlined into the shell and evaluation moves to the server. A dragged control must still feel like it does in the browser. So the server samples each control's range ahead of time and sends keyed primitives at those samples, and the view interpolates between them at 60 fps. Only a release, or a jump past the sampled range, waits on a round-trip. The evaluator is pluggable, so the scene works the same either way.

**The local server proxies everything external.** That covers narration audio (the ElevenLabs key never leaves the server), fonts, and library bundles. A view talks only to its session's origin.

**Events reach Claude three ways.** First, through `scene_get`, which the tool descriptions tell Claude to call at the start of every turn while a scene is open. Second, in the MCP App, through `app.updateModelContext`, which arrives with the user's next message. Third, optionally in Claude Code, through a `UserPromptSubmit` hook that prints pending events.

**Snapshot format.** The snapshot is a dense outline with one line per node: its id, component, key props inline, and the layout relations it takes part in. After the nodes come params with their ranges and controls, the library version and its components, and events since the last beat. It never contains geometry. It is kept well under Claude Code's 25k-token tool-result limit. It is revised from what the authoring probe teaches.

**Tool descriptions are the primer.** They cover the primitives, the expression syntax, timeline anchors and one complete worked beat. They are written, measured and rewritten during the authoring probe.

## Sequence, and how each step is verified

1. **Workspace scaffold.** Verified when `pnpm check`, `pnpm lint` and `pnpm test` run clean.
2. **`scene` evaluator.** Covers primitives, element expansion, keys, expressions, text and math shaping, kiwi layout, model-readable errors, and SVG serialization of a primitive tree. Verified by unit tests on each, and by golden SVGs and PNGs for a handful of hand-written scenes, looked at.
3. **`core` session in Node.** Covers the beat transaction, library compile and versioning, `node:vm` evaluation with seeded RNG and no clock, the snapshot, the frame rasterizer, and the `vizmode beat` / `vizmode frame` CLI against a session on disk. Verified when bad beats come back with errors naming the node, prop and line, and good ones commit and render.
4. **The authoring probe: the measurement that could end this plan.** Before any browser runtime exists, the demo is authored through the real handlers, with only rendered frames to see by. The author is a fresh agent given only what Claude sees in production: the tool descriptions (the primer), the error messages and the frames. I wrote the substrate, so my own error rate would flatter it. I author one beat as well, for comparison. That means the gradient-descent explainer (5–6 beats with its own components: a loss bowl, a ball, an update rule) and the first two beats of the pipeline explainer, which opens a new scene and carries the update rule across the cut. For each beat I record:
   - attempts until it is accepted, and the kinds of error;
   - whether the committed frame shows what was meant, and how many coordinates layout needed anyway;
   - the beat's size in tokens, against re-emitting the scene whole.

   I send the frames to you to judge as well. If most beats need three or more attempts, if layout keeps needing explicit coordinates, or if components fight the substrate, the authoring model is redesigned before anything is built on it. The probe also produces the first tool descriptions, the snapshot format and the seed of a small standard library. The measurement that sets the standard library's scope is the components I find myself rewriting.

5. **`runtime` and `viewer` in the browser.** Covers the reconciler, path morphing, enter and exit, the scheduler, audio playback, captions, controls, and continuous, seekable playback across beats and scene transitions. Verified by playing the probe's committed session three ways in a local page: whole, from a point in the middle, and one beat at a time. A GIF is recorded of every transition, scene cuts included. Seeking to the same moment in two ways must give identical frames. Each transition is checked frame by frame for crossing elements and for fades that aren't monotonic.
6. **`host-local` live.** Covers stdio MCP on `@modelcontextprotocol/server` v2, HTTP and WebSocket, opening the window on the first beat and reopening it if closed, and TTS on commit. Verified by registering the server with Claude Code and running demo steps 1 and 2 from a fresh session. From here this is the main development loop.
7. **Claude Desktop.** Covers the MCP App shell, the framed viewer, views pinned to their turn, autoplay once, fullscreen via `preferredDisplayMode`, and `updateModelContext`. The open facts (framed or `ws://` localhost, `pip`) are measured here, and the fallback is built if needed.
8. **Closing the loop.** Covers slider and toggle events, freeze-on-error at runtime, events in `scene_get`, and the Claude Code hook. Verified by demo step 2 working without prompting.
9. **The hosted service.** Its design is in "The hosted service" below. Verified by a parity suite (every committed beat on disk, checked and drawn in workerd, must match the local server) and by Claude Desktop and Claude Code connecting to it as a remote MCP server with sign-in.
10. **Demo polish.** Demo steps 1–4 run end to end, locally and hosted.

## The hosted service (step 9)

Decided on 2026-12-05. The names say what each Worker is to the outside: the bare `vizmode` is the website and app, the product as people meet it, and `vizmode-mcp` is the endpoint clients connect to. The app is Astro with server rendering because the site is mostly pages that visitors read (stories, the gallery, profiles), which render on the server, cache at the edge, and need script only where something is interactive. Reference points were the auth service in the MSL platform and the Toolcog MCP server; neither is copied.

**Three Workers, split by trust and by what they load, not by feature:**

- **`vizmode`, the app, in Astro with server rendering.**
  - The website, explainer pages (viewer, posters, HTML and video downloads), account pages, and the sign-in and consent pages.
  - It binds `vizmode-auth` over RPC and `vizmode-mcp`'s Durable Objects by `script_name`, so a viewer's WebSocket goes straight to its explainer's object.
  - Astro's checker is built on TypeScript 5's API while the repo is on TypeScript 7. So the app pins its own TypeScript for `astro check`, and its logic lives in typed modules outside `.astro` files.
- **`vizmode-mcp`, plain TypeScript.**
  - The MCP endpoint (`mcp.vizmode.ai`), on the official SDK over Streamable HTTP, behind `workers-oauth-provider`'s resource server.
  - It owns the Durable Objects: `StoryDomain`, one per explainer; `StudioDomain`, one per person (their explainers, viewer settings, and each conversation's current explainer); and the video job that drives the Container.
  - It holds the Worker Loader for engine isolates.
- **`vizmode-auth`, plain TypeScript.**
  - The authorization server, with `workers-oauth-provider` 1.x. It implements MCP's 2026-07-28 authorization: Client ID Metadata Documents, registration as a fallback, PKCE, resource-bound tokens, and rotating refresh tokens.
  - Sign-in with Google and GitHub is our own, after MSL's `LoginProvider` and encrypted-state flow. Unlike that code, it binds the state to the browser, checks verified email, and validates return URLs.
  - It holds the only provider secrets and the grant store, and has its own rate-limit rules. The issuer is `https://vizmode.ai`, with its routes on that host.

**Why the engine runs in Dynamic Workers.** A Worker or Durable Object gets 128 MB per isolate, and objects of one class share an isolate. The engine measured 31 MB loaded and 49 MB after four stories in Node, with transient peaks under Node's lazy garbage collection. And `evaluateScene` is synchronous while a Dynamic Worker can only be called asynchronously. So the hosted engine runs whole jobs (check these states, draw this film) in a Dynamic Worker per library version, with no network, and Durable Objects never load MathJax. The seam this needs in `core` is the main refactor of the step.

**Elsewhere:**

- **Rendering:** resvg's WebAssembly build.
- **Compiling:** Sucrase or Cloudflare's worker-bundler, not esbuild's WebAssembly build, unmeasured until the first measurement.
- **Audio and exports:** in R2.
- **Video:** a Container running the Node exporter with resvg and ffmpeg, as a job.

**What is public is read from D1 and R2, never from a Durable Object** (2026-12-08). A Durable Object is one single-threaded instance in one place, so routing every visitor's read through one makes it the service's bottleneck and puts every reader's latency at its location. Durable Objects hold a Domain's own state and coordinate its writes; global D1 is for the service's reads. The reasoning, the route table before and after, and the measurements are in notebooks/hosting.md ("Public reads leave the PublicDomain").

- **The PublicDomain is the writer only.** It checks and commits every change to what is public: sharing, publishing, review's decisions, series, handles, votes, views, deletion. Triggers mark what each change touched in an outbox, in the same transaction. After each commit, before it answers, it writes every touched entity whole to the read model in global D1. Its alarm retries a write that failed, backing off, until it lands.
- **A change that takes something out of view goes to D1 first.** Unsharing, unpublishing, deleting, a decision against a published story, and an account's deletion are written to D1 and purged from the edge before the PublicDomain commits them. If D1 can't take the revocation, the change is refused. So the read model never shows more than the writer allows.
- **Every visitor's read reaches D1 and R2 alone:** story pages and their parts, the gallery and its search, profiles, series, oEmbed, embeds and forks. The read functions take an environment with no Durable Object binding, and a test counts the calls. An owner's own story still reads their studio and its StoryDomain, which are theirs alone.
- **Consistency.** Reads open a D1 session at the primary. A writer mirrors before it answers, so its author sees the change on their next page. Replicas are not read: one a moment behind would refill the edge with what a purge had just removed. The edge cache is what puts reads near the visitor.
- **Shared stories play a snapshot.** While a story is shared by link, its StoryDomain keeps a snapshot of it in R2 a moment after each change and tells the PublicDomain. Visitors play that snapshot, never the live object. The owner still sees the story live.
- **Revisions have their own addresses.** Each revision is at `/story/<page>/r/<revision>/` (content, posters, card, public form, assets) and never changes. A published revision is served `public, max-age=31536000, immutable`, a shared snapshot `private`, the same for anyone and read by no cookie. A story's page names the revision it plays.
- **The edge keeps public pages and purges them on change, once it can purge.** With vizmode-mcp's purge token set (the owner's to create; the deploy says which mode it is in, and never waits for it), the site keeps public pages at the edge through the Workers Cache API, and only for requests with no session cookie: a story's page, the gallery and its search, profiles, series, embeds and oEmbed for a minute, and revisions for a day. Each is tagged with what it shows (`p:<page>`, `s:<page>`, `h:<handle>`, `lists`). The PublicDomain purges those tags through the zone's purge API as each change reaches D1, and a revocation purges at once. Without the token nothing is kept at the edge, so nothing needs purging.

**Conventions:**

- **The newer aspect pattern,** with JS RPC instead of `fetch` to fake hosts for internal calls.
- **Every internal entry point checks its caller.**
- **Config:** committed configs name bindings without IDs; IDs stay in an untracked override; secrets stay in `.dev.vars` and `wrangler secret`.
- **Tests:** integration tests with `vitest-pool-workers` and a guard that fails on any network access.
- **Local development:** one `wrangler dev -c … -c … -c …` runs the stack locally.

**What step 1 measured** (notebooks/hosting.md). The design holds: the engine runs in a Dynamic Worker with byte-identical results and at most ~65 MB against 128 MB. Four changes follow:

- **Widen the seam** until a Durable Object evaluates nothing: fold from a component manifest; the load check, warnings and readout as engine jobs. Add a subpath export so fold and schedule don't pull MathJax.
- **Engine isolates by library versions,** each holding versions 1 to the latest: one id per set of versions under a build, shared while they are the standard components alone, and one per person for stories with components of their own, so no one's component code keeps state another's beats can read (`packages/mcp/src/engine/isolates.ts`, `engineId`; notebooks/security.md).
- **Isolate code from a Data module or R2,** not Text modules.
- **Recycle the rasterizer** past about 64 MB of WebAssembly, and bound the shaper's caches.

**What step 2 decided** (notebooks/hosting.md):

- **A fold reads a manifest.** The engine records what each component answers a fold: its signature, layout flags, and its hooks' answers to the props as written. A fold that asks something new has the engine answer, then folds again. So a Durable Object folds and schedules with `@vizmode/scene/fold` and `@vizmode/core/hosted` (0.9 MiB, 1.6 MB heap) and never evaluates.
- **Conversations.** A 2025-protocol client's `Mcp-Session-Id` is a conversation with its own explainer. The 2026 protocol has no sessions, and Claude Code sends no conversation id, so each `server/discover` starts a new explainer, as a new local process does. Two Claude Code conversations at once share the latest explainer until step 3 gives a conversation an identity.
- **Tests run on wrangler's `createTestHarness` under node:test**, not vitest-pool-workers, whose newest release pins an older workerd than the one step 1 measured.
- **Pending components** (#39) live in the server process locally. Hosted, they must live in the story's storage, since an object can be evicted between a check and a commit.

**What step 3 decided** (notebooks/hosting.md):

- **Sign-in and grants.** `vizmode-auth` runs workers-oauth-provider with Client ID Metadata Documents, registration as a fallback, PKCE and one resource (`/mcp`). Our own Google and GitHub sign-in requires a verified email, and a person's id is a digest of provider and subject, with no linking of accounts by email.
- **A local stand-in provider** answers only with a loopback issuer and a loopback request, so a deployed Worker, whose issuer is https, cannot offer it.
- **Conversation identity.** No conversation id reaches the server: one grant serves every conversation, and the 2026 protocol has no sessions. Following the 2026 changelog, every hosted tool takes an optional `session`, the explainer's name that every readout begins with. A call naming none starts a new explainer.
  - This lives in the hosted wrapper only; core's tools and local behavior are unchanged.
  - The cost is one empty explainer per conversation's first unnamed call, cleaned up later.
- **Pending components** live in the story's storage through an optional `SessionStore` pair, so they survive eviction; locally they stay in memory.

**Domains** (2026-12-06). Every page a person sees is on one origin, so links, the sign-in cookie and the brand live in one place, and the MCP host is an endpoint for clients alone:

- **The apex:** `https://vizmode.ai` is both the website and the web app, including every story's player, a person's stories, shares, exports and posters. A story's link is the product's address, not an endpoint's.
- **www:** `www.vizmode.ai` redirects to the apex.
- **The MCP host:** `https://mcp.vizmode.ai` is the MCP endpoint itself, at the root with no `/mcp`, and serves no pages. A browser that visits it is redirected to `https://vizmode.ai/mcp`, the page about adding VizMode to Claude, ChatGPT and other clients. Old viewer paths there redirect to the apex. vizmode-auth's routes are paths on the apex, beside the app's. `https://vizmode.ai/privacy` and `https://vizmode.ai/terms` are registered with Google Auth Platform and must exist before the consent screen is published for everyone (#88).

**Order, each step verified:**

1. Measure the engine in a Dynamic Worker under the real limit, and run the parity suite there. This could change the plan.
2. `vizmode-mcp` with an unauthenticated local endpoint that Claude Code drives.
3. `vizmode-auth`, tested with MCP Inspector, Claude Code and Claude Desktop.
4. Frames, posters and HTML export in Workers.
5. The video Container.
6. The Astro app.

Stripe and sharing come after.

## After the hosted step: sharing, forking and a public gallery

Set down on 2026-12-05, to follow the cloud work, since each needs a hosted story to point at. An explainer that can be passed on, built on and found reaches people beyond the conversation that made it. What a public gallery shows, VizMode answers for, so nothing enters it unchecked.

- **Share.** An explainer has a link that plays it for anyone with the link.
- **Fork.** Pasting an explainer's id or link into a new session continues from it. A fork copies the record (beats, component library versions, narration assets) into a new session, and the original never changes. The session record is already self-contained, and narration assets are keyed by content, so a fork is a copy plus shared assets.
- **Each story shows as its poster** in the gallery, with its title and description. The poster is a moment the story names (`"story": {"poster": {"beat", "at"}}`), or its last beat's end until it names one. This is in place already.
- **Publish to a public gallery,** searchable and filterable by topic. Topics can come from the narration, on-screen text and component names, reviewed by the author on publishing.
- **Moderation before the gallery.** A moderation agent checks every published explainer for appropriateness before it appears in any public gallery. It reads the narration and on-screen text, and looks at rendered frames (`scene_film` makes a contact sheet of each beat for exactly this). Nothing reaches the gallery without passing.

## What belongs in the standard library

A standard component earns its place by serving many explainers (2026-12-06). One made for a single subject is used once, grows the set without bound, and teaches the model to look for a component per subject. A general form is learned once and draws every subject it fits.

The rule, applied in every brief and every review:

- **Forms, not subjects.** A standard component is a visual form or primitive (a plot, a layout, a path with sections, a cross-section, a rig), never a subject (a freezing curve, a hen's oviduct).
- **Breadth.** It must serve at least three unrelated subjects, and the brief and the merge name them.
- **Extend first.** Prefer a prop on an existing component, then a helper in `"vizmode"`, then a new component. The test report's specific request becomes the guide's example, not the component's name.
- **Subjects stay in the story.** A drawing for one subject belongs in that story's own components, which the library and modules already support.
- **Domain level is the ceiling.** A piano keyboard, a map or a planet serves a whole field; that is as specific as the standard set gets.

**Model-facing text names no topics.** What the model reads shapes what it draws: a subject named in a guide becomes a template that pulls other stories toward it, and once topics are special-cased, every new topic asks for its own case. So the primer, tool descriptions, guides and errors teach by kind of visual (figures, mechanisms, motion, layouts, plots, sound), never by subject. Test prompts for measuring how well Claude draws never shape what Claude reads.

**Tool descriptions fit every client's default length.** A client that truncates a description silently cuts whatever comes last, so no description may be longer than any client's default. Short descriptions also send the model to the guides, which have room for the teaching. So descriptions say what a tool is for and send the model to `scene_guide`, the guides carry the teaching, and a test enforces the budget.

**Animals** (2026-12-06): a specific animal is a subject, and a kind of body is a form. So there are rigs per kind of body, whose parameters compose any animal, and no component per species: a species is data, an asset holding the build its body plan draws (step 5 of #240). Rigging itself is generic: bones, joints and poses serve people, animals, robots and monsters alike.

- **Rig:** a generic skeleton primitive (bones, joints, inverse kinematics, poses, shapes on bones), used directly for anything with a body.
- **Body plans:** the two-legged, four-legged and bird plans become thin layers on it, kept for ease and quality (#108).

**An audit on 2026-12-06** found the animals (Dog, Bird, Rodent) and Pour and Heap more specific than this. They are to be consolidated into general rigs and modes, with aliases so committed stories keep working (#106).

## The site, sharing, the gallery and paying for voices

Decided on 2026-12-06.

**vizmode.ai, the site** (the Astro app at the apex, step 6), simple and clean, in the brand (`brand/`):

- **What VizMode is,** and how to add it to Claude, Claude Code, ChatGPT and other MCP clients (install links where a client has them).
- **A GitHub link** where people look for one, so they can star the project or run it locally: VizMode is open source and runs on a person's own computer.
- **A categorized, searchable gallery** of published stories.
- **The person's own stories,** with a sign-in page and the privacy and terms pages (#88).

**Sharing and publishing are two operations.** Sharing reaches the people a person hands the link to; publishing puts a story before everyone, under review and a license. They differ in who sees the story and in what they ask of its author, so neither implies the other.

- **Sharing** makes a link anyone with it can play, and an embed code for other pages (an iframe to `vizmode.ai/embed/<id>`, with oEmbed discovery), sandboxed as on the site; unsharing breaks both.
- **Publishing** submits a story to the gallery. Published stories must always be voiced.
- **Review:** published stories are reviewed by a Claude agent running in Cloudflare. Planned in detail in notebooks/review-agent.md (2026-12-07), and its decisions are tuned as the build teaches. A Workflow draws the frozen revision's pictures and asks Claude for a structured verdict against a written policy; code approves only when every gate passes, and every failure holds. The review looks for broadly offensive material, not subtle judgments, and needs no fine visual detail, so the smallest model that measures well is enough: Haiku 5.5 is the default candidate, at lower frame resolution. An eval of borderline cases runs all three models on the same set and decides it. Review runs on a dedicated Anthropic account and key; the build doesn't wait for it. Step 0 (review covering every public field) is merged.

**The share sheet follows the pattern people know** (2026-12-06). People share from every app through a compact sheet, and one that departs from it has to be learned; the first sheet showed everything at once and was too big to take in. It should be compact: the link and copy first, with embed, download and publish behind tabs or one level down, never all stacked at once.

**Published stories carry a Creative Commons license.** A story in the gallery is there to be watched, copied and built on, and a license says in advance what anyone may do with it, so no one has to ask. It is chosen in the publishing flow, where the author is already deciding what the public gets (2026-12-06). Decided:

- **The choice:** publishing offers the licenses that allow adaptation (CC BY 4.0 by default, BY-SA, BY-NC, BY-NC-SA, or CC0), never NoDerivatives, since forking is the gallery's purpose.
- **The record:** the author confirms the license and a credit name (the account's name by default, a pseudonym allowed), and the publication records license, version and time.
- **Where it shows:** the story page, embeds and oEmbed, and both downloads (a notice in the web page, metadata in the MP4).
- **Forks:** a fork shows its origin's credit and license; ShareAlike and NonCommercial carry forward, and publishing a fork enforces them.
- **Outside pictures:** the author confirms rights to them, and sources stay listed.
- **Existing stories:** the seven published so far become CC BY 4.0, credited to VizMode.
- **For counsel:** whether AI output carries copyright for a license to attach to, and whether ElevenLabs' terms allow CC on generated voice.

**An account page, as every web app has.** What a person does to their account (see who is signed in, sign out, delete it) is apart from what they do with their stories, and people look for it in an account menu, where every web app puts it, not among their stories. A person can delete their account themselves, without writing in (2026-12-06). The site's header gets an account menu (My stories, Account, Sign out). My stories is only the list. Account shows who is signed in and with what, signs out, and deletes the account. Deleting an account removes everything of the person's: every story (through story deletion, so shared assets stay safe), their sign-in and every client's access, and their person record, behind a deliberate confirmation. The privacy page says exactly that.

**Votes and ranking** (2026-12-06). A gallery ordered by date alone buries good stories, and raw vote counts favor whatever came first. Votes from signed-in people, ranked by established scoring that accounts for how few votes a story has, let what people find good rise.

- **Votes:** signed-in people vote up or down once per public story and can change or withdraw it. Votes are rate limited, never on one's own story, with totals shown to the owner, not publicly at first.
- **Top** ranks by the Wilson score lower bound.
- **Popular,** the default, is Wilson decayed by age.
- **Newest** stays.
- **Search** ranks by relevance, with popularity breaking ties.
- **View counts,** for a story's author and as a light signal for ranking:
  - **What counts:** a view is starting to play the story, once per visitor per story per day.
  - **Cookieless dedup:** a one-way hash of address and browser with a daily secret salt that is thrown away, so nothing stored identifies anyone and days can't be linked.
  - **Storage and display:** counted in batches beside the gallery entry. Shown to the owner, and publicly on gallery stories.
  - **Ranking:** views weigh lightly in Popular, beneath votes.
  - **The privacy page** says how.
- **Pages hold still:** rankings are computed in snapshots every few minutes and a visitor pages through one, since shifting scores break keyset cursors.

**Handles** (2026-12-06). A shared story says who shared it, and saying so must reveal neither their name nor their email: a handle is a public name for that. Most people won't care which handle they have, so none is forced on them.

- **The form,** on Toolcog's rules: 3–39 characters, lowercase letters, digits and single hyphens, unique, and never a reserved word.
- **A neutral default at sign-up,** generated (adjective-noun-number, e.g. `quiet-otter-482`), never derived from name, email or GitHub username, since the handle is public. Nobody is asked to choose. It can be changed on the Account page, and an old handle redirects for a while.
- **Changing it,** as Toolcog's `updateAccount` does: valid, not reserved, unique, with `claimedAt` stamped; on creation a collision gets a suffix and a retry. Added here, since handles appear on shared stories and in links: an old handle redirects to the new for a period, and can't be claimed by anyone else during it. One handle index on the hosted service is the authority, claiming atomically.
- **Shared stories** say "Shared by @handle", never a name or email.
- **The public page:** `vizmode.ai/@handle` lists only the person's published gallery stories, and exists once they have one. Link-only stories never appear.
- **The CC credit** defaults to the handle, not the account name, and a pen name or real name is the person's choice.

**One page per story** (2026-12-06). One address keeps a story's links, share cards, votes and views together, and who is looking decides what that page shows, as on any site with private and public content. Every story has one canonical URL. The owner sees its controls there, anyone else sees the public player if it is shared or published, and a private story is a 404 to anyone else. My stories is only the list. Older story URLs redirect.

**The player is loaded, never frozen** (2026-12-06). A player frozen into each story is a copy per story: no cache shares it, and a fix to the player never reaches the stories already made. Every player on the site runs one static, long-cached player page and receives the story's content as data through the relay. Review freezes a story's content per revision, never the player. The self-contained export page is only the offline download.

**The standard library ships in stable chunks, not per-story bundles; split by weight, not by family.** Per-story tree shaking would give every story a unique bundle that nothing caches, so it was rejected (2026-12-06). The plan then was chunks by component family. Measured (2026-12-07), the player was:

- fonts, 33% of 2.26 MB brotli;
- MathJax, 31%;
- runtime libraries, about 20%;
- every component family together, under 10%, each 5–30 KB.

So the split is by weight instead. MathJax is a lazy chunk, loaded only for a story that typesets (8 of 36 stories measured), and the fonts are one stable chunk. The core fell from 2.26 MB to 0.79 MB brotli, and first frames on a throttled phone were about twice as fast. Hosted pages fetch chunks once and relay them into sandboxed frames, checked against their digest. Exports and the in-chat view stay single files. Next: ext-apps out of the site player, and in-chat chunks only with an MCP fallback.

The drawings changed that balance. By 2026-12-26 they had brought the player back to 1.98 MB as Brotli, and most stories use none, so each drawing's code is now a few stable chunks, loaded for the stories that use it, and the player is 0.65 MB (#244, notebooks/viewer.md). It is still not a bundle for each story: the chunks are shared by every story and kept by the browser. An exported page carries those of its own story.

**Downloads include video,** since a video plays wherever people already put explanations (a lesson, a slide deck, a message), where a web page can't. Hosted stories get an MP4 download beside the web page, with the voice, the sound and the captions, as the local export already makes.

**The model sets a story's category,** as it sets a title and description, proactively, for every story, shared or not, so publishing is painless. The person can override it.

**Forking:** pasting a story's link into a session is all it takes to fork it into a new one. A teacher takes an existing story and changes or adds a beat or two.

- **The MCP side:** a pasted share link is enough for Claude to start a new story from a copy of it (beats, libraries, sources, poster, story metadata; audio carried over, not re-voiced).
- **Locally,** a fork reads a shared story's public form; hosted, the copy is made server-side into the person's studio.
- **Credit:** a fork records where it came from, so the gallery can credit the original.

**Sharing is a tool the model may call when the person asks; publishing to the gallery stays the person's.** A tool's existence is not authorization to use it: the person's client decides whether the model may call it, asking before each call or turning it off, as with any tool that acts on the world. Withholding the tool protects no one a client's permissions don't already protect, and it rules out the workflows that need it, as an AI making an explainer for each page of a docs site and embedding it at the top of the page. So `scene_share`, on the hosted service only, does what the view's Share popover does and no more: it reads a story's sharing, turns its link on or off, and returns the link and the embed code, through the same checks the popover's app-only tools make (`share-tools.ts`), so who may change what is decided in one place. Its description says to share only when the person has asked, in the conversation or in a workflow they set up, never on the model's own initiative, and what a work account's link reaches; its annotations mark it as changing who can see a story, so a client can tell it from a tool that only reads. Publishing to the gallery, which review approves, stays on the site. The popover's own tools stay the app's (`visibility: ["app"]`). This reverses the earlier rule that no tool the model sees shares anything.

**Paying for voices:** the price covers what VizMode costs to run, and no more. Voiceover is what costs money.

- **Credits, never a subscription** (2026-12-08). Voice costs money per character spoken, so a person pays for what they use, when they want it, with no recurring charge to forget or cancel. Some minutes are free each month, and the price of the rest covers ElevenLabs and Cloudflare.
  - **The unit is minutes of narration,** what a person understands ("42 minutes left"), metered underneath in characters actually voiced, re-voicing included, at the measured ~14 characters a second.
  - **A free allowance each month** (decided 2026-12-08: monthly, not weekly, to match the cost model and ElevenLabs' billing; one pot is easier to explain than four). It refills; it doesn't accumulate. Unvoiced stories are free and unlimited.
  - **Bought minutes** come in a few packs through a one-time Stripe Checkout (no products or prices created in Stripe: the amount is set per session). They never expire and are spent after the month's free minutes.
  - **Stripe is the merchant of record** (Managed Payments, decided 2026-12-08, for tax): Stripe, through Link, sells each pack and collects and remits sales tax and VAT. Prices are before tax.
  - **No auto top-up.** Managed Payments takes no charge without the person there, so it was dropped (2026-12-12, #182); the low-balance reminders take its place. Nothing is ever bought for a person but on Stripe's own page (notebooks/costs.md, "Billing under Managed Payments").
  - **The price** is ElevenLabs' cost per minute marked up to cover Stripe's fees, Cloudflare, and the free minutes others use (notebooks/costs.md models it). It is presented as minutes for a price, never as a markup.
  - **Out of minutes:** new lines play silently with captions and the model is told why; never a broken story.
  - **Promo codes** (2026-12-08), to give minutes or a discount to the people a code is handed to. Uses are limited in total and per account, so a code that spreads beyond its audience can't give away more than meant. The capability is in the repository and the codes never are, since anything committed is public. Decided:
    - **What a code gives:** free minutes (never expiring unless the code says), or a percent or an amount off one pack.
    - **Where codes live:** made by the maintainer in production storage alone (`review promo`). Each is one Durable Object counting its uses exactly, and the per-account limit is held in the person's ledger.
    - **What a code says:** total uses, uses per account, optional start and end, whether work accounts may use it, a private note, and paused or not.
    - **Redemption** is the person's action, on the Account page ("Have a code?"), never the model's. A code that doesn't exist and one paused read the same, nothing says a code's limits or counts, and tries are limited per person and per address.
    - The design and the protocol between the two objects are in notebooks/costs.md, "Promo codes" (built 2026-12-08 on branch `promo-codes`).
- **Where the plan is offered, one secondary reason to pay:** paying also keeps VizMode freely available for everyone, educators and students among them. It is said once, in its place, never as the call to action: people pay for what the minutes give them, and the cause is a reason beside that. The plan's own value leads.
- **Groundwork before money** (2026-12-06): metering, limits and a billing seam come before any price, so paying can be switched on without rebuilding what it rests on.
  - **Metering:** voiced characters, and what else costs, per person per month, counted where the cost is incurred.
  - **Minutes, not plans:** a ledger per person (free grants, purchases, spends, refunds), with the pricing as configuration from notebooks/costs.md. Out of minutes, new lines play silently with captions and the model is told why; never a broken story. (Built 2026-12-08 on branch `credits`; the subscription plan and its fair-use ceiling were removed.)
  - **Usage tracking and rate limits,** each kept where it is cheap and as exact as it needs to be:
    - **In PersonDomain:** usage counters per person per month in its own SQL, reported by story objects after costly work, in batches, never in a hot path's round-trip.
    - **Limits on costly work** (speech, new stories, publishing, exports): a token bucket checked once, before the work, exact because the object is single-threaded, with limits written for the model.
    - **Floods of cheap requests** (reads, page loads, sign-in): Cloudflare's rate-limiting binding at the edge, keyed by person or address, approximate by design.
  - **A billing seam:** an interface with a Stripe implementation (one-time Checkout under Managed Payments, thin events read back from Stripe's API), tested against a fake of Stripe's API and off until keys exist.
  - **On the account page:** a Voice minutes section (free minutes left and when they refill, bought minutes, packs, purchases), with the secondary line about keeping VizMode free for everyone.
  - **Before billing is switched on:** a decision on the modeled prices (notebooks/costs.md, 2026-12-08), a Stripe account and its two keys, and ElevenLabs' resale terms.
- **Modeling first:** the ElevenLabs cost per story, the share of stories voiced, and Cloudflare's per-story costs, before a price is set. Stripe comes then.

## Work accounts on the website (auto-connect members on vizmode.ai)

A member whom auto-connect brings in should be able to do on the website what anyone can, sharing by link included, with the gallery the one exception, and nothing about it may weaken what their organization controls. Designed on 2026-12-07 and built the same day, 180-day retention and 8-hour sessions included; not yet deployed. The reasoning, the alternatives, the threats and the sources are in notebooks/hosting.md ("Work accounts on the website", 2026-12-07); what was built, what changed from this design and why, and what only claude.ai can verify, in its next entry.

**The problem.** A member whom their organization's Claude auto-connects has a VizMode account that exists only through Claude. It is keyed by issuer and email (or issuer and `sub`), and it is never joined to a Google or GitHub account. So vizmode.ai doesn't know them. They can't open their story's page, My stories or Account, or share and download from the site. In chat, the view and its Share popover work over MCP.

**The approach.** Claude's in-chat view hands the member a sign-in link. The link works once, for 5 minutes, and is made only when the view asks with the member's current auto-connect token. It opens a website session for that work account. The session works on the site and nowhere else, and it ends 8 hours after the membership proof behind it. It is renewed only through Claude. Nothing new is entered, no email is sent, and there is no password. The site then works as it does for anyone, except for the gallery.

### Decisions

1. **The name in the product is "work account".** It means an account made by auto-connect, whether Claude-issued (`claude`) or through an identity provider (`organization`). A person's own Google or GitHub account is their "personal account" wherever the two need telling apart, and nowhere else.
2. **The way in is the view, never the model.** One new app-only tool, `scene_view_site_link`, returns the address to open for an owner's page, the story or My stories. It is `visibility: ["app"]`, like the share tools, so the host lists it to the view and never to the model.
   - For a personal account, it returns the page itself, as today.
   - For a work account, it returns a sign-in link.
   - The view makes one only when it is clicked, then opens it with `ui/open-link`.
   - A model-visible tool that returned a sign-in link could be carried off by a prompt injection, so none exists.
3. **A sign-in link opens a page that asks before it signs in.** `GET vizmode.ai/signin/claude?code=…` spends nothing. It shows one card that says whose account this is and asks to continue. `POST` spends the code and sets the session.
   - This defeats link prefetchers and login CSRF.
   - It is where a forwarded link is caught ("Only continue if you opened this from Claude yourself").
   - It is where switching away from another account is said.
   - A browser already signed in to the same work account goes straight to the page.
   - A code presented a second time ends the session it opened, as a reused OAuth code revokes its grant.
   - The destination is fixed when the code is made (a story page, My stories or Account), never read from the URL.
4. **A work session is the site's alone, and short.**
   - It is the ordinary `__Host-vizmode-session` cookie. Because the person is a work account, `/authorize` and the viewer handoff treat the browser as signed out.
   - So a work session can never approve another assistant, such as a personal Claude Code. If it could, that client would get a 30-day refresh-token grant on the work account and outlive membership, a silent bridge.
   - The session ends 8 hours after the latest identity assertion for the person at the time the link was made (Person's `signedInAt`). That bounds how long a member removed from their organization keeps the site, as the token's hour bounds MCP.
   - There is no "keep me signed in".
   - Signing out, deleting the account, or the maintainer blocking the issuer ends it at once.
5. **One account per browser at a time, always named.**
   - A work session shows a **Work** badge beside the account menu. The menu's first line shows the member's email and "Work account, through Claude".
   - Opening a work link in a browser signed in as someone else says so on the confirm card. Continuing signs that account out here.
   - Signing in with Google or GitHub during a work session ends the work session.
   - Nothing on the site ever shows the two accounts together.
   - Two accounts signed in at once, with a switcher, is deferred until it is shown to be needed.
6. **What a work account does on the site:**

   |                                               | Work account                                             |
   | --------------------------------------------- | -------------------------------------------------------- |
   | Watch its own stories full size, live         | yes                                                      |
   | My stories, rename, delete a story            | yes                                                      |
   | Share by link, embed, unshare                 | yes, labeled as reaching people outside the organization |
   | Download the web page or the video            | yes                                                      |
   | Account page: handle, usage, sign out, delete | yes                                                      |
   | Publish to the gallery                        | no                                                       |
   | Vote in the gallery                           | no                                                       |
   | Browse and watch the gallery                  | yes                                                      |
   | Paid plan                                     | not offered (below)                                      |

7. **Sharing by link works as it does for everyone: anyone with the link can watch.** Making it a deliberate choice is the job of words, not of new machinery.
   - **The switch:** in the share sheet and the in-chat popover it reads "Anyone with the link", with the hint "Including people outside your organization. They can watch it and make a copy." It is off by default, as for every story.
   - **Unsharing** stops the link everywhere at once, since shared parts are `no-store`.
   - **What a recipient outside the organization sees** is what anyone sees of a shared story: the public player, "Shared by @handle", and never an email, a name or the organization.
   - **Links limited to the organization are deferred.** A recipient would need a work session on the site, which today means opening VizMode from Claude first, so such a link would fail most of the colleagues it was sent to.
   - **A link is the only bridge** between a work story and any other account. Anyone holding a shared link can copy the story, by Claude or by the fork link. That is a deliberate act, and the switch says it.
8. **No gallery for work accounts, and nothing about it unless asked.**
   - **The share sheet** has no Publish row for a work account. It shows Embed and Download only, and the popover's hint reads "Full size, downloads".
   - **The Account page** says it once: "Work accounts don't publish to the gallery".
   - **vizmode-mcp refuses** publish and vote for a work account whatever the page shows.
   - **Reasons:**
     - An organization doesn't expect one click to make its members' work public under a Creative Commons license.
     - Any Claude Team organization can turn auto-connect on by itself and make up to 2,400 accounts a day, so work accounts are cheap enough to inflate votes and to flood review.
     - The gallery loses little, since anyone can publish from a personal account.
9. **No paid plan for work accounts, for now.** Billing is off today. When it is turned on, a work account isn't offered checkout: a member who leaves, or whose organization turns auto-connect off, could no longer reach the account their card pays for, nor its portal. Paying for an organization's members is a separate design. Until then, a work account has the free allowance.
10. **Retention and deletion.**
    - **Automatic:** a work account is deleted 180 days after the last identity assertion for it, with its stories, and so its shared links. This is what makes "the member left" and "the organization turned auto-connect off" end in deletion without anyone writing in.
    - **By the member:** they can delete their own account from the Account page. That runs the same deletion as `review member delete`.
    - **By the organization:** the organization can ask for one member's account, or all of its members' accounts, to be deleted (decision 11).
    - **In every case:** turning auto-connect off or removing a member deletes nothing at once, since it may be a mistake or a pause; access ends (decision 4).
11. **What an organization's admin can do.**
    - **In Claude,** without asking VizMode: turn auto-connect off, or remove a member. Either ends MCP access within an hour and the site within 8 hours.
    - **From VizMode, by asking,** once they have proved they administer the organization's connector:
      - a list of its accounts: the email, when the account was made and last used, and how many stories and shared links it has;
      - deleting one account or all of them;
      - blocking the issuer.
    - **The proof:** VizMode gives the admin a one-time code to enter as the Tenant ID in Claude's auto-connect setup. The next assertion from their issuer carries it as `aud_tenant`, which only someone who can edit that setup can cause. They clear the field afterward.
    - **Done by hand at first:** the maintainer runs it with `review issuer prove|members|block|unblock|show` and `review member delete`; `review member retention` once sets the 180-day alarm of accounts made before it. A self-serve admin page is deferred.
12. **Naming the organization.**
    - **What the site shows:** the member's email, on the account menu, My stories and Account. The email is what Claude vouches for, and its domain names the organization in practice.
    - **A registered identity provider's issuer** also shows the name the maintainer registered.
    - **Why not the organization's name:** a Claude-issued assertion carries none ([Enterprise Managed Auth](https://claude.com/docs/connectors/building/enterprise-managed-auth.md), "Identity assertion claims"), and a name members typed could be spoofed. If real assertions carry one, the site shows it.

### Flows

- **First open (watch full size, download, share):**
  1. In Claude, the member opens the story's Share popover and chooses "Open on vizmode.ai". (The footer row now has this label for everyone, replacing "More on vizmode.ai".)
  2. The view calls `scene_view_site_link`, and vizmode-mcp asks `AuthRpc.siteLink(personId, to)`.
  3. The person's object makes a code: random, kept as its digest, with its destination and `vouchedAt`, valid for 5 minutes, at most 30 an hour.
  4. The view opens the link. Claude may show its "Open external link" modal, which a directory listing's allowed link URIs and a real click can skip.
  5. The confirm card shows "Open VizMode as alex@acme.com", "Your work account, through your organization's Claude", and Continue.
  6. Continuing spends the code, checks again that the person is a work account and its issuer isn't blocked, and sets the cookie until `vouchedAt + 8h`. It then goes on to the story's page with its owner's controls.
- **Within the 8 hours,** every page works as signed in, and "Open on vizmode.ai" goes straight through.
- **After the 8 hours,** the site is signed out. The sign-in page carries one quiet line under Google and GitHub: "Use VizMode through your organization's Claude? Open it from Claude: in any story, Share, then Open on vizmode.ai."
- **A colleague or customer receives a shared link:** they watch it, with no sign-in, as anyone does. If the member unshares it, the link stops.
- **A member is removed, or the organization turns auto-connect off:** Claude stops signing assertions for them. Their MCP token lasts at most an hour more and the site at most 8 hours past the last assertion. Their data is deleted 180 days later, or sooner if asked.
- **An admin offboards a member:** removing them in Claude ends access as above. To delete the member's data at once, the admin asks VizMode (decision 11).
- **The same address is reused for a new employee:** within 180 days, the new employee would reach the old account. Admins are told to delete a departing member's account before the address is reused. A change of Claude `sub` for the same address will be logged from now on, so that a stable `sub` can later be required (Checks).
- **A person with a personal account too:** the two accounts never meet. Their personal Claude Code, signed in with Google, is the personal account, and the work view's links open the work account. The header's badge says which one the browser is in, and a 404 seen while signed in adds the same quiet line for both: "A story from your other account opens only when you're signed in to it."

### Data model

- **vizmode-auth, session aspect,** migration `session 0002`: a `SiteLink` table with `codeHash` (the primary key), `personId`, `destination`, `vouchedAt`, `expiresAt`, `redeemedAt` and `sessionHash`. A work account's session row is an ordinary `Session` whose `expiresAt` is `vouchedAt + 8h`. It is told apart by its person's provider, so `Session` gains no column.
- **vizmode-auth, person aspect:** an alarm at `signedInAt + 180 days`, pushed forward by each assertion, which asks vizmode-mcp to delete the member. A log line counts a Claude-issued assertion whose `sub` differs from the one recorded (no schema change; `assertedSubject` exists).
- **vizmode-auth, issuer aspect,** migration `issuer 0002`:
  - `blockedAt`, checked in `spend` (the exchange already calls IssuerDomain), so a blocked issuer is answered `access_denied`;
  - the pending proof: `proofCode`, `proofContact`, `provenAt`.
  - Blocking also ends the issuer's members' sessions, found through the directory.
- **AuthRpc:**
  - `siteLink(personId, destination)` for vizmode-mcp;
  - `siteVisitor` adds `account: "personal" | "work"`, `sessionEndsAt`, and `organization` (a registered name, or null);
  - `signedIn()`, which serves `/authorize`, `/signin` and the handoff, ignores sessions of work accounts.
- **vizmode-mcp:**
  - the app-only tool `scene_view_site_link`;
  - the view's sharing answer adds `account` (`personal` or `work`), from which the view also knows whether the story may be published;
  - SiteRpc's `publish` and `vote` refuse a work account, with words a person reads.
- **The site:** the Visitor type, the badge, the account variants, the share sheet without Publish, the vote control hidden, the sign-in line, the 404 line. All of it is built from `packages/ui`'s badge, note and settings sections, with no new component.

### Each page, for a work session

- **The header:** the account menu named by the handle, as now, with a **Work** badge (`.vm-badge`, the neutral tone) beside it. The menu opens on the email and "Work account, through Claude", then My stories, Account and Sign out.
- **My stories:** the list, under a one-line subtitle, "Work account · alex@acme.com".
- **A story's page:** the owner's controls, as now. Share opens the sheet without Publish. Vote controls don't show on gallery stories.
- **Account:**
  - **"Work account":** the email, how they sign in ("through your organization's Claude"), and when this browser's session ends ("Signed in here until 5:40 PM").
  - **"Name on shared stories":** the handle.
  - **Usage**, with no upgrade.
  - **"About work accounts":** one short paragraph. They don't publish or vote in the gallery. Shared links reach anyone who has them. The account is deleted 180 days after its last use through Claude.
  - **Danger zone:** delete, with words for a work account: "Deletes your work account, its stories and their links. Using VizMode in Claude again starts a new, empty account."
- **The confirm card and its errors:** vizmode-auth's page style, one card under the lockup. The errors are an expired link, a used link, an account deleted, and an issuer blocked. Each says what to do, which is nearly always "Go back to Claude and choose Open on vizmode.ai again."
- **Verification, before merging:** the polish bar the site already meets. That is Chrome and WebKit, light and dark, phone and desktop, 400% zoom, axe clean, and screenshots sent to the user.

### The privacy policy and terms

The user reviews both texts.

- **Privacy, "If your organization connects you",** rewritten to say:
  - you can open VizMode on the web from Claude, with a link that works once;
  - a work session lasts at most 8 hours after Claude last vouched for you;
  - we keep Claude's identifier for you, and when you were last connected;
  - your account is deleted 180 days after its last use, when you delete it, or when your organization asks;
  - your organization can ask for a list of its members' accounts, after proving it administers the connection;
  - shared links reach anyone who has them.
- **Privacy, removed:** "there is no Account page for you yet" and "write to us" as the only way to delete.
- **Privacy, cookies:** the sign-in cookie lasts "up to 30 days, or 8 hours for a work account".
- **The terms gain "If your organization connects you":**
  - the organization controls the connection;
  - VizMode is not its archive or system of record, and keeps no legal hold;
  - work accounts don't publish to the gallery;
  - the member is responsible for sharing only as their organization allows.

### Deferred

- links that only the same organization can open;
- an admin page, and express admin setup (`ema_issuer:manage`);
- organization policies (link sharing off);
- paying for an organization's members;
- the gallery for work accounts;
- a model-visible way in, for Claude clients that show no view;
- two accounts signed in at once.

### Checks that would change this

- **Is a Claude-issued `sub` stable for one Claude account?** The `sub` changes from real assertions will show it.
  - If it is stable, a new `sub` for a known address opens a new account and leaves the old one to deletion. That closes address reuse.
  - If not, the 180 days and admin offboarding stay the only defenses.
- **Does an assertion carry the organization's name** (a real assertion's claims, from Claude's connection test)? If it does, the site names the organization.
- **Does `ui/open-link` still count as the click** after the tool's round trip? Claude bypasses its modal only after a real gesture ([Open external links from MCP Apps](https://claude.com/docs/connectors/building/mcp-apps/external-links.md)). If the round trip loses it, the view makes the link when the popover opens and refreshes it after 4 minutes.
- **Does Claude on iOS show views?** If not, members on a phone have no way in, and the model-visible way in moves up.
- **Does Anthropic offer a member-level "Sign in with Claude"?** That would be a browser identity for an organization's members, and it would replace the links: the site could then check membership itself, at any time. Today's Claude Platform OAuth is an organization-level billing link that Admins approve ([Claude Platform OAuth](https://platform.claude.com/docs/en/manage-claude/oauth-apps/overview.md), beta), not that.
- **Does a Tenant ID typed in Claude reach VizMode as `aud_tenant` without disturbing connections, and who may edit it?** A Team organization's test will show it. If it can't be used, admin requests need another proof.
- **How often does Claude exchange an assertion for a member who isn't using VizMode?** If it exchanges in the background, "last use" overstates activity, and the 180 days lengthen in practice.

### Order, each step verified

1. **vizmode-auth:**
   - `SiteLink`, the confirm card and its errors;
   - work sessions refused at `/authorize` and in the handoff;
   - `siteVisitor`'s additions.
   - Tests in workerd cover expiry, reuse ending the session, a personal session replaced, `/authorize` refusing a work session, and a deleted person.
2. **vizmode-mcp:**
   - `scene_view_site_link`;
   - `publishable`;
   - publish and vote refused for work accounts;
   - the issuer block.
3. **The view:** "Open on vizmode.ai" through the tool.
4. **The site:** the badge, the menu, My stories, the share sheet, Account, the sign-in line, the 404 line. Then screenshots and e2e.
5. **Retention:** the 180-day alarm, and the `sub`-change log.
6. **The privacy and terms texts,** for the user's review.
7. **Claude's real connection test** with a Team organization: the link end to end, and the checks above.

## Series

Related stories are made to be watched in order, as lessons or parts, and nothing held them together. Proposed on 2026-12-08, settled at review, and built the same day: the four steps under "First, and later" (#170 to #173), and publishing a series publishes its stories (notebooks/hosting.md). The discretion measurement in step 4 and the checks at the end are still open. The design also answers #163, filed from a claude.ai session that made about 23 stories on Claude Code internals in one conversation. The reasoning, what mature products do, and the alternatives rejected are in notebooks/hosting.md ("Series: a preliminary design", 2026-12-08).

**The cases it is designed for:**

- **"How VizMode works":** the eight official stories published on 2026-12-08, credited to VizMode, from the curated studio.
- **A curriculum built in one conversation:** about 23 stories, which asked for ordering, previous and next links, and a shared sources card or glossary.
- **One person's stories, made one at a time:**
  - the three Earth's Children book reports;
  - "Ratios: For Every…" and "Unit Rates: The Power of One", whose description already says "built on the ratios lesson".

**What a series is:** an ordered list of one person's own stories, with a title, a description and a cover. It is a TV or podcast series, not a playlist, and the interface says "series" everywhere.

### Decisions

1. **Only the owner's own stories.**
   - **Credit:** a series credits one author, which is what every case above is.
   - **Simpler:** review and visibility stay simple, and nobody else's deletion or unpublishing can change it.
   - **Other people's stories:** a teacher who wants them forks them first (scene_new `from`). A fork is their own and keeps the original's credit and license.
   - **Collections of anyone's stories (playlists)** are deliberately not built.
2. **A story is in at most one series.** YouTube's series playlists make the same rule for the same reason. The story's one page can then always show where it stands ("3 of 8", previous, next) with no `?series=` in its address. So canonical URLs, share cards, votes and views stay one per story. Moving a story to another series takes it out of the first.
3. **A series is private, shared by link, or published, apart from its stories.**
   - **What a viewer sees:** each story in a series only if they could see that story anyway.
   - **A published series** lists only published stories, the reviewed version of each. A link-only story would otherwise become findable from a public, indexed page.
   - **A shared series** lists the stories that are shared or published.
   - **The owner** sees every story, with a badge on each that is narrower than the series.
   - **Numbering** counts what the viewer sees. A hidden story leaves no gap, placeholder or count, unlike YouTube's "Private video" rows.
   - **A visitor's view of a series with nothing visible in it** is a 404, word for word as a private one.
   - **Sharing a series never shares a story.** The owner's share sheet says what it skips and offers one explicit action, "Share them too".
   - **Publishing a series publishes its stories.** Publishing a series asks for its stories to be seen, and making the author publish each one first is busywork that a series exists to spare. So Publish submits the series and every story of it not yet published or in review, each to the same review a story published alone has, in one action (notebooks/hosting.md, "Publishing a series publishes its stories", 2026-12-08):
     - **One set of choices:** the license and credit chosen apply to every story it submits. A copy whose original's license carries takes the nearest it may, which the sheet says before Submit. Each story keeps its own title, description and shelf; one with no shelf takes the series'. One lacking a title or description is listed with Add, and the rest go meanwhile. Stories already published are left as they are.
     - **Limits:** one action against the publishing limit. Reviews still count against the day's reviews (`DAILY_REVIEWS_PER_PERSON`); past them, the rest wait their turn ("Waiting for review") and go on their own as there is room, never held for the cap.
     - **Unpublishing a series** asks "Also take its N stories out of the gallery?", checked. Either way, stories still waiting are never sent.
4. **A published series is reviewed, as text.**
   - **What review reads:** the series' title and description, its category, and the titles of its stories for context, by the same standards and the same agent (Haiku), in shadow mode until it is switched on. Nothing new is drawn: the cover is a story's poster, already reviewed.
   - **Changes:** a change to the title or description of a published series waits in review, as a story's change does, while the gallery keeps the approved words.
   - **What never waits:** category, cover, order and membership, since they carry no author words. Each story is reviewed as itself.
5. **The gallery shows a series once it has two published stories,** and only while it does, and only then is it seen as published anywhere (its page, a story's panel). A series of one is a story. Its words may be approved before its stories; the rest join as each passes, and a declined story stays out.
6. **The cover is one of its stories' posters,** the first story's by default. It is never an upload, so there is no new picture to review, store or delete.
7. **Nothing plays by itself.** At a story's end the player offers the next one, with Play next and Replay, and no countdown. This follows the standing rule that nothing unasked moves the playhead: a viewer keeps their place until they act.
8. **Addresses:** `/series/<page>` is the series' one page, with a 128-bit page id kept for its life, as a story's is. Stories keep `/story/<page>`; a story's page shows its series itself (decision 2).
9. **In the gallery, a series stands in for its stories** when browsing: Popular, Top, Newest, any shelf, and profiles. Search still finds each story. Today 8 of the gallery's first 24 cards are the VizMode series.
10. **Three ways to make one:**
    - the person on the site;
    - the AI, by naming the series in a story's metadata as it names the title;
    - the maintainer, by the review CLI, for the curated studio.
11. **Carrying components to the next story is separate from series:** `scene_new` gains `library`, which copies named components and modules from the story the conversation is on. Series membership never gives one story access to another's code.
    - **Why:** each story stays self-contained, as forks and deletion already assume.
    - **Where it applies:** it helps any sequence, in a series or not.
    - **Who uses it:** carrying is the AI's concern in one conversation, while a series is often arranged later, by a person.
12. **No glossary or series-wide sources card to write.** The series page lists the sources of its visible stories, merged and deduplicated. Each story keeps its own sources card. A glossary is content, so it belongs in a story, which can be an episode of the series.
13. **Work accounts** make series and share them by link, as with stories, and don't publish.
14. **Limits:** 100 stories in a series and 50 series per person. Publishing a series spends one token of the publishing limit's bucket, for it and all the stories it submits.
15. **Deletion:**
    - **Deleting a story** removes it from its series, and the rest close up.
    - **Deleting a series** never deletes a story.
    - **Deleting an account** deletes its series with its studio.
    - **Unpublishing or unsharing a story** removes it from the public series at once.

### Flows

- **The AI builds a series as it goes.**
  1. The user asks for a run of related stories. On each story's first beat, Claude sets `"story": {"title": …, "series": "Claude Code internals"}`.
  2. The first time a title is named, a private series of that name is made. Each story joins its end.
  3. Before the next story, `scene_new({"library": ["Seq", "Lane"]})` carries the components it wrote.
  4. The readout says `series: Claude Code internals, 4 of 4 (private)`.
  5. The person reorders, describes, shares or publishes it on the site.
- **The person makes one on the site.** In My stories, a story's More, then "Add to series…", picks a series or names a new one. Or on the Series tab, New series, then Add stories.
- **The maintainer makes "How VizMode works":** `review series create --title … --description … <gallery ids in order>`, then approve it like any submission.
- **A visitor watches.**
  1. A gallery card, a shared link or a story's eyebrow leads to `/series/<page>`.
  2. "Play from the start" opens the first story.
  3. At its end, the player offers the next. Play next goes to that story's page and starts it, or the page rests on its Play button where the browser wants another press.
  4. The panel beside every story in the series jumps anywhere.
- **The owner publishes.**
  1. In the series' Share sheet, Publish to the gallery shows a checklist (a title, a description, a category, at least two stories), what happens to each story, and one license and credit for those it sends.
  2. Submit sends the series and those stories to review, each as itself; past the day's reviews, the rest wait their turn.
  3. Once its words and two of its stories are approved, the gallery shows it; the rest join as they pass.

### Data model

- **StudioDomain, a new `series/` aspect** (`series.ts`, `series-sql.ts`, `series-ops.ts`; migration `series/0001`):
  - `Series(studioId, seriesId, title, description, category, coverStoryId, titleBy, descriptionBy, createdAt, updatedAt)`, where `*By` is `model` or `person`;
  - `SeriesStory(studioId, seriesId, storyId, position, placedBy)`, with `UNIQUE(studioId, storyId)` for decision 2. Positions are renumbered in one transaction on any reorder, since lists are at most 100.
  - The studio is the authority for membership and order.
  - The person's choices win, as they do for a story's title: the model's later `series` for a story the person placed, or a title the person changed, commits with a warning.
- **PublicDomain, in its existing aspects:**
  - **`share/` (migration 0003):** `SeriesPage(pageId, studioId, seriesId, shared, sharedAt)`, made when a series is first shared or submitted and kept for its life. `SeriesListing(pageId, position, storyId)` mirrors the studio's order, plus the live title and description, while the series is shared or published. The studio pushes the mirror after every change, as it does a story's share row.
  - **Public reads are one object's SQL:** a page id leads to its listing, joined with each story's own share and publication state. The hot path never reaches a person's studio, and the curated studio is never a hotspot.
  - **`publication/` (migration 0009):** `SeriesSubmission(pageId, state, entry, submittedAt, decidedAt, reason, change, changeState)`, where `entry` and `change` are `{title, description, category, coverStoryId}`, with the states and the change-waits rule stories have. It also feeds the review queue and the verdict tables, with a third `Target`, `series`.
  - **`rank/`:** each snapshot folds a published series' stories into one entry:
    - Popular and Top score it by its best story;
    - Newest dates it by its newest published story, so a new episode lifts it;
    - a series stands in only on its own shelf (its category), and its stories on other shelves still show there alone.
    - The count above the grid still counts stories; "Showing N of M" counts cards.
- **Ids:** `seriesId` is random and per studio, never shown; the page id is 128-bit base64url, like a story's.
- **Core:** `story.series` is recorded in the story's metadata, locally and hosted, beside the title and category. `review import` carries it, and a fork drops it.
- **The site's contract:**
  - `SeriesView`: access, the series, and its episodes (page, title, description, length, poster, and the owner's state);
  - `StoryView.series`: page, title, position, count, total length, and the episodes the viewer may see;
  - `SiteRpc`: `mySeries`, `seriesView`, `createSeries`, `updateSeries`, `placeStory`, `orderSeries`, `deleteSeries`, `shareSeries`, `submitSeries`, each checking ownership server-side.
  - `gallery.json` entries gain `kind: "story" | "series"`.

### Each page

The mockups were drawn on the site's own CSS with real posters, and looked at in Playwright's Chromium at 2×.

- **The series page, `/series/<page>`:**
  - **The head:** two columns, the cover (520 px wide) on the left and the words on the right, centered against it.
    - **The cover:** the poster, with two plates behind it, 5 and 10 px above it and inset 8 and 16 px a side. They are the ink at 18% and 10% over the page, with a hairline. A media badge "≡ 8 stories" sits where a story's length sits.
    - **The words:** the eyebrow "Series"; the title (`.h2`); the description (`.lede`); and particulars: "By @handle" (linked once they have a profile) · the category (linked to its shelf) · "8 stories" · "30 min" · "Updated <the newest story's publication>". The owner sees "Made <date>" in its place.
    - **Actions:** "Play from the start" (primary) and Share (the series' sheet). The owner adds Edit details and More (Delete series…), and a status line under the actions: a badge (Private, Shared, Published, In review, Held) and one sentence, such as "The gallery shows 5 of its 8 stories: it skips those marked below, which aren't published."
  - **The body:** the story page's grid.
    - **On the left,** "Stories" with "8 · 30 min" dim beside it, then one row per story: the number, the poster at 192 × 108 with its length, the title and two lines of description. Each row is one link, as My stories' rows are.
    - **The owner's rows** add a grip to drag by, a badge only where a story is narrower than the series ("Private", "Link only", "In review"), and More: Move up, Move down, Remove from series, which is the keyboard's way to reorder. The list ends with "Add stories", a dialog of the person's stories that aren't in a series, newest first, paged, with checkboxes.
    - **On the right,** "Sources across the series", only if there are any.
  - **On a phone,** the head stacks and the row's poster is 120 × 68.
- **A story's page, in a series:**
  - **The eyebrow** over the title, `.in-series`: the series' title in ink (a link) and "3 of 8" dim. It is shown only when the viewer may see the series.
  - **The series panel,** first in the right-hand column, above Sources:
    - a surface card headed by the series' title (a link) with "8 stories · 30 min", and previous and next as 32 px outlined icon buttons, labeled with the stories they lead to and disabled at the ends;
    - its rows: the number (a level icon for the current story), the poster at 104 × 58 with its length, and the title in two lines. The current row is tinted `--vm-cue-soft`, with `aria-current`.
    - Up to 8 stories show whole. Longer series show a window, one story before and four after, with "All 23 stories". On a phone the panel comes after the actions, with one before and two after.
  - **At the end** the player shows "Up next" over the blurred last frame: the next poster with its length, "Up next · 4 of 8", the title, Play next (primary) and Replay. The last story shows only Replay, as now.
    - The page tells the frame what is next through the relay (`up-next`), and the frame asks the page to go (`next`).
    - The page goes to `/story/<next>?play`, which starts playing if the browser allows sound after that press, or rests on its Play button.
- **The gallery:**
  - **A series' card:** the story card, with the cover's plates rising into the row gap so posters stay aligned, the count badge in place of the length, the title and description, and "Series · Computing · 30 min".
  - It links to the series page. Profiles (`/@handle`) fold the same way.
- **The home page's featured row:** `FEATURED` may name a series page. The `featured` script reads its card and poster as it does a story's.
- **My stories:**
  - **Two tabs,** Stories and Series (`/mine`, `/mine/series`), in the segmented chips.
  - **A story's row:** a story in a series adds "How VizMode works · 3 of 8" to its particulars. Its More gains "Add to series…", or "Move to another series…" and "Remove from series".
  - **The dialog:** "Add to a series" lists the person's series (cover, title, "2 stories · Published") and "New series", named in place, with one line: "<title> goes at the end. A story is in one series at a time."
  - **The Series tab:** a list of the person's series, each with its cover and plates, title, description, "8 stories · Made …" and a status badge. New series sits at the top. The empty state reads "No series yet. A series is stories meant to be watched in order. Make one here, or ask your AI to put the stories it makes in a series."
- **The series' Share sheet:** the story sheet's shape.
  - **The link:** the link and Copy link, the "Anyone with the link" switch, and Stop sharing.
  - **Private stories:** when some are private, a line says so, "2 of its stories are private, so people with the link won't see them.", with "Share them too".
  - **Publish to the gallery:** its checklist, its stories as publishing treats them, and one license and credit for those it submits; the series page itself claims no license. A work account has no Publish row.
- **Edit details:** the title (up to 80 characters), the description (up to 400), the category, and the cover chosen from the stories' posters.
- **The share card:** `/series/<page>/card.png`, the story card's design. The cover is framed with its plates and the play button, and "Series · 8 stories · 30 min" stands where the category does. It is drawn lazily, stamped by design, title, count, length and the cover's poster stamp. og:type is `website`. There is no oEmbed or embed for a series yet.

### The MCP surface

Decided after review (2026-12-08). The first draft had no tool, but `story.series` alone works within one conversation and breaks across them: asked next week to "add an episode on hooks to my Claude Code series", the AI couldn't find the series, see its stories, or open the latest to match it. So the AI gets one small tool, and keeps `story.series` for the common case.

- **`story.series` on scene_beat:** a string, or `{"title", "description"}`, or null to take the story out. It joins the end of the series, which is made the first time its title is named. Its description stays within budget.
- **`scene_series` (new, read-only):** with no arguments, the person's series (title, story count, visibility); with `"series"`, that series' stories in order, each with its title and the name scene_open takes.
- **`scene_series_change` (new):** a series' `title` and `description`, its `order` (story names), and `add` or `remove` of the current story. Reading and changing are two tools because the Connectors Directory rejects a tool that does both (notebooks/hosting.md, 2026-12-10). Neither shares, publishes or changes a cover: those stay with the person on the site, as publishing a story does.
- **When the AI makes one (discretion, within limits):**
  - It starts a series on its own only when the stories are plainly parts of one sequence: the user asked for lessons, chapters or parts, or keeps asking for the next one on the same subject. Never because two stories share a topic.
  - It tells the user in one sentence when it does ("I've put these in a private series, 'Claude Code internals'; rename or remove it anytime").
  - Series start private. The AI never shares, publishes or reorders one unasked.
    These go in the manual and the tool descriptions, measured with test sessions as the category was.
- **The readout** gains `series: <title>, 3 of 8 (private)`. A story in no series gets no line and no nudge, unlike the category.
- **`library` on scene_new:** names of components and modules in the story this conversation is on, copied into the new story with whatever they import, as a fork copies them. Its description: "Names of components and modules in the story this conversation is on to copy into the new one, with what they import, so a story that follows reuses them instead of writing them again." Its answer names what came: "ok: a new, empty story, with 2 components from 20261208-…: Seq, Lane." An unknown name is an error that lists the story's own names. Locally it needs no `trust`: the code is the user's own story's.
- **The model-text rules:** both descriptions name no topic and fit `DESCRIPTION_BUDGET`.

### First, and later

1. **`scene_new` `library`:** small and independent; closes #163's second half. It can ship first.
2. **The series, for "How VizMode works":**
   - the studio aspect, PublicDomain's rows, review of a series, and `review series create|order|show|delete`;
   - the series page, a story's eyebrow, panel and Up next, the share card;
   - the gallery's series cards and folding, profiles, featured.
   - Verified by e2e on the local stack: visibility at each state, numbering without gaps, unpublishing and deletion, a folded snapshot, the 404s. Then screenshots to the user at phone and desktop width, in both themes.
3. **The person's own series on the site:** My stories' Series tab and dialog, the owner's series page (reorder, add, remove, Edit details), and its Share sheet with Publish. This serves the book reports.
4. **The AI's side:** `story.series`, `scene_series` and `scene_series_change`, readouts naming a story's series, and the discretion rules above, measured with test sessions as the category was: does Claude group only what was meant to go together, and say so when it does?

**Settled at review:** a series holds its author's own stories (to include someone else's, copy it first; mixing others' stories is a later step, if wanted). One series per story. On a phone, no extra "Next" line above the title: the panel and the Up next card are enough.

**Deferred:**

- watched marks and "Continue" (first in the browser's own storage, then for signed-in viewers);
- continuing to the next story in place, without a page load;
- a series as one downloadable web page, with chapters by story;
- an embed and oEmbed for a series;
- series in search results;
- newest-first ("episodic") order;
- the in-chat view showing a story's series;
- series on the local `view` pages;
- forking a whole series;
- a Series shelf;
- playlists of anyone's stories.

**Checks that would change this:**

- **Folding:** does it bury strong stories? If plays of series' stories fall after folding, show series on a shelf instead.
- **Play next:** does `?play` start with sound in Chrome and Safari after the press? If not, continuing in place moves up from deferred.
- **The AI:** does Claude over-group stories, unasked? If it does, the description asks for the user's word first.

## Editing a story through change sets

**Why.** On 2026-12-11 the decision of 2026-12-07 against inserting beats was reversed. A story is a document its author refines: they insert, remove and reorder beats, and fix a string of them consistently. The reason against it, seamlessness, is something the model can keep once it is shown the joins (Seams, below). The surface stays one interface, never a tool per operation, because every tool and every mode is one more choice the model must get right. The tool review of that day (notebooks/authoring.md, 2026-12-11) found scene_beat had grown about thirteen modes keyed by combinations of fields, and that a whole class of edits was impossible: changes that hold only together, such as handing a node from a later beat to a new opening.

**Decisions:**

- **scene_beat is the one way to change the story's beats, and its unit is a change set:** one operation, or several in `"beats": [...]`. The set is checked against the story as it stood before the call and committed whole or not at all. Every beat after the earliest change is checked again over what the change leaves before it.
  - The operations: append `{…beat}`; insert `{"before": "chip", …beat}`; replace `{"replace": "fetch", …beat}` or with `"edits"`; remove `{"remove": "adc"}`; move `{"move": "stack", "before": "fetch"}`, or without `"before"` to the end; story fields alone `{"story": {…}}`; and `{"undo": true}`, alone.
  - Ids in a call mean the story as it stood before it, as step numbers in edits do. A position is the slot before a beat as it stood, so a beat inserted before one the call removes or moves takes its place, and several sent before one id keep the list's order.
  - Refusals name the operation (`beats[1] ("replace": "chip")`), the beats involved and the fix, with the exact shape where it is plain: the step to take out or replace whole (quoted when under 600 characters), a set turned into an add, a scene's carry.
- **Beats are named by slugs the model gives**, as nodes are: `{"id": "fetch", …}`. A beat given none takes the next `bN`, so stories committed before keep `b1`…`bN`, and habits keep working. A slug is lowercase letters, digits and hyphens, at most 32 characters, unique among the story's beats, and fixed once given. A removed beat frees its name: undo takes changes back last first, so no two beats ever hold one name at once. The order of the story is the order of the record's beats, apart from their names; chapters are numbered by position for people.
- **Seams.** A structural change's answer quotes each join it makes, the last line before and the first after, so the model reads the story as a listener hears it, and fixes an opening that assumes nothing came before in the next change set. This is the answer to 2026-12-07's reason (seamlessness): the joins are shown, never hidden.
- **Undo** takes back the latest committed change set, one a call, as far back as the story goes, with no cap. Each change keeps what it displaced (the order before it, every entry it replaced, removed or re-versioned, whole, with its audio, and the story's fields it changed), so nothing the user has is lost, and scene_beat stays read-only by the directory's rule. An undo is not itself undoable; redoing is sending the change again. A beat brought back takes a new commit time, so nothing a viewer did with a later beat of the same name is put on it. Undo voices nothing.
- **Drafts are pending change sets:** `"draft": true` on any set; `{"draft": id, "edits": […]}` applies text edits to the draft's change set as to one beat, each to the operation that holds its text, or the list is sent again; `{"commit": id}` commits it whole, checked again over the story as it now is. scene_frame and scene_film draw a draft by its id, so the draft-only picture keys (`sweep`, `at`, `parts`, `large`, `region`) left scene_beat; scene_frame's `at` takes a list of words for a sheet.
- **Story fields alone** set the title, poster and the rest without committing any beat again, so nothing replays in a reply's view. A poster whose beat is removed is forgotten with it, and undo brings it back.
- **Components:** a component the story has may be used before its first use; it comes in with that beat as it came in at its first use, with a note, and the beats after draw as before. `"from"` is gone: a library change holds from the beat it is sent with, so a replace of the first use reaches back there, and several first uses go in one set.
- **Removed from the surface:** `scene_remove_beat` (now `{"remove"}`, any beat, undoable), `scene_reset` (scene_new starts a new story and keeps this one; nothing needed reset that scene_new does not give, and the CLI keeps `vizmode reset` for development), `"from"`, the draft-only picture keys, and scene_series_change's add and remove (`"story": {"series"}`, alone or with a beat, is the one way to join or leave a series).
- **Narration:** moved and kept beats keep their entries and audio; replaced beats keep the audio of every line that reads the same; inserted beats are new beats. A structural change is sent alone, never beside other scene_beat calls in a batch, since calls of one batch may run in any order (#185, #186).

- **Undo history is never capped:** no limit silently loses the user's history. A change set keeps about the size of the beats it displaced (notebooks/authoring.md has the 6502's numbers).

**Checks that would change this:** models that misread positions as the story after earlier operations (then the refusals say so, and the manual's example changes).

## Anatomy for patient explainers

**Why:** doctors want to make patient explainers with VizMode, from Microsoft 365 Copilot among others, shared by private link and gathered into series of their own. They need anatomy that is beautiful, accurate and easy for an agent to use: "every body part", labelable part by part.

**Decided: VizMode draws its own anatomy, derived from open 3D models,** not imported illustration (notebooks/anatomy.md has the survey and the prototype).

- **The source:** BodyParts3D (DBCLS), CC BY 4.0 since 2025: a whole adult body as about 2,200 named meshes, each with its FMA concept. The Human Reference Atlas (CC BY 4.0) for tissue-scale units (nephron, alveolus, liver lobule) where it has them. Neither is ShareAlike or NonCommercial, so a story that uses them keeps whatever license its author chooses.
- **Rejected, Servier Medical Art** (CC BY 4.0, the best-looking open art): PowerPoint shapes with no part names and colors fixed for a white page. Every part would have to be split and named by hand, and its shading reads wrong on the dark theme. It stays a reference for what good patient illustration looks like.
- **Rejected, Wikimedia's diagrams:** a patchwork of styles and licenses, many ShareAlike.
- **How a figure is made:** a script in the repo projects a figure's meshes from a standard view into one depth-tested image, traces each structure's visible region into smooth paths, and bands the surface's light (from the depth image's slope) into shadow and light paths per part. The output, paths and names, is checked in; the meshes stay outside the repo.
- **How it draws:** an `Anatomy` component in the house style: each part a tint, its shadow and light bands, and an outline in one hue, restated for the light theme as a Box is. Parts are addressed as `"node.part"`, so Callouts, focus, pulse and the rest work on them unchanged. Highlight, dim, hide and label by part key; plain-English names for patients, the FMA term kept beside each.
- **Credit:** the figures sit in a folder of their own with a NOTICE (CC BY 4.0, BodyParts3D © DBCLS); a story that uses one carries the credit line in its sources and in its exports, by the figure, never by the author's hand.
- **Size:** figures load as chunks, as fonts and MathJax do, so a story that uses none loads none.

**Sequence, each step checked in both themes before the next:**

1. The pipeline in the repo, and the heart: front view, then a cutaway with chambers and valves.
2. The component, its part keys, labels and credit, with a guide section an agent reads first.
3. The figures doctors ask for most, by system: heart and vessels, lungs, kidneys and urinary tract, digestive tract and liver, brain and spine, skeleton and joints (knee, hip, shoulder), eye and ear, female and male reproductive organs, skin.
4. Motion and procedures where a figure alone can't say it (a valve opening, a stent expanding, plaque growing), drawn on the figures' parts.

**Not now:** female anatomy beyond the reproductive organs (BodyParts3D is a male body), children, and other languages' lay terms.

## The encyclopedia of visuals: a standing program

**The aim (2026-12-13):** in the limit, an encyclopedia of visuals to match the encyclopedias of knowledge: thousands of AI-made, agent-vetted assets, 2D and 3D, each with structure and layers, so a story points at a part by name, highlights it, hides it and animates it procedurally. Claude can be asked to explain anything, so what it can draw by name has to cover what an encyclopedia covers. A library of two or three animals leaves nearly every subject drawn from scratch or not at all; one of two or three thousand, each excellent, would not. Its accuracy is best effort, never vouched for.

**A standing program (2026-12-14):** systematic and long-running, not a rush and not on demand: every bone, full skeletons, every body system, and VizMode architected to hold encyclopedia numbers of assets efficiently. Earlier text here said "not to be built now", which made the program a someday, and the #228 triage then narrowed anatomy to what one story asked for. Neither holds: coverage set by requests mirrors whichever stories came first, and an asset has to exist before the story that needs it is written. So the library's coverage is set by this program, never by which stories happened to ask. It runs alongside other work, at its own pace, and never stops for lack of a story that needs it.

**How it fits the rules above:** the standard components stay forms ("What belongs in the standard library"). Subjects become _assets_, data that a form draws by name: Anatomy draws figures; the rigs would draw species, an articulated whale as a parameterization of a body plan, not a component. That is the second tier the anatomy figures already are.

**What already scales:**

- parts keyed by stable names, and anchors, so "heart.aorta" or "whale.fluke" is pointed at, labeled, focused and pulsed with no new tool;
- forms that take data, rather than a component per subject;
- assets loaded only when a story draws them, as chunks (fonts, MathJax, figures);
- the guides' search, so a model reads what it needs rather than a list;
- a story pinned to the library version it was made with.

**What would not scale, and would have to change first:**

- **Assets ride the build today.** The figure index is compiled into scene (atlas-index.ts) and every figure is a chunk in the viewer's manifest. Thousands need an asset store instead: immutable, content-addressed objects in R2, an index in D1 (no Durable Object in the read path), and every host fetching by name and version.
- **Discovery is by listing.** The anatomy guide lists every figure and part. At scale a model searches instead: a few candidates for "a horse, side view, walking", each with its parts, params, views and a thumbnail.
- **Identity across versions.** A committed story must keep drawing the asset it was made with, so an asset's versions are kept and a story names the one it used, as it does a library version.
- **One contract for every asset:** name, kind (figure, rig, model), parts with keys and lay names, landmarks, params (pose, articulation, pathology), views, sources with license and credit, provenance (made by, checked by, when), and standing.
- **Credit per asset and per source.** Already true with two anatomy sources, BodyParts3D and the Human Reference Atlas.
- **Vetting as a pipeline, not a person:** agents make, other agents check (both themes, a clean lint, names against the sources, motion filmed), and the result is recorded on the asset.
- **Rigs that share a vocabulary** within a body plan, so a walk cycle, a breath or a turn of the head transfers across species.
- **3D kept with 3D.** Where an asset has a 3D source, it keeps it, so new views and cutaways can be made later, and 3D drawing can grow into it.

**The sequence, each step checked in both themes and by its own measurements before the next:**

1. **The asset contract and store.** Measure first: what the 13 figures weigh, what a figure's chunk costs a story's load, what an index of 10,000 entries costs the model to search. Then the contract above, assets as immutable, content-addressed objects in R2 with the index in D1 (no Durable Object in the read path), fetched by name and version by every host, local included, and anatomy moved onto it as the first family, with stories already made drawing exactly as before.
2. **Search, not listing.** scene_library and the anatomy guide answer a query with a few candidates, each with its parts, views and a thumbnail, so the manual and guides stay the same size whatever the library holds.
3. **The full skeleton,** every bone BodyParts3D names, front and side, left and right from their own meshes, each bone also as a part of whole-skeleton figures (full body, skull, spine, hand, foot, thorax, pelvis), made by the existing pipeline from specs generated over BodyParts3D's own part-of tree, and vetted by agents: both themes, a clean lint, names against FMA, laterality checked against the meshes.
4. **Every body system in turn,** PLAN's anatomy order: heart and vessels, lungs, kidneys and urinary tract, digestive tract and liver, brain and spine, eye and ear, reproductive organs, muscles (BodyParts3D's left muscles are mirrors of the right, so muscles are drawn one side and stated so), skin. The Human Reference Atlas where it holds what BodyParts3D lacks (cartilage, menisci, tissue-scale units), as figures of its own.
5. **Then a second family** (body-plan rigs) made by a fleet of agents on the same contract.

**Step 5, derived 2026-12-14.** The rigs' family is species as data, never as components: the standard set keeps its body plans as forms (Quadruped, Avian, Biped, Person, and the generic Rig), and a species is an asset holding the build a body plan draws, as a figure is the drawing Anatomy draws. A story names `"asset": "red_fox"` on its body plan's node, pins the version as it pins a figure (`ctx.asset`, `assetOf`), and may still override any prop the build sets, so a story's own fox can differ from the encyclopedia's.

- **5a, the contract and its first species.** Family `rig`, kind `species`. The body is `{ "plan": <the component>, "build": <its props> }`, checked against that component's own schema. Parts are the plan's keyed parts (head, ear, tail, legs, wings), so Callouts point at them by key. Each species names its plain name, its scientific name and its taxon (an NCBI Taxonomy or GBIF id) in `terms`, and search indexes the taxon's ranks ("mammal", "carnivore", "canid") as it indexes FMA's classes. The retired Dog and Rodent become the first species; their aliases keep drawing.
- **5b, the body plans the encyclopedia needs.** A body plan joins only by the breadth rule, by the plans the species list asks for: fish, a limbless serpent, a six-legged insect, an eight-legged arachnid, a sprawling reptile and a cetacean are the likely ones. Each is a form on the generic Rig, with its own keyed parts, moods and gaits, as Quadruped has.
- **5c, the fleet.** Agents author species by taxon group, each from documented proportions and coloring (a field guide's measurements, cited), each vetted as a figure is: both themes, at story sizes, in its poses and moods, against its sources, with the lint clean. Coverage is set by the program, toward thousands, and a species never ships unvetted.
- **6, plants, once the animal plans are drawn.** A plant is the same kind of subject as an animal: a species is data drawn by a form. The forms are growth forms (a tree, a shrub, a herb, a grass, a vine, a succulent, a fern, a moss), composed of the organs every plant shares: root, stem, leaf, flower, fruit and seed. As with the animal plans, a form joins only when the species list needs it, and a species is measured and cited. Its motion is a plant's own, as counts that rest on whole numbers: growth from seed, a leaf turning to the light, a flower opening and closing, a stem swaying in the wind, a deciduous tree's year. Its sections teach what a plant is: a leaf's cross-section (cuticle, palisade, spongy layer, stomata), a stem's vascular bundles (xylem and phloem), a root tip, a flower's parts, a seed. The cell is a form of its own (step 7); photosynthesis is a diagram.
- **7, cells, 2026-12-17.** A cell is neither a figure nor a body plan: it is an envelope with organelles in it, and its architecture (round, walled, rod, budding, ciliate, amoeboid, a red blood cell's disk, a neuron's) is the form, and so is a synapse, the place two cells meet. What an outline and its organelles no longer say is a component of its own: a muscle fiber, which is a lattice of filaments, and an epithelium, which is what joins its cells. Which organelles it holds, how many, how large and in what colors are data, checked against the form's schema as a species is. A cell of many-celled life is no species, so cells are a kind of their own, `cell`, in the `rig` family; a single-celled organism keeps its taxon beside it. Organelles carry Gene Ontology ids, and search knows them as organelles by its classes. What a species' drawing can do is searched as what it is: each body plan names its motions once, and a species has those that change its drawing. A new kind of cell joins as data on a form, and a form joins when a kind's architecture needs it. A virus is not a cell and is not drawn by this form: it is a genome in a shell, with a component and a kind of its own, `virus`, whose forms are how that shell is built, and one state that takes it through the cell it infects. What is too small to be an organelle is drawn at its own scale, by a component for each structure: a membrane, with a count for each way across it; DNA and a ribosome, drawn from a sequence, with the second strand, the copies, the RNA and the protein all worked out from its letters; DNA copied in a tube, where how long each copy is follows from what it was copied from; how DNA is packed, one count through eight views, each to its own scale; the end of a chromosome, where what is lost at a division and what is added after are both worked out from the letters; one stretch of chromatin, closed and then opened and read; a virus that is a helix of one protein round its RNA, a fourth form beside the other three, and one like a bullet, its envelope round a coil, a fifth; a cell that feeds itself by light and also takes in food, and is neither plant nor animal; an antibody; the response that makes it, one count from a first meeting to a second; and the body's other answer, a killer T cell among the cells of a tissue, one count from a cell it passes by to the one it kills and on; and photosynthesis, in a leaf and in one of its chloroplasts, one count that follows the same atoms through both. A parasite that lives in another cell is drawn with that cell, by a component of its own, as malaria's is in a red cell. A virus's life in its cell is as long as that life has steps: "infect" ends at 4, or at 7 for a phage that joins its cell's DNA and waits. A feather and a gill are no species' own either, and each has its kind, `feather` and `gill`. A water bear is an animal with its taxon, on a plan of its own, for it has eight legs and no joints.

Each step is tracked as a GitHub issue under the program, and STATUS.md says where the program stands.

## What this will not build (for now)

- multi-user rooms;
- WebGL;
- a full lint suite beyond overlap, off-camera and minimum text size;
- a branching UI (`scene_branch` exists as a tool only);
- auth beyond what the hosted demo needs;
- `image`/`frame` primitives beyond static bitmaps, until a demo needs them;
- semantic zoom beyond a per-component `lod` hook, until the pipeline explainer shows what it needs.
