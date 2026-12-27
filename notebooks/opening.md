# VizMode — Handoff for Claude Code

This is the founding design brief, kept verbatim as the source of the project's intent. `PLAN.md` carries the current plan, and where the two differ the plan says why.

**VizMode** lets Claude communicate through a live, narrated, animated visual scene instead of walls of text. Claude builds and edits the scene turn by turn, and it renders in the browser inside the Claude conversation as an MCP App.

- Domain: `vizmode.ai` · GitHub org: `github.com/vizmode`
- **Runs locally first.** A local MCP server that connects to Claude Code or Claude Desktop and opens or updates a local browser window. This is the main way to develop, experiment and try VizMode.
- **Hosted second.** The Cloudflare deployment is a thin wrapper that hosts the same core. **Follow the existing Cloudflare patterns in this workspace** for it; this document doesn't prescribe them.
- Status: proof of concept. Optimize for a convincing end-to-end demo, not the final runtime.

---

## 1. Why this exists

AI output is overwhelmingly text, and reading it is the bottleneck. On a real project (a large machine-learning system: vision stack, 3D reconstruction, generative models, a neural renderer), Claude produced billions of output tokens. A large share of that was explanations, run monitoring and error reports that humans had to read to keep up and catch mistakes.

Animated explainers in the style of 3Blue1Brown (script → beats → audio-synced animation) already work far better for conveying complex systems. Today they're made as offline videos (Manim in Python, scripted, tens of minutes to produce). VizMode makes that a **native conversational medium**:

- **Communication first.** The point is less text. Interactivity is valuable but secondary.
- **Not a video.** A live scene in the browser that Claude edits turn by turn. Exporting video is a side feature.
- **General purpose.** Not a domain DSL and not an ML DSL. A _substrate_ on which Claude writes its own abstractions for whatever it's explaining (model architectures, economics, a proof, a codebase).

---

## 2. Core concepts

### 2.1 Three layers

```
Library   CODE   TypeScript components: props → primitives. Grows over a session; versioned.
Scene     DATA   Tree of nodes {id, component, props}. The current state.
Log       DATA   Ordered list of committed beats. Scene = fold(beats).
```

**State is data, code is a function.** No process stays alive between turns. Any scene can be rebuilt from the log plus the library version each beat was pinned to.

### 2.2 Beat

A _beat_ is the unit of change (roughly one turn, though the mapping doesn't matter). Claude submits:

1. **Library diff** (optional): new or changed component modules (TS source).
2. **Scene patch**: add, remove or update nodes and props.
3. **Timeline**: how to get from the old state to the new one, plus narration lines.

A beat is a **transaction**: validated in full, then committed atomically or rejected with errors. The viewer and the log never hold a broken state.

### 2.3 Primitives (small and closed)

The runtime only knows a small fixed set:

- `path` (fill, stroke, dash, markers)
- `text` and `math` (KaTeX or similar), **with every glyph or term addressable** by key so equations can morph term by term
- `image` / `frame` (bitmaps, video frames, data textures)
- `group` (transform, opacity, clip)
- `camera` (a node: position, zoom, rotation)
- `audio` (narration lines; handled by the scheduler, not drawn)

Everything else is a component built from these.

### 2.4 Components

```ts
interface Component<P> {
  name: string;
  props: Schema<P>; // zod-like; used for validation and error messages
  render(props: P, ctx: RenderCtx): Prim; // pure, deterministic
  anchors?(props: P, ctx: RenderCtx): Record<string, Point>; // ports for layout and arrows
  lod?(scale: number): "glyph" | "summary" | "detail"; // semantic zoom
}
```

- **Pure and deterministic.** No timers, no randomness without a seed, no network.
- **Stable child keys.** Every child primitive or subcomponent gets a key (`joint7`, `term3`, `row12`). Identity below the object level is what makes morphs meaningful.
- **Composable.** Components render other components. A domain language is just a library of components Claude writes for the problem at hand.

### 2.5 Props are expressions (reactivity)

A prop can be a literal or an expression referencing **params** or **other nodes**:

```ts
{ radius: $param("lr").mul(10), from: $node("solver").anchor("out") }
```

Change a param (from a beat or a user control) and everything that depends on it recomputes. This one rule gives reactivity, data binding and interactive controls.

### 2.6 Layout is relationships, not coordinates

Claude is bad at pixel coordinates. Layout is expressed as **constraint nodes** in the tree (`align`, `stack`, `inside`, `beside`, `flowsInto`, `sameScale`, `gap`), solved by a constraint solver (kiwi.js, a Cassowary implementation, is a fine start). Explicit coordinates are allowed but discouraged.

### 2.7 Transitions are derived by default

Moving from scene S(n) to S(n+1):

- Matched IDs and keys → **interpolate** props and geometry (path morphing, transform tweening, color).
- New → **enter** (default fade/draw-on). Removed → **exit**.
- The beat only specifies motion where the default is wrong: stagger, camera path, emphasis, ordering, easing.

### 2.8 Audio is the clock (semantic timing only)

**Beats never contain seconds.** Timing is expressed with semantic anchors:

```ts
t.say("l1", "Robust fitting closes the gap under occlusion.");
t.morph("ball", { during: line("l1") });
t.enter("gap", { at: line("l1").word("gap") });
t.camera({ focus: "gap" }, { after: line("l1") });
```

- Narration lines form a queue. Visual events attach to line start/end, a word inside a line, or other events (`after`, `with`).
- **Late binding.** Audio is generated last. The scheduler resolves anchors at runtime from the TTS engine's timing data as it streams in (ElevenLabs offers streaming with character-level timestamps; confirm the current endpoint). Start playing as soon as line 1's audio and timing arrive; schedule later lines as theirs arrive.
- **Without audio** (TTS unavailable, muted, or not yet arrived): estimate durations from text length and show captions.
- **Hard rule: never fall back to a browser or device speech voice** (`speechSynthesis` or similar). With no real TTS, it stays silent and shows captions.

### 2.9 Events (closing the loop)

Every user interaction (dragging a control, clicking a node, scrubbing, pausing, replaying a beat) is logged as an event. At the start of each beat Claude gets the events since its last beat. Patches made by the user use the same mechanism as Claude's.

---

## 3. What Claude sees and does each turn

**Reads** (via MCP tools):

- a **compact snapshot**: node IDs, components, key props, params, the library version. Never raw geometry;
- **events** since the last beat;
- optionally a **rendered frame** (PNG) of any state, to check its own work visually.

**Writes:** one beat (library diff + patch + timeline).

**Gets back:** `ok` with a beat id, or structured errors to fix and resubmit within the same turn.

The snapshot format matters a lot: it should be dense, stable, and easy for Claude to reason about. Iterate on it.

---

## 4. Validation and errors

Validate before commit, cheapest first:

1. **Compile** library diffs (esbuild or esbuild-wasm). Milliseconds.
2. **Validate the patch** against component prop schemas: unknown ids, wrong types, dangling `$node` references, narration anchors that point nowhere.
3. **Dry-run render** the new state off-screen: thrown exceptions, NaN or infinite geometry, unresolved constraints.
4. **Lint the layout:** overlapping labels, nodes off-camera, text below a minimum size, contrast.
5. **Self-check (optional):** return a frame of the end state so Claude can judge whether it shows what it meant.

**Errors are written for the model,** referencing node id, prop and beat line, never runtime stack internals:

```
node "gap": prop frames=(910,880) must be ascending
timeline: line("l3") referenced but never defined
```

**After commit:** if a component throws at runtime (for example a user drags a param into a bad range), that node **freezes at its last good frame** with a small marker. The rest keeps working, and the failure becomes an event Claude sees next turn.

**Versioning:** library versions are immutable. Beats pin their version, so replay is always exact. A fixed component is a new version that applies going forward, with an optional re-render.

**Retry limit:** after N failed attempts or T seconds, keep the last good scene and say in one sentence what the beat was meant to show.

Where the dry-run happens is an open choice (§8): headless browser on the server, or the connected viewer doing it and reporting back.

---

## 5. Architecture (proof of concept)

### 5.0 One core, two hosts

The system is a **host-agnostic core** plus thin **host adapters**. Local is the primary target. Cloudflare hosts the same core and must not fork its logic.

```
packages/
  runtime/     browser: reconciler, layout solver, interpolator, timeline/audio scheduler, renderer
  viewer/      browser app wrapping runtime; works as a plain web page AND as an MCP App view
  core/        host-agnostic: session (beat log, library versions, params, events),
               validation pipeline, snapshot format, MCP tool definitions + handlers
  host-local/  Node: MCP server (stdio), local HTTP + WebSocket server for the viewer,
               opens the browser, file-based persistence, Playwright for dry-run/frames
  host-cf/     Cloudflare wrapper: remote MCP endpoint, per-session stateful object,
               hosted viewer, Cloudflare storage/browser rendering, using existing patterns
```

`core` depends only on small interfaces that each host implements:

```ts
interface Host {
  store: SessionStore; // load/append beats, libraries, events
  transport: ViewerChannel; // push committed patches to viewers; receive events
  renderer: HeadlessRenderer; // dry-run + scene_frame PNGs (Playwright locally; CF browser rendering hosted)
  tts: TTSProvider; // ElevenLabs (key from env/config); null → captions only
  openViewer?(url: string): Promise<void>; // local only: open/focus a browser window
}
```

### 5.0.1 Local mode (primary)

- `npx vizmode` (or similar) starts a **stdio MCP server** plus a **local HTTP/WebSocket server** on localhost.
- **Claude Code:** no MCP App rendering, so the first `scene_beat` **opens a local browser window** at `http://localhost:<port>/s/<session>`. Later beats update that same window live over WebSocket; never open a new window per beat. If the window is closed, the next beat reopens it.
- **Claude Desktop:** the same server also advertises the `ui://vizmode/viewer` MCP App resource, so Desktop can render the viewer in the conversation. The local browser window stays available as an option, for example for a second monitor.
- Persistence: session logs on disk (such as `~/.vizmode/sessions/<id>/`) so sessions survive restarts and are easy to inspect and replay during development.
- Dev loop: the viewer and runtime hot-reload; `scene_frame` and dry-run use a local Playwright instance.

### 5.0.2 Hosted mode (Cloudflare)

- Same `core`, same `viewer`, same tool definitions. The adapter supplies remote MCP transport, per-session state (a Durable Object fits naturally), storage, hosted viewer pages, and headless rendering.
- Used as a remote connector in Claude (web, desktop, mobile), with the viewer as an MCP App, plus a shareable `vizmode.ai/s/<id>` page.
- **Use the established Cloudflare patterns** for everything platform-specific.

### 5.0.3 Shared flow

```
Claude ──MCP──▶ core tool handlers (scene_beat, scene_get, scene_frame, …)
                        │
                  Session (beat log, library versions, params, events)
                  validation pipeline → commit → TTS + timing
                        │  ViewerChannel (WebSocket locally; host-specific when hosted)
                        ▼
                  Viewer (local browser window | MCP App view | hosted page)
                  - runtime: reconciler, constraint solver, interpolator,
                    timeline/audio scheduler, renderer (SVG first; Canvas/WebGL later)
                  - loads library modules per version
                  - controls → param patches → events
```

Several viewers may be attached to one session (an MCP App view and a browser window, say). All receive the same committed patches.

### 5.1 MCP tools (initial)

| Tool                                         | Purpose                                                                                                          |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `scene_beat({library?, patch, timeline})`    | Validate and commit one beat. Returns `{ok, beatId}` or `{ok:false, errors[]}`. Opens or attaches the viewer UI. |
| `scene_get({since?})`                        | Compact snapshot + events since a beat.                                                                          |
| `scene_frame({beatId?, at?})`                | Rendered PNG of a state for self-checking.                                                                       |
| `scene_library({name?})`                     | List or read the current library components and their schemas.                                                   |
| `scene_reset()` / `scene_branch({fromBeat})` | Start over or branch from an earlier beat.                                                                       |
| `scene_export({format:"mp4"})`               | Later: deterministic headless playback of the log to video.                                                      |

The tool descriptions are a big part of the product: they teach Claude the substrate. Include a compact primer of the primitives, the prop-expression syntax, timeline anchors, and one complete example beat.

### 5.2 MCP Apps integration (Claude Desktop and hosted; verify early)

Local mode in Claude Code doesn't depend on any of this: the browser window is the viewer. These points matter for Claude Desktop and the hosted connector.

From Claude's MCP Apps docs:

- Display modes are `inline`, `fullscreen` and `pip`, declared via `appCapabilities.availableDisplayModes` and switched via `ui/request-display-mode`. In fullscreen the Claude composer stays visible, which is the "side by side" experience.
- External origins are blocked by default; declare them in `_meta.ui.csp` (`connectDomains`, `resourceDomains`).
- On mobile the app runs in a native WebView, not an iframe. Design from 320px wide; respect `hostContext.safeAreaInsets`.
- Use the host style variables for chrome; the scene can have its own visual identity.

**Unknowns to check first** (they shape the UX):

1. Does each `scene_beat` call render a **new** inline view, or can one long-lived view be reused? The design works either way: the single viewer holds a live connection to the session and receives patches no matter which tool call created it. Later calls can render small "beat committed" cards or nothing.
2. Does Claude actually support `pip`, or only inline and fullscreen?
3. Does fullscreen feel like a persistent companion view, or a modal the user keeps opening and closing? This is the main UX risk. Fallback: a standalone page at `vizmode.ai/s/<id>` linked to the same session.
4. Can the app load library modules at runtime (blob: or module imports) under the host CSP? If not, have the viewer evaluate component source in a Worker or a `new Function` sandbox, or bundle server-side per library version.
5. How can the viewer send events and context back to Claude: app-exposed tools, model-context updates, or both?

---

## 6. Proof-of-concept scope

**In:**

- Primitives: path, text, math (term-addressable), group, camera.
- Reconciler with identity matching, default interpolation, enter/exit.
- Expression props + params; one or two control types (slider, toggle) bound to params.
- Constraint layout with a handful of relations.
- Timeline with semantic anchors; ElevenLabs TTS with streamed timing; captions with no TTS.
- The validation pipeline, at least steps 1–3 plus model-friendly errors.
- MCP tools: `scene_beat`, `scene_get`, `scene_frame`, `scene_library`.
- **Local host:** stdio MCP + local browser window driven from Claude Code; MCP App view in Claude Desktop.
- **Cloudflare host:** a thin wrapper over the same core, with the viewer as an MCP App in Claude, fullscreen.
- Beat log with scrub-back.

**Out (for now):** video export, multi-user rooms, WebGL rendering, a full lint suite, branching UI, auth beyond what's needed for the demo.

### Milestones

1. **Runtime alone (no Claude):** hand-written beats animate correctly in a local page: identity morphs, enter/exit, layout, params.
2. **Timeline + audio:** semantic anchors resolved against real ElevenLabs timing; captions fallback.
3. **Core + local host:** session, validation and commit in `core`; `host-local` pushes patches over WebSocket to a live browser window.
4. **Local MCP:** Claude Code drives it over stdio; the first beat opens the browser window and later beats update it. This becomes the main dev and experimentation loop from here on.
5. **Claude Desktop:** the same local server renders as an MCP App view; verify the unknowns in §5.2.
6. **Closing the loop:** user controls → events → Claude reacts next beat; `scene_frame` self-check.
7. **Cloudflare host:** wrap the same core with `host-cf` using the established patterns; run as a remote connector in Claude.
8. **Demo polish:** the demo script below runs end to end without intervention, locally and hosted.

---

## 7. Demo script (target)

1. In Claude Code (browser window beside the terminal) or a Claude chat (MCP App, fullscreen): "Explain how gradient descent's learning rate causes divergence." Claude opens VizMode: a loss bowl, a ball, narration. The scene builds while the voice speaks.
2. The user drags the learning-rate slider past the cliff. Next turn, Claude remarks on what the user did ("you found the edge at 1.0…") and zooms into the update rule; the equation morphs term by term.
3. A harder, domain-specific explainer that builds its own component library across beats, such as a multi-stage pipeline (video → camera solve → pose → 3D trajectory → generative model → neural renderer), with semantic zoom into one stage.
4. Show the beat log: scrub back to beat 2, branch, re-explain differently.
5. (Stretch) Export the session as an MP4.

The contrast to show: the same explanation as Claude's usual multi-screen text answer, next to VizMode.

---

## 8. Open design questions

- **Where to dry-run:** headless browser via the host's `HeadlessRenderer` (Playwright locally, Cloudflare's equivalent hosted) vs. the connected viewer validating and acking (fast, but needs a viewer present). Keep this behind the interface so each host can choose.
- **Keeping hosts aligned:** a shared test suite of beats (golden snapshots and frames) that both hosts must pass, so the Cloudflare wrapper can't drift from local behavior.
- **Language for beats:** pure JSON patch + timeline (simple, safe) vs. a small TS script per beat that edits the scene (more expressive). Suggested: JSON for the PoC, with components carrying all the code.
- **Snapshot format:** how compact can it be while keeping enough for Claude to reason? Consider a path-like outline with props inlined.
- **Library growth:** per-session only, or a shared standard library (charts, tensors, graphs, timelines, code blocks) Claude starts from? A small standard library probably helps a lot on day one.
- **Semantic zoom API:** LOD per component vs. camera-driven decomposition.
- **Determinism for export:** fixed-step clock, seeded randomness, font loading.
- **Interruptions:** user input mid-beat. Default: finish the current transition at speed, then apply the next beat from the displayed state (retarget, never reset).

---

## 9. Principles to keep in view

- Less text. Every feature should reduce what the user has to read.
- Local first. Everything works with a local MCP server and a browser window; hosting is a wrapper, never a fork.
- The scene, not a video. Video is a byproduct.
- Claude writes meaning, the runtime does mechanics (layout, motion, timing, rendering).
- Identity is sacred: stable IDs and keys everywhere.
- Never show a broken state. Transactions, model-readable errors, freeze-on-error.
- Audio timing is semantic and late-bound. No hardcoded seconds.
- Never use a browser or device speech voice as a fallback.
