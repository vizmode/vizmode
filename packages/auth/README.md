# vizmode-auth

The hosted service's authorization server. MCP clients such as Claude Code get their tokens for [vizmode-mcp](../mcp/README.md) here, and people sign in here with Google or GitHub. Its routes are all on the issuer's origin, `https://vizmode.ai` in production. It is live, deployed with vizmode-mcp ([Production](#production)), and runs locally beside it ([Run it](#run-it)).

## Run it

`pnpm --filter @vizmode/mcp dev` runs this Worker beside vizmode-mcp, which is how it is used. To run it alone on `http://localhost:8788`:

```sh
pnpm --filter @vizmode/auth dev
```

The first run makes `.dev.vars` with fresh random keys (`scripts/dev-vars.ts`). `.dev.vars.example` names every secret. Sign-in then goes through the stand-in provider. Google and GitHub sign in locally only with clients of your own for `localhost` ([Production](#production) says how).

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
- **No minutes to buy.** `buyMinutes` refuses a work account, and the out-of-minutes line never offers it.
- **Retention.** Each assertion sets the person's alarm to 180 days on; when it fires, it asks vizmode-mcp's `MemberRpc.expire` (the `MEMBERS` binding), which deletes the stories and then, through `closeMemberAccount`, the sign-in. A member can also delete their account on the site's Account page, which forgets the directory's entry too. `review member retention --yes` sets the alarm of accounts made before retention, once, after deploying it.
- **The maintainer's tools** (migration `issuer 0002`, `Standing`): `review issuer block|unblock <url> --yes` refuses the issuer's assertions (`access_denied`) and links and ends its members' sessions; `review issuer prove <url> --contact "…" --yes` gives an admin a code to enter as the Tenant ID, which the issuer's next assertion proves; `review issuer show` and `review issuer members` (each account's email, when made and last used, stories and shared links) follow. `review member find <email>` and `review member delete <person> --yes` delete one account at the member's or the organization's request.

## Usage, minutes and billing

Each person's `PersonDomain` also keeps what they use of VizMode's costly work, their voice minutes, and what Stripe said of their payments. There is no subscription: free minutes each month, and packs bought once, never without the person there (PLAN.md, "Paying for voices"). Stripe is the source of truth for payments; the person's object is the source of truth for their minutes.

**Usage** (`src/usage/`), per person, per calendar month (UTC), in the object's own SQLite (`UsageMonth`):

- **Voice:** characters spoken, exactly, counted where speech is made (core's `#speak`, through vizmode-mcp's `SpeechMeter`). Speech found already made costs nothing.
- **Stories made:** a story's first committed beat, or a copy made by `scene_new`, counted once per story.
- **Exports:** pages made afresh. A page unchanged since its last export downloads without being made again, and is not counted.
- **Publications:** stories submitted to the gallery.

Videos are made in the person's own browser and cost the service nothing, so they are not metered.

**Admitting and reporting.** vizmode-mcp asks `AuthRpc.admitWork` once before the work, and the object answers exactly, since it serves one request at a time. Voice is admitted up to what is left of the person's minutes (this month's free ones and those bought), less what other stories hold. What it admits is held (`UsageHold`, expiring after 15 minutes) until the story reports what it spoke. A story keeps what it did in its own storage and reports it with `AuthRpc.reportUsage` after the work, in batches. Each entry is numbered, so a report sent twice counts once (`UsageSource`), and a report that fails is sent again by the story's alarm.

**Limits on costly work** (`src/usage/usage-limit.ts`) are token buckets per person and kind, checked in the same admission. Each per hour:

| Work                          | Burst, and per hour |
| ----------------------------- | ------------------- |
| Voice                         | 60,000 characters   |
| New stories                   | 30                  |
| Pages exported afresh         | 30                  |
| Publications                  | 30                  |
| Checkouts                     | 10                  |
| Pictures from outside VizMode | 600                 |

**Voice minutes** (`src/credits/`) are a ledger: every change to a person's minutes is an entry appended to `CreditEntry`, never one edited, and what is left is their sum, so it is exact by construction. Minutes are what a person reads; underneath they are characters actually voiced, re-voicing included, at 860 a minute (`CHARS_PER_MINUTE`, the measured ~14.35 a second).

- **Free minutes** are granted for a calendar month (UTC) the first time the month is touched, as one `grant` entry. They refill each month and don't accumulate: last month's leftover is simply not this month's.
- **Spends** take this month's free minutes first, then bought ones, as one `spend` entry per pot and month for each usage report. Voice a story spoke past what was admitted (a report after its hold expired) is recorded against the free minutes, so bought minutes never go below none and nothing voiced goes unrecorded.
- **Purchases** are credited once per Stripe PaymentIntent (a unique index), whichever says first that it was paid: Checkout's completion or the PaymentIntent's success. What was charged is kept tax included, since refunds and chargebacks are of that. Bought minutes never expire.
- **Refunds** take back the refunded share of a purchase's minutes, once per amount (Stripe says what was refunded in all), and never more than is left: minutes already spent aren't owed back.
- **Chargebacks** take back the disputed share as a refund does; one that closes with the money VizMode's again (won, an inquiry closed, or prevented) gives back what it took, once (an entry of kind `restore`, "Restored" in the history).
- **Early fraud warnings** refund, at once, the share of the payment whose minutes are left unspent, and take those minutes back before Stripe is asked, so none can be spent meanwhile. The refund is planned once (`FraudRefund`), under a random idempotency key kept there; a retry later than Stripe keeps keys for (24 hours) first looks for the refund by the key in its metadata. Refunding a small charge an issuer warned of is cheaper than the dispute it would become (Stripe's "How disputes work").
- **Nothing is bought without the person there.** There is no auto top-up: Stripe's Managed Payments, which sells every pack, takes no charge off session. When minutes run low, every surface that shows them says so (the account badge, the menu's row, Account, the model's readout), and the person buys a pack if they choose.
- **Pricing is configuration** (`src/credits/credits.ts`, `pricingOf`): `VIZMODE_FREE_MINUTES` (10) and `VIZMODE_PACKS` as `minutes:cents` (`30:500,70:1000,150:2000`), each falling back alone to the credits model's numbers (`notebooks/costs.md`). Packs are priced before tax: Checkout adds sales tax or VAT where it applies. The deploy checks refuse a pack under $5, where Stripe's fixed fee takes too much.
- **Out of minutes, nothing breaks.** New lines play with captions, narration already made plays as before, and the readout tells the model why in one line, with where the user can buy minutes. The texts are in vizmode-mcp's `src/usage/usage-text.ts`.
- **Plans, carried over.** The plan aspect's rows became minutes once, on each object's next wake (`migrations/credits/0001-initial.sql`): the Stripe customer carried over, a paid plan the maintainer granted became 150,000 characters of bought minutes, and the `Plan` table was dropped (`migrations/plan/0002-into-credits.sql`). Usage history (`UsageMonth`) is untouched.
- **The maintainer** reads a person's minutes with `pnpm --filter @vizmode/mcp review minutes <person>` and gives minutes, which never expire, with `--grant <minutes> --yes`.
- **Promo codes** (`src/promo/`, `src/redemption/`, `src/guard/`) give free minutes, or take a percent or an amount off one pack. The maintainer makes each in production with `review promo create`; the repository holds the capability and never a code. notebooks/costs.md, "Promo codes", has the design and the protocol.
  - **One `PromoDomain` per code**, named by the code trimmed and upper-cased, keeps its definition (kind and amount, total uses, uses per account, start and end, whether work accounts may use it, a private note, paused) and every use, so its count is exact and concurrent redemptions can't pass it. A code no one made answers as unknown and keeps nothing; a paused code answers exactly as one that doesn't exist. The directory lists the codes.
  - **The person's object decides each use** (`PromoRedemption`): written pending before the code is asked, so it counts against the per-account limit at once; then committed or released, once. Free minutes are a ledger entry of kind `promo`, in bought minutes' pot if they never expire, or a lot of their own (`pot = 'promo'`) if the code says they expire, spent after the month's free minutes and before bought ones. A discount is reserved when its Checkout opens (priced at the discount, open 31 minutes, the code's use in its metadata, never the code), committed when the webhook says the pack was paid for, and released when the session expires, a delayed payment fails, or the person starts another checkout with the same code (the earlier session is expired first). A discount that would take a pack below Stripe's 50 cents is refused.
  - **Recovery.** A use the person's object never decided is asked about by the code's alarm once its hold runs out (2 minutes for free minutes; the session's end plus five minutes for a checkout), and the person's object answers what it decided, releasing a redemption still pending by then. Every step is idempotent by the use's id.
  - **Deleting an account** first has every code the person used forget them (`PersonDomain`'s close and erase): their uses lose their person id and still count in each code's total, so an account made again may redeem a once-per-account code again, within the total. A code that can't be reached stops the deletion, to be tried again.
  - **Guessing.** Every try counts against the person's `promo` bucket (10 an hour), and tries that name no code against their address's (20 an hour, kept by a digest of the address in the directory). What a person is told never says a code's limits or counts.

**Billing** (`src/billing/`) is Stripe, off until its two keys exist. Nothing is made in Stripe ahead of time: no product, no price.

- **Buying** is a Stripe-hosted Checkout Session in payment mode, under **Managed Payments** (`managed_payments[enabled]=true`): Stripe, through Link, is the merchant of record, so it calculates, collects and remits sales tax and VAT, handles fraud screening and disputes, and sends the receipts. The session prices the pack itself (`price_data`: the pack's cents, "70 minutes of narration", the tax code `txcd_10105001`, AI as a service for personal use, and `tax_behavior=exclusive`, so tax is added on top). Managed Payments chooses the payment methods (cards, Apple Pay, Google Pay, Link and local ones), so the session names none. Card details never reach VizMode. notebooks/costs.md, "Billing under Managed Payments", has the docs each parameter follows.
  - The person's Stripe customer is made at their first purchase, with their verified email, and with their id in the customer's metadata, under an idempotency key that is random, kept on their account until the customer is linked, and made anew after an hour or once billing is forgotten: never the person's id, so an account deleted and made again never gets back the customer deleted with it. The customer is kept on their account, so the link runs both ways.
  - The session names the person, the pack, its characters and `kind` in its own and its PaymentIntent's metadata, which is how each later event finds them. Nothing is saved for a later charge.
- **The webhook,** `POST /stripe/webhook` on the issuer, exists only while billing is on.
  - **Who may post.** In production only Stripe's webhook addresses (`STRIPE_WEBHOOK_IPS`, from docs.stripe.com/ips), as Stripe asks beside the signature; anything else is refused with 403. Locally, where `stripe listen` forwards, any address.
  - **Verification.** It checks `Stripe-Signature` as Stripe documents the scheme: HMAC-SHA256 of `t.body` with the destination's secret, compared in constant time by WebCrypto's verify, any `v1` matching, other schemes ignored, and a five-minute tolerance.
  - **Thin events.** A notification is an event's id and type, and nothing in it is trusted further. For a type acted on, the event is read back from Stripe's API (`GET /v2/core/events/:id`), its type must be the one notified, and then the object it is about is read, in its latest state; that object is what is summarized. Other types are acknowledged unread.
  - **Applying.** The summary goes to the person the object names, where it is applied once by the event's id (`StripeEvent`). A charge, a dispute or a warning carries none of its PaymentIntent's metadata, so its person is read from the PaymentIntent.
  - **Events acted on** (thin, `v1.`): `checkout.session.completed` (credits a paid Checkout), `payment_intent.succeeded` (credits a payment that settled later), `charge.refunded`, `charge.dispute.created` (a chargeback takes back what is left of its payment, as a refund does, unless it already closed in VizMode's favor), `charge.dispute.closed` (won, an inquiry closed, or prevented: what it took is given back), `radar.early_fraud_warning.created` (what is left unspent is refunded; one no longer actionable is ignored), and `checkout.session.expired` and `checkout.session.async_payment_failed` (a discounted Checkout ended unpaid: its promo code's use is given back). A refund or chargeback told before its payment is credited is kept, and taken once the payment is. Payments this service didn't start are ignored.
  - **Who it can touch.** An event for someone who never signed in, or naming another customer than the person's, changes nothing.
- **Deleting an account** must first call `AuthRpc.forgetBilling` (or the site's `SiteRpc.forgetBilling`). It deletes the person's Stripe customer, then forgets the link, its key and the events. It throws, changing nothing, if the person has a customer and Stripe can't be asked, so no account is deleted with its customer still at Stripe.
- **The site's calls** are on vizmode-mcp's `SiteRpc`: `credits`, `buyMinutes` (with a discount code, if one is applied), `setNarrateNew`, `forgetBilling` and `redeemCode`, typed in `@vizmode/site/billing`. Checkout returns to `/account#minutes` on the site.
- **Only Stripe's verified payments, the maintainer, and codes the maintainer made add minutes.** No client call does, and every usage count is the person's own, from the Worker that did the work, never from a request.

## The pages

Every page a person sees here is drawn by `src/page/`: sign-in, the stand-in's form, consent, every error, signed out, and the root. Each is one card under VizMode's lockup, in the brand's type and colors (`brand/README.md`), light or dark as the system is. At a phone's width the card's edges go.

- **Nothing from another origin.** The fonts and Google's "G" are served by this Worker under `/signin/assets/`, a path production already routes here (`src/page/page-assets.ts`), and the CSP allows fonts and images from this origin only. `scripts/fonts.ts` cuts Inter and Google Sans into `assets/fonts/`, beside their licenses. Inter Display comes from `brand/fonts/`.
- **The provider buttons follow their owners' rules.** Google's follows its [sign-in branding guidelines](https://developers.google.com/identity/branding-guidelines): the "G" from Google's own bundle, unchanged, the light or dark theme's fill, stroke and text colors, Google Sans Medium at 14/20, and the guidelines' padding. GitHub's uses the Invertocat from [GitHub's logo files](https://brand.github.com/foundations/logo), in black or white only, on a button the same size as Google's.
- **Every error is designed.** `src/page/problems.ts` holds what each says: what happened, and what to do, in the brand's voice. Those that can be retried offer to start again for the same request.
- **Accessible.** One heading, labeled controls, visible focus, reduced motion, forced colors, and text that reflows at 400% zoom. axe finds no violation at WCAG 2.2 AA in Chrome or WebKit.

`src/page/page-style.ts` restates `brand/tokens.css` under the site's names (`packages/site`), following the system's theme as the site does, and its shared components (`.button`, `.note`, `.badge`) match the site's. To share one stylesheet, move its first two sections into `brand/` and import it in both.

## The stand-in provider

Production signs in with Google and GitHub. Local development and the tests sign in through a stand-in (`src/standin/`) that speaks the OAuth 2.0 and OpenID Connect Google does:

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

A route's pattern is matched against the query too, so each path that takes one ends in `*`. Every other path on the apex is the site's: `/` (once this Worker's own page, until the site existed), `/mcp`, `/gallery`, `/privacy` and `/terms` among them. `/privacy` and `/terms` are registered with Google's consent screen (#88), so the site must always serve them.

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

Billing is off until two secrets exist: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. Until then nobody is offered minutes to buy, the webhook route answers 404, and everyone has their free minutes and any the maintainer gave. Neither secret is in `secrets.required`, so a deploy without them succeeds; the deploy script says on its plan whether billing will be on. Nothing needs making in Stripe's product catalog: each Checkout Session prices its pack itself. Start in a sandbox, with test keys, and switch both to live ones together.

1. **The prices** are vars, set before billing goes on: `VIZMODE_FREE_MINUTES` and `VIZMODE_PACKS` in `wrangler.jsonc`'s `env.production.vars`. Production's free minutes are an interim 1,200 until billing is live; set them to the model's 10 then.
2. **Managed Payments,** which every Checkout asks for, in Stripe's dashboard:
   - **Activate it** in Settings, Managed Payments. Stripe checks the account's eligibility there; packs are sold under `txcd_10105001`, one of its eligible tax codes.
   - **The support email** in Settings, Business details must be the one to reach the maintainer: Stripe, as the seller, sends customers' escalations there, and may refund a request left unanswered for 48 hours.
   - **Terms and privacy:** in Settings, Checkout, add `https://vizmode.ai/terms` and `https://vizmode.ai/privacy`; the page's footer shows them beside Link's standard payment terms.
   - **Refunds Stripe approves on its own** (Settings, Managed Payments) are on by default; leave them on. A refund it makes reaches the webhook as any refund does, and takes back what is left of the pack.
   - **Receipts** are Link's to send under Managed Payments, whatever the Customer emails settings say; nothing to turn on.
3. **The event destination:**
   - **Where:** in Stripe's dashboard (Developers, Webhooks, Add destination), your account's events, to the webhook endpoint `https://vizmode.ai/stripe/webhook`.
   - **Payload style:** **Thin**. Thin payloads don't change with the API version; what the Worker reads back is at the version `src/billing/stripe.ts` pins.
   - **Events:** only `v1.checkout.session.completed`, `v1.checkout.session.expired`, `v1.checkout.session.async_payment_failed`, `v1.payment_intent.succeeded`, `v1.charge.refunded`, `v1.charge.dispute.created`, `v1.charge.dispute.closed` and `v1.radar.early_fraud_warning.created` (`HANDLED_EVENTS` in `src/billing/billing.ts`).
   - **Its signing secret** (`whsec_…`) is `STRIPE_WEBHOOK_SECRET`.
   - **Stripe's webhook addresses** are the only ones the route takes (`STRIPE_WEBHOOK_IPS` in `src/billing/billing-routes.ts`). Stripe announces a change seven days ahead on its API announce list (groups.google.com/a/lists.stripe.com/g/api-announce): subscribe the maintainer's address, and update the list when it says.
4. **The secret key,** `STRIPE_SECRET_KEY`: a restricted key (`rk_…`). Production takes no other: with a full secret key (`sk_…`) billing stays off, and the Worker's log says why. Give it:
   - **Write:** Customers, Checkout Sessions, and Refunds (an early fraud warning refunds what is left unspent).
   - **Read:** PaymentIntents, Charges, Disputes, and Radar's early fraud warnings, each the object a thin event is about, which grants reading those events too; Checkout Sessions (a discount code reads, and expires, a person's earlier Checkout); and Events, where the key's editor lists it; and Balance, whose transactions the billing audit reconciles the ledger with every day (below).
   - **Rotate it,** and the destination's signing secret, once a year, or at once if either may have leaked (Stripe's "Best practices for managing secret API keys").
5. **Keep both secrets** in `<private folder>`, beside the others and outside the repo, as `stripe-secret-key` and `stripe-webhook-secret`. Set them here:

```sh
pnpm exec wrangler secret put STRIPE_SECRET_KEY --env production      # from stripe-secret-key
pnpm exec wrangler secret put STRIPE_WEBHOOK_SECRET --env production  # from stripe-webhook-secret
```

6. **Deploy** with `pnpm --filter @vizmode/mcp deploy:production`. Its plan's "Billing:" line should say on.
7. **Before live keys,** buy one pack end to end in the sandbox, as notebooks/costs.md's "Billing under Managed Payments" lists: the one check the tests can't make, since they fake Stripe's API.
8. **The audit's bucket,** before real money flows. The billing audit (`src/audit/audit.ts`, #183) keeps every ledger entry in a hash-chained log and writes the log's head once a day to an R2 bucket under a bucket lock, where it can be neither overwritten nor deleted. Until the bucket is bound the audit runs without it and says so (`review audit`: "the AUDIT_ANCHORS bucket is not bound"). Make it, with a lock on `anchors/` for ten years (3,650 days), and check the rule:

```sh
pnpm exec wrangler r2 bucket create vizmode-audit-anchors
pnpm exec wrangler r2 bucket lock add vizmode-audit-anchors --name anchors-ten-years --prefix anchors/ --retention-days 3650
pnpm exec wrangler r2 bucket lock list vizmode-audit-anchors
```

- **Why ten years,** and why the owner's call: notebooks/costs.md, "A tamper-evident audit trail for billing". An anchor is a count and a hash, naming no one, so keeping it that long keeps nothing personal; and once written, nothing in the Worker can take it back.
- **Then bind it:** uncomment `AUDIT_ANCHORS` in `wrangler.jsonc`, at the top level and in `env.production` (the deploy checks that both list the same bindings), and deploy. Never before the bucket exists: a deploy makes any bucket a binding names that the account lacks, and that one would have no lock.
- **Then write the first anchor** and look: `pnpm --filter @vizmode/mcp review audit run --yes`, then `review audit`. The schedule writes one every day at 03:17 UTC after that (vizmode-mcp's `triggers.crons`).
- **The lock binds the Worker, not the account:** anyone with R2 admin rights on the account can remove a lock rule (R2's bucket locks). To hold against that too, keep `review audit`'s anchor hashes somewhere else as well.

**Trying it locally** in a sandbox: put a test key and the secret `stripe listen --forward-thin-to localhost:8788/stripe/webhook --thin-events "*"` prints in `.dev.vars`, and run `pnpm dev`. The tests need none of this: they sign thin notifications with a test secret and fake Stripe's API, events and objects alike (`test/billing.test.ts`, `test/credits.test.ts`, `test/usage.test.ts`, and vizmode-mcp's `test/billing.test.ts`, `test/promo.test.ts` and `e2e/credits.e2e.ts`).
