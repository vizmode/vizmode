# Hosting

## 2026-12-06: step 9.1, the engine in workerd (session `03a8833d`)

An agent ran the measurement that could change the plan. Merged as `27abdd0`.

**The seam.**

- `core/src/engine.ts` defines an `Engine` with two jobs, each plain data that can cross RPC:
  - `validate`: a folded beat, a library version number and the play-order mode;
  - `draw`: tiles as SVG, either one frame or a contact sheet, as states or as moments of committed beats.
- Session keeps its orchestration and calls `host.engine`, which defaults to `inProcessEngine(shaper)`, so local behavior is unchanged.
- `packages/mcp` is a harness Worker that loads three Dynamic Workers through `worker_loaders`, all with no network: the engine (scene, core's engine, fonts, MathJax), a resvg-wasm rasterizer, and a Sucrase compiler.

**How memory was measured.**

- workerd's own inspector, which lists Dynamic Worker isolates. Wrangler's proxy doesn't.
- `Runtime.getHeapUsage`, with a heap snapshot to force collection, because workerd ignores `collectGarbage`.
- Local workerd enforces no limit, so caps were set with `--max-heap-size`.

**Measurements** (wrangler 4.171.0, workerd 1.20261201.1, this Mac):

| What                                 | Measured                              | Limit         |
| ------------------------------------ | ------------------------------------- | ------------- |
| Engine bundle                        | 12.2 MiB (3.8 gzipped)                | 64 MiB Worker |
| Engine cold start                    | 86–94 ms                              | 1 s           |
| Engine at rest                       | 9 MB heap + 17 MB buffers             | 128 MB        |
| Heaviest story (6502), heap after GC | 17.5 MB                               |               |
| Worst case under a cap               | ~48 MB heap + 17 MB buffers           | 128 MB        |
| Validate a beat, median              | 40–200 ms                             |               |
| Frame                                | 3–12 ms                               |               |
| Film of 8                            | 17–80 ms                              |               |
| Rasterize at 1280 wide               | 32 ms                                 |               |
| Sucrase compile                      | 1 ms median; all 115 versions on disk |               |

**Further findings.**

- **Compilation.** Sucrase's builds draw identically to esbuild's in all 107 frames compared. worker-bundler was rejected: 26 MB unpacked.
- **Parity.** 170 beats in 31 stories:
  - validation errors and warnings are identical, and the end-frame SVG is byte-identical, with no cap and at 64 and 48 MB;
  - two PNGs differ by 6 pixels between resvg-wasm and resvg-js. So parity is defined on SVG bytes, with PNGs allowed to differ in at most 0.01% of pixels.
- **Bundle encoding.** Bundles are ASCII-escaped: one non-Latin-1 character doubles an isolate's memory for code held as a string.

**Verdict: the design holds**, with four changes now in PLAN.md:

1. The Durable Object still evaluates in five places: fold reading component hooks, `compileLibrary`'s load check, `warningsAt`, `snapshot()`, and the player's folds. The seam must widen before a Durable Object loads no MathJax. Also, importing `@vizmode/scene` pulls MathJax's code (about 12 MB) even without a shaper, so it needs a subpath export.
2. Engine isolates are per session, holding versions 1 to the latest, because films and scene cuts span versions.
3. `vizmode-mcp` loads isolate code from a Data module or R2, not as Text modules.
4. The rasterizer isolate is recycled past about 64 MB of WebAssembly memory, and the shaper's caches are bounded if an isolate serves many stories.

**Not measured locally:**

- production's 128 MB enforcement, CPU speed, code caching and eviction;
- `cpuMs` limits and concurrency limits;
- Durable Object to Dynamic Worker RPC latency;
- memory inside a running job.

Local workerd never evicts Worker Loader isolates, about 100 MB each, and aborted after 55–110 of them; restart wrangler between long runs.

**On merge.** Audio had added notes and tones to film labels in `film.ts`, while the engine branch carried its own copy of the old label function. The engine now uses `film.ts`'s, and a film of the audio example still labels its tones. Browser suite: 15 of 16, the known WebKit test.

## Step 2: vizmode-mcp serves a real endpoint (2026-12-06)

Merged `7966ad5`. Claude Code drove the hosted endpoint end to end under `wrangler dev`: it checked, committed, filmed and framed. Narration landed in R2, and the story played in the viewer the Worker serves. Nothing is deployed and no Cloudflare resource exists.

**The seam:**

- `core/src/manifest.ts` records what a fold reads of each component. Its hooks are answered by the engine and kept; a fold that asks something new has the engine answer, then folds again. A hook that throws is thrown again by name, so errors read as they do locally.
- Three more engine jobs: the library load check (which returns the manifest), warnings and the readout. The Host now requires an `engine`.
- `scene/src/timeline.ts` is the fold-and-schedule half of Player (`Player extends Timeline`).
- Two subpath exports load no MathJax: `@vizmode/scene/fold` and `@vizmode/core/hosted`.

|                        | Bundle  | Heap after GC |
| ---------------------- | ------- | ------------- |
| All of `@vizmode/core` | 3.2 MiB | 8.8 MB        |
| `@vizmode/core/hosted` | 0.9 MiB | 1.6 MB        |

**The service isolate** (Worker and both objects together under local workerd):

- heap after GC: 4.3 MB loaded, 5.2 MB with a story open, 5.4 MB after a frame and a film;
- about 21 MB of buffers, the Data modules (engine bundle, resvg, fonts), which isolate code from R2 would free.

**A story's engine isolate:** 12.4 MB heap. Step 1's measurements reran the same: cold start 97–114 ms, the heaviest stories 16–19 MB after GC.

**Design:**

- **StoryDomain** runs core's `Session` unchanged, over SQLite tables `Story`, `Beat`, `Library`, `Edit`, `Image`, `Event` and an engine memo. Audio and pictures go to R2 by content key, viewers connect over hibernating WebSockets, and speech is made in the object with the key from `.dev.vars`.
- **StudioDomain** holds viewer settings, the person's explainers and each conversation's current explainer.
- The Worker serves `/mcp`, the viewer page and assets, and the live socket. It refuses `subscriptions/listen` so no stream is held open.

**Verified:**

- the parity suite through the hosted path, with 0 engine mismatches over 170 beats (the one PNG off by 6 px is the same as in step 1);
- a workerd integration test covering the tools, viewer socket, eviction and hibernation, with a network guard;
- a hermetic test of a local session over `RemoteEngine` with structured-cloned jobs.

The agent drove it by hand with three `claude -p` runs, about $1.50 in all.

**Left for later steps:**

- sign-in (the studio is hard-wired to "local", and `/mcp` accepts only localhost hosts);
- a conversation identity for 2026-protocol clients;
- exports;
- fetching pictures by URL;
- cleaning up empty explainers;
- the actor queue for speech;
- isolate code from R2;
- production's memory limit and the latency of calls from an object to an engine isolate, unmeasured.

I looked at Claude Code's binary-search story playing from the Worker. 822 unit tests and 19 browser tests passed after the merge.

## Step 3: vizmode-auth and sign-in (2026-12-06)

Merged `0f4efc8`, plus one change of mine. Nothing is deployed, no OAuth app or Cloudflare resource exists, and no ids or secrets are committed; `packages/auth/README.md` lists what to create before deploying.

**vizmode-auth:**

- **The authorization server:** workers-oauth-provider 1.4. Metadata-document clients are fetched with `global_fetch_strictly_public`, registration is the fallback, and PKCE S256 is required.
- **Tokens:** every grant and token is bound to `/mcp`. Access tokens last an hour, refresh tokens rotate, and a replayed code revokes its grant.
- **Consent:** a page of our own showing the client's domain, or "unverified" for a registered one, and a warning when the redirect goes to this computer.
- **Sign-in:** Google, GitHub and the stand-in, after MSL's sealed-state flow, with the state bound to the browser by a cookie digest, a verified email required, and return URLs limited to two targets.
- **Sessions:** a `PersonDomain`, which stores only digests of its cookies. Viewers get a session through a one-time handoff code bound to PKCE.
- **Calls and limits:** RPC callers are checked by the props on their service binding, and every route a stranger can call has a per-address rate limit.

**vizmode-mcp:**

- **The resource server:** `/mcp` sits behind it, and the studio is the signed-in person's.
- **Ownership:** viewer pages, the API, assets and the socket require ownership, answering 404 otherwise, and the socket also requires its own origin.

**Conversations.** Claude Code 2.1.337 speaks the 2026 protocol, has no session id, and shares one grant across conversations, so the server cannot tell two conversations apart. Every hosted tool therefore takes an optional `session`, the explainer's name, as the 2026 changelog recommends for state across calls.

- A call naming none starts a new explainer, and every answer names it.
- **Why every answer names it:** in the first run a rejected first beat named nothing, and Claude's retry opened a second explainer.
- **The test:** two `claude -p` conversations running at once kept two explainers. All the agent's Claude Code runs this step cost about $0.56.

**Claude Code's OAuth flow, as observed:**

1. A 401.
2. Protected-resource metadata, then server metadata.
3. `/authorize` with its metadata document at `https://claude.ai/oauth/claude-code-client-metadata`, a loopback redirect, `explainers offline_access`, the resource, and S256.
4. The code exchanged: "Authenticated".

The agent removed its registration and signed out afterwards.

**The security review fixed three things:**

- a viewer return path that a tab slipped past (`/\t/evil.example`);
- no rate limit on `/authorize`, though each new metadata-document client makes the server fetch a URL;
- a 2-byte explainer-name suffix, now 4.

**My change:** the agent logged up to 300 characters of a provider's error body, which can describe the account. It now logs only the status and the OAuth error code.

**Open, before deploying:**

- #77: an asset key is not checked against the explainer it is fetched through.
- Wrangler's dev registry is machine-wide, so two worktrees running `dev` collide on worker names.

975 unit tests passed after the merge.

## Step 4: HTML export, posters, asset ownership and cleanup (2026-12-06)

Merged `7476e75`. Nothing is deployed.

**#77.** An `Asset(storyId, key)` index in each story, backfilled from existing records, is checked on every asset fetch. The agent found the same hole in the MCP App's `scene_view_asset` and closed it too.

- **Where keys come from:** keys are added when the session stores an asset and for every key a saved record names, since speech reused from another explainer never passes through `putAsset`.
- **What is refused:** Eve fetching Ada's audio key through her own explainer, over HTTP and over the view tool. Once her own story says the same words, she may.

**HTML export.**

- **Where it runs:** the StoryDomain runs core's `storyBundle`, and a per-story exporter isolate (no network) runs `storyText` and `storyPage` and cuts the fonts with a HarfBuzz port byte-identical to subset-font.
- **Storage and delivery:** pages are cached in R2 by revision, and `scene_export` answers with a download link only the owner can use.
- **Identity with local:** all 31 stories on disk export byte-identical to host-local's export.
- **Memory:** joining the page in the shared isolate peaked at 53 MB heap, which is why the exporter is its own isolate. There it peaks at about 48 MB heap for the largest story (an 11.9 MB page), roughly 5–6× the page size, so pages near 20 MB would approach 128 MB.
- **A follow-up:** the export template holds about 24,000 non-ASCII characters, which makes every page string two bytes a character in V8. An ASCII-only export build would halve that.
- **Video** answers with a model-facing "not available on the hosted service yet" until step 5.

**Posters.** Drawn by the engine isolate 2 s after the last change that can affect them, only when their stamp (beats up to the poster's beat, the moment, the engine build) changes. Stored in R2 and served with ETags, and listed by `/api/explainers`.

**Cleanup of empty explainers.**

- **What qualifies:** never committed, holding nothing (library, pending check, image, asset, title, poster), and untouched for 7 days.
- **How:** swept daily by a studio alarm, with each story deciding from its own storage.

**Verified:** an exported page opened from disk in Chrome with the network off played with narration. 1028 unit tests passed after the merge, and lint shows no warnings.

## Production configuration (2026-12-06)

Merged `91356ed`. Nothing is deployed yet.

- **Configs:** each `wrangler.jsonc` gains an `env.production` that keeps the Worker's own name, so service bindings and secrets agree.
- **vizmode-auth:** path routes on the apex only (`/.well-known/oauth-authorization-server*`, `/authorize*`, `/oauth/*`, `/signin*`, `/signout*`, `/`), and `www.vizmode.ai/*`. The www route answers 301 (308 for other methods) to the apex, keeping path and query.
- **vizmode-mcp:** the custom domain `mcp.vizmode.ai`.
- **Bindings:** no IDs. Wrangler provisions the KV namespace and the R2 bucket (`vizmode-media`) on first deploy.
- **Deploying:** the deploy script deploys from a gitignored generated copy, so the IDs wrangler writes back never reach git.
- **Origins and logs:** `workers_dev` and preview URLs are off. Logs keep every request, with query strings redacted, since sign-in URLs carry codes.
- **The stand-in sign-in** is no longer in any committed config. Dev and test pass it on the command line, and a test runs auth under the production env with it forced on: it answers 404 on loopback and on the apex.
- **Checks before a deploy:** `scripts/production.ts`'s checks refuse stand-in vars, http origins, mismatched origins, missing bindings, IDs, `workers.dev`, and routes that miss queries or reach `/standin`, `/privacy` or `/terms`. Its test spoils a copy of the configs to prove each check catches its mistake.

**The dry run against the real account:** both bundles validate. vizmode-mcp is 22.08 MiB (7.88 MiB gzipped) against a 64 MiB limit, and starts in about 63 ms locally.

**It listed four blockers:**

- R2 is not enabled (code 10042);
- no proxied DNS records for `vizmode.ai` and `www.vizmode.ai`, which routes need, and which wrangler's token cannot create;
- auth's secrets are unset;
- mcp's ElevenLabs key is unset.

Sign-in uses a GitHub OAuth App, not a GitHub App. Sign-in reads a verified email once, and a GitHub App's installations and per-repository permissions serve access that sign-in never needs.

**Open:** a plain `wrangler deploy` without `--env production` would ship the local config under the production name. Renaming the local Workers would remove that risk. 1074 unit tests passed after the merge.

## First production deploy (2026-12-06)

Deployed with `pnpm --filter @vizmode/mcp deploy:production`, under the user's standing authorization for public deploys.

**What the user set up:**

- Workers Paid;
- R2;
- proxied AAAA `100::` records for `vizmode.ai` and `www`;
- Google and GitHub OAuth apps (dev and prod);
- a VizMode ElevenLabs account with a scoped "VizMode Prod" key, holding a copy of Elise;
- all secrets, set with `set-production-secrets.sh` from a folder outside the repo whose README says what each file is.

**What the deploy created:**

- the Workers `vizmode-auth` and `vizmode-mcp`;
- KV `vizmode-auth-oauth-kv` and R2 `vizmode-media`, both provisioned on first deploy;
- the PersonDomain, StoryDomain and StudioDomain classes;
- auth's seven routes and the custom domain `mcp.vizmode.ai`.

**Verified live:**

- `vizmode.ai/.well-known/oauth-authorization-server` answers 200 with issuer `https://vizmode.ai`.
- `www.vizmode.ai/signin?from=deploy` answers 301 to the apex, keeping the path and query.
- `mcp.vizmode.ai`'s protected-resource metadata names the issuer.
- `/mcp` without a token answers 401 with `resource_metadata`.
- The viewer root redirects to sign-in.

The custom domain's certificate took a few minutes. This machine's resolver had cached the name as missing, so the checks went to Cloudflare's address directly.

**Not yet verified:** a real sign-in with Google or GitHub, and a story made through the hosted endpoint. Those need the user's own accounts.

## The MCP endpoint at the origin's root; stories move to the apex (2026-12-06)

Merged `4195b93`, `090288c` and `100c8c5`. **Not deployed:** deploying sends every story link to vizmode.ai, which serves no viewer until the site lands, so the two deploy together.

Decided:

- **The endpoint is `https://mcp.vizmode.ai`, with no `/mcp`.** The host serves MCP and nothing else, so the address a person pastes into a client is the shortest one, with no path to get wrong.
- **Stories live on the apex.** A story's link is a page people open and pass on, so it belongs on the site's own address, beside sign-in and the gallery, not on a machine endpoint.
- **A browser at the MCP host goes to vizmode.ai/mcp,** so every page a person sees is on one site, with one sign-in and one design.

**What changed:**

- **The endpoint** is the origin's root. The resource is the origin with no trailing slash; tokens are issued only for it, and the slashed form is accepted as the same.
- **Metadata:** at `/.well-known/oauth-protected-resource`. The old `/…/mcp` metadata path answers 404, since under RFC 9728 a client rejects metadata whose resource doesn't match its URL.
- **Browsers:**
  - **Who counts as one:** a GET or HEAD of `/` that names MCP in no way (event-stream Accept, Authorization, `Mcp-Session-Id`, `MCP-Protocol-Version`).
  - **Production:** it answers 302 to `${VIZMODE_APP_ORIGIN}/mcp`. Every POST, DELETE and OPTIONS is MCP's.
  - **Locally:** with the app origin equal to the Worker's own, the Worker still serves the viewer.
- **Old paths:**
  - **`/mcp`** answers 308 to `/`. The SDK client and Claude Code 2.1.337 follow it, keeping the method, body and token. Old tokens are bound to `/mcp` and refused, so people sign in again.
  - **Old viewer paths** (`/s/*`, `/api/*`, `/auth/*`) on the MCP host answer 308 to the apex.
- **ViewerRpc:** a named entrypoint, refused unless the caller's binding props name `vizmode`. It gives the site the viewer's state, socket, assets (by #77's index), exports and posters.
- **Deploys:** every deploy after the first had been blocked: wrangler wrote the provisioned KV namespace's ID back into the deploy's copy, and the checks refused any ID. The deploy's own copy may now name it; committed configs still may not.

1215 unit tests passed after the merge.

## Hosted feedback kept durably (2026-12-06)

Merged `80aa1a6`, answering where a report filed on claude.ai goes.

- **Before:** a report was a `console.log` line, kept 7 days in Workers Logs and unreadable from the maintainer's login, while the tool told Claude it reached the developers.
- **The store:** each report is a JSON object in R2 (`vizmode-media`, under `feedback/`, keyed by time). R2 because it needs no new resource, and no route serves that prefix.
- **What a report holds:** core's `FeedbackEntry` plus `person` (the internal id, never an email), `client`, `title` and `beats`. The client name comes from `initialize` or 2026's `_meta`, kept on the conversation row (studio migration 0002) and passed by a header the Worker strips from requests.
- **Reading them:** `pnpm --filter @vizmode/mcp feedback [--since 7d] [--json]`, read-only, over the R2 REST API with the wrangler login's token. It runs against production and listed an empty prefix.
- **The tool's answer** is now truthful about where a report went.

**Open:**

- a retention period, or an R2 lifecycle rule on `feedback/`;
- the privacy page's sentence (drafted, for the site);
- a rare misattribution of the client name when two clients write one story at once.

## Sign-in and consent pages, finished (2026-12-06)

Merged `0b652be`. Sign-in and consent are where a person decides whether to trust VizMode with an account, so they are held to the site's finish and to the layout people expect of a consent screen. One that looks unfinished or unfamiliar reads as phishing.

**A real defect, found and fixed.** The consent page's CSP `form-action 'self'` stopped both Chrome and WebKit from following Allow's (and Deny's) redirect to the client, so consent could never finish in a browser. Only the consent page now adds the one redirect origin the library has already validated. The stand-in's form adds the viewer's origin. Every other page keeps `'self'`. An IPv6 loopback redirect still can't be named in CSP.

**The design:**

- **Every page and state** redesigned in the brand, 35 states in all: the lockup over one card.
- **Sign-in** names the app and what VizMode reads.
- **Consent** shows the two parties, the verified publisher or "Unverified app", the signed-in account with Switch, the grants in plain words, what the app won't get, a loopback warning, and where you go back to.
- **Every error** says what happened and what to do.

**Following the providers:**

- **Google:** the button follows Google's current guidelines exactly: their "G", Google Sans Medium (OFL since December 2025) served locally, and their colors.
- **GitHub:** the Invertocat is GitHub's own path.

**Constraints and the design system:**

- **No script and no external loads.** Escaping, the one-time handle, cookies and headers are unchanged.
- **One design system** in `src/page/page-style.ts`: tokens on a 4 px scale, the site's buttons, badges and notes, and native elements where the site uses Radix. A test audits that every value is on-system.

**Checks:** axe found zero violations on all 35 states, in Chrome and WebKit, dark and light, desktop and phone, and nothing scrolls sideways at 400% zoom. 1343 unit tests passed after the merge.

## Feedback triage: acknowledge and clear (2026-12-06)

Merged `d48f1ca`. A report is kept until it is acknowledged and cleared, never expired by age: it is Claude's account of what VizMode lacked, and one deleted unread is lost. A scheduled Claude task reads the reports and decides what each becomes, so a report needs states that two runs can't both claim.

**The design:**

- **States as records:** a report stays at `feedback/<id>.json`. Each step adds one record under `feedback-triage/{acknowledged,escalated,cleared}/<id>.json`, created only if absent (`If-None-Match: *`, atomic only over R2's S3 API), so two runs never both claim a report. Of four simultaneous acks, exactly one wins.
- **Clearing** deletes the report and keeps a content-free record of the disposition.
- **Escalations** keep the message until the maintainer clears them with `--resolve`; the task never passes it.
- **Local reports:** the same state and commands, in `~/.vizmode/feedback-triage/` with link-based exclusive creation and a lock.

**The commands,** the same hosted (`pnpm --filter @vizmode/mcp feedback`) and local (`vizmode feedback`):

- `list --new|--acknowledged|--escalated`, `ack`, `clear --issue|--dismissed|--escalated [--resolve]`, and `dispositions`;
- every one takes `--json`;
- writes need `--yes`;
- exit 1 means another run has it.

**Owed:**

- **An R2 API token** limited to `vizmode-media`, which only the user can create. Writes in production go through a small SigV4 S3 client using its keys, kept outside the repo with the other secrets.
- **One real `ack --yes`** against production R2, to confirm signing.
- **The scheduled triage task itself,** to plan with the user: where it runs, and its R2 and GitHub credentials.

1400 unit tests passed, and the production dry run is clean.

## The vizmode.ai site (2026-12-06)

Merged `bf51a09` (`packages/site`, Astro 7.4 on Workers; `packages/ui`, the shared design system), after two rounds of review. Not yet deployed.

**Pages:**

- **Prerendered:** home (a reconstructed conversation of three real story turns, "How a cell makes a protein"), `/mcp` (adding VizMode to any assistant), `/privacy` and `/terms`.
- **Server-rendered:**
  - the gallery (eleven categories since 2026-12-13, weighted search over title, description, category, sources and narration);
  - a person's stories (`/mine`);
  - shared stories (`/shared/<id>`) and embeds (`/embed/<id>`, with oEmbed);
  - the owner's player (`/s/<id>`);
  - the API through vizmode-mcp's ViewerRpc.
- **Islands:** React on Radix.

**What review caught:**

- **A security blocker.** The owner's player would have run Claude-written component code on the apex, the origin of sign-in and consent. Every story frame is now `sandbox="allow-scripts"` alone, its document carries `STORY_CSP` (sandbox in the header too, no network, no eval), and the page around it relays a fixed set of calls.
- **A probe test** tries cookies, `/authorize`, `parent`, `top` and a form post, inside the site, in an embed on another site, and opened alone. All fail.
- **The home hero:** it drew its scene small in a corner, and the follow-ups were empty frames. Both were fixed.
- **An apparent embed blur** proved to be the screenshots: Playwright's emulated device scale doesn't reach cross-origin frames. At a true 2× every player is sharp, and a test now holds that nothing scales a frame.

**Also built:**

- **One Share sheet:** link, embed code, downloads, and publishing set apart. A popover on desktop, a sheet on phones.
- **Radix and one deliberate design system:** tokens and components in `packages/ui`, with values shared by the sign-in pages, so every control behaves the same to a keyboard and a screen reader and every page looks like one product.
- **Cookieless Cloudflare Web Analytics, with no consent banner:** on public pages only, gated on a token. It counts visits without identifying anyone, so there is nothing to consent to.
- **Finished privacy and terms,** with vizmodeai@gmail.com as the contact.

**Decided:**

- the viewer's chrome stays matched to Claude's palette;
- stories stay dark everywhere on the site.

**Owed:**

- the operator's legal name and the governing jurisdiction (the user's);
- a lawyer's look at the liability cap, EU and UK disclaimers and response-time promises;
- the analytics token;
- the backend for sharing, publishing and the gallery (#101), until which they run on fixtures in development and say "coming soon" in production.

**Deploying** needs `ASTRO_KEY`, generated into the secrets folder, set with `set-production-secrets.sh`. The site's custom domain replaces the apex's `AAAA 100::` placeholder, and auth's `/` route is dropped.

1465 unit tests and 44 browser tests passed.

### The site's first deploy (2026-12-06)

The site went live at the apex. Its custom domain replaced the placeholder `AAAA 100::` record, and vizmode-auth's path routes still outrank it. `ASTRO_KEY` is a build input, not a Worker secret: it is kept outside the repo with the other secrets, and `deploy:production` reads it from the environment.

**Production showed five things no local test could:**

1. **Trailing slashes.** `/privacy`, `/terms` and `/mcp` redirected to slashed addresses. Google has the slashless ones registered, and mcp.vizmode.ai's browser redirect took two hops. The fix: `build.format: "file"` and `trailingSlash: "never"`, so static assets serve `privacy.html` at `/privacy`.
2. **The story documents weren't sandboxed where they were served.** Static assets answer `/viewer/frame.html` with a redirect to `/viewer/frame`, and the `_headers` rules naming only `.html` never reached the documents. In production they carried the page CSP: no sandbox header, the network open, and `frame-ancestors 'self'`, which would have broken every embed. The iframe's own sandbox attribute held, so framed stories kept an opaque origin. The rules now end in a splat, and every deploy fetches the live documents and fails if one isn't sandboxed.
3. **Web Analytics' automatic setup was on for the zone.** It injects the beacon into every HTML page at the edge, at a versioned path that the public CSP, naming the exact path, blocked.
   - **Public pages** now allow the beacon's host. The automatic beacon is all the analytics we need, so `VIZMODE_WEB_ANALYTICS_TOKEN` stays empty.
   - **Every page that counts no one** carries `Cache-Control: no-transform`, which the edge never injects into: vizmode-auth's pages, the site's private pages and the story documents. Verified live: the beacon is on `/`, `/privacy` and `/gallery`, and not on `/signin`, the frame or the stories.
4. **Canonical links and the nav.** The file build gave canonical links and `og:url` as `/index.html` and `/privacy.html`, and the nav never marked `/mcp` as current. Fixed with `pagePath()`.
5. **The gallery is empty in production**, as designed until #101.

The live home, install page, gallery and privacy page have no console errors.

## Sharing, publishing and categories (2026-12-06)

Merged `e64d258`, part of #101.

**Categories the model sets.** The model sets a story's category as it sets the title and description, for every story, shared or not. It knows the subject when it writes the first beat, and a story that already has a category publishes without a question.

- **How:** `story.category` sits on a beat beside the title. The one list lives in `packages/core/src/categories.ts`, which the site re-exports.
- **Until it's set,** every readout shows a `category: none; …` line listing the ids.
- **A person's choice is never overwritten.** The model's later choice commits with a warning.
- **Overriding:** `vizmode category` locally, or the share sheet hosted.

**Sharing and the gallery:**

- **`PublicDomain`** (a new DO class, migration v2) holds share links and submissions, so an id resolves without knowing whose story it names.
- **A share plays the story as it stands.** Publishing snapshots the exported page and poster to `publications/<story>/<revision>`. Review and the gallery see that snapshot, so later edits never reach the gallery unreviewed.
- **Publishing requires** a title, a description, a category, beats, and voice on every line.

**Security:**

- **Callers:** `SiteRpc` refuses callers without `caller: "vizmode"`.
- **Ownership** is checked server-side three times.
- **Ids:** share ids are 128 random bits and gallery ids 72.
- **Shared and gallery reads** carry no person, email or story id.
- **Attacks in `packages/mcp/test/sharing.test.ts`:** another person, no props, guessed and traversal ids, stale links, and bad review tokens.
- **The e2e** shares, embeds on another site, unshares, publishes, approves and searches against the local stack.

**Review until #103:** submissions wait in review; the maintainer runs `pnpm --filter @vizmode/mcp review` to approve, hold or decline. Its routes exist only while `VIZMODE_REVIEW_TOKEN` is set.

**Bugs found on the way:**

- **The hosted story store dropped `pronounce`, `sources` and `audience`** whenever a story's DO left memory. Migration 0004 fixes it.
- **The site's service call used `.apply`,** which RPC takes as a remote method, so the site could never have reached the real service.
- **The oEmbed thumbnail** gave the wrong size.

1490 unit tests and the sharing, sandbox and page e2e passed after the merge.

## The design pass (2026-12-06)

Merged `32d4e71`. A review of the first site found four faults, which the designer took as feedback and owned:

- **The share sheet:** far too big, and unlike the share sheets people already know, so it cost them the pattern they would otherwise use without thinking.
- **Depth:** surfaces barely told apart by color, so the layers read flat.
- **Sign-in:** cramped.
- **The home chat cards:** not clearly chats, with too heavy a shadow.

The designer worked from screenshots at a true 2×, desktop, iPad and phone, in both themes.

**Built:**

- **A standard share sheet.** The link and Copy link come first, with one line about who can watch and Stop sharing. Embed, Download and Publish are rows one level down, each showing its state. A Radix popover on desktop, a bottom sheet on phones.
  - The category arrives preset from the model, with a quiet way to change it.
  - The Video row is wired to the real in-browser export: ready, making with progress and Stop, saved, and failed. Its job survives the sheet closing.
- **Four surface layers in `brand/tokens.css` and `packages/ui`:** page, surface, overlay and well, each with its own shadow, plus `--vm-dim-text` for AA on the light page.
- **The sign-in and consent pages:** a wider card and a centered layout. Their tokens are held to `packages/ui` by a test.
- **Elsewhere:**
  - the home chat cards get a plain title row ("A chat with Claude") and a quiet shadow;
  - the empty gallery is designed;
  - 404 and empty states are one design;
  - privacy and terms are spaced;
  - /mcp's client cards drop competing filled buttons.

axe (WCAG AA) found nothing on any page, in either theme, at either width.

**Open, as the designer flagged:** a menu over a popover in dark is told apart only by its shadow, and light-mode cue and attention text must stay off the gray page.

## Forking and new stories (2026-12-06)

Merged `3d3d355`, closing #102 and #107. Two needs: forking a story into a new session by pasting its link, so a teacher can take an existing story and change a beat or two; and starting a new story within a session when the subject changes, so one conversation doesn't pile unrelated subjects into one story.

**One tool, `scene_new({from?, trust?})`:**

- **No `from`:** a new, empty story. The previous one stays and `scene_open` reopens it.
- **With `from`** (a share or gallery link): the new story starts as a copy of that one.
- **Hosted,** the copy is made server-side from the original's own record. A gallery id copies only the reviewed revision.
- **Locally,** `vizmode serve` reads `https://vizmode.ai/{shared,gallery}/<id>/fork.json`.
- **What is copied:** beats, line audio (never voiced again), components with their sources, pictures, and story metadata.
- **What is never copied:** events, history, or the author's ids.
- **Credit:** `forkedFrom` credits the original's gallery page while it stays published.

**Decided by the agent, kept by me:** a local fork of a story with its own components asks once for `trust: true` after the user says they trust the author. Local components run in `node:vm` and the localhost viewer, which are no sandbox against a hostile author. Hosted forks never ask, because components run in sandboxed isolates.

**Found, still open:**

- **The local server sends `access-control-allow-origin: *`,** so code in the local viewer could read other local sessions. Pre-existing; to fix.
- **`packages/mcp/test/fork.test.ts`, "a fork credits a gallery page its original gets after it was copied",** failed once in five runs, only under the load of three agents. Its error wasn't captured; to harden.

1517 unit tests and the fork, sharing and sandbox e2e passed.

## Gallery search, pagination and seeding (2026-12-06)

Merged `771ac24`, part of #100. A gallery is useful only once a person can find a story in it by its words, so it is searched in full text, on the workspace's FTS5 pattern (the backend skills). It pages, so it never grows into one endless list. And it is seeded from local stories, the owl-pellet story among them, so it isn't empty before anyone publishes.

**Search:**

- `PublicationSearch` is an FTS5 table in PublicDomain's DO SQL (index only; porter unicode61, prefixes 2 and 3).
- It is kept in sync in `upsert` and `deleteByStory`, with the skill's `prepareFtsContent`, `prepareFtsQuery` and `ftsMatch`.
- Only published stories are ever indexed.

**Ranking: not bm25, a departure from my brief, kept.** bm25 scores move with every approval, so a keyset cursor skipped and repeated stories between pages. A story's score is instead the weight of the columns its words match: title 8, description 4, category 2, sources 2, narration 1, plus 1 for a whole title word. It is computed in SQL with column filters and is fixed per story and query. A title match always outranks narration, and the development fixtures rank the same way.

**Pagination:** a keyset cursor (under 200 characters) pins the gallery's state at page 1, so stories approved mid-search never shift the pages. The site shows "More stories" with "Showing N of M", and a no-JavaScript path.

**Seeding:** `review import <session> [--category] --yes` sends a local story's fork-format public form, with its audio and pictures, into a curated studio, then review. Uploads are capped, shape-checked, hash-checked, and never replace a stored asset. The review rate limit now counts only requests without a valid token.

**Fixed at merge:** gallery ids are base64url, so about 1 in 32 begins with `-`, which the review command read as an unknown option. The import e2e failed on one such id. Every word that names no option is now positional (`positionalsLast`, tested in both orders).

1611 unit tests and the import, sharing, fork and sandbox e2e passed.

## Deleting a story (2026-12-06)

Merged `6a727eb`. A person's stories are theirs, so they can delete them.

**What it is:**

- **The method:** `deleteStory(personId, storyId)` on the site contract, with ownership checked server-side. Another person's, a missing and a deleted story all get the same answer.
- **Immediate and permanent,** which the privacy page already promised.
- **What goes:**
  - the share and page row, the publication and its search row, so every link, embed and gallery page dies at once;
  - the story's DO storage, exports, posters and publication snapshots;
  - its studio listing, leaving a tombstone of only the name and time;
  - every asset only it used.
- **Each step is idempotent,** so deleting again finishes a failed run.

**Shared assets:** R2 stores audio and pictures by content, shared by every story that uses them (forks, imports, cached speech).

- **The registry:** a new `AssetDomain`, 16 shards by key, records which stories hold each key.
- **Holding:** a story holds a key before it stores, reads or names it.
- **Deleting:** only a shard deletes, and only when nothing holds the key, marking it in the same synchronous step, so no hold can slip in between.
- **Older assets** were kept until the maintainer's `review assets seal --yes`, run 2026-12-09: the backfill had 125 stories register 178 more keys (every story's asset index only ever adds keys, so every revision's audio, published ones included, is held), then all 16 shards sealed with 0 legacy keys and 0 assets no story holds to delete. 4,359 keys, 4,567 holds.

**The model** is told plainly when a conversation's story was deleted and to start one with scene_new. Locally, `vizmode delete <session> --yes`.

**Privacy page:** one sentence corrected. A copy someone else's story still uses keeps playing.

1633 unit tests and the deletion, sharing, fork and import e2e passed.

## One page per story, a visitor's Share, and Delete (2026-12-06)

Merged `777afd3`. A story has one page, the address everyone uses: a private story is a 404 to anyone but its owner, a shared or published one plays the public player, and its owner sees the same page with their controls added. One address means a link, an embed or a share card never depends on who opens it, and nothing tells a stranger a private story exists. Visitors also had no Share, and owners no Delete.

**The page and its address:**

- **One page per story:** `/story/<page>`, a 128-bit page id kept for the story's life. The old share id became the page id (migration `share/0002`, adding a `shared` flag), so existing links and embeds still work.
- **Why not the story id:** hosted story ids are `YYYYMMDD-HHMMSS-` plus 32 random bits, and shown in every readout.
- **Sharing works like a Google Doc link:** turning it off denies the same address, and turning it on again restores it. There's no "reset the link" button yet.

**Who sees what:**

- **The owner:** the full sheet, More, and Delete.
- **A visitor:** a shared story as it stands, or a published story's reviewed revision, with a visitor's Share (copy, the system share sheet, embed, web page and video downloads).
- **Anyone else:** a private story is a 404, identical to a missing one.

**Old addresses:**

- `/shared/` gives a 301.
- `/gallery/` gives a 301 while published.
- `/mine/<id>` and `/s/<id>` give a 302 for the owner, through sign-in.

**Delete:** "Delete story…" in the owner's More menu, behind a confirmation in the attention tone with Cancel focused. Deleting removes the page row (tested for the owner, a stranger and signed out).

**Known, and why the deploy waits:**

- **The owner's live view is lost.** `/s/<id>` was the live player the hosted MCP links to, following beats as they commit. It now redirects to the story page, whose player isn't live. The loaded-player work restores live following there, so this deploys with it.
- **Analytics** are off `/story/*`, since the owner sees the same address.
- **Unpublishing doesn't unshare.**

1653 unit tests and the sharing, share-view, fork, deletion and sandbox e2e passed.

## The player is loaded, never frozen (2026-12-06)

Merged `173f72e`. A player frozen into each story could never be cached across stories, and a fix to the player never reached a story already made. So the player is loaded: one copy, cached, carrying every fix, with each story's content sent to it as data.

**Before:** every site player framed a story's self-contained export, the whole viewer baked into each page, and gallery snapshots froze it forever.

**Now:**

- **One player:** the viewer's single-file shell, at `/viewer/<sha256-16>/frame`, immutable and cached for a year. An old digest redirects 302 to the current one.
- **Stories are data:** pages pass the story through the relay, which carries `StoryContent` from `<page>/story.json` and assets from `<page>/assets/<key>`.
- **The story CSP is unchanged,** since the player is still one file.
- **The owner's live view returned:** `/story/<page>` follows the session for the owner, and `/s/<id>?beat=` redirects there.
- **Reviewed content stays frozen** as `publications/<story>/<revision>.content.json`, written at submit and built lazily for older revisions. Only keys a revision's content names are served from it.
- **The export is a download only** (`/story/<id>/export`), and every `/play` route is gone.
- **Video** is made through the relay player. Every whole-story player offers it in its own Download menu, sharing one job per page. Saved blobs live until unload.
- **The home page's conversation** uses the same player and the committed story data.

**Deploy probe:** the hashed player is sandboxed and immutable, and `/` frames it.

1665 unit tests and 33 e2e passed (sharing, share-view, fork, deletion, import, sandbox, video, app, export).

## Every list pages by a keyset (2026-12-06)

Merged `be44a0f`. Every list pages, since an unbounded list grows into a page that never finishes loading and a query that reads everything. Pages follow the workspace's keyset pattern, which never skips or repeats a row while rows are added.

**The cursor:** one keyset cursor for every list (`src/util/keyset.ts`). It is opaque base64url of `[1, list, ...key]`, bounded and validated, and scoped to its list and owner. It only marks a place, and SQL still filters by owner.

**My stories:**

- **Order:** newest by `(createdAt, storyId)`, on index `ExplainerNewest` (migration studio/0005), fetching `limit + 1` rows.
- **A visible change:** it now orders by creation, so rows say "Made…"; editing no longer moves a story between pages.
- **The page:** uses "More stories", appending in place.

**Also paged:**

- `ViewerRpc.explainers`, which now returns `{explainers, next}`;
- `review list` (`PublicationQueue`, migration publication/0004);
- `feedback list` and `dispositions`, which now page newest first;
- the studio's empty-explainer cleanup, batched with a saved place.

**Left, with reasons:** no MCP tool lists stories; one-time backfills; per-shard asset maintenance; category counts.

1682 unit tests, plus the my-stories, sharing, deletion, import and sandbox e2e, passed.

## Creative Commons licenses for published stories (2026-12-06)

Merged `f98676e`. Forking is the gallery's purpose, and a story copied without a license is copied without permission, so every published story carries a Creative Commons license, chosen within the publishing flow. It follows the design in PLAN.md.

**Publishing:**

- **The choice:** CC BY 4.0 by default, BY-SA, BY-NC, BY-NC-SA or CC0, each with a plain line and its deed. Never NoDerivatives.
- **The credit name:** the account's by default, and any name allowed.
- **Outside pictures:** a checkbox for them, with their origins listed to the owner.
- **The button** names the license, and the fine print says the grant can't be taken back.
- **Recorded** in publication migration 0005: license, version, credit, the time of confirmation, the time pictures were vouched for, and the fork origin.
- **The seven curated stories** became CC BY 4.0, credited "VizMode".

**Where it shows:**

- the visitor's story page, with `rel="license"`;
- the gallery card;
- the embed and oEmbed (`author_name`, `license`, `license_url`);
- the web page download (a notice strip, added as it streams);
- the MP4 (artist, copyright and LICENSE tags, written in the page by `video/rights.ts`);
- the model's fork readout;
- the terms (`#publishing`) and the privacy page (the credit name is shown).

**Fork rules,** after Creative Commons' compatibility chart: SA allows only the same license; NC allows NC; BY allows anything but CC0; CC0 allows anything.

**Decided by the agent, kept by me:**

- a copy of a story only shared by link can't be published;
- a copy keeps its original's credit after the original leaves.

**For counsel:** AI output's copyrightability (would CC0 be more honest?), ElevenLabs' terms for CC voice, keeping a deleted original's credit, and whether a checkbox is enough for outside pictures.

**Flake to watch:** once in 16 runs a visitor's MP4 didn't finish within 4 minutes. The test now reports the video row's own error.

1752 unit tests and the license, sharing, fork, deletion, import, share-view and sandbox e2e passed.

## Usage, limits and billing groundwork (2026-12-06)

Merged `c051a16` (#104, part). Voice costs money by the character, so usage is metered and costly work is limited before any price is set: a price needs the measurements, and the service needs the limits whether or not it charges. Both live in the person's own object, which is single-threaded, so its counts are exact. The Stripe integration is built behind a seam, off until keys exist.

**In PersonDomain** (vizmode-auth), three new aspects:

- **usage/:** `UsageMonth`, holds, per-story report dedup, `LimitBucket`.
- **plan/:** one row per person, paid only when `active`/`trialing` or granted by the maintainer.
- **billing/:** Stripe event ids kept for 60 days.

StoryDomain keeps a numbered usage outbox and reports in batches after the work, retried from its alarm.

**Metering:**

- **Voice** is counted where speech is made: core's `#speak` asks an optional `SpeechMeter` once per beat for only the speech it will make. It voices in order up to the grant and leaves the rest silent with captions. Narration made before is reused free.
- **Also counted:** stories made (once per story), fresh exports and publications.
- **Not metered:** videos, which are made in the browser at no server cost.

**Limits:**

- **Hourly token buckets per person,** exact since the object runs one request at a time: voice 24,000 characters, 30 new stories, 30 exports, 10 publications, 10 checkouts and portals.
- **At the edge,** Cloudflare's Rate Limiting binding allows 600 page requests per minute per address. Story media is exempt, since a classroom shares one address.

**Stripe:**

- **Checkout and portal** are Stripe-hosted.
- **The webhook** (`POST vizmode.ai/stripe/webhook`) verifies `Stripe-Signature` with WebCrypto's constant-time verify, a 5-minute tolerance and any `v1`. Each event is applied once, a newer snapshot wins, and an ended subscription is never revived.
- **Switching on:** billing turns on only when the secret key, the webhook secret and a monthly price id all exist. Until then the webhook answers 404.
- **Account deletion** calls `forgetBilling`, which deletes the Stripe customer and cancels at once.
- **The maintainer** can grant a plan with `review plan <person> --grant paid --yes`.

**My change at merge:**

- **The cause:** the branch set production's free allowance to 8,600 characters (costs.md's recommendation) while no one can upgrade. That would silence test sessions mid-story, and the free allowance is not yet decided.
- **The change:** production now sets both allowances to an interim 1,000,000 characters (about 19 hours of narration), so usage is counted from now and nothing goes silent. Setting the real allowance is one var.

**Also from the agent:** an undisposed RPC result returned to a Durable Object blocked eviction; `usage-ops.admit` now copies and disposes it.

**Open:**

- the privacy page naming Stripe;
- ElevenLabs' resale terms;
- a story deleted mid-speech undercounts that beat.

**The steps that turn billing on** are in packages/auth/README.md, "Billing": the product and price, the portal, the webhook (events and API version pinned), a restricted key, and the secrets.

## Accounts: a menu, an Account page, handles, profiles, deletion, plan and usage (2026-12-06)

Merged `c270c47`. Account actions had sat as a Sign out button in the middle of the My stories list. They now have a page of their own, as in any web app, including deleting the account, since a person's data is theirs to remove; My stories is only the list.

- **The header menu:** a disc showing the handle's initial, opening to @handle, My stories, Account and Sign out. My stories is only the list now.
- **The Account page:**
  - **Sign-in:** provider and email, on this private page only.
  - **Public profile:** the handle with live availability, and the credit name.
  - **Plan and usage:** from billing's `plan()`. With billing off it shows usage only; with billing open it adds Upgrade or Manage billing, beside the quiet line "Paying covers what voicing costs, and helps keep VizMode free for everyone, educators and students among them."
  - **Danger zone.**
- **Handles:**
  - **Rules:** Toolcog's (3–39 characters, lowercase letters, digits and single hyphens), with our own reserved list (every site route, service words, brand names).
  - **The default:** neutral, generated adjective-noun-number, never derived from identity.
  - **Claims:** one PublicDomain handle table claims atomically, so 16 concurrent claims give exactly one winner.
  - **Changing it:** an old handle redirects and is held for 90 days, with at most 3 held at once.
- **The profile** (`/@handle`): published gallery stories only, keyset-paged, a 404 until there's one. Story pages say "Shared by @handle".
- **The CC credit** defaults to the handle. Existing publications keep the credit their author confirmed.
- **Deletion:** typed-handle confirmation, then in order:
  1. billing's `forgetBilling` deletes the Stripe customer, which cancels at once; if it fails, nothing is deleted;
  2. every story goes, through the shared-asset registry;
  3. share, gallery and profile rows, feedback reports and the studio;
  4. on vizmode-auth, OAuth grants and tokens, the person, sessions and handoff codes;
  5. a second sweep.
- **Open:** #146, a grant made within ~60 s of deletion can escape a lagging KV list.

**At merge:** account.e2e passed its test but failed as a file. Its proxy wrote the response head, then a failed body read made its catch write a head again (`ERR_HTTP_HEADERS_SENT`, unhandled). The same proxy pattern sat in deletion, import and fork. All four now read the body before the head, and destroy the reply if the head was already sent.

## Feedback triage on the Worker: #114 (2026-12-07)

Merged `f9da059`.

- **The index:** reports are indexed in a `feedback` aspect of PublicDomain (id, person, state, disposition). Bodies stay in R2 under `feedback/`.
- **Routes:** under `/review/feedback` behind `VIZMODE_REVIEW_TOKEN`: list (keyset), show, acknowledge, clear (`issue`/`dismissed`/`escalated`), dispositions, backfill.
  - Each step is one synchronous transaction, so concurrent runs take a report once.
  - Clearing deletes the body and nulls the person.
  - Nothing expires.
- **One writer:** the earlier S3 path (needing an R2 key) is removed. This supersedes the 2026-12-06 note that an R2 API token was owed.
- **Account deletion** turns a person's uncleared reports into anonymous `deleted` records.
- **The CLI:** `pnpm --filter @vizmode/mcp review feedback list|show|ack|clear|dispositions|backfill`.
- **The backfill** runs once after deploy, by the CLI. It indexes existing reports and deletes bodies only of reports already cleared; none had ever been cleared in production.
- **Owed:** the scheduled triage task, planned with the user; the packages/mcp README has its exact calls.

## Votes, views and gallery ranking: #143 (2026-12-07)

Merged `1cedf40`.

- **Votes:** in PublicDomain. `Vote`, one per person per story, keyed by story id so it survives unsharing; `VoteTally` is recounted in the same step. Votes are rate limited at 120 an hour in PersonDomain, never on one's own story. Totals are shown only to the owner.
- **Views:**
  - **What counts:** the first Play, Replay or chapter press, relayed from the player.
  - **Dedup:** HMAC-SHA-256 with a daily secret, over story, address and user agent, capped at 10 browsers per address per story per day. Secrets and digests are deleted when the day ends, and no cookie is used.
  - **Not counted:** robots, and the author's own plays.
- **Ranking:**
  - **Top:** the Wilson 95% lower bound, ties broken by upper bound, then views, then newer.
  - **Popular:**
    - **The formula:** Q = W + U·(0.1 + 0.25·v), decayed with a 7-day half-life, stored as log₂Q + t/half-life so only votes and views reorder.
    - **Its bounds:** views weigh at most about one up-vote, and nothing holds off a fresh story for more than about 26 days.
  - **Snapshots:** every 5 minutes while things change, with cursors naming their snapshot. Superseded snapshots are kept for 30 minutes, and an expired cursor continues in the newest.
- **Deletion:** story deletion removes its votes, views and places; account deletion removes the person's votes and recounts. The privacy page explains views exactly.

## Adding VizMode to an AI: #105 (2026-12-07)

Merged `984727b`.

- **Install methods,** each verified against its client's own docs (sources in `packages/site/src/install/clients.ts`):
  - **One click:** the claude.ai connector link (documented by Anthropic), Grok Build (Cursor's new name, which keeps the `cursor://` deeplink), VS Code.
  - **One command:** Claude Code (`--scope user`), Codex, Gemini CLI.
  - **ChatGPT:** has no link (Plugins, then Add custom MCP server; full support on Business, Enterprise and Edu).
- **serverInfo** gains a title, description, website and themed icons, served from mcp.vizmode.ai, since the spec asks clients to check that icons come from the server's own origin.
- **The directories (research on #105, nothing submitted):**
  - **Anthropic's** excludes text-to-speech without Anthropic's written permission.
  - **OpenAI's** forbids upgrade prompts, which our usage text gives.
- **Open:** how a Claude Code user with the hosted server finds the story (nothing opens locally). The home hero still names Cursor.

## Clients that can't show a view get the story's link (2026-12-07)

Merged `7baf1ae`.

- **The detection:** clients show views only if they advertise `capabilities.extensions["io.modelcontextprotocol/ui"]` with `text/html;profile=mcp-app`, per the ext-apps spec's negotiation; clientInfo no longer counts.
- **Why the old rule was wrong:** "any client but claude-code" gave Codex CLI and Gemini CLI a scene_show that showed nothing.
- **What those clients get:** the owner-only link `https://vizmode.ai/s/<id>`, given once with the first beat. It sends the owner through sign-in to the live page and stays a 404 for anyone else, even after sharing.
- **Logged:** each client's capability, locally and hosted.
- **Unverified:** that claude.ai on the web sends the capability as Desktop's `claude-ai` does. If not, it gets a link instead of a view. Check the hosted log on the user's next claude.ai session.

## Review covers every public field; deploys don't send stories back (2026-12-07)

Merged `d566149`. Step 0 of notebooks/review-agent.md. The agent corrected that plan's premise: sources were already covered, since beats stamp them.

- **The real gaps:** pre-license rows took a new credit at once; the origin credit and the fork copy were updated in place.
- **The worst:** `revisionOf` includes the viewer and exporter builds, so after any deploy, republishing an unchanged story (even to change its shelf) sent it back to review and deleted its approved snapshot, taking it out of the gallery.
- **The fix:**
  - **What decides:** `contentDigest`, the public form and StoryContent, with no build. `publicKey` adds the entry, license, credit and origin.
  - **Changes wait:** in a `PublicationChange` row while the gallery, search, embeds and forks keep the approved version.
  - **Category** moves without review (one of our own shelves, no author words).
  - **Snapshots** are kept under the digest and never rewritten.
  - **Migration 0007:** existing approvals stand.
- **The author's words** say plainly that changes wait and the gallery shows the approved version.

## Renaming, and instant Submit (2026-12-07)

Merged `0c50c09`, then `89225f5` and `0e9a864`.

- **Renaming:** an owner renames a story and edits its description, and the person's fields stay: the model's later ones are refused, with readout lines saying why. A published story's rename waits for review via PublicationChange.
- **Submit answers at once:** about 12–38 ms locally, against roughly 500–800 ms before, and longer in production. Freezing (page, posters, digest, snapshot) runs from the story's DO queue and alarm, one row per content digest. It retries for about two hours, then holds with a reason; the review Workflow waits until the snapshot exists.
- **The publish step's missing title or description:** it first became inline fields in the publish step. That was wrong: editing a story's words and publishing it are separate operations, and the fault being fixed was only that the step sent the person to ask an agent for words they could type themselves. Being reworked so the checklist item opens the story's own edit dialog.
- **Wording:** "your AI" replaces "your assistant" in the publish step and the edit dialog.

## Views and the clients that show them: an incident (2026-12-07)

- **What broke:** `7baf1ae` decided views by the MCP Apps capability alone and required the view's exact type in `mimeTypes`. For a few hours a client advertising the capability another way could lose `scene_show`. `7cce787` accepts any MCP Apps capability, and `090e38a`/`0c605c5` also accept Claude's apps by name, which heals conversations stored as "no views".
- **What looked like a remaining break wasn't one:** the conversations still without `scene_show` were Claude Code sessions started from claude.ai's web app. They reach the server through claude.ai's connector proxy (user agent `Claude-User`, protocol `2026-07-28`), name themselves `claude-code`, and advertise no MCP Apps, so they get the story's link, as designed. Chat conversations (`Anthropic/ClaudeAI`) got views throughout, and the log shows them reading the view's resource.
- **A wrong turn, taken back:** `7ea4738` gave views to everything claude.ai relays. That would have handed Code sessions a `scene_show` that shows nothing. It was live for a few minutes and is reverted.
- **Kept:** every log line now ends with what the client advertised (`caps … ui …`), word for word, so the next question about a client's views is answered from evidence.
- **Lessons:** `timeout` doesn't exist on macOS, which silently emptied two log watches (use `perl -e 'alarm N; exec @ARGV'`). And the user agent alone doesn't tell claude.ai's surfaces apart.
- **Checked on the way:** the in-chat view passes all 14 app e2e tests, local and hosted, on Playwright's Chromium. Its page grew gradually from 6.8 MB (12-05) to 8.3 MB, so size is not the cause; loading fonts and math on demand in chat remains the lever.

## One Share on a story's page: the player's (2026-12-07)

- **The fault:** on a story's own page on vizmode.ai, the player bar's button read "Share on vizmode.ai", sending the person to where they already were, and a second Share button sat under the player. The owner's page had two Share controls: the player bar's, which left for `/mine/<id>?share` (reloading the same page), and the page's own under the player.
- **The decision (the coordinator's):** on the site's own pages, the player bar's Share is the one share control. It reads "Share" and opens the page's own sheet. The page's separate Share button goes. "⋯" and the status line ("Private", "Shared by link", …) stay.
- **How:** the frame asks the page through the relay. `share-able` asks whether the page has a sheet, and `share` carries where the button is, measured from the frame's right and bottom edges (`ShareAt`).
  - The site's StoryPlayer answers only on a story's page (`shares`) and fires a page event (`share-asked.ts`).
  - The sheet opens beside the button. On a wide screen it is a popover anchored on a virtual box at the button, below it or above it if there's no room. On a phone it is the usual bottom sheet.
  - The design system's Popsheet now takes no trigger, an `anchor`, `side` and `returnFocus`; focus goes back into the player when the sheet closes.
  - A second press closes it. So does a press in the player, heard as the page's window losing focus to the frame; a Share within 500 ms of that close is the same press.
- **Fullscreen:** the player's fullscreen belongs to its frame, and nothing of the page can show over it. So the page leaves fullscreen first, then opens the sheet; the anchor, measured from the frame's bottom right, still finds the button.
- **Each page that frames a player:**
  - **The owner's story page** (`/story/<id>`, reached also by `/s/<id>`, `/mine/<id>` and `/gallery/<id>`): the bar's Share opens the owner's sheet, with link, Stop sharing, Share to an app, Embed, Download and Publish. A story with no turn has no player, so it keeps the page's Share button.
  - **Anyone else's story page** (shared, or published, the gallery's): it had its own sheet (StoryShare). The bar's Share now opens it, and its separate button is gone; Vote stays.
  - **The home page's conversation:** has no sheet, so its players show no Share, as before.
  - **Embeds on other sites:** never had a bar Share, and still don't. Their corner link leads to the story's page.
  - **Unchanged elsewhere:** the in-chat view keeps its SharePopover (whose More still opens `/mine/<id>?share`, which opens the sheet as the page loads, beside the player's corner). A relayed player in a page without a sheet (host-local's sandbox page) keeps "Share on <site>". No player on vizmode.ai says "Share on vizmode.ai".
  - The live player may no longer open `/mine/<id>` through the page; nothing asks it to.
- **Verified:** sharing.e2e now proves, on the owner's live page:
  - the bar's Share is labeled "Share", and no "Share on" button exists;
  - the page has no button named Share;
  - the sheet opens with its link and every row, its right edge aligned with the button;
  - a second press closes it;
  - pressed in fullscreen, the page leaves fullscreen and the sheet shows.
  - On a gallery story's page, the visitor's sheet opens from the bar and copies the link and the embed code.
  - share-view.e2e proves the `?share` landing still opens the sheet, and after a reload the only Share is the player's.
  - publish, license, interface and my-stories open their sheets through the bar (`e2e/story-share.ts`). Those that emulate a 2× screen now launch Chromium at 2×, since they press inside the sandboxed frame.
- **Also fixed on the way:**
  - `pnpm lint` failed on main, from an unnecessary assertion in packages/mcp's service.ts;
  - sharing.e2e read the live frame's `src` before the island had set it.

## The home page's More stories: hand-picked, changed by deploy (2026-12-07)

- **What was tried:** `b92f3c7` made the row a server island asking the gallery for its top four by Popular at request time.
- **Why it was undone:** the row changes only when someone chooses to change it, so it belongs to the deploy. An island costs a request-time query on every home page load for content that doesn't change, and ranking by Popular would put whatever ranks there on the front page unchosen. The row is chosen by hand instead, with a Riemann Hypothesis explainer, to come, in place of the sword slash.
- **Now:** the row is part of the prerendered home page, with no island and no request-time query. It shows compact gallery cards (`StoryCard`, poster with length and title, linking to `/story/<page>`), four across and two by two on a phone.
  - **The list:** `FEATURED` in `packages/site/src/featured.ts`, gallery ids in order: the sewing machine, the 6502, the Riemann hypothesis proof, scrambled eggs. The sword slash is out (the Riemann story took its place), and the paper crane gave up the fourth place.
  - **The data:** `pnpm --filter @vizmode/site featured` reads each card from production's `/gallery.json` and its posters from `/gallery/<id>/poster.png` and `poster-light.png`. It refuses, writing nothing, any id not in the gallery and names it. It writes `src/featured.json` and `featured/<id>.png`, which are committed. `scripts/assets.ts` copies the posters to `/featured/`, and the build never touches the network.
  - **For these four,** production's light poster is byte for byte the dark one, as the gallery itself shows them.
- **To change the row:** edit `FEATURED`, run the script, commit `src/featured.json` and `featured/`, and deploy. The site's unit test fails if a listed id lacks its card or posters.

## Share cards: what a story's link unfurls as (2026-12-07)

A shared link is how most people first meet a story, so what it unfurls as is the story's first impression. Before this, a story's page offered its raw 1280 × 720 poster as og:image, with no title, mark or size, and no image size or alt anywhere.

**The card** (`packages/mcp/src/card/`), 1200 × 630, dark like the site's own card (`brand/applications/social-card.html`):

- **The poster is the hero,** framed as a player: 672 × 378 at the right, on the page tone (`#141414`), with the scene's ground inside it, a hairline, a 16 px radius, the cue-blue play button in the middle, and the running time in the gallery's length badge.
- **The column beside it** sits on the poster's grid: the lockup (the brand's own `lockup-dark.svg`, unchanged) level with its top, the category's baseline at its bottom, and the title centered between, in Inter Display SemiBold at −0.012 em.
- **The title** is fitted to the column's 360 px: the largest size from 56 down to 32 that holds it in three lines with every word whole, taking a line fewer for up to 4 px less; four lines only rather than going below 32; then balanced over every way to break it (narrowest widest line, then widest narrowest). Below 32 a word wider than the column is broken with a hyphen, so a title is never cut. Titles are at most 80 characters (core's `STORY_TITLE_LIMIT`).
- **Faces:** characters the 21 KB Inter Display cut lacks fall back to Inter SemiBold, then to JetBrains Mono Bold, the one scene face with ℝ.
- **Chosen by looking:** all 21 published stories' posters and six edge cases (an 80-character title, a 45-letter word, two light posters, a title of symbols and accents, a one-word title) were drawn and looked at through five rounds. Rejected along the way:
  - a 720-wide poster, which left the title too narrow a column;
  - a full-bleed poster with a scrim, which hid the left third of every poster, where labels usually sit;
  - centering the title on the poster's middle with the lockup above, which floated;
  - four lines at 56 before three at a smaller size.
- **Light or dark:** dark only, matching the site's card and every poster, which is drawn on the scene's ground. A story that paints its own light ground shows as a light frame, which reads as intended.

**Drawn once, kept in R2, never per request** (`card-ops.ts`, `card-r2.ts`):

- **When:** the first time anyone asks after what the card shows changed. A card's stamp is a digest of the design version (`CARD_DESIGN`), title, category, running time, and the poster's own stamp. For a story as it stands that is poster-ops's digest; for the gallery's version it is the approved revision, whose frozen poster never changes.
- **So a rename, a new poster, new narration, a published change, or a new design** each make a new stamp, and the next ask draws again. An unchanged ask costs an R2 head.
- **Where:** `cards/<story>.png` for the live story, and `cards/<story>-gallery.png` for the version the gallery shows. Both are deleted with the story.
- **The live story's facts come from its Durable Object** (`StoryDomain.cardSource`), which also makes its poster current. The gallery's come from the approved entry.
- **Why lazily, not at share or publish:** a card is needed only once a link is pasted, most stories are never shared, and drawing on ask needs no hook in each path that changes a title or poster.

**Rendering in a Worker.** Nothing server-side rasterized text before: the scene draws text as outlines and resvg rasterizes paths. The card does the same, in a new Dynamic Worker, the card isolate (`card/entry.ts`, built by `scripts/build.ts`):

- fontkit lays the title out from the site's faces into outlines;
- resvg-wasm, the rasterizer's own build, draws the SVG with the poster as a data URI;
- it runs with no network and no bindings, like the exporter, so fontkit and the faces never load into the isolate the Durable Objects share;
- it is recycled past resvg's 64 MB bound, as the rasterizer is.

Satori was not needed: the layout is one column and a frame, and fontkit already measures and outlines in the repo's isolates.

**Measurements:**

| What                                                                                                                                              | Size or time                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Card isolate's code                                                                                                                               | 0.47 MiB                                                                                                     |
| Faces, as Data modules                                                                                                                            | Inter Display 21 KB, Inter SemiBold 420 KB, Inter Regular 412 KB, JetBrains Mono Bold 278 KB                 |
| resvg                                                                                                                                             | 2.36 MiB, shared with the rasterizer's build                                                                 |
| Composing the SVG, 27 cards (`scripts/card-measure.ts`, Node, this Mac)                                                                           | median 4.4 ms; 2–75 ms, longest for the 80-character and symbol titles, whose balancing measures every break |
| Rasterizing with resvg-wasm                                                                                                                       | median 92 ms (90–142)                                                                                        |
| Rasterizing with native resvg-js (`scripts/cards.ts`)                                                                                             | ~38 ms                                                                                                       |
| PNG                                                                                                                                               | median 74 KiB (39–155)                                                                                       |
| In workerd under the test harness (`share-card.e2e.ts`), crawler's first fetch through site → vizmode-mcp → story object → cold card isolate → R2 | 309 ms                                                                                                       |
| A redraw after a rename                                                                                                                           | 114 ms                                                                                                       |
| A kept card                                                                                                                                       | 7 ms                                                                                                         |

Production CPU time is not measured, since nothing is deployed. The isolate's work is about 100 ms of CPU per drawing, once per change, and each drawing is logged with its wall time.

**Never broken** (`story-page.ts`'s `serveStoryCard`):

- A card that can't be drawn (no poster, or a failure, logged) falls back to the plain poster, and a story with neither redirects to `/social-card.png`.
- A story the asker may not see is a 404, as every part of its page is. A private story's page sends a crawler "Story not found", noindex and the site's card, and nothing of the story but the address it asked for. The e2e checks this after unsharing.
- The fixtures serve no card, so `pnpm dev` exercises the fallback.

**Tags** (`packages/site/src/social.ts`, set by `Layout.astro`):

- **Every page sends:** og:type, site_name, title, description, url; og:image with og:image:type, width, height and alt; twitter:card `summary_large_image`, twitter:title, description, image and image:alt.
- **Story pages** (the owner's, shared and published) name `/story/<page>/card.png`, with the alt "<title>: a narrated, animated VizMode story" and og:type `video.other`. A published story adds `video:duration`; a shared story's length isn't on its page.
- **Home and the gallery** keep `/social-card.png`, now with its size and alt.
- **oEmbed's thumbnail** is `/shared/<page>/card.png` at 1200 × 630.

**X's player card: not used.**

- **X's markup requires** `twitter:site` (or `site:id`) for a player card, and Brightcove's and JW Player's guides say X shows one only after approving the domain.
- **VizMode has** no X account, and no approval.
- **Why not try it anyway:** a player card X won't honor risks showing no card at all, while `summary_large_image` always shows the story's card.
- **The source:** X's own player-card page answers 402 to a fetch from here, so this comes from its markup reference and those guides, not from a live test.
- **The embed:** it is framed from any origin already (sharing e2e). If VizMode gets an X handle and approval, `social.ts` is the one place to add `twitter:player` with `/embed/<page>` at 960 × 600.

**Verified:**

- unit tests of the fitting (sizes, line counts, balance, hyphenated breaks, every published title and the edge cases measured in the real faces), the stamp, and the lockup held to the brand's file (`mcp/test/card.test.ts`);
- the tag set read back with the tests' own meta parser, and the fallbacks (`site/test/social.test.ts`, `site/test/meta.ts`);
- `mcp/e2e/share-card.e2e.ts` against the whole local stack:
  - a shared page's og:image is its card, and fetches as a PNG of 1200 × 630;
  - asked again, the card is the same ETag and bytes;
  - a rename draws it anew;
  - unshared, the page tells a crawler nothing and the card is a 404;
  - published, the gallery's card is served and `video:duration` is set.

**Not verified:**

- real unfurls on X, Slack, iMessage, LinkedIn or Discord, which need the deployed site;
- production CPU time;
- how X crops the card in each of its layouts.

Once deployed, check with each network's preview tool (LinkedIn's Post Inspector, Slack's unfurl in a test channel, Facebook's Sharing Debugger), and post a link on X.

**Found on the way:** `license.e2e.ts` fails at "Back" in the share sheet after the phone-size viewport change, with the button detached from the DOM. It fails the same on `main` at `facc9dd` without this branch, so it isn't from this work. All other mcp e2e suites pass.

## Auto-connect: an organization's members, by Claude's identity assertions (2026-12-07)

- **Why:** an organization's Claude can connect its members to VizMode itself (auto-connect), and VizMode refused the grant. Any organization can turn auto-connect on by itself, so the design trusts Claude-issued identities with no registration per organization, and was revised to match (below).
- **What claude.ai's connection test showed, failing:** a POST to `https://vizmode.ai/oauth/token` with `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer`, `client_id=https://claude.ai/oauth/mcp-oauth-client-metadata/confidential_client`, `private_key_jwt` with the client assertion's `aud` our issuer (`pkjwt_aud_variant: issuer`, falling back to the token endpoint on some errors). VizMode answered 400 `unsupported_grant_type`. The setup offers "Claude-issued" ("Claude signs each member's identity assertion. No identity provider needed.") and "IdP-managed", an issuer URL of the form `https://identity.anthropic.com/issuers/iss_<id>`, and an optional tenant ID.

**Sources** (read 2026-12-07):

- claude.com, [Enterprise Managed Auth for connectors](https://claude.com/docs/connectors/building/enterprise-managed-auth.md): the flow, the claims, the ten validation checks in order, the error codes, "find the user", express admin setup, and the cases to check before launch. The source of most decisions here.
- claude.com, [Authentication for connectors](https://claude.com/docs/connectors/building/authentication.md): CIMD, and that Claude presents the `/confidential_client` document when our metadata lists `private_key_jwt` ("on Enterprise Managed Auth exchanges it can do this even when `none` isn't listed").
- MCP, [Enterprise-Managed Authorization](https://modelcontextprotocol.io/extensions/auth/enterprise-managed-authorization) and its [specification](https://github.com/modelcontextprotocol/ext-auth/blob/main/specification/stable/enterprise-managed-authorization/2026-07-28/enterprise-managed-authorization.mdx) (SEP-990): `audience` is the AS's issuer; `resource` optional and if present the MCP server's; the token audience-restricted to it; support advertised as `urn:ietf:params:oauth:grant-profile:id-jag` in `authorization_grant_profiles_supported`; "use the subject claim as the primary stable identifier".
- IETF, [draft-ietf-oauth-identity-assertion-authz-grant-06](https://www.ietf.org/archive/id/draft-ietf-oauth-identity-assertion-authz-grant-06.html) (ID-JAG): `sub` unique when scoped by `iss` (or `iss`+tenant); `aud_tenant`; `invalid_grant` for a failed check (§4.4.3).
- RFC 7523 (the JWT bearer grant and JWT client authentication), RFC 7521 (assertion framework), RFC 8707 (resource), and the [Client ID Metadata Documents draft](https://datatracker.ietf.org/doc/draft-ietf-oauth-client-id-metadata-document/), as workers-oauth-provider 1.4 implements them (its `docs/advanced-configuration.md`, "Enterprise-managed authorization", experimental).

**Observed, by fetching:**

- `https://claude.ai/oauth/mcp-oauth-client-metadata/confidential_client` (`cache-control: public, max-age=300`): `token_endpoint_auth_method: private_key_jwt`, `token_endpoint_auth_signing_alg: ES256`, `jwks_uri: https://claude.ai/v1/mcp/jwks`, `grant_types` including the JWT bearer grant, redirect `https://claude.ai/api/mcp/auth_callback`. The public document is the same with `none` and no keys.
- `https://claude.ai/v1/mcp/jwks` (`max-age=3600`): one P-256 key, `alg: ES256`, `use: sig`.
- **No Claude issuer could be fetched:** none is published without an organization's id, and `identity.anthropic.com` is a static bucket answering 404 (`NoSuchKey`) elsewhere. Its sibling, `https://identity.anthropic.com/agents` (Claude Tag's issuer for every organization), has a minimal discovery document (`issuer`, `jwks_uri` at `/agents/jwks.json` on the same host, ES256) with `max-age=300`. The EMA docs say a Claude issuer's document "isn't a full OpenID Connect configuration", so only `issuer` and `jwks_uri` are read.
- **The claims, as the docs give them** (not yet seen from a real assertion): `iss`, `sub`, `email`, `aud` (an array of our issuer), `client_id`, `scope`, `aud_tenant`, `iat`, `exp` (45 s after `iat` in the example), `jti`; optionally `auth_time`, `amr`, `acr`; header `typ: oauth-id-jag+jwt`. No `resource` claim appears in Claude's example; the library accepts one and checks it.

**The decisions:**

1. **Accounts are never merged across issuers or with Google and GitHub.** A member's account is keyed within its issuer, the person id the digest of provider and subject as for Google and GitHub:
   - **A Claude issuer's member** (provider `claude`): by their email, lower-cased with dots and plus tags kept (subject `<iss>#<email>`), as Claude's docs ask ("find the user by `email`, not by `sub`, which is opaque"). So a `sub` that changes cannot leave a member's stories in an account they no longer reach. The latest `sub` is kept beside it (Person's `assertedSubject`, migration person 0002) for diagnosis only. A Claude-issued assertion with no address is `invalid_grant`, saying so.
   - **An identity provider's member** (provider `organization`): by `sub` (subject `<iss>#<sub>`), as the MCP extension asks ("the subject claim as the primary stable identifier"); the email, which an identity provider may leave out, is kept for contact only.
   - Either way the issuer is in the key, so the same email under two organizations is two accounts, and neither is ever joined to a Google or GitHub account with that email.
   - **Revised at review:** the first version keyed Claude members by `sub` too; the coordinator moved them to email, following Claude's docs.
2. **Which issuers (revised by the coordinator):**
   - **Claude-issued:** any issuer of exactly the form `https://identity.anthropic.com/issuers/<id>` (`[A-Za-z0-9_-]{1,128}`, one segment), matched on the string as sent, never parsed, so an upper-case host, a port, an escape, a dot segment, a trailing slash or `/agents` are not Claude's. No registration. **Organizations self-serve:** an admin picks Claude-issued in claude.ai and continues; nothing is entered in VizMode, and no tenant ID.
   - **Why this is safe:** the docs say the issuer URL "belongs to the customer's Claude organization", its id "differs for each Claude organization", and "Claude issues and signs the assertion", naming "a current member of the issuer's Claude organization". The signature is checked against the keys from that issuer's own discovery on identity.anthropic.com, and, by decision 1, an issuer reaches only accounts its own assertions made. The docs' warning (anyone can put any address in `email`) is about signing in by email, which VizMode never does.
   - **IdP-managed (any other issuer):** trusted only once the maintainer registers it. A self-serve registration page for an organization's admin, and express admin setup (`ema_issuer:manage`), are follow-ups.
   - **Account creation per issuer:** 100 at once, then 100 an hour (2,400 a day), exact in the issuer's object. Past it, 429 `temporarily_unavailable` with `Retry-After`.
   - **Exchanges per issuer, not per address (revised at review):** every organization's exchanges come from Anthropic's few egress addresses, so the JWT bearer grant skips the token endpoint's per-address limit (60 a minute). It is limited per issuer instead, 600 a minute (`EMA_LIMIT`, Workers rate limiting, keyed `ema <iss>`), enough for some 36,000 members of one organization exchanging hourly. The limit is taken once the client has authenticated as Claude's, so no one else can spend an organization's allowance by naming its issuer. Every other grant keeps its per-address limit.
3. **Verify everything.** Most checks are the library's experimental `enterpriseManagedAuthorization` (Claude's docs: "Use the JWT validation built into your authorization server product … rather than writing your own signature verification"):
   - **The client:** only Claude's `/confidential_client`. Its `private_key_jwt` is verified against its metadata document's keys, the document fetched over https with `global_fetch_strictly_public` and cached as its headers say. The client assertion's `aud` may be our issuer or token endpoint. Its `jti` is marked in KV, best effort, by the library. Public clients may not use the grant.
   - **The issuer:** a Claude issuer by form, any other by registration, both before any fetch. Keys come from `<iss>/.well-known/openid-configuration`: no redirect followed, 64 KiB at most, `issuer` equal to `iss`, an https `jwks_uri`, which for a Claude issuer must be on identity.anthropic.com. It is cached per isolate for its max-age (60 s to an hour). Nothing the assertion names (`jku`, `x5u`, `jwk`) is used.
   - **The assertion:** `typ` `oauth-id-jag+jwt`; ES256 or RS256, never `none` or HMAC; signature; `aud` our issuer, as a string or one-element array; `client_id` the presenting client; `sub` present; `exp`, `iat`, `nbf` within 60 s of skew; at most 5 minutes from `iat` to `exp`; `resource`, if present in the request or the assertion, vizmode-mcp's (`invalid_target` otherwise); `authorization_details` and `cnf` refused; `scope`, if present, must include `explainers` (`invalid_scope`).
   - **Replay:** each `jti` is spent once in the issuer's `IssuerDomain` (strongly consistent), kept until `exp` plus 2 minutes, after the library's own KV marker. A registered tenant ID must equal `aud_tenant`; for an unregistered Claude issuer `aud_tenant` is ignored, as the docs say it only chooses a workspace.
   - **Errors:** every refusal is answered with the right code and a description naming the check that failed. The library answers its own as a generic "Invalid assertion", so `onError` rewrites them from its internal reason, and ours are carried on the request's trace and answered in place of the library's generic one. Each is logged with its reason; no stack, email or subject goes on the wire or in the log.
4. **The tokens** are VizMode's ordinary ones: bound to `https://mcp.vizmode.ai`, scope `explainers`, an hour, no refresh token (as the docs ask), props `{personId, since}`. So vizmode-mcp is unchanged, and a deleted account's tokens are refused as before (oauth-grants.ts). The metadata now lists the JWT bearer grant in `grant_types_supported` and `authorization_grant_profiles_supported: [urn:ietf:params:oauth:grant-profile:id-jag]`, and already listed `private_key_jwt` and `none`.
5. **Deletion, the Account page, the privacy policy:**
   - **Members never sign in to a browser,** so they have no Account page. They write in, and the maintainer runs `review member find <email>` (the directory keeps a digest of each such account's email) and `review member delete <person> --yes`. That deletes, in order, their stories and everything vizmode-mcp keeps (billing first, through its hooks), their grants and person, the directory's entry, and a last sweep. It is refused for Google and GitHub accounts.
   - **Account page:** labels added for the two providers, shown once members can sign in to a browser.
   - **Privacy policy:** a new section, "If your organization connects you", says what Anthropic sends and what we keep. We keep no sign-in details. The Anthropic entry under "Who else handles it" points to it, retention says "until you ask us to", and deletion says how. The user reviews the copy.

**Built** (packages/auth, one concern per directory):

- `ema/`: the grant's options, trace and words;
- `issuer/`: `IssuerDomain`, one per issuer, holding its registration;
- `replay/`: spent jtis;
- `member/`: the account bucket;
- `directory/`: `DirectoryDomain`, the listing and the email index;
- Durable Object migration `v2`;
- PersonDomain's `assert`, `isAsserted` and `erase`;
- AuthRpc's issuer and member calls for vizmode-mcp;
- vizmode-mcp's `/review/issuers` and `/review/members` routes and the `review issuer …` and `review member …` commands.

**Verified here** (keys made in the tests; every document a fixture; nothing reached the network):

- `auth/test/auto-connect.test.ts`, in workerd:
  - the metadata;
  - a good Claude-issued assertion (an hour, no refresh token), and the same member again, with and without `resource`, and with the token endpoint as the client assertion's `aud`;
  - a Claude member is their email at their issuer: another case of the address is the same account, a new `sub` reaches the same account, and another address (a plus tag, a dot) another; the same email under another issuer is another account; a Claude-issued assertion with no or a malformed email is refused;
  - an identity provider's member is their `sub`: a new email reaches the same account, another `sub` another, and an assertion with no email is accepted;
  - 70 JWT bearer requests from one address are never answered 429, while the code grant from one address still is;
  - a replayed `jti`;
  - unknown and lookalike issuers, refused with no fetch;
  - wrong `aud`, expired and future assertions, a bad signature, a wrong `typ`, `alg: none`;
  - one organization's key naming another's issuer;
  - a foreign `resource` (`invalid_target`);
  - a wrong `client_id`, and a scope without `explainers`;
  - another authenticated client (`unauthorized_client`), a client assertion with an unpublished key or the wrong `aud`, and none at all (`invalid_client`);
  - a registered tenant required and an unregistered one ignored;
  - an identity provider trusted only while registered;
  - bad registrations refused;
  - a member deleted, with their tokens.
- `auth/test/ema.test.ts`: the issuer form, the account key of each kind, discovery's checks and caching, jti spending, the 100-an-hour bucket, the per-issuer limit's key, which requests skip the per-address limit, and the words of refusals.
- `mcp/test/auto-connect.test.ts`: the full exchange, then `scene_beat` and `scene_get` through vizmode-mcp's MCP with the token; an identity provider registered and removed with the CLI; a member found by email and deleted, after which their token gets 401.

**Only claude.ai's real test, after deploy, can verify:**

- that a real Claude issuer's discovery document has `issuer` equal to the URL and its `jwks_uri` on identity.anthropic.com (inferred from `/agents`; if not, the test will say "puts its keys on …", a one-line change);
- the assertion's real claims and `alg`;
- that a Claude-issued assertion always carries `email` (the docs' example and the consent text say so); without one it is refused;
- that Claude's client assertion verifies against `https://claude.ai/v1/mcp/jwks` with `aud` our issuer;
- how Claude treats a 429 from account creation.

**Open:**

- **Unauthenticated JWT bearer requests are not rate limited** (the coordinator: don't limit them per address). Each is refused at client authentication, which costs a cached metadata document, a cached key set and one signature check. If abuse shows, a high per-address ceiling on this grant alone is the remedy.
- **A member who changes their Claude email** reaches a new, empty account under the new address; their old one stays until they ask for it to be deleted. That is the cost of keying by email, which Claude's docs choose.
- **Members can't use the site:** the viewer, My stories or the Account page. A sign-in link minted over MCP is the likely way, and needs its own design. Designed below ("Work accounts on the website").
- **Removal lag:** a member removed from their organization keeps their current token for up to an hour, as the docs say of every connector. A member who deleted their account and uses VizMode again while their organization connects them gets a new, empty account.
- **Listing:** the directory's Auto-connect label needs a Verified listing and setup documentation (the docs' launch checklist). Neither is done.
- **Replay of client assertions** rests on the library's KV marker, which is best effort.

## Work accounts on the website: auto-connect members on vizmode.ai (2026-12-07)

**Why:** a member whom auto-connect brings in through Claude has no way into vizmode.ai, so they can't open their stories full size, share from the site or download. The design is meant to be simple and safe for an organization: sharing by link works, the gallery is left out (decision 8 says why), and the enterprise security story is worked through below. This entry is the design's reasoning. The decisions, flows, data model and order are in PLAN.md, "Work accounts on the website". Nothing is built.

**Sources** (read 2026-12-07):

- claude.com, [Enterprise Managed Auth for connectors](https://claude.com/docs/connectors/building/enterprise-managed-auth.md). Every claim below about what Claude sends and when comes from it:
  - "When a user is removed from the customer's Claude organization, Claude stops signing Claude-issued assertions for them. Tokens you already issued stay valid, so the lifetime bounds how long that user keeps access."
  - "A Claude-issued assertion names a current member of the issuer's Claude organization by the address of their Claude account."
  - `aud_tenant`: "Administrators enter it in Claude for Claude-issued assertions … Claude doesn't check the value."
  - `auth_time`, `amr` and `acr` are optional, and "a missing `amr` doesn't mean the user skipped multi-factor authentication".
  - The example's claims carry no organization name.
  - "An issuer URL isn't a secret."
  - Setup and testing are done "signed in as an Owner or Primary Owner".
- claude.com, [Open external links from MCP Apps](https://claude.com/docs/connectors/building/mcp-apps/external-links.md):
  - `ui/open-link` shows an "Open external link" modal with the URL.
  - Only a directory connector's "Allowed link URIs" skip it, and only "after a real user gesture".
  - A bypassed request "doesn't indicate whether the browser actually opened the tab".
- platform.claude.com, [Claude Platform OAuth](https://platform.claude.com/docs/en/manage-claude/oauth-apps/overview.md):
  - a Beta Service;
  - "how a customer approves your product to use their Claude organization", for Linked billing;
  - only "the Admin or Billing role" approves.
  - It signs no member in to a website.
  - A web search for a "Sign in with Claude" for organizations' members found nothing else.
- The code as it stands:
  - packages/auth: `ema/`, `person/`, `session/`, `signin/`, `account/`, `service.ts`;
  - packages/site: `session.ts`, `story-page.ts`, `media.ts`, `pages/s/[id].astro`, `pages/account.astro`, `pages/privacy.astro`, `islands/ShareSheet.tsx`;
  - packages/viewer: `share.ts`, `ui/SharePopover.tsx`;
  - packages/mcp: `mcp/share-tools.ts`, `viewer/viewer-signin.ts`.

**Two facts from the code shaped the design:**

- **The site's sign-in is the issuer's own session**, `__Host-vizmode-session` on the apex, which `/authorize` also reads (signin-flow.ts's `signedIn`). Any web session for a work account would therefore be able to approve a new OAuth client as that account. That client would be a personal Claude Code, say, with a 30-day refresh-token grant that no assertion renews and no removal ends. So the design makes `/authorize` and the viewer handoff treat a work account's session as signed out. Without that, a browser session would be a bridge out of the organization.
- **`__Host-vizmode-viewer`** is vizmode-mcp's older viewer origin (viewer-signin.ts). The site no longer uses it, and the design doesn't either.

**What the assertion proves, and what it doesn't:**

- **It proves:** that Anthropic, signing for one Claude organization's issuer, says a current member of that organization, whose Claude account has this address, is using Claude now.
- **It doesn't prove:**
  - that the organization verified the address's domain;
  - that the member used SSO or MFA (`amr` and `acr` are optional and passed through);
  - the device;
  - the organization's name;
  - anything about the moment after it expires, about 45 seconds in Claude's example.
- **So VizMode adds no assurance of its own.** A work session inherits whatever Claude's sign-in enforced, and only for as long as a recent assertion vouches for it. Membership can't be checked on demand: VizMode can't ask Anthropic, and the only signal is the next assertion, or its absence. Every bound below is a bound on how stale that proof may be.

**The use cases, and what each needs:**

- **An employee watches a story full size, finds it later, shares it with a colleague or a customer, or downloads it.** They need the owner's page, My stories, the share sheet and downloads, reachable from the conversation they are in.
- **An admin wants to know what VizMode holds about members and how to remove it.** They need a list and deletion, on proof that they administer the connection. A plain account of what is kept goes in the privacy policy.
- **A member leaves the company.** Access must end without VizMode being told. Their data must not linger, or pass to whoever gets their address next.
- **A member also has a personal account.** The two must not mix, and the browser must always say which account it is in.

**How a member reaches the site: the options compared.**

| Option                                                                                | For                                                                                                                                                                   | Against                                                                                                                                                                                                                                                    | Verdict                                                                                                        |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A sign-in link made by the in-chat view (app-only tool), opening a short work session | Rests on the same proof as MCP access, a token at most an hour from an assertion; nothing for the member or admin to set up; no email; works for both kinds of issuer | A bearer link for its 5 minutes; the session outlives the proof by its length; needs a view                                                                                                                                                                | **Chosen**                                                                                                     |
| "Sign in with Claude" (OpenID Connect for organizations' members)                     | The site could check membership itself, at any time; revocation would be immediate                                                                                    | Not offered, as far as the docs show. Claude Platform OAuth is an organization-level billing approval by Admins, in beta                                                                                                                                   | Replaces the links if it appears                                                                               |
| The organization's own SSO, per organization                                          | The usual enterprise answer; real revocation                                                                                                                          | Only for organizations with an identity provider. Claude-issued organizations have none, by design, and an admin would have to set up VizMode in their IdP. This is a product for enterprises, not for a demo                                              | Deferred; the registered IdP issuers are its natural start                                                     |
| An email magic link to the member's work address                                      | Familiar; works with no view                                                                                                                                          | Email alone would grant access, which Claude's docs warn against ("Sign a user in by `email` only when…"). It bypasses membership, so a removed member with mail forwarding still gets in. It needs email sending, and the address then decides everything | Rejected                                                                                                       |
| Linking a Google or GitHub sign-in to the work account                                | One sign-in                                                                                                                                                           | A silent bridge between work and personal. It outlives membership. Notebook decision 1 already refused it                                                                                                                                                  | Rejected                                                                                                       |
| A model-visible tool that returns a sign-in link                                      | Works in clients without a view                                                                                                                                       | The model reads untrusted content, and a prompt injection could have it post the link to another connector                                                                                                                                                 | Rejected for now; revisit only for clients without views, with a link bound to something the model can't carry |
| The site embedded in the view                                                         | No new sign-in                                                                                                                                                        | Third-party cookies in Claude's frame; and the view already plays the story                                                                                                                                                                                | Rejected                                                                                                       |

**Why the link is shaped as it is:**

- **App-only and made at the click.** Only the view, which runs our code, gets the link. The model never sees it. It exists only after a person's click.
- **A confirm page before any sign-in:**
  - **Prefetchers.** Chat apps and mail scanners fetch links. A GET that spent the code would burn it, or sign the scanner in.
  - **Login CSRF.** An attacker could otherwise sign a victim's browser into the attacker's own work account.
  - **Forwarding.** The card is where "Only continue if you opened this from Claude yourself" is said, and where switching away from another account in this browser is said.
  - **The cost** is one click per 8 hours, and none while the same account is already signed in here.
- **5 minutes and once.** It has to survive Claude's modal and a browser starting, and no more. A second redemption ends the session the first one opened, since one of the two presenters wasn't the member. This follows the authorization server's own rule for a reused code.
- **The destination is bound when the link is made,** so the link can't be used to redirect anywhere.
- **The code is in the query, not the fragment.** The auth pages run no script, which a fragment would need. The query is safe enough: the code is spent by POST, it is useless after 5 minutes, and the card sends `Referrer-Policy: no-referrer`.

**Why 8 hours, anchored to the assertion:**

- **The anchor.** The session ends 8 hours after the latest assertion for the person when the link was made, not 8 hours after the link. So a removed member keeps the site at most 8 hours past the last proof that they were a member, rather than up to an hour more.
- **The length.** 8 hours is a working day, the common session limit in enterprise tools.
- **Not 1 hour.** It would send members back to Claude mid-task.
- **Not sliding,** extended by each new assertion. A cookie stolen from a member who keeps using Claude would then never die.
- **Not 30 days,** a personal session's length. That would make the site outlive membership by a month.

**Why one account per browser.** Two cookies, a switcher, and URLs that name the account (as Google's `/u/1/`) would make every page ask "which account?". The pages are simpler when the badge answers it. Switching costs a personal account a fresh Google or GitHub sign-in, which is rare, and the confirm card says so before it happens.

**Sharing: the options weighed.**

- **Anyone with the link** (chosen) is what sharing already is, and what "share a link with a customer" needs. The deliberate choice is the switch, off by default, whose hint names people outside the organization. Unsharing works at once, since shared parts are served `no-store` (media.ts).
- **Only signed-in members of the same organization** fails its main audience. A colleague who never opened VizMode from Claude has no work session, and could get one only by going to Claude first. So it waits for a way to sign colleagues in from the site itself, which needs "Sign in with Claude" or SSO. With either, the rule is simple: a story's share gains a scope, `anyone` or `organization`, and an organization-scoped page checks the visitor's issuer.
- **An organization policy** (links off, or only within the organization) needs an admin who can be told apart from a member. The Tenant ID proof gives that, so the policy can follow the admin page. Until then the maintainer can block an issuer, which is blunt.

**The gallery, voting and billing:**

- **Publishing:** an organization's members' work shouldn't become public, under a CC license, in one click, and Claude has no setting with which an organization could have allowed it.
- **Votes:** a work account costs nothing to make. Any Team organization self-serves auto-connect, and an issuer may make 2,400 accounts a day (the account bucket), so votes from work accounts can't be trusted as ranking.
- **A paid plan:** a member who loses the organization loses the account a subscription pays for, and with it the site's way to the customer portal.
- **The cost of all three:** little. What a work account needs from the site is watching, sharing by link and downloading, and anyone can publish from a personal account.

**Retention: why 180 days after the last assertion.**

- **The current rule,** "until you ask us to", can't serve a member who left, or an organization that turned auto-connect off: nobody is left to ask.
- **Dormancy is the only signal** of either.
- **Why 180:**
  - 30 days would delete the stories of a member on leave.
  - 90 days is common in contracts for deletion after termination. But it also catches a member who uses VizMode once a quarter.
  - 180 days keeps a quarterly user's stories and still ends in deletion. An admin who wants it sooner asks.
- **The cost:** an unused account's shared links end with it. The Account page says so, and a member can download first.

**Address reuse.**

- **The case:** organizations sometimes give a departed employee's address to someone new. Keying Claude members by issuer and email (decision 1 of the auto-connect entry) means the successor's assertions would reach the predecessor's account.
- **Defenses now:**
  - deletion after 180 days of disuse;
  - admins told, in the setup documentation and the privacy page, to delete a departing member's account;
  - deletion by the member, before they leave.
- **The stronger fix depends on a measurement.** If a Claude account's `sub` is stable, a known address arriving with a new `sub` is a new person: open a new account and leave the old one to deletion. Claude's docs call `sub` "opaque and optional to store", and they don't say whether it is stable. Enforcing it blind could lock members out of their own stories. So the design logs `sub` changes per issuer first, and decides on that evidence.

**The admin's proof: a Tenant ID.**

- **Why not express admin setup.** It authorizes through VizMode's own `/authorize`, where the admin would sign in with Google or GitHub. VizMode can't tell whether that person administers the Claude organization, so it doesn't fit Claude-issued organizations as they are.
- **Why the Tenant ID works.** The Tenant ID field is in the organization's own auto-connect setup, so only someone who can edit that setup can make the organization's assertions carry a value. Claude passes it through unchecked as `aud_tenant`, and VizMode ignores `aud_tenant` for unregistered Claude issuers. So a one-time code entered there and seen in the next assertion proves control of the connection, without disturbing members.
- **Unverified:**
  - that editing the field doesn't interrupt connections;
  - which roles can edit it;
  - that a change reaches the next assertion promptly.

**Threats:**

| Threat                                                                       | What stops it                                                                                                                     | What is left                                                                                                                          |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| A sign-in link stolen (screen share, synced history, the modal's URL copied) | 5 minutes, once, spent only by POST after the card; a second redemption ends the session it opened; the session lasts at most 8 h | A thief who redeems first, within 5 minutes, holds the site (not MCP) for at most 8 h; the member sees "already used" and can tell us |
| A sign-in link forwarded by the member to a colleague                        | The card names the account and warns; the view never shows the link as text to copy                                               | A colleague who ignores the warning is signed in as the member for at most 8 h                                                        |
| A story's shared link forwarded                                              | Working as designed: the switch says it reaches anyone; unsharing stops it at once                                                | Copies already made (downloads, forks) stay, as for any shared story                                                                  |
| A removed member with a site session                                         | The session ends 8 h after the last assertion; Claude stops signing assertions on removal; MCP ends within 1 h                    | Up to 8 h of read, share and download on the member's own stories, nobody else's                                                      |
| A work session used to approve another client (a personal Claude Code)       | `/authorize` and the handoff treat a work session as signed out                                                                   | None                                                                                                                                  |
| Cross-organization access                                                    | Accounts are keyed within their issuer; pages check ownership by person; an issuer reaches only accounts its own assertions made  | A story another organization shared by link is visible, as to anyone                                                                  |
| Address reuse after a member leaves                                          | 180-day deletion; admin and member deletion; the `sub` log toward a stricter rule                                                 | Within 180 days, without offboarding, a successor reaches the old account                                                             |
| Prompt injection exfiltrating access                                         | Links are app-only and made at a click; no model-visible tool returns one                                                         | None known                                                                                                                            |
| Login CSRF and session fixation                                              | The card's POST, same-origin checked, `form-action 'self'`, no script                                                             | None                                                                                                                                  |
| Work accounts made in bulk to game the gallery                               | No publishing or voting by work accounts; the per-issuer account bucket                                                           | None for the gallery                                                                                                                  |
| A cookie stolen by script on the site                                        | `__Host-`, HttpOnly, Secure, SameSite=Lax; the site's CSP; 8 h                                                                    | The same as for any session, and shorter                                                                                              |
| An organization wanting access ended now                                     | Removing the member or turning auto-connect off in Claude; the maintainer blocking the issuer, which ends sessions at once        | Without our help, up to 8 h                                                                                                           |

**Could not verify** (each is a check in PLAN.md):

- whether a Claude-issued `sub` is stable;
- whether a real assertion carries an organization name;
- whether `ui/open-link` keeps the user's gesture across an app-only tool's round trip;
- whether Claude on iOS shows MCP App views (STATUS.md, Open);
- whether Claude exchanges assertions when VizMode isn't used, which would make "last use" mean "last connected";
- the Tenant ID proof's behavior;
- whether a "Sign in with Claude" for members exists outside the public docs.

## Work accounts on the website, built (2026-12-07, session `03a8833d`)

Built as designed, with its 180-day retention and 8-hour sessions, in the plan's order on branch `work-accounts`, from `4b88bf3`, in five commits (`35ec894` vizmode-auth, `dfe5f49` vizmode-mcp, `4c5f218` the view, `2e02ae3` the site, `4acecee` privacy and terms). Not deployed.

**Built:**

- **vizmode-auth.**
  - `session/`: the `SiteLink` table (migration `session 0002`), `mintSiteLink`, `siteLinkOf` (reads, spends nothing) and `redeemSiteLink`, with the clock passed in. A link works once, for 5 minutes, at most 30 an hour, and only while `signedInAt` is within 61 minutes (an access token's hour and a minute of skew). Its session ends at `vouchedAt + 8h`. A second presentation deletes the session the first opened.
  - `signin/signin-work.ts`: `GET /signin/claude` (the card) and `POST` (Continue, same-origin by `Origin` or `Sec-Fetch-Site`). A browser already in the same work account goes straight on, spending nothing. Problems for a used, expired, unknown or blocked link, a deleted account, and a post from elsewhere.
  - `signin-flow.ts`: `sessionOf` (any session) and `signedIn` (personal only), which `/authorize`, the chooser, consent and the handoff use; `signIn` ends the browser's previous session. `PersonDomain.handoff` refuses a work account too.
  - The chooser says "Use VizMode through your organization's Claude? …" for the site's returns, and notes a work session on any other.
  - `person/`: `isWork`, `issuerOf`, `deletedAt`, `retentionOf` (180 days; the tests may shorten it only with `VIZMODE_NO_NETWORK`). Each assertion sets the person's alarm; the alarm asks `MEMBERS.expire` (vizmode-mcp's MemberRpc) and retries hourly if the deletion stops. `keep` backfills an alarm. The `sub`-change log line. `checkout` refuses a work account.
  - `issuer/`: `Standing` (migration `issuer 0002`): block, and a proof code (`vizmode-` and 20 hex digits, 7 days) proven by an assertion whose `aud_tenant` carries it. `spend` refuses a blocked issuer as `access_denied` before anything else. Blocking ends its members' sessions through the directory (index, migration `directory 0002`).
  - `AuthRpc`: `siteLink`, `siteVisitor`'s `account`, `sessionEndsAt` and `organization`, `issuerStanding`, `blockIssuer`, `proveIssuer`, `issuerMembers`, `keepMembers`. Deleting a work account from the Account page forgets its directory entry.
- **vizmode-mcp.** `scene_view_site_link` (app-only); the sharing answer's `account`; publish and vote refused for a work account (`WORK_NO_PUBLISH`, `WORK_NO_VOTE`); `MemberRpc.expire` and `AccountOps.deleteMember`, which `review member delete` now shares; the review routes and commands `issuer show|block|unblock|prove|members` and `member retention`; the production check for auth's `MEMBERS` binding; the shell's `vizmode-signin` meta.
- **The view.** "Open on vizmode.ai" for everyone, asking the tool at the click; `siteLinkOf` opens only the story's own page or a one-code sign-in link on the named issuer; a work account's row says "Full size, download", and its switch's hint says the link reaches people outside the organization, who can copy the story, and that off stops it at once.
- **The site.** The Work badge and the menu's email and "Work account, through Claude"; My stories' "Work account · <email>"; the sheet without Publish and with the link's reach said; no vote for a work account; the Account page's work variant (email, "through your organization's Claude", when the session ends in the person's own time, the handle alone, usage with no upgrade, "About work accounts", deletion in its words); the not-found line; the signed-out My stories line.
- **Privacy and terms,** as the plan gives them, for the user's review.

**Changed from the plan, and why:**

- **`account` rather than `publishable`** in the view's sharing answer. The popover needs to know a work account to word the switch, not only whether it may publish, and the second follows from the first.
- **`siteLink(personId, destination)` takes no token.** "A request carrying a currently valid auto-connect token" is enforced as: the call reaches vizmode-mcp only with a valid token, the person is a work account, whose tokens can only come from assertions now that `/authorize` refuses work sessions, and an assertion vouched for them within 61 minutes. Passing the token itself would have put it in the story object, which the Worker deliberately strips it from.
- **A `vizmode-signin` meta.** The view opens only links it can vouch for, and in local development the issuer is another origin than the site. In production both are vizmode.ai.
- **The card allows the site's origin as its form target.** A browser holds a form's redirect to `form-action`; with `'self'` alone, Continue stalled wherever the site isn't the issuer's own origin (found by the e2e). Production is unaffected either way.
- **Sign-in's chooser, for the site's own returns, sends a work session straight back** rather than offering providers: the site counts that session as signed in.
- **The not-found line** reads "If it's a story of another account of yours, it opens only when you're signed in to that one," since a personal account sees it too and may have no other.
- **The admin's tools were built, not deferred** (block, unblock, prove, show, members), since the plan's step 2 names the block and decision 11 the commands. Deleting all of an organization's accounts is `member delete` per account; no single command.
- **A retention backfill** (`review member retention --yes`), which the plan did not name: accounts made before this deploy have no alarm and would never be swept. Run it once after deploying.

**A defect found on the way, fixed (`756293b`):** the full e2e failed My stories' rename test after the header changed. The account menu is a server island, and the React renderer numbers each render's island prefixes from `r0`, so the island's root took a page island's prefix. Its trigger then had the id `radix-_r1R_2_`, which was also the id of the Rename dialog's title, and the dialog's accessible name went wrong. The collision was latent before; the menu's new wrapper only moved its ids onto the dialog's. The menu now mounts `client:only`: React gives a root it mounts fresh ids from one counter for the page (`_r_n_`), a form no hydrated island's ids take. A fallback holds its place.

**Noted, as designed:** the 8-hour session counts from the assertion behind the link, and a browser already in the account goes straight on without spending a new link, so a member working past it opens VizMode from Claude again and clicks Continue once more. Spending on that GET would make a prefetch and the real visit two uses, which ends the session.

**Verified here:**

- `auth/test/site-link.test.ts` (Node's SQLite, a clock): 5 minutes, once, the 61-minute vouching bound, 30 an hour, reading spends nothing, the session's 8-hour end however late it was opened, renewal only by a newer link, a second use ending the session, links kept while their session could last, `endAll`, destinations, `isWork`/`issuerOf`, 180 days and only tests shortening it.
- `auth/test/work-session.test.ts` (workerd): the card and Continue (Max-Age within two minutes of 8 hours), `/authorize` and the handoff treating the session as signed out, a second use, cross-site posts refused, a personal session told and ended, a provider sign-in ending a work session, the same account going straight on, a personal account getting no link, bad destinations, blocking, the proof, deletion from the Account page, the chooser's line, and retention (1.5 s in the test) deleting the account, its session and its token by the alarm through a stand-in MemberRpc; each assertion pushing it back.
- `mcp/test/work-account.test.ts` (both Workers, real bindings): auto-connect, the view's tool, the card, the work session, My stories and the story's page, sharing by link to a recipient who sees only the handle, unsharing at once, publish and vote refused, the review commands, and retention through the real MemberRpc deleting the account and its shared link.
- `mcp/e2e/work-account.e2e.ts` (Playwright's Chromium, axe-clean): the flow at desktop and phone, light and dark, with screenshots; the auth pages e2e covers the card's states in Chromium and WebKit at 400% zoom.
- `pnpm build`, `pnpm check`, `pnpm lint` (no warnings), and `pnpm test` (2,498 pass, 1 skipped as before), after the last change.
- `pnpm e2e` (85 tests across auth, mcp and host-local), twice. The first run failed license's publish test and My stories' rename test; the rename was the defect above, fixed. The second failed license's again, share-view's fullscreen phone axe check (a color contrast inside the player's bar) and sharing's first test, with its dependent. Each of those suites then passed whole on its own (9 of 9). They are timing under the full parallel run; license's failed both times there, which is worth watching, but not verified against the base commit.

**Can only be verified against claude.ai, after deploy:**

- that the view's `ui/open-link` opens the link after the tool's round trip, and whether Claude shows its "Open external link" modal (plan, Checks);
- that a real member's token reaches `scene_view_site_link` and the card shows their address;
- that the `MEMBERS` binding from vizmode-auth to vizmode-mcp deploys while vizmode-mcp does not yet have `MemberRpc` (the deploy order is vizmode-auth first), and that the cycle of bindings is accepted; nothing calls it for 180 days;
- the Tenant ID proof with a real organization, and every other check the design listed.

## Series: a preliminary design (2026-12-08)

Related stories need a way to be watched in order. The feature is a series, not a playlist: one author's stories in order, as a TV or podcast series is, where a playlist collects anyone's. It also answers #163. The decisions are in PLAN.md, "Series". This entry holds what they rest on, and what was weighed and left out. Nothing is built.

**The material, as it is today** (production's `/gallery.json`, 37 stories):

- **The VizMode series crowds the gallery:** 8 of the first 24 cards are its stories, near-identical cards one after another.
- **Its stories repeat the series' framing:** each description opens with "For new contributors:". A series' own description carries that once.
- **Series already exist, unnamed:**
  - the three Earth's Children book reports, published in a row;
  - "Ratios: For Every…" then "Unit Rates: The Power of One", which says it is "built on the ratios lesson";
  - "The Nightly: Sunday, December 6, 2026", a dated episode of something recurring.
- **The 23-story claude.ai session** (#163) asked for ordering, previous and next links, a shared sources card or glossary, and a way to reuse a sequence-diagram component it wrote once.
- **The VizMode series runs 30 minutes** in all (each story 3:06 to 4:33), so each story is a sitting of its own, and a series is watched across sittings.

**What mature products do, and what was taken:**

- **YouTube** separates playlists (anyone's videos, a video in many) from series playlists (one channel's own videos, a video in at most one).
  - **Taken:** the second, for the reason YouTube gives. Only a single series lets a video's page say where it stands and what's next without a list parameter in its address.
  - **Avoided:** YouTube keeps a removed or private video's row in a playlist as "[Private video]" or "[Deleted video]". Here, hidden stories vanish and the numbers close up.
- **Podcasts** (Apple's `itunes:type`) mark a show "serial", oldest first, to be heard in order, or "episodic", newest first.
  - **Taken:** serial only at first. Every case but The Nightly is serial, and the owner can order a recurring series by hand. Episodic is deferred.
  - **Also taken:** a new episode lifts the show, so Newest dates a series by its newest published story.
- **Netflix** plays the next episode after a countdown, and added a setting to turn it off after years of complaints. Not taken: nothing the viewer didn't ask for moves the playhead, so a viewer who looked away comes back to where they were. The end card offers, and waits.
- **Course platforms** (Coursera, Khan Academy) show progress and "Continue". Wanted, and deferred: it needs a watched record, which signed-out viewers would have to keep in the browser and the privacy page would have to say.
- **Collections of anyone's work** (YouTube playlists, Pinterest boards) were not taken. No case needs one. Each would need review of other people's stories, could break when they unpublish, and would blur whom a series credits. A fork gives a curator the same result, credited.

**Decided, with what was rejected:**

- **A story in one series only.**
  - **Rejected, many series per story,** with the context carried in the address (`/series/<id>/3` or `/story/<page>?series=`).
  - **Why:** it gives a story two or more pages and makes share cards, votes and views ask which one, and arriving from search or a shared link would show no series.
  - **What one series buys:** the story's one page always knows its series, so nothing in the address changes.
- **Visibility per series, filtered per story.**
  - **Rejected, a series shares and publishes its stories with it:** it does to other objects what the person didn't choose. Publishing would also push stories into review unasked.
  - **Rejected, a series has no visibility of its own and is visible when all its stories are:** one private draft at the end would hide the whole series, and a series of 23 is published as it grows.
  - **Kept:** each viewer sees the stories they may see, in order, numbered without gaps. Link-only stories never show in a published series, since its page is public and indexed, and listing them there would make them findable without review.
- **Review of the series' text.**
  - **Rejected, no review because each story is reviewed:** the title and description are public words of the author's, on a page and a card of their own. Review has covered every public field since 2026-12-07.
  - **Rejected, an uploaded cover:** it would be a new picture to review, store and delete. The cover is a story's poster, already reviewed.
- **Folding stories into their series when browsing.**
  - **Rejected, a Series shelf among the categories with the stories left as they are:** the gallery stays crowded, and a series shows only to someone who goes looking.
  - **Rejected, series cards shown beside their stories:** every story would show twice.
  - **Kept:** the gallery shows a series as one card, as podcast and course directories show shows and courses, not episodes. Search still finds each story.
  - **To watch:** a strong story inside a series reaches the grid only through its series (PLAN.md, Checks).
- **Three ways to make one, and no new tool.**
  - **Rejected, a `scene_series` tool** (create, add, order): another description to fit, and another set of choices for every client.
  - **Kept:** the series is named in the story's metadata, as the title and category already are. The model names a series as it names the story. The site does the arranging, and the person's choices win, as they do for titles.
  - **The maintainer's CLI:** the curated studio has no one to sign in, so it gets the CLI.
- **Carrying components: `library` on scene_new, not series membership.**
  - **Rejected, a story reaching its series' earlier stories' libraries:**
    - a story's code would depend on another story, which can be deleted, changed or unpublished;
    - forks and exports would need the chain;
    - a series is often arranged after the stories are made, too late to help.
  - **Rejected, copying the whole library by default:** every story would carry code it never uses.
  - **Kept:** named components and their imports are copied, the way a fork copies, so each story stays self-contained. It helps any run of related stories, in a series or not.
- **The shared sources card or glossary.**
  - **Rejected, a glossary:** it is content written for the series. It needs a place, a voice and review of its own, and a story in the series can be that glossary.
  - **Rejected, a sources card authored for the series:** each story already stamps its sources.
  - **Kept:** the series page merges its visible stories' sources, deduplicated, at no cost to the author.
- **No autoplay.** The end card shows the next story, Play next and Replay. Play next goes to the next story's page with `?play`.
  - **Rejected, continuing in the same frame with `history.pushState`:** it keeps the press, so sound starts reliably. But it turns the server-rendered story page into an app that swaps title, particulars, votes, license and share sheet. Deferred until the check shows browsers need it.
- **No word for a member in the interface.** It is "3 of 8" beside the series' name, and "8 stories" on the cover.
  - **Rejected, "Episode":** TV's word, odd for a lesson or a book report.
  - **Rejected, "Part":** it suggests one work cut up.
  - **Rejected, "Lesson":** a course's word, wrong for news.
  - "Stories" is already the product's word.

**The mockups, and what looking changed.** They were drawn on the site's own CSS (tokens, components, site.css), with production's posters and gallery text, and rendered at 2× in Playwright's Chromium through `host-local/e2e/launch.ts`. They are in the session's scratch folder, `series/mock/` (`build.ts` writes them, `shoot.ts` renders them to `png/`):

- `1-series-page`: the series page as a visitor sees it;
- `2-story-in-series`: a story's page in its series, at its end with Up next;
- `3-story-phone`: the same story on a phone, mid-play;
- `4-gallery`: the gallery with three series folded in;
- `5-owner-series`: the owner's series page;
- `6-add-to-series`: My stories' dialog;
- `7-share-card`: the series' card.

Changed by looking:

- **The plates behind a cover** were drawn in the surface tone and could hardly be seen. They also pushed a series card's poster 10 px below its neighbors, breaking the grid's line. Now they rise into the row gap, in the ink at 10% and 18% over the page, with a hairline.
- **A story's page said the series twice:** "Series · 3 of 8 / How VizMode works" headed the panel under the eyebrow "How VizMode works · 3 of 8". The panel now heads with the name and "8 stories · 30 min", and the current row shows the place.
- **Previous and Next** were full-width buttons at the panel's foot, nine rows below its head. They are now icon buttons in its head.
- **The owner's page** badged every row and repeated the same fact in a note above the list. "Published" eight times down the column was noise. Now only a story narrower than the series is badged ("Link only", "Private"), and the status line says it once.
- **The share card** repeated "8 stories" on the poster and in the line beside it. The poster's badge went.

**Open:**

- **May the AI put stories in a series unasked,** as it sets the category, or only when the user's request implies a sequence? The series it makes are private, so unasked grouping costs little. The 23-story session wanted it done as it went. The plan's description has Claude do it "when the user is making several stories meant to be watched in order", and the AI step's measurement checks it.
- **On a phone, where does the series go?** The plan puts the panel after the story's particulars, with the end card offering the next story. A compact "Next: <title>" line directly under the player would put the next story within reach earlier, at the cost of one more thing above the title.

## Series for "How VizMode works", built: #171 (2026-12-08)

Step 2 of PLAN.md's "Series", built on branch `series-171`, not merged or deployed. Part of #163.

**What was built:**

- **The studio's `series/` aspect** (`series.ts`, `series-sql.ts`, `series-ops.ts`, migration `series/0001`): `Series` and `SeriesStory`, one series per story (`PRIMARY KEY (studioId, storyId)`), titles unique per person in any case, 100 stories a series and 50 series a person. Each change is one synchronous step over the studio's SQL, run in a transaction, then mirrored to the PublicDomain as the series' whole state, so a later change sets right one whose telling failed. Deleting a story takes it out of its series and the rest close up; deleting a series deletes no story; the person's title and description win over the model's (for #173).
- **The PublicDomain's `series-page/` aspect** (migration `series-page/0001`): `SeriesPage` (the 128-bit page id, kept for the series' life, and whether it is shared), `SeriesListing` (its stories in order, keyed by story, so a story is in one listing), and `SeriesSubmission` (its words as review saw them, with a change waiting on a published series). The words and listing are kept only while the series is shared or submitted; a private series stays in its studio.
- **Who sees what** is decided from the PublicDomain's rows alone (`SeriesPageOps.seen`): each listed story joined with its own page and submission, of the series' own studio only. Published: its approved words and its published stories, whether or not it is also shared. Shared: its words as they stand and its stories shared or published. Otherwise, or with nothing visible: null, which the site shows word for word as no series. A story's page shows its series only where its viewer could see the series from it: a published story's public page only a published series, a story seen by its link a series that lists it.
- **Review:** a published series' title and description go to the same agent and standards as text alone. The system prompt is unchanged; the first turn says a series is judged by its own words, and its document carries each published story's title as a chapter's one line, for context, with no picture. New words for a published series wait while the gallery keeps the approved ones. Verdict tasks are keyed by the page id (target `series`). The maintainer decides a series as a story, by its page id (`review approve <page> --yes`; `--story` is the series itself), and `review list` lists series after stories.
- **`review series create|order|show|delete`** (`scripts/review-series.ts`, `src/review/review-series.ts`): the curated studio's series, of its imported stories by gallery id; `create` submits it for review; `order` sets the whole list.
- **Folding** (rank/'s `foldedSql`): while browsing (no words searched), a published series with two published stories or more takes its best story's place, the least of their places in the snapshot for Popular and Top, its newest story's place in the order of publishing for Newest, and its stories leave the listing. Places stay unique, so keysets hold. On a shelf, a series stands in only on its own. Counts still count stories; `GalleryPage.cards` counts cards ("Showing N of M"). Profiles fold the same way. Search finds each story.
- **The site:** `/series/<page>` (cover with plates, words, particulars, Play from the start, Share, the stories as rows, sources across the series; the owner sees every story with a badge where it is narrower and a status line); a story's eyebrow ("How VizMode works · 3 of 8"); the series panel first beside the story, whole up to eight stories, else one before and four after, and on a phone one before and two after; the gallery's series card (`kind: "series"`, plates rising into the row gap); `/series/<page>/card.png` (the story card's design with the cover's plates and "Series · 8 stories · 30 min"; og:type `website`); the featured row able to name a series by its page id.
- **Up next** (packages/viewer): the page tells the frame the next story through the relay (`up-next`, its poster as a data: URL) and the frame asks the page to go (`next`). At the end of a finished story it shows over the last picture, dimmed and blurred: the next poster and length, "Up next · 4 of 8", the title, Play next and Replay; nothing counts down, and it follows the sources card where a story has one. Play next goes to `/story/<next>?play`, and a story come to by it starts at once where the browser lets it.
- **SiteRpc** gains the series service (`@vizmode/site/series`): `series`, `seriesCard`, `mySeries`, `createSeries`, `updateSeries`, `placeStory`, `orderSeries`, `deleteSeries`, `shareSeries`, `publishSeries`, `unpublishSeries`, each on the person's own series and stories alone, so #172's pages and #173's tool sit on them.

**Departures from PLAN.md, and why:**

- **A PublicDomain aspect of its own,** `series-page/`, rather than rows in share/ (0003) and publication/ (0009): a series' page, listing and submission are one concern, and the brief asked for one concern per directory. The submission still uses publication's states, its reason limit and a third `Target`, `series`.
- **Folding is computed as each page is read,** from the snapshot's story places, rather than stored in each snapshot: the same order, and nothing to keep in step as a series changes.
- **A series' page is made when its owner's list first asks for it,** as a story's is, as well as when it is shared or submitted: the owner's own page needs an address.
- **`SeriesSubmission.entry` is the title and description only;** the shelf and cover live on the page, since they never wait. A published series needs a description and a shelf; the curated `create` takes the first story's shelf unless `--category` says.
- **Publishing a series asks the publishing limit** (vizmode-auth's `admitWork`) and records no usage, as a vote does.
- **Names:** SiteRpc's `series`, `publishSeries` and `unpublishSeries` for PLAN's `seriesView` and `submitSeries`.
- **The owner's series page is read-only for now:** reorder, add, remove, Edit details and the Share sheet with Publish are #172's.
- **FEATURED is unchanged:** it can name the series once it is published in production.

**Verified:**

- `test/series.test.ts` (21, SQLite in Node): the studio's rules, every visibility state, a row of another studio's never counting, a story's page's view of its series, review's rules, folding in every order and on a shelf, profiles, deletion and account deletion.
- `test/series-service.test.ts` (workerd): Ada's series through SiteRpc at private, shared and published, by Eve and a stranger, with the 404 answers identical to no series and no id or private story in any answer; folding and search; the card; a change waiting; unpublishing and deleting a story; deleting the series; one series per story.
- `test/review-agent.test.ts` gains a series: its words reviewed as text, approved in auto, and a declined change waiting apart while the gallery keeps the approved words.
- `e2e/series.e2e.ts` (Playwright's Chromium through `host-local/e2e/launch.ts`): the curated series made and approved with the CLI from the eight real "How VizMode works" sessions on this computer; its page, a story in it, the gallery folding it, its card and og tags, axe clean; a person's shared series showing only shared and published stories, published only published, private not found exactly as no series, page and card; Up next waiting, Play next going on and starting, the last story offering only Replay. Screenshots at 1280 and 390 wide, light and dark.
- **A player bug, found and fixed after the merge** (branch `player-end-rest`): End on the scrubber while a story played left the player saying it played at its end, for good, in any browser and at any length. Playback rested at the last turn's end, as its `seek` says the very end does, but the transport's `scrubbed` put a scrub begun while playing back to playing whatever was left, so the play button showed Pause, no end ever came, and neither Replay nor Up next showed; a step back from there then rested paused while the button still said Pause. Now a scrub let go where nothing is left to play rests there, finished or waiting (transport.test.ts, which failed first). The series e2e plays a long "How VizMode works" story, presses End, and finds Replay and Up next ("4 of 8"), and Replay on the card plays it again.
- **The series e2e's flake:** it pressed Play inside the frame as soon as the frame showed it, but until the player says it has drawn the page keeps the story's poster over it and the frame takes no click (`.player:not(.loaded) iframe { pointer-events: none }`), so a press in that moment was lost and Pause never came; it failed one run in several, alone or after other suites. It now waits for `.player.loaded`, as interface.e2e does, before pressing.
- **The faint circle beside Play next** in the first Up next screenshots is the lesson's own dot, at the middle of its scene, seen through the card's blur: the scene's last picture, as intended, not a focus ring.

## A person's own series on the site, built: #172 (2026-12-08)

Step 3 of PLAN.md's "Series", built on branch `series-owner` from `ab406b2` (#171's merge), not merged or deployed. Part of #163.

**What was built:**

- **My stories' two tabs,** Stories and Series (`/mine`, `/mine/series`), as the gallery's segmented chips, plain links (`components/MineHeader.astro`). They show only where series can be made (`canSeries`: the story service behind; the fixtures and `vizmode view` have no studio), and `/mine/series` sends anyone else to `/mine`.
- **The Series tab:** the person's series newest first, each with its cover and plates, title, two lines of description, "8 stories · Made …" and a badge (Private, Shared, Published, In review, Held, Not accepted); New series at the top (title and description, then its page); the empty state in the plan's words; `?deleted` saying once which series went, and that its stories are still in My stories.
- **A story's row** says "Its series · 3 of 8", the series' name a link of its own. `MyStory` gains `series: StoryPlace | null` (page, title, position, count), read for a page of stories in one studio call (`seriesPlaces`, the IN list chunked under the 100 values a statement binds) and one PublicDomain call for the pages.
- **A story's More** (its row, and its page): "Add to series…", or "Move to another series…" and "Remove from series…". The dialog (`SeriesPicker.tsx`) lists the person's series (cover, title, "2 stories · Published"), its current one marked "It's in this one now", a full one disabled, and New series named in place; "<title> goes at the end. A story is in one series at a time." The row says where the story now stands at once (`placed.ts`, as `named.ts` does for a name). Removing asks first, since its place is lost.
- **The owner's series page** is an island now (`SeriesOwner.tsx`), the visitor's markup and classes, live after each change:
  - **Reorder:** a grip to drag by with a mouse or pen (the rows it passes make room; it lands on release; Escape puts it back); More on each row with Move up, Move down, Move to the top, Move to the bottom and Remove from series…, the keyboard's way; and Reorder, above the list, which gives every row Move up and Move down buttons, the touch screen's way (no grip on a coarse pointer). The order shows at once, is saved 600 ms after the last move with every story in it, and on a refusal goes back to the last order saved with the reason above the list. Each move is said to a screen reader.
  - **Add stories:** the person's stories in no series, newest first, a page at a time (`/mine` as JSON), with checkboxes; they go at the end oldest first; the room left under 100 is counted before anything is sent.
  - **Edit details** (`SeriesDetailsDialog.tsx`): the story dialog's design and its counting, factored into `field-limits.ts`: title (80), description (400), category, and the cover from its stories' posters. A used title shows beside the title field.
  - **Share** (`SeriesShareSheet.tsx`), the story sheet's shape: Create link, or the link with Copy and Stop sharing (asked first); where stories are private, "2 of its stories are private, so people with the link won't see them." with Share them too; Publish to the gallery, its checklist (a title, a description with Add, a category, two published stories with the unpublished ones linked), the category preset, Submit for review; then its state, changes waiting, Browse, and Unpublish or Withdraw.
  - **More:** Delete series…, asked first, saying what else ends (link, gallery, review) and that its stories stay.
- **The site's routes:** `POST /mine/series` (create), `GET /mine/series` as JSON (the picker's list), and `/mine/series/<page>` (`details`, `add`, `remove`, `order`, `share`, `unshare`, `share-stories`, `publish` with a category set first, `unpublish`, `delete`; GET as JSON for the owner's view), each same-site only and answered in the service's sentences.
- **The design system gains `Choices`** (`packages/ui/src/react/Choices.tsx`, on Radix's RadioGroup): one choice among a few, each a row or tile whose whole is the target, the arrow keys moving between them. The picker's series and the cover's posters are Choices; the design-system test forbids hand-built radios. Its ALLOWED list gains the dragged row's inline transform and the Escape that cancels a drag, each with its reason.
- **Work accounts** share a series by link and never publish one: no Publish row, the link's reach said ("including people outside your organization"), and the service refuses in a series' own words, `WORK_NO_PUBLISH_SERIES` ("You can still share this series by its link"), where it had said "this story".

**Departures from PLAN.md, and why:**

- **Reorder mode on every screen,** not only touch, and the menu gains Move to the top and Move to the bottom: the touch way works for anyone moving many stories, and a long series needs the ends.
- **Remove from series asks first,** which the plan did not say: the story's place in the order is lost, and the dialog is where a refusal can be shown.
- **The checklist adds "A category",** with the shelf chosen in the pane, since the service refuses a series without one.
- **A published series shows its link without Stop sharing:** its page is public anyway, and sharing changes nothing for anyone looking.
- **The grip is for a mouse and a pen only,** hidden from assistive technology: the keyboard and touch have their own ways.
- **On a story's own page,** adding it to a series changes its More at once, but the eyebrow and panel only on the next visit: reloading would stop the player.

**A defect of #171's, fixed:** the cue and attention badges fall short of 4.5:1 on the page's light ground (4.38 and 4.17; they pass on a surface), so the owner's status line and the rows' "Link only" and "In review" failed axe in light. They take their text shades there now. #171's e2e audited only dark.

**Verified:**

- `test/series.test.ts` (22): where each story stands, past the bound-values limit, and another studio's never counted.
- `test/series-service.test.ts` (workerd): `MyStory.series` on its own and in `myStories`, through a move and out; the refusals the site shows inline (a title used in any case, on create and rename; an empty title; another person's series or story).
- `site/test/series-owner.test.ts` (8): the wording (reach, status line, the tab's and picker's lines, what deleting ends, the checklist, the room left) and the ordering arithmetic (a move, where a dragged row lands).
- `e2e/series-owner.e2e.ts` (Playwright's Chromium through `host-local/e2e/launch.ts`): Ada's four lessons, two published, one shared, one private. Add to series makes one and adds to it; a used title is refused beside the field; Remove from series; Add stories; reorder by dragging (and Escape), by the keyboard through More, and by Reorder's buttons, each saved, read back from the service and after a reload; take one out; Edit details (words, category, cover); Create link, Share it too, the checklist, Submit, `review approve`, Unpublish; Delete, every story kept. axe clean on the empty tab, the picker, Add stories, reordering, Edit details, the Share sheet, the publish step, and the series page and Share sheet at 1280 and 390 wide, light and dark; no page errors or console errors.
- `e2e/work-account.e2e.ts` gains the member's series: made from the story's More, its sheet without Publish and with the link's reach, axe clean, the service refusing publish, at 1280 and 390, light and dark.
- `pnpm build`, `pnpm check`, `pnpm lint` (no warnings), `pnpm test` (2,600 pass, 1 skipped as before); `series.e2e.ts` and `my-stories.e2e.ts` again, since both pages changed. Run together with `my-stories.e2e.ts`, `series.e2e.ts`'s Up next timed out waiting for a story to play through; alone it passed, both tests. It plays real stories to their end, so it is timing under load, in the player's playback, which this step did not touch.

## The census: `review stats` (2026-12-08)

Built on branch `census`, not merged or deployed. Running the service needs basic counts: how many accounts, how many stories. It needs nothing about who. Counts alone keep the census out of personal data, so it holds no identities and ties no number to a person.

**Before this, nothing counted across people.** Each person's `PersonDomain` holds their own account and `UsageMonth`; each studio holds its own stories and series. Only the indexes that already existed for other reasons span everyone: the directory's `Member` (work accounts), and the PublicDomain's `Share`, `Publication`, `PublicationChange`, `SeriesPage`, `SeriesSubmission` and `Feedback`.

**What was built:**

- **Bare totals in two singletons.** A `Census` table (name, period, count) in vizmode-auth's DirectoryDomain (accounts, usage) and vizmode-mcp's PublicDomain (stories, series). The period is a UTC day, a month, or '' for all time. No row names a person, story or anything that could find one; a total that falls to nothing is deleted. `CensusBackfill` notes when a backfill reached every object of a family.
- **Each object tells only what changed** (`@vizmode/auth/census`, shared by both Workers). A person's object and a studio keep what they have told the census as the same bare numbers (`CensusSent`, their own aggregates, derived from rows they already hold). After a change they count what they hold now, send the difference, and record it as told only once the census has it. One `Serial` per object keeps two syncs from telling one change twice. A telling that fails never stops the change: it is logged and told with the next change or by the backfill.
- **Where it is told:**
  - a person's object: on sign-in, after each usage report, and as it is deleted (`close`, `erase`, so the work retention's deletion too), withdrawing the account and keeping the usage. The withdrawal comes after every promo code the person used forgets them: if a code's object can't be reached, nothing is deleted, and the account stays counted with it. The census counts no promo uses, so forgetting them changes no total;
  - a studio: after a conversation or `start` (new explainers), `noteExplainer` (the first beat), `deleteStory`, `closeStories`, the clean-up's alarm (empty explainers after a day, and drafts never shown after 30 idle days, each taken out of its series), and every series step; `wipe` withdraws everything before the storage goes, whether the site's deletion or the account's retried last sweep on the studio's alarm runs it.
- **The backfill is the same sync, run on every object:** `review stats backfill --yes` lists every `PersonDomain` and `StudioDomain` through Cloudflare's API (as the asset backfill lists stories), posts them a hundred at a time, and marks each family backfilled only if every object answered. A second run tells nothing, so it is safe to run again.
- **The routes:** `GET /review/stats`, `POST /review/stats/backfill`, `POST /review/stats/active` (`src/review/review-stats.ts`), behind `VIZMODE_REVIEW_TOKEN` like every review route (404 without it, attempts rate limited by address), and limited even for the maintainer under a key of their own on `MCP_LIMIT` (300 a minute). The auth side is AuthRpc's `census`, `censusPeople`, `censusBackfilled` and `activePeople`, vizmode-mcp's alone.

**What each number counts, and whether it is exact:**

| Number                                                  | Source                                                                               | Exact?                                                           |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Accounts, personal, by Google/GitHub                    | census, by the day each was made                                                     | lower bound until the backfill reaches every person, exact after |
| Accounts, work; new work accounts                       | directory's `Member`                                                                 | exact always                                                     |
| Accounts new in 7 and 30 days                           | census days + `Member.createdAt`                                                     | as the two above; counts accounts made then that still exist     |
| Organizations with work accounts, registered            | `Member` issuers, `Listing`                                                          | exact always                                                     |
| Stories (with empty ones), with a beat, new with a beat | census, by the day each was begun                                                    | lower bound until the backfill reaches every studio              |
| Stories in a series, series                             | census                                                                               | as stories                                                       |
| Shared by link (stories, series)                        | `Share.shared`, `SeriesPage.shared`                                                  | exact always                                                     |
| Published, reviews by state (stories, changes, series)  | `Publication`, `PublicationChange`, `SeriesSubmission`                               | exact always                                                     |
| Narration characters and minutes, this month and last   | census, from `UsageMonth`                                                            | lower bound until the backfill reaches every person              |
| Exports this month and last                             | census, from `UsageMonth`                                                            | as narration                                                     |
| Feedback open and in all                                | `Feedback`                                                                           | exact always                                                     |
| Active in the last 7 days (`--active`)                  | each person's `signedInAt` and `LimitBucket.updatedAt`, read through the enumeration | exact as read; nothing new stored                                |

Before the backfill, a person's or studio's totals reach the census whole the first time it changes after the deploy (its first difference is everything it holds), so a lower bound grows toward exact on its own. Minutes are characters at 860 a minute, as people's minutes are counted.

**Not counted:** cached-audio reuse. Core's `#speak` reuses narration made before without counting it anywhere, so there is no counter to read; counting it would mean instrumenting core's speech path, which this step did not do.

**Departures from the brief, and why:**

- **A difference, not an increment at each site.** The brief asked for a counter "incremented where the thing is created or changes state". Each object telling the difference of what it holds does that at each such place, and it also makes the backfill the same code, idempotent, and self-healing after a telling that failed. The cost is `CensusSent` in each person's object and studio: bare counts of their own, never anything identifying, deleted with the object.
- **Work accounts are not in the census.** The directory's `Member` index already holds each, exactly, so the census counts personal accounts only and the totals add the two.
- **"Active" is read, not counted.** A rolling 7-day count of distinct people can't come from aggregate counters without per-person state, so `--active` reads each person's record through the same enumeration as the backfill. It costs one call per person per run, and it is opt-in.

**Known:**

- **A deletion whose telling fails** leaves that account's or studio's counts behind, logged ("the census was not told"), since the object is gone and no backfill can withdraw them. It needs the singleton unreachable at the moment of a deletion.
- **A conversation's new story while its studio is being wiped** could be counted and then wiped with it. Both are rare enough to leave.
- **The local stand-in provider** shows as "stand-in" in a local stack's accounts.

**The privacy page** needed no change, since these are aggregates of data VizMode already holds and nothing new names anyone, but it says so now, under "Visit statistics", so a reader learns it from the page rather than by inference: "We also count totals across everyone, such as how many accounts and stories there are and how much narration was voiced each month, with nothing about who. Deleting your account takes you out of those totals at once, except the narration already voiced, which stays in its month's total and says nothing of whose it was." Its updated date, December 8, 2026, is today's.

**Rebased on main** after credits, promo codes (the PromoDomain, auth's wrangler migration v3) and the security and privacy reviews. The census adds no Durable Object class, so no wrangler migration; its SQL migrations are aspects of their own (`census`, `census-sent`), applied after main's in each object's list.

**To run after deploying:** `pnpm --filter @vizmode/mcp review stats backfill --yes`, then `review stats` should show no `≥`.

**Verified:**

- `auth/test/census.test.ts` (14, SQLite in Node): the difference rule, a failed telling told with the next, withdrawal; `Serial` order past a failure; UTC days, months and windows; malformed changes refused; totals added, taken back and deleted at nothing; a personal account counted on its day, a work account never, usage kept after the account goes; the DirectoryDomain's totals with work accounts and organizations from `Member`, and nothing identifying in them.
- `mcp/test/census-counts.test.ts` (8, SQLite in Node): a studio's counts by day, shown, series and placed; a studio's life told step by step (an empty story, its first beat, a discarded empty one, placed in a series and out, deleted by its person, the series deleted); an account deleted taking everything back while another studio's counts stay; a backfill's visit telling all once and then nothing; the PublicDomain's exact counts from its rows; `review stats`'s table line by line, `≥` per family, the help naming every number.
- `mcp/test/census.test.ts` (workerd, two stacks): the routes 404 without the token, with a wrong one and with a non-Bearer one; the census refused to the site's caller; Ada and Ben signed in, stories, a second story, a link, a series, a feedback report, each counted as it happens, the story deleted and both accounts deleted taking every count back but the usage; neither the JSON nor the table naming either person, email, story or title; a 429 within 400 requests. On a stack with `VIZMODE_TEST_CENSUS=later` (the census untold, as before the deploy): only the indexed counts before the backfill, exact totals after it through the CLI with `listDurableObjectIds` as the lister, a second run telling nothing and changing nothing, `--active` counting 2 of 2, malformed batches refused, and a local stack without a lister refused. On a third stack with short idle times and a last sweep that fails once: a draft never shown counted, then taken out of the counts when the clean-up deletes it; and an account whose last sweep failed, with a story made as it went, taken out of every count when the studio's alarm finishes the sweep.

## Publishing a series publishes its stories (2026-12-08)

Built on branch `series-publish-all` from local main (`16e3032`), not merged or deployed. A series is published as one thing, and publishing each of its stories one by one first is the busywork a series exists to remove. Until now, Publish on a series sent only its words to review and asked for two stories published first, each from its own Share sheet. PLAN.md's "Series" (decisions 3, 5 and 14, the owner's flow, the Share sheet) now says what is below.

**The design as built:**

- **One action.** Publish submits the series' words (as before) and every story of it not yet published, in review, held or declined, each to the same review a story published alone has, so the agent's abuse filter reads each. Published stories are left alone: their license, credit and words don't change. The checklist asks for a title, a description, a category and two stories, published or not.
- **One set of choices.** The sheet's license and credit apply to every story it submits. A copy takes the nearest license its original allows where the chosen one isn't (core's `closestLicense`: the allowed license differing in the fewest of attribution, ShareAlike and NonCommercial, the earlier in `LICENSES` on a tie; so CC0 becomes CC BY for an attributed original, CC BY becomes CC BY-SA for a ShareAlike one), and the sheet says so, story by story, before Submit. Each story keeps its own title, description and shelf; one with none takes the series' shelf, and the sheet says how many do. One pictures checkbox covers the stories that show pictures from outside VizMode, listing them.
- **Never a dead end.** A story lacking a title or a description is listed ("Left out until it has a description") with Add, which opens that story's own Edit details over the sheet; once saved it joins the rest. Meanwhile the rest go. A story that can't be published (nothing in it; a copy of a story never published) says why, and a declined one stays out, with review's reason and a link to its page. Stories left out can be sent later: a series in review or published whose stories aren't all in review shows "N of its stories aren't in review yet" with Publish them, the same form without the checklist.
- **The gallery threshold.** A series shows in the gallery once its words and two of its stories are approved; the rest join as they pass. Its words may be approved first. Until two of its stories are published it is not seen as published anywhere: its page is a 404 to visitors (or, if shared, the shared page) and a published story's page shows no series (`SeriesPageOps.seen`). That was the gallery's rule already (rank/'s folding, `seriesCardOf`); the page and panel now follow it, since a series of one is a story, and this flow makes that state common. The owner's page says it: "It shows in the gallery once 2 of its stories are approved; 1 is so far."
- **Limits.** Publishing a series asks the publishing limit once (vizmode-auth's `admitWork`), and each story it submits is submitted uncounted (`StoryDomain.submit(caller, counted)`); usage still records each publication. Reviews still count against `DAILY_REVIEWS_PER_PERSON`: the PublicDomain's `reviewRoom` answers how many more of the person's submissions the agent may review today (the cap, less today's count, less reviews begun and not ended: every task but a maintainer's rerun, and every submission still being prepared, which becomes one). The stories past it wait in the studio's line, `series-queue/` (migration `series-queue/0001`), each with the series' choices, and the studio's alarm sends them as there is room: on the next day's turn, or within five minutes while reviews are still running. A review between its gate and its end is counted twice, which only ever makes a story wait a little longer, never holds one. Where the agent doesn't run (no key, or mode off), the maintainer reviews and nothing waits, though a pass sends at most the cap (100) and comes back at once for the rest.
- **What the owner sees.** Rows of a series headed for the gallery say where each story stands: In review, Waiting for review, Held or Not accepted (with review's reason beneath, the words its own page shows), or Private and Link only for those never submitted. A story submitted on its own meanwhile shows where that put it. The status line adds "2 stories wait for review: review takes up to 20 of your stories a day, and they go on their own as it has room." The page asks again where its stories stand every 5 seconds for a minute, then every 30, while any is waiting or in review, and takes only a change.
- **Unpublish** asks "Unpublish the series?" (or "Withdraw the series?") with "Also take its N stories out of the gallery", checked, N counting those published, in review or held. Checked, each is withdrawn as its own Unpublish would; unchecked, only the series leaves. Either way, stories still waiting are never sent, and the dialog says so. Declined stories are left as they are.
- **Work accounts** are refused before anything is weighed or sent, in the series' words, as before. **The AI** is unchanged: no tool publishes, and no readout or guide said a series' stories must be published first.

**Departures from the brief, and why:**

- **The line lives in the person's studio, not the PublicDomain,** which holds the daily count: sending a story calls the PublicDomain, which would then call itself from its own alarm. The studio holds the series and their order, so a story taken out of the series, moved, or deleted, or the series deleted, simply stops waiting (the line joins `SeriesStory`); unpublishing forgets the line explicitly.
- **Held and declined stories are left out too,** not only published and in-review ones: a held story already waits for a person, and a declined one resubmitted unchanged would only be declined again (its verdict is reused). Each is resubmitted from its own page, where its reason is.
- **The throttle applies in shadow mode too,** where the agent runs and spends but decides nothing: the cap guards spend, and it is the same gate.
- **A story whose lines are still being voiced** goes back in line for a minute, up to three tries, rather than being dropped; one refused for another reason is dropped, logged, and shows on its row as not published, for Publish them.
- **The series review's context is unchanged:** its words are reviewed with the titles of its published stories, which in this flow is often none. Its first turn already says only the series' own words are judged, so `PROMPT_VERSION` didn't change.
- **The day the cap counts in** can be shortened by the tests alone (`VIZMODE_REVIEW_DAY_MS`, taken only with the network guard on), so the workerd test sees the alarm send the rest as a day turns.

**Verified:**

- `core/test/licenses.test.ts`: `closestLicense` for a story of its own, a copy of ShareAlike, NonCommercial and attributed originals, CC0 chosen, and a copy that may take none.
- `mcp/test/series-queue.test.ts` (4, SQLite in Node): the line sent in the series' order as there is room, the rest left with when to ask again; at most 20 a pass; a story with no answer put back and given up after three tries; one taken out of its series, moved, or its series unpublished or deleted, never sent.
- `mcp/test/verdict.test.ts`: `room`, the cap less the day's reviews and those begun (a task, a submission being prepared), asking again as the day turns or within minutes while reviews run, the next day counted afresh, and no limit without the agent or in mode off.
- `mcp/test/series.test.ts`: a series' words submitted with two stories, none published; refused with one; seen as published only once two of its stories are, a declined one staying out; with one published story left, seen only by its link.
- `mcp/test/series-publish.test.ts` (workerd, no agent): Ada's series of a story published already, one of her own, a copy of Eve's CC BY-SA story, one with no description, one with no shelf. `seriesPublishing` says each one's standing and the copy's one license; under CC0 and "Ada L.", her own goes as CC0, the copy as CC BY-SA, the shelfless one on the series' shelf, the one without a description is left out until it has one, and the published one keeps its license, credit and change. With one token left of the hour's ten (eight changes of the published story spent the rest), the series and its three stories go, and only then is the limit reached. Bea's series: its words approved first, seen by no one, then one story (still no one, and no panel on that story's page), then two (seen, and a card of two in the gallery); a declined story out, with its reason on her page; unpublished alone, her stories stay published; again, and with its stories, they leave and the declined one stays as it was.
- `mcp/test/series-queue-review.test.ts` (workerd, the agent's fixture in auto, three reviews a day in a 20-second day): a series of four published, two or three waiting at once, `reviewsPerDay` 3, those waiting never submitted; then every story sent as the days turn, every verdict an approval, none ever held, and the series in the gallery with four.
- `mcp/test/work-account.test.ts`: a member's series refused with the series' words, its story untouched. `series-service.test.ts` and `review-agent.test.ts` again, for the new rules (two and three going to review with the series; one published story left seen only by link).
- `site/test/series-owner.test.ts` (11): the requirements (two stories, published or not), the plan (nearest license, the shelf, needs, blocked, declined, kept, pictures), the words (sending, kept, needs, nearest), the status lines during review and with stories waiting, Unpublish's count.
- `e2e/series-owner.e2e.ts` (Playwright's Chromium through `host-local/e2e/launch.ts`, the agent's fixture in shadow with one review a day): the checklist and the stories' lines, the credit preset, Submit, Lesson three waiting on its row and in the status line, review's approval, Unpublish asked with its box checked and then unchecked (Lesson one and four stay published, three never sent), again checked (all out), published once more and left in review. Then at 1280 and 390, light and dark, axe clean: the owner's page during review (one story in review, two waiting) and its stories, its sheet in review, and another series' publish sheet with a story left out for want of a description, one on the series' shelf, the license and credit; then that description added from the sheet's Add, and the story joining the rest. `series.e2e.ts`, `publish.e2e.ts` and `work-account.e2e.ts` again.
- `pnpm build`, `pnpm check`, `pnpm lint` (no warnings), `pnpm test` (2,877 pass, 1 skipped as before). Under the full run once, `census.test.ts`'s "a 429 within 400 requests" missed its 429; alone it passed, and the next full run passed whole.
- The screenshots, looked at: `series-publish-*`, `series-publish-end-*`, `series-publish-review-*`, `series-owner-*` and `series-owner-stories-*`.

## Public reads leave the PublicDomain (2026-12-08)

Built on branch `public-reads-off-durable-objects` from local main (`952a10c`), not merged or deployed. A review of the read path found the design wrong. Every public read went site Worker → SiteRpc → the one PublicDomain, often then R2: story pages, `story.json`, posters, cards, the gallery and its search, profiles, series pages and panels, oEmbed, embeds, votes and views, and the access check itself (`pageOf`). Story data was `no-cache` or drawn on demand, with no edge cache. And a story shared by link was read live from its StoryDomain on every visitor's view. A Durable Object coordinates one entity's writes. It is not a database for everyone's reads: a single global one serializes every page view in the world through one thread in one place. The backend conventions said so already: "DO SQL for a Domain's own state; global D1 for service-level reads; writes go DO-first and are mirrored to D1 after."

**The design as built:**

- **The PublicDomain is the writer only** (`public/public-domain.ts`). It still checks and commits every change to what is public in one step, by one object: pages and sharing, submissions and review's decisions, series, handles, votes, views and the ranking, and deletion. Its read methods for visitors are gone (`pageOf`, `shared`, `gallery`, `galleryStory`, `snapshotOf`, `profile`, `handles`, `seriesSeen`, `storySeriesSeen`, `storySeriesPage`, `gallerySeries`). What stays is the maintainer's: review queues, verdicts, census, feedback, `seriesPage` and `statuses` for review's CLI. `statuses` and `seriesPages` also make a page for a story or series that has none, which an owner's list asks only the first time.
- **The outbox, filled by triggers** (`mirror/mirror-sql.ts`). Every mirrored table (Share, Publication, PublicationChange, VoteTally, ViewCount, Vote, SeriesPage, SeriesListing, SeriesSubmission, Handle, RankSnapshot) has triggers on insert, update and delete. They mark the entity a row belongs to (`story:<id>`, `count:<id>`, `vote:<story>:<person>`, `series:<page>`, `handle:<handle>`, `rank:<n>`) and, where what a visitor may see changes, the edge's purge tags. All of this happens in the same transaction as the change, so no write path can forget, including ones written later. Each mark takes the next value of one counter that only grows. A drain that read an entity at one mark clears it only if nothing marked it again meanwhile. Triggers are generated from one spec in TypeScript, since a hand-written list would drift.
- **The drain** (`mirror/mirror-ops.ts`, `mirror-d1.ts`). After each committed change, before it answers, the PublicDomain reads each dirty entity whole from its own rows, in one synchronous step (a Projection). It writes the entity to D1 by deleting its rows there and inserting its rows now, a batch of entities per D1 batch (one transaction). Writes run one at a time on the object's chain, so D1 is written in the order rows were read, and the last write of an entity is what the writer held when it was read. A batch that fails puts its entities off (1 s, 5 s, 30 s, 2 min, then every 10 min) and the alarm tries again, forever. The read model can lag, but never stays behind. Before writing, the drain makes what reads used to make lazily, since nothing that reads may write: a page for every story in the gallery or in review, a handle for everyone with a page, and a ranking snapshot once a story joins the gallery (which used to be taken by the first gallery read after).
- **Revocations go to D1 first** (`mirror.ts`'s Revocation, `PublicDomain.#revoking`). Unshare, unpublish, delete a story, `forgetStudio` (account deletion), a decision other than approval on a published story or series, unsharing or withdrawing or deleting a series: each is written to D1 and purged from the edge before the PublicDomain commits it. If D1 can't take it, the change is refused (503, "nothing changed: try again in a moment") and nothing changed anywhere. While a revocation is under way it is held in memory, and every mirror batch applies it again last. A drain that read the writer's rows before the commit can't put back what the revocation took out. Afterward the entities are mirrored from what the writer then holds, whatever the commit did. So the read model never shows more than the writer allows, even while a mirror is late or failing. The convention says DO-first; for what takes something out of view this goes D1-first, since a mirror that failed after the commit would have left an unpublished story readable until a retry.
- **The read model** (`migrations/reads/0001-initial.sql`, binding `reads`, database `vizmode-reads`). The same tables and columns as the writer's, with looser constraints, so the gallery's queries run in D1 as written. The writer's SQL was split into builders both run (`galleryPageQuery`, `countGalleryQuery`, `cardsByStoriesQuery`, `foldedPageQuery`, `countFoldedQuery`, `MEMBERS`). `seen` was split into the pure `seenFrom`. The FTS5 index (contentless, `contentless_delete`, porter) is D1's own, keyed by D1's own Publication rowids. The PublicDomain applies the schema itself as it wakes, tracked in its own storage, as the backend-d1 skill says a Domain owns an external database's migrations. Each statement is idempotent.
- **Reads** (`reads/reads-ops.ts`). Every visitor's read goes through functions typed by `ReadEnv`, which has no Durable Object binding, so the compiler holds them to it, and `reads.test.ts` counts at run time. A story's page is one query: its page row, its publication, its byline and the person's vote, by subqueries. A gallery browse is three round trips, a search two, a series two or three. Owner reads (My stories' standing, a series' page, the account's handles) read D1 too. Only when D1 has no row yet (a story listed for the first time) is the writer asked to make one.
- **Consistency.** Every read opens a D1 session at the primary (`withSession("first-primary")`). The writer mirrors before it answers, so its author's next page shows the change: read your writes for every change, not just some. Read replication is not used. A replica a moment behind would refill the edge with what a purge had just removed, breaking the privacy page's "at once". The edge cache is what keeps reads near the visitor; D1's primary sees only the misses.
- **Shared stories play a snapshot** (`shared/`, `share/share-r2.ts`). The outbox tells a story whether it is shared (`tell:<id>`, from a trigger on `Share.shared`, retried like any write). While it is, its StoryDomain's alarm, which already runs a moment after each change to draw the poster, keeps a snapshot of what it shows: content and public form undated, and both posters, under `shared/<story>/<revision>`, where the revision is the digest a submission's is. It then tells the PublicDomain (`sharedSnapshot`), whose page row names it for visitors with what the page shows besides (title, description, audience, sources, origin, shelf, length, poster stamp). Sharing keeps the first snapshot before it answers (`StoryClient.keepShared`), so the link plays the moment its owner has it. The newest three are kept, so a page loaded a moment before a change still plays; unsharing or deleting deletes them all. The owner's own page still follows the story live.
- **Revision addresses** (site `pages/story/[id]/r/[revision]/`). `story.json`, `poster.png`, `poster-light.png`, `card.png`, `fork.json` and `assets/<key>` are the same for anyone, read by no cookie, from D1 and R2 alone. A revision is one the page shows now: the one review approved while published, or one of the shared snapshots kept. A published revision is served `public, max-age=31536000, immutable`. A shared snapshot is served `private, max-age=31536000, immutable`: the link is its owner's to unshare, so no cache downstream of the edge may keep it. A story's page names the revision its player plays (`StoryView.revision`), and so do its card, its poster, its video and its embed. The old addresses (`/story/<page>/story.json`, `/shared/<page>/...`) still answer, from D1 and R2, revalidated (`no-cache` published, `no-store` shared), for embeds and local copies made before.
- **The edge** (site `edge-cache.ts`, middleware). The site keeps public pages through the Workers Cache API. A page opts in with a header only the Worker reads: seconds and tags, `p:<page>`, `s:<page>`, `h:<handle>`, `lists`. These are public ids only, never a story's or a person's own id, and `Cache-Tag` never leaves the Worker. A request with a session cookie never reads or fills the cache, so an owner's page, a signed-in vote and anything else a cookie changes is never kept or served from it. The key carries no cookie, because no request that has one reaches the cache. Revision addresses read no cookie, so every request reads and fills them. Only a 200 GET with no `Set-Cookie` is kept. The visitor's browser gets the page's own Cache-Control, unchanged, hit or miss. Kept: a story's page (published or shared), the gallery, `gallery.json`, profiles, series pages, embeds and oEmbed for 60 s; revisions for a day. The query parameters a page reads are its key's, sorted; any others are dropped. It is on only where `VIZMODE_EDGE_CACHE` is `on`, which the committed configs never say (`production.ts` checks). `deploy.ts` turns it on, with `--var`, only where vizmode-mcp has `CLOUDFLARE_PURGE_TOKEN` to purge with, and says which mode it deploys in. Without the token, nothing is kept at the edge, so nothing needs purging, and "at once" holds by having nothing to empty; the outbox's purges are then only logged.
- **Purge** (`purge/`). The choice, from Cloudflare's docs as they stand today:
  - **The Cache API's `cache.delete`** purges only the data center it runs in, so it can't keep "at once". Rejected.
  - **Purge by URL through the zone API** is global, and generous on every plan (800 URLs a second on Free). But a list's variants (shelves, sorts, searches, cursors) can't be enumerated, and the docs say not every purge endpoint reaches what the Cache API stored.
  - **Purge by tag through the zone API** is global and "instant". The docs name it for Cache API content (the `Cache-Tag` header on `put`), and one tag reaches every address that shows a story. It is available on every plan since April 2025, limited per account: 5 requests a minute with bursts of 25 on Free, 5 a second on Pro, 100 tags a request. Chosen.
  - **Workers' own cache, `ctx.cache.purge`,** needs no token. But it purges only what the calling Worker and entrypoint stored, and it looks up before the Worker runs, so the site couldn't keep a signed-in request out except by `Vary: Cookie`. It is held to the Free plan's purge limits whatever the plan, and its local and test support is undocumented. Rejected for now.
    Tags wait in the outbox (`MirrorPurge`) and go together, up to 100 a request, once nothing due is left unwritten to D1. A refusal (a 429 with its `retry-after`) is put off and tried again. A revocation purges its tags itself, at once, before its commit, and hands any that failed to the outbox. Purging needs `CLOUDFLARE_PURGE_TOKEN` (Zone → Cache Purge on vizmode.ai), an optional secret of vizmode-mcp, and `VIZMODE_PURGE_ZONE` (`vizmode.ai`). Creating the token is the owner's account action, so the deploy never waits for it (the coordinator, 2026-12-09). Without it, purges are only logged as `vizmode purge: <tags>`, which is what the tests read.
- **Revisions in browsers, in either mode.** A revision's parts are `immutable` for browsers with or without the token, since they are the same for everyone and never change. A browser that already fetched a revision keeps it after the story is unpublished or unshared, and no purge reaches a browser in either mode. Judged acceptable: that browser already played and could have saved the story, and nothing new leaves. The story's page, which alone names the revision, is not found at once, so no one is sent to it. And a published revision is under a Creative Commons license its author granted. A shared snapshot is `private`, so no shared cache downstream of the edge keeps it.
- **Views stay a direct call, now off the answer** (`SiteRpc.view` uses `waitUntil`). A page view never waits on its count. A Queue would batch them, but its messages would hold the visitor's address until consumed, before the PublicDomain's daily salt hashes it, and the privacy page promises nothing stored identifies anyone. Batching them right means hashing in the Worker with a salt the PublicDomain publishes each day. Not built: a view is one call per play, after the page has loaded, never on the read path.
- **The first fill is a step the maintainer runs, and their tools.** The deploy leaves D1 empty, apart from what changes after it, so the gallery is empty and stories are not found until the backfill has run. `deploy.ts` prints it as the next step. (A fill that started itself on the PublicDomain's first wake was built and taken out: the fill is a step someone runs and sees through.) `review reads [status]` says what waits. `review reads backfill --yes` marks every key of both sides, the writer's and the read model's, so a row the writer no longer has is deleted, and drains. It is idempotent and safe to run again at any time. `review reads verify` compares both sides entity by entity (an entity still being written is skipped), lists each difference, and exits 1 on any. The routes are `GET /review/reads` and `POST /review/reads/backfill|verify`, behind the maintainer's token. `deploy.ts` finds the D1 database by name and prints the backfill as the next step.

**Every public route, before and after:**

| Route (site)                                                         | Before                                                                                                                                                                                                                               | After                                                                                                                                                         |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /story/<page>` (visitor)                                        | PublicDomain `pageOf`, then `galleryStory` (published), or `shared` + StoryDomain `about` + `galleryStory` (shared); series panel: PublicDomain `storySeriesSeen`, + StoryDomain `about`/`cardSource` for each member shared by link | D1: one query for page, publication, byline and vote; card; series panel from D1 (snapshot words for members shared by link); edge-cached 60 s for no session |
| `GET /story/<page>` (owner)                                          | PublicDomain `pageOf`, `statuses`; StudioDomain; StoryDomain                                                                                                                                                                         | D1 `pageOf` and `statuses`; StudioDomain and StoryDomain (theirs alone); never cached                                                                         |
| `/story/<page>/story.json`, `/shared/<page>/story.json`              | `pageOf` + `snapshotOf` (DO) + R2; shared: StoryDomain `content` (live, engine work)                                                                                                                                                 | D1 + R2 (snapshot); owner: StoryDomain                                                                                                                        |
| `/story/<page>/r/<rev>/{story.json,poster*,card,fork.json,assets/*}` | (new)                                                                                                                                                                                                                                | D1 access check + R2; immutable; edge-cached a day for anyone                                                                                                 |
| `/story/<page>/poster.png`, `poster-light.png`                       | `pageOf` + `snapshotOf` + R2; shared: StoryDomain `poster` (draws)                                                                                                                                                                   | D1 + R2                                                                                                                                                       |
| `/story/<page>/card.png`, `/shared/<page>/card.png`                  | `pageOf` + `galleryStory` + LOADER; shared: StoryDomain `cardSource` (draws the poster)                                                                                                                                              | D1 + R2 + LOADER (a draw only when what it shows changed)                                                                                                     |
| `/story/<page>/assets/<key>`                                         | `pageOf` + `snapshotOf` + R2; shared: StoryDomain `holdsAsset`                                                                                                                                                                       | D1 + R2 (the snapshot's content names the key)                                                                                                                |
| `/shared/<page>/fork.json`                                           | `pageOf` + StoryDomain `publicStory`                                                                                                                                                                                                 | D1 + R2 (snapshot's form)                                                                                                                                     |
| `/story/<page>/export`                                               | `pageOf` + R2; shared: StoryDomain `exportPage`                                                                                                                                                                                      | published: D1 + R2; shared: StoryDomain `exportPage` (see Not moved)                                                                                          |
| `/embed/<page>`, `/oembed`                                           | `pageOf` (+ StoryDomain for shared)                                                                                                                                                                                                  | D1; edge-cached 60 s                                                                                                                                          |
| `/gallery`, `/gallery.json`, search                                  | PublicDomain `gallery` (took a ranking snapshot in a read, sometimes)                                                                                                                                                                | D1 (3 round trips browsing, 2 searching); edge-cached 60 s                                                                                                    |
| `/gallery/<id>`                                                      | PublicDomain `galleryStory`                                                                                                                                                                                                          | D1                                                                                                                                                            |
| `/@handle`                                                           | PublicDomain `profile`                                                                                                                                                                                                               | D1; edge-cached 60 s                                                                                                                                          |
| `/series/<page>` (visitor), `/series/<page>/card.png`                | PublicDomain `seriesPage` + `seriesSeen` + StoryDomain per shared member; card: + `snapshotOf` or StoryDomain `cardSource`                                                                                                           | D1 (+ R2 and LOADER for the card); edge-cached 60 s                                                                                                           |
| `/series/<page>` (owner), My stories, `/mine/series`, Account        | PublicDomain `seriesPage(s)`, `statuses`, `handles`; StudioDomain; StoryDomain                                                                                                                                                       | D1 for pages, standing and handles (the writer only for a missing page or handle); StudioDomain and StoryDomain (theirs alone)                                |
| `POST /story/<page>/vote`                                            | `pageOf` + `vote` (DO)                                                                                                                                                                                                               | D1 `pageOf`; PublicDomain `vote` (the write), mirrored before it answers                                                                                      |
| `POST /story/<page>/view`                                            | PublicDomain `view`, awaited                                                                                                                                                                                                         | PublicDomain `view`, after the answer (`waitUntil`)                                                                                                           |
| MCP `scene_new {from: link}`                                         | `pageOf`/`snapshotOf` + StoryDomain `publicStory`                                                                                                                                                                                    | D1 + R2                                                                                                                                                       |

**The audit beyond the PublicDomain:**

- **StudioDomain and StoryDomain** are a person's and a story's own. Reads through them are the owner's, and are fine. Visitors no longer reach a StoryDomain at all, except a shared story's download page (below).
- **AssetDomain** (sharded) is reached on story deletion and the maintainer's seal. It is never on a read path.
- **vizmode-auth's DirectoryDomain** (one for the service) is reached by promo-code attempts (a guard per address), the maintainer's lookups, the census (people's objects tell it as counts change) and a work account's first assertion. None of these is a page view. Fine as it is.
- **IssuerDomain** (one per organization) is read on every signed-in page of a work account, for its organization's name (`siteVisitor`). It is per organization, not global, so it is fine at today's scale. It could be cached in the person's record if one organization's members ever make it hot.
- **PersonDomain** is read by `siteVisitor` on every signed-in page. It is the person's own, and fine.
- **PromoDomain** is one per code, reached on redemption only.

**Not moved, and why:**

- **A shared story's download page** (`/story/<page>/export` for a story shared by link alone). A page is drawn by the engine in the story's own object, rate limited per person, and kept in R2. A download is a deliberate act, not a page view. Building one from the snapshot needs the exporter in a Worker, which is a separate job.
- **View counting** (above): one call per play, off the answer and off the read path. Batching it without a stored address needs the Worker-side hash.
- **The maintainer's review reads** stay in the PublicDomain. They are its own state, behind the token, and none is public.

**Measured** (`node packages/mcp/e2e/read-bench.ts`, the local stack in workerd with the built site; before: main at `952a10c` with only the counter added, in a scratch copy, never committed):

Per anonymous page view, 20 views each after one warm view (p50 and p95 of the view's requests together, milliseconds):

| Page view (requests)             | Before: DO calls                   | After: DO calls | Before p50 / p95 | After, edge off | After, edge on |
| -------------------------------- | ---------------------------------- | --------------- | ---------------- | --------------- | -------------- |
| Published story (page + content) | 7 (PublicDomain)                   | 0               | 33.5 / 480       | 64.2 / 256      | 17.2 / 266     |
| Gallery (1)                      | 1 (PublicDomain)                   | 0               | 12.5 / 477       | 31.0 / 159      | 7.5 / 39       |
| Search (1)                       | 1 (PublicDomain)                   | 0               | 13.5 / 279       | 18.6 / 141      | 6.5 / 18       |
| Series (1)                       | 4 (2 PublicDomain, 2 StoryDomain)  | 0               | 19.1 / 268       | 23.7 / 157      | 8.0 / 177      |
| Shared story (page + content)    | 14 (7 PublicDomain, 7 StoryDomain) | 0               | 47.5 / 279       | 30.8 / 303      | 12.5 / 159     |

200 views of the published story at once (page and content each): before, 1,400 PublicDomain calls and 14.0 s for all; after, no Durable Object call, 9.5 s with the edge off and 3.5 s with it on.

How to read it:

- **The counts are the finding.** A published story's page cost 7 calls to the one PublicDomain before: `pageOf` and `galleryStory` for the page, the series panel, then `pageOf` and `snapshotOf` again for its content. A shared story's page cost 14, half of them to its own StoryDomain, which drew its content live. Every one of those calls goes to one object in one place for every visitor in the world. After, there are none, under load too.
- **Local latency flatters the Durable Object.** Locally the PublicDomain runs in the same workerd process as the Worker, a function call away, while D1 is another SQLite file behind its own API. So single views read slightly faster before with the edge off. In production the PublicDomain is one object in one region that every view crosses the world to, and serializes. D1's primary is also in one region, but only the edge's misses reach it, and they run in parallel. The load shows what local numbers can: 200 views through one object took 14.0 s, through D1 9.5 s, and from the edge 3.5 s (local workerd runs on one thread, so these are throughput, not latency).
- The p95s are the first views after a warm one meeting a new isolate or compile, and are noise at this size.

**Verified:**

- `mcp/test/reads.test.ts` (workerd, 6). Every read a visitor's page, its parts, the gallery, a search, a profile and a series make, signed in or not, makes no Durable Object call (`VIZMODE_COUNT_DO`, counted at SiteRpc); the owner's page still reads their studio, and never the PublicDomain. A revision's address is immutable (`public` published, `private` shared), names nothing for a made-up revision or another story's, and stops at once for the revision an approved change replaced, after unpublishing, and after unsharing. A shared story's newest snapshot follows its change, and the one before still plays. Each change that takes something out of view purges at once: unsharing (its page and its series), unsharing a series, changing a handle (old and new), unpublishing (its page and every list), an approved change, deleting a story, and deleting an account. Two failed D1 writes (`MirrorState`'s `fail-writes`, a test's fault) are retried by the alarm until the share reaches the read model and the outbox is empty. A revocation D1 can't take refuses the unshare, and the story stays shared in the writer and the read model alike; asked again, it goes at once. A vote shows on the voter's next page. `review reads verify` finds no difference, the backfill writes everything again with nothing left waiting, verify agrees again, and the backfill without `--yes` is refused.
- `site/test/edge-cache.test.ts` (6). A page that asks is kept for no one signed in, tagged, and answered from the edge after, with its own Cache-Control. A signed-in request never reads or fills the cache, so an owner's page is never anyone else's. Revision parts are kept for everyone. Nothing is kept but a 200 GET with no Set-Cookie, and nothing while off. Keys are the site's origin, the path and the page's own parameters, sorted. Tags are checked.
- The existing suites, changed where the design changed what they asserted. `sharing.test.ts`: the old addresses' Cache-Control, and a shared story's change, which shows within seconds by its snapshot. `site/test/security.test.ts`: the data CSP now set in three places, the revision path among them. `account-hooks.test.ts`: loads the SQL loader its imports now need. `production.test.ts`: the purge zone in both configs.
- `pnpm build`, `pnpm check`, `pnpm lint` (no warnings), `pnpm test`, last run on the final tree: 2,904 tests, 2,902 pass, 1 skipped as before. The 1 failure was `exports.test.ts`'s "drafts never shown … kept a while", a timing test that failed 1 of 3 runs alone here and 2 of 4 on main at `952a10c`, so it was flaky before this branch. Earlier full runs also missed census's "a 429 within 400 requests" once, which passed alone.
- The e2e suites, in Playwright's Chromium and WebKit through `host-local/e2e/launch.ts`, each alone:
  - **Passed:** `sharing.e2e.ts` (3), `site-security.e2e.ts` (8), `share-view.e2e.ts` (5), `series.e2e.ts` (2), `publish.e2e.ts` (2), and `share-card.e2e.ts` (1). `publish.e2e.ts` failed twice while another browser suite ran beside it, and passed whole alone.
  - **Changed where the design changed what they wait for:** `interface.e2e.ts` and `sharing.e2e.ts` now wait for the content at the revision's address; `share-card.e2e.ts` expects the revision's card as `og:image`, a new revision's card after a rename, and the snapshot's new title within seconds.
  - **Not passing: `interface.e2e.ts`.** In five runs it failed at a share sheet's row: the visitor's Download (line 741) or the owner's Publish to the gallery (line 897), with "element is not stable". Main at `952a10c` failed the same test at line 741 in one of two runs. Turning off the shared snapshot, at sharing and in the alarm, didn't change it. It is not settled whether this branch makes it more frequent.

- After merging local main (`a23fbce`) and making the purge token optional: `pnpm build`, `check` and `lint` clean, `pnpm test` 2,978 pass and 1 skipped, `reads.test.ts` 6, and `sharing.e2e.ts`, `publish.e2e.ts` and `series.e2e.ts` all pass. `interface.e2e.ts`'s share-sheet failures are a known site race (window blur against the share message), fixed on another branch.

**To deploy** (the user runs these):

1. `pnpm --filter @vizmode/mcp deploy:production`. It says which mode the edge cache deploys in. It creates D1 `vizmode-reads` by name on the first deploy. The PublicDomain's first wake adds the outbox's triggers (migration `mirror/0001`) and `Share.revision` and `Share.about` (`share/0003`). Its first write to D1 applies the read model's schema. Every StoryDomain adds `shared/0001` as it wakes.
2. At once: `pnpm --filter @vizmode/mcp review reads backfill --yes`, then `review reads verify`. Until the backfill, the gallery is empty and stories are not found. The backfill also tells every shared story it is shared, so each keeps its first snapshot; until it has, that story's page says it is being prepared.
3. Whenever the owner chooses: an API token with Zone → Cache Purge on vizmode.ai, `pnpm --filter @vizmode/mcp exec wrangler secret put CLOUDFLARE_PURGE_TOKEN --env production`, and a deploy, which then turns the site's edge cache on. Watch `review reads` for unpurged tags the first hour after.

## Updating a curated story: `review import --into` (2026-12-09)

Built on branch `review-import-into` from main (`7f46aca`), not merged or deployed. Until now `review import` always made a new story in the curated studio, and `--again` only lifted its title check. So updating one of the eight published "How VizMode works" stories would have meant a new story id, page and gallery id, a broken README link, and the votes and views left behind.

**The design as built:**

- **`review import <session> --into <gallery id>`** makes the session the new revision of a story the curated studio already has. The upload is read and checked as any import is (`review-upload.ts`), now with `into` and `dryRun`. `review-ops.ts`'s `importInto` holds and stores the assets. It then replaces the story's content whole through a new `StoryDomain.replace`: `StoryOps.replace` makes the record as a fork's (`forkedRecord`), keeps the story's id, creation and `forkedFrom`, and holds the keys as a copy does. `StorySql.replaceRecord` empties the beats, library versions, edits, pictures, pending components, the latest check and the viewers' events in one transaction before writing. `saveRecord` alone would have kept library version 1's old code (`ON CONFLICT DO NOTHING`) and old pictures. The story's poster is drawn again, its viewers closed and its studio's listing told.
- **Submitted as a person's change is.** It goes through the same `StoryClient.submit` and `PublicDomain.submit` as `site-ops.ts`'s `submitStory`, so `Publication.submitted` decides, as for anyone: published and different, it waits as the story's change, and the gallery, its page and its revision address go on showing the approved version. Approved, it takes the version's place at a new revision address, mirrored to D1 and purged by tag on the normal path. Not published, it is the story's own submission anew under the same gallery id. Nothing of the story's id, page, gallery id, votes, views or series is touched: all are keyed by the story or page elsewhere. A change it replaces that was already waiting has its snapshot dropped, as the site drops superseded ones.
- **Category, license and credit stay** unless `--category`, `--license` or `--credit` change them. The session's own category is not read into a curated story: the upload's `category` is read only when the import names one. The license keeps the version it was published under while it stays, and a copy's original still limits it (`weighOriginal`), as any import's does.
- **Refusals,** each before anything changes: a gallery id that names no story (404), one that isn't the curated studio's (400, "not a curated story"), and a session with a line not voiced (the CLI says which, and the route refuses it again). `--again` with `--into`, `--dry-run` without it, and `--into` without `--yes` or `--dry-run` are usage errors.
- **`--dry-run`** sends the same upload with `dryRun`. The route checks it all and answers a plan without writing: beats, title and description (old and new lines), lines voiced, category, license, whether it would wait as a change, and any change already waiting that it would replace. Its `from` is the version review last approved.
- **The CLI** now tells a wrong token's bare 404 ("not found") from a 404 that names something, such as `--into`'s unknown id.
- **`review series words <page> [--title …] [--description …] --yes`** (`POST /review/series/:page/words`) changes a curated series' words with `by: "person"` and submits them as a person's new words go. The gallery shows the approved words until `review approve <page> --yes`. A series not the curated studio's answers 404, as the other curated routes do.

**To update "How VizMode works"** once this is deployed: voice each redraft locally, then for each story `pnpm --filter @vizmode/mcp review import <session> --into <gallery id> --dry-run`, then the same with `--yes`, then `review approve <gallery id> --yes`. The gallery ids are on `review series show <page>`.

**Verified:**

- `mcp/test/import-into.test.ts` (workerd, 6). Two curated stories are imported and approved, voted on by a signed-in person, viewed, and put in an approved curated series, beside a person's published story.
  - **Refusals:** `--into` the person's story is refused, dry run too; so are an unknown id and a session with a line not voiced, by the CLI and by the route. Both stories stay published with nothing waiting.
  - **The dry run** prints `beats: 2 → 3`, `lines voiced: 3 of 3`, the old and new title and description, the category and license unchanged, and with `--category` and `--credit` their changes. Nothing waits after it, and the page plays the same revision.
  - **The import** answers the same gallery id and story id, in review as a change (content, title, description, narration) and prepared. Visitors still get the approved title, its two beats at the old revision's address, and no search hit for the new words. A dry run then names the waiting change it would replace.
  - **Approval** purges `p:<page>` and `lists`. The page plays a new revision with three beats, and the old revision's address answers nothing. The same gallery id now has the new title, category science (not the session's math), CC BY-SA 4.0 by The Dot Club, the voter's vote and one view. Search finds it by its new words. Its series still lists it first, with its new title. `review reads verify` finds the read model equal to its writer.
  - **`review series words`** needs a title or description and `--yes`. The new words wait in review while visitors read the approved ones. Approval purges `s:<page>` and shows the new words, the stories in order. A person's series is refused with a 404.
- `mcp/test/import.test.ts`: `into` and `dryRun` read, the story's own category not read with `into`, bad ids refused, and license and credit null unless named (the route applies CC BY 4.0 by VizMode).

## Public assets cache well (2026-12-10)

Built on branch `edge-cache-public-assets` from origin/main (`1bed1a3`), not merged or deployed. The coordinator asked for it after measuring production.

**Measured in production before** (curl twice from LAX, 2026-12-10 UTC):

- A revision's parts (`/story/<page>/r/<rev>/poster.png`, `card.png`, `story.json`) left `public, max-age=31536000, immutable, no-transform` with no `cf-cache-status` and no `x-vizmode-cache`. The edge cache is off without the purge token (above), so every first request in a data center went Worker → D1 → R2.
- Gallery cards named `/gallery/<id>/poster.png` (`no-cache`, revalidated on every visit and never kept at the edge). Series pages, the series panel and Up next named `/story/<page>/poster.png` (`no-cache, no-transform`). A story's own page, its og:image and its embed already named the revision.
- Fonts at `/type/*.woff2` and the home page's featured posters at `/featured/*.png` were static assets with `public, max-age=0, must-revalidate`: a round trip each on every page load. `/_astro/*` was already `public, max-age=31536000, immutable` (the adapter writes it into `_headers`).
- `/gallery` is `public, max-age=60, stale-while-revalidate=600` and not kept at the edge. Left as it is: keeping pages needs the purge token.

**The design as built:**

- **A revision's public parts are kept at the edge in either mode** (site `edge-cache.ts`). `throughEdge` reads and fills the cache for a revision address whatever `VIZMODE_EDGE_CACHE` says, keyed by the URL, before the page renders, so a hit reads neither D1 nor R2. It keeps only a 200 GET with no `Set-Cookie` whose Cache-Control is `public` and `immutable` with no `private`, `no-store` or `no-cache` (`keptForGood`). That is a published story's revision. A story shared by link alone serves its revision `private`, so it is never kept, in either mode. Before this, with the edge cache on, shared snapshots were kept and purged by tag. Owner pages and `/mine` are not revision addresses, so the cookie rule keeps them out as before. A hit says `x-vizmode-cache: hit` and gives the browser the part's own Cache-Control.
- **Revocation: purge where a purge reaches, a short TTL where none does.** With the purge token (`VIZMODE_EDGE_CACHE` on), the edge's copy lives `REVISION_SECONDS` (a day) and carries `p:<page>`, which every revocation already purges at once (unpublish, an approved change, deleting a story, `forgetStudio`). Without the token, as production runs today, it lives `UNPURGED_SECONDS`, ten minutes. That is no longer than a cache may already keep the gallery listing a story after it is unpublished (`max-age=60, stale-while-revalidate=600`). The coordinator suggested a day. Ten minutes was chosen because the privacy page promises deletion "at once", and an unpurgeable day stretches that too far. Under load, where the edge pays, ten minutes keeps nearly every request at the edge. Why it is safe:
  - Only a revision address is kept this way. No page that names the revision is kept without the token, and the story's page, the gallery, search and `/gallery/<id>/poster.png` all stop naming the revision at once. The address is a 32-hex digest that no one can guess, so the window serves only someone who already loaded the story. Their browser keeps it a year anyway, which this notebook already judged acceptable (above).
  - A shared story's parts are never kept, so unsharing stops them at once, in either mode, as the privacy page says.
  - Each data center keeps its own copy, so the bound holds per copy.
- **Pages point at revisions** wherever the revision is known. `GalleryStory.revision` and `GallerySeries.cover.revision` are read in the same D1 query as the card (`PublicationSql.CARD` now selects `p.revision`). `SeriesStory.revision` is the approved revision while published, else the shared snapshot's (`SeenMember.revision`, from `Share.revision`), and absent in the owner's view, which follows the story live. `posterPath(page, revision)` (`story-paths.ts`) names it. Gallery and profile cards, series cards, the series page (its cover and stories), the story page's series panel and Up next now use it. Story pages, og:image, twitter:image and embeds already did. Owner surfaces (`/mine`, the series owner's islands) keep their live addresses.
- **`/gallery/<id>/poster.png` and `poster-light.png`** still answer, as a `302` to the revision's poster with `public, max-age=60`, read from one D1 query and no R2. Unpublished, they answer 404 at once.
- **The featured row stays the site's own copies, not revision addresses.** An approved change to a featured story retires its old revision, and a revision address frozen into the prerendered home page would then break until the next deploy. The row stays static, prerendered at deploy (`featured.ts`). Instead, the home page imports the committed posters (`import.meta.glob` of `featured/*.png`), so Vite serves each under `/_astro/<name>.<hash>.png`, immutable. A poster fetched again under the same name gets a new address. `StoryCard`'s `poster` option now takes both pictures (`Posters`), since a hashed light picture is not beside its dark one. Identical light and dark files share one address.
- **Fonts** are cut by `scripts/assets.ts` into `packages/site/type/` (ignored by git), not `public/type/`. `site.css` names them relatively and `Layout.astro` imports the two it preloads with `?url`. Vite fingerprints both, so the preload and the `@font-face` name the same `/_astro/Inter-Regular.<hash>.woff2`, kept for good, and a font that changes changes its address. In the build: `/_astro/Inter-Regular.DjJK9Ckj.woff2`, `Inter-SemiBold.B02hiEzB`, `InterDisplay-SemiBold.BCWZi_lp`, `JetBrainsMono-Regular.DuL9KrZe`, the same in prerendered and server-rendered pages. The CSP's `font-src 'self' data:` already covers them. `/type/` is no longer served. A page cached from before (at most 11 minutes, the gallery's) falls back to the system font for one load.

**Verified** (local, workerd under wrangler's test harness; not deployed):

- `mcp/test/edge-cache.test.ts` (workerd, 4). It is new, and runs the built site beside vizmode-mcp and vizmode-auth with `VIZMODE_EDGE_CACHE` off, as production runs without the token (`stack({ web })` adds the built site to the harness).
  - A published revision's `poster.png`, `card.png`, `story.json` and a narration asset are answered `x-vizmode-cache: hit` on the next request, with `public, max-age=31536000, immutable`, and no `cache-tag` or edge mark leaks. A visitor with a session cookie gets the same hit.
  - `/gallery` names `/story/<page>/r/<rev>/poster.png` and its light picture, and never `/gallery/<id>/poster`. The story's page names the same. `/gallery/<id>/poster.png` and `poster-light.png` answer 302 there with `public, max-age=60`, and an unknown id answers 404.
  - A story shared by link alone answers `miss` three times, `private, max-age=31536000, immutable`, so it is never kept. Unsharing makes it 404 at once.
  - After unpublishing, a part never kept (`fork.json`) and `/gallery/<id>/poster.png` answer 404 at once. The kept `poster.png` still answers from the edge, within `UNPURGED_SECONDS`.
- `site/test/edge-cache.test.ts` (+2). With the edge cache off, a revision's public part is kept with `public, max-age=600`, and with it on, `max-age=86400`. A page is never kept while off. A private part is never kept in either mode. `keptForGood` covers the Cache-Control rules.
- Changed to match: `sharing.test.ts` (a gallery story's keys include `revision`), `deletion.e2e.ts` (`/gallery/<id>/poster.png` is a 302 to the revision before deletion and a 404 after), and `contract.test.ts` and the site's fixtures (a revision on each gallery entry).
- `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,083 tests, 3,080 pass, 1 skipped. The two failures were `sharing.test.ts`'s key list, since fixed and passing alone (9 of 9), and `host-local`'s `cli.test.ts` video export, which timed out under load and passes alone (6 of 6). The e2e `site-security` (8), `sharing` (3), `series` (2), `deletion` (1) and `publish` (2) all pass.
- In the built site: preload hrefs and `@font-face` URLs name the same `/_astro/*.woff2`, and the home page's featured posters are `/_astro/<id>[-light].<hash>.png`, all under the adapter's `/_astro/*` immutable rule.

**After deploying**, check from a shell. The second request for a revision part answers `x-vizmode-cache: hit`. A gallery card's `src` is under `/r/`. `/gallery/<id>/poster.png` is a 302. `/_astro/Inter-Regular.*.woff2` is `public, max-age=31536000, immutable`.

## Pictures by address, hosted (2026-12-10)

**Before:** the Image component showed a picture from a file the person added locally (`vizmode image <file>`) or from an https address fetched at check time, but only the local host had a fetcher (`WebImages`). The hosted StoryDomain's Host set no `images`, so on vizmode.ai every https Image was refused, and the refusal told the model to ask for `vizmode image <file>`, a command hosted users don't have. Agents want screenshots and images from other MCP tools in their stories, and those tools mostly answer with https URLs.

**Built** (`mcp/src/picture/`, wired in `story-ops.ts`'s `hostOf`):

- `HostedImages`, an `ImageFetcher` with the local one's contract, from the story's object. It fetches only https on the standard port, with no name or password in the address. It refuses IP literals, single-label names, reserved and private-use names, and `vizmode.ai` with every host under it and this service's own origins (`addressRefusal`). It checks before fetching and again at each redirect (`redirect: "manual"`, at most 3). One `AbortSignal.timeout` of 10 s covers the redirects and the body. The server must call the body `image/*`, and it is read no further than 8 MB. The session then sniffs it and checks its pixels, as for every host.
- **Why these names.** A Worker's fetch leaves from Cloudflare's edge onto the public internet. It has no route into a private network without a VPC or Tunnel binding, Cloudflare's own addresses answer 1024, and a bare IP answers 1003. What it can reach that a visitor can't is the service's own zone: a same-zone fetch to a Custom Domain is a subrequest that skips the zone's WAF rules (Cloudflare's Custom Domains docs). So the zone is refused by name. The IP-literal and private-name refusals keep the rules the same as the local fetcher's and refuse early, with words for the model, rather than leaving it to the platform's error pages.
- **Stored as any asset.** `Session.addImage` puts the bytes through the story's `putAsset`, which holds the key in the asset registry before R2 (`media-ops.ts`), and the record names it. So the share snapshot, the export, review's own pictures and the publishing consent all see a fetched picture as they see a local one: nothing in them changed.
- **The outside pictures' consent.** Publishing lists every picture the latest beat shows, with where it came from (`picturesOf`, the Share sheet's `Publishing.pictures`), and refuses without the author's word that they may publish them. A fetched picture is in that list with its address as `from`, and the test publishes one both ways.
- **Bounds, per person and per call.** Each fetch is admitted first against a new `picture` bucket in auth's `LIMITS`: 60 an hour per person, a failed fetch included, since it costs the same reach. That is several picture-heavy stories an hour, and bounds what one account can make the service download to about 480 MB an hour. An address refused by name costs nothing. In core, one call fetches at most 8 new pictures (`MAX_IMAGE_FETCHES`, every host), or none, so one call holds a story for a bounded time: about 80 s at worst hosted, and memory for one 8 MB body at a time. auth deploys before mcp (`deploy.ts`), so the new kind is known before it is asked for.
- **Words for the model, by host.** `Host.imageFiles` (local only) says the person can add a file. A failed fetch ends "What works here: the https address of a PNG, JPEG, GIF or WebP that opens without signing in", with the file command added only locally. The evaluator's "there is no picture" error names the address form (`PICTURE_BY_URL`, scene), and core adds the file command where `imageFiles` is set (`pictureError`). The Image description and the guide's PHOTOGRAPHS AND PICTURES say how a picture gets in: an https address everywhere, which is how one from another tool or the web comes in, and locally a file added with `vizmode image`. They also say a model can't pass a picture it was only shown, so it should use the picture's URL.

**Verified** (local, workerd under wrangler's test harness; not deployed):

- `mcp/test/pictures.test.ts`, against a web made in the Worker (`picture-test-web.ts`, the `test-web` fault) that logs every address it is asked for, with the network guard on and nothing refused by it:
  - A PNG reached by a redirect commits, listed in the readout, and is fetched once (a second beat showing it asks nothing).
  - The owner's viewer API serves it, so the story holds it. The share snapshot names its key and serves the fetched bytes at the revision address. The exported page carries them.
  - The Share sheet lists it, publishing without the pictures' word is refused, publishing with it succeeds, and review's pictures include it.
  - Refused, each line naming the address and what works here, and never reached when refused by name: SVG, a web page, 10,000 pixels wide, 9 MB, an endless body, 404, a timeout, a redirect loop, http, a redirect to http, a redirect to `mcp.vizmode.ai`, `vizmode.ai`, `mcp.vizmode.ai`, an IP, `localhost` and `metadata.google.internal`. A name the story doesn't hold is told without `vizmode image`.
  - The 61st fetch in an hour is refused for that person and not reached, and another person's allowance is untouched. Nine new pictures in one call fetch none.
- `host-local/test/images.test.ts`: the local words name the file command, the hosted words don't (the same session with `imageFiles: false`), and the per-call cap.
- `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,091 tests, 3,088 pass, 1 skipped, none failed. Two were cancelled at their timeout under the full run's load: `host-local`'s `cli.test.ts` delete and video export, the same flake as above, and the file passes alone (6 of 6). The e2e `share-view` (5) and `publish` (2) pass.

## Pictures from files, from data, and scene_picture (2026-12-10)

**Before:** an Image's `src` was a picture's name (`vizmode image <file>`, local only) or an https address. A picture another tool returned as image data, or a file on the person's computer that wasn't added by hand, couldn't get into a story.

**Why.** A picture must be able to come as a file URL locally and as base64 data. Code mode needs both, since there Claude's code passes image data from one tool to another without it entering the model's context.

**Built:**

- **`file:` addresses, local only.** `src: "file:///abs/path.png"` is read by the local server (`host-local/src/image-files.ts`, `FileImages`), never by the engine.
  - Only an absolute address is taken. `file:rex.png` and `file://rex.png` are refused before anything is read (core's `fileAddressProblem`), and the reader checks `path.isAbsolute` again after `fileURLToPath`.
  - It must be a regular file of at most 8 MB, asked of the path before it is opened, so a pipe or device is never opened. Its first 12 bytes must begin a PNG, JPEG, GIF or WebP (`imageSignature`) before the rest is read. The read stops at 8 MB whatever the file grew to. The session then checks it as it checks every picture.
  - It is stored under the file's name (`imageName`: "Rex Photo.png" is `rex-photo`), with `from` the path. The same file again is the same name. Changed, it is stored as `rex-photo-2`, so a beat that showed the first keeps showing it.
  - On the hosted service, which has no `Host.imageFiles`, a `file:` src is refused: "this server can't read your computer; give the picture's https address, or its data with scene_picture".
- **`data:` URLs, every host.** `data:image/png;base64,…` (also jpeg, gif, webp) is decoded and checked the same way, and stored as `picture-<10 hex of its SHA-256>` with `from` "data". Errors name it by its type, `data:image/png`, never its data. It is held to a call's 256 KB. Past that, the error says the data goes in with scene_picture.
- **The beat names the picture.** A `file:` or `data:` src is given in the beat as the name it is stored under (`renameSrcs`), before the beat is checked, and a note says so ("the picture … is stored as "rex-photo", and the beat names it so"). So no beat keeps a path on the person's computer or a picture's data. A check renames as a commit does, so `"checked": true` commits what the check showed.
- **`scene_picture`, every host.** Titled "Add a picture". Its input is `{name, image}`, where `image` is an MCP ImageContent object as another tool's result carries it (extra fields such as `annotations` are taken), or a `data:` URL. Its description says that in code mode a tool's image result goes straight in.
  - The name follows the same rule as `vizmode image --name`, now one function (`imageNameProblem`): letters, digits, dashes, dots and underscores, up to 64 characters. So no name can be taken for an address.
  - It answers with the name, the size and the type, and how to show it.
  - The same picture under its name again changes nothing. A different picture under a name no committed beat shows replaces it. Under a name a committed beat shows, it is refused: "b1 shows the picture "rex", so the name keeps that picture; give this one another name".
- **Larger arguments for scene_picture alone.** `MAX_PICTURE_ARGUMENTS` (core's `arguments.ts`) is the 8 MB picture limit in base64 plus 256 KB, about 10.9 MB. `boundArguments` gives it to scene_picture only. Every other tool keeps `MAX_ARGUMENTS`, 256 KB. Past it, scene_picture says a picture may be at most 8 MB.
  - Hosted, the Worker reads a request up to `MAX_PICTURE_BODY` (that plus 1 MB). It refuses anything over 1 MB that isn't a single scene_picture call, as before. The story's MCP handler is given the same `maxRequestBodySize`, past the SDK's 4 MB default.
  - Locally, the stdio transport's buffer is raised past the SDK's 10 MB.
- **Hosted bounds.** A new picture from data, in a beat or by scene_picture, is admitted against the same `picture` bucket as a fetch (`Host.admitPicture`, `story-ops.ts`'s `admitPicture`), 60 an hour per person. One already held costs nothing, nor does one refused before it is stored. The refusal now reads "60 pictures were added from outside VizMode in the last hour…". A picture from data is stored through `putAsset`, held in the asset registry first, as a fetched one is. So the share, the export, review and the outside pictures' consent take it unchanged; the consent lists it with `from` "data".
- **Words by host.** What works, in errors and guides:
  - locally: an https address, a `file:///` address, a small `data:` URL, or a name from scene_picture or `vizmode image`;
  - hosted: an https address, a small `data:` URL, or a name from scene_picture.
  - scene's `PICTURE_SRC` says the hosted list. It is the Image description's `src` and the end of the evaluator's "there is no picture" error. Core's `PICTURE_SRC_LOCAL` replaces it where `Host.imageFiles` is set (`pictureError`).
  - The figures guide's PHOTOGRAPHS AND PICTURES is `PICTURE_WAYS`, and `PICTURE_WAYS_LOCAL` adds the file line. `scene_guide` puts in the local form on the local server (`localGuide`).
- `Host.imageFiles` changed from a boolean to the reader (`ImageFileReader`); its presence is what "local" means to the words.

**Verified** (no network; nothing deployed):

- `host-local/test/picture-sources.test.ts`, with real PNGs:
  - A file URL is read, named `rex-photo`, `from` the path, and the beat and the exported bundle hold no path. The same file again is one picture; changed, it is `rex-photo-2`, and b1 still shows the first. A check takes the file as a commit does.
  - A text file, a text file named `.png`, an SVG and a web page are each refused with "it is not a PNG, JPEG, GIF or WebP", and no error holds their words. A 4 MB file that is no picture is read 12 bytes, and no further.
  - Refused in words: a missing file, a folder, `file:rex.png`, `file://rex.png`, and a file over 8 MB. On a host without files, a `file:` address is refused as the hosted service says it.
  - A data URL commits locally and hosted-like, is named by its digest with `from` "data", and leaves no data in the beat. Bad data is refused without being said back: a text type, text called PNG, no base64, and bad base64. A metered host admits each new one once.
  - scene_picture, over MCP in this process with `boundArguments`:
    - It takes an ImageContent object with `annotations`, and a data URL.
    - The same picture again is held, a shown name is refused, and an unshown one is replaced.
    - Bad names, a non-picture, a wrong type and an address are refused in words.
    - It carries 400 KB and a full 8 MB picture. A beat carrying the same 400 KB data is refused with the scene_picture pointer, and past its own cap scene_picture is refused.
    - On a metered host it is admitted once per new picture.
    - The figures guide and the Image signature list the local ways locally and the hosted ways hosted.
- `mcp/test/pictures.test.ts`, in workerd behind the network guard:
  - A scene_picture of an ImageContent and a beat's data URL commit, and the beat names the digest. A shown name is refused. Shared, the revision serves the bytes. The owner's Share sheet lists both with `from` "data", and publishing without the pictures' word is refused.
  - A `file:` src is refused with the hosted words. A 270 KB data URL in a check is refused with the scene_picture pointer, and the same picture by scene_picture stores and shows.
  - A 4.3 MB PNG, about 5.8 MB of base64, goes through scene_picture past the Worker's 1 MB and the SDK's 4 MB. A 1.5 MB scene_check is still refused unread.
  - 60 scene_picture calls in an hour are admitted, the 61st is refused, a fetch after it is refused and never reached, and a held picture still shows.
  - The earlier tests pass with the new words.
- `mcp/test/model-text.test.ts`: hosted and local still teach in the same words, except how a picture gets in. That one difference is now allowed and checked: each host says its own list. Both list `scene_picture`, and its texts fit the description budget.
- `core/test/images.test.ts`: data and file addresses are told from names, renamed in the beat alone (not in `library`), decoded by their type without being said back, and names follow the rule.
- `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,110 tests, 3,105 pass and 1 skipped. Three failures were fixed after the run and their files pass again:
  - `scene/test/image.test.ts` and `mcp/test/model-text.test.ts` still expected the old picture words.
  - `host-local`'s `cli.test.ts` delete and video export were cancelled at their timeout under the full run's load, the flake noted above. The file passes alone.
- The changed and flaky files rerun alone: 73 of 73 pass in node, 41 of 41 in workerd, and model-text 5 of 5. The e2e `host-local` app (27) and `mcp` share-view (5) pass.

## Pictures are stored with the story, by name, never by reference (2026-12-10)

**The rule:** a picture is never kept by reference; it is resolved and stored with the story. A story that points at the web changes when the address does, breaks when it goes, can show review one picture and visitors another, and sends every viewer's request to a stranger. Forks, exports and review all assume a story holds what it shows.

**Before:** a picture given by https address was fetched, checked and stored, but under its address as its name, and the beat kept the address as its `src`. A picture from a file or from data was already stored under a name, and the beat was rewritten to give it (`renameSrcs`). So a story read as if it pointed at the web, and the readout's "pictures" line listed addresses.

**Built** (core's `session.ts`, `#takeImages`):

- **An https picture is stored as a file's or data's is.** It is fetched, checked and stored under a name from its address's last segment (`fileImageName`: `.../Red%20Dot.png?size=large` is `red-dot`), with `from` the address (`#keepImage`). The beat is rewritten to give the name, with the note "the picture <url> is stored as "red-dot", and the beat names it so". `#keepImage` is not asked to admit it, since the hosted fetcher already counts each fetch against the hourly `picture` limit.
- **The same address again is the same picture, never fetched again.** Before fetching, a picture the story holds whose `from` is the address is that name (`#heldFrom`), and the beat is given it with the same note. A changed picture at the same address is not seen; to show it, the model names another address, or gives the data.
- **Stories that hold a picture under its address keep it as it is.** Their stored beats and entries are never rewritten, and draw as before. A new beat that gives such an address is given a name for the same bytes, from the same address, read from the story's store rather than fetched. The readout lists the name and leaves out the old entry once a name holds its picture. `#keepImage` never answers with a name that is an address.
- **Words.** The figures guide's PHOTOGRAPHS AND PICTURES and the Image description say it: however a picture is given, by address, by file (locally) or as data, the story stores the picture itself and names it; the beat comes back giving the name, a note says which, and the readout's "pictures" line lists the names. The guide adds that the same address again is never fetched again.
- **What publishing and review see** changes only in the name. The outside pictures' consent lists the picture as `to-dot` with `from` its address, where it listed the address twice.

**Why a name and not the address.** An address in a beat reads as a reference to somewhere else, and invites the model, a reader of the beat, or a later change to treat it as one. The bytes were already the story's own; now every part of the story says so.

**Verified** (local; nothing deployed):

- `host-local/test/images.test.ts`:
  - an https picture checked, then committed, is fetched once and stored as `red-dot` with `from` the address, its bytes in the store; the beat holds no address, and the readout lists `red-dot`; a later beat giving the address is given `red-dot` and fetches nothing;
  - a story holding a picture under its address (made with `addImage(url, …, url)`, as the old code did) keeps that entry unchanged; a beat giving the address is given `red`, with the same key and `from`, and nothing is fetched; the readout lists `red` alone.
- `mcp/test/pictures.test.ts`, in workerd:
  - the redirecting address is stored as `to-dot`; b1 gives `to-dot` and no address; a second beat giving the address is given the name and fetches nothing; the share snapshot, the export, the consent and review find it under `to-dot`;
  - a story's picture renamed in its storage to its address, with its beat giving the address, as stories once stored them, then evicted: its next beat giving the address is given `dot`, nothing is fetched, the old row is byte for byte as it was, the new one has the same key and `from`, the readout lists `dot`, and `scene_frame` still draws the old beat.
- `mcp/e2e/pictures.e2e.ts` (notebooks/viewer.md): the readout of a story with a picture from data and one by address lists `dot` and `picture-<digest>`, and its beat holds neither an address nor data.
- `pnpm build`, `check` and `lint` exit 0, with no warnings. `pnpm test`: 3,122 tests, 3,121 pass and 1 skipped, none failed. The e2e `mcp` pictures, share-view, sharing and publish pass, 11 of 11.

## Every submission resolves its pictures, and higher hourly limits (2026-12-10)

**Before:** a picture given by https address was fetched once. A later beat giving the same address got the name the story held, unfetched, so a picture changed at its address was never seen.

**Built:**

- **Every scene_check and scene_beat resolves the sources it gives** (core's `#takeImages`). Each https picture is fetched again and stored through `#keepImage`. The same bytes from the same address keep their name, and changed bytes become a new picture, while earlier beats keep theirs. `#keepImage` never returns an address as a name. A story's old entry stored under its address (`#heldUnder`) stands in only when the address no longer answers.
- **Limits raised.** A limit bounds abuse and cost, and must never stop ordinary work. Resolving on every submission makes pictures count far faster, so auth's `LIMITS` now allow per person each hour 600 pictures (was 60), 60,000 voice characters (was 24,000, now about 70 minutes of narration) and 30 publications (was 10). One call fetches or reads at most 16 pictures by address (`MAX_IMAGE_FETCHES`, was 8). Past that, the call takes none: "this call gives N pictures by address to fetch or read, and one call takes at most 16, so none was taken…". Hosted, one call can now hold a story for about 160 s at worst, 16 fetches against their 10 s deadline.
- **Voice, 5 requests at once** (core's `SPEECH_CONCURRENCY`, was 3), per local process and per hosted story's isolate. The ElevenLabs account is now on Pro, which allows 10 at once on Multilingual v2 and 20 on Flash and Turbo, per ElevenLabs' models page. Nothing yet holds all stories under the account's limit (#176).

**Verified** (local; nothing deployed):

- `host-local/test/images.test.ts`: a picture by URL is fetched on each check and beat, and the same bytes keep their name. Changed bytes at the address become `dot-2`, and b1 still shows `dot`. An old URL-named entry stands in only when the address answers 404, and a story without one is refused in words.
- `mcp/test/pictures.test.ts`, in workerd: the redirecting address is fetched on both submissions, and its share, export, consent and review are as before. The old URL-named story's next beat fetches `dot` again and takes the name `dot`, with the same key, and the old row stays unchanged. 17 pictures in one call take none. The two hourly-limit tests pre-fill the person's `picture` bucket (`LimitBucket`) to a few left, rather than making 600 calls.
- `series-publish` and `series-service` count to `LIMITS.publish.capacity` rather than ten.
- `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,124 tests, 3,121 pass and 1 skipped, none failed. Two were cancelled at their timeout under the full run's load: `host-local`'s `cli.test.ts` delete and video export, the flake noted above. The file passes alone, 6 of 6. The e2e `mcp` pictures passes in Chromium and WebKit.

## One gate on ElevenLabs for every story (2026-12-10, #176)

**Before:** each hosted story's isolate queued its own speech requests, at most `SPEECH_CONCURRENCY` (5) at once, and nothing held the stories together. Ten stories voicing at once could ask for 50 requests from an account allowed 10, and only ElevenLabs' 429s and our retries held them back.

**Built:** a `VoiceDomain`, one Durable Object for the whole service by name (`src/voice/`), holding one aspect, the gate (`src/gate/`).

- **Every try of every line takes a slot** before its ElevenLabs request and returns it after (core's `queuedSpeech` with a `SpeechGate`; `voice-client.ts`'s `voiceGate`). The per-story `SPEECH_CONCURRENCY` stays as a bound beneath it.
- **The limit is ElevenLabs' own.** The gate starts at `VIZMODE_VOICE_CONCURRENCY` (10, Pro's) and takes `maximum-concurrent-requests` from every answer and refusal. Requests ElevenLabs counts (`current-concurrent-requests`) beyond the most the gate had open meanwhile are someone else's on the same account, and are left room for for 30 s after they last show.
- **First come, first served.** A request waits in line by when its line first asked, kept across retries, so one refused and tried again keeps its place. A returned slot goes to the head of the line at once. One call waits up to 20 s and then asks again, so waiting never fails.
- **A 429 pauses every grant** for the Retry-After, or for half a second doubling to 8 s while refusals go on; an answer resets it. The refused request asks again in its place.
- **A slot not returned within a minute is taken back**, so a story evicted mid-request holds none.
- **In memory.** The gate needs nothing to outlive the requests it coordinates. A restarted object (a deploy) forgets its slots; their requests end within seconds and ElevenLabs' refusals cover the moment. It is off every read path.
- **A gate that can't be reached lets the request through ungated**, logged, rather than silencing the line: the story's own bound and ElevenLabs' 429s still hold.
- **The tests' voice passes the gate too**, so every hosted narration test exercises it.
- **Locally** there is one process and no gate. Its queue now honors the same headers: once ElevenLabs says the account's most, `SpeechQueue` runs no more than that at once (`learn`), whatever `VIZMODE_TTS_CONCURRENCY` asked. `current-concurrent-requests` isn't used locally: another process on the same key is still met by 429 and retry.

**Measured, local workerd** (`mcp/test/voice-gate.test.ts`, 500 uncontended slots through the stories' own client): an acquire, which a line waits on, takes **1.7 ms** on average (the first, which wakes the object, 50 ms); an acquire and a release, each awaited, 1.3 ms. The release isn't awaited on a line's path. In production the object lives in one place, so a story far from it adds a network round trip; not measured, since nothing was deployed.

**Verified** (local; nothing deployed): `mcp/test/voice-gate.test.ts`, in workerd, through a Worker bound to the VoiceDomain as stories are, with a fake ElevenLabs that answers with its concurrency headers:

- the configured 10 until an answer says 3; then five asking at once get three slots; an answer counting one more than the gate let through leaves room for it (allowed 2);
- first come, first served, a retried request ahead of two later ones, equal times in arrival order;
- a 429's Retry-After of 1 s waited out, then pauses doubling while refusals go on, and none after an answer;
- a slot never returned taken back after its time (400 ms here), and returning it late changes nothing;
- 12 stories of 5 lines against an account allowing 4: every line spoken, never more than 4 open; once learned, 20 stories of 5 lines with no refusal and exactly 4 open at most;
- `core/test/speech.test.ts`: ElevenLabs' answers and refusals carry the headers; the queue learns the account's most; each try holds and returns a slot, a retry asking with the same `since`.
- `mcp/test/census-counts.test.ts`: `review stats` shows the gate's row, "Voice gate 3 of 9 open (the account allows 10) · 2 waiting", and says when grants are paused after a refusal.
- **Deploy order** is unchanged, vizmode-auth then vizmode-mcp: only vizmode-mcp's own StoryDomains call the VoiceDomain, and vizmode-mcp's v4 migration makes it.
- `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,137 tests, 3,136 passed and 1 skipped, none failed or cancelled. The e2e `mcp` pictures (voiced by the tests' voice, through the gate) and credits pass, 3 of 3.

**Pause readouts, from feedback.** Two hosted reports (`review feedback`, 2026-12-09T04:05:27.784Z-fcbacd6d and 04:07:06.218Z-98942214) said "voice: paused … hourly limit" didn't tell the agent whether lines left with captions are voiced later. Every pause line now says what happens to them and when:

- the hourly limit's: "then are voiced on their own once it has room, in about 12 minutes; nothing needs sending again". That is true, since the story's alarm now voices them when a pause within the hour ends (usage-ops.ts's `HEAL_WITHIN_MS`, through narration-ops.ts), with nothing sent again;
- the person's own minutes: "then are voiced on their own when the story is next opened or played after the free 10 minutes refill on January 1 or more are bought". A story asks again 5 minutes after such a refusal (`RECHECK_MS`) rather than waiting for the month, so minutes bought voice the held lines on the next opening or play (core's `revoice`);
- the held lines' line: "once voice resumes, when the pause's own voice line says. Nothing needs to be sent or committed again."

Both reports were acknowledged (`review feedback ack`, which takes no note; this entry is the note). Their other points, nested keys and rebinding a component, are not taken up here. `mcp/test/usage-text.test.ts` holds the new lines, each within 320 characters.

## The credit name follows a changed handle on the Account page (2026-12-10)

**Seen:** after a new account's random handle was changed on the Account page, the credit name still showed the old random handle.

**It was the page.** The server already kept the credit following the handle: the studio stores null for "my handle" (`setCredit` stores null for a credit equal to the handle), `changeHandle` answers with that null, and `renameCredit` credits the person's submissions and their waiting changes by the new handle where they credited the old one exactly. A reload showed the new handle. But the Account page's handle row and credit row each kept their own copy of the account, taken as the page loaded (`HandleSetting`, `CreditSetting`). Saving a new handle updated the handle row's copy only. The credit row kept saying "<old handle> · your handle", and its Change field began from the old handle. **Saving that field then stored the old handle as a credit of the person's own**, which no longer followed: the page's stale state could become a real one.

**Built:**

- **One account for both rows** (`ProfileSettings`). The rows show the account it keeps, and each change answers with the account the server returns. The credit row derives what it shows from that account. Only a name being typed is the row's own, and opening the field starts it from the name shown then.
- **A handle change carries the studio along** (`StudioOps.followHandle`, from `AccountOps.changeHandle`, which `claimHandle` now tells the handle given up). A series' stories waiting in the queue under the daily review cap (`SeriesQueue`) are credited by the new handle where they credited the old one exactly, as `renameCredit` does for those submitted. They were missed before: copied as the series was published, they went to review later under the old handle, after the rename. A credit that is exactly the new handle becomes the default (null), as `setCredit` keeps it.
- **Credits saved before this, once** (studio migration 0008, `creditChecked`; `StudioOps.followCredit`). A credit stored before the fix that is exactly a handle the person holds or still holds for themselves (the 90-day hold, `Handles.previous`) is set back to the default the first time it is read: their Account page, a story's publish sheet, the series' publish sheet (`AccountOps.creditName`), or their next handle change. Any other credit is checked and stays, including one a single character different. A credit saved from now on is checked as it is saved, so a person who types a handle they gave up keeps it. Every handle anyone has held is still held: credits are 4 days old and holds last 90, so no former handle is missed.
- **Why on first read and not a one-time sweep.** The credit lives in each person's StudioDomain and their handles in the PublicDomain. A sweep would visit every studio from a maintainer script to compare the two, and still miss a credit saved between its run and the deploy. Checking once on first read compares the same two values at the moment the credit is used, in the one object that holds it, and costs one write for each affected studio.
- `SeriesPublishing.credit` now comes from `AccountOps.creditName`, the same answer as the story sheet's (`account.credit ?? account.handle`), so both sheets fill in the same name.

**Verified** (local; nothing deployed):

- `mcp/test/credit.test.ts`, over Node's SQLite: a new studio's credit follows every handle; a credit saved now stays even when it is a handle given up; a credit that becomes the handle is the default from then on; a credit stored before migration 0008 that is a held handle becomes the default once, and so does one that was the handle just given up; `Quiet-Otter-417`, `quiet otter 417` and `Ada` stay and are never checked again; a series queue's credits equal to the old handle follow, and others (`… and friends`) stay.
- `mcp/test/account.test.ts`, in workerd: a new account with its random handle publishes one story to the gallery, sends one to review, and publishes a series under the handle. After she changes the handle, the account's credit is null; the series sheet offers the new handle; the gallery card and all three of her stories (published, in review, sent with the series) credit the new handle; her public page never names the old one. A name of her own then stays through another handle change.
- `mcp/e2e/account.e2e.ts`, in Chromium: after the handle is saved, the credit row says "ada-draws · your handle" without a reload and never names the old handle; its Change field starts from `ada-draws`; it says the same after a reload. **Reproduced first:** with main's islands built into the site, the same e2e fails at that first check, the row still naming the handle she was given. `mcp/e2e/publish.e2e.ts`: a new account that changed its handle opens a story's publish sheet, and "Credit as" holds the new handle.
- The e2e `mcp` account (1 of 1), publish (3 of 3), series and series-owner (7 of 7) pass.
- `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,132 tests, 3,129 pass and 1 skipped, none failed. Two were cancelled at their timeout under the full run's load: `host-local`'s `cli.test.ts` delete and video export, the flake noted above. The file passes alone.

## Light posters a revision lacked (2026-12-10)

**Seen:** a phone in light mode showed some gallery posters light and some dark.

**Measured in production before:** the read model listed 65 published revisions and 4 shared snapshots (D1 `vizmode-reads`: `Publication` where `state = 'published'`, joined to `Share` for the page, and `Share` where `shared = 1`). Series covers have no posters of their own: every series card and page names its cover story's revision poster, so measuring the revisions covers them. Each revision's `/story/<page>/r/<rev>/poster.png` and `poster-light.png` were downloaded, scaled by `sips` to 32×18, and their RGB values averaged (0 to 255). 62 were right, with dark between 27 and 46 and light between 220 and 252. Seven served the dark picture at both addresses, all published:

| Story                        | Page                     | Dark | Light |
| ---------------------------- | ------------------------ | ---- | ----- |
| Folding a paper crane        | `It7MSPwBUksi7ox3w1bIcA` | 27   | 27    |
| How games make a sword slash | `aXxiAsZ0RC7GWc49-CofFw` | 30   | 30    |
| How a sewing machine works   | `ZIe-QG8gJEfBls2KnB2knw` | 31   | 31    |
| Soft scrambled eggs          | `Ie2mOIVOSoj981sQZBET0w` | 32   | 32    |
| How the 6502 works           | `xXQ02TDncl799Caepz0OdA` | 35   | 35    |
| How an owl makes a pellet    | `_mE4iPDtbC8FgWuk0fW8fA` | 39   | 39    |
| Anatomy of a cell            | `wXoU6gydDbaMqpvjMt3xbA` | 39   | 39    |

The home page's featured row had the same defect in two of its four. `packages/site/featured/RXqzvWv0ydUm-light.png` (the sewing machine) and `aORUaN8z22wx-light.png` (the eggs) were byte for byte their dark files, since `pnpm --filter @vizmode/site featured` had fetched the dark poster standing in. Vite gave each pair one `/_astro/` address. The row does pick by theme (`<source media="(prefers-color-scheme: light)">`). The other two are light (242 and 248).

**Cause.** These seven revisions were kept before posters were drawn light (light posters arrived 2026-12-06). `PublicationR2.serveSnapshot` answered `poster-light` with the dark poster where the revision had none, and the freeze's `keep` skipped a missing source without a word. Since 2026-12-09 (`558f59dc`, "Public assets cache well") the gallery names revision addresses, which `site-ops.ts` serves `public, max-age=31536000, immutable`, so the edge cache keeps them, and so do browsers, for a year.

**Built:**

- **The backfill, `review posters backfill (--dry-run | --yes)`** (`scripts/review-posters.ts`, routes in `review/review-posters.ts`, work in `poster/poster-backfill.ts`). `GET /review/posters` lists R2 under `publications/` and `shared/` and finds every kept revision (one with content, form or page; a snapshot with content) that lacks either look of poster. `POST /review/posters/draw` takes one revision a request. It reads the revision's own content (`PublicationR2.getContent`, `ShareR2.getContent`), draws each missing look in an engine isolate of the story's own, and keeps it under the revision. A revision with both is never touched, and the route checks that again itself. `review posters` alone lists them.
- **Drawn as the story's session draws it.** Core's `posterJob` (`review.ts`) places the moment the content names (`StoryContent.poster`), or the end of its last beat, through a new draw tile, `{ chapter, at, mode }` (`jobs.ts`). The engine places it with `Player.moment`, falling back to the beat's end for a word the beat no longer says, as the viewer's `atPoster` does. `drawPoster` puts the story's pictures in and rasterizes at `POSTER_WIDTH`. The workerd test compares the backfill's light poster with the one the session drew as the revision was kept: the same pixels.
- **A dark poster standing in is marked and never kept for good.** `serveSnapshot` (published), `site-ops.ts`'s shared branch (which answered 404 before) and `PosterR2.servePoster` (the owner's live poster) answer with `x-vizmode-poster-substituted: dark`. `site-ops.ts` serves it `no-cache` (a shared snapshot's `private, no-cache`) rather than immutable, 304s included. The site's `keptForGood` keeps only immutable parts, so the edge never stores it, and the browser asks again each time with the dark ETag. Once the light poster is drawn, that ETag no longer matches, and the light poster comes back as a 200.
- **The freeze never keeps a revision without a poster.** `PublicationR2.putSnapshot` answers the looks it could not copy. `freeze-ops.ts` draws each from the session (`PosterOps.drawLook`, `Session.posterFrame` as `refresh` draws) before the content makes the snapshot whole, and logs it. A revision kept whole already, as on a second submission of the same content, has a missing look drawn the same way. `ShareR2.put` takes the same drawing for a shared snapshot.
- **The featured script refuses a light poster that is the dark one standing in**, by the header or by equal bytes, and says to run the backfill first.
- **Browsers.** A browser that loaded one of the seven since 2026-12-09 keeps the dark picture, immutable, for a year. The edge's copies lapse on their own: production has no purge token, so a revision part lives `UNPURGED_SECONDS`, ten minutes, at the edge. The brief suggested a digest of the light poster in the gallery's `srcset` for exactly these. That would need a per-revision field mirrored into the read model and carried on every card type, for seven revisions. Chosen instead: `lightPoster` adds `?v=2` (`LIGHT_REVISION`, `site/src/poster.ts`) to every revision's light address. Each light visitor's browser fetches each light poster once more, about 70 small PNGs at most. The edge keys a revision's part without its query, so its copies are unchanged. `LIGHT_REVISION` changes only if light posters kept under revisions are ever drawn again.

**Verified** (local, workerd; not deployed):

- `mcp/test/posters.test.ts` (new, 3), in workerd with the built site and `VIZMODE_EDGE_CACHE` off, as production runs:
  - A published revision with its light poster deleted answers the dark bytes, marked, `no-cache`, and never `x-vizmode-cache: hit` in three asks. `review posters` lists it, a dry run draws nothing, and `--yes` draws it, leaving the dark poster's ETag unchanged. It is then served immutable and unmarked, is answered from the edge, and is bright (mean above 200; the dark one below 80). It is pixel for pixel the light poster the session drew. A second run leaves the revision alone.
  - The same for a shared snapshot: `private, no-cache` while the dark one stands in, `private, max-age=31536000, immutable` after.
  - With the story's own light poster deleted after it was drawn, publishing keeps a bright light poster under the revision, and the freeze's log line says it drew it.
- `edge-cache.test.ts` and the site's `contract.test.ts` expect `?v=2` on a revision's light address.

**Run in production** (the coordinator deployed `c98b296a`, 2026-12-10). `review posters` found 80 kept revisions in R2 (published, declined and superseded submissions, and shared snapshots). 73 had both posters. The 7 without a light poster were exactly the seven above, and no revision lacked a dark one. The dry run would draw all 7, and `--yes` drew them (46 to 186 KB each). Afterward: 80 have both, 0 lack one.

The edge still answered the dark stand-in for several minutes, `cf-cache-status: HIT`, immutable, with ages of 385 and 466 s. Those copies were stored between about 20:23 and 20:28 UTC, while the deploy rolled out, by a Worker still running the old code. They lapsed at `UNPURGED_SECONDS`, and the new code stores no stand-in. A deploy that changes how something is cached should expect ten minutes of the old answers at the edge without the purge token.

**Measured in production after**, at 20:41 UTC, the same way, with each light address as the gallery names it (`?v=2`): all 69 revisions in the read model are right. Dark posters measure 27 to 46 and light ones 220 to 252, and none is marked as a stand-in.

| Story                        | Dark | Light before | Light after |
| ---------------------------- | ---- | ------------ | ----------- |
| Folding a paper crane        | 27   | 27           | 250         |
| How games make a sword slash | 30   | 30           | 250         |
| How a sewing machine works   | 31   | 31           | 247         |
| Soft scrambled eggs          | 32   | 32           | 247         |
| How the 6502 works           | 35   | 35           | 243         |
| How an owl makes a pellet    | 39   | 39           | 239         |
| Anatomy of a cell            | 39   | 39           | 231         |

The featured row's posters were fetched again (`pnpm --filter @vizmode/site featured`). Only the two stand-ins changed: `RXqzvWv0ydUm-light.png` went from 31 to 247 and `aORUaN8z22wx-light.png` from 32 to 248. Featured light posters now measure 242 to 248 and dark ones 30 to 36. `site/test/featured.test.ts` now fails if a committed light poster is its dark one's bytes.

## Tool annotations and descriptions for the Connectors Directory (2026-12-10)

**Why:** mcp.vizmode.ai is being submitted to Anthropic's Connectors Directory. Its review criteria (claude.com/docs/connectors/building/review-criteria) ask every tool for `annotations.title` and the `readOnlyHint` or `destructiveHint` that applies, reject a tool that both reads and writes, and want each description to say what the tool does and when to use it, matching what it does. The portal flagged every tool. None had `annotations.title`, since the title was only at the top level. scene_beat, scene_export, scene_feedback, scene_new, scene_open, scene_picture, scene_series and scene_show declared no annotations, and scene_remove_beat and scene_reset had no `readOnlyHint`. The directory's checklist also refuses a description that tells Claude to call tools the user did not ask for, interferes with other tools, pulls instructions from elsewhere, or asks for behavior unrelated to the tool.

**Every tool now declares** `annotations.title` equal to its `title`, `readOnlyHint` true or false, `destructiveHint` wherever `readOnlyHint` is false, and `openWorldHint`. This holds on both hosts, for the model's tools and the view's own.

**The rule for destructive:** a tool is destructive when it can lose something the user cannot get back with the same tools. A destructive hint makes Claude ask before each call. A beat must never need that, and an edit the same tools undo is not destructive.

| Tool                                                           | readOnly | destructive | Other          | Why                                                                                                                                                                   |
| -------------------------------------------------------------- | -------- | ----------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| scene_beat                                                     | true     |             | openWorld true | Each beat can be replaced or taken back. It fetches pictures given by https address.                                                                                  |
| scene_check                                                    | true     |             | openWorld true | It stores nothing, and fetches the pictures a beat names to draw them.                                                                                                |
| scene_get, scene_frame, scene_film, scene_library, scene_guide | true     |             |                | They read and draw, and store nothing.                                                                                                                                |
| scene_show                                                     | true     |             |                | It opens a view of what is there. It stores where the reply's beats begin (`Session.showReply`), which is bookkeeping for the view and changes nothing the user made. |
| scene_series                                                   | true     |             |                | It lists and changes nothing (below).                                                                                                                                 |
| scene_series_change                                            | false    | false       |                | Every change it makes, it can undo: a title, description or order set again, a story added back.                                                                      |
| scene_open                                                     | true     |             | idempotent     | It moves the conversation onto another session and loses nothing. Opening the same one twice is the same.                                                             |
| scene_new                                                      | true     |             |                | The story it leaves is kept, and scene_open reopens it.                                                                                                               |
| scene_picture                                                  | true     |             |                | A name a committed beat shows keeps its picture, so nothing shown is lost.                                                                                            |
| scene_feedback                                                 | false    | false       |                | It adds a report. Its description differs by host (below).                                                                                                            |
| scene_export                                                   | true     |             | idempotent     | It writes a new file, never over one (a path must be new), and the same story exports the same.                                                                       |
| scene_remove_beat                                              | false    | true        |                | The beat taken back is gone, and no tool brings it back as it was.                                                                                                    |
| scene_reset                                                    | false    | true        |                | The scene, its components and the record of what the user did are gone.                                                                                               |
| Read sharing, Get the embed code, Open on the site             | true     |             |                | They read the story's sharing, and the site link is made at the person's click.                                                                                       |
| Turn link sharing on or off                                    | false    | true        | idempotent     | Stopping breaks every link and embed of the story at once, and turning it on again does not mend those already given out.                                             |
| Read the session, Read stored audio, Read fonts and MathJax    | true     |             |                | The view reads.                                                                                                                                                       |
| Report an interaction, Report diagnostics                      | false    | false       |                | The view adds an event or a log line.                                                                                                                                 |

Every other `openWorldHint` is false: only a beat's and a check's pictures reach outside VizMode.

**scene_series is split.** It listed the person's series and also renamed, described, reordered, added and removed in one tool, which the criteria reject. Now:

- **`scene_series`** (read-only): with nothing, the person's series; with `series`, that series' stories in order, with session names (`seriesRead`).
- **`scene_series_change`** (writes, not destructive): `title`, `description`, `order`, `add` and `remove` (`seriesChange`). It keeps the rule against changing or reordering a series unasked, and says that neither tool shares, publishes or sets a cover. A call that asks for no change is refused and pointed to scene_series, so the write tool never answers as a read.

The words and behavior are those of the one tool, divided. Both hosts register both, since both register `registerTools`.

**Descriptions say what a tool gives and when it helps, never an order to call.** Changed: the server's `instructions`, and the descriptions of scene_beat, scene_guide, scene_show, scene_get, scene_check, scene_frame, scene_film, scene_remove_beat, scene_library, scene_reset, scene_new, scene_picture, scene_open, scene_feedback and scene_export, and the beat's `story.series`. "Before your first beat in a conversation, read the manual, scene_guide…" became "the manual, scene_guide with no topic, which a first beat in a conversation is written from". scene_guide's "Start here" became "Returns the manual and its guides, how to write a VizMode scene: what a first beat in a conversation is written from". scene_get's "Call it at the start of every turn…" became "it is how a turn learns what the user did there since the last one". scene_show's "Call it once at the start of each reply…" became "one call, before the reply's first scene_beat, opens the view all of them play in". The facts are all kept. The manual and guides, which the tools return, and every error are unchanged, so the manual's WORKFLOW still says to start each turn with scene_get and to call scene_show. **scene_feedback says where a report goes, by host** (`ToolOptions.feedbackReach`, `feedbackPrimer`, `feedbackLine`). Locally a report stays in `~/.vizmode/feedback.jsonl` and reaches no one unless the user shares it, so the local description says so and keeps both uses: when the user asks to report on VizMode, or when something in VizMode blocks the work. Hosted, a report reaches the developers. A tool that sends something off the user's computer on its own initiative is what the directory's policy rules out (1(E), 2(D)), so the hosted description says only that it is for when the user asks to report something about VizMode. The manual's line follows the same option: locally "If VizMode cannot express what you need, or behaves wrongly, say so with scene_feedback…", hosted "When the user asks to report something about VizMode, scene_feedback sends it to VizMode's developers…". No guide mentions scene_feedback. Some errors still say "if it fails again, report it with scene_feedback" after a fault in VizMode (faults.ts, session.ts, tools.ts), on both hosts; errors were left as they are.

Not changed: scene_export's description, for the portal's suggestion to "reference the target API docs". That criterion is for tools that take freeform endpoints or queries, and scene_export takes neither.

- **To watch:** the imperatives were there because they worked. A model that skips the manual before a first beat, or never calls scene_show in Claude, would show it. The beat's own rejection names what is wrong, and scene_beat's answer asks for scene_show when a view is missing, so neither failure is silent.

**Made to hold:** `core/test/annotations.ts` decides every tool's hints (`TOOL_HINTS`) and checks a tools/list answer against them, and against the rules: `annotations.title` equal to the title, `readOnlyHint`, and `destructiveHint` on every tool that writes. A tool with no decided hints fails. `host-local/test/mcp.test.ts` lists through `vizmode serve` as Claude Code and as a client that shows views (scene_show and the view's tools too). `mcp/test/annotations.test.ts` lists from the Worker in workerd, signed in, both ways (the sharing tools too).

**Verified** (local; nothing deployed):

- tools/list read from the hosted server started locally (the workerd stack of `mcp/test/stack.ts`, signed in). As claude.ai it lists 26 tools, and as Claude Code 16, the model's tools with scene_series_change among them. Each tool's `annotations` are exactly the table above, with `title` equal to its title.
- `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,174 tests, 3,173 pass and 1 skipped, none failed. The hosted annotations, worker, clients and model-text tests and host-local's `mcp.test.ts` pass, 60 of 60. model-text checks each host's scene_feedback description and manual line, and that no guide mentions scene_feedback.
- The e2e: every `mcp/e2e/*.e2e.ts` (the series, series-owner and sharing ones among them) and `host-local/e2e/app.e2e.ts`, 85 of 85.

## scene_export says what each host makes (2026-12-10)

**Why:** the directory portal's last suggestion on scene_export, "Reference the target API docs", came from its free-text `path`. That criterion is for tools that take endpoints or queries, but looking at it found a real one, policy 2(B): hosted, scene_export advertised what it refuses. It offered `path`, which the hosted `exportStory` refused, and `format: "video"`, refused by `videoElsewhere`. It offered `width`, `fps` and `captions`, which only a video uses. And its description promised an MP4.

**Built:** what scene_export makes is a host's option, as `feedbackReach` is: `ToolOptions.exportKind`, with `exportPrimer(kind)` for the description.

- **Locally (`"files"`)** nothing changes: `format` html or video, `path`, `width`, `fps` and `captions`.
- **Hosted (`"page"`)** the tool takes nothing but the `session` every hosted tool takes. Its description says it makes the story as one standalone web page that plays with no server, and that the answer is a link the signed-in user downloads it from. It says a video is made on the story's own page on the site, where Share, then Video, makes and downloads the MP4, as `videoElsewhere` says. The sentence on when it is for, and the one on the title, stay.
- **An older client** that still sends `format` or `path` is answered in words, not with a schema's generic refusal. The hosted schema is an empty object that lets other keys through, so they reach the hosted `exportStory`, which keeps its refusals: a video is made on the site, and nothing is written to the user's computer. `"format": "html"` makes the page as before. `videoElsewhere`'s last sentence now says "scene_export makes one web page" rather than naming a format.
- No manual or guide line mentions exporting, so none changed.

**Verified:** `mcp/test/model-text.test.ts` checks each host's description and schema: hosted, `session` alone and no video, html or path; locally, the five options. It also checks that the two hosts' tools differ only there, in scene_feedback and in `session`. `mcp/test/exports.test.ts` exports with no arguments, gets the same answer for an older client's `"format": "html"`, and gets each refusal for `"format": "video"` and for a `path`.

## The unvoiced endpoint, `/unvoiced`, for the Connectors Directory (2026-12-10)

_Renamed `/sandbox` on 2026-12-11, with no alias, and made to fetch from no one but VizMode: see "The sandbox" below. What follows is as it was built._

**Why:** the Connectors Directory's policy 4(B)(b) excludes text-to-speech, and its compliance step asks the submitter to confirm "My MCP server does not use AI models to generate images, video, or audio." VizMode narrates with ElevenLabs. So the directory lists a version with narration off: that keeps VizMode where people look for connectors, with no exception to the policy, and leaves narration one step away. People who want narration add the full server as a custom connector, and the directory version's player says so, as ElevenLabs' own listing does.

**Built:** a second MCP endpoint on the same Worker, `https://mcp.vizmode.ai/unvoiced`. It has the same core, accounts, sign-in and stories. It is a host option, not a copy.

- **No speech is asked for, from anything it does.** A story is one Durable Object whichever endpoint reaches it, and its session is one in memory, so whether speech may be asked for belongs to the request, not to the story. The Worker marks a request to `/unvoiced` (`UNVOICED_HEADER`). The story runs it inside an AsyncLocalStorage (`story/story-unvoiced.ts`, workerd's `nodejs_als` flag). There, the story's host has `tts` null and no `meter` (`story-ops.ts`'s `hostOf`, as getters). Everything the request sets off sees the same, whether at once or later in its promises and timers:
  - a beat it commits or replaces asks for no speech;
  - a view it opens or plays voices nothing;
  - its readouts carry no voice line, and nothing is counted against voice minutes.
  - scene_new's `library` opens the new story through RPC (`carry`), which takes the mark too.
  - A request to the root, and the story's alarm, run outside the mark and voice as before. So a story begun here and opened later at the root, or on the site, is voiced there.
- **Narration a story already has still plays.** Lines keep their audio, and the view plays any line that has it (`hasVoice`). Playing existing audio makes none.
- **Core changes:**
  - `Session.#voiceLines` says nothing where `tts` is null.
  - `#tellVoice` tells nothing where there is no meter. A view of this endpoint never sends a full-endpoint view `voice: null`.
  - `Host.meter` may be undefined explicitly.
- **What the model reads** is chosen by the host, as `feedbackReach` and `exportKind` are: `ToolOptions.unvoiced`.
  - The instructions and `serverInfo` description drop "narrated" and say the narration is shown as captions (`SERVER_INSTRUCTIONS_UNVOICED`, `SERVER_INFO_UNVOICED`).
  - The descriptions of scene_beat, scene_guide and scene_film change (`*_PRIMER_UNVOICED`), and so does scene_export's (`exportPrimer("page", true)`, with no voice in the page or the video).
  - scene_beat's and scene_check's `story.pronounce` no longer speaks of a voice.
  - scene_check drops its "as the voice is sent" block, and scene_film's timing reads "timed as its captions play".
  - The manual and every guide are the root's, with each passage that promises a voice swapped by `unvoicedText` (core's `unvoiced.ts`), as `localGuide` swaps how a picture gets in. The swapped passages: "live, narrated, animated", "spoken aloud", "never spoken", `pronounce` and how code is read aloud, the paused-minutes line, the code guide's SAYING CODE, two sound-guide lines on dipping under speech, and the sources guide's "no hedge is spoken".
  - Captions stay. Nothing the model reads mentions the full version: no promotion through the model.
- **The indicator:** the endpoint serves its view's page with `<meta name="vizmode-unvoiced" content="1">` (mcp-ops.ts's `withSite`). The view reads it (shell.ts), and the player always shows the "Captions only" pill from the out-of-minutes design (`minutes.ts`'s `BarPill`, `barParts`), in the latest reply's view only, as the minutes pill is.
  - **The sheet:** its title is "Captions only". It says: "This version of VizMode plays stories with captions. To hear them narrated, add VizMode as a custom connector instead: it takes a minute." Its one button, "Add narration", asks the host (`ui/open-link`) to open `/mcp#narration` on the site, which the gate lets through as the site's own page.
  - **The dot:** it is the cue's color, as low's, not out's attention tone, since nothing has run out.
- **The site's /mcp page** gains `#narration`. It says the full VizMode with narration is the custom connector at `https://mcp.vizmode.ai`, gives the three steps in Claude, the first of which removes the directory version so the tools don't appear twice, and says it is the same account and stories either way.

**The OAuth resource:** `/unvoiced` is a protected resource of its own, `https://mcp.vizmode.ai/unvoiced`.

- **Its metadata** is served at `/.well-known/oauth-protected-resource/unvoiced` (RFC 9728, the resource's path after the well-known path). A request with no token is answered 401, with `resource_metadata` pointing there.
- **The Worker** has one `OAuthResourceServer` per endpoint (service.ts's `resourceServer(env, endpoint)`), and each checks tokens with vizmode-auth for its own resource.
- **vizmode-auth** declares both resources (`mcpResources`), with the root as `defaultResource` and `legacyGrantResource`, so a client that names none, and every grant from before, stays the root's. `canonicalResource` takes the origin, with or without its slash, or the origin and `/unvoiced` exactly.
- **Audiences:** a token's audience is the resource it was asked for, and the library compares audiences exactly, so each endpoint refuses the other's tokens.

**Verified:**

- **`mcp/test/unvoiced.test.ts`**, in workerd, with a speech service whose every use the network guard refuses and logs: a TTS that fails the test if called.
  - The metadata, the challenge, and both resources in the authorization server's metadata.
  - Tokens from each endpoint, accepted at their own and refused with `invalid_token` at the other.
  - A beat and its replacement at `/unvoiced`, the view's state (`speech: false`, no `voice`), a play, scene_get and scene_export there: no speech request, and no voice or minutes in the readout.
  - A story voiced at the root, from the recording, opened at `/unvoiced`, still has its narration to play.
  - The same beat at the root does reach ElevenLabs. Disabling the mark made the no-speech test fail.
- **`mcp/test/model-text.test.ts`** reads `/unvoiced` as claude.ai and checks:
  - its instructions and `serverInfo`;
  - every tool equal to the root's but for the descriptions above and `pronounce`;
  - every answer, manual and guides equal to `unvoicedText` of the root's;
  - nothing that matches narrated, spoken, aloud, ElevenLabs, voice minutes, voiced, the voice, said as or be said.
- **`core/test/unvoiced.test.ts`** holds every swapped passage to text the manual or a guide says, so a reword fails there.
- **`mcp/test/annotations.test.ts`** lists both endpoints' tools to Claude Code and to claude.ai.
- **`mcp/e2e/unvoiced.e2e.ts`** drives `/unvoiced` as claude.ai and mounts its view in Claude's host harness, in Chromium and WebKit, desktop and phone, light and dark. It checks the pill, the sheet, the one button opening `/mcp#narration`, and the root's view showing no pill, with axe clean.
- **The whole run** (local; nothing deployed): `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,197 tests, 3,196 pass and 1 skipped. The unvoiced, interface, voice-minutes and share-view e2e suites: 27 of 27. The production deploy's dry run bundles vizmode-mcp with `nodejs_als`.

## The hosted viewers' races, and numbered messages (#210, 2026-12-11)

#210 found three races in the local window (notebooks/viewer.md). Fixes 1 and 2 are in the shared viewer. Fix 3 numbered the messages only on host-local's channel. So the question was which of the three the hosted path has.

**The owner's page** (the site's player, or this Worker's `/s/:id` in development) uses the same `Connection` as the local window. It reads `/api/sessions/:id`: viewer-api.ts → StoryDomain.viewerState. Its socket is `/api/sessions/:id/live`: viewer-api.ts → StoryDomain.fetch → `ViewerOps.accept` → `acceptWebSocket`. The read and the socket are separate events to the story's object, and the object doesn't hold one off while the other runs. Input gates hold events back only while storage is awaited, and these paths await RPC:

- **The word that a voice is on its way, before its turn: possible.** Core's commit tells `speaking` as it claims the lines (session.ts, `#claim` after `beats.push`). It tells `beat` only after `await this.host.store.save(...)` and `await this.#seriesAfter(...)`. Here `save` awaits `MediaOps.hold` (story-ops.ts's `storeOf`), an RPC to the asset shard (media-ops.ts's `AssetClient.holdAssets`) whenever the record names a key the story doesn't hold yet, such as a new picture or speech cached from another story. And `#seriesAfter` RPCs to the series when the beat names one. A socket accepted in that gap hears the turn without the word.
- **A turn lost between the read and the socket: possible.** `viewerState` read the record from SQL and then awaited `#sessionOf` and `session.opened()`, which asks the usage meter by RPC. A commit, and its messages, could land between the read and the socket's accept. The shared viewer's fix 1 covers it.
- **A catch-up against live messages: possible.** It is the same split as locally: the state comes by one route and the messages by another. Fix 2 in the shared viewer covers the turn taken away. Undoing a newer word needs the numbers.
- **And the state contradicted itself.** `viewerState` took its beats from the record read first, and the lines on their way after the waits.

**Claude's in-chat views** (`McpSource`) don't listen: they look with `scene_view_state`, so no message can be missed or reordered. But that tool (core's tools.ts) read the lines on their way, then awaited the story's events, then sent the beats as they were by then. A beat committed in that wait was sent without its lines on their way, and the view played it at once, with captions. This is the same in a local MCP app. Now the beats and the lines on their way are read at one moment, after the last wait, and so is the stamp. host-local's `speaking.test.ts` holds `readEvents` and commits meanwhile: without the change the state's `speaking` is missing.

**The remedy here, as on host-local:**

- The viewer aspect numbers every message: viewer-ops.ts's `SocketChannel` and viewer-sql.ts's `ViewerSeq`, a new migration in `migrations/viewer`.
- The count is kept in the story's SQLite, not in memory: the object leaves memory with its sockets open, and a count started again at 1 would have a view drop every message as already held.
- `viewerState` reads the session's record, the lines on their way and the count at one moment, after its last wait (story-ops.ts's `viewerState` takes them from a function it calls then).

**The test** (`mcp/test/live-numbers.test.ts`, the test voice taking 1.5 s a line, behind the network guard):

- Messages are numbered one by one, on from the count the state held when it was read, and the word comes before its turn.
- A state read at any moment holds the beat with its line on its way until the audio is in. One read once all is told says the last message's number.
- After the object is evicted with its sockets hibernated, the next message is numbered on, for the socket kept and for a new one.

Without the numbering, the state has no count and the test fails at its first assertion. With a count kept in memory, the eviction would start it again.

## The sandbox, `/sandbox`, for the Connectors Directory (2026-12-11)

**Why:** the endpoint listed in Anthropic's Connectors Directory promises the directory that it calls no third-party API. `/unvoiced` kept ElevenLabs out, but its name said only that, and a beat there could still fetch a picture from any web address. So:

- **Rename `/unvoiced` to `/sandbox`,** everywhere. Nothing used `/unvoiced` and nothing had been submitted, so there is no alias: `/unvoiced`, its metadata and tokens for its resource are gone, and the path is unknown like any other. An earlier brief asked to keep it as an alias; that was withdrawn before any of it was built.
- **The sandbox fetches from no one but VizMode.** No ElevenLabs, as before, and no picture by address: a picture comes as data, stored as before.
- **Recorded narration plays there; nothing is ever voiced from it,** directly or indirectly.
- **Copy** says what the sandbox is: it never calls a third party, never generates speech, and plays narration already recorded with the full connector.

**Built:**

- **The rename.** `SANDBOX_PATH` (service.ts, and vizmode-auth's oauth-resource.ts), `sandboxResource`, the endpoint kinds `"full" | "sandbox"`, `SANDBOX_HEADER` (`x-vizmode-sandbox`), the view's `<meta name="vizmode-sandbox">`, the player's pill kind `"sandbox"`, and `src/sandbox/sandbox.ts` in place of `story/story-unvoiced.ts`. The metadata is at `/.well-known/oauth-protected-resource/sandbox`; the authorization server's `protected_resources` are the root and `/sandbox`. A browser at `/sandbox` goes to the site's /mcp, as at the root.
  - **Kept as `unvoiced`:** core's `ToolOptions.unvoiced`, `unvoicedText` and the `*_UNVOICED` texts. They name what the model is told (no voice), a host capability that any host could have, and not the endpoint; their comments now point at the sandbox. `unvoiced(record)`, `publishUnvoiced` and the session's `#unvoiced` are about lines without audio, which is another subject.
- **Tokens:** each endpoint is a resource of its own, as before. A token for the sandbox is refused at the root, and the root's at the sandbox. The sandbox is the same service, but a token granted to a directory client (one the person trusted for a version that never speaks or calls out) should not drive the voiced endpoint, and the converse would let a client with the root's grant appear to be the directory's.
- **The mark, now in the Worker too.** The Worker runs a sandbox request inside the AsyncLocalStorage mark (`asRequest`, around `mcp(...)`), so the Worker's own work for it (scene_new's lookups and copy) is marked as well as the story's. The story runs it in the mark from `SANDBOX_HEADER`, as before. In the mark, the story's host has no `tts`, no `meter` and now no `images` (story-ops.ts's `hostOf`, getters).
- **The structural guard** (`guardSandbox`, sandbox.ts). Installed once per isolate by the Worker's fetch and by every StoryDomain's constructor, it wraps the isolate's `fetch`: within the mark, a fetch to any origin but `VIZMODE_ORIGIN`, `VIZMODE_APP_ORIGIN` or `VIZMODE_ISSUER` is refused with an error and a logged line (`SANDBOX_REFUSED`); outside the mark nothing changes. It does not depend on a call site remembering to check. Bindings (R2, D1, KV, Durable Objects, service bindings, `ASSETS`) are not fetches to an origin and are untouched.
- **Pictures at the sandbox come as data.** With no `images`, core says so wherever pictures are explained (images.ts's `PictureReach`, `pictureReach(host)`):
  - a beat's https `src`: `the picture <url> cannot be fetched here: this server fetches nothing from the web, so send the picture as data instead. What works here: <PICTURE_SRC_DATA>`;
  - the manual and guides swap `PICTURE_SRC` for `PICTURE_SRC_DATA` and the figures guide's ways for `PICTURE_WAYS_DATA` (no https bullet), as `localGuide` already did for the local server's files; the evaluator's picture errors likewise (Session's `#plan`);
  - scene_picture's description is `PICTURE_PRIMER_DATA` (`ToolOptions.webPictures: false`): "This server fetches no web addresses: a picture comes in only as its data, here or as a data: URL in "src"."
  - A picture the story already holds under an address still stands in for it, from the story's own store.
- **Nothing voiced, even later.** How the mark keeps voice out was already right: with `tts` null, a commit claims no lines (`#claim`), asks for no speech (`#speak`), queues no retry (`voiceLater` follows only a failed request), says nothing of voice in readouts, and `revoice`, `narrate` and the export's `narrate()` do nothing. It never stripped audio: lines keep theirs, and the view plays any line that has it. One hole was found and closed: a sandbox commit marks the poster stale, which sets the story's alarm (`PosterOps.noteChange`). The alarm runs outside the mark, and if the object had been evicted it opened the session to draw the poster, and opening revoiced every line without audio, the sandbox's included. Now the object's own work opens the session quietly (`#sessionOf(context, true)`: the poster, the shared snapshot, the freeze, the share card): it is no one's play. Opening for a person or a call still revoices as before, and the alarm's `#voiceDue` still narrates, since it follows only a failed request at the root.
  - **Still captions after a lexicon or audience change:** a sandbox beat that changes `story.pronounce` or `story.audience` drops the audio of the lines it changes (the audio would say them otherwise), and they stay captioned until voiced at the root. That is the beat's meaning, not the mark's doing, and is unchanged.
- **No Stripe from a sandbox report.** A story reports its usage (a story made, a picture taken) to the person's object in vizmode-auth, which then started an auto top-up if one was due. With billing on and auto top-up on and the person already low, a sandbox beat's report could have charged a card. `PersonDomain.reportUsage` now starts a top-up only for a report that spends voice, which the sandbox's never do.
- **The player** shows the sandbox's "Captions only" pill only while the story has a line without audio (minutes.ts's `hasCaptionedLine`), not always: a story whose narration was all recorded at the root plays it, and the pill would have been false. Its sheet: "This version of VizMode makes no narration, so new lines play with captions. Narration recorded with the full VizMode still plays. To hear new lines narrated, add the full VizMode as a custom connector: it takes a minute." The pill's words and the button, "Add narration", are as they were.
- **The site's /mcp `#narration`:** "VizMode in Claude's connector directory is the sandbox. It never calls a service outside VizMode and never generates speech, so new lines play with captions. Narration already recorded with the full VizMode still plays." then "To hear new lines narrated, add the full VizMode as a custom connector, at this endpoint:". Step 1 reads "If you added the sandbox from the directory, remove it." "What connecting does" says the full VizMode sends the narration's words to ElevenLabs and the sandbox sends them nowhere. Looked at in Playwright's Chromium, desktop and phone, light and dark.

**Every fetch an MCP call at the sandbox can reach:**

| Where                                                                                                        | What                                                           | At the sandbox                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| story-ops.ts `ttsOf` → `ElevenLabs` (core), behind the gate DO                                               | `api.elevenlabs.io`                                            | never asked: `tts` is null in the mark; the guard would refuse it                                                                                                                                                                                    |
| picture-ops.ts `HostedImages.fetch` (a beat's https `src`)                                                   | any https address                                              | never asked: `images` is undefined in the mark, and the model is told to send data; the guard would refuse it                                                                                                                                        |
| service.ts, mcp-ops.ts, export-ops.ts, script-font-files.ts `env.ASSETS.fetch`                               | the Worker's static assets                                     | allowed: a binding                                                                                                                                                                                                                                   |
| scene_new `from` (fork-ops.ts)                                                                               | a vizmode.ai share or gallery link                             | allowed: never fetched. The link is parsed, and the story found in the read model (D1) and R2, and copied by RPC into the new story's object                                                                                                         |
| `env.AUTH` (token checks, admissions, site links), studio, story, PublicDomain, series, gate                 | other Workers and Durable Objects                              | allowed: service bindings and DO RPC                                                                                                                                                                                                                 |
| engine, compiler and rasterizer isolates (`LOADER`)                                                          | nothing                                                        | `globalOutbound: null`: no network at all                                                                                                                                                                                                            |
| PublicDomain's mirror (`purge-ops.ts`) after a share, an unshare or a listing change a sandbox call sets off | `api.cloudflare.com`, purging cache tags of VizMode's own zone | allowed, and outside the mark: it runs in the PublicDomain's object. It is the hosting provider's API for VizMode's own cache, carrying tags, no content of a person's. Named here so the owner can decide whether the directory's promise counts it |
| vizmode-auth `PersonDomain` auto top-up                                                                      | Stripe                                                         | no longer from a sandbox call: only a report that spends voice starts one                                                                                                                                                                            |

Not reached from an MCP call: sign-in with Google or GitHub, and a work account's discovery (vizmode-auth, at authorization); the review agent (Anthropic, on a gallery submission from the site); billing's checkout (the site).

**Verified** (local; nothing deployed or pushed):

- **`mcp/test/sandbox.test.ts`**, in workerd, with a speech service whose every use the network guard refuses and logs, and the test web for pictures. `refused` now counts the sandbox's refusals too, so every hosted suite that reaches the sandbox fails if it reached another origin.
  - The metadata, the 401's challenge, and both resources in the authorization server's metadata.
  - Tokens for each endpoint, accepted at their own and refused with `invalid_token` at the other.
  - A beat and its replacement at the sandbox, a view's state (`speech: false`, no `voice`, nothing `speaking`), a play, scene_get and scene_export: no speech asked for, nothing on its way, no audio a moment later. The same story exported at the root is voiced there: ElevenLabs is asked (and refused by the guard).
  - A story voiced at the root from the recording, opened at the sandbox, has every line's audio, and scene_view_asset serves the recording.
  - A beat at the sandbox with an https picture is refused with the words above and the test web is never asked; the same picture as a data: URL and through scene_picture is taken; the figures guide offers no address; the same beat at the root fetches it.
  - **The guard,** in a stack whose sandbox keeps the picture fetcher and uses the Worker's own fetch (test fault `sandbox-fetches`): the beat's fetch is refused by the sandbox's fetch in the story's object, before the tests' network guard, and the same beat at the root is stopped by the network guard instead.
- **`mcp/test/sandbox-fetch.test.ts`** (Node): the guard refuses other origins named as a string, a URL or a Request, and `http:` or a look-alike host of an own origin; lets the own origins through; holds for a fetch made later in a timer the mark set; and leaves fetch alone outside the mark.
- **`mcp/test/model-text.test.ts`:** every answer at the sandbox is the root's through `unvoicedText` and the picture swaps; scene_picture's description is `PICTURE_PRIMER_DATA`; nothing the sandbox says offers a picture by address or promises a voice.
- **`viewer/test/minutes.test.ts`:** the pill's sheet, and `hasCaptionedLine`. **`auth/test/resource.test.ts`:** `/sandbox` is named exactly.
- **`mcp/e2e/sandbox.e2e.ts`** (was `unvoiced.e2e.ts`): the pill, the sheet and its button in Claude's host harness, Chromium and WebKit, desktop and phone, light and dark, axe clean.
- **The whole run** (local; nothing deployed or pushed): `pnpm build`, `check` and `lint` exit 0. `pnpm test`: 3,540 tests, 3,538 pass and 1 skipped; the one failure was host-local's images.test.ts matching the old words "this server fetches no pictures", now updated, 13 of 13 alone. The hosted e2e: 65 tests, 64 pass; voice-minutes' "a grant standing in for a purchase" timed out waiting 5 s for a player's "Voicing" pill under the full run's load, and passed alone, 6 of 6. The app e2e: 30 of 30. The production deploy's dry run bundles all three Workers.

## Narration latency after the voice gate: no regression found (2026-12-10)

_Measured and written on 2026-12-10 on its own branch, and landed here on 2026-12-11, when a cleanup found it had never been merged._

**The report:** a story made that evening twice played a beat before its narration had arrived, which hadn't been seen before. The question was whether the new way VizMode reaches ElevenLabs had slowed voicing.

**What production recorded.** Workers Logs can't be read with wrangler's token (the observability query answers Forbidden), so the evidence is Cloudflare's GraphQL analytics, with Durable Object invocations by object at one-second resolution and their wall times, plus R2's `last_modified` on each line's audio, to the millisecond.

- **The stories.** No audio was stored between 10:00 and 18:17 PST. The person's two stories that evening ran on the code deployed at 16:36 PST, which includes the gate, voice minutes and `/unvoiced`. They were `20261211-021706-acdb144d` (18:17 to 18:23, 39 lines) and `20261211-023637-5a5cd3fe` (18:36 to 18:47, 42 lines), and they did not overlap. The stories ran in IAD and EWR, the VoiceDomain in IAD, the person's object in vizmode-auth in SJC, and the `vizmode-media` bucket is in WNAM.
- **The gate held no line.** The VoiceDomain had 162 invocations: an acquire and a release for each of the 81 lines, so every line was asked for once, with no 429 and no retry. Its longest invocation took 74 ms, and its median per minute was 3 to 15 ms. A request waiting for a slot would show its wait as wall time.
- **No line waited on minutes or on a view.** Every line's audio landed in its beat's batch, 2 to 5 s after that beat's lookups. None was held, paused or voiced later by an opening or a play.
- **Voicing time per beat.** This is measured from the second a beat's lines are looked up (the AssetDomain holds `#speak` makes) to each line's audio in R2:

  |                                | beats | lines | first line stored, mean | last line stored: median, mean, p90, max |
  | ------------------------------ | ----- | ----- | ----------------------- | ---------------------------------------- |
  | evening, with the gate         | 19    | 81    | 3.19 s                  | 3.59, 3.70, 4.16, 5.28 s                 |
  | 12-10 morning, before the gate | 33    | 116   | 2.52 s                  | 3.46, 3.48, 4.10, 6.54 s                 |
  | 12-09, before the gate         | 87    | 665   | 2.66 s                  | 3.41, 4.96, 6.89, 53.8 s                 |

  A beat waits for its last line, and that moved by 0.1 to 0.2 s, within the one-second resolution. The first line landing later is the concurrency change: at 3 at once (until 10:06), a beat's first lines came back before its fourth was asked for. At 5, they all come back together.

- **Where a beat's time goes, evening.** From lookup to gate acquire took 1.3 s on average, and 2 to 3 s in the slowest beats: an AssetDomain hold, an R2 read in WNAM from the East, and the admission at the person's object in SJC (vizmode-auth's invocations took 95 to 140 ms). From acquire to the last line stored took about 2.3 s, nearly constant: ElevenLabs, then a hold and two R2 writes, one after the other. The slowest beats were slow before ElevenLabs was asked.
- **ElevenLabs directly** (this computer, Elise on v4 Turbo, `stream/with-timestamps`): one 70-character line took 1.42 s, and five such lines at once took 1.39 to 1.52 s each. ElevenLabs is no slower with five open. The key on this computer is a Creator account, which answers `maximum-concurrent-requests: 5`, with `current-concurrent-requests` counting each request as it arrived (1 to 5). The service's key is a separate Pro account, whose header wasn't read. The gate's status after the evening said 10, but the object had restarted since, so that number tells nothing. 538 characters were spent, under $0.15.
- **The unvoiced mark doesn't leak onto the root.** All 81 lines asked at the root were voiced at their commit.

**What was seen.** The player waits at most `NARRATION_WAIT` (4 s) for a fresh beat's lines to have audio, showing "narration is on its way…". After that it plays the beat with captions. A beat's audio is stored 3.6 s after its lookups at the median, and after more than 4 s in 4 of the evening's 19 beats. After storing, the audio still has to reach the player. A player that starts the beat at its commit, as the site's live page does, therefore waits or plays it unvoiced about that often. That was as true before the gate as after: before it, the 90th percentile was 4.1 s, and on 12-09 it was 6.9 s. Claude's in-chat view starts later, after the answer and its rendering, so it shows this less.

**Not changed.** There was no regression to fix in the gate, the minutes check or `/unvoiced`. What would shorten a beat's voicing is the pre-existing path: the R2 bucket in WNAM while stories run in the East, the admission's trip to SJC, and the two R2 writes in sequence. Another option is for the player to wait on the server's state of the lines rather than a 4-second timer. These are design decisions, not fixes for this report.

## scene_open finds the person's own stories from any conversation (2026-12-11)

**The report:** other sessions can't open their private stories, even signed in to the same account.

**What was wrong.** The hosted service already let any conversation open any story in the person's studio, private ones included: the Worker routed a scene_open naming one of theirs (`s.has`, `switchTo`). Three things kept a model in another conversation from using it:

- scene_open took only the raw story name, so a pasted link was taken literally and matched nothing.
- Its description and its refusal pointed to names from "this conversation's" readouts, so a model in another conversation concluded it could not open the story.
- Nothing found a story by what the person calls it.

**What scene_open takes now, on every host** (core's `find-story.ts`):

- The story's session name.
- Any link to it: its page in every form (`/story/<page>`, with anything beneath it, `/shared/<page>`, `/embed/<page>`, `/gallery/<id>`), the owner's `/s/<id>` and `/mine/<id>`, and `/api/sessions/<id>/…`, with or without a query or fragment, with or without its scheme, with or without www. A local server takes `/s/<name>` on any port of this computer, since an earlier run may have had another.
- Words from its title. They match as the gallery's search does: case and accents never matter, common English words are dropped, a term matches any word it begins, and a plural matches its singular. Every term must match.
  - The title is searched first. A story's opening line stands in for a title it lacks. Only when no title matches are the description and opening searched too, so a title word is never crowded out by stories that merely mention it.
  - One match opens it.
  - Several open none and are listed: title, "changed 3 days ago", and the session name to pass. The latest to change comes first, at most 10, with a count of the rest.
  - None lists the person's 5 latest the same way, and points to scene_series for a story in a series.

A bare token is tried as a name first, then as words, so "gears" finds a title.

**Whose stories.** The hosted Worker answers scene_open before routing (`mcp/open-ops.ts`). It searches the person's own studio alone (`StudioDomain.findStories`, over the stories their list shows), and a page or gallery link is looked up in the read model (D1). Another person's private story is never acknowledged, since confirming that it exists already tells a stranger something its owner chose not to share:

- A name, link or title words that name another person's private story get the same answer as a name of nothing. The "none" text never repeats what was asked, so the answers are byte-identical, and both go through the same lookups: one D1 read for a page link, then the person's own latest.
- Another person's story that is shared by link or published may be acknowledged. A link to it is refused with a pointer to scene_new's `"from"`, which copies it.
- A deleted story of the person's keeps today's message (`deletedStory`).

The Worker tells the story it found by a header (`x-vizmode-opened`), which it always strips from the client's request first. The story's session then opens as itself, whatever the argument said. scene_open stays `readOnlyHint` and `idempotentHint`: opening changes nothing the user has.

**Wording.**

- The title is "Open one of your stories" (docs page too).
- The description:
  > Opens one of the user's own stories, made in this conversation or any other, with its turns and components, so this conversation continues it. Name it by its session name ("session: ..." heads every scene readout), by any link to it the user gives, or by words from its title; words that fit several of the user's stories open none and list them, each with the session name to pass. Opening changes nothing in the story. A restarted server starts empty: if this conversation used VizMode before, reopening its story continues that scene rather than starting over. Another person's story can't be opened; scene_new with "from" copies one they shared.
- Its argument says "The story: its session name, a link to it, or words from its title."
- The empty scene's hint names the same three.
- No scene_open refusal says "this conversation's".
- A story that opens says its title: `reopened: 3 turns of "Gears in a clock"`.
- The manual (primer.ts) is unchanged. It never stated the old rule; it says only to reopen rather than rebuild after a restart, which still holds.

**Tests.**

- `core/test/find-story.test.ts`: every link form, words against names, title and description tiers, case and accents, several and none, and the words for "when".
- `host-local/test/open.test.ts`: two server processes over one sessions folder, as two conversations. Covers name, viewer links at other ports with a query and fragment, accentless words, several, none (byte-identical for words, a missing name and a missing link), a vizmode.ai link pointed at scene_new, and the description.
- `mcp/test/open.test.ts`: in workerd, Ada's second conversation opens each of her private stories by name and by 12 link forms, and by title words. Several and none are listed. Bob gets byte-identical answers for Ada's name, `/s/`, `/mine/`, `/api/sessions/`, `/story/` (with a query and fragment), `/shared/`, `/embed/` and her titles' words as for a name or link of nothing. Once Ada shares a story, Bob's link to it points at scene_new, and the copy is made.
- `mcp/test/security.test.ts`: Bob's scene_open of Ada's name is the same as a name of nothing.
- The audit of every other path for the same leak is in `security.md`, under the same date.
- `mcp/test/worker.test.ts` and `clients.test.ts` follow: Eve's scene_open of Ada's name equals her answer for a name of nothing and holds nothing of Ada's, and a reopened story says its title.
- **The run** (local; nothing pushed or deployed): `pnpm build`, `check` and `lint` exit 0. One full `pnpm test` ran before the coordinator asked agents to stop full runs: 3,633 tests, 3,624 pass, 1 skipped and 8 fail. Seven of those failures were tests that still held the old wording (clients.test.ts's six cases and worker.test.ts's one), now updated: 39 of 39 alone. The eighth was host-local's engine-sandbox "stuck in native work" under load, and passed alone, 5 of 5. The touched and new files: 45 of 45. The hosted e2e for the paths changed, `site-security.e2e.ts` (the docs page and the private-story audit) and `interface.e2e.ts`, pass 24 of 24.

## One alarm, earliest wins: a view counted mid-alarm was put off to the day's end (2026-12-11, session `03a8833d`)

The Circuit gate failed one test of 3,667: `votes.test.ts`'s "a view counts once per browser a day" waited 15 s for two views and saw one. Alone the file passed, 10 of 10. The rank tick there is 300 ms, so 15 s is not load alone.

**The mechanism.** `PublicDomain.alarm` works out its next time in one transaction (views to count, the day's end for the digests, the next snapshot to delete), then awaits the reviews' sweep, the preparing check and the read model's mirror. Those awaits let requests in. A view recorded then calls `alarmBy`, and inside a running handler `getAlarm()` is null until something sets one (developers.cloudflare.com/durable-objects/api/alarms), so it sets the alarm a tick out. The handler then ended with a bare `setAlarm` at the time it had worked out before the view, up to 30 minutes out for the next snapshot deletion or midnight for the digests, and set it over the view's. That view stayed uncounted until something else woke the object. The same overwrite applied to every `alarmBy(now)` a mirror asks for while the alarm runs. Under the full suite's load the window is wide enough to hit.

**The fix: one helper, every path.** `packages/mcp/src/util/alarm.ts`'s `alarmBy(storage, at)` sets the alarm unless it is set sooner. Five hand-made copies of that check and seven bare `setAlarm` calls now all go through it:

- the public object's handler end (the bug);
- the studio's sweep, which an end-of-alarm drain had been covering;
- its close retries;
- the asset and usage retries, which set one only if none was set, so a story's usage retry waited behind a narration retry hours out;
- narration.

The poster was the one concern that meant to push the alarm later. It debounces 2 s after each change so a reply's beats draw once, and its bare `setAlarm` pushed the story's whole alarm, narration retries and due snapshots included, for as long as changes came. It now keeps its own time, `Poster.due` (migration `poster/0003-due.sql`), and asks for it with `alarmBy`. The handler draws only once `PosterOps.isDue` holds and counts `PosterOps.nextDue` among the next times. A failed drawing asks for no time again, as before: the next change, or a page asking, draws it.

**The test.** `view-alarm.test.ts` holds the public alarm 2 s once it has worked out its time (test fault `public-alarm-ms`) and records a second view while it is held. That view must be counted within 8 s.

Against the handler's old bare `setAlarm`, put back for one run, the test failed: "waited 8000 ms for 2 views; 1". Against the fix it passes. The poster's half has no test of its own: posters are mostly drawn on demand, and nothing outside the object observes its alarm time. The suites that draw posters and retry narration ran on it (below).

On the fix, the suites these paths touch passed 88 of 88: `view-alarm`, `votes`, `posters`, `worker`, `narration-retry`, `exports`, `account` (the close retries), `studio-pages` (the sweep), `series-queue`, `series-queue-review` and `census`. Check and lint pass.

## 2026-12-13: Microsoft 365 Copilot, made ready before anyone has tried it (coordinator)

**Why:** doctors, through the owner's sister in clinical trials, want to make patient explainers in Microsoft 365 Copilot: tailored to their practice, a library of their own, no patient information. They don't use coding agents. The owner will validate it in a tenant of their own; the steps, what to buy and what to capture are in `~/.vizmode/m365-copilot-validation.md` (outside the repo, since it's the owner's accounts).

**How Copilot reaches VizMode** (learn.microsoft.com, plugin-mcp-apps and build-mcp-plugins): through a declarative agent with an MCP plugin, made with the Agents Toolkit, signing in by "OAuth (with dynamic registration)" against our `/oauth/register`, with the redirect `https://teams.microsoft.com/api/platform/v1.0/oAuthRedirect` (and `https://vscode.dev/redirect` for the toolkit's tool fetch). Microsoft's DCR registers a confidential client; workers-oauth-provider accepts `client_secret_basic` and `client_secret_post`. Views render under `{hash}.widget-renderer.usercontent.microsoft`; our chunk and font files are readable from any origin.

**Its MCP Apps support differs from Claude's hosts** (Microsoft's table), and what was done:

- No `availableDisplayModes`, yet fullscreen on request: a host that lists no modes is offered fullscreen until it answers a request with another mode (`hostOffersFullscreen`, fullscreen.ts).
- Not documented to advertise the MCP Apps capability, but it sends the Apps SDK's `_meta["openai/userAgent"]` and `["openai/locale"]`: a request carrying them renders views (`appsSdkHost`, core tools.ts), and the log line says `apps-sdk "<user agent>"`. Not known: whether `tools/list` carries them too, without which `scene_show` isn't listed on the first list. The first real connection's log line settles it.
- Unchanged, and why: `_meta.ui.permissions` ignored (copying already falls back to the selection, then to a hint); `onhostcontextchanged` not sent (the view keeps the theme it opened with); plain links don't open in its frame (the view already routes every `target=_blank` click through `openLink`); the consent page's "Unverified app" (any declarative agent returns through teams.microsoft.com, so the page can't name who made one).

**Not known until it's tried:** whether audio plays in Copilot's widget sandbox; which surfaces render views (web, Teams, the desktop apps, phones); the client's name; whether a doctor's organization can use it without Copilot licenses (Microsoft lists MCP Apps among what Copilot Chat offers without one).

## 2026-12-13: Narrate on vizmode.ai, from the sandbox (coordinator)

**Asked:** ease the sandbox's missing narration with careful UX. A button in the captions panel takes the owner to the site with the Narrate choice already open, so a second, deliberate press narrates. Two steps, not one.

**How we read the directory's rules:**

- The compliance step asks the submitter to confirm "My MCP server does not use AI models to generate images, video, or audio", and policy 4(B)(b) excludes text-to-speech. Both are about what the MCP server does.
- The website narrating at a person's own press on our site is not the MCP server generating audio.
- Playing back narration that already exists generates nothing, and the sandbox has always done so.
- The reading is Anthropic's reviewer's to make. The owner's thread with mcp-review is where to describe this flow alongside playback.

**Built:**

- **The sandbox's captions popover:** its one button is now "Narrate on vizmode.ai" (was "Open on vizmode.ai"). It asks the service for the page opening on Narrate (`scene_view_site_link {"then": "narrate"}`): `/mine/<id>?narrate` for a personal account; for a work account, a sign-in link whose destination says so (vizmode-auth's `then: "narrate"`, refusing any other value).
- **The site:** `/mine/<id>` keeps `?narrate` through sign-in and the redirect. The story page passes it to the owner's player (`&narrate`).
- **The player:** it opens its captions popover by itself once it knows the person is the owner, through the same path as a press on the button, so on a phone the page opens its sheet. A visitor's player never opens it. Nothing is narrated until the owner presses "Narrate this story" there, with its cost shown.

**Checked:** unit tests at each layer (viewer's siteLinkOf, the service's tool, auth's destinations). sandbox.e2e: the button is there and opens `/mine/<id>?narrate`, and there is still no Narrate action in the sandbox. narration.e2e: arriving with `?narrate` opens the Narrate choice in every browser and setting, and nothing is spent until the press.

## 2026-12-13: The gallery's shelves revisited (coordinator)

**Asked:** whether the categories are the right organization, with every published story the owner's, so any may be moved in place.

**What the gallery held** (45 cards, read from `gallery.json`):

- Science 11, four of them medical: the knee alignment story, the TKA series, scoliosis, the heart;
- Computing 12;
- Food, home and craft 5;
- Language and writing 4, three of them book reports;
- Math 4;
- How things work 3;
- History 3, one of them the Nightly's news of December 6;
- News and society 2;
- People and minds 1;
- Music and art 0.

**Decided:**

- **"Health and medicine" (`health`) is the eleventh shelf.** Doctors make patient explainers, which is where the anatomy library and the Copilot work lead. A patient looks for "health", not "science". Medicine was already more than a third of Science.
- **Science is relabeled "Science and nature",** for the animals and the Earth left on it.
- **"Language and writing" is relabeled "Books and writing",** since book reports fill it.
- **Ids stay,** since stories and links carry them.
- **Considered and kept:**
  - Computing at 12, including four series, still reads as one subject.
  - Music and art, empty, stays in the list and is hidden by the gallery until a story lands there (GallerySearch shows only shelves with stories).

**The cause of the misfiled news story:** the model saw only the ids (`"world-and-society"`), in the primer and in the tool's schema, never the labels, so nothing told it that shelf holds the news. The tool's schema, always in the model's context, now shows each id with its label, as the reviewer's prompt already did. The primer keeps the bare ids: with the labels it ran 192 characters past its 45,000 budget.

**Moving published stories:** `review shelve <gallery id | series page> <category> (--dry-run | --yes)` (review-shelve.ts).

- A story moves as its owner would move it, submitted again under the license, credit and word on its pictures it last gave.
- A shelf is no part of what review approves (publication.ts's `submitted`), so a story the same as the gallery shows moves at once.
- One whose story changed since moves too, and its change waits in review, which the command reports.
- A series moves at once (updateSeries) and moves each of its published stories.

**The search index holds labels, not ids** (searchText), so a relabel left old words in it. The index now records the labels it was written with (publication migration 0009). When the object wakes with other labels, it writes its index again and marks those stories for the mirror, which writes the read model's index from them. That makes a relabel need no step of its own. The first wake after this deploy does it once for every published story.

## 2026-12-13: Docs that start with how to ask (coordinator)

**Why:** the docs page was technical and linked from the footer only. People don't know VizMode is simple, and may think they must describe the animation. So the docs lead with how to ask, with examples (more detail, series, new stories in one thread), since that is what a newcomer needs first; the technical part sits further down or on a small docs site. Docs joins the header nav, without drowning new users.

**Decided:**

- **A small docs site, not one long page.**
  - Each part answers one question, and the sidebar splits them under two headings. Using VizMode: Start here, What to ask for, Stories and series, Sharing and publishing, Narration. Reference: Connecting and sign-in, Tools, Your data, Troubleshooting.
  - A long page would put the tools between a new user and troubleshooting. A sidebar keeps the reference one click away and out of the way.
  - The list lives in `site/src/docs.ts`, which the sidebar, the next and previous links and a test read.
- **Start here teaches one thing: a question is enough.** Three prompts sit above the stories they lead to, taken from the home page's featured row with its committed posters, so no picture can break; the last is a series. Then a "you don't need to" list, follow-ups, and where it plays.
- **What to ask for** gives examples, as chat bubbles, for each thing a person can ask for. Every example is something the service does: the audience, controls and what the AI reads of them, changes and undo, new stories, reopening and copies, series, sources, pronunciation and reports.
- **Old `/docs#…` anchors** land on their new pages (OLD_ANCHORS, tested against the pages' ids).
- **Docs is in the header at every width,** beside Gallery.

**Fixed while moving the reference:** the page said the server lists 16 tools to the AI (it is 13, plus `scene_show` and ten player tools), it left out `scene_view_narrate`, and it said two tools in a list are marked destructive when none is. The counts are now taken from the page's lists.

**The static CSP's one line (same day).** The docs' E2E run (023b3c4b) found `/` served with no CSP. The static pages' inline script hashes were all in the `/*` rule's one CSP line. Each prerendered page adds a hash of its own, because Astro's loader for the header's Account server island carries a token for that page, so the line grew by about 55 characters a page. The eight docs pages took it to 2,184, and Cloudflare drops a `_headers` line past 2,000 without a word, leaving every static page with no policy. Production (1,697 characters) was never affected.

Now the hashes on more than one page, and the 404 page's (it is served at any path), stay in `/*`, and each page with a script of its own gets a rule for its path that sets its CSP whole (`! content-security-policy`, as `/stories/*` already did). The home page is the exception. Wrangler sorts a static assets' header rules by their paths' bytes before the asset server applies them in order (`orderHeaderRulesForAssetWorker`), whatever the file's order and despite the docs' "file order". `/` sorts before `/*`, so its own rule ran first and `/*` then added a second policy, which blocked the header's island. The local E2E caught this, and its hashes now go in `/*`. The longest line is now 1,104 characters whatever the page count. The file holds 27 rules of Cloudflare's 100; changelog pages add one each. `headersWithHashes` now fails the build past either limit, so the next limit reached stops a deploy rather than shipping an unguarded page.

## 2026-12-13: The docs' screenshots, drawn by a script (coordinator)

**Why:** the docs need more screenshots of the interface, made by a script so they can be drawn again when the interface changes, each in light and dark with the reader's theme shown, and each cropped to fit where it's used. Beyond the help, pictures that match the reader's theme and the current interface show the care that tells a reader the product is finished.

**What it is.** `pnpm --filter @vizmode/mcp docs-shots [name…]` (`packages/mcp/scripts/docs-shots.ts`, the shots in `docs-shots/shots.ts`) starts the hosted stack on this computer (`running()` in `e2e/minutes-stack.ts`), seeds it, and draws each shot dark and light into `packages/site/shots/` as `<name>.png` and `<name>-light.png`. A full run takes about three minutes. `--serve <file>` seeds once and keeps the stack up, writing what it seeded to the file, and `--against <file>` draws against it, which is how a shot is iterated in seconds. The site shows a shot with `<Shot name alt>` (`components/Shot.astro`, `src/shots.ts`), a `<picture>` whose light source follows `prefers-color-scheme`, as the posters do. `site/test/docs.test.ts` fails if a page shows a shot not drawn in both themes, a shot drawn is shown nowhere, the two themes differ in size, or a shot is wider than the column.

**Decisions.**

- **Real work, as a person has it.** The person (Sam Rivera, sam@example.com, a fake account in the stack) has copies of VizMode's own CC BY gallery stories, made as `scene_new` makes them from a gallery link, and one story of their own (sewing), its beats sent again from `fork.json` as their AI would. A story of their own is needed where a copy shows "Made from…": its menu and its Publish. The series is three lessons of "How VizMode works".
- **Production's settings.** Billing off, production's free minutes (read from auth's `wrangler.deploy.jsonc`), so the Account page shows what a new account sees.
- **Sharp at real size.** Drawn at twice the CSS pixel and shown at the CSS size, no wider than the 748 px docs column on a desktop, so the interface is the size it is on the reader's screen and never scaled down there.
- **At rest.** No focus ring, hover or caret; every animation finished, fonts and images loaded. The player is paused at a second named in the shot and checked (85 s in the heart, a moment with its caption up). The stack's address shows as vizmode.ai.
- **Cropped to what the paragraph is about**, with 16 px of the page around it: the player whole; My stories' heading and first rows, fading out at the bottom (`fade`) since the list goes on; the story's menu with its title; the series' list with Add stories; the Usage card; the approval page.
- **What opens over the player is shown alone**, on the page's own ground (Share, its link, Download, Publish). Cropped in place, the sheet showed slivers of the scene and the transport about its edges, and where it opened (above Share or below it) depended on the viewport and differed between the two themes' runs, so the two came out different sizes. Alone, the sheet is the subject, and the paragraphs around it name where it opens.
- **Framed or bare, decided on the page.** Judged in the built pages, in both themes, at a desktop's width and a phone's. A shot of part of a page (My stories, the story menu, the series, Usage) is framed: a 1 px line in `--vm-line` with the large radius, drawn as an inset outline so a fade takes it with the picture. Without the frame, its headings read as the docs' own. A shot of something with its own edge (the player, the four sheets, the approval card) is `bare`: no frame and centered, its margin of ground melting into the page. Framed, those showed a card inside an empty box. The grounds match to the pixel (20,20,20 dark and 245,245,243 light, sampled), and an alone shot's margin is widened to its shadow's reach, read from its computed `box-shadow` (the overlay shadow, `0 18px 48px`, reaches 66 px below). Its four corners are then the page's color, so no edge shows where a shadow was cut. A bare figure keeps less margin of its own, since its ground already spaces it.
- **A shot that changes something puts it back** (Create link is followed by Stop sharing), so every shot finds the story as the seed left it, in whatever order and theme they run.
- **The approval page** is auth's own `consentPage()` rendered for Claude on the web (`auth/e2e/consent-shot.ts`), since the stack can't fetch claude.ai's client metadata offline. Its fonts come from `auth/e2e/page-files.ts`, which `pages.e2e.ts` now shares.

**Cut.** The captions menu (in this player it is one switch, which the text says plainly) and the player out of minutes (it needs the narration e2e's staged voice).

**Found on the way.**

- `running()` didn't set `VIZMODE_APP_ORIGIN`, so the owner's player in the stack was refused its live socket (403). Production sets it; the stack now does too.
- In the 2026 protocol a beat names its story with `session`; a client that leaves it out starts a story per beat. The replay passes it on every beat.
- A click on the scrubber lands at the start of the turn under it, so `pausedAt` steps by seconds from there and checks where it landed.
- After a viewport resize under a forced scale, Chrome for Testing misplaces the pointer in the player's out-of-process frame: Pause was clicked and nothing happened. Sizing the viewport once, before the page loads, avoids it; the shots no longer resize.

## 2026-12-13: A press on the bar while the story loads was turned into Play (#239, coordinator)

**Symptom.** The E2E job failed on main's last four commits. Two of the failures were the static CSP, fixed in 5252b9e0. The other two had one symptom in two hosts: after a story was narrated, the owner pressed the captions button and the popover never opened. The cases were host-local's "with a voice" pass, in Chromium at its second setting, and mcp's "fully narrated" pass, in WebKit at desktop light. Both pass on this Mac. CI's screenshots (run 49210703266) showed the WebKit player still behind its Play gate, the view not yet ready.

**Cause.** While the view opens (`tr === null`), `viewer.ts` catches every click in the view and every Enter or Space anywhere, cancels it, and holds it as a press of Play for when the view is ready, so a press before the player is in is never dropped. It held presses on every control of the bar, not just Play. So a press on captions, sound, chapters, sources, Share or fullscreen while the story loaded was swallowed and turned into Play. A fast machine is ready before a test presses; CI's runner is not. In WebKit, a narrated story's audio keeps the view opening longer.

**Fix.** A click or Enter is held only where it asks the story to play: on the scene, on Play (now `.play-button`) or on the scrubber. One on the bar's other controls goes where it was meant, since each works through the store or the page and needs no ready view. Space is still held wherever it is pressed. It plays anywhere in the viewer, and `togglePlay` does nothing before the view is ready, so letting it through would drop it. The check is scoped to `.strip-host`, where the bar renders, because a scene may draw SVG with a `bar` class.

**Test.** `interface.e2e.ts`, "while the story loads, captions open from the bar and no press is held", in Chromium and WebKit (keys). It holds the view's fonts (`/viewer/lib/fonts-*.bin`, which the page fetches for its frame), so the bar is up but the view is still opening. It presses captions and checks that the popover opens, that the page says nothing is starting, and that the story, once in, waits on its Play. Holding `story.json` instead, as the held-press test does, holds the bar back too. Without the fix the test fails as CI did (the popover never opens); with it, it passes. The held-press test beside it still passes.

**Landed.** 5e73aedd (the fix) and 3c11c04b (the docs' shots) passed CI and E2E on GitHub and were deployed; production's smoke test passed. In the full local run before the push, seven tests failed under load and passed alone: three timing unit tests (census, exports, the review's daily cap), two app.e2e views that showed their Play gate instead of autoplaying, an axe pass, and the hosted narration suite's "out" (a 300 s timeout, 128 s alone). The system test's one failure was real: the fade's mask named `#000`, now `currentColor`, since a mask reads only alpha.

## 2026-12-14: The site on @astrojs/cloudflare 15, deployed by `cf`

The site moved from `@astrojs/cloudflare` 14.4.11 to 15.0.0, which runs `@cloudflare/vite-plugin` 2.0.3 and reads its Worker's config from `cloudflare.config.ts` (`cf/config`) instead of `wrangler.jsonc`. A `wrangler.jsonc` without a `cloudflare.config.ts` fails the build. vizmode-auth and vizmode-mcp stay on wrangler.

**What 15 changed, read from the installed packages.**

- The plugin writes a Build Output to `<project root>/.cloudflare/output/v1/`: `config.json` (it records the mode it was built in) and `workers/default/` (`worker.config.json`, `bundle/`, `assets/`). Its place can't be set, it is emptied at the start of every build, and Astro's `outDir` ends up unused.
- Wrangler 4.173 refuses `deploy`, `versions upload` and `preview` wherever a Build Output exists ("run `cf deploy` instead"). So a Wrangler deploy of the built output is not supported, and the site must deploy through `cf` (npm `cf` 1.1.0, Cloudflare's new CLI).
- `cf deploy --prebuilt` deploys an existing Build Output from the current directory, with no `cloudflare.config.ts` there. With `--mode production` it refuses a Build Output built in another mode. Its `--dry-run` needs no credentials, and reports the upload size and bindings as wrangler's does, on stderr.
- `cf` keeps a login of its own and never reads wrangler's. `CLOUDFLARE_ACCOUNT_ID` selects the account. It has no `--var` and no `--keep-vars`, and uploads the bundle's source maps when there are any.
- Wrangler's `env` sections are gone; modes replace them. A build is in Vite's `production` mode unless it names another; `astro dev` is in `development`.
- The adapter adds the `ASSETS` binding and nothing else here: no SESSION KV (`session: false`) and no IMAGES (`imageService: "compile"`).
- The plugin still reads `.dev.vars` (and `.dev.vars.<mode>`) for `astro dev` and `astro preview` only. The Build Output carries none of it.
- Both dev-registry variables are still read, `CLOUDFLARE_DEV_REGISTRY_PATH` and `WRANGLER_REGISTRY_PATH`, so the site README's local stack holds.

**Decisions.**

- **Two modes, production the default.** `cloudflare.config.ts` gives `development` (local: the fixtures, localhost's origins) and `production` (vizmode.ai's), and throws for any other mode. `cf migrate --dry-run` advised renaming the `production` env, since it collides with Vite's default mode. I kept the name on purpose: a build or deploy that names no mode gets production's config, never local development's under the production Worker's name. `pnpm build` builds with `--mode development`. A build in `production` that names no folder of its own (`VIZMODE_SITE_BUILD`) is refused before anything is written (`astro.config.ts`'s `productionBuildsElsewhere`, `build-dir.ts`'s `modeProblem`). That replaces the old `CLOUDFLARE_ENV` refusal. `pnpm run build:production` is the deploy's build.
- **The deploy is `cf deploy --prebuilt`.** It is the one deploy the adapter supports. Everything else stays as it was: one command, a clean pushed HEAD, `ci.yml` passed, the dry run in CI. The deploy builds the site for production in its own temporary folder. Because the plugin always writes under the package, the deploy keeps the checkout's `.cloudflare/output` aside in `.cloudflare/output-kept` (in the checkout, so it outlives the temporary folder however the deploy ends). It then moves its own Build Output into `<folder>/site/.cloudflare/output` and puts the checkout's back, on exit too. A keep left by a killed run is put back first by the next (`checkout-builds.ts`'s `keepFolder`). Then `cf deploy --prebuilt --mode production` runs there: `--dry-run` in a dry run, and for real with `--no-provision` and `CLOUDFLARE_ACCOUNT_ID` set to wrangler's account. `--force` is never passed, so a traffic split or a remote change still makes `cf` ask.
- **One account.** When wrangler is logged in, the deploy reads its account (`wrangler whoami --json`; `CLOUDFLARE_ACCOUNT_ID` names one when the login reaches several) and asks `cf accounts list` whether cf reaches it. A cf that is signed out, or signed in elsewhere, blocks the deploy with the command to fix it. That keeps `cf` from deploying to an account of its own choosing.
- **The edge cache is a var of the build.** `cf deploy` takes no `--var`, so the deploy reads the account before the site's build. It builds with `VIZMODE_DEPLOY_EDGE_CACHE=on` where vizmode-mcp has `CLOUDFLARE_PURGE_TOKEN`, and `cloudflare.config.ts` reads that in `production` only. As committed it stays `off`, and `production.ts` still checks that.
- **Production's config stays source.** `production.ts` reads the site's two modes through `@cloudflare/config`'s own `loadAndParseConfig` and `convertToWranglerConfig`, so the same checks apply in wrangler's shape. The conversion gave the old `wrangler.jsonc` env exactly. Nothing is generated. `src/env.ts` stays the hand-typed Env. The plugin's `.cloudflare/types/` is ignored with the rest of `.cloudflare/`.
- **What is uploaded is checked.** After the build, the deploy reads the Build Output's `worker.config.json` and refuses it unless it was built in `production` and matches `cloudflare.config.ts` (with the edge cache it chose), the `ASSETS` binding aside (`builtSiteProblems`). The plan prints from the Build Output.
- **Source maps.** 15's build made none, where 14's did and wrangler uploaded them (`upload_source_maps`). `astro.config.ts` turns them on for the `ssr` environment, and `cf` uploads them.
- **The tests run the Build Output.** Wrangler's test harness reads only wrangler configs, so `test/stack.ts`'s `builtSiteWorker` gives it the Build Output's config converted to wrangler's, with `main` set to `bundle/entry.mjs`, `no_bundle`, the ESModule rule, `assets` set to the assets folder, and the test's vars over the config's. The stack refuses a Build Output that is not `development`'s. The 18 hosted e2e suites take the same helper. Their `siteConfig` path to the built `wrangler.json` is gone.
- The checkout's digest (#212) now covers `packages/site/.cloudflare/output` in place of the old `.wrangler/deploy` pointer, which the new plugin no longer writes.

**The build compared.** Production builds of the same commit, 14 (`dist/`) against 15 (the Build Output):

- **Static assets:** 816 files against 815. The one gone is `.assetsignore`, which 14 wrote to keep its `wrangler.json` and `.dev.vars` out of the assets. Same names otherwise, but for the player's digest folder (`/viewer/<digest>/frame.html`), which every build stamps anew. 24 files differ in bytes: 22 prerendered pages, `_headers` and `chunks.json`. The differences are the player's digest, the server islands' encrypted props and random ids, the CSP hashes that follow those inline scripts, and `chunks.json`'s date, all of which differ between any two builds. The same 23 prerendered pages.
- **The server:** `entry.mjs`, `virtual_astro_middleware.mjs` and `chunks/`, 98 modules and 93 source maps in both. 3,547,717 bytes of JavaScript against 3,548,192: the adapter's own path in its module names, and chunk hashes.
- **Bindings,** from wrangler's dry run of 14 and cf's of 15, the same: `AUTH` (vizmode-auth#AuthRpc), `VIEWER` (vizmode-mcp#ViewerRpc), `STORIES` (vizmode-mcp#SiteRpc), each with props `{caller: "vizmode"}`, `PAGE_LIMIT` (600/60 s, namespace 3001), `ASSETS`, and the five vars at production's values, the edge cache `off`. The custom domain `vizmode.ai`, `workers.dev` and previews off, observability at 100% with query strings redacted and invocation logs on: all the same.
- **Upload:** 3,464.57 KiB (818.38 KiB gzipped) by wrangler against 3,465.03 KiB (819.35 KiB) by cf.
- 14's `wrangler.json` also carried `no_bundle`, `rules` and `jsx` settings for wrangler. The Build Output's `manifest` (main module `entry.mjs`, its module list) does that job.

**Verified on this Mac, without a browser.** Each passed:

- the site's builds for development (`pnpm build`) and production (a folder of its own);
- the refusal of a production build into the checkout;
- `astro preview` of the local build, probed with curl: `/` and `/privacy` 200, `/api/explainers` 401 JSON, the CSP and cache headers present;
- the site's `build-dir` tests;
- `packages/mcp/test`'s `production`, `checkout-builds`, `edge-cache`, `model-text` and `posters` tests (the last three start the site from its Build Output);
- `pnpm check` and `pnpm lint`;
- `deploy:production --dry-run`. It read the account and bundled all three Workers (the site through `cf deploy --prebuilt --dry-run`), and left the checkout's Build Output in `development`, as `pnpm build` left it. On this Mac it blocks a real deploy, rightly: cf is not signed in here.

**Not verified.**

- A real `cf deploy`. The first one should be watched. It may ask about remote changes, since the Worker was last deployed by wrangler.
- `cf`'s sign-in on the owner's machine.
- That `cf` drops a var set by hand in the dashboard, as wrangler without `--keep-vars` did. I read that in its code; no deploy has shown it.
- The e2e suites, which run on GitHub.

## 2026-12-14: cf's login, a profile of its own

`cf auth login` signs in `cf`'s default profile, which every folder on the computer uses; the owner has several Cloudflare accounts. The deploy now names a profile, `vizmode` (or `CLOUDFLARE_AUTH_PROFILE`'s), in every `cf` call that signs in: the account check and the real deploy. A profile bound to the checkout with `cf auth activate` would not do alone, since the deploy runs `cf` in a build folder outside the checkout. The account is still the one wrangler deploys to (`CLOUDFLARE_ACCOUNT_ID`), and a Build Output recorded for another fails before any request. `cf auth create vizmode` creates the profile or signs it in again (cf 1.1.0's own help). The dry run (`cf deploy --prebuilt --dry-run`) needs no login and names no profile, so CI's dry run is unchanged.

Held until now because `cf` is in beta and needs a login of its own; the owner chose to sign it in, so the move lands.

### 2026-12-14, later: cf's sign-in check read the site's config

The first deploy through `cf` stopped before uploading anything, saying the `vizmode` profile was not signed in, though it was, and listed wrangler's one account when asked directly. The deploy asked `cf accounts list` in the site's folder, where `cf` loads `cloudflare.config.ts` even for an API command, and that config refuses to load without a mode. The deploy read every failure as "not signed in". The dry run before the profile existed showed the same message, which I took for the expected one. The check now asks from the repository's root, which holds no project (a first fix asked from the system's temporary folder, which the temp-folder rule rightly refused in CI), and when `cf` can't list the profile's accounts, the blocker quotes what `cf` said.

### 2026-12-14, late: the brand kit rendered by one script, with resvg

The brand kit is drawn with resvg, as story frames are, and only actual browser screenshots come from a browser: a script's render is reproducible from the SVG masters, so the kit is drawn again whenever a master changes. `packages/mcp/scripts/brand.ts` (`pnpm --filter @vizmode/mcp brand`) now renders all 101 made files in `brand/kit/` from the SVG masters in `brand/kit/svg/`, and removes any file there it doesn't make. Variants come by rule: light restated with the `onLight` colors, square tiles with the ground run to the edges, on-ground files with one disc of clear space, white mono. The 16 and 32 px pixel drawings moved into `kit/svg/` as `vizmode-icon-dark-{16,32}.svg`. The social card is drawn there with outlined type (`Typeface`, as the story cards are) around a real player frame from `docs/images/player.png`. `test/brand.test.ts` holds the kit to the plan by size, not by bytes (resvg's last bits can differ between machines, #168). It also checks each upload file against its place's limits, that the GitHub OAuth logo's corners and edges are transparent, that the ICO holds 16, 32 and 48 px PNGs, and that each light master is its dark one restated.

What the run found: 81 of the 101 files came out byte-identical to the committed ones, so those were already resvg renders. The 20 that changed were wrong:

- the 18 on-ground symbols and lockups had no clear space, and at 512 px showed a small ground box floating in a transparent strip, against the kit's own README;
- the social card was a Chrome screenshot of `brand/applications/social-card.html`, now drawn with the same layout;
- `favicon.ico` lacked the 48 px tile its README listed.

`brand/mark/`'s lockup, stacked, symbol and wordmark SVGs and `brand/icons/` were byte-for-byte copies of the kit's masters, so they are gone. The card code, the engine's lockup import and the brand page now name `brand/kit/svg/vizmode-lockup-dark.svg`, which is identical, so nothing drawn changes. Only the two page mocks, `landing-hero.png` and `player.png`, remain screenshots, since they show pages.

## 2026-12-14: scene_share, sharing by link from the AI

**The decision** (PLAN.md, "Sharing is a tool the model may call when the person asks"). A tool's existence is not authorization to use it: the person's client decides whether the model may call it, asking before each call or turning it off, as with any tool that acts on the world. Withholding the tool protects no one the client's permissions don't already protect, and it rules out workflows that need it, such as an AI making an explainer for each page of a docs site and embedding it at the top of the page. This replaces the 2026-12-08 rule that sharing was only ever the person's action in Share. Publishing to the gallery stays the person's, on the site, where review approves it.

**What it does.** `scene_share`, hosted only, does what the view's Share popover does and no more:

- it reads a story's sharing;
- with `shared`, it turns the story's link on or off;
- it answers with the link, whether the story is shared or in the gallery, the account's kind where it matters, and, while the story is shared or published, the embed code.

The story is the one the call's `session` names, as for every hosted tool: the Worker routes the call to that story only if it is the person's. With `series` (a title or id, found by the series keeper as scene_series finds one), it does the same for a series, since the site shares a series by link too (site-series.ts's `shareSeries`, the series sheet's Create link). A series has no embed. Sharing one shares none of its stories, as on the site, so the answer names by session the stories people with the link won't see, and says scene_share shares each if the user asks. The site's "Share them too" is that, one story at a time.

**One path.** The checks moved out of `share-tools.ts` into `mcp/sharing-ops.ts`:

- `ownStory`, the person's studio asked again;
- `storyLink`;
- `setStorySharing`, which refuses a story with no beats, then calls `SiteOps.shareStory` or the PublicDomain's `unshare`, which refuses another studio's row;
- `embedOf`.

The popover's tools and `scene_share`'s host side (`sharerOf`, core's `Sharer`) both call these, so who may change what is decided in one place. A series goes through `SiteSeries.ownSeries`/`shareSeries`, the site's own operations. The model's words live in core: `SHARE_PRIMER` and the answers and refusals in `sharing.ts`. Each refusal names the argument and what to do: no beats yet; not one of the user's stories; no series of that name, with scene_series to list them.

**Annotations:** read-only false, destructive false, idempotent, open-world. Sharing again restores the same link and every embed, so by the repo's definition (core/test/annotations.ts) nothing is lost. Open-world, since it changes who beyond the user can see their work.

- The view's `scene_view_set_sharing` is marked destructive for the same action ("stopping breaks every link and embed at once"). The two now disagree on one action. I kept the view's as it was, since it is the person's own click, and the docs' tools page still calls it the one destructive tool.

**At review: one rule for one action.** The view's tool now agrees: not destructive, by the rule above (a tool is destructive when it can lose what the same tools can't bring back), since sharing again restores the same link and every embed. Whose click it is doesn't change what the action can lose. The docs' tools page no longer calls it destructive; `core/test/annotations.ts` holds both.

**Hosted only, in as few words as possible.** The local server has no links, so it has no `sharer` and lists no tool, as it gives no series link. Only where the tool exists:

- the manual's series line ends "publishing is the user's, on VizMode's site." in place of "sharing and publishing are the user's, where they share their stories." (`seriesReach`);
- scene_series_change says scene_share shares a series when asked (`seriesChangePrimer`);
- the page export no longer claims "share" requests, which now mean a link.

The model-text parity test allows exactly these differences. The view-sharing test still holds the popover's tools invisible to the model.

**Docs and changelog.**

- The tools page lists scene_share under the tools that change what you have.
- The sharing page says you can ask your AI to share by link, that it never does so on its own or publishes, and that the embed code makes the docs-site workflow possible.
- The changelog entry "Share from the AI" reuses the drawn `share-link` shot (docs-shots, both themes): the story's Share with its link on, which is what the tool turns on. A shot of its own, say an embed at the top of a docs page, would need a docs-shots run, which drives a browser, and none could run on the machine this was built on.

## 2026-12-15: annotations mean what the spec defines

The spec (2025-06-18 schema, unchanged since) defines `destructiveHint` as "may perform destructive updates", false meaning "only additive updates", and `openWorldHint` as "may interact with an 'open world' of external entities", its example a web search, open, against a memory tool, closed. No hint concerns disclosure.

- **Destructive:** read by its word, loss. Read as "anything not purely additive", it would mark replacing a beat or reordering a series, and clients would ask before nearly every call. The repo's rule stands: destructive when it can lose what the same tools can't bring back. Stopping a link loses nothing, since sharing again restores the same link and every embed, so neither sharing tool is destructive.
- **Open world:** a hint stretched to a meaning the spec doesn't give it misleads every client that reads it by the spec. Neither sharing tool interacts with anything outside VizMode; each changes a setting in its own store. So both are closed-world. `scene_share` had been marked open-world for changing who can see a story, which is not what the hint says; corrected. What sharing exposes is the description's to say, and it says it. The one open-world tool remains `scene_beat`, which fetches pictures by https address.
