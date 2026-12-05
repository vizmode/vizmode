# Status

**Phase: building.** The user approved the plan on 2026-12-05.

- Steps 1 (workspace scaffold) and 2 (the `scene` evaluator) are done and committed. The evaluator is pure and synchronous, with 30 tests green. See `notebooks/scene.md`.
- Next: the beat model (a script of narration lines and timed changes, folded over the scene), then `core` (step 3).

## Established

The evidence for each point is in `notebooks/foundations.md`.

- **Voice.** The default is Elise (`EST9Ui6982FZPSi7gCHi`) on `eleven_v4_turbo`, the user's choice.
- **Narration.** ElevenLabs `stream/with-timestamps` returns a whole 6–7 s line, with absolute character timings, in 0.46 s (Flash v2.5) to 1.0 s (v4 Turbo). The voice's pace is about 2.9 words a second.
- **Math.** MathJax 4 in Node renders TeX to pure SVG paths with keyed terms in 2–9 ms, and resvg rasterizes the result. The evaluator can therefore be isomorphic and needs no headless browser.
- **Cloudflare.** Its Worker Loader (Dynamic Workers) runs component code loaded at runtime.
- **MCP Apps.** Claude creates a new view per tool call and offers only inline and fullscreen. Its sandbox CSP has no `unsafe-eval`. Claude Code does not render MCP Apps.

## Open

- **Claude Desktop.** Unknown whether a framed `http://localhost` and `ws://localhost` are allowed (plan step 7).
- **Authoring.** Unknown whether Claude can write good beats in the substrate (plan step 4, the gate).

## In flight

Nothing.

## Tree

The record is committed on `main`, as the repository's root commit. The repository has no remote yet.
