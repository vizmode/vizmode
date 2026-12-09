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
- **Limits are per account.** Every limit (voice: 24,000 characters an hour and the monthly allowance; stories: 30 an hour; exports: 30 an hour; agent reviews: 5 a day; `MCP_LIMIT`: 300 a minute) is per person, and accounts are free. Spend scales with the accounts someone makes. The interim production allowance of 1,000,000 voice characters a month per person is the largest exposure.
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
   - **Commit.** `efbc85a`.
2. **Medium: series review records outlived deleting the series, and their R2 files outlived deleting the account.**
   - **Cause.** Review keeps a series' input under `reviews/<page>/`: its title, its description, and its stories' titles. It keeps the reviewer's answer there too. `PublicDomain.forgetSeries` deleted neither the R2 files nor the Verdict and ReviewTask rows. `forgetStudio` deleted the rows but not the files.
   - **Effect.** The maintainer's verdicts route still answered a deleted series, with the owner's studio id.
   - **Fix.** Both now delete the rows and the files, as story deletion does.
   - **Test.** `review-agent.test.ts`, "deleting a series, or its person's account, deletes what review kept of it".
   - **Commit.** `d19fbe3`.
3. **Low to medium: a half-done series deletion left a public page that no retry could remove.**
   - **Cause.** The studio's transaction deletes the row and then tells the PublicDomain. If telling failed, every later delete was refused with "no such series among yours".
   - **Fix.** The site's delete, once it has proved the page is the person's, now finishes the PublicDomain's side.
   - **Test.** `series-service.test.ts`, "a deletion the PublicDomain never heard of is finished by deleting again". It reproduces the state by deleting the studio's row in place.
   - **Commit.** `aabd3b0`.
4. **Low: a review still running when its story was deleted left files no one could delete.**
   - **Cause.** The agent's answer, and any pictures still being drawn, were written after deletion had cleared `reviews/<story>/`.
   - **Fix.** A review that settles and finds its story or series gone now deletes what review kept of it.
   - **Test.** `review-agent.test.ts`, "a story deleted while the agent reviews it…". It uses a new `FIXTURE:SLOW` marker on the fixture reviewer.
   - **Commit.** `1228360`.
5. **Low: feedback text went to Workers Logs twice in full.**
   - **Cause.** Core's log line and the sink each wrote the report, the sink with its story's title and the studio id.
   - **Effect.** Workers Logs keeps lines for 7 days, past clearing the report and past deleting the account. The privacy page says both remove the report's words.
   - **Fix.** The sink logs the report only when storing it failed, which is when the log is the only copy. Otherwise it logs only the key. Core logs the words only for a host that keeps no reports.
   - **Test.** `feedback.test.ts`, "a report's words stay out of the Worker's log". It reads the harness's `getLogs()`.
   - **Commit.** `2c57fbd`.
6. **Low: shared and published stories said when their author worked.**
   - **What leaked.** Every beat's `committed` and every picture's `added` time, to the millisecond. They appeared in `story.json` and `fork.json` and in the exported HTML, hosted and local.
   - **Fix.** What leaves the author now carries `UNDATED`, the epoch. `undated` and `undatedStory` are in core. A player only asks whether a beat is seconds old.
   - **What doesn't move.** The publication digest is still taken over the record, so no published revision moves.
   - **Old exports.** Hosted export pages are made again once (`revisionOf` gains `undated: true`). That counts one export against each person who downloads again.
   - **Not covered.** Snapshots kept before this fix keep their times in `story.json` until the story is next published.
   - **Tests.** `sharing.test.ts` (shared and published content), `fork.test.ts` (the public form) and `host-local/test/export.test.ts`.
   - **Commit.** `a22dc0d`.
7. **Low: an untitled story downloaded as `vizmode-<story id>.html`.** That applied from its share link and the gallery as well as for its owner. The story id is the time the story was begun, and the page id exists to keep it hidden. The file is now `vizmode-story.html`. Tested in `exports.test.ts`. Commit `43c815b`.
8. **Low: the analytics beacon ran on `/account`.** That page is signed in and shows the email. The module's own comment and its test said the beacon never goes on a signed-in page. Tested in `site/test/analytics.test.ts`. Commit `28382ea`.
9. **Low: `~/.vizmode` was 0755 and its files 0644.** Any other user of the computer could read every story, `feedback.jsonl` and the server log; on macOS the `staff` group holds them all. The command now makes the home 0700 before writing, and narrows an existing one. Tested in `cli.test.ts`. Commit `8cb1819`.
10. **Low: the hosted viewer's assets went out `public, max-age=31536000`.** They are served only to the cookie holder whose story holds them, so they are now `private`, as the site already sends. Tested in `exports.test.ts`. Commit `cd0d0f3`.

### Found, left for the owner

These are design or wording decisions, so they are proposed rather than made.

- **Medium: a story's share link is its gallery address.** One page id serves both (`story-page.ts`, `share-ops.ts`).
  - **Reproduction** (stack helpers, as in `sharing.test.ts`):
    1. Share a story, then publish it and approve it.
    2. Commit another beat.
    3. Unpublish it.
    4. `stories("story", page, null)` now answers `access: "shared"`, and `story.json` carries the unreviewed line.
  - **Effect.** After a published and shared story leaves the gallery, anyone who saw the gallery card can still play it at that address, as it now stands, unreviewed beats included. A review hold or decline does the same.
  - **The share sheet misleads.** For a published story that isn't shared, it says "Only you can watch this story." Its "Create link" button then shares the public gallery address. "Stop sharing" says "The link and every embed of it stop working" while the gallery keeps serving that address.
  - **The privacy page.** It says the link "isn't listed anywhere".
  - **Options:**
    - when a story leaves the gallery while unshared, give it a new page id, so a link made later isn't the address the gallery listed;
    - or say it in the sheet and on Unpublish, and offer Stop sharing there.
  - **Proposed privacy wording,** added to "Sharing, embedding and publishing":
    > "A story's link is the address of its page. Once a story has been in the gallery, its link is the address the gallery showed, so if you take it out of the gallery while it is shared, anyone who has that address can still watch it as it now stands. Stop sharing it to end that."
  - `sharing.test.ts` ("the share stays") currently asserts this behavior as intended.
- **Low: sharing again restores the old link.** After Stop sharing, sharing again brings back the same link and every old embed (`share-ops.ts`). An owner who stopped because a link leaked restores it silently.
  - **Options:** a new id for an unpublished story shared again, or a Rotate action.
  - **Proposed wording,** for the "Stop sharing?" dialog and the privacy page: "If you share it again later, the same link works again, for everyone who had it."
- **Medium (operational): assets from before the registry.** With the registry unsealed, assets stored before it are never deleted (`asset-ops.ts`; `deletion.test.ts:231` asserts this). That breaks "its copies are deleted with it".
  - **Fix:** the backfill, then `review assets seal --yes`, which is already waiting on the owner.
  - **Until then, proposed wording:** "Narration and pictures stored before December 6, 2026 are deleted once the service finishes its first full sweep of storage."
- **Medium (wording): request logs.** All three Workers set `invocation_logs: true`. Cloudflare's invocation logs keep request metadata and headers for 7 days: likely the IP address, the user agent and the derived location.
  - **Not verified.** Whether the IP header is redacted was not checked in the dashboard.
  - **Conflict.** The privacy page describes only "request logs, kept without query strings". It also says view counting keeps "never the address or the user agent", and that "nothing we keep can be traced back to you".
  - **Options:** set `invocation_logs: false` on the site Worker, which serves `/story/<id>/view`, or change the words.
  - **Proposed wording,** for "How long we keep it":
    > "the service's request logs, for finding faults and abuse: 7 days. Each entry holds the address asked for, without its query string, your IP address, your browser's user agent and the approximate location Cloudflare derives from the address, and may name your account's internal ID and the story asked for."
  - **And in "Votes and views",** after "never the address or the user agent", add: "(the service's request logs, kept 7 days, record the address and user agent of every request, as above)".
- **Low (wording): what Stripe would receive.** `stripe.ts` sends `email`, `name`, `metadata[personId]` and `client_reference_id`. Billing is off.
  - **Proposed wording:** "Stripe would receive your payment details directly, and from us your email address, your name if your provider gave one, and your account's internal ID, so that the subscription is tied to your account; …"
- **Low (wording): what Anthropic receives about series.**
  - **What the code sends.** For a series under review, `verdict-ops.ts` sends the series' title, its description, its shelf, and the titles of its published stories. Unpublished members are correctly left out.
  - **Proposed addition** to the Anthropic bullet: "When you publish a series, it also receives the series' title and description and the titles of its stories already in the gallery."
  - **Retention.** The retention line could read: "a published story's or series' review … until the story or series is deleted".
  - **Workflow history.** It keeps each step's output, the reviewer's answer included, for Cloudflare's retention period, believed to be up to 30 days. Proposed: "the review's working record in our host's workflow history: up to 30 days".
- **Low (wording): local use does reach the service.** "VizMode run on your own computer … sends nothing to us" is not quite true: `scene_new` from a share link fetches `fork.json` from vizmode.ai with a plain GET.
  - **Proposed:** "…sends nothing to us, unless you ask it to copy a story shared on vizmode.ai, which it fetches from us as a browser would."
  - **Rate limiting.** IP rate limiting also covers the site's pages (`site/src/limits.ts`). Proposed: "…limit how often one address can call sign-in, the endpoint and the site's pages".
- **Low (wording): feedback in the story's history.** A report is also kept in its story's events (`core/src/tools.ts`, by design, as `feedback-store.ts` says). Clearing the report leaves that copy, which goes with the story.
  - **Proposed:** "…and clearing a report deletes its content, except the copy in the story's own history, which goes when the story does."
- **Low: drafts nobody can see.** Explainers that never showed a beat but hold a checked component, a library or a picture are "kept" by the 7-day sweep (`story-ops.ts emptiness`). They are never listed in My stories, so the person can't delete them, and they stay until the account goes.
  - **Proposed:** sweep drafts never shown after 30 days idle, and say so.
- **Low: the home page's featured stories are a committed copy.** `site/src/featured.json` and `site/featured/*.png` are fetched once by `scripts/featured.ts`.
  - **Effect.** If an author unpublishes or deletes their account, the title and posters stay on the home page and in git history until the script is rerun.
  - **Options:** feature only the maintainer's stories, or check each one is still published at render.
- **Low: in-house leftovers.**
  - **Escalation reasons.** A report's `escalatedReason` survives account deletion by design (`feedback.ts`); consider nulling it when the disposition is "deleted".
  - **Legacy triage records.** `feedback-triage/` R2 objects from before the index are never deleted; about 6 in production. A one-off delete closes it.
  - **The last sweep.** `closeAccount`'s final sweep is logged and never retried if it fails (`site/src/account.ts`).
  - **Proof contact.** `Standing.proofContact`, the contact of an organization admin, is kept with no stated retention.
- **Low, unconfirmed: internal referrers.** The site sends `strict-origin-when-cross-origin`, so a same-origin move from `/story/<unlisted id>` to a page with the beacon carries the full path as its referrer. Cloudflare Web Analytics may record internal referrers.
  - **Fix if it does:** `referrer-policy: strict-origin` on `/story`, `/mine`, `/s`, `/series` and `/embed`.
- **Local leftovers.** `vizmode delete` leaves video and HTML exports under `$TMPDIR/vizmode-export-*` and the session's id in `~/.vizmode/logs/server.log`. `feedback.jsonl` is kept on purpose.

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
