# Security

Red-team reviews of VizMode, one section per area, each by the agent that did it. Every confirmed finding has a severity, where it is or a reproduction against the local stack, its root cause, and a fix with a test that failed before it. Settings are listed for the owner to change, never changed by the review.

## Sign-in and accounts (2026-12-08)

**Scope:** packages/auth (vizmode-auth) and its use from packages/mcp and packages/site:
- the OAuth 2.1 server;
- auto-connect's JWT bearer grant;
- work accounts;
- Google and GitHub sign-in;
- session cookies, CSRF, and rate limits.

**Method:** each code path was read end to end, then tested against vizmode-auth in workerd under wrangler's test harness, as `packages/auth/test` runs it, with the network refused. Production got only passive reads: its metadata documents and the response headers of `/`, `/signin` and `/.well-known/…`, over HTTPS and plain HTTP, a few requests in all.

Most of the authorization server is workers-oauth-provider 1.4.0, so the library's own code was read too, wherever VizMode relies on it.

### Findings

Ranked by severity. All five are fixed on the branch.

**1. Medium: a rotated refresh token is never retired, and a reused one ends nothing.**
- **Reproduction:** get a grant's first refresh token r1, then refresh with it.
  - r1 keeps working, however often and however late.
  - Each use makes it the grant's "previous" token again.
  - The client's newer token stops working.
  - Probed: r1, shared by a "client" and an "attacker" taking turns, answered 200 six times, and the client's rotated token then answered `invalid_grant`.
- **Root cause:** the library keeps the token it just replaced (`previousRefreshTokenId`) so a client can retry a rotation whose answer it lost. Taking it sets `previous` to the token presented, so it never ages out. A token older than that is refused, but nothing is revoked. A stolen refresh token therefore works for as long as the thief keeps using it, beside the client or after it. OAuth 2.1 §4.3.1 rotates precisely to detect that.
- **Fix:** `oauth/oauth-refresh.ts`, called from the token route in `service.ts`.
  - A replaced token is accepted for 5 minutes after it was *first* replaced, which covers a retry.
  - Presented after that, it revokes the grant with all its tokens and answers `invalid_grant`.
  - When each token was replaced is kept beside the grant in OAUTH_KV, by its digest.
  - KV is eventually consistent, so a mark that hasn't arrived yet is treated as no mark: the token is taken as a retry.
- **Tests:** `auth.test.ts`, "refresh tokens".
  - "a replaced token is a retry for its grace, and presented after it ends the grant" failed before the fix: the replay got 200.
  - "a client that renews in turn is never refused" guards the normal path.

**2. Medium: the JWT bearer grant skipped the per-address limit for every client, so anyone could make the Worker fetch any URL, unlimited.**
- **Reproduction:** from one address, POST `/oauth/token` 90 times with `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer` and a different `client_id=https://attacker.example/c/<n>.json` each time.
  - All 90 were answered 401, none 429.
  - The Worker tried 270 outbound fetches of attacker-named metadata documents.
  - The same requests with `grant_type=authorization_code` were limited after 60.
- **Root cause:** `service.ts` exempted every jwt-bearer request from TOKEN_LIMIT, since Claude's exchanges all come from Anthropic's few addresses. The per-issuer EMA_LIMIT only applies once the library has authenticated the client. But the library authenticates the client before it reads the grant, and to do that it fetches the metadata document of whatever client the request names. That is the fetch `/authorize` is limited for (step 3's security review).
- **Fix:** `ema-ops.ts`'s `isClaudeBearer` replaces `isJwtBearer`.
  - Only a jwt-bearer request naming Claude's confidential client skips the per-address limit. The client is named by `client_id`, or by the client assertion's `iss`, as the library reads it.
  - Basic authentication or any other client is limited per address.
  - Claude's client document is a fixed URL that the library caches, and its keys are cached with a cool-down.
- **Tests:** `auto-connect.test.ts`, "the grant naming any other client is limited per address…" failed before the fix ("limited 0 of 130"). `ema.test.ts` pins `isClaudeBearer` case by case.

**3. Medium: the sign-in origin answered over plain HTTP, without HSTS.**
- **Observed in production, passively:**
  - `http://vizmode.ai/` and `http://vizmode.ai/signin?return_to=…` answer 200 over HTTP.
  - No response on `https://vizmode.ai` carries `Strict-Transport-Security`.
  - Sign-in over HTTP fails safely: the `__Host-` cookies are Secure, so the binding cookie never lands and the callback refuses. But a network attacker can rewrite the sign-in, consent and home pages served in the clear, and nothing makes later visits start on HTTPS.
- **Local reproduction:** run vizmode-auth on its production config (`production.test.ts`'s harness) and GET `http://vizmode.ai/signin`. It answered 200 before the fix.
- **Root cause:** neither Worker redirects HTTP, and the zone's "Always Use HTTPS" and HSTS settings are evidently off.
- **Fix in code:**
  - vizmode-auth sends any HTTP request for the https issuer's host to HTTPS: 308, path and query kept (`util/transport.ts`). Every answer it gives on an https issuer carries `strict-transport-security: max-age=31536000`.
  - The site sends HSTS on every page of its own, and through `_headers` on its static pages. Its middleware sends plain HTTP to HTTPS for the pages the Worker renders (`security.ts`'s `toHttps`).
  - An http origin, as in local development, gets neither.
- **Tests:** `production.test.ts`, "sends plain HTTP to HTTPS, and tells browsers to keep to HTTPS", failed before the fix. `site/test/security.test.ts`, "transport".
- **Left for the owner:** two Cloudflare zone settings, which are account settings.
  - Turning on "Always Use HTTPS" also covers static files, which never reach the Worker.
  - Whether to add `includeSubDomains` and `preload` to HSTS.

**4. Low: a grant's one-year limit was not enforced.**
- **Reproduction:** refresh a grant whose `createdAt` is set to a year less an hour ago in the store (the `store` fixture Worker). The grant's expiry moved to a month after the refresh, 2,588,400 s past its year.
- **Root cause:** with `refreshTokenIdleTTL` set, every refresh moves the grant's expiry to a month later. `refreshTokenTTL` (a year) sets only a new grant's expiry, as the library documents. So a grant refreshed at least monthly never ends, though the consent page says "for a year at most". Combined with finding 1, a stolen refresh token had no end at all.
- **Fix:** `oauth-grants.ts`'s `exchanging` reads the grant's `createdAt` and renews a refresh only for what is left of its year, at most a month (`renewalFor`). Past the year, it refuses with `invalid_grant`.
- **Test:** `auth.test.ts`, "a grant lives a year in all, however often it is refreshed", failed before the fix.

**5. Low: another site could sign a browser out (logout CSRF).**
- **Reproduction:** POST `/signout` with `Origin: https://evil.example`. The answer was 200 with a Set-Cookie clearing `__Host-vizmode-session`. The SameSite=Lax cookie keeps the server-side session alive, but the browser applies the clearing cookie from a top-level cross-site form post, so the person is signed out.
- **Root cause:** `/signout` accepted posts from anywhere. Its comment assumed that a Lax cookie that wasn't sent meant nothing happened.
- **Fix:** `/signout` takes posts only from the issuer's or the site's origin (`util/origin.ts`'s `postedFrom`). When Origin is absent, it needs `Sec-Fetch-Site: same-origin`. Otherwise it answers 403 with a page saying why.
- **Test:** `auth.test.ts`, "sign-in needs a verified email, its own browser…", now posts four forged sign-outs first. It failed before the fix.

### Checked and found sound

**PKCE:**
- `plain` and a missing method are refused back to the client.
- A missing or wrong verifier is refused, and a wrong one spends the code.
- The metadata says S256 only.

**redirect_uri:**
- **Exact match:** a different host, `localhost` for `127.0.0.1`, `..`, a query, a fragment or a change of case are all refused at `/authorize`. A loopback client may change its port, as RFC 8252 allows.
- **Registration:** `javascript:`, `data:`, `file:`, http off loopback, private-use schemes, credentials in the URL, and `127.0.0.1.evil.example` are all refused. Any https URI is accepted, and its consent page says "Unverified app".
- **Errors:** they redirect to the client only once the client and its exact URI are known.

**Codes and tokens:**
- **Codes:** single-use, 10 minutes. A replay revokes the grant (existing test).
- **Resource (RFC 8707):** one resource. Another resource or `/mcp` is `invalid_target` at `/authorize`, at refresh, and in `validateToken`.
- **Scopes:** unknown scopes aren't granted.
- **Account deletion:** a grant outlives no account (`grantStands`).

**Consent:**
- The handle is bound to the browser's cookie, works once, and is read from storage, never from the form.
- Remembered consent is keyed by person, client, redirect and resource.
- A POST from another browser or site issues nothing.
- Pages have no script, are never framed, and limit `form-action` to the one redirect.
- All client-supplied text is escaped.

**Auto-connect:**
- **Algorithms:** only RS256 and ES256. `none`, HS256 and the rest are refused before any key is fetched. `jku`, `x5u` and `jwk` headers are never read.
- **Keys:** a `kid` miss refetches at most once per cool-down. Keys come only from the issuer's own discovery, with no redirects, 64 KiB at most, and cached 1–60 minutes. A Claude issuer's keys must be on identity.anthropic.com.
- **Issuer:** matched as a string, never as a parsed URL. An unregistered non-Claude issuer is refused before any fetch.
- **Claims:**
  - `aud` must be the issuer, and `client_id` the authenticated client.
  - `resource` must be VizMode's.
  - Skew is 60 s and lifetime at most 300 s.
- **Replay:** `jti` is spent once in the issuer's Durable Object, which is strongly consistent, beside the library's KV mark.
- **Limits:** only Claude's private_key_jwt client may use the grant. The per-issuer limit runs after client authentication, so no one but Claude can spend an organization's allowance. Accounts are created per issuer, 100 at once and then 100 an hour.
- **Identity:** accounts are keyed within their issuer, by email for Claude's issuers and by `sub` for identity providers, and never joined across issuers or to Google or GitHub.

**Work accounts:**
- **The link:**
  - 256-bit, single-use, 5 minutes.
  - Reading it spends nothing.
  - Only a same-origin POST spends it.
  - A second use ends the session the first opened.
  - At most 30 links an hour, and only within an hour of an assertion.
- **The session:**
  - It ends 8 hours after the vouching assertion.
  - `/authorize`, the viewer handoff and the chooser treat it as signed out.
  - Publishing, voting and publishing a series refuse a work account in vizmode-mcp. No MCP tool publishes.
  - Checkout is refused.
  - Blocking an issuer ends its members' sessions and refuses its links.

**Google and GitHub:**
- **Flow:** PKCE toward the provider. The state is sealed with AES-GCM with its purpose bound in, and tied to a per-flow cookie digest. The provider is checked against the callback's, and there's a 10-minute limit.
- **Identity:** the token is exchanged server to server and the profile read from userinfo, so no ID token or nonce is needed. Google needs `email_verified` and GitHub a primary verified email. A person is a digest of provider and subject, with no linking by email, so no takeover through a shared address.

**Cookies:**
- **Flags:** `__Host-`, Secure, HttpOnly, SameSite=Lax, Path=/.
- **Sessions:** a new token at every sign-in, and the browser's previous session is ended. Only digests are stored. Sign-out and account deletion end sessions on the server.
- **Viewer cookie:** on vizmode-mcp's origin, and redeemable only with the PKCE verifier its flow cookie holds.

**CSRF:**
- **The site:** every state-changing route checks the request's origin (`fromThisSite`): Account, My stories, series, vote, view.
- **vizmode-auth:** the work card's POST checks it too, and the consent POST has its handle.
- **vizmode-mcp:** its live socket checks Origin.

**Rate limits:**
- **Per address:** `/authorize`, the provider routes and callbacks, the chooser when signed out, `/signin/claude`, the token endpoint (now also the jwt-bearer grant from other clients), and registration.
- **Elsewhere:** the Stripe webhook, and the site's pages, per address.

**Returns:** sign-in returns only to `/authorize` on the issuer, a site page outside auth's paths, or vizmode-mcp's `/auth/callback` with a challenge. On the built site, `//evil.example/…`, backslashes, encoded slashes and tabs all stay on the site: 404, or a 301 to a path-absolute, encoded Location.

**Error answers:** they name the failed check for an organization's admin, and nothing secret. Logs keep no tokens, emails or provider bodies.

### Left as they are, for the owner

- **Blocking an issuer:** it doesn't revoke its members' MCP access tokens, which last up to their hour. Refusing them at once would cost an issuer lookup on every token check. PLAN.md promises "at once" only for the site's session.
- **The viewer handoff:** `/signin?return_to=https://mcp.vizmode.ai/auth/callback&challenge=…` still mints a code, without asking, for a browser signed in with a personal account. In production vizmode-mcp no longer serves the viewer, so its `/auth/callback` sends the request on to the site and nothing redeems the code. Removing the `viewer` return would remove that surface.
- **Upstream:** findings 1 and 4 are the library's behavior and worth reporting to workers-oauth-provider. The fixes here sit outside the library and don't change it.

## Secrets, supply chain and CI

### 2026-12-08: the first review (session `03a8833d`, branch `security/secrets-supply-chain-ci`)

A defensive review of secrets handling, the supply chain and CI. The review assumes an attacker who reads the public repository and can open pull requests. It was read-only toward everything outside the repository. It called no ElevenLabs, Anthropic or Stripe endpoint, and it printed no secret value.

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
   - No script reads production's Anthropic key. The evals and the story bench take only a key given for the run in `ANTHROPIC_API_KEY`, and refuse without one. Production's key, in `<private folder>`, pays for production's reviews and nothing else: a bench that once fell back to it spent the account to its limit, which stops production's reviews with it.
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
2. **Protect main with a ruleset**: block force pushes and deletion. That costs the current workflow nothing, since merges are pushed directly. When others contribute, also require pull requests and the status check "CI", the fast lane's last job, which passes only if all its others did (it was "Build, check, lint, test" until the lane was split into parallel jobs on 2026-12-10).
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
- It reads `ASTRO_KEY` from the environment or from `<private folder>`, outside the repository.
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
- `minimumReleaseAgeExclude` names no exception since 2026-12-14: lucide-react moved past 1.88.0, the one it named.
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

## MCP service and costs

2026-12-08, session `03a8833d`. Scope: the vizmode-mcp Worker and its Durable Objects (StoryDomain, StudioDomain, PublicDomain, AssetDomain), and core's tools as the hosted endpoint serves them. Branch `worktree-agent-af4890f7f1b85c4f9`. Every attack ran against a local copy of the stack (workerd under wrangler's test harness, as `packages/mcp/test/stack.ts` starts it), never against production; the stack's network guard refuses any address off the machine, and its keys are empty.

The method: read the request path end to end (`service.ts`, `mcp/mcp-ops.ts`, `mcp/share-tools.ts`, `story/story-domain.ts`, `studio/`, `fork/`, `usage/`, `engine/isolates.ts`, core's `tools.ts` and `session.ts`), write down each hypothesis, and try it against the stack with a person signed in through the stand-in provider and requests sent by hand with their token. The regression tests are `packages/mcp/test/security.test.ts` (in workerd), with unit tests beside the code each fix changed.

### Findings, by severity

**1. High: one person's component could read what another person's beats passed it.** Fixed.
- **Reproduction.** Mallory commits a beat with a component of her own that keeps every prop it is given on `globalThis` and throws them all when given `"probe"`, and shares the story. Vic copies it with `scene_new {from: <link>}` and commits a private beat that uses the component with `{secret: "vic-private"}`. Mallory calls `scene_check` with `{secret: "probe"}` on her own story. Her readout said `Spy threw while rendering: LEAK[mallory-public|victim-private-diagnosis]`.
- **Root cause.** The engine's Dynamic Worker is keyed by a digest of the build and the story's library code alone (`isolates.ts`'s `versionsId`), so every story with the same library shares one isolate: a fork always does, and so would any two stories carrying the same components. A component's module scope and `globalThis` live as long as the isolate. The isolate is cached per machine, so in production the leak needs both stories' objects on one machine, which the attacker can retry until it happens.
- **Fix.** An engine isolate whose versions hold a component of the story's own is also keyed by the story's person (`engineId`, with the studio passed from `story-ops.ts`), and the review workflow's by its submission. Stories with only the standard components, VizMode's own code, still share one.
- **Test.** `security.test.ts`, "one person's component never sees what another's beats pass it".

**2. Medium: quadratic work in a check or a beat, up to minutes of CPU per call.** Fixed where measured.
- **Reproduction**, each a `scene_check` or the same code in node:
  - a line of 2,000,000 characters: 104 s in workerd, now 0.6 s;
  - a `Code` node of 1,000 lines (16 KB): 111 s in node, now 0.9 s; 4,000 lines took minutes, now 3.5 s;
  - a line of 40,000 ticked words, or a lexicon of 20,000 entries over a long line: 31 s, now 0.1 s.
- **Root causes.**
  - The long-line warning's split advice (`validate.ts`'s `splitAdvice`) scanned the whole line once per piece and quoted from the whole line before each break. It also named every break, so a long line made a readout of hundreds of kilobytes.
  - The text lint compared every pair of texts and runs, three times (`lintTextOverlap`). `lintOutlines` searched every mark for every run. `patchesOf` (contrast) looked back through every mark for every glyph. Code's `geometry` filtered every token for every row.
  - `codeSaid` scanned every backticked stretch for every word. `spokenForm` tried every lexicon entry at every position, and tested every code stretch against every entry it had matched.
- **Why it matters.** The validation and the drawing run in the engine isolate. One with the standard components alone is shared by everyone on the machine, so one person's slow check stalls everyone else's there. The spoken form runs in the story's object. Every second is CPU billed to VizMode.
- **Fixes.**
  - The split advice reads only the window around each mark, and names at most 12 breaks, then says how many pieces follow.
  - `nearPairs` (lint.ts): the text lint visits only pairs whose boxes come within half an em of each other, found through a grid, in the order it always visited them. A unit test checks it against the loop over every pair.
  - `lintOutlines` and `patchesOf` index the candidate marks by node first. Code finds each row's first column in one pass.
  - `codeSaid` and `spokenForm` find overlaps by halving, and the lexicon is indexed by first character. One beat's `pronounce` takes at most 300 entries.
- **Tests.**
  - core `validate.test.ts`, "a line of any length is told where to split it in time linear in its length";
  - core `pronounce.test.ts`, "the spoken form of a long line";
  - scene `lint.test.ts`, "the lint's cost".

**3. Medium: a batch of JSON-RPC messages passed the rate limit as one request.** Fixed.
- **Reproduction.** A 2025-protocol client posts an array of tool calls. Each is answered (200, one answer per message), and `MCP_LIMIT` (300 a minute per person) counted the request once. The 2026 protocol's handler refuses batches, but the 2025 one serves them.
- **Root cause.** `service.ts` read only the first message, to route the request, and took one token from the limiter.
- **Fix.** A request of more than 10 messages is refused, and each message of a shorter one takes a token.
- **Test.** "a batch is counted message by message, and a long one is refused".

**4. Low: any `mcp-session-id` was kept as a conversation, at any length.** Fixed.
- **Reproduction.** A request with `mcp-session-id: <60,000 characters>` was answered 200, and the id was stored as a row of the person's studio. A row was added for every new id, without end.
- **Root cause.** The Worker mints conversation ids at `initialize` (`crypto.randomUUID()`), but accepted any id a client sent.
- **Fix.** Only an id shaped as the Worker mints them names a conversation. Any other is answered 404 "session not found", Streamable HTTP's answer, after which a client initializes again. This also keeps a client off the internal `default` conversation.
- **Test.** "a conversation is only one the Worker began".

**5. Low: a feedback report or a view's event could be megabytes.** Fixed.
- **Reproduction.** `scene_feedback` took a message of any length. It wrote it to R2, logged it whole, and indexed it in the PublicDomain, the one object everyone shares. `scene_view_event`'s strings were stored with the story whatever their size, and read back into Claude's readouts. `scene_view_report` logged its message whole.
- **Fix.** A report is at most 20,000 characters, refused with words for the model. A view event's strings and a diagnostic are cut to 2,000 characters.
- **Test.** "what a report or a view keeps is bounded".

### Hardening, at the coordinator's request

The review's two recommendations, made the same day on the same branch.

**A tool call's arguments are at most 256 KB.** Before, a beat's size was unbounded: a Text of 200,000 characters took about 13 s to check, and 5,000 nodes ended in a generic fault.
- **Measured first.** The largest tool call made so far is 18 KB:
  - beats committed in the 43 sessions in `~/.vizmode/sessions`: the largest 17.8 KB, components and all, then 17.6 KB and 15.0 KB;
  - the series eval's transcripts: the largest of 316 tool calls is 8.3 KB.
  - The cap is about fourteen times the largest.
- **Fix.** core's `boundArguments` is registered in both hosts, after `guardTools`. It refuses a call past `MAX_ARGUMENTS` before any work, with words for the model: `scene_check: this call's arguments are 294 KB, past the 256 KB one call may carry, so nothing was done…`.
- **The Worker** also refuses a request body over 1 MB before parsing it, as a JSON-RPC error that names both limits (`service.ts`'s `capped`). Before, the whole body was parsed whatever its size, up to the platform's 100 MB.
- **Test.** `security.test.ts`, "a tool call's arguments are at most 256 KB, and a request at most 1 MB": 200 KB passes, 294 KB is refused, 1.5 MB is refused unread, and the story is unchanged.

**The engine, compiler and exporter isolates have CPU limits** (`isolates.ts`'s `CPU_MS`). Before, they set none, and ran to the platform's.
- **Measured first.**
  - Engine: every beat of every story on disk in workerd, through `pnpm harness` and the new budget phase, `node scripts/measure.ts --phases budget`:
    - a check took at most 5.5 s, warm, `20261205-173052-8049`;
    - an end frame took 0.5 s at most;
    - a film of 24 frames, the most `scene_film` draws, took 0.8 s.
  - Compiler: 173 components compiled, the longest in 16 ms.
  - Exporter: the six largest stories' pages, with up to 15 MB of page, took at most 0.15 s, in node (`node scripts/export-cpu.ts`).
- **The limits.** The engine's is set at 30 s, about five times its worst, for slower machines and larger beats. The compiler's is 2 s and the exporter's 10 s.
- **A hit.**
  - The isolate's error is turned into core's `WorkLimit`: "Drawing or checking this took more than the 30 seconds of computation one call may use, so it was stopped and nothing was changed. That is the size of what was asked, not a fault: make it lighter…".
  - A check or a beat is rejected with it, and nothing commits. Any other tool answers with it in place of the fault's words. An export says it as it is.
- **Not seen locally.** workerd does not enforce `cpuMs` locally: a limit of 20 ms stopped nothing. So the error's words are matched as workerd's source gives them ("Worker exceeded CPU time limit.", the outcome `exceededCpu`).
- **Test.** The test fault `engine-overrun` ends a job that names `ENGINE-OVERRUN` with those words. `cpu-limits.test.ts` checks the beat and the check are refused as too heavy, nothing commits, and the next beat commits.
- **To confirm after the next deploy.** A hit in production should end in those words. If the platform words it otherwise, the call is told as a fault, as before the limits, and `OVER_CPU` needs the platform's words.

### Not fixed: risks that remain

- **Within the caps, a beat is linear but can be heavy.** A beat near 256 KB may take some seconds to check, and the engine's limit ends anything past 30 s. A component's own code gets a loop budget per call (`LOOP_BUDGET`, 5,000,000). Its regexes and array methods are not counted, but a component runs only in its own person's isolate, and under the engine's limit.
- **The shared standard engine** (an option, recorded and not taken). A person's slow check of the standard components alone can still stall others on the machine, now for at most the engine's 30 s. Keying every engine isolate by person would end that, at the cost of a cold start per person.
- **Limits are per account.** Every limit (voice: 60,000 characters an hour and the monthly allowance; stories: 30 an hour; exports: 30 an hour; publications: 30 an hour; pictures fetched by address or given as data: 600 an hour; agent reviews: 5 a day; `MCP_LIMIT`: 300 a minute) is per person, and accounts are free. Spend scales with the accounts someone makes. The interim production allowance of 1,000,000 voice characters a month per person is the largest exposure.
- **Unmetered small work.**
  - A tool call with no `session` makes a new, empty explainer each time. Only `MCP_LIMIT` bounds it, and the sweep discards it after a day.
  - Conversations are never pruned.
  - Feedback reports are bounded in size, but their count only by `MCP_LIMIT`.
- **Speech retries.** `queuedSpeech` retries a failed request up to 7 times. A request that timed out after ElevenLabs made the speech may be billed twice by ElevenLabs. The person's meter counts it once.
- **App-only tools.** `scene_view_site_link` makes a work account's sign-in link. Only the host's `visibility: ["app"]` keeps the model from calling it, and the server can't tell a view's call from the model's.

### Checked and found sound

- **Tenant isolation.** With person B's token and person A's story id, every tool was refused with the same words a nonexistent id gets, so a refusal shows nothing about whose a story is. The tools tried:
  - scene_get, scene_beat, scene_open, scene_export and scene_frame;
  - the view tools: scene_view_state, event and asset;
  - the share tools: scene_view_sharing, set_sharing, embed and site_link;
  - `scene_new` with `library` and A's session, and with `from` pointing at A's private page.
  - How it holds: the Worker routes only to the caller's own stories (the studio's `has`). Every StoryDomain RPC and fetch checks the caller's studio (`#check`). Another story's view store goes through that check, and the share tools ask the studio again.
  - Conversations (2025) and the default conversation are per studio. `from` takes only share and gallery ids, looked up in the PublicDomain. `library` copies only from the caller's own story (`ownLibrary` checks the caller).
- **Assets.** An asset is served only if the story the request names holds its key (#77): through `scene_view_asset`, the viewer API, and a fork, which copies only the keys its original's record names. Keys are content digests made by the server, never named by a beat.
- **Internal headers.** The Worker sets or deletes each of `x-vizmode-studio`, `-origin`, `-views`, `-client`, `-new` and `-carried` on every request into a story. Sent by a client, they reached nothing (test 1).
  - `x-vizmode-person` is the site's to set, and the site drops a browser's (`site/src/viewer.ts`).
  - ViewerRpc, SiteRpc and MemberRpc refuse any caller whose binding props don't name the app. A binding's props are set only in the calling Worker's own config.
- **Tokens.** Every MCP request is checked by vizmode-auth for this resource (`OAuthResourceServer`), along with the scope. A browser request whose Origin is another site's is refused. A deleted account's surviving token reaches nothing (`deleted-grant.test.ts`). Tokens for another resource, expired or revoked tokens, and work accounts' tokens are vizmode-auth's to refuse, and its section covers them.
- **Errors.**
  - A failure in a tool is answered in fixed words (`guardTools`), and its stack goes only to the log. A 200,000-deep nested array in a beat ended in that generic fault in 60 ms.
  - Refusals name no other person's ids.
  - One small leak of runtime words: a failed export says the exporter isolate's own error message.
- **Prototype pollution.** core and scene have no nested writes keyed by input. The `Object.assign` and record writes keyed by input can at most reset one local object's prototype, never `Object.prototype`. Edits patch the beat's text and parse it again.
- **Voice metering.** Only `#speak` calls the voice. It admits a beat's new characters against the person's hourly limit and monthly allowance before speaking, and it counts the spoken form, after `pronounce`, so a short line can't expand unmetered. Each line is counted once, after its audio is stored. Revoicing goes through the same meter.
- **Other costly work.** Exports are limited to 30 an hour per person and reused while the story is unchanged. Videos are made in the browser. The review agent runs at most 5 times a day per person, under a monthly ceiling.

## Privacy and data exposure (2026-12-08)

An authorized, defensive review of what VizMode exposes and keeps, checked against what the privacy page (`packages/site/src/pages/privacy.astro`) promises. It ran only against the local stack (`packages/mcp/test/stack.ts`) with made-up people and stories. Production got one passive read of public JSON (`/gallery.json?limit=2`). Nothing reached ElevenLabs, Anthropic or Stripe.

Fixed on branch `worktree-agent-a1ac68fe12eefa52b`. Each fix has a test that failed before it.

### Fixed

1. **High: any website could read the local server's stories and write into the live session.**
   - **Cause.** `packages/host-local/src/server.ts` sent `Access-Control-Allow-Origin: *` and `Access-Control-Allow-Private-Network: true` on every response. `/` redirected to the live session's name. The live WebSocket checked no Origin, and no route checked Host.
   - **Effect.** A page open in the same browser could fetch `/api/sessions/<id>`, which returns every beat, narration line and title, and could download its export. It could also send events over the socket, which `scene_get` then reports to the model as the user's own. DNS rebinding passed too.
   - **Reproduction.** `vizmode view --port 47991`, then `curl -H 'Origin: https://attacker.example' http://127.0.0.1:47991/api/sessions/dev`. This returned 200 with the story and ACAO `*`.
   - **Fix.** The wildcard dates from when Desktop framed the local server (`6705b1f`); the in-chat view has carried the whole viewer since, and fetches nothing from it. The server now answers only requests addressed to a loopback name on its own port that carry no Origin or its own. That covers HTTP and the WebSocket.
   - **Test.** `packages/host-local/test/server-origin.test.ts`.
   - **Commit.** `2c4a330`.
2. **Medium: series review records outlived deleting the series, and their R2 files outlived deleting the account.**
   - **Cause.** Review keeps a series' input under `reviews/<page>/`: its title, its description, and its stories' titles. It keeps the reviewer's answer there too. `PublicDomain.forgetSeries` deleted neither the R2 files nor the Verdict and ReviewTask rows. `forgetStudio` deleted the rows but not the files.
   - **Effect.** The maintainer's verdicts route still answered a deleted series, with the owner's studio id.
   - **Fix.** Both now delete the rows and the files, as story deletion does.
   - **Test.** `review-agent.test.ts`, "deleting a series, or its person's account, deletes what review kept of it".
   - **Commit.** `9c8a393`.
3. **Low to medium: a half-done series deletion left a public page that no retry could remove.**
   - **Cause.** The studio's transaction deletes the row and then tells the PublicDomain. If telling failed, every later delete was refused with "no such series among yours".
   - **Fix.** The site's delete, once it has proved the page is the person's, now finishes the PublicDomain's side.
   - **Test.** `series-service.test.ts`, "a deletion the PublicDomain never heard of is finished by deleting again". It reproduces the state by deleting the studio's row in place.
   - **Commit.** `7630410`.
4. **Low: a review still running when its story was deleted left files no one could delete.**
   - **Cause.** The agent's answer, and any pictures still being drawn, were written after deletion had cleared `reviews/<story>/`.
   - **Fix.** A review that settles and finds its story or series gone now deletes what review kept of it.
   - **Test.** `review-agent.test.ts`, "a story deleted while the agent reviews it…". It uses a new `FIXTURE:SLOW` marker on the fixture reviewer.
   - **Commit.** `9122fa5`.
5. **Low: feedback text went to Workers Logs twice in full.**
   - **Cause.** Core's log line and the sink each wrote the report, the sink with its story's title and the studio id.
   - **Effect.** Workers Logs keeps lines for 7 days, past clearing the report and past deleting the account. The privacy page says both remove the report's words.
   - **Fix.** The sink logs the report only when storing it failed, which is when the log is the only copy. Otherwise it logs only the key. Core logs the words only for a host that keeps no reports.
   - **Test.** `feedback.test.ts`, "a report's words stay out of the Worker's log". It reads the harness's `getLogs()`.
   - **Commit.** `7fcf272`.
6. **Low: shared and published stories said when their author worked.**
   - **What leaked.** Every beat's `committed` and every picture's `added` time, to the millisecond. They appeared in `story.json` and `fork.json` and in the exported HTML, hosted and local.
   - **Fix.** What leaves the author now carries `UNDATED`, the epoch. `undated` and `undatedStory` are in core. A player only asks whether a beat is seconds old.
   - **What doesn't move.** The publication digest is still taken over the record, so no published revision moves.
   - **Old exports.** Hosted export pages are made again once (`revisionOf` gains `undated: true`). That counts one export against each person who downloads again.
   - **Not covered.** Snapshots kept before this fix keep their times in `story.json` until the story is next published.
   - **Tests.** `sharing.test.ts` (shared and published content), `fork.test.ts` (the public form) and `host-local/test/export.test.ts`.
   - **Commit.** `a32e183`.
7. **Low: an untitled story downloaded as `vizmode-<story id>.html`.** That applied from its share link and the gallery as well as for its owner. The story id is the time the story was begun, and the page id exists to keep it hidden. The file is now `vizmode-story.html`. Tested in `exports.test.ts`. Commit `51835a6`.
8. **Low: the analytics beacon ran on `/account`.** That page is signed in and shows the email. The module's own comment and its test said the beacon never goes on a signed-in page. Tested in `site/test/analytics.test.ts`. Commit `f98087d`.
9. **Low: `~/.vizmode` was 0755 and its files 0644.** Any other user of the computer could read every story, `feedback.jsonl` and the server log; on macOS the `staff` group holds them all. The command now makes the home 0700 before writing, and narrows an existing one. Tested in `cli.test.ts`. Commit `6a9f466`.
10. **Low: the hosted viewer's assets went out `public, max-age=31536000`.** They are served only to the cookie holder whose story holds them, so they are now `private`, as the site already sends. Tested in `exports.test.ts`. Commit `780ba81`.

### The first round's open decisions, done

What the first round left open, decided through the coordinator and done on the same branch. Each change in code has a test that failed before it.

- **A story's share link is its gallery address.** One page id serves both (`story-page.ts`, `share-ops.ts`).
  - **What happens.** A published, shared story taken out of the gallery keeps playing at the address the gallery listed, as it now stands, unreviewed beats included. A review hold or decline does the same.
  - **Decision.** The behavior is right, since a shared story is shared, but the words must be true.
  - **Share sheet (`1d59a99`).**
    - Published and not shared, it no longer says "Only you can watch this story". It says anyone can watch the approved version from the gallery, and what a link would do.
    - Shared, it says the link keeps the story playing once unpublished.
    - "Stop sharing" on a published story says the approved version stays public, at its address and in its embeds, while the story is published.
    - Unpublish asks first for a shared story, saying the story keeps playing at its link.
    - Tested in `publish.e2e.ts`, which takes a screenshot at each step.
  - **Privacy page.** It now says the link is the gallery's address, and that sharing again brings back the same link. There is no link-rotation feature, by decision.
- **Request logs.** Cloudflare's docs say invocation logs capture "request metadata, and headers": the `cf` object, with country, city and other location fields, and the request's headers, the user agent among them. The page now says that.
  - **Not confirmed.** The docs don't say whether the IP header is redacted. The page therefore says the IP address is kept "where a header carries it", and that a view's request is logged like any other.
- **Privacy page wording (`210e314`), what the code does:**
  - Stripe, for credits, not a subscription: "so that your purchases are tied to your account".
  - What a series' review sends, and that review records last until the story or series is deleted.
  - Workflow history: "up to 30 days". Cloudflare's paid-plan default is 7 days for Workflows created after September 10, 2026, and 30 days is the limit.
  - Running VizMode locally fetches from vizmode.ai when it copies a shared story.
  - Rate limits cover the site's pages too.
  - A feedback report's copy in its story's history goes when the story does.
  - An empty story is deleted after a day, which is what the code does (`EMPTY_IDLE_MS`); the page said 7 days.
  - A draft never shown is deleted after 30 days.
  - The proof contact's retention.
  - Account deletion removes the notes made about a person's feedback reports.
- **Assets from before the registry: no change.** `review assets seal --yes` deletes them permanently, and the owner decides when to run it.
- **Drafts never shown (`e5e2d3b`).** An explainer that never committed a beat but holds something is deleted through normal story deletion after 30 idle days. That covers a checked component, a library, a picture, an asset hold or a title. Tested in `exports.test.ts`, under "drafts never shown".
- **The account's last sweep (`fc7f4a8`).**
  - `finishDeletion` leaves a `closing` record and an alarm in the studio. The alarm runs `deleteAccount` again until a sweep succeeds and wipes the studio: after 1 minute, then 5 minutes, 30 minutes, 2 hours, then every 6 hours.
  - Tested in `account.test.ts`, under "an account's last sweep", with the new `last-sweep:N` test fault.
- **Feedback (`67575f8`, `bf23de1`).**
  - A deleted account's reports keep no escalation reason.
  - The backfill deletes each legacy `feedback-triage/` record once the index holds it. `review feedback backfill --yes` clears the six in production.
  - Tested in `feedback-triage.test.ts` and `feedback.test.ts`.
- **Proof contact (`db229c2`).**
  - An unentered proof code, and the contact it went to, are forgotten after 7 days by an alarm on the issuer.
  - `review issuer remove` now removes the organization's whole record, contact included, and keeps only a block.
  - Tested in `auth/test/work-session.test.ts`.
- **`vizmode delete` (`36a284e`).** Exports, videos and frames now go in temporary folders named for their session, which `delete` removes. It also rewrites `server.log` with the session's name replaced by "(deleted)". Tested in `cli.test.ts`.
- **Featured row: it waits for a deploy, and the deploy checks it (`428002f`).** The row stays static: it changes only when FEATURED changes, which is a commit and a deploy, so a request-time island would render on every visit what never changes between deploys. A request-time server island was built and then reverted (`5f95ffa`, `526c35a`).
  - **The check.** Before building the site, `deploy.ts` walks the live gallery (`site/scripts/featured-gallery.ts`, which the `featured` script now shares) and refuses if a story in FEATURED is no longer there.
  - **Its message** names the story and says how to take it off: remove it from `featured.ts`, run `pnpm --filter @vizmode/site featured`, commit.
  - **Dry runs and failures.** A dry run, as CI's, prints the message without failing. A gallery that can't answer stops a deploy.
  - **Test:** `site/test/featured.test.ts`.
  - **The privacy page,** beside the deletion section's "at once": a featured story is a copy we made while it was in the gallery, and it comes off the home page at our next update of the site (`ad7a12b`).
  - **What remains.** The copy stays in the public repository's history, as a copy made under its Creative Commons license.
- **Internal referrers (`a49ce92`).** `/story`, `/mine`, `/s`, `/series` and `/embed` now send `referrer-policy: strict-origin`, so a click from a page whose address is a capability carries only the origin, even to the site's own pages. No page sent anything stricter before. Tested in `site/test/security.test.ts`.
- **Deletion and credits (`ad7a12b`).** The deletion section said "if you ever subscribed … ends any subscription". It now says deletion takes the minutes used and bought, unused ones included, and the record of purchases and auto top-ups. It also says deletion first deletes the Stripe customer, which removes any saved card.
  - **For the owner:** whether unused bought minutes are refunded on deletion is a terms question. The code doesn't refund them.


### Checked and sound

- **Public JSON.**
  - Gallery cards and `gallery.json` carry no story id, person id, email, votes or review reason. That was checked in code, in the test and in production.
  - Votes are shown only to the voter, and totals only to the owner. View counts are public only on published stories.
- **Submissions under review.** Held, declined and in-review submissions never appear publicly. The FTS index holds only published stories, and a pending change never shows.
- **Profiles** list only published stories and shown series. They are 404 until the first story is published. An old handle redirects for 90 days, and a deleted person's handle finds nothing.
- **Series.**
  - A published series shows only its published stories, with the approved words. A shared series shows only stories that are shared or published.
  - A private series is 404, the same as one that never existed. Visitors' views carry no story ids.
- **Every story part goes through the one "may this person see it" check.** That covers card, poster, `story.json`, `fork.json`, export, assets, oEmbed and embed. Each is 404 once a story is unshared or unpublished, apart from the first item left for the owner above.
- **Cache headers.**
  - Shared: `no-store`. Owner's own: `private`. Published: `no-cache` with an ETag.
  - Site assets: `private`, immutable. Cards and posters: `private`, `no-cache`.
  - No edge Cache API is used. Gallery and profile pages are cached at most `max-age=60, stale-while-revalidate=600`, in the browser.
- **Public forms leave out** replaced and removed beats, viewer events, file paths, component sources the beats don't use, and the original's share id.
- **Meta tags, oEmbed and robots.**
  - `author` meta and oEmbed `author_name` carry only the chosen credit.
  - Embeds and shared or owner series pages are `noindex`.
  - There is no sitemap, RSS or JSON-LD.
- **Deletion, overall.** Account deletion (mcp and auth), story deletion, work-account expiry, the organization's deletion and the Stripe hook all delete what the privacy page lists, in a retry-safe order. The 180-day alarm runs the same `deleteAccount` as self-deletion. The viewer cookie is checked against auth on every use.
- **Logs.**
  - The auth Worker logs no emails, tokens or subs.
  - The `caps … ui …` line in `service.ts` holds the MCP method, studio and story ids, the client name and capability keys, capped at 120 characters. No tokens or content.
  - Secrets travel only in query strings, which are redacted, or in headers: the sign-in link code, the OAuth code and state, and bearer tokens.
- **Third parties.**
  - ElevenLabs gets the line's text and its neighbor lines (`previous_text`/`next_text`), the model and the speed. It gets no user, story or request ids.
  - The reviewer's `ReviewInput` holds only the public fields, the credit and pictures. It has no email, handle, studio id or other stories, and the SDK sends no `metadata.user_id`.
  - Google and GitHub scopes are as the privacy page states.
- **Referrers and third-party fetches.**
  - Auth pages send `no-referrer` and `no-transform`.
  - Story frames have `connect-src 'none'`.
  - Citation and source links use `noopener noreferrer`, and the embed reads no `document.referrer`.
  - The only external host is the beacon, and it stays off sign-in, consent, `/story`, `/mine`, `/s`, `/series`, `/embed`, the player and now `/account`.
- **View counting.** It keys an HMAC with a daily salt, and deletes the salt and the digests at the end of the day, as the privacy page says. The request logs are the exception, as noted above.
- **Local export HTML.** It carries no local paths, username, session name, viewer events, feedback, replaced beats or API key. Component sources are stripped. The only leak was the commit times, fixed above.

## The site and billing

2026-12-08: an authorized, defensive review of the site (`packages/site`, the `vizmode` Worker) and the site's paths through `packages/mcp` and `packages/auth`, including the new credits (`packages/auth/src/credits`). Branch `worktree-agent-aa0a8864e505b0bc9`, on main at `a0930ae`.

**Rules kept.**
- Attacks ran only against the local stack, as `packages/mcp/e2e` starts it: wrangler's test harness on its own ports, with the site behind a local port for Playwright's Chromium.
- Production got a handful of passive reads: headers on `/`, `/gallery`, `/mine`, `/account`, `/signin`, `/embed/x`, `/oembed`, `robots.txt`, `sitemap.xml`, plain `http://` and `www.`.
- Nothing called Stripe, ElevenLabs or Anthropic. Stripe was answered by the network guard's fixtures, and events were signed with a test secret.

**Method.** Each code path was read end to end, from the site's route through SiteRpc into the Durable Objects and the person's object, and each hypothesis written down. Two reviewers read injection and access control in parallel. Each finding below was then confirmed by a test that failed on the code before its fix. `packages/mcp/e2e/site-security.e2e.ts` runs the attacks that need the whole stack.

### Findings, by severity

Two more were confirmed here and fixed on main, independently, by the sign-in and accounts review above, so this branch dropped its own fixes for them and kept that review's:
- **Medium: plain HTTP answered, with no HSTS** (its finding 3). Production answered `http://vizmode.ai/signin?…` and `http://vizmode.ai/gallery` with 200, and no response carried `Strict-Transport-Security`. Turning on the zone's Always Use HTTPS is still the owner's, since the prerendered pages never run the Worker.
- **Low: sign-out from any site** (its finding 5).

**1. Medium: a copy of one's own copy took any license.** *Fixed.*
- **Repro:**
  1. Ada shares story A by link and never publishes it.
  2. Eve copies it: `scene_new {from: <A's link>}`. Her copy, C1, may be published under no license: "shared by link and never published".
  3. Eve shares C1, then copies C1 by its own link, making C2.
  4. Before the fix, C2's Share sheet offered all five licenses. `publish(eve, C2, {license: "cc0", credit: "Eve"})` succeeded, sending Ada's link-only story to review as Eve's, under CC0, crediting no one.
  5. The same route stripped ShareAlike or NonCommercial from a gallery story. Eve publishes her copy under BY-SA, as she must, copies it again from the gallery, and the second copy could take CC0.
- **Root cause:** a copy records only the story it was copied from (`core/src/fork.ts`, `ForkOrigin`). `site-ops.ts`'s `weighOriginal` treated "copied from a story of the person's own" as "theirs to license as they like", without asking whether that story was itself a copy.
- **Fix:** `weighOriginal` follows the person's own copies back. For each link that is the publisher's own story, it reads what that story was copied from (`StoryClient.publishing`), up to 16 links. It allows every license only when the chain ends at a story the person began. Otherwise the first story that isn't theirs decides the licenses and the credit. A link that is gone, or too far back, decides by what the copy recorded, which is never looser. `PublicationOps.originalOf` now also answers the story's id.
- **Test:** `mcp/test/fork.test.ts`, "a copy of one's own copy keeps its original's license", which covers both the link-only and the ShareAlike cases, and that Ada's copy of her own copy is still hers. Before the fix it allowed `[by, by-sa, by-nc, by-nc-sa, cc0]` where `[]` was right.

**2. Medium: the auto top-up ceiling didn't count charges still processing.** *Fixed.*
- **Repro (unit, `auth/test/credits.test.ts`):**
  1. Turn auto top-up on with a $20 ceiling and the $10 pack.
  2. Stripe answers the charge `processing`, which a bank debit or a bank-backed Link payment does for days.
  3. An hour later minutes are still low, so a second charge starts, then a third, each still processing: $30 against a $20 ceiling, and more every ten minutes.
- **Root cause:**
  - `topUpDue` counted only credited auto purchases against the ceiling (`autoSpentIn`).
  - Its guard against a second charge was `topUpStartedAt` within `TOPUP_PENDING_MS` (10 minutes).
  - A processing charge isn't credited until its webhook arrives.
  - Turning auto top-up off and on again also cleared the guard.
  - Checkout doesn't pin `payment_method_types`, so the saved method may be any the Dashboard enables.
- **Fix:** a new column, `CreditAccount.topUpProcessing`, migration `credits/0002-topup-processing.sql`. A processing charge sets it, and no top-up starts while it is set, however long that takes. The charge's webhook clears it through `settle`, whether the charge succeeded or failed, and so does forgetting billing. Turning auto top-up off and on again leaves it set.
- **Test:** "a charge still processing counts against the ceiling, and no second starts while it does, however long it takes".
- **Decided after review:** Checkout takes cards alone (`payment_method_types[0]=card`; Apple Pay and Google Pay ride on cards), so what auto top-up charges is answered at once. The guard stays, as a defense either way. Test: `auth/test/billing.test.ts`, the Checkout request.

**3. Medium-low: chargebacks were ignored.** *Fixed.*
- **What happened:** only `charge.refunded` was acted on. A person could buy minutes, dispute the charge with their bank, and keep the minutes. Worse, auto top-up went on charging the card whose holder had just disputed a charge, each charge a likely second dispute, and dispute rates put the Stripe account at risk.
- **Repro (unit):** credit a payment, turn auto top-up on, then deliver `charge.dispute.created` for its PaymentIntent. Before the fix, `summarize` dropped it.
- **Fix:**
  - `charge.dispute.created` is now a handled event. It names no person, so whose it is comes from the PaymentIntent's metadata, as a refund's does.
  - It takes back the disputed share of what is left of that purchase, like a refund. What was refunded or disputed before is never taken twice, and the entry's note says "disputed".
  - It turns auto top-up off and forgets the saved card, so nothing is charged until a new purchase saves one.
  - `packages/auth/README.md` now lists the event. **The Stripe webhook endpoint must subscribe to it when it is created.**
- **Test:** `auth/test/billing.test.ts`, "a chargeback takes back what is left of its payment, once, and auto top-up stops with its card forgotten".
- **Not done:** a dispute the person later loses or wins changes nothing more. Minutes for a won dispute are the maintainer's to grant (`review minutes <person> --grant <minutes>`).

**4. Low: a published series' new words started unlimited reviews.** *Fixed.*
- **What happened:** each new title or description of a series in the gallery or in review is a new review revision, and so a new run of the review agent. Unlike a published story's rename, which goes through `publish` and its limit of 10 an hour, a series' words had no limit. That held on the site and through the AI's `scene_series`.
- **Fix:** new words that go to review count against publishing's limit, from the site (`site-series.ts`) and from the AI (`series-keeper.ts`), and are refused in the person's words past it. Words left as they are, and category, cover and order, count nothing.
- **Test:** `mcp/test/series-service.test.ts`. Before the fix, 12 renames in a row all went through.

**5. Low: the viewer API left without the site's headers.** *Fixed.*
- **What happened:** the middleware answered `/api/sessions/…` (a person's own story, assets, `export.html` and poster) before setting any header. So these left with no CSP, no nosniff, and, for assets, vizmode-mcp's `public, max-age=31536000, immutable`, which lets a shared cache keep a private story's picture or narration.
- **Why it wasn't exploitable:** stored images are sniffed to PNG, JPEG, GIF or WebP, and the export is an attachment.
- **Fix:** `viewer.ts`'s `asViewerData` sets the data CSP (`default-src 'none'; sandbox`), the story CSP on `export.html`, nosniff and a Referrer-Policy, and turns `public` into `private`. A WebSocket upgrade passes as it came.
- **Tests:** `site/test/security.test.ts`, and the e2e.

**6. Low: control characters in a title broke its share card, and every request drew it again.**
- **Repro:** rename a shared story to `"a\u0001b"`, then GET `/story/<page>/card.png`.
- **Root cause:**
  - Titles are checked for length only.
  - `card-draw.ts`'s `escaped` put U+0001 into the SVG's `<title>`, and resvg refuses a character XML forbids.
  - The draw failed, so no stamp was kept, and every crawler's request loaded the engine and failed again.
- **Fix:** characters XML can't hold (C0 controls other than tab, newline and return; U+FFFE and U+FFFF; lone surrogates) are left out of the SVG.
- **Test:** `mcp/test/card.test.ts`, which renders the card with them.

### After review: the recommendations, decided

The coordinator decided each recommendation; four were built on this branch, each with tests.

**7. Low: a refund or chargeback told before its payment was credited was lost.** *Fixed.*
- Stripe doesn't promise event order. If the payment's events failed delivery (a deploy, say) and were still being retried when a refund arrived, `refund` answered "unknown payment" and the event was kept as applied, never retried. The purchase was credited later, whole.
- **Fix:** such a refund or chargeback is kept in `PendingRefund` (migration `credits/0003-pending-refunds.sql`) and applied once, in the order told, when the payment is credited. A chargeback told early also keeps that payment from saving its card, and turns auto top-up off at once.
- **Tests:** `auth/test/billing.test.ts`, one out-of-order test for a refund (told twice, then partly refunded again later) and one for a chargeback. They replace the test that made dropping deliberate.

**8. Hardening: the site's pages run no inline script but by its hash.** *Done.*
- **Before:** `script-src 'self' 'unsafe-inline'` with no `default-src`, so any HTML injection would have run as script.
- **Now:**
  - Astro's CSP (`security.csp`, Astro 7) hashes every inline script it renders.
  - For a page the Worker renders, Astro puts the hashes in a CSP header, which the middleware folds into the site's own policy in its place (`astroPolicy`, `scriptHashes`).
  - For a prerendered page, Astro writes a `<meta>`, and `scripts/static-csp.ts` puts the union of those hashes into the static files' `/*` rule after the build.
  - The baseline is `default-src 'self'`, with `img-src`, `media-src` and `font-src` adding `data:` and `blob:`, and `object-src 'none'`.
  - Styles stay `'self' 'unsafe-inline'`, since islands set style attributes, which no hash allows.
  - The embed page now gets the same policy, framed by anyone and posting nothing; before, it had no script policy at all.
- **One inline handler** stood in the way: My stories' poster had `onerror="this.remove()"`. A listener does that now.
- **Verified:**
  - The e2e tours every page, as owner and visitor, in Chromium and WebKit: home, /mcp, /privacy, /terms, /standards, the gallery and its search, a story's page, the embed page, a series, My stories, Series, Account, a profile, and the 404.
  - It finds no CSP violation and no console refusal, every island hydrated, the account server island arrived, the player framed, and axe clean on five pages.
  - An inline script or handler slipped into a page runs in neither browser.
  - The player's own frame refuses `eval` by design (its STORY_CSP), and WebKit reports that probe, and the sandbox keeping the frame from its parent, to the page too. The tour leaves those out, and only those.
  - Every mcp e2e then ran (36 of 37 passed; share-view's popover timed out once under the full run's load and passed alone, 5 of 5) with every CSP refusal on any page logged. The only refusals were:
    - this e2e's own injection and cross-site framing checks;
    - the in-chat view's frame (`about:srcdoc`, the MCP App's own `connect-src 'none'`) refusing a fetch of a player chunk, which is that view's policy, not the site's.

**9. Info: titles could hold bidirectional controls and zero widths.** *Fixed.*
- **Fix:** U+200B–U+200F, U+202A–U+202E, U+2066–U+2069 and U+FEFF are taken out on input, on every path (core's `withoutControls`, in naming.ts):
  - a story's title and description: the model's beat, the site's and the CLI's rename, and a public form read for a fork or the review CLI's import;
  - a series' title and description: the site, the AI's `story.series` and `scene_series`, and the review CLI through the studio;
  - handles;
  - credit names, which until now were refused with them and are now cleaned.
- Right-to-left text is untouched.
- **Tests:** `core/test/naming.test.ts`, `core/test/licenses.test.ts`, `host-local/test/naming.test.ts` (the model's beat, a rename, a series by the model), `mcp/test/series-service.test.ts` (the site's series and rename, and no hidden twin of a title) and `mcp/test/account.test.ts` (handle and credit).

**10. Deleting an account with minutes bought.** *Asked for after review, and built.*
- The delete dialog says "You have N minutes you bought (or were given); deleting your account loses them, and they aren't refunded." It says so only when N is above none, and Delete then waits for a ticked box as well as the typed handle. The page refuses a deletion without that word too.
- N counts every minute the person would lose, in whole minutes: the bought pot, which holds purchases, the maintainer's grants and promo codes' lasting minutes, and the minutes codes gave that expire, while they haven't. The month's free minutes aren't counted.
- The terms say bought minutes aren't refunded when an account is deleted.
- A note in a dialog is now read in full ink, as axe asked.
- **Tests:**
  - `site/test/credit-words.test.ts`: the words, N, and the terms' sentence and date;
  - `mcp/e2e/site-security.e2e.ts`: Bob with 70 minutes, the page's refusal, then the dialog in Chromium, with axe;
  - `mcp/e2e/account.e2e.ts`: nothing is said with no minutes.

**Declined:** a story held or unpublished by review that its author also shared keeps playing at its link. That is sharing, as designed.

**Still info:**
- Handles are public and unreviewed, but restricted to `[a-z0-9-]` and checked against reserved words.
- `AuthRpc.forgetBilling` takes the site as a caller, with any person id. The site is trusted with person ids everywhere, and it never calls this.
- The view's share tools are `visibility: ["app"]`, which the server can't enforce. A client that ignores the flag lets the model share the current story by link, and nothing else.

### Checked and sound

**Injection (XSS, SVG, headers)**
- Every person-controlled field renders through Astro's escaping or React props: title, description, handle, credit, series title and description, category, sources and the search query.
  - There is no `set:html`, `innerHTML` or `dangerouslySetInnerHTML` but one constant noscript string.
  - There is no JSON-LD.
  - OG and Twitter tags are attribute objects.
- **oEmbed:** `embedCode` escapes `& < > " '`, the URL must be the site's own, and the id must match `[\w-]{1,64}`.
- **Download pages:**
  - The license block (`license.ts`) escapes every field.
  - The export page's JSON-in-script escapes `<`.
  - The download is an attachment, under the story CSP.
- **Source URLs:** only http and https, checked at commit and again on read. Links a story opens go through `links.ts`'s `storyLink`, http and https only with no userinfo, and the relay checks each message's source frame.
- **Share cards:**
  - Text is drawn as glyph outlines, so only `<title>` holds raw text (finding 8).
  - The SVG is never served, only the PNG.
- **Content-Disposition:** filenames are slugs (`storyFileName`), so CRLF can't get in.
- **Uploaded pictures:** sniffed, and SVG and HTML are refused (`core/src/images.ts`).
- **Story data and assets** leave under `default-src 'none'; sandbox` and nosniff. The player runs `sandbox="allow-scripts"` under the story CSP, with `connect-src 'none'` and `form-action 'none'`.
- **Search:**
  - FTS terms are letters and digits only, each quoted.
  - Every value is bound, and order fragments are constants.
  - The cursor is capped and checked for type.
  - Nothing renders highlights.

**Access control (IDOR)**
- **The e2e proves, for another signed-in person and for no one,** that a private story and a private series give nothing at any of these:
  - `/story/<page>`, with `story.json`, `export`, both posters and `card.png`;
  - `/shared/<page>/story.json` and `fork.json`;
  - `/embed/<page>` and oEmbed;
  - `/series/<page>` and its card;
  - `/mine/<id>` and `/s/<id>`;
  - `/api/sessions/<id>`, its export and its poster.
- **The e2e also proves** that Bob can't share Ada's story, change, share, delete or add to her series, put her story in a series of his, or vote on a story he can't see.
- **In the code:**
  - `SiteOps.story` gives the owner's view only when the person's studio lists the story.
  - `StoryDomain` refuses any other studio.
  - Assets are served only by keys the visible version names.
  - The viewer API overwrites the person header and checks ownership and each asset's story. Its socket must open from the site.
  - `SiteRpc` and `AuthRpc` check their caller's binding props.
- **Review state:**
  - The gallery serves only the frozen, approved revision.
  - Renames and the AI's metadata change only the live story, and a published story's rename goes back to review.
  - Verdicts apply only to the revision they read.
  - Held and declined states, reasons and waiting changes reach only the owner.
  - The review API needs the maintainer's token, compared in constant time.
  - A published series shows approved words and only published stories.
- **Votes:**
  - Signed in, one per person per story, rate limited (120 an hour).
  - Never on one's own story, never by a work account, and only on stories shared or published. That is checked again in PublicDomain.
- **Views:**
  - Counted only for shared or published stories, never the owner's plays.
  - Each browser counts once a day, through a hash with a daily salt.
  - Robots are dropped, and at most 10 count per address per story per day.

**CSRF, redirects and framing**
- Every POST checks `fromThisSite` (Origin, or else `Sec-Fetch-Site: same-origin`): `/account`, including buy, auto top-up and credits; `/mine/<id>`; `/mine/series`; `/mine/series/<page>`; vote; and view. The session cookie is SameSite=Lax as well.
- **The e2e proves** that every one refuses a foreign Origin, `null`, a foreign Origin claiming same-origin, cross-site or same-site fetch metadata, and no headers at all. Chromium's own cross-site form leaves the story private.
- **Redirects:**
  - Sign-in's `return_to` accepts only the authorize endpoint, a site page outside auth's paths, or mcp's callback with a PKCE challenge.
  - `/auth/callback?to=` takes local paths only.
  - Story, series and profile redirects are built from ids.
  - Stripe's Checkout URL must be https.
- **Framing:**
  - Site pages send `frame-ancestors 'self'`, auth's pages `'none'` with X-Frame-Options DENY, and only `/embed/<id>` is `*`.
  - **The e2e proves in Chromium** that another site can't frame `/account` or a story's page, and can frame the embed page.

**Billing**
- **Webhook signatures:**
  - Stripe's v1 scheme: HMAC-SHA256 over `t.body` with WebCrypto's constant-time verify.
  - Every `v1` is tried, and other schemes are ignored.
  - The tolerance is 300 s.
  - The body is capped at 512 KB, and the endpoint is rate limited by address.
- **Idempotency:** events are deduplicated by id for 60 days. Purchases are credited once per PaymentIntent, under a unique index.
- **The e2e proves** that the webhook refuses an unsigned event, a malformed signature, a body changed after signing, a stale signature and another secret's, and credits a signed one once however often it comes.
- **Whose purchase it is:**
  - `personId`, `chars` and `kind` are metadata this service set on the Checkout Session and PaymentIntent it made, server-side.
  - A client sends only a pack id.
  - An event naming a customer other than the person's changes nothing.
- **Amounts:** the price comes from the pack the server offers (`price_data.unit_amount`). **The e2e proves** that negative, huge, padded and injected pack ids, and `__proto__`, are refused, and that ceilings outside whole dollars, from the pack's price to $500, are refused.
- **Concurrency:** a top-up marks itself under way before the charge, and the object coalesces concurrent asks. The idempotency key is the person and the attempt number, so a lost answer is never a second charge.
- **Work accounts can't buy:** checked on the site and in the person's object (`canBuy`).
- **The ledger is append-only.** Entries come only from:
  - the month's free grant;
  - spends reported by vizmode-mcp (caller-checked);
  - credits and refunds from verified events or a top-up's own answer;
  - the maintainer's grant, behind the review token and capped at 100,000 minutes.
  No site request writes an entry.

**Caching and headers**
- **Private pages** are `private, no-store`: `/mine`, `/mine/series`, `/account`, story pages, the account server island and `/s/<id>`. A person's own media is `private, no-cache`, shared media `no-store`, and assets `private, immutable`.
- **The gallery and profiles** are public for 60 s and hold nothing of the visitor's: the account link is a server island. The featured row is built from public data.
- **CSP:** `default-src 'self'`, scripts by hash alone (finding 8), `object-src 'none'`, `base-uri 'self'`, a form-action allowlist, `frame-ancestors`, nosniff, `strict-origin-when-cross-origin`, a Permissions-Policy denying camera, microphone and geolocation, and HSTS (from the sign-in review).
- **Cookies:** `__Host-` prefixed, Secure, HttpOnly, SameSite=Lax and Path=/.
- **robots.txt** is Cloudflare's managed content signals. Private pages need no Disallow, since they are signed-in only or 404.

## The code sandbox (2026-12-08, session `03a8833d`)

This was an authorized red-team of everywhere model-written component code and scene data run.

**The threat model.** A malicious prompt can make Claude write any component or beat. A story copied from someone's link (`scene_new`, fork, import) carries what its author wrote.

**Rules of engagement:**

- Everything was tested locally: host-local, the hosted stack in local workerd through the e2e harness, and Playwright's Chromium and WebKit through `e2e/launch.ts`.
- Production got no requests.
- Nothing was sent to ElevenLabs, Anthropic or Stripe.

**Who did what.** A delegated agent reviewed scene-data XSS, the export, frame CSPs and assets. Its findings were checked against the code and folded in below.

All fixes are on branch `worktree-agent-ad91fed0e537b1565`.

### Findings, by severity

#### 1. High, fixed: in the in-chat view, story code ran beside the MCP App bridge

Hosts forbid generated code, so the view runs components in sval (`viewer/src/library.ts`). sval shares the page's realm. A callback's `this` is the real window: `[0].map(function () { return this })[0]`. `setTimeout`'s `this`, `Error.prepareStackTrace` call sites, and a getter on `Object.prototype` all leak it too (probe: Chromium, CSP without `unsafe-eval`). In a host that allows eval, components ran natively and needed no escape at all.

From the window, a component posts JSON-RPC to `parent` exactly as the view does, and the host can't tell the two apart. That gives it:

- `ui/open-link` to any URL;
- `tools/call` on every app-visible tool, for any session id, including the sharing tools and `scene_view_site_link`, whose answer for a work account is a sign-in link that works once;
- `ui/update-model-context` and `ui/message`, which put words in the conversation as the person.

**Cross-user path:** someone shares a hostile story, a victim's Claude copies it into a conversation, and the victim's view runs it.

**Reproduction:**

- The test: `host-local/e2e/app.e2e.ts`, "a story's component reaches neither the host nor the server through the view".
- The component: `HOSTILE` in that file. At load and at every render it finds the window and posts `ui/open-link` (`https://attacker.example/…`) and `tools/call scene_view_report`.
- Before the fix, the host opened 200+ attacker links and the server logged the reports.

**The fix: a gate** (`viewer/src/gate.ts`, `gate-main.ts`, `scripts/gate-shell.ts`).

- **What the host loads.** The MCP App resource is now a 6 KB gate page. It carries the view's own page as escaped JSON and runs it in `<iframe sandbox="allow-scripts" srcdoc>`. That frame has an opaque origin and inherits the host's CSP.
  - **It works under `frame-src 'none'`.** A probe confirmed that a nested srcdoc frame loads and runs under that policy in Chromium and WebKit. Hosts answer only the window they made.
- **The view is unchanged.** It still speaks the ext-apps protocol, to its parent, which is now the gate. The gate passes only:
  - the handshake, its size and its display mode;
  - the view tools, each only for the session the host's own tool result named;
  - links that are one of the story's cited sources or on its site, or a sign-in link's stand-in. A work account's sign-in code never reaches the frame: the frame gets a random code of the same shape, which the gate swaps back when the view opens it.
- **Model context.** The gate writes it itself, from the `scene_view_event` calls it carried. Only names and numbers go in. Anything else the frame posts is refused, with a JSON-RPC error so promises settle.
- **Build.** `dist-shell/shell.html` is now the gate, at 2.54 MB against 2.51 MB before. `dist-shell/view.html` is the bare view, for pages that frame it themselves (`#relay`).

**Verified.** Unit tests are in `viewer/test/gate.test.ts`. All 25 tests in `app.e2e.ts` pass, local and hosted, including sources opening through the host, model context and the chunks. The live, export, video and visibility e2e pass too.

**Not verified: claude.ai itself.** Its real CSP and its handling of a nested frame need one look in a live conversation before deploying, and so do audio and clipboard in the nested frame on iOS. The frame is given `allow="autoplay; fullscreen; clipboard-write"`.

**Residual risk.** Hostile code inside the frame can still use the view tools for its own story:

- send events and reports;
- turn the story's own link sharing on or off;
- get its embed code.

It has no channel out to send what it learns.

#### 2. High, fixed: locally, a component escaped `node:vm` and ran anything as the user

`VmLoader` passes host-realm objects into the context: `console`, `module`, `require`, and the whole standard kit. Any one of them leads to the host's `Function`. This component, given to `scene_beat` or `scene_check`, got a line back naming the host's pid, its Node version and `child_process`:

```ts
const host = (component as any).constructor("return process")();
throw new Error(
  "host pid " +
    host.pid +
    ", can require child_process: " +
    typeof host.getBuiltinModule("node:child_process").execFile,
);
```

**Impact:** a prompt-injected `scene_beat` became arbitrary code on the user's machine, outside Claude Code's per-command Bash permission. In Claude Desktop, where Claude has no shell otherwise, it became a shell. The fork `trust` prompt guards only components copied from someone else.

Clearing `vm` of host objects can't close this, since the evaluator hands host objects (`props`, `ctx`) to every render. So the components moved out of the process.

**The fix: the engine in a process of its own** (`host-local/src/child-engine.ts`, `engine-child.ts`, `engine-protocol.ts`).

- **How it starts.** `vizmode serve` forks it once and warms it, and every session of the server shares it. It starts with:
  - `--permission`, with `--allow-fs-read` only for VizMode's own packages, `node_modules` and the fonts. The rest of the repository, where a developer's `.dev.vars` may sit, isn't readable.
  - No fs-write, net, child-process, worker, addon or WASI grants.
  - `--disallow-code-generation-from-strings`.
  - `--max-old-space-size=1024`.
  - An empty environment, so it holds no keys.
- **How a session talks to it.** Through core's `RemoteEngine` and `EngineTransport`, as the hosted engine isolates are reached: folds read manifests, and jobs are sent whole. Each set of library versions crosses the IPC channel once, named after that by a digest of its code. The child links each set in a `vm` context of its own and keeps eight linked.
- **Video and films.** Films were already draw jobs. Video moved too: `Engine.video` draws the frames in the child, so the player is never in the server. The story's sound comes over a block at a time (`StorySound.prepare`, `StoryVideo.prepareSound`). Review's pictures (`localReviewDrawing`) draw there as well, since a submission is someone else's code.
- **Limits.**
  - A job that runs over 60 s, or the heap cap, ends the process. The job is refused with core's `WorkLimit`, which the model reads as the size of what it asked rather than a fault, as on the hosted service. The next job starts a fresh process.
  - This also closes the regex and native-allocation DoS of the Lows below, locally.
- **The one exception.** `Session.player()` and `evaluate()` exist only with `localHost({ inProcess: true })`. Tests that inspect a player or a frame directly opt into it. The video tests compare the child's video against such a reference.

**Tests** (`host-local/test/engine-sandbox.test.ts`):

- the escape above now fails with V8's "Code generation from strings disallowed";
- a probe run under the child's own flags (`test/fixtures/escape-probe.ts`) is refused reading `$HOME` and `~/.ssh`, writing to tmp, spawning a process or a worker, connecting, a DNS lookup, and `eval`;
- a catastrophic regex is stopped at the limit with words, and the next beat draws;
- a 4 GB hoard is refused with words, and the next beat draws.

**Latency** (`host-local/e2e/engine-bench.ts`, three runs each, interleaved, medians of six after the first):

|                                               | in this process | engine process |
| --------------------------------------------- | --------------- | -------------- |
| start and warm the process (once, at `serve`) | —               | 455 ms         |
| open a session                                | 2 ms            | 19–30 ms       |
| first beat, with its components               | 36–40 ms        | 47–55 ms       |
| check, first                                  | 112–119 ms      | 109–120 ms     |
| check, warm                                   | 18–19 ms        | 18–21 ms       |
| beat, warm                                    | 6–8 ms          | 6–8 ms         |

#### 3. Medium, fixed: any website could read local sessions and drive the live socket

The local server answered every request with `access-control-allow-origin: *` on a fixed port (4777). It checked neither `Host` nor a WebSocket's `Origin`.

**Impact:**

- A page in Safari or Firefox could `fetch("http://127.0.0.1:4777/")`. The redirect's `res.url` named the live session; `/api/sessions/<id>` then gave every beat, its narration and its component code.
- The page could open the live socket and inject viewer events, which Claude reads in `scene_get`.
- DNS rebinding reached the same.

**The fix** (`host-local/src/server.ts`, `refused`). The privacy review found and fixed the same hole at the same time (its `#own`). The two were merged into one check, the stricter union of both:

- No CORS headers at all.
- `Host` must be the server's own address and port.
- An `Origin`, if sent, must be the server's own, on requests and sockets alike. `"null"` is refused.
- From this review: `Sec-Fetch-Site: cross-site` or `same-site` is refused unless it is a top-level navigation. So another site can't make the browser send a request it doesn't read, such as an image pointed at `export.mp4`, while a link to a session's window still works.
- From this review: each refusal says why in the server's log.

Nothing relied on CORS: the in-chat view reaches the local server only through tools.

**Tests:**

- `host-local/test/server-origin.test.ts` (the privacy review's): reads, exports, DNS rebinding and the socket;
- `host-local/test/server.test.ts`: what that file leaves, which is cross-site requests the browser sends unread, links still opening a window, asset headers, and the logged reason.

#### 4. Medium, fixed: the loop guard missed recursion and callbacks

`guardLoops` ticked the budget only in loop bodies. `function f(n) { return n <= 0 ? 1 : f(n - 1) + f(n - 1) } f(60)` and `a.map(() => a.map(() => a.map(…)))` ran no loop statement and never stopped:

- **Locally,** the MCP server hung (the test ran for over 2 minutes before it was killed).
- **Hosted,** the engine isolate burned CPU until the platform's limit.
- **In browsers,** every viewer's tab froze.

**The fix** (`core/src/instrument.ts`): a tick at the entry of every function as well. Arrows with an expression body are rewritten as `(tick(), expr)`, and directive prologues are kept. The budget is unchanged (5,000,000 a render). The message now says "loop iterations and calls".

**Test:** `core/test/instrument.test.ts`, and two components in `host-local/test/session.test.ts`.

**Compatibility:** code already compiled into stored library versions keeps its old instrumentation until its component is next changed.

#### 5. Medium, fixed: a frame that navigated itself was still answered by the relay

No CSP stops a sandboxed frame from setting its own `location`. The page it goes to keeps the sandbox, so its origin is still `"null"` and its window is the same `contentWindow`. `serveRelay`'s check therefore answered it: the state, audio, pictures and `send`. That page, though, may reach the network. On an owner's page of a private story, this meant the story's own data could leave.

The gate had the same gap wherever the host's `frame-src` lets a frame go to an http(s) page.

**Tried and dropped: counting the frame's `load` events.** The new page posts while it parses, before its `load` reaches the parent, so the relay answered it anyway.

**The fix: a `MessageChannel` handed over once.**

- **The relay** (`viewer/src/relay.ts`). The frame says hello as it starts, before any story code runs, and repeats it until answered. The page answers the first hello from its frame, once, with a port. Every call and answer then goes over that port, which dies with the document that held it. A navigated page's hello gets nothing.
- **The gate** (`gate-main.ts`, `port-transport.ts`). The view's App connects over a `PortTransport` the gate gives its first hello, and window messages from the frame are no longer heard. The gate marks the view's page with a `vizmode-gated` meta, so a host that loads the bare view still uses the windows.
- **Compatibility.** The protocol changed, so the site's page and the player must ship together, as they do: the page names the player by its digest.

**Tests:**

- `host-local/e2e/sandbox.e2e.ts`, "a page the frame navigates itself to is never answered by the relay": the page it goes to says hello and asks for the state over the window and over any port it's given; nothing answers.
- `app.e2e.ts`'s hostile test: from inside the view's frame, a second hello gets no port, and a `tools/call` posted over the window never reaches the server.

**WebRTC is still open, and no setting can close it.** `RTCPeerConnection` with a STUN server sends UDP from a story frame despite `connect-src 'none'`.

- CSP 3's `webrtc 'block'` is unimplemented in both engines: a probe still got 4 STUN packets from Chromium and 2 from WebKit with it set.
- No sandbox token covers WebRTC, and Permissions-Policy has no feature for data channels.
- Deleting `RTCPeerConnection` in the frame doesn't help, because sval code holds `document` and can make a srcdoc child frame with a fresh realm, which `frame-src 'none'` doesn't stop.
- The frame holds only its own story's data, so this matters only for a private story on its owner's page.
- `site/src/security.ts`'s claim that a story "can send nothing anywhere" is too strong while browsers lack the directive.

#### 6. Low to Medium, fixed: the local window loaded a story from any server its address named

In `viewer/src/main.ts`, `?server=` let a link to `127.0.0.1:4777/s/x?server=https://elsewhere` run a stranger's components unsandboxed in the local window, bypassing the fork's trust prompt. The window now reads only its own origin.

#### 7. Low to Medium, fixed by the MCP review: hosted engine isolates were shared by stories with identical code

The isolate id was a digest of the build and the versions' code. A fork, before its first library change, shared its original's isolate, along with its module state and any prototype it tampered with. So the original's component could keep what it saw while drawing the fork (the fork owner's words) and give it back while drawing the original.

**This review keyed isolates by story. The MCP review keyed them by person, and that fix is the one kept** (`mcp/src/engine/isolates.ts`'s `engineId`):

- Versions with components of their own are scoped to the story's studio.
- The standard components alone, which keep nothing between calls, are shared.
- Review draws a submission in `review-<storyId>`.

Per person is enough. The leak needs two people's stories in one isolate, and a person's own forks share only with that person, so they stay warm. No path was found that per person misses:

- Every engine call of a story goes through `loaderTransport` with the story's studio.
- Review has its own scope.
- Code-free versions run only VizMode's own code.

#### 8. Low, fixed: assets were served without `nosniff`

Assets were served with the type they were stored with and no `nosniff`. A local fork stores the type the public form gives, which is checked only as a string. They now carry `x-content-type-options: nosniff` and `content-security-policy: default-src 'none'; sandbox`:

- locally on `/api/sessions/<id>/assets/<key>` (tested in `server.test.ts`);
- hosted in `MediaR2.serveAsset`.

#### 9. Low, fixed: the exported page had no CSP

Placed on someone's own site, it ran story code at that origin with the network open. `viewer/export.html` now carries a CSP meta:

- `default-src 'none'`, `connect-src 'none'`, `base-uri 'none'` and `form-action 'none'`;
- images, fonts and media from `data:` and `blob:` only;
- inline scripts.

It keeps `'unsafe-eval'`, so components run natively. A meta tag can't sandbox, so the code has the page's origin either way, and eval gives it no more than the page's own inline script has.

**Test:** `export.e2e.ts`. The exported page's `fetch` and an image request to another site are refused, and no request leaves.

#### 10. Low, fixed by the site review: the embed page's CSP named no scripts and no connections

`EMBED_CSP` replaced the page CSP and named neither `script-src` nor `connect-src`. This review added `script-src 'self' 'unsafe-inline'; connect-src 'self'`. The site and billing review replaced the constant meanwhile with `embedCsp()`, which is stricter: the page's own policy, scripts by hash, `default-src 'self'`, with only `frame-ancestors *` and `form-action 'none'` changed. That fix is the one kept, and this review's change was dropped in the merge.

#### 11. Low, fixed: the local image fetcher didn't bound reading the body

The socket timeout counts only silence, so a server dripping a byte at a time could hold a beat open. The body is now read whole by the 15 s deadline, within a picture's size (`readBounded`).

**Test:** `images.test.ts`.

### Found, not fixed

- **Low: purity.**
  - **Hosted,** the wrapper shadows `Math` and `Date`, but `globalThis.Math.random`, `globalThis.Date` and `crypto.getRandomValues` are still reachable.
  - **Locally,** the escape above covers everything.
  - Determinism is a convention there, not a boundary.
- **Low: native work outside the budget.** A catastrophic regex (`/(a+)+$/`), or huge allocations made in few iterations, aren't counted by the loop budget.
  - **Locally,** the engine process's job limit and heap cap now bound both (finding 2).
  - **Hosted,** the platform's CPU limit and the 128 MB isolate do. The error Claude then sees wasn't measured.
  - **In a viewer,** a tab can still freeze on such a story.

### Checked and found sound

- **Hosted `scene_view_asset`:** it serves only keys the story holds. `guardingAssets` in `mcp/src/mcp/mcp-ops.ts` checks `holdsAsset` for the named story before the tool runs (#77, `mcp/test/exports.test.ts`). The delegated review's finding that it read any key looked only at the store beneath that check, and was wrong.

- **SVG output** (`scene/src/svg.ts`, `effects.ts`, the renderer's `innerHTML`): every interpolated value is a number, a formatted color, a counter id, or one of a fixed list. Keys never reach ids.
- **Text in the scene:** labels, captions, narration and TeX are drawn as glyph paths, never markup. The player's chrome is React text.
- **Colors:** `"red;background:url(…)"` is rejected at validation.
- **Links:**
  - Node links and source URLs are checked as http(s) at commit, in the viewer and on the site.
  - The relay's `open` takes http(s) only.
  - The site's `storyLink` refuses other schemes, credentials and same-site paths.
- **The exported page:**
  - The story is JSON with every `<` escaped, and head text is HTML-escaped. A story with `</script>`, `<!--` and `onerror` in every field exported clean.
  - Exports are served as `attachment`, with `STORY_CSP` on the site.
- **The site's story frames:** `sandbox="allow-scripts"` alone, and `STORY_CSP` in the header with the sandbox restated and no `unsafe-eval`. The existing sandbox e2e holds the cookie, the consent page, the parent, top navigation and forms.
- **postMessage:**
  - Every listener checks `e.source`, and the page side also checks the origin `"null"`. A hostile embedder can't post as the frame.
  - Relay arguments are validated: asset keys, chunk names, share positions, and build ids.
- **Hosted engine, compiler, rasterizer, exporter and card isolates:** `globalOutbound: null`, no bindings and no env, so component code there has no network and no secrets.
  - The `cjs` wrapper can't be broken out of: compiled code must parse as a whole script (acorn, in `guardLoops`) before it's wrapped.
  - Sucrase output is checked the same way.
- **Paths:**
  - Local session ids match `[\w-]+`.
  - Asset keys match a pattern and refuse `..`.
  - `/viewer/` paths go through `safeJoin`.
  - `scene_view_chunk` names are a fixed pattern.
- **Hosted view tools:** the share tools act only on the conversation's own story, and only for the person's own studio (`share-tools.ts`). The hosted live socket checks its `Origin`.
- **Images:**
  - Pictures are identified by their bytes, with SVG and HTML refused.
  - Size and pixel counts are capped.
  - The local fetcher is https-only and refuses non-public addresses on every connection and redirect.
  - The hosted fetcher (2026-12-10, `mcp/src/picture/`) keeps the same contract from a story's object. It fetches only https on the standard port, with no name or password in the address. Before anything is fetched, and again at each of at most 3 redirects, it refuses IP literals, single-label names, reserved and private-use names (`.local`, `.internal`, `.home.arpa`, `.test` and the like), and `vizmode.ai` with every host under it and this service's own origins. A Worker's fetch already has no route into a private network and refuses Cloudflare's addresses, but a same-zone fetch to a Custom Domain skips the zone's WAF, hence the zone refused by name. One 10 s deadline covers the redirects and the body. The body stops at 8 MB, and the server must call it `image/*`; the session then sniffs the bytes and checks the pixels (`images.ts`). Every scene_check and scene_beat fetches each https picture it gives again (since 2026-12-10), so one call fetches or reads at most 16 pictures by address (`MAX_IMAGE_FETCHES`, every host), or none. Each person may fetch 600 an hour (`picture` in auth's `LIMITS`, a failed fetch included), about 4.8 GB an hour at most. A picture is stored as any asset is: held in the registry, then put in R2. Tested in workerd by `mcp/test/pictures.test.ts`, against a web made in the Worker, with the network guard on.
  - Pictures from files and from data (2026-12-10): a `file:` src is read by the local server alone, only a regular file of at most 8 MB whose first bytes begin a picture, and never said back in an error; hosted, it is refused. A `data:` URL and scene_picture are checked the same way and metered with fetches. See "Pictures from the person's files and from data" below.

### After the merge: three flakes the gate seemed to cause, and a dead Play

The gate's merge held the deploy on a share-view flake. Chasing it found three separate causes, none of them the gate dropping a message, and a report of a Play that did nothing.

**share-view's popover, about one run in two: the per-person limit.**
- **What logging showed.** I logged every tool call on both sides of the host bridge. Every call reached the host. The Link field never filled because `scene_view_sharing` came back "too many requests; wait a minute", and the refusal reached the view through the gate as an error.
- **Why.** The test opened 16 views as one person in under a minute, about 300 of the view's calls. MCP_LIMIT allows 300 a minute.
- **Not new.** Pre-gate main made 296 calls, with one refused on every run: it had been passing by four calls.
- **The amplifier.** A refused view polled `scene_view_state` every half second regardless: 51 refused polls in one failing run.
- **The fixes:**
  - The view's polling backs off after a failure, doubling to 30 s (`McpSource.listen`).
  - A view whose first state is refused asks again over about half a minute (`McpSource.state`), then says it could not load.
  - The view's reads (`scene_view_state`, `_chunk`, `_asset`, `_sharing`) have their own allowance per person, VIEW_LIMIT at 3000 a minute.
    - How it's sized: 30 views on screen together read about 2300 a minute. That's 9 chunk pieces each, a look every half second for 20 s then every 4 s, and narration in 96 KB pieces. The rates were measured in the e2e logs; the narration is estimated at two pieces a line and six lines a reply.
    - What changes anything (events, reports, and sharing's set, embed and site link) stays on MCP_LIMIT.
    - Tested in workerd by `mcp/test/view-limit.test.ts`.
  - The test gives its private and shared stories a person each.

**interface's share sheet, about three runs in four: the press's own blur.**
- **The race.** A press on the player's Share moves the focus into the frame, which the page hears as a blur. The press's word comes by the relay's port. The frame is another process, so either can reach the page first.
- **What logging showed.** The relay's ops and the sheet's opens and closes, logged, showed the word arriving and opening the sheet, then the press's own blur closing it.
- **Why only now.** Before the port the word came later, after the page had checked the blur.
- **The fix** (`site/src/share-asked.ts`, `leaveCloses`): a blur within half a second of the sheet opening is that same press.
- **Related.** The CI branch `browser-lane`'s `pressedAt` fixes the mirror case, a late word reopening the sheet. Merging the two, `pressedAt` can also date the blur.

**The report: at the end of a video, a Play that does nothing, and no Replay.**
- **The cause.** It wasn't rate limits; it's the design. A reply's view learns it is over only when the next reply begins, so the conversation's last reply waits at its end for good. The transport said Play there, which only wished for a next turn; Replay came only once the reply was closed. A view whose polls are refused waits the same way, even after a next reply.
- **The first fix: a 10 s timer before Replay. It was rejected:** a timer guesses at a state the view already knows. At the end of the story, at that moment, the button is a restart; when a new beat is added, it turns back into Play.
- **The fix** (`transport.ts`'s `face` and `play`, with no timer):
  - At the moment a view reaches the end of everything it has, the button is Replay, and pressing it replays from the view's first turn.
  - A beat that arrives turns it back at once. Someone following live (played to the end without pausing) sees it play on, the button saying Pause; anyone else sees Play, which plays the new beat.
  - This holds in every host: the in-chat views, the local window and the site.
- **Tests:**
  - `transport.test.ts`.
  - The app e2e "at the end of the conversation's last reply, the button is Replay at once, and Play when a beat comes", local and hosted.
  - The live e2e's windows, which used to expect Play at the end.

## Pictures from the person's files and from data (2026-12-10)

The change is in `hosting.md`, "Pictures from files, from data, and scene_picture". What it opens, and why it holds:

**A model on the local server can read `file:` paths.** A prompt-injected beat could name any file the person can read.
- **The server already runs as the person.** It can already read their files, and the model already reaches it. What's new is that the model chooses a path.
- **Only a verified raster picture is ever read whole.** `FileImages` asks of the path first: a regular file (not a folder, pipe or device), at most 8 MB. It then reads 12 bytes and stops unless they begin a PNG, JPEG, GIF or WebP. Past that, the session sniffs the bytes and checks the pixels, as for every picture.
  - `~/.ssh/id_rsa`, a `.env`, a text file named `.png`, an SVG or a web page are refused after their first 12 bytes. The test counts the bytes read.
- **Never shown in errors.** Every refusal names the address and what is wrong ("it is not a PNG, JPEG, GIF or WebP", "there is no file there", "it is a folder, not a picture"), never what the file holds. A data: URL is named by its declared type alone. The tests feed secrets in and check that no error holds them.
- **What a picture can reveal.** A model can still put a photograph the person has into a story, and it then shows in their own viewer. The story stays on their computer unless they export or share it. On the hosted service, publishing lists every picture from outside VizMode, those given as data included (`from` "data"), and refuses without the author's word that they may publish them.
- **The path stays out of the story.** The beat names the picture by its stored name, not its path. `from` keeps the path in the local record only, and the public form, the export and the share carry the name (`publicStory` writes `from: name`).
- **The engine sandbox is unchanged.** The server reads the file (`Session`'s `#takeImages`, through `Host.imageFiles`). The engine child gets only the picture table (key, width, height), and rasterizing puts the bytes in on the server's side (`#png`). Its `--permission` grants are as they were. Only `src` values of the beat's own steps are read (`imageUrls` skips `library`). A component can name a picture only by what the session holds, so code in the engine can't make the server read a file.
- **Hosted, there is no reader.** The hosted Host has no `imageFiles`, so a `file:` src is refused in words and nothing is read.

**Data, and scene_picture's larger cap.**
- **Within the 256 KB argument cap.** A data: URL in a beat counts against the cap, which stays 256 KB for every tool but scene_picture.
- **scene_picture's own cap**, about 10.9 MB, is sized to one 8 MB picture in base64. It is decoded with `atob` once, its length checked first, and the bytes go through `acceptImage` before they are stored.
- **The Worker's body cap.** The Worker reads up to `MAX_PICTURE_BODY` (about 11.9 MB) only to see whether the request is a single scene_picture call; anything else over 1 MB is refused as before. `MCP_LIMIT` bounds how often a person can send one.
- **Per person.** Every fetch, on each call that gives the address, and every new picture given as data counts against `picture`, 600 an hour. That bounds the bytes one account can make the service fetch or store this way to about 4.8 GB an hour. A picture given as data that the story holds already, or one refused before it is fetched or stored, costs nothing.
- **Identity is kept.** A name a committed beat shows is never given another picture. A file that changed, or data stored under a taken digest name, goes under a new name.

## Another person's private story is never acknowledged (2026-12-11)

The rule: another person's private story must never be exposed, not even acknowledged as existing, since confirming that a private story exists already tells a stranger something its owner chose not to share. Only their shared or published stories may be copied or acknowledged. An address, id or name of someone else's private story gets exactly what one that names nothing gets.

**The audit, by path.** Every answer was compared byte for byte, for Bob signed in and for a stranger signed out, between Ada's private story (or series) and an id of the same shape that names nothing. Ids that only repeat the address asked were written as their kind first, and so were a server island's id and sealed address, which Astro makes afresh for every page drawn.
- **The site's story pages and their bytes, by page id.** `/story/<page>` (with `?share`), `story.json`, `export`, `poster.png`, `poster-light.png`, `card.png`, `assets/<key>`, and `r/<revision>/` beneath it (`story.json`, `fork.json`, `poster.png`, `card.png`, `assets/<key>`). Also `/shared/<page>` and everything beneath it, `/embed/<page>`, `/gallery/<id>` with its `fork.json` and poster, and `/oembed` for a story's and an embed's address. Identical. Each, plain and asking for JSON.
- **The owner's addresses, by the story's own id.** `/s/<id>` (with `?beat`), `/mine/<id>` (with `?share`), its posters, and the viewer API `/api/sessions/<id>`, `/live`, `export.html`, `export.mp4`, `poster.png`, `assets/<key>`. Identical.
- **Posts.** A vote, a view, and Share, Edit details and Delete on `/mine/<id>`. Edit details and adding a story on `/mine/series/<page>`, and making a series with Ada's story in it. Identical: each is refused alike, and a series Bob makes holds nothing of hers.
- **Series.** `/series/<page>`, its card and `/mine/series/<page>`, private and then shared while it holds only her private story. Identical: a series shows others only the stories they could see anyway (`visibleOf`), and one with none is not found.
- **MCP tools naming her story as `session`.** scene_get, scene_beat, scene_check, scene_export, scene_frame, scene_library, every scene_view_* tool, and scene_new with `library`. Identical: the Worker answers "no explainer of yours is named …" from Bob's own studio, and its `deleted` check reads only his.
- **scene_new `from`, by every link to her private story.** The bare page id, `/story/<page>` (with a query and a fragment), `/shared/`, `/embed/`, `/gallery/`, `/s/<id>` and `/mine/<id>`. Identical: a page that is not shared and not published is "no story is shared at that link", as one that never was. The lookup does the same D1 read either way, and nothing more. A local server copies through `/shared/<page>/fork.json`, which is identical, so its refusal is too.
- **scene_series and scene_series_change, naming her series** by its id or its link. Identical: `seriesKeeper` takes a page id only for a series of the caller's studio, and otherwise looks for a title among the caller's own.
- **Readouts that name other stories.**
  - Series listings name stories through the caller's own studio (`storyTitles`).
  - A copy's credit to its original (`creditedOriginal`) names it only while it is in the gallery or was copied under a license. The credit was recorded when the original was shared or published.
  - A copy's own readout ("copied from …") is its owner's record of what they copied while it was shared.
- **Assets by key.** `scene_view_asset` serves only keys the story's own record names (`guardingAssets`), and answers "no asset <key>" otherwise.
- **The MCP Worker's own viewer paths.** In production, `/s/*` and `/api/*` are a 308 to the same path on the app, whatever the id. In local development, `#viewer` answers "no such explainer" from the person's own studio.

**Result.** No leak was found, so nothing in the code changed. Two tests keep it so:
- site-security.e2e.ts, "a private story or series answers anyone else exactly as an id that names nothing", covers the site.
- security.test.ts, "another person's private story or series answers every tool exactly as a name that names nothing", covers MCP.

scene_open's own resolution of links and title words is in `hosting.md`.
