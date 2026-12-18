# vizmode-mcp

The hosted VizMode service, the MCP app at `https://mcp.vizmode.ai`: an MCP endpoint that Claude Code and other MCP clients reach over Streamable HTTP, and the Durable Objects that keep explainers. People see their stories on the web app at `https://vizmode.ai`, which serves the viewer through this Worker's `ViewerRpc` ([For the web app](#for-the-web-app)); in local development, until the app serves it, this Worker serves the viewer itself. It wraps the same core as the local server: core's `Session` and its tools, unchanged, over a host made of Cloudflare's parts. MCP is served at the root of its origin, and the origin is a protected resource of [vizmode-auth](../auth/README.md): every MCP request carries a token issued for it, and every explainer is the signed-in person's. It is live, deployed with vizmode-auth and the site by one script ([Deploy to production](#deploy-to-production)), and runs locally under `wrangler dev` ([Run it](#run-it)).

## Run it

You need the workspace installed (`pnpm install` at the root). Then one command builds the viewer and the isolates and starts both Workers, each under its own `wrangler dev` (`scripts/dev.ts`):

```sh
pnpm --filter @vizmode/mcp dev
```

vizmode-mcp listens on `http://localhost:8787` and vizmode-auth on `http://localhost:8788`; `VIZMODE_MCP_PORT` and `VIZMODE_AUTH_PORT` move them. The first run makes `packages/auth/.dev.vars` with fresh keys. Sign-in goes through the stand-in provider, which signs in as whatever email you type (vizmode-auth's README). Use Chrome or Firefox: sign-in's cookies are `__Host-` cookies, which those keep on `http://localhost` and Safari does not.

Register it with Claude Code, from any directory, and sign in:

```sh
claude mcp add --transport http vizmode-local http://localhost:8787
claude mcp login vizmode-local
```

Claude Code opens the authorization page; sign in through the stand-in and allow it. Then ask Claude to explain something with VizMode. The server cannot open a browser window as the local one does, so open the viewer link a readout gives, `http://localhost:8787/s/<name>`, or `http://localhost:8787/` for your latest explainer: it signs you in (the same stand-in account) and plays each beat as Claude commits it.

Locally the app's origin, `VIZMODE_APP_ORIGIN`, is this Worker's own, so viewer links point here and this Worker serves the viewer, as production did before the viewer moved to vizmode.ai. Once the web app serves the viewer in development too, start this with `VIZMODE_APP_ORIGIN` set to the app's dev server, and this Worker sends browsers there as production does.

For narration, put an ElevenLabs key in `packages/mcp/.dev.vars`, which git ignores:

```sh
echo "ELEVENLABS_API_KEY=$ELEVENLABS_API_KEY" > packages/mcp/.dev.vars
```

The key stays in the Worker: viewers fetch only the audio it made. Without one, scenes play with captions and no voice, never a browser's.

Local state (explainers, narration, pictures, posters, exported pages) lives under `.wrangler/state` in this package; delete it to start over.

## Exports, posters and assets

- **Exports.** `scene_export` with `"format": "html"` makes the same standalone page the local server makes, through the same core code, and answers with a link the signed-in person downloads it from, `/api/sessions/<name>/export.html`; the player's Share links there too, where the page around it has no share sheet of its own. The page is kept in R2 with the revision of the story it shows, so an unchanged story is made once. A video is made in the person's own browser, from the story's page on the site (Share, then Video; `packages/site/src/video.ts`), so `"format": "video"` sends the model there, and `export.mp4` answers 501.
- **Posters.** Each explainer's poster, the moment its story names (`"story": {"poster": ...}`) or its latest beat's end, is drawn by its engine isolate into R2 a couple of seconds after anything that could change it, and only if what it shows changed. It is served at `/api/sessions/<name>/poster.png`, and `/api/explainers` lists the person's explainers with their posters.
- **Assets.** Narration audio and pictures are stored once by content, across everyone's explainers. Each explainer keeps an index of the keys it holds (what it stored and what its record names), and its asset route and its view's asset tool serve only those.
- **Empty explainers.** A conversation is given its explainer with its first tool call that works on one, not as its client connects, and scene_new begins one, so some stay empty. The person's list (My stories, `/api/explainers`) shows a story only from its first beat, ordered by when that was. One that nothing was ever made in (no beat ever committed, no component, pending check, picture, narration or name) is discarded once nothing has reached it for a day, swept every six hours; a call naming it afterwards is told to start anew. Every request reaches its explainer, so one a conversation is working in never lies idle.
- **Untitled stories.** Until the model names a story, its owner's list and page show what it says first (core's `openingOf`), not "Untitled story".

## Deleting a story

A person deletes one of their stories on the site (the contract's `deleteStory`, through `SiteRpc`). It is immediate and for good; there is no recovery window, and the page asks first. Their studio does it, in an order that leaves the story listed, for them to delete again, if anything fails part way (`src/studio/studio-ops.ts`):

1. **The PublicDomain forgets it:** its share link, so the link and every embed of it stop at once, and its submission, with its gallery page, review and row of the search index. A fork in the gallery credits it no longer.
2. **The story deletes itself** (`StoryDomain.deleteStory`): it closes its viewers, refuses and waits out any speech, poster or export under way, deletes its exported page, poster and every submission's snapshot from R2, releases what it holds of the shared assets, and deletes its storage whole.
3. **The PublicDomain forgets it again,** should a link have been made meanwhile.
4. **The studio** drops it from the list and keeps its name as deleted, so an MCP call naming it, or a conversation still working on it, is told it was deleted (`deletedStory` in `src/service.ts`) until `scene_new` or `scene_open` moves on.

**Assets are shared, so a story never deletes one itself.** R2 keeps narration and pictures by content, one copy for every story that says the same words or shows the same picture, forks included. The asset registry (`src/asset/`), sixteen `AssetDomain` shards by key, knows which stories hold each key. A story holds a key there before it stores the asset, before it reads one it may come to name, and before it saves a record naming one (`src/media/media-ops.ts`); a fork or an import also checks that what it holds is still stored. A shard deletes a key's objects (the asset and its `.json` timing) only when no story holds it, and a hold on a key waits while the shard looks at it or deletes it, so no story comes to hold a key the moment after its shard decided no one did. A deletion R2 fails is retried by the shard's alarm.

**Narration stored before the registry** may be held by stories made before it, which never said so. A key first held while R2 already has it is `legacy` and kept until the registry is sealed. **Once, after deploying the registry,** the maintainer runs:

```sh
pnpm --filter @vizmode/mcp review assets             # its counts
pnpm --filter @vizmode/mcp review assets seal --yes  # the backfill, then the seal
```

The seal first runs the backfill: it lists every `StoryDomain` through Cloudflare's API with the wrangler login, and has each story made before the registry hold every key of its index. Only if that reached every story does it seal the shards, clearing every `legacy` mark and deleting each asset no story holds, the narration of stories deleted before the seal included. `review assets backfill --yes` runs the backfill alone. A local stack whose stories were all made after the registry seals with `--no-backfill`.

**Locally,** a session is the person's own folder: `vizmode delete <session> --yes` deletes it whole, and without `--yes` says what it would delete.

## What runs where

- **The Worker** (`src/service.ts`) answers MCP at `/` and passes each request to the Durable Object it concerns. The origin is a protected resource on workers-oauth-provider's `OAuthResourceServer`: an unauthenticated MCP request gets a `401` pointing at `/.well-known/oauth-protected-resource`, and a token is checked by vizmode-auth, over the `AUTH` service binding, for this resource and no other. In production it serves no page of its own:
  - **MCP or a browser at `/`:** a `GET` or `HEAD` of `/` is a browser's, someone who typed the address instead of adding it to an AI app, unless it names MCP: by accepting `text/event-stream`, which a client's `GET` must, or by carrying a bearer token, an `Mcp-Session-Id` or an `MCP-Protocol-Version`. Every other method there is MCP's. A browser goes to the app's page about adding VizMode, `https://vizmode.ai/mcp`, by a `302`.
  - **The old `/mcp`,** where MCP was until it moved to the root, answers `308` to `/` for any method, for clients added with that URL. Claude Code (2.1.337) and the MCP SDK follow it within the origin, method, body and token kept; the token was for the old resource, so the root answers `401` and the client signs in again.
  - **The viewer's old paths,** `/s/*`, `/api/*` and `/auth/*`, answer `308` to the same path and query on the app, so no link shared before the viewer moved breaks.
  - **Locally,** where `VIZMODE_APP_ORIGIN` is this Worker's own origin, it serves the viewer instead: a browser's `/` goes to the latest explainer, and the pages and API sign in through vizmode-auth (`src/viewer/viewer-signin.ts`) and show only the person's own explainers.
  - Static assets (the viewer's code and fonts, and the MCP App's shell, which stories read through `ASSETS` and return inline with a `vizmode-site` meta tag naming `VIZMODE_APP_ORIGIN`, where the view's Share button takes a story, so the in-chat view loads nothing from this host) are served from `dist/public`.
- **StoryDomain** (`src/story/`), one per explainer, holds core's `Session`: the record in SQLite, narration audio and pictures in R2, viewers on hibernating WebSockets, speech from ElevenLabs, and the MCP tools. It evaluates nothing itself and never loads MathJax: it folds beats with libraries made from manifests and sends every check, readout and picture to its engine isolate.
- **StudioDomain** (`src/studio/`), one per person, lists their explainers, keeps their viewer settings, and knows which explainer each of their MCP conversations is working on.
- **Engine isolates** (`src/engine/`), Dynamic Workers loaded through the Worker Loader with no network: one per story's set of library versions, holding the evaluator, fonts and MathJax; a resvg rasterizer, replaced past 64 MB of WebAssembly memory; a Sucrase compiler; and one exporter per story (`src/exporter/`), which joins a story's page with core's code and cuts the fonts with HarfBuzz, as subset-font does locally, so that the page's megabytes of strings never count against the isolate every explainer's object shares.

## For the web app

The app at `https://vizmode.ai` signs people in and serves the viewer, and reaches their explainers through `ViewerRpc` (`src/viewer/viewer-rpc.ts`), a named entrypoint that nothing on the network reaches. Its binding must name the app in its props, which only a Worker's own configuration can set:

```jsonc
"services": [
  { "binding": "VIEWER", "service": "vizmode-mcp", "entrypoint": "ViewerRpc", "props": { "caller": "vizmode" } }
]
```

Every call names the signed-in person by their person id, which `ViewerRpc` takes on trust from the app:

- `explainers(personId, cursor?)`: one page of their explainers, newest first, each with its page and poster as paths on the app, and the cursor of the next page (`{explainers, next}`; `/api/explainers?cursor=` the same);
- `explainer(personId, storyId)`: one of them as the list shows it, or `null`;
- `has(personId, storyId)`, `latest(personId)` and `viewerState(personId, storyId)`, the last what a viewer page loads first, or `null` for another's;
- `fetch(request)`: the viewer API, `/api/explainers` and `/api/sessions/:id/...`, with the person in the `x-vizmode-person` header. It serves the state, the live socket's upgrade (only from a page on `VIZMODE_APP_ORIGIN`), narration and pictures by the explainer's index of the keys it holds (#77), the exported page and the poster, exactly as this host served them before the viewer moved, so the app forwards those requests as they come once it knows who sent them.

The viewer's own code is the app's to serve, from `@vizmode/viewer`'s build. Viewer and export links in readouts point at `VIZMODE_APP_ORIGIN`.

## Sharing, the gallery and review (#101)

`SiteRpc` (`src/site/`) implements the site's story service, its contract in `@vizmode/site/contract`, for a binding whose props name the app, as `ViewerRpc` is: the gallery, links, and a person's own stories with their share and publish operations.

- **Who may do what.** Every operation on a person's story first asks their studio whether the story is theirs, and answers a story that is not as one that does not exist. The `PublicDomain` then refuses a change to a row of any other studio, and the story's `StoryDomain` a call for any studio but its own. A stranger brings only a share or gallery id, which is looked up, never trusted for whose story it names.
- **`PublicDomain`** (`src/public/`), one for everyone, holds the share links (`src/share/`) and the gallery's submissions (`src/publication/`). The published ones, and only those, are indexed in an FTS5 table in its SQLite (`PublicationSearch`, migration `publication/0003`), kept in step by the same writes that change a submission. A query is read as words only (`src/util/fts.ts`), never as FTS5 syntax; a match ranks by the columns its words are found in (title 8, description 4, category 2, sources 2, narration 1, as the site's `search.ts` says), never by bm25, whose scores move with the rest of the gallery. Pages follow a keyset cursor over that score and the order of publishing, as the gallery stood at the first page, so a story approved meanwhile never moves a search under way.
- **Votes, views and ranking** live in the `PublicDomain` too, beside the gallery's entries.
  - **Votes** (`src/vote/`): one per signed-in person per story, up or down, on a story shared or published that is not theirs; each vote and its story's totals change in one step. The site's rate is limited per person in vizmode-auth's `PersonDomain` (`vote`, 120 an hour) before a vote reaches here. Only the author is told the totals.
  - **Views** (`src/view/`): a story started playing, counted once per browser per story per UTC day by an HMAC of the browser's address and user agent and the story, under a random secret made for the day. Neither the address nor the user agent is kept, and the secret and digests go when the day does. At most 10 browsers per address count for one story a day, robots that say so don't count, and neither does the author. Views are added to each story's count in batches by the object's alarm.
  - **Ranking** (`src/rank/`): Popular (the Wilson lower bound, views beneath it, decayed with a week's half-life) and Top (the Wilson lower bound), as the site's `ranking.ts` defines them, are kept in snapshots taken by the alarm every five minutes while votes or views change, and at once when a story joins the gallery. A cursor names its snapshot, so a visitor's pages hold still; one superseded is kept 30 minutes, and a cursor whose snapshot is gone carries on from its place in the newest. Newest needs no snapshot. Search ranks by its score, then by the order chosen.
  - **Deleting** a story deletes its votes, views and places; deleting an account deletes the person's votes and recounts every story they voted on.
- **Public reads leave the `PublicDomain`.** It is the writer only: each change it commits is mirrored to the global D1 read model `vizmode-reads` (`src/mirror/`) through an outbox its triggers fill in the same transaction, and every visitor's read goes to D1 and R2 alone (`src/reads/`), never to a Durable Object. What takes something out of view (unsharing, unpublishing, deleting) is written to D1 and purged from the edge before the `PublicDomain` commits it. The site keeps public pages at the edge, purged by tag, once `CLOUDFLARE_PURGE_TOKEN` is set. `notebooks/hosting.md`, "Public reads leave the PublicDomain", has the design and the routes before and after.
- **A share link** is 128 random bits, never derived from the story's name. Visitors play an R2 snapshot of the story (`src/shared/`, `shared/<story>/<revision>`), which its `StoryDomain` keeps after each change while it is shared, the newest three kept, at an immutable revision address (`/story/<page>/r/<revision>/…`, served `private, max-age=31536000, immutable`); only its owner's page follows it live. Unsharing deletes the row, from D1 and the edge first, and the snapshots, so the page and every embed stop at once. A shared story's card says only its title, description, audience and sources.
- **Publishing** requires a title, a description, a category, a beat and voice on every line, and kicks off speech for any line without it. It keeps the story's page and poster as they are under `publications/<story>/<revision>` in R2, which is what review sees and the gallery plays, at the revision's immutable address (`public, max-age=31536000, immutable`): a story changed after approval stays in the gallery as approved until it is published again, when the change goes to review, and once approved it plays at a new revision's address while the old one answers nothing. Withdrawing deletes the submission and its snapshot.
- **A person's stories** are read from their studio a page at a time, newest first: by when each was begun, then by name, along an index (migration `studio/0005`). A page's cursor (`src/util/keyset.ts`) names the last story shown and the person whose list it is, so stories begun, changed or deleted between pages never make one repeat or go missing, and a cursor made up, cut short or another person's gives the first page. Review's lists and the studio's clean-up of empty explainers read the same way.
- **Categories.** The model sets each story's category with `"story": {"category"}`, as it sets the title, and the person may choose another (`setCategory`, or publishing in another), which the model then keeps. The record and the studio's listing keep it.
- **Renaming.** The person may rename a story (`rename`, from the site's More menu): each field they change, title or description, is theirs, which the model's later `"story"` never changes, and the readout tells the model so (record `named`, story migration 0007). An emptied field is the model's again. A story published or in review goes to review again as it stands, under the license, credit and word on its pictures it was last submitted with, and the gallery keeps the approved name until review approves the new one.

**Review**: the review agent (#103) decides each submission on its own, and the maintainer acts on what it holds, reruns it and decides series through the routes under `/review/` (`src/review/`). They exist only while the Worker's `VIZMODE_REVIEW_TOKEN` secret is set (32 characters or more), and answer 404 to anything without it as a bearer token:

```sh
pnpm --filter @vizmode/mcp review [list] [--state in-review|held|published|declined] [--limit 50] [--cursor <next>] [--json]
pnpm --filter @vizmode/mcp review show <id> [--json]       # the card, sources and every line
pnpm --filter @vizmode/mcp review page <id> [-o story.html] # the page review sees, to open
pnpm --filter @vizmode/mcp review approve <id> --yes
pnpm --filter @vizmode/mcp review hold <id> --reason "…" --yes
pnpm --filter @vizmode/mcp review decline <id> [--withdrawn] --reason "…" --yes  # --withdrawn: judges nothing of the content
pnpm --filter @vizmode/mcp review agent [--disagreements] [--json]              # mode, spend, agreement; each decision it differed on
pnpm --filter @vizmode/mcp review agent withdrawn <gallery id…> --yes           # earlier declines that judged nothing of the content
pnpm --filter @vizmode/mcp review import <session> [--category <id>] [--license <id>] [--credit "…"] [--again] --yes
pnpm --filter @vizmode/mcp review import <session> --into <gallery id> [--category <id>] [--license <id>] [--credit "…"] (--dry-run | --yes)
pnpm --filter @vizmode/mcp review series words <page> [--title "…"] [--description "…"] --yes
pnpm --filter @vizmode/mcp review assets [status|backfill|seal] [--no-backfill] --yes  # Deleting a story
pnpm --filter @vizmode/mcp review minutes <person> [--json]                    # a person's voice minutes
pnpm --filter @vizmode/mcp review minutes <person> --grant <minutes> [--note "…"] --yes
pnpm --filter @vizmode/mcp review promo [list] [--json]                       # promo codes, their uses and state
pnpm --filter @vizmode/mcp review promo create <CODE> (--minutes <n> [--expire-days <d>] | --percent <p> | --off <dollars>) \
    --uses <n> [--per-account <n>] [--starts <date>] [--ends <date>] [--work] [--note "…"] --yes
pnpm --filter @vizmode/mcp review promo show <CODE> [--json]                  # each use: when, and which account by handle
pnpm --filter @vizmode/mcp review promo pause|resume <CODE> --yes
pnpm --filter @vizmode/mcp review promo change <CODE> [--ends <date>|never] [--uses <n>] --yes
```

`promo` makes and watches promo codes, in production storage only (vizmode-auth's README, "Promo codes"): free minutes (`--minutes`, never expiring unless `--expire-days`), or a percent (`--percent`, 1 to 99) or dollars (`--off`) off one pack. A code may be used `--uses` times in all and `--per-account` times by one account (1 unless said), from the start of its `--starts` day through the whole of its `--ends` day, in UTC, by work accounts only with `--work`. The note is the maintainer's alone. A code is sent only in a request's body, never its URL, and nothing logs one; a code typed on the command line is still in the shell's history, unless the line begins with a space and the shell is set to drop those (zsh's `HIST_IGNORE_SPACE`).

**The census** (`review stats`, `src/census/`, `src/review/review-stats.ts`) answers bare totals for the maintainer: accounts by how they sign in, stories, series, links, narration and exports by month, reviews and feedback, never whose. Each person's object (vizmode-auth) and each studio keeps what it told the census as the same bare numbers (`CensusSent`), and tells it only what changed as accounts, stories and series are made and deleted (`@vizmode/auth/census`); the totals are in the DirectoryDomain and the PublicDomain (`Census`). Links, the gallery, reviews, work accounts and feedback are counted from the indexes those objects already keep. Run `review stats backfill --yes` once after deploying the census: it lists every `PersonDomain` and `StudioDomain` through Cloudflare's API and has each tell what it lacks; until then the census's own totals are marked `≥`. `review stats --help` says what each number counts, and `--active` counts people active in the last 7 days from what their records already hold.

```sh
pnpm --filter @vizmode/mcp review stats [--active] [--json]
pnpm --filter @vizmode/mcp review stats backfill --yes
```

**The billing audit** (`review audit`, `scripts/review-audit.ts`, `src/review/review-audit.ts`; vizmode-auth's `src/audit/audit.ts`, #183) shows the tamper-evident trail of every change to anyone's minutes: the DirectoryDomain's hash-chained log of every ledger entry, verified row by row; each person's own chain against it, visited through Cloudflare's API as the census's backfill is (production only; `--log-only` skips it); the daily anchors in vizmode-auth's locked bucket, each checked against the log; the daily runs; and the discrepancies reconciliation with Stripe's balance transactions and ElevenLabs' billed characters recorded, which nothing acts on. It exits 1 when anything fails to verify. This Worker's schedule (`triggers.crons`, 03:17 UTC, `src/audit/audit-daily.ts`) makes the daily run, reading ElevenLabs' usage with its key; `review audit run --yes` makes it now.

```sh
pnpm --filter @vizmode/mcp review audit [--log-only] [--json]
pnpm --filter @vizmode/mcp review audit run --yes
```

`minutes` reads a person's voice minutes (free left this month, and bought) and this month's usage, by their id (as a feedback report names them, never an email), and `--grant` gives them minutes by hand, which never expire, as bought ones don't (vizmode-auth's README, "Usage, minutes and billing").

**Metering.** A person's costly work is admitted and counted in their `PersonDomain` in vizmode-auth (`src/usage/`): each beat's new voice is admitted once, through core's `SpeechMeter`, before it is spoken, and a story's first beat, a copy, a fresh export and a publication each once before the work. What a story did is kept in its own storage (`UsageOutbox`, migration `usage/0001`) and reported after the work, in batches; a report that fails is sent again by the story's alarm. Past an allowance, new lines play with captions and the readout says why, in a `voice:` line under the story's name.

`list` shows a page of a state's submissions, oldest submitted first, 50 unless `--limit` says (at most 200); a last line `more: …` gives the command for the next, whose cursor names the last one shown, and `--json` prints `{"submissions", "next"}`. It reads the token from `VIZMODE_REVIEW_TOKEN`; `--local` (or `--origin <url>`) drives a local stack. A reason, required to hold or decline, is written for the story's author, who reads it on the site. Writes need `--yes`; a refusal exits 1, a usage error 2. To set the token up once: make one with `openssl rand -hex 32`, keep it outside the repo with the other secrets, and set it with `pnpm exec wrangler secret put VIZMODE_REVIEW_TOKEN --env production`.

**Seeding the gallery.** `review import` sends a story made on this computer (`~/.vizmode/sessions/<session>`, or under `VIZMODE_HOME`) to `POST /review/import`: its public form, the one forks use (core's `fork.ts`), with its narration and pictures inside, at most 32 MB. The route checks it as a fork's is read, and then each asset against what the story names: audio of a type a story plays, a line's timing, and pictures whose bytes hash to their keys (`src/review/review-upload.ts`). An asset already in R2 is never replaced, since keys are shared by every story. The story becomes a new explainer of the curated studio `vizmode-curated`, made as a fork is but crediting nothing, its narration never voiced again, and is submitted for review under CC BY 4.0, credited to VizMode, unless `--license` and `--credit` say otherwise (a session copied from a published story follows that story's license); `review approve` publishes it. A title imported before is refused unless `--again`. Attempts without the token, and only those, are rate limited.

**Updating a curated story.** `review import <session> --into <gallery id>` makes the session the new revision of a story the curated studio already has, rather than a new story: its content is replaced whole (`StoryDomain.replace`), and its story id, page, gallery id, votes, views, series and links stay. It is submitted as a person's published story is when they publish a change, so the gallery and its page show the approved version until `review approve <gallery id> --yes`, when the new one plays at a new revision's address and the read model and the edge follow. Its category, license and credit stay unless `--category`, `--license` or `--credit` change them. `--dry-run` writes nothing and says what would change: beats, title, description, lines voiced, category and license. A gallery id of anyone else's story is refused, as is a session with a line not voiced. `review series words <page> --title … --description …` sends a curated series' new words to review the same way, the gallery showing the approved words until they are approved.

## Conversations and explainers

Every tool here but `scene_new` takes a `session` argument: the name of the explainer the call is for, which every readout begins with. A call that names one of the person's explainers goes to it. This is how the 2026 protocol, which Claude Code speaks, carries state across calls: it has no sessions, so the server mints a handle and the model passes it back. Neither the token nor the protocol could tell two conversations apart: one grant serves every conversation of a client, and Claude Code sends no conversation id.

A call that names none goes to the conversation's explainer when the client has an MCP session (the 2025 protocol, whose `initialize` gets a session id from this Worker), and otherwise starts a new explainer: it is a conversation's first call, and its answer names the explainer for the calls after it. So two Claude Code conversations at once each keep their own. `scene_open` checks a name is the person's, and moves a 2025 conversation to it.

`scene_new` starts a new explainer in the person's studio before the call reaches it, and moves a 2025 conversation to it; the one it leaves stays as it is. Given `from`, a link to a story's page, a shared or a gallery story (or a bare page or gallery id), the Worker looks the link up in the PublicDomain and copies that story's public form (core's `fork.ts`) into the new explainer, server-side, as anyone but its owner sees it: a published story the revision review approved, by its page or its gallery id, and a story only shared the story as it stands. The copy's narration keys enter its asset index, so nothing is voiced again, and it records where it came from, so the gallery credits the original while that is in the gallery. A story no link reaches, private or unshared, can't be named. The site serves the same public form, with its audio and pictures inside, at `/shared/<id>/fork.json` and `/gallery/<id>/fork.json`, for a local server to copy.

## Deploy to production

Production is three Workers. vizmode-auth and vizmode-mcp are each from the `env.production` of its `wrangler.jsonc`, whose top level stays local development's; the site is from the `production` mode of its `cloudflare.config.ts`, whose `development` mode is local development's:

- **vizmode-auth** on `https://vizmode.ai`, the issuer, by routes for its own paths only, beside the site, which serves the rest of the apex. It also takes all of `www.vizmode.ai`, which it redirects to the apex, path and query kept. [Its README](../auth/README.md#production) lists the routes and says why.
- **vizmode-mcp** on `https://mcp.vizmode.ai`, a custom domain: the whole host, MCP at its root, with `VIZMODE_APP_ORIGIN=https://vizmode.ai`, where the viewer lives.
- **vizmode**, the site ([`packages/site`](../site/README.md)), on `https://vizmode.ai`, a custom domain: every path of the apex that vizmode-auth's routes do not take, the viewer included. It is an Astro app on `@astrojs/cloudflare` 15, so the deploy builds it in its `production` mode, in a folder of the deploy's own, and Cloudflare's CLI, `cf`, deploys the Build Output that build writes (`cf deploy --prebuilt`): wrangler refuses a Build Output. It is deployed last, since its bindings name the other two.

None has a `workers.dev` address or preview URLs, so each has one origin, the one its vars and its tokens name.

**Before the first deploy,** the maintainer sets up, once:

1. **Workers Paid** on the account: the Worker Loader needs it.
2. **R2,** enabled in the dashboard (R2 Object Storage). Until it is, no bucket can be made.
3. **DNS:** proxied `AAAA` records to `100::` for `vizmode.ai` and `www.vizmode.ai`, which vizmode-auth's routes need and do not create. `mcp.vizmode.ai` needs nothing: its custom domain makes its own record and certificate, and must find no record there already. The site's custom domain on the apex replaces the apex's placeholder record when it is first deployed; wrangler asks before it does.
4. **The Google OAuth client and the GitHub OAuth app,** with the redirect URIs `https://vizmode.ai/signin/google/callback` and `https://vizmode.ai/signin/github/callback` (vizmode-auth's README).
5. **The secrets,** `pnpm exec wrangler secret put <NAME> --env production`, run in each package's directory:
   - in `packages/auth`: `VIZMODE_AUTH_KEY` and `VIZMODE_CONSENT_SECRET` (each `openssl rand -base64 32`, new for production), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`;
   - in `packages/mcp`: `ELEVENLABS_API_KEY`.

   Each Worker's config requires its secrets (`secrets.required`), so a deploy without one fails. A Worker's first `secret put` asks to create it as an empty Worker that answers nothing: say yes.

6. **`cf`'s login,** a profile named `vizmode`, signed in to the same account as wrangler's: `pnpm --filter @vizmode/site exec cf auth create vizmode`. `cf` keeps logins of its own and does not read wrangler's; a named profile keeps VizMode's apart from any other Cloudflare account on the computer, and the deploy names it in every call (`CLOUDFLARE_AUTH_PROFILE` names another). `cf auth activate vizmode` in the checkout makes it the one `cf` uses there by hand. The deploy tells it the account wrangler deploys to (`CLOUDFLARE_ACCOUNT_ID`), and refuses to start while `cf` is signed out or cannot reach that account. Where wrangler's login reaches more than one account, name the one in `CLOUDFLARE_ACCOUNT_ID`.
7. **The site's server-island key,** made once with `pnpm --filter @vizmode/site exec astro create-key` and kept outside the repo with the other secrets; the deploy reads it from the `ASTRO_KEY` environment variable. It is a build secret, not a Worker's: the deploy script builds the site with it, so a page built by one deploy can still load its header's account link after the next, and it refuses to deploy without one.

**Then, from the root:**

```sh
pnpm --filter @vizmode/mcp deploy:production --dry-run
pnpm --filter @vizmode/mcp deploy:production
```

`scripts/deploy.ts` builds everything, checks both production configs (`scripts/production.ts`, which `test/production.test.ts` also runs), and prints what the deploy will create or change. If wrangler is logged in, it also reads the account, and changes nothing there. It reports which secrets are set, whether the KV namespace and R2 bucket exist, whether R2 is enabled, whether `vizmode.ai` and `www.vizmode.ai` have their DNS records, and whether `cf` reaches the account, and lists whatever would make a deploy fail. It checks the site's Build Output against `cloudflare.config.ts`: built in `production`, and the same Worker but for the adapter's `ASSETS` binding. A dry run then bundles each Worker exactly as it would be uploaded (`wrangler deploy --dry-run`, and `cf deploy --prebuilt --dry-run` for the site) and reports its size. A deploy refuses to start while anything on that list remains, asks before starting (`--yes` does not), deploys vizmode-auth, then vizmode-mcp, whose service binding needs vizmode-auth to exist, then the site, and then reads each host's answers to see them serve.

**Main deploys itself.** On a push to main, `ci.yml`'s `deploy` job runs this script with `--yes` once every other job of the run has passed, then the smoke test (`scripts/smoke.ts`). It signs in with the `production` environment's `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, which wrangler and `cf` both take over any login, and builds the site with its `ASTRO_KEY`. Deploys run one at a time; a commit that is no longer main's newest when its turn comes isn't deployed. Running the script by hand is the deliberate path for when CI can't deploy.

Before any of that, a deploy (not a dry run) requires that CI's fast lane (`.github/workflows/ci.yml`) passed HEAD (`scripts/ci-gate.ts`). In the `deploy` job its `needs` says so, and the gate, recognizing that job of that workflow on a push to main at HEAD, asks GitHub nothing. Anywhere else it asks GitHub: it refuses a tree with uncommitted changes to tracked files, a HEAD that isn't pushed, and a commit CI failed or never ran, and it waits while CI is still running. `--skip-ci=<reason>` deploys anyway and prints the reason.

Wrangler writes the ids of the resources it creates into the config it deployed from. So the script deploys from `wrangler.deploy.jsonc`, a copy it makes beside each `wrangler.jsonc` and that git ignores, and no id reaches a committed file. None is needed later: a deployed Worker keeps the resources it is bound to, and the bucket is found by name. Deploying without `--keep-vars` removes any var set by hand in the dashboard; `cf deploy` keeps none either. Never run `wrangler deploy` by hand in either package. Without `--env production` it would ship local development's config under the production Worker's name. Nor run `cf deploy` by hand in the site: the deploy builds it outside the checkout, with the edge cache it chose and the server islands' key, and checks it first.

**The first deploy creates:**

- the Workers `vizmode-auth` and `vizmode-mcp`, or replaces the empty Workers the first `secret put` made;
- the KV namespace `vizmode-auth-oauth-kv` (`OAUTH_KV`);
- the R2 bucket `vizmode-media`, unless the account has one by that name;
- the Durable Object namespaces `PersonDomain`, `StoryDomain` and `StudioDomain`, on SQLite, by each config's migration `v1`;
- vizmode-auth's seven routes on the `vizmode.ai` zone, six on the apex and one taking all of `www.vizmode.ai`;
- the custom domain `mcp.vizmode.ai`, with its DNS record and certificate, which can take a few minutes to issue;
- the rate-limit namespaces `1001`–`1003` (vizmode-auth) and `2001`–`2002` (vizmode-mcp).

**Logs.** Both Workers have Workers Logs on, with invocation logs, and keep every request (`head_sampling_rate: 1`): at a demo's traffic every line is worth keeping. Lower vizmode-mcp's rate once its volume costs something. Query strings are redacted from logged URLs, since sign-in's carry codes and state. Logs are kept for 7 days.

**Feedback.** Each report Claude files with `scene_feedback` is kept as one JSON object under `feedback/` in the `vizmode-media` bucket, so it outlives the logs and needs no resource of its own. A report holds its time, the explainer and its latest beat, the person's opaque id (never their email), the client's name when it gave one, the story's title and number of beats, and Claude's message. That message may quote or describe the person's story, so it is personal data. The privacy page must say that it is kept. No route serves `feedback/` to anyone but the maintainer's review routes. Its one log line is still written for `wrangler tail`.

A report is kept until it is triaged, and nothing expires it. Each report is in one of four states:

- **new**: nobody has taken it up;
- **acknowledged**: a triage run has taken it up;
- **escalated**: it needs the maintainer, and its message is kept until the maintainer clears it;
- **cleared**: it was filed as an issue or dismissed. Its object is deleted, and a record is kept with the report's id, when it was cleared, and the issue's URL or the reason. The record holds nothing of the message and does not say whose the report was, so a report is never triaged twice and a duplicate can be traced to its issue.

**The index.** The `PublicDomain` keeps an index of every report in its SQLite (`src/feedback/`, migration `feedback/0001`): its id, whose it is, where it stands, and once it is escalated or cleared, its record. The message stays in R2 and never enters the index. A report is indexed as it is filed. One object holds the index because a report is found by its id and listed whole without knowing whose it is, as a share or gallery id is. Each step reads and writes the report's row in one synchronous step of that object, before anything awaits R2, so when two runs acknowledge or clear one report at once, one succeeds and the other is refused with the state it found. A cleared report's object is deleted after its row says cleared. If that delete fails, the next `clear` of the report, or the backfill, deletes what was left. A report's id is its key's stem, `<time>-<8 hex digits>`.

**Triage** runs through the review routes under `/review/feedback`, with the maintainer's `VIZMODE_REVIEW_TOKEN` like every other review route, so it needs no R2 credentials. Without that token every route answers 404, and the message, which may quote a person's story, is answered to that token alone.

```sh
pnpm --filter @vizmode/mcp review feedback [list] [--state new|acknowledged|escalated] [--limit 50] [--cursor <next>] [--json]
pnpm --filter @vizmode/mcp review feedback show <id> [--json]
pnpm --filter @vizmode/mcp review feedback ack <id> --yes [--json]
pnpm --filter @vizmode/mcp review feedback clear <id> --issue <url> --yes [--json]
pnpm --filter @vizmode/mcp review feedback clear <id> --dismissed "<reason>" --yes [--json]
pnpm --filter @vizmode/mcp review feedback clear <id> --escalated "<reason>" --yes [--json]
pnpm --filter @vizmode/mcp review feedback clear <id> (--issue <url> | --dismissed "<reason>") --resolve --yes [--json]
pnpm --filter @vizmode/mcp review feedback dispositions [--limit 50] [--cursor <next>] [--json]
pnpm --filter @vizmode/mcp review feedback backfill --yes [--json]
```

- `list` prints a page of the reports in one state, `new` unless `--state` says, oldest filed first, each headed by its id, state and story, with its message under it. A page holds 50 unless `--limit` says (at most 200), and only that page's messages are read from R2. When more follow, a last line `more: …` gives the command for the next page, whose cursor names the last report shown. `--json` prints the route's answer, `{"reports", "next", "backfilled"}`, each report `{"id", "state", "filedAt", "report", "record"}`.
- `show` prints one report, whatever its state; a cleared one shows its record and no message.
- `ack` and `clear` write, so each refuses to run without `--yes`, with exit code 2, and nothing is sent. Each exits 0 when done. It exits 1 when refused because the report is already in a later state or does not exist; with `--json`, its line says why, the state it found and that state's record.
- `clear` may come straight from new. `--escalated` keeps the report, and a run that clears it later without `--resolve` is refused. An escalation is the maintainer's to resolve: `clear <id> --issue <url> --resolve` or `--dismissed "<reason>" --resolve` deletes the report's message, and its record keeps the escalation's time and reason.
- `dispositions` prints the records: every cleared report and every escalation still open, never a message, the newest report first, a page at a time as `list`'s are.
- A report whose person deletes their account before it is cleared is cleared then, with the disposition `deleted`, and its message is deleted from R2. Its record keeps any escalation and names no one, so a run that had taken it up is told it is gone. Records cleared before already name no one, so they stay.

The commands are the same on a local install's reports (`vizmode feedback`, from `~/.vizmode/feedback.jsonl`, with records under `~/.vizmode/feedback-triage/`), so a triage task can be tried locally first; there `list` also takes `--new`, `--acknowledged`, `--escalated` and `--since`.

**The backfill.** Reports filed before the index existed are in R2 but not in the index, and `list` says so on stderr until the backfill has run. Run it once after deploying the index:

```sh
pnpm --filter @vizmode/mcp review feedback backfill --yes
```

It reads `feedback/` a hundred objects per request: it indexes each report the index lacks, under the person its metadata names (or, for a report from before that, the report itself), and deletes any object a cleared report left. Then it reads the records an earlier triage wrote under `feedback-triage/` and moves each report on to the state they say, never back. It changes nothing a second time, so it is safe to run at any time. If storing a report's row ever fails as the report is filed, the report is kept in R2, the log says `is kept but not indexed`, and running the backfill again indexes it. The deploy does not run it, since it needs the maintainer's token.

**The scheduled triage task** (not yet created; it is to be planned with the user) runs with the maintainer's token in `VIZMODE_REVIEW_TOKEN` and the GitHub CLI logged in to file issues. Each run would call exactly:

1. `pnpm --filter @vizmode/mcp review feedback list --state acknowledged --json`: reports a run took up and did not finish, to finish first, then `review feedback list --json` (new ones), following `next` with `--cursor`.
2. For each report: `pnpm --filter @vizmode/mcp review feedback ack <id> --yes --json`, and move on if it exits 1, because another run has it.
3. `gh issue list --repo vizmode/vizmode --search "<words from the report>" --state all` and `review feedback dispositions --json` to find a duplicate.
4. One of:
   - `pnpm --filter @vizmode/mcp review feedback clear <id> --issue <url> --yes --json`, after `gh issue create` or with the duplicate's URL;
   - `pnpm --filter @vizmode/mcp review feedback clear <id> --dismissed "<reason>" --yes --json`;
   - `pnpm --filter @vizmode/mcp review feedback clear <id> --escalated "<reason>" --yes --json`, after filing a GitHub issue labeled `escalated` and assigned to the maintainer (proposed). The task never passes `--resolve`; the maintainer does.

**Until the app exists,** the rest of the apex, `/privacy` and `/terms` among them, answers with a Cloudflare error page, since its placeholder record has no origin behind it.

**Afterwards,** connect Claude Code with `claude mcp add --transport http vizmode https://mcp.vizmode.ai`. A client added at `https://mcp.vizmode.ai/mcp`, before MCP moved to the root, is redirected there and asked to sign in again; add it again at the root (`claude mcp remove vizmode`, then the command above) before the redirect is removed.

## Tests and measurements

- `test/deletion.test.ts` deletes stories through `SiteRpc` and attacks it: another person, another Worker, no person, a missing story, deleting twice; a shared and published story, after which every link, page, gallery listing, search and review finds nothing, its rows, storage and search row are gone, and R2 holds nothing that was its alone; an original whose fork shares its narration, which the fork keeps playing; a conversation told its story was deleted; and narration stored before the registry, kept until the seal. `e2e/deletion.e2e.ts` does it through the built site's pages and an embed Chrome plays on another site.
- `test/sharing.test.ts` drives sharing, publishing, review and the gallery through `SiteRpc` and the review routes, and attacks them: another person, another Worker, guessed and stale ids, and reads that must say nothing private. `test/gallery-search.test.ts` runs the gallery's search over Node's own SQLite (`test/sqlite.ts`): the index kept in step, ranking, hostile queries, pages that hold still as stories are approved, and counts. `test/import.test.ts` attacks the import. `e2e/import.e2e.ts` imports local stories into the local stack, approves them and finds them page by page, the owl pellet story too where this computer has it. `e2e/sharing.e2e.ts` (`pnpm e2e`) does it again through the built site's own pages, and Chrome plays the embed on another site's page and sees it stop once unshared; then, as anyone, opens a gallery story's page, presses Share and copies its link and embed code; and tries a private story's every address, old and new, as another person and signed out, and finds nothing. `e2e/share-view.e2e.ts` presses Share in the in-chat view, sandboxed as Claude sandboxes it, and lands on the story's own page with its share sheet showing, on a wide screen and a phone, and through sign-in when signed out; it also checks that a fullscreen view keeps clear of its host's chrome and that each view's report of its host reaches this Worker's log.
- `pnpm test` at the root runs `test/worker.test.ts` and `test/exports.test.ts`, which drive this Worker and vizmode-auth together in workerd through wrangler's test harness (`test/stack.ts`), signing in with the MCP SDK's OAuth support through the stand-in, with a guard that fails any test that reaches the network. The export tests narrate from a recording, so that no voice is asked for. They need `pnpm build` first.
- It also runs `test/production.test.ts`: the deploy script's checks on both production configs, as committed and with each mistake they exist to catch.
- `node scripts/exports.ts` exports every story on disk, from copies of `~/.vizmode`, the hosted way and the local way, which must make the same page byte for byte; `--out <dir>` keeps the pages and posters.
- `node scripts/export-memory.ts` measures what exporting the story with the most narration costs the shared isolate and the story's exporter isolate, under `wrangler dev` on its own ports and state, since the test harness starts no inspector.
- `test/parity.test.ts`, in `pnpm test`, checks and draws two beats and a component of its own that uses `**` in Node and in workerd, through the harness below, which must give the same SVG and the same PNG byte for byte, and fails any module of the scene that computes a sine, a logarithm or a power with the runtime's own Math or `**`, which Node and workerd round differently (`scene/src/libm.ts`). It first checks that `dist/` holds what the sources build to, and names `pnpm build` if not.
- `node scripts/parity.ts`: every committed beat on disk, from copies of `~/.vizmode`, checked and drawn the local way and the hosted way, which must match exactly. It starts the harness itself, and again every few stories, since workerd keeps every isolate it has made; under 3.5 GB for the 43 stories on this computer.
- `pnpm harness` runs `wrangler.harness.jsonc`, the isolates alone over plain HTTP, for the scripts:
  - `node scripts/measure.ts`: the isolates' sizes, cold starts, memory and job times;
  - `node scripts/memory.ts`: the service's own isolate after load and after a beat, beside its engine isolate (needs `pnpm dev` too).
- `node scripts/drive.ts` drives a running `pnpm dev` as Claude Code would, signing in through the stand-in with the MCP SDK's OAuth support, and writes the pictures it is sent to a folder.
