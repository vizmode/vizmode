# Status

**Phase: building.** The user approved the plan on 2026-12-05.

- **Done and committed: steps 1 to 4.**
  - The workspace.
  - The `scene` evaluator, the player (derived transitions, scheduling) and the morph.
  - `core`, and `host-local`'s Node pieces and CLI (`beat`, `check`, `frame`, `film`, `snapshot`, `library`, `reset`).
  - The authoring probe (step 4, the gate). **It passed:** 8 of 10 beats committed on the first try, with no coordinates. Its main finding was that validation let layout defects through. The fixes are committed; see `notebooks/authoring.md`.
- **In progress, uncommitted:** `packages/viewer` (step 5), the browser page that plays a session. It does not type-check yet.
- **Next:** finish the viewer, then the HTTP/WebSocket server and the stdio MCP server in `host-local` (step 6).

## Established

The evidence for each point is in `notebooks/foundations.md`.

- **Voice.** The default is Elise (`EST9Ui6982FZPSi7gCHi`) on `eleven_v4_turbo`, the user's choice.
- **Narration.** ElevenLabs `stream/with-timestamps` returns a whole 6–7 s line, with absolute character timings, in 0.46 s (Flash v2.5) to 1.0 s (v4 Turbo). The voice's pace is about 2.9 words a second.
- **Math.** MathJax 4 in Node renders TeX to pure SVG paths with keyed terms in 2–9 ms, and resvg rasterizes the result. The evaluator can therefore be isomorphic and needs no headless browser.
- **Cloudflare.** Its Worker Loader (Dynamic Workers) runs component code loaded at runtime.
- **MCP Apps.** Claude creates a new view per tool call and offers only inline and fullscreen. Its sandbox CSP has no `unsafe-eval`. Claude Code does not render MCP Apps.

## Open

- **Component render time.** A component can hang the server by looping forever in `render`. The load limit doesn't cover it (`notebooks/core.md`).

- **Claude Desktop.** Unknown whether a framed `http://localhost` and `ws://localhost` are allowed (plan step 7).
- **Authoring.** Unknown whether Claude can write good beats in the substrate (plan step 4, the gate).

## In flight

Nothing.

## Tree

The record is committed on `main`, as the repository's root commit. The repository has no remote yet.
