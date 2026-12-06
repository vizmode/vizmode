# vizmode-mcp

The hosted VizMode service, run locally: an MCP endpoint that Claude Code and other MCP clients reach over Streamable HTTP, the viewer page, and the Durable Objects that keep explainers. It wraps the same core as the local server: core's `Session` and its tools, unchanged, over a host made of Cloudflare's parts. It has no sign-in yet, so it serves one local person, and nothing here is deployed.

## Run it

You need the workspace installed (`pnpm install` at the root). Then one command builds the viewer and the isolates and starts the Worker under `wrangler dev`:

```sh
pnpm --filter @vizmode/mcp dev
```

It listens on `http://localhost:8787`. Register it with Claude Code, from any directory:

```sh
claude mcp add --transport http vizmode-local http://localhost:8787/mcp
```

Then ask Claude to explain something with VizMode. The server cannot open a browser window as the local one does, so open `http://localhost:8787/` yourself: it goes to the latest explainer, and plays each beat as Claude commits it. Each explainer's page is `/s/<name>`, the name every scene readout begins with.

For narration, put an ElevenLabs key in `packages/mcp/.dev.vars`, which git ignores:

```sh
echo "ELEVENLABS_API_KEY=$ELEVENLABS_API_KEY" > packages/mcp/.dev.vars
```

The key stays in the Worker: viewers fetch only the audio it made. Without one, scenes play with captions and no voice, never a browser's.

Local state (explainers, narration, pictures) lives under `.wrangler/state` in this package; delete it to start over.

## What runs where

- **The Worker** (`src/service.ts`) answers `/mcp` and the viewer's page and API, and passes each request to the Durable Object it concerns. Static assets (the viewer's code and fonts) are served from `dist/public`.
- **StoryDomain** (`src/story/`), one per explainer, holds core's `Session`: the record in SQLite, narration audio and pictures in R2, viewers on hibernating WebSockets, speech from ElevenLabs, and the MCP tools. It evaluates nothing itself and never loads MathJax: it folds beats with libraries made from manifests and sends every check, readout and picture to its engine isolate.
- **StudioDomain** (`src/studio/`), one per person, lists their explainers, keeps their viewer settings, and knows which explainer each of their MCP conversations is working on.
- **Engine isolates** (`src/engine/`), Dynamic Workers loaded through the Worker Loader with no network: one per story's set of library versions, holding the evaluator, fonts and MathJax; a resvg rasterizer, replaced past 64 MB of WebAssembly memory; and a Sucrase compiler.

## Conversations and explainers

A client that speaks the 2025 MCP protocol gets an MCP session id when it initializes, and each session is a conversation with its own explainer. The 2026 protocol, which Claude Code speaks, has no sessions, so a person's requests without one are a single conversation that starts a new explainer whenever a client connects (`server/discover`), as the local server starts a new session when Claude Code starts it. `scene_open` moves a conversation to another of the person's explainers, by the name its readouts carry. Two Claude Code conversations at once share the latest explainer, until sign-in gives each a name of its own.

## Tests and measurements

- `pnpm test` at the root runs `test/worker.test.ts`, which drives the Worker in workerd through wrangler's test harness, with a guard that fails any test that reaches the network. It needs `pnpm build` first.
- `pnpm harness` runs `wrangler.harness.jsonc`, the isolates alone over plain HTTP, for the scripts:
  - `node scripts/parity.ts`: every committed beat on disk, from copies of `~/.vizmode`, checked and drawn the local way and the hosted way, which must match exactly;
  - `node scripts/measure.ts`: the isolates' sizes, cold starts, memory and job times;
  - `node scripts/memory.ts`: the service's own isolate after load and after a beat, beside its engine isolate (needs `pnpm dev` too).
- `node scripts/drive.ts` drives a running `pnpm dev` as Claude Code would, and writes the pictures it is sent to a folder.
