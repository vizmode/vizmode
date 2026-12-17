# VizMode

VizMode lets Claude explain things through a live, narrated, animated scene that it edits turn by turn over MCP. The scene renders in a local browser window beside Claude Code, as an MCP App in Claude Desktop and on the web, and on a hosted page. It is a proof of concept, and the aim is a convincing end-to-end demo.

## The project record

Read these first, in this order:

- `STATUS.md`: where things stand;
- `PLAN.md`: what is intended and why;
- `notebooks/`: the measurements and reasoning, one notebook per subject;
- `notebooks/opening.md`: the founding brief, verbatim but for two phrases. Where it and `PLAN.md` differ, the plan says why.
- GitHub Issues at github.com/vizmode/vizmode: the backlog. Small fixes are made directly, without an issue.

## Rules that are not negotiable

These come from the brief.

- Beats never contain seconds. Timing is semantic: a line, a word in a line, after, with. It is resolved late, against the real narration audio.
- Never use a browser or device speech voice (`speechSynthesis` or similar). With no TTS, the scene stays silent and shows captions.
- Never show a broken state. A beat commits whole or is rejected with errors written for the model, naming the node, the prop and the timeline line, never stack internals.
- Identity is sacred. Every node has a stable id and every primitive a stable key path, because transitions match on them.
- Local first. Hosting wraps the same core and never forks its logic.

## Conventions

The workspace uses:

- a pnpm workspace;
- strict TypeScript, with relative `.ts` imports that Node 26 runs directly;
- `node --test` for unit tests;
- oxlint (type-aware) and oxfmt.

Tests, benches and scripts make temporary folders only with `packages/host-local/test/temp.ts`, which removes them however the test or process ends. `pnpm test`, `pnpm test:file` and `pnpm e2e` run under `with-temp.ts`, which gives each run a temporary directory of its own and removes it at the end (#184).

A test's fake credential is never written in the shape of a real one (`rk_live_…`, `sk_live_…`, a provider's token prefix): GitHub's push protection refuses the push, and a scanner can't tell zeros from a key. Build it at run time instead, as `packages/auth/test/stripe.ts` does.

The Cloudflare host decomposes each Durable Object into aspects: one concern per directory, with its own types, storage, routes and operations.

The ElevenLabs key is `ELEVENLABS_API_KEY` in the environment. It is read on the server only and never sent to a viewer.

## Running it

```sh
pnpm install
pnpm build                 # the viewer bundle, needed by the server
pnpm check && pnpm lint && pnpm test
pnpm e2e                   # the live loop in a real browser; a fake voice, never ElevenLabs
```

- No test or e2e calls ElevenLabs or Anthropic, whatever keys are in the shell, and no bench but the story bench. The live e2e speaks through a fake voice on this computer (`host-local/e2e/fake-voice.ts`), strips the keys from every server it starts, and fails if anything reaches another computer (`offline.ts`). The hosted suites play recorded narration behind a network guard, and the reviewer runs as a fixture. A local host always states its voice (`localHost`'s `tts`); only `ttsFromEnv()` reads the key.
- The deliberate runs against real models are the review agent's eval, `pnpm --filter @vizmode/mcp review-eval`, and the story bench, `pnpm --filter @vizmode/bench bench` (notebooks/bench.md), whose authors write on an offline local server with no voice. Each spends money, and stops for `--yes`; `--dry-run` spends nothing. They take only a key given for the run in `ANTHROPIC_API_KEY`, never production's key, and no script reads the production secrets file.

- Browser tests, benches and scripts launch Playwright's own Chromium (Chrome for Testing, a separate app) and WebKit through `packages/host-local/e2e/launch.ts`, never the Google Chrome installed on the computer. Install them once with `pnpm e2e:browsers`.

- The docs' screenshots are drawn, never taken by hand: `pnpm --filter @vizmode/mcp docs-shots [name…]` seeds the hosted stack on this computer and draws each shot in dark and light into `packages/site/shots/`. Run it again after a change to the interface a shot shows. `--serve <file>` keeps a seeded stack up, and `--against <file>` draws against it in seconds.
- `.mcp.json` registers `vizmode serve` for Claude Code in this repo. Each server process starts a new session under `~/.vizmode/sessions/`; `scene_open` reopens an earlier one by name (every scene readout begins `session: <name>`), so a conversation resumed after a restart continues its scene. The first committed beat opens a browser window.
- To drive a session by hand, use `node packages/host-local/src/cli.ts`:
  - `beat` (with `--replace b2`, and `--draft` to keep it as a draft and draw it; `{"commit": "d…"}` commits a draft, as scene_beat does), `remove`, `frame`, `film` (a contact sheet of a turn over time), `snapshot`, `library`, `reset`, and `delete <session> --yes`, which deletes a session for good;
  - `export html`, the whole story as one web page that plays with no server;
  - `view`, which serves sessions on disk without MCP.
  - `feedback`, every report Claude filed with `scene_feedback`. Locally they stay in `~/.vizmode/feedback.jsonl` and reach no one unless shared; read them when working on VizMode.
- CI (`.github/workflows/`, `notebooks/ci.md`): `ci.yml` runs build, check, lint, test and the deploy's dry run on every push; `e2e.yml` runs the browser tests on main; `nightly.yml` runs them again with a smoke test of production (`node packages/mcp/scripts/smoke.ts`).
- Main deploys itself: once every job of `ci.yml` has passed on a push to main, its `deploy` job deploys that commit to production (the `production` environment's Cloudflare token), one deploy at a time, then runs the smoke test. Committing to main is how to deploy. `pnpm --filter @vizmode/mcp deploy:production` on a computer is the deliberate manual path, for when CI can't deploy (a hotfix with GitHub Actions down, say): it deploys only a clean HEAD that is pushed and passed `ci.yml`, waiting while its run is in progress; `--skip-ci=<reason>` overrides that and says why.
- Long render loops, benches and scripts that draw many pictures run under `node packages/host-local/test/capped.ts <GB> <command…>`, which kills the command and everything it started past the cap. In Node, draw with resvg's `renderAsync`, one picture at a time, never a synchronous `Resvg` in a loop (`notebooks/ci.md`, "resvg's memory").
- `VIZMODE_HOME` moves the sessions directory. `VIZMODE_TTS=off` silences speech. `VIZMODE_VOICE` (local only) tells every story that names no voice in another voice of the catalog, `packages/core/src/voices.ts`, by its key; stories, lines and the audio cache name voices by those keys, never a provider's id. `VIZMODE_SITE` moves where `scene_new` copies shared stories from (vizmode.ai by default; https, or http on this computer). `VIZMODE_PICTURES=data` takes pictures only as data or a stored name, as the hosted sandbox does (the bench sets it).
