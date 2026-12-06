# vizmode-mcp

The hosted VizMode service, run locally: an MCP endpoint that Claude Code and other MCP clients reach over Streamable HTTP, the viewer page, and the Durable Objects that keep explainers. It wraps the same core as the local server: core's `Session` and its tools, unchanged, over a host made of Cloudflare's parts. It is a protected resource of [vizmode-auth](../auth/README.md): every request to `/mcp` carries a token issued for it, and every explainer is the signed-in person's. Nothing here is deployed.

## Run it

You need the workspace installed (`pnpm install` at the root). Then one command builds the viewer and the isolates and starts both Workers, each under its own `wrangler dev` (`scripts/dev.ts`):

```sh
pnpm --filter @vizmode/mcp dev
```

vizmode-mcp listens on `http://localhost:8787` and vizmode-auth on `http://localhost:8788`; `VIZMODE_MCP_PORT` and `VIZMODE_AUTH_PORT` move them. The first run makes `packages/auth/.dev.vars` with fresh keys. Sign-in goes through the stand-in provider, which signs in as whatever email you type (vizmode-auth's README). Use Chrome or Firefox: sign-in's cookies are `__Host-` cookies, which those keep on `http://localhost` and Safari does not.

Register it with Claude Code, from any directory, and sign in:

```sh
claude mcp add --transport http vizmode-local http://localhost:8787/mcp
claude mcp login vizmode-local
```

Claude Code opens the authorization page; sign in through the stand-in and allow it. Then ask Claude to explain something with VizMode. The server cannot open a browser window as the local one does, so open `http://localhost:8787/` yourself: it signs you in (the same stand-in account), goes to your latest explainer, and plays each beat as Claude commits it. Each explainer's page is `/s/<name>`, the name every scene readout begins with.

For narration, put an ElevenLabs key in `packages/mcp/.dev.vars`, which git ignores:

```sh
echo "ELEVENLABS_API_KEY=$ELEVENLABS_API_KEY" > packages/mcp/.dev.vars
```

The key stays in the Worker: viewers fetch only the audio it made. Without one, scenes play with captions and no voice, never a browser's.

Local state (explainers, narration, pictures) lives under `.wrangler/state` in this package; delete it to start over.

## What runs where

- **The Worker** (`src/service.ts`) answers `/mcp` and the viewer's page and API, and passes each request to the Durable Object it concerns. `/mcp` is a protected resource on workers-oauth-provider's `OAuthResourceServer`: an unauthenticated request gets a `401` pointing at `/.well-known/oauth-protected-resource/mcp`, and a token is checked by vizmode-auth, over the `AUTH` service binding, for this resource and no other. The viewer's pages sign in through vizmode-auth too (`src/viewer/viewer-signin.ts`), and show only the person's own explainers. Static assets (the viewer's code and fonts) are served from `dist/public`.
- **StoryDomain** (`src/story/`), one per explainer, holds core's `Session`: the record in SQLite, narration audio and pictures in R2, viewers on hibernating WebSockets, speech from ElevenLabs, and the MCP tools. It evaluates nothing itself and never loads MathJax: it folds beats with libraries made from manifests and sends every check, readout and picture to its engine isolate.
- **StudioDomain** (`src/studio/`), one per person, lists their explainers, keeps their viewer settings, and knows which explainer each of their MCP conversations is working on.
- **Engine isolates** (`src/engine/`), Dynamic Workers loaded through the Worker Loader with no network: one per story's set of library versions, holding the evaluator, fonts and MathJax; a resvg rasterizer, replaced past 64 MB of WebAssembly memory; and a Sucrase compiler.

## Conversations and explainers

Every tool here takes a `session` argument: the name of the explainer the call is for, which every readout begins with. A call that names one of the person's explainers goes to it. This is how the 2026 protocol, which Claude Code speaks, carries state across calls: it has no sessions, so the server mints a handle and the model passes it back. Neither the token nor the protocol could tell two conversations apart: one grant serves every conversation of a client, and Claude Code sends no conversation id.

A call that names none goes to the conversation's explainer when the client has an MCP session (the 2025 protocol, whose `initialize` gets a session id from this Worker), and otherwise starts a new explainer: it is a conversation's first call, and its answer names the explainer for the calls after it. So two Claude Code conversations at once each keep their own. `scene_open` checks a name is the person's, and moves a 2025 conversation to it.

## Tests and measurements

- `pnpm test` at the root runs `test/worker.test.ts`, which drives this Worker and vizmode-auth together in workerd through wrangler's test harness, signing in with the MCP SDK's OAuth support through the stand-in, with a guard that fails any test that reaches the network. It needs `pnpm build` first.
- `pnpm harness` runs `wrangler.harness.jsonc`, the isolates alone over plain HTTP, for the scripts:
  - `node scripts/parity.ts`: every committed beat on disk, from copies of `~/.vizmode`, checked and drawn the local way and the hosted way, which must match exactly;
  - `node scripts/measure.ts`: the isolates' sizes, cold starts, memory and job times;
  - `node scripts/memory.ts`: the service's own isolate after load and after a beat, beside its engine isolate (needs `pnpm dev` too).
- `node scripts/drive.ts` drives a running `pnpm dev` as Claude Code would, signing in through the stand-in with the MCP SDK's OAuth support, and writes the pictures it is sent to a folder.
