# Status

**Phase: building.** The user approved the plan on 2026-12-05.

- **Done and committed: steps 1 to 6.** The local loop works end to end:
  - `vizmode serve` is the stdio MCP server, with six tools, beside a local HTTP and WebSocket server;
  - the viewer plays each committed beat live, with real narration on the audio clock and captions;
  - the authoring probe (step 4) passed, and its findings are fixed.
- **Notebooks:** `scene.md`, `core.md`, `authoring.md`, `viewer.md`.
- **Next: step 7, Claude Desktop.** The MCP App shell framing the viewer, views pinned to turns, and measuring whether Desktop allows a framed `http://localhost`.
- **Also worth doing soon:**
  - a second authoring probe through real MCP in a fresh Claude Code session;
  - a time limit on component `render` calls.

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
