# Security

Red-team reviews of the hosted service, one section per area, each by the agent that did it. Every confirmed finding has a severity, a reproduction against the local stack, its root cause, and a fix with a test that failed before it.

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
