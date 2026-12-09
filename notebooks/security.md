# Security

Reviews of VizMode's security, one section per area. Each finding has a severity, where it is, the risk and the fix. Settings are listed for the owner to change, never changed by the review.

## Secrets, supply chain and CI

### 2026-12-08: the first review (session `03a8833d`, branch `security/secrets-supply-chain-ci`)

The owner asked for a defensive review of secrets handling, the supply chain and CI. The review assumes an attacker who reads the public repository and can open pull requests. It was read-only toward everything outside the repository. It called no ElevenLabs, Anthropic or Stripe endpoint, and it printed no secret value.

**Nothing to rotate.** No secret was found in the tree or anywhere in its history.

#### Findings, by severity

None was critical or high. Each fix in the repository is on the branch above, with build, check, lint and test passing.

1. **Medium: the deploy gate counted any run of ci.yml.**
   - Where: `packages/mcp/scripts/ci-gate.ts`.
   - Risk: the gate asked GitHub for every `ci.yml` run of HEAD's SHA and passed if any of them passed. That included `pull_request` runs. A fork's pull request runs the workflow file as the fork wrote it, so it can rewrite `ci.yml` to pass anything, and GitHub files that run under the same workflow and the PR's head SHA. A pull request from a branch of this repository skips its one job (`if:` in ci.yml), and a run whose jobs were all skipped can read as passed. Either could outvote a failed push run of the same commit, once that commit is on any branch of origin, for example when a contributor's commits are fast-forwarded in.
   - Fix: `vouching()` keeps only runs started by `push` or `workflow_dispatch`, whose `head_repository` is this repository and whose `path` is `.github/workflows/ci.yml`. Only someone who can write to the repository can start those. Tested in `mcp/test/ci-gate.test.ts`. Every recent run is a push run of `vizmode/vizmode`, so nothing that passes today stops passing.

2. **Medium: actions were pinned by tag.**
   - Where: all three workflows. `actions/checkout`, `setup-node`, `cache` and `upload-artifact` were pinned `@v4`, and so was the third-party `pnpm/action-setup`.
   - Risk: a tag can be moved to other code, as happened to `tj-actions/changed-files` in 2025. CI holds no secrets and its token only reads, so a moved tag couldn't take a key. But it could fake the result the deploy gate trusts. On main it could also write the pnpm store and Playwright caches that later runs restore.
   - Fix: each action is pinned to the commit its tag named on 2026-12-08, with the tag in a comment. The versions are unchanged: checkout v4.4.0, setup-node v4.4.0, cache v4.3.0, upload-artifact v4.6.2, pnpm/action-setup v4.3.0. `.github/dependabot.yml` keeps the pins current. It proposes minor and patch releases monthly, after a week's cooldown, and never a new major.

3. **Low: the checkout left the job's token in `.git/config`.**
   - Where: every `actions/checkout` step.
   - Risk: by default the checkout writes `GITHUB_TOKEN` into the repository's git config. Every later step can read it, including the install scripts of dependencies and the tests. The token only reads (`permissions: contents: read`), so the exposure is small.
   - Fix: `persist-credentials: false`. No workflow pushes or fetches with credentials.

4. **Low: `.gitignore` missed files wrangler reads secrets from.**
   - Where: `.gitignore`.
   - Risk: only `.dev.vars` was ignored. Wrangler also reads `.dev.vars.<env>`, and `.env` and `.env.<env>` where there is no `.dev.vars`. A maintainer who made `.dev.vars.production` or `.env` could commit it with `git add -A`.
   - Fix: ignore `.dev.vars.*`, `.env` and `.env.*`, keeping `!.dev.vars.example`. Checked with `git check-ignore`. No tracked file is newly ignored.

5. **Low: an install script was allowed where none exists.**
   - Where: `pnpm-workspace.yaml`'s `allowBuilds`.
   - Risk: `@resvg/resvg-js` was allowed to run install scripts, but it has none, because its binaries come as packages. If a later release, or a compromised one, gained a `postinstall`, it would have run unasked.
   - Fix: removed. Only esbuild and workerd run install scripts. They are the only installed packages that declare any (checked over every `package.json` under `node_modules/.pnpm`). resvg still renders after a reinstall.

6. **Low: hosted readouts repeated ElevenLabs' words about the service's account.**
   - Where: `packages/core/src/elevenlabs.ts`, which `mcp/src/story/story-ops.ts` uses.
   - Risk: a refused speech request became `ElevenLabs answered <status>: <up to 200 characters of the body>`, and the body went into the readout the person's model sees. Locally the key is the user's own, so the user should see the body. In the hosted service the key is the operator's, and ElevenLabs' quota refusal tells the account's remaining credits. Nothing more sensitive was seen in its error bodies, and the key itself is never echoed.
   - Fix: a new `echo` option. The hosted Worker passes `echo: false`, and its refusals then repeat only ElevenLabs' status code (`quota_exceeded`, `voice_not_found`). The local host keeps the whole message. Retrying depends on the HTTP status, never the words, so it is unchanged. Tested in `core/test/speech.test.ts`.

7. **Informational.**
   - `review-eval` and `series-eval` fall back to production's Anthropic key, in `~/.config/vizmode/secrets/vizmode-mcp.prod.env`. A separate key for evals, with its own spend limit, could be revoked or capped without touching the review agent in production.
   - `sval`, the interpreter on the viewer's path, has one maintainer. So do `@lume/kiwi` (last published 2024-09), `sucrase`, `subset-font` and `vite-plugin-singlefile`. None looks abandoned or typo-squatted. They are worth a look at each upgrade.

#### Dependencies

- `pnpm audit --prod` and `pnpm audit`: no known vulnerabilities, so no advisory needs judging for reachability.
- `pnpm -r outdated`: radix-ui 1.8.4, wrangler 4.171.1, @anthropic-ai/sdk 1.18.0, @cloudflare/workers-types, oxlint 1.97.0 and oxfmt 0.82.0 were newer. Each was published 2026-12-07, less than a day before. None fixes an advisory, so none was taken: a day-old release is the supply chain's riskiest, and pnpm's release-age policy waits for exactly that reason. typescript 7 for the site is a major version, a change to make on purpose.

#### Recommended repository settings (the owner's call)

Read on 2026-12-08 through the API:
- main has no branch protection and no rulesets;
- secret scanning and push protection are off;
- Dependabot alerts are on, but its security updates are off;
- CodeQL is not configured;
- fork pull requests need approval only from first-time contributors;
- any action may be used.

1. **Turn on secret scanning and push protection** (Settings, Advanced Security). They are free for a public repository. Push protection refuses a push that carries a recognized key, such as an ElevenLabs, Anthropic, Stripe, Cloudflare or GitHub token, before it becomes public. This is the strongest single protection for the rules this repository already keeps by hand. Turn on validity checks and non-provider patterns too.
2. **Protect main with a ruleset**: block force pushes and deletion. That costs the current workflow nothing, since merges are pushed directly. When others contribute, also require pull requests and the status check "Build, check, lint, test".
3. **Turn on Dependabot security updates.** Alerts are on already. `.github/dependabot.yml` covers the actions only.
4. **Turn on CodeQL's default setup** for `actions` and `javascript-typescript`. The actions queries catch untrusted input in `run:` and dangerous triggers in the workflows as they change.
5. **Require approval for fork pull requests from all outside contributors**, not only first-time ones. The fast lane runs a fork's code on an Arm runner.
6. **Restrict actions** to GitHub's own and selected ones (`pnpm/action-setup`). Turn on "require actions to be pinned to a full-length commit SHA", which every workflow now meets.
7. **Turn on private vulnerability reporting**, so that a finding reaches the owner before it reaches an issue.

#### Checked and found sound

**Secrets in the tree and its history.**
- 592 commits on every ref were searched, `git log --all -p`, 22 MB, with values redacted in all output. The searches were for Anthropic (`sk-ant-`), ElevenLabs (`sk_` and 48 hex characters), Stripe (`sk_live_`, `rk_live_`, `sk_test_`, `whsec_`), GitHub (`ghp_`, `gho_`, `github_pat_`), AWS (`AKIA`), Slack and Google API keys, Google OAuth secrets (`GOCSPX-`) and client ids, GitHub OAuth app ids, JWTs (`eyJ…`), PEM private keys, Cloudflare tokens, and long literals assigned to any `*SECRET*`, `*_KEY*`, `*TOKEN*` or `*PASSWORD*` name.
- The only hits are test fixtures. The Stripe strings are zero-filled placeholders (`whsec_test000…`, `sk_test_000…`, `whsec_not_stripes`). The ElevenLabs and review keys in tests are descriptive phrases. `rk_live_abc` is a test of refusing a live key.
- No `.dev.vars`, `.env`, `wrangler.deploy.jsonc`, key or certificate was ever committed. `packages/auth/.dev.vars.example` never held a value.
- The wrangler configs name bindings, never resource ids. There is no `account_id`, KV or D1 id, zone id or `workers.dev` subdomain, now or in history. The rate limits' `namespace_id`s are the Workers' own numbering. Resource ids appear only in `wrangler.deploy.jsonc`, which is ignored.
- The gmail address in the site's legal pages is the published contact, on purpose.

**The deploy script** (`packages/mcp/scripts/deploy.ts`).
- It writes only `wrangler.deploy.jsonc`, which is ignored.
- It prints the commands it runs with any `*KEY*` or `*SECRET*` variable's value shown as `(hidden)`.
- It reads `ASTRO_KEY` from the environment or from `~/.config/vizmode/secrets`, outside the repository.
- Secrets are set by hand with `wrangler secret put`, never passed on a command line.

**Secrets at runtime.**
- Each Worker reads only its own secrets:
  - vizmode-auth: `VIZMODE_AUTH_KEY`, `VIZMODE_CONSENT_SECRET`, Google's and GitHub's client secrets, and Stripe's two;
  - vizmode-mcp: `ELEVENLABS_API_KEY`, `ANTHROPIC_API_KEY` (read only by the review Workflow) and `VIZMODE_REVIEW_TOKEN`;
  - vizmode, the site: none. Its `VIZMODE_WEB_ANALYTICS_TOKEN` is a public beacon token.
- The service bindings' RPC (`AuthRpc`, `MemberRpc`) return no configuration.
- Every Worker Loader isolate (the engine, rasterizer, compiler and exporter, and the harness's probes) is given no `env` and `globalOutbound: null`. Story code can't reach a secret or the network.
- The built bundles were searched after `pnpm build`. The patterns were every secret's name, `xi-api-key`, the key shapes above, and the API hosts of ElevenLabs and Anthropic.
  - The viewer's dists (`dist`, `dist-shell`, `dist-player`, `dist-export`, `dist-chunks`) and the site's client have none, except the site's install instructions. They show `-e ELEVENLABS_API_KEY="$ELEVENLABS_API_KEY"`, a shell placeholder.
  - In `mcp/dist`, only `core-probe` and `hosted-probe` hold the ElevenLabs client code. These are the harness's isolates (`wrangler.harness.jsonc`), never deployed, and they hold no key.
  - Speech is made in the StoryDomain, and viewers fetch only the audio from R2.
- Logs:
  - Sign-in logs only the provider's status and OAuth error code.
  - A refused Stripe webhook logs why without the secret, and a test asserts it.
  - Stripe masks its own key in its errors.
  - All three production Workers set `redact_query_string`, since `/auth/callback`'s query carries a code.
- The review routes compare the token as SHA-256 digests in constant time, need 32 characters, rate-limit failures and answer 404.

**Supply chain.**
- All 700 lockfile packages carry an integrity hash and resolve from registry.npmjs.org. There are no git, GitHub or tarball URLs.
- pnpm 12.4.2 reports that the lockfile passes its supply-chain policies.
- `minimumReleaseAgeExclude` names one deliberate exception, `lucide-react@1.88.0`.
- The direct dependencies are the expected publishers' packages, with no look-alike names: Cloudflare, the MCP SDKs, Anthropic, Astro, React, Radix, Vite, esbuild, zod, acorn, fontkit, harfbuzzjs, resvg, mathjax, playwright-core, axe-core, ws.

**GitHub Actions.**
- No `pull_request_target` or `workflow_run` trigger.
- No untrusted expression in a `run:`. `matrix.package` is a fixed list. The concurrency group's PR number isn't run as code. The quarantine file is read as data and quoted.
- All three workflows declare `permissions: contents: read`. The repository's default token is read-only and can't approve pull requests. `nightly.yml` calls `e2e.yml` within the same bound.
- The repository has no Actions secrets and no environments, so a fork's run gets nothing. Both lanes set the ElevenLabs and Anthropic keys empty.
- Artifacts: `e2e.yml` uploads screenshots on failure. No workflow downloads an artifact, so none can be poisoned into a later job.
- Caches: a pull request's caches are scoped to its own ref, so a fork can't write a cache that main restores. The Playwright cache is written only by runs on main, by hand or nightly.
- The nightly smoke test (`packages/mcp/scripts/smoke.ts`) uses no credentials. It reads production as a visitor and an unsigned client, and installs nothing.
- The deploy gate, with the fix above:
  - it gates only a clean HEAD that is on an origin branch;
  - it asks for the exact SHA, of the one workflow file, by its path;
  - it sends the maintainer's GitHub token only to api.github.com;
  - `--skip-ci` must give a reason, and the reason is printed.
