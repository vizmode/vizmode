# vizmode-auth

The hosted service's authorization server, run locally. MCP clients such as Claude Code get their tokens for [vizmode-mcp](../mcp/README.md) here, and people sign in here with Google or GitHub. Its routes are all on the issuer's origin, `https://vizmode.ai` in production. Nothing is deployed yet; its production configuration is ready ([Production](#production)).

## Run it

`pnpm --filter @vizmode/mcp dev` runs this Worker beside vizmode-mcp, which is how it is used. To run it alone on `http://localhost:8788`:

```sh
pnpm --filter @vizmode/auth dev
```

The first run makes `.dev.vars` with fresh random keys (`scripts/dev-vars.ts`). `.dev.vars.example` names every secret. Sign-in then goes through the stand-in provider, since no Google or GitHub client exists yet.

## What it does

**The authorization server** is workers-oauth-provider 1.x's `OAuthAuthorizationServer` (`src/oauth/oauth.ts`). It implements MCP's 2026-07-28 authorization:

- **Discovery.** RFC 8414 metadata at `/.well-known/oauth-authorization-server`. vizmode-mcp publishes the RFC 9728 protected-resource metadata that points here.
- **Clients.** A client may be known by its Client ID Metadata Document, which is how Claude Code connects, as `https://claude.ai/oauth/claude-code-client-metadata`. Dynamic registration at `/oauth/register` is the fallback MCP keeps for older clients.
- **PKCE** with S256, required of every public client.
- **Resources.** There is one resource, vizmode-mcp's origin, `https://mcp.vizmode.ai` in production, at whose root MCP is served (`src/oauth/oauth-resource.ts`). Every grant and token is bound to it (RFC 8707), written as the origin with no trailing slash. A client may name it with the slash, as a URL parser writes it, and its scheme and host in any case: the same resource. A request naming another resource is refused with `invalid_target`, the old `https://mcp.vizmode.ai/mcp` included, and a token bound to that one is refused by vizmode-mcp, so a client that had one signs in again.
- **Tokens.** An access token lasts an hour. Refresh tokens rotate on every use. The token a rotation replaced is taken again for 5 minutes, for a client's retry. After that, it revokes the grant, since whoever presents it is not the client (`src/oauth/oauth-refresh.ts`). A grant ends after 30 days unused, or a year after it was made, however often it is refreshed (`src/oauth/oauth-grants.ts`). A code presented twice revokes its grant.
- **Scopes.** One scope, `explainers`, covers every tool, since each acts only on the person's own explainers. `offline_access` adds a refresh token.
- **Storage.** Clients, grants and tokens live in `OAUTH_KV`, by hash. A grant's props, `{ personId }`, are encrypted with a key that only its tokens unwrap.

**The authorization endpoint**, `/authorize` (`src/authorize/`), is ours. It asks the library to check the request, and sends a browser that is not signed in to sign-in first. It then shows the consent page, unless this person already approved this client for as much:

- The page shows the client's name, its domain for a metadata-document client (a registered client's name is only what it says of itself), and the host the tokens go to, with a warning when that is this computer. It also shows who is signed in and what is granted.
- It is the library's safe consent in shape: a handle that works once, in the browser that opened the page. The request it approves comes from storage, never the form. The page is never framed and runs no script.
- Allow and Deny are answered with a redirect to the client. A browser holds a form's redirects to the page's `form-action`, so with `'self'` alone Chrome and WebKit both stopped there. The consent page's CSP therefore adds the client's redirect origin, which the library has checked against the client's registered URIs, and nothing else; every other page keeps `'self'`. A page that linked or refreshed to the redirect instead would put the code in its own markup, and add a page.
- Remembered approvals are a signed cookie bound to the person, the client, its redirect URI and the resource.

**Sign-in** (`src/signin/`) is our own, after MSL's LoginProvider and encrypted-state flow, with three changes:

- **The state is bound to the browser.** The state sent through the provider is sealed with AES-GCM (`VIZMODE_AUTH_KEY`). It carries the PKCE verifier for the provider's code, where to return, and the digest of a cookie this flow set. The callback accepts it only beside that cookie, within ten minutes.
- **A verified email is required.** Google's `email_verified`, or GitHub's primary email marked verified.
- **Return URLs are fixed.** Sign-in returns only to `/authorize` on this origin, or to vizmode-mcp's `/auth/callback`.

A person is a digest of the provider and its subject: Google's `sub`, or GitHub's numeric user id. The same email at two providers is two people until accounts can be linked on purpose. Linking by email alone would let whoever controls an address at one provider into the other's studio.

**Sessions** (`src/session/`, in each person's `PersonDomain`) are a cookie holding `<personId>.<secret>`, of which the object keeps only the digest. Each session is valid on one origin, its audience, for 30 days, and signing out deletes it.

A viewer on vizmode-mcp's origin is handed a session of its own:

1. The viewer sends the browser to `/signin` with the S256 challenge of a verifier it keeps in a cookie.
2. Once the browser is signed in here, it goes back with a code that works once, for a minute.
3. vizmode-mcp redeems the code with the verifier, over RPC.

**The RPC** (`AuthRpc`) is what vizmode-mcp calls over its service binding: `validateToken`, `viewer`, `redeem` and `endViewer`. The binding names its caller in `props`, which only a Worker's own configuration can set, and every call checks it.

**Rate limits**, per address: sign-in and `/authorize` 30 a minute, the token endpoint 60, registration 10, and Stripe's webhook 300. Auto-connect's grant from Claude's client is limited per issuer instead. The grant naming any other client is limited per address, since authenticating that client means fetching whatever metadata document it names.

**Transport.** On an https issuer, a request over plain HTTP is sent to HTTPS, and every answer carries HSTS (`src/util/transport.ts`). Sign-out takes posts only from this origin's pages or the site's.

## Auto-connect

Auto-connect is Claude's name for Enterprise Managed Auth: a Claude Team or Enterprise organization connects its members to VizMode with no sign-in and no consent screen (`src/ema/`). notebooks/hosting.md has the sources and the decisions.

- **The exchange.** Claude's client, `https://claude.ai/oauth/mcp-oauth-client-metadata/confidential_client`, posts a member's identity assertion (an ID-JAG) to `/oauth/token` with the JWT bearer grant, and authenticates with a client assertion signed by a key its metadata document's `jwks_uri` publishes (`private_key_jwt`). It gets VizMode's ordinary access token for vizmode-mcp, for an hour, with no refresh token. No other client may use the grant.
- **The checks.** workers-oauth-provider's experimental `enterpriseManagedAuthorization` checks the assertion: `typ` `oauth-id-jag+jwt`, ES256 or RS256, the signature against the issuer's keys, `aud` this issuer, `client_id` the client, `sub`, times within 60 seconds of skew, a lifetime of at most 5 minutes, and `resource`. Then `src/ema/ema-ops.ts` spends the `jti` once in the issuer's `IssuerDomain`, checks a registered tenant ID, and finds or makes the member's account. A refusal names the check that failed, for the admin running Claude's connection test.
- **Which issuers.** Any Claude-issued identity, `https://identity.anthropic.com/issuers/<id>`, matched exactly, with its keys from its own discovery document on identity.anthropic.com. So any organization turns auto-connect on by itself. An organization's own identity provider is trusted only once the maintainer registers its issuer: `pnpm --filter @vizmode/mcp review issuer add <url> --name "…" [--tenant <id>] --yes`.
- **Accounts.** A member's account is keyed within its issuer: a Claude member's by their email, lower-cased (`provider` `claude`, subject `<iss>#<email>`, the latest `sub` kept beside it for diagnosis), as Claude's docs ask; an identity provider's member's by `sub` (`organization`, `<iss>#<sub>`). Never across issuers, and never joined to a Google or GitHub account. So an organization reaches only accounts its own assertions made. Each issuer may make 100 accounts at once, then 100 an hour.
- **Limits.** The grant is limited per issuer, 600 exchanges a minute (`EMA_LIMIT`), once the client is known to be Claude's, and not per address, since every organization's exchanges come from Anthropic's few addresses. Other grants keep the per-address limit.
- **What admins enter.** In Claude's setup, choose Claude-issued and click Continue: nothing is needed in VizMode, and no tenant ID.

### Work accounts on the site

An account auto-connect made is a work account (`src/person/person.ts`'s `isWork`). PLAN.md, "Work accounts on the website", has the design; notebooks/hosting.md the reasoning.

- **The way in.** The member's in-chat view asks vizmode-mcp's app-only `scene_view_site_link`, which asks `AuthRpc.siteLink`. The person's object makes a code (`src/session/`'s `SiteLink`, migration `session 0002`): once, for 5 minutes, at most 30 an hour, and only while an assertion vouched for them within an access token's hour. The link opens `GET /signin/claude?code=…`, a card that spends nothing and names the account (`src/signin/signin-work.ts`); only its Continue, a same-origin `POST`, spends the code and sets `__Host-vizmode-session`. A second use ends the session the first opened. A browser already in the same work account goes straight on.
- **The session.** It ends 8 hours after the assertion behind the link, never later, and is renewed only by a new link. `signedIn` treats it as signed out, so `/authorize`, sign-in's chooser and the viewer handoff never act on it, and the person's object refuses a handoff for a work account. Signing in with a provider ends whatever session the browser held.
- **What the site learns.** `siteVisitor` adds `account` (`personal` or `work`), `sessionEndsAt`, and `organization`, a registered issuer's name.
- **No paid plan.** `checkout` refuses a work account.
- **Retention.** Each assertion sets the person's alarm to 180 days on; when it fires, it asks vizmode-mcp's `MemberRpc.expire` (the `MEMBERS` binding), which deletes the stories and then, through `closeMemberAccount`, the sign-in. A member can also delete their account on the site's Account page, which forgets the directory's entry too. `review member retention --yes` sets the alarm of accounts made before retention, once, after deploying it.
- **The maintainer's tools** (migration `issuer 0002`, `Standing`): `review issuer block|unblock <url> --yes` refuses the issuer's assertions (`access_denied`) and links and ends its members' sessions; `review issuer prove <url> --contact "…" --yes` gives an admin a code to enter as the Tenant ID, which the issuer's next assertion proves; `review issuer show` and `review issuer members` (each account's email, when made and last used, stories and shared links) follow. `review member find <email>` and `review member delete <person> --yes` delete one account at the member's or the organization's request.

## Usage, plans and billing

Each person's `PersonDomain` also keeps what they use of VizMode's costly work, their plan, and what Stripe said of their billing. Stripe is the source of truth for billing; the person's object is the source of truth for what they may use.

**Usage** (`src/usage/`), per person, per calendar month (UTC), in the object's own SQLite (`UsageMonth`):

- **Voice:** characters spoken, exactly, counted where speech is made (core's `#speak`, through vizmode-mcp's `SpeechMeter`). Speech found already made costs nothing.
- **Stories made:** a story's first committed beat, or a copy made by `scene_new`, counted once per story.
- **Exports:** pages made afresh. A page unchanged since its last export downloads without being made again, and is not counted.
- **Publications:** stories submitted to the gallery.

Videos are made in the person's own browser and cost the service nothing, so they are not metered.

**Admitting and reporting.** vizmode-mcp asks `AuthRpc.admitWork` once before the work, and the object answers exactly, since it serves one request at a time. Voice is admitted up to what is left of the month's allowance, less what other stories hold. What it admits is held (`UsageHold`, expiring after 15 minutes) until the story reports what it spoke. A story keeps what it did in its own storage and reports it with `AuthRpc.reportUsage` after the work, in batches. Each entry is numbered, so a report sent twice counts once (`UsageSource`), and a report that fails is sent again by the story's alarm.

**Limits on costly work** (`src/usage/usage-limit.ts`) are token buckets per person and kind, checked in the same admission. Each per hour:

| Work                         | Burst, and per hour |
| ---------------------------- | ------------------- |
| Voice                        | 24,000 characters   |
| New stories                  | 30                  |
| Pages exported afresh        | 30                  |
| Publications                 | 10                  |
| Checkouts and portals opened | 10                  |

**Plans** (`src/plan/`): free, or paid while Stripe says the subscription is `active` or `trialing`, or while the maintainer granted it by hand. Past due, unpaid, cancelled, incomplete and paused all fall back to the free allowance.

- **The allowances** are vars: `VIZMODE_FREE_VOICE_CHARS` (8,600, about ten minutes of narration) and `VIZMODE_PAID_VOICE_CHARS` (150,000, the paid plan's fair-use ceiling, about three hours). Both come from the cost model in `notebooks/costs.md`.
- **Past an allowance, nothing breaks.** New lines play with captions, narration already made plays as before, and the readout tells the model why in one line, with what the user can do. The texts are in vizmode-mcp's `src/usage/usage-text.ts`.
- **The maintainer** reads a plan with `pnpm --filter @vizmode/mcp review plan <person>` and grants or ends the paid plan with `--grant paid|none --yes`.

**Billing** (`src/billing/`) is Stripe, off until its keys exist:

- **Checkout** is a Stripe-hosted Checkout Session in subscription mode. Card details never reach VizMode.
  - The person's Stripe customer is made at their first checkout, with their verified email, and with their id in the customer's metadata, under an idempotency key. It is kept on their plan, so the link runs both ways.
  - The session names the person as `client_reference_id` and in the subscription's metadata, which is how each later event finds them.
- **The customer portal** (Stripe's) handles cards, invoices and cancelling.
- **The webhook,** `POST /stripe/webhook` on the issuer, exists only while billing is on.
  - **Verification.** It checks `Stripe-Signature` as Stripe documents the scheme: HMAC-SHA256 of `t.body` with the endpoint's secret, compared in constant time by WebCrypto's verify, any `v1` matching, other schemes ignored, and a five-minute tolerance.
  - **Applying.** A verified event goes to the person its object names, where it is applied once by its id (`StripeEvent`).
  - **Events acted on:** `checkout.session.completed`, `customer.subscription.created`, `.updated` and `.deleted`, `invoice.paid` and `invoice.payment_failed`.
  - **Order.** A subscription's snapshot is applied unless a newer one was, and an ended subscription is never revived, so out-of-order deliveries are safe. Invoices only mark a failed payment, and the subscription's own events set the status.
  - **Who it can touch.** An event for someone who never signed in, or naming another customer than the person's, changes nothing.
- **Deleting an account** must first call `AuthRpc.forgetBilling` (or the site's `SiteRpc.forgetBilling`). It deletes the person's Stripe customer, which cancels any subscription at once, then forgets the link and the events. It throws, changing nothing, if the person has a customer and Stripe can't be asked, so no account is deleted while still being charged.
- **The site's calls** are on vizmode-mcp's `SiteRpc`: `plan`, `startCheckout`, `openPortal` and `forgetBilling`, typed in `@vizmode/site/billing`. Checkout and the portal return to `/account` on the site.
- **Only verified webhooks and the maintainer change a plan.** No client call does, and every usage count is the person's own, from the Worker that did the work, never from a request.

## The pages

Every page a person sees here is drawn by `src/page/`: sign-in, the stand-in's form, consent, every error, signed out, and the root. Each is one card under VizMode's lockup, in the brand's type and colors (`brand/README.md`), light or dark as the system is. At a phone's width the card's edges go.

- **Nothing from another origin.** The fonts and Google's "G" are served by this Worker under `/signin/assets/`, a path production already routes here (`src/page/page-assets.ts`), and the CSP allows fonts and images from this origin only. `scripts/fonts.ts` cuts Inter and Google Sans into `assets/fonts/`, beside their licenses. Inter Display comes from `brand/fonts/`.
- **The provider buttons follow their owners' rules.** Google's follows its [sign-in branding guidelines](https://developers.google.com/identity/branding-guidelines): the "G" from Google's own bundle, unchanged, the light or dark theme's fill, stroke and text colors, Google Sans Medium at 14/20, and the guidelines' padding. GitHub's uses the Invertocat from [GitHub's logo files](https://brand.github.com/foundations/logo), in black or white only, on a button the same size as Google's.
- **Every error is designed.** `src/page/problems.ts` holds what each says: what happened, and what to do, in the brand's voice. Those that can be retried offer to start again for the same request.
- **Accessible.** One heading, labeled controls, visible focus, reduced motion, forced colors, and text that reflows at 400% zoom. axe finds no violation at WCAG 2.2 AA in Chrome or WebKit.

`src/page/page-style.ts` restates `brand/tokens.css` under the site's names (`packages/site`), following the system's theme as the site does, and its shared components (`.button`, `.note`, `.badge`) match the site's. To share one stylesheet, move its first two sections into `brand/` and import it in both.

## The stand-in provider

There is no Google or GitHub client yet, so sign-in is built and tested against a stand-in (`src/standin/`) that speaks the OAuth 2.0 and OpenID Connect Google does:

- an authorization endpoint whose form takes any email and name, with "verified" as a checkbox;
- codes bound to their PKCE challenge, redirect URI and client, each single-use;
- a token endpoint that authenticates the client by its secret;
- a userinfo endpoint answering `sub`, `email`, `email_verified` and `name`.

Sign-in reaches it through the same code as Google, as Requests and Responses handed to its handler in this Worker.

It signs in as anyone, so it answers only when all three hold:

- `VIZMODE_STANDIN` is `"1"`;
- the issuer is `http` on a loopback host, which no deployed issuer can be, since the library accepts `http` only there;
- the request itself came to a loopback host.

Otherwise its routes answer 404 and sign-in does not offer it. No committed config sets `VIZMODE_STANDIN`: `pnpm dev` and the tests pass it on their command lines, so neither a production deploy nor a mistaken plain `wrangler deploy` ships it. Production's `https` issuer closes the stand-in whatever else is set, and production routes nothing to `/standin/`.

## Tests

`pnpm test` at the root runs:

- `test/auth.test.ts`: this Worker in workerd under wrangler's test harness, as a client meets it by hand. It covers metadata, a registered client and a metadata-document client, PKCE, the resource indicator, refresh rotation, consent (forged, denied, remembered), sign-in's checks, the RPC's caller check, the stand-in's gate, rate limits, and a network guard that serves the tests' metadata document and refuses everything else.
- `test/auto-connect.test.ts`: the JWT bearer grant in workerd, with keys made in the test for Claude's client and each issuer: a good assertion, and the refusal for each way one can be wrong. `test/ema.test.ts` covers the pieces without a Worker.
- `test/work-session.test.ts`: work accounts on the site in workerd: the card, Continue, the 8-hour session, `/authorize` and the handoff treating it as signed out, a second use, a browser in another account, blocking, the proof, deletion, and retention by the account's own alarm. `test/site-link.test.ts` covers links and sessions with a clock, without a Worker.
- `test/providers.test.ts`: Google and GitHub at the HTTP boundary, with responses recorded in the shapes their documentation gives, and where sign-in may return.
- `test/production.test.ts`: this Worker under its production config, with `VIZMODE_STANDIN` set anyway, where the stand-in stays closed.
- `test/pages.test.ts`: every page and state (`test/pages.ts` lists them), as HTML: its headers, its markup, what it says, and escaping.
- vizmode-mcp's `test/worker.test.ts`: both Workers together, signing in with the MCP SDK's own OAuth support.
- vizmode-mcp's `test/production.test.ts`: the checks its deploy script runs on both production configs.

`pnpm e2e` at the root also runs:

- `e2e/pages.e2e.ts`: every page in Chrome and WebKit, dark and light, at a desktop's and a phone's width and at 400% zoom, with axe, and with no CSP violation. Allow, Deny and the stand-in's form land where they are answered, and a control page with `form-action 'self'` alone does not. `VIZMODE_AUTH_SHOTS=<folder>` keeps a screenshot of each.
- `e2e/flow.e2e.ts`: the whole flow through this Worker in Chrome, from an app's request to its redirect URI with a code, for an app on this computer and one on the web. WebKit keeps no `Secure` cookie on `http://localhost`, so it sees the pages alone.

## Production

`env.production` in `wrangler.jsonc` is what runs on `https://vizmode.ai`. It is deployed with vizmode-mcp, by vizmode-mcp's deploy script, never alone; [its README](../mcp/README.md#deploy-to-production) has the procedure and the whole checklist. What this Worker needs is below.

**Routes on the apex, `vizmode.ai`,** never the whole hostname, which the site (`packages/site`, the `vizmode` Worker) takes as its custom domain. A route outranks a custom domain on the same hostname, so these stay this Worker's beside the site:

- `vizmode.ai/.well-known/oauth-authorization-server*`
- `vizmode.ai/authorize*`
- `vizmode.ai/oauth/*`
- `vizmode.ai/signin*`
- `vizmode.ai/signout*`
- `vizmode.ai/stripe/webhook`

A route's pattern is matched against the query too, so each path that takes one ends in `*`. Every other path on the apex is the site's: `/` (once this Worker's own page, until the site existed), `/mcp`, `/gallery`, `/privacy` and `/terms` among them. Until the site is deployed, those requests reach the empty origin of the apex's placeholder DNS record and get a Cloudflare error page. `/privacy` and `/terms` are registered with Google's consent screen (#88), so they must be served before Google reviews it.

**The site's sign-in** is this Worker's session. The site is served on the issuer's host, so it receives the `__Host-vizmode-session` cookie sign-in sets, and asks `AuthRpc.siteVisitor` (a binding whose props name the caller `vizmode`) whose it is. `/signin?return_to=` may name any page of `VIZMODE_SITE_ORIGIN` other than this Worker's own paths, and `POST /signout` with such a `return_to` goes back there signed out.

**`www.vizmode.ai/*`** is routed here too, and this Worker answers it before anything else with a redirect to the same path and query on the apex: 301, or 308 for a method other than GET and HEAD. A route rather than a Redirect Rule keeps the redirect in this config, deployed and tested with the rest (`test/production.test.ts`), with nothing set by hand in the dashboard. Step 6 may move it to the app or to a Redirect Rule.

Routes need proxied DNS records, which they do not create: an `AAAA` record to `100::`, the address Cloudflare keeps for hosts with no origin, for each of `vizmode.ai` and `www.vizmode.ai`.

**Vars:** `VIZMODE_ISSUER=https://vizmode.ai` and `VIZMODE_MCP_ORIGIN=https://mcp.vizmode.ai`.

**Bindings,** with no ids: the first deploy creates the KV namespace `vizmode-auth-oauth-kv` for `OAUTH_KV` and the `PersonDomain` Durable Object, and later deploys keep them.

**A Google OAuth client** (Google Cloud console, APIs & Services):

1. Configure the OAuth consent screen. Its scopes are `openid`, `email` and `profile`, all non-sensitive.
2. Create an OAuth client ID of type **Web application**.
3. Set its authorized redirect URI to `https://vizmode.ai/signin/google/callback`. To try Google locally, also add `http://localhost:8788/signin/google/callback`.
4. Its id and secret are `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

**A GitHub OAuth app** (Settings, Developer settings, OAuth Apps):

1. Set the homepage URL to `https://vizmode.ai`.
2. Set the authorization callback URL to `https://vizmode.ai/signin/github/callback`.
3. Its client id and a generated secret are `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`.

An OAuth app has one callback URL, so trying GitHub locally needs a second app, with `http://localhost:8788/signin/github/callback`.

**Secrets.** Deploying fails while any of these six is unset (`secrets.required`). Set each in this directory:

```sh
pnpm exec wrangler secret put VIZMODE_AUTH_KEY --env production        # openssl rand -base64 32
pnpm exec wrangler secret put VIZMODE_CONSENT_SECRET --env production  # openssl rand -base64 32
pnpm exec wrangler secret put GOOGLE_CLIENT_ID --env production
pnpm exec wrangler secret put GOOGLE_CLIENT_SECRET --env production
pnpm exec wrangler secret put GITHUB_CLIENT_ID --env production
pnpm exec wrangler secret put GITHUB_CLIENT_SECRET --env production
```

Production's two keys are new ones, not those in `.dev.vars`. Before the first deploy the Worker does not exist, and the first `secret put` asks to create it as an empty Worker that answers nothing: say yes. Never set `VIZMODE_STANDIN`; the deploy script refuses a Worker that has it.

### Billing

Billing is off until three things exist: the secrets `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`, and the var `STRIPE_PRICE_MONTHLY`. Until then nobody is offered paying, the webhook route answers 404, and everyone is on the free plan unless the maintainer granted otherwise. Neither secret is in `secrets.required`, so a deploy without them succeeds; the deploy script says on its plan whether billing will be on. Start in test mode, with test keys, and switch every value to live ones together.

1. **The product and its price,** in Stripe's dashboard: a product "VizMode" with a recurring monthly price (and a yearly one, if offered). Put the price ids (`price_…`) in `wrangler.jsonc`'s `env.production.vars`, `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_YEARLY` (empty if none). The deploy checks refuse anything else there.
2. **The customer portal,** in Stripe's dashboard (Settings, Billing, Customer portal): turn it on, with cancelling and updating payment methods allowed, and its return link the site's `https://vizmode.ai/account`.
3. **The webhook endpoint:**
   - **Where:** in Stripe's dashboard (Workbench, Webhooks), a destination for your account's events at `https://vizmode.ai/stripe/webhook`.
   - **Payload:** snapshot events, at API version `2026-11-18.endive`, the version `src/billing/stripe.ts` pins.
   - **Events:** only `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid` and `invoice.payment_failed`.
   - **Its signing secret** (`whsec_…`) is `STRIPE_WEBHOOK_SECRET`.
4. **The secret key:** a restricted key (`rk_…`) is enough and safer than the full secret key. Give it write access to Customers, Checkout Sessions, and Customer portal; and read access to Subscriptions and Prices. It is `STRIPE_SECRET_KEY`.
5. **Keep both secrets** in `~/.config/vizmode/secrets/`, beside the others and outside the repo, as `stripe-secret-key` and `stripe-webhook-secret`. Set them here:

```sh
pnpm exec wrangler secret put STRIPE_SECRET_KEY --env production      # from stripe-secret-key
pnpm exec wrangler secret put STRIPE_WEBHOOK_SECRET --env production  # from stripe-webhook-secret
```

6. **Deploy** with `pnpm --filter @vizmode/mcp deploy:production`. Its plan's "Billing:" line should say on.

**Trying it locally** in test mode: put a test key and the secret `stripe listen --forward-to localhost:8788/stripe/webhook` prints in `.dev.vars`, a test price id in the top-level `STRIPE_PRICE_MONTHLY` (not committed), and run `pnpm dev`. The tests need none of this: they sign fixture events with a test secret and fake Stripe's API (`test/billing.test.ts`, `test/usage.test.ts`, and vizmode-mcp's `test/billing.test.ts`).
