# vizmode.ai

The site and web app at `https://vizmode.ai`, the `vizmode` Worker: what VizMode is and how to add it to AI, the gallery, stories shared by link, a person's own stories and the viewer that plays them, and the privacy and terms pages. Astro 7 with server rendering, on Cloudflare Workers through `@astrojs/cloudflare` 15, configured in `cloudflare.config.ts`.

## Pages

| Path                                                        | Rendered                | Islands                                                            |
| ----------------------------------------------------------- | ----------------------- | ------------------------------------------------------------------ |
| `/`                                                         | prerendered             | the conversation's players, copy buttons (`client:visible`)        |
| `/mcp`, where a browser that opens `mcp.vizmode.ai` is sent | prerendered             | copy buttons (`client:visible`)                                    |
| `/privacy`, `/terms` (#88), `/standards`                    | prerendered             | none                                                               |
| `/gallery`                                                  | on demand               | search, shelves and results (`client:load`)                        |
| `/story/<page>`, a story's one page                         | on demand, never cached | the player (`client:visible`), Share, votes (`client:load`)        |
| `/series/<id>`, a series' one page                          | on demand, never cached | Share, and the owner's controls (`client:load`)                    |
| `/mine`, the person's stories                               | on demand, never cached | each row's More (`client:visible`)                                 |
| `/account`, the person's account                            | on demand, never cached | handle, credit name, voice minutes, Delete account (`client:load`) |
| `/@<handle>`, a person's public page                        | on demand               | none                                                               |
| `/embed/<page>`, a story inside another site                | on demand, never cached | none: a small script loads the player on Play                      |
| `/oembed?url=…`, oEmbed's JSON for a story anyone may watch | on demand               | none                                                               |

**One page per story.** Every story has one page, `/story/<page>`, by an id the service makes for it once and keeps (`MyStory.page`: 128 random bits, never the story's own id, which its author's AI shows and which holds only 32). Its address is also the link the story is shared by, so sharing is a switch on it, as with a document anyone with the link can open: unsharing denies the same address, and sharing again turns it back on. Who sees what there is the service's to decide (`StoryService.story`, `src/story-page.ts`):

- **Its owner**, however it is shared, sees the story as it stands, with Share (link, embed, downloads, publishing) and More (Delete), and a note when it has changed since the gallery's version was approved. Their player follows the story live from its session, new turns appearing as their AI commits them, and `?beat=b3` pins it to one turn.
- **Anyone else** sees a published story as review approved it, whether or not it is also shared; a story only shared by link as it stands; each with Share.
- **A private story**, to anyone else, is not found, word for word as an id that names nothing, signed in or not. Beneath the page, `/story/<page>/story.json` (its content), `/assets/<key>` (its narration and pictures), `/poster.png` and `/export` (the web page to download) answer for the same person; beneath `/shared/<page>`, `/story.json`, `/assets/<key>`, `/poster.png` and `/fork.json` answer as anyone but the owner sees it, whoever asks, for the embed page and for a local VizMode copying a story.

The older addresses lead there: `/shared/<id>` (a share id was always the page's id) by `301` without a lookup; `/gallery/<id>` by `301` while the story is published; and the owner's `/mine/<id>` (with `?share` kept) and `/s/<id>` (with `?beat` kept) by `302`, through sign-in when signed out, and not found for anyone else. `/mine/<id>` is also where the owner's controls post.

Every page's header shows who is signed in through a server island (`server:defer`), so a prerendered page stays static and still shows someone signed in their account menu (`src/islands/AccountMenu.tsx`): their handle, never their name or email, then My stories, Account and Sign out.

**The account** (`src/pages/account.astro`) is apart from the stories, as in every web app: who is signed in and with which provider (their email shows here, on their own page, and nowhere public), Sign out, their handle and the name published stories credit them by, and Delete account in a danger zone, behind a dialog that waits for them to type their handle. Its changes post to `/account` from its own islands, and a post that doesn't say it came from this site is refused (`src/account.ts`'s `fromThisSite`), besides Astro's own origin check and the session cookie's SameSite=Lax. Deleting asks the story service to delete everything of theirs, then vizmode-auth, with the session itself, to end their sign-in and every assistant's access, then the story service once more; they land on the home page, signed out, told quietly. Its Voice minutes section (`#minutes`; `src/islands/VoiceMinutes.tsx`, words in `src/credit-words.ts`, from the billing service in `src/billing.ts`) has no subscription in it: it shows this month's free minutes left as a bar, and the day they refill, beside the minutes bought, which never expire and are spent after the free ones, with the month's other work beneath, and, when both are spent, that new lines play with captions until the refill. While buying is open it offers the packs as tiles, each minutes for a price (a button posting `buy` to `/account`, which answers Stripe Checkout's address, or without script is sent on to it), and, quietly beneath them, that buying helps keep VizMode free for everyone; and a short history of purchases, refunds, minutes restored when a chargeback closed in VizMode's favor, and minutes given. Packs are priced before tax, and their hint says Stripe adds sales tax or VAT where it applies: Stripe, through Link, is the seller (Managed Payments). Nothing renews and nothing is charged later: there is no auto top-up, and the low state's reminders take its place. While buying is off, and for a work account, it shows the minutes alone, titled Usage unless minutes were bought or given, and says nothing of paying. `?billing=done#minutes` and `?billing=cancelled#minutes`, where Checkout returns, are said once; after `done`, the island asks again (`credits`) until the purchase Stripe's webhook credits appears. Deleting the account deletes the person's Stripe customer first (vizmode-mcp's account-hooks.ts).

**Handles** (`src/contract/handles.ts`, shared with vizmode-mcp) are a person's public name: given at sign-up from neutral words (`quiet-otter-482`), changeable, 3–39 lowercase letters, digits and single hyphens, never a reserved word (every top-level page here is one, which a test holds). Shared and published stories say "Shared by @handle", linking to the person's page, `/@handle`, once a story of theirs is in the gallery; it lists only their published stories, a page at a time, and a handle they gave up redirects there for 90 days.

- **Search** is hydrated at once because it is what the gallery page is for. It asks `/gallery.json` as a person types and keeps the URL in step; without script, the form and the shelf links are plain GETs.
- **The player** waits until its poster is in view. Every player on the site is one static page, the site's player (`src/player.ts`), kept for good by the browser; the island fetches the story's content (`<page>/story.json`) and its narration (`<page>/assets/<key>`), or for the owner reaches its live session, and answers the player's calls with them through packages/viewer's `relay.ts`. It plays in the visitor's light or dark, as their system is set and as it changes, in an embed on another site too; every poster is drawn both ways (`poster.png` and `poster-light.png`) and offered with `<picture>` (`src/poster.ts`), so nothing flashes from one to the other.
- **Captions and sound** are the person's, kept by the page around each story frame in the site's localStorage, since the frame, an opaque origin, has none (`src/prefs.ts`): it says them to each frame as it loads and keeps what a frame reports, by one postMessage of two booleans that both sides check. Captions are on until turned off, and show regardless while nothing can be heard: a story with no voice, or the player muted.
- **The Share sheet** is shaped like the share sheets people know: the link and its Copy button first (or, while the story is private, the one button that makes a link), then rows: Share to an app, the system's own share sheet where the browser has one (`navigator.share`, on phones and tablets above all), and, one level in, Embed, Download (the web page, and the video, made in the person's own browser where it can encode one), and Publish to the gallery, with its state, what it still needs, and the shelf the assistant chose, preset and quietly changeable. Publishing asks, in one step, for the Creative Commons license (CC BY 4.0 preset; BY-SA, BY-NC, BY-NC-SA or CC0, each said in plain words; a copy only what its original's license allows), the name to credit (the account's, or any other, remembered in the browser), and, where the story shows pictures from outside VizMode, the author's word that they may publish them; the button names the license. A popover on a wide screen and a sheet from the bottom on a phone (packages/ui's `Popsheet`, on Radix). Each change posts to `/mine/<id>`, which answers JSON. `?share` opens the page with the sheet already showing, then drops `?share` from the address: the in-chat view's Share opens `/mine/<id>?share`, which leads there (packages/viewer's `share.ts`). Signed out, sign-in returns to it with `?share` kept.
- **Share, for anyone else** (`src/islands/StoryShare.tsx`) is the same sheet made of the same parts (`src/islands/share-parts.tsx`), less what only the owner may do: the link, Share to an app, Embed and Download.
- **Thumbs up and down** (`src/islands/StoryVote.tsx`), beside a visitor's Share, on any story shared or published: signed in, two toggles (packages/ui's `IconToggle`, `button` variant) showing only the person's own vote, cast at once on the page and posted to `/story/<page>/vote`, which answers JSON; a refusal puts the buttons back and says why. Signed out, each opens a popover asking them to sign in, which returns them to the page; the vote isn't cast on the way back, since a link that voted would vote for whoever followed it. Nobody sees counts but the author, whose story page and My stories show views, thumbs up and down (`src/components/Reception.astro`). The gallery shows views on its cards and story pages, and orders itself by Popular, Top or Newest (`?sort=`; `src/contract/ranking.ts` says how and why). Views are posted to `/story/<page>/view` once a page load, when the person first starts the story playing (packages/viewer's relay says so, `onPlaying`; `src/views.ts`), from the story's page and from an embed; the service counts each once per browser a day. Both posts are refused unless they come from this site's own pages (`src/account.ts`'s `fromThisSite`).
- **More** (`src/islands/StoryMore.tsx`), beside the owner's Share and at the end of each row of My stories, holds Delete, which asks first in a dialog (packages/ui's `ConfirmDialog`, on Radix's AlertDialog) that says what deleting ends for this story and that it can't be undone. Deleted, the person lands on My stories, which says so once.
- **Video downloads** are made in the visitor's own browser (`src/video.ts`): the site's player is framed out of sight with the same sandbox and CSP as any story, given the story through the relay (`#relay&video`), and asked by postMessage to draw and encode the whole story with WebCodecs (packages/viewer's `src/video/`); the MP4 comes back as bytes and is saved. A page offers it with a `VideoDownload` (`ownVideo`, `contentVideo`), from the Share sheet's Video row, which the player's Share opens. The player's Share shows its progress through the relay (`relayVideo`), and, on a page with no share sheet, offers the video itself. One video is made at a time on a page, whichever control started it, and each shows its progress. Nothing is made on a server.

The islands are React, built from the design system in packages/ui: its tokens (`tokens.css`), its components as plain CSS any page can use without script (`components.css`), and the same components in React on Radix (`@vizmode/ui/react`). `src/styles/site.css` holds only what is the site's own, and takes every value from a token.

The rest is plain HTML. Logic lives in typed modules under `src/`, outside `.astro` files.

## The conversation on the home page

The home page shows VizMode as what it is, a dialog: a reconstruction of a chat, built in HTML (`src/components/Conversation.astro`), where a person asks how a cell makes a protein and then two follow-ups, and each reply is a view playing a real turn of one VizMode story. The first exchange is the hero, so the first thing a visitor sees is a question answered by a narrated scene; the two follow-ups continue it in the next section, beside notes on what each shows, so the point that a story carries on from turn to turn is made by the conversation itself. It takes the shape of a chat (bubbles on the right, the reply's view the column's width with a sentence under it, a box for the next question), measured against Claude's, with no assistant's own look or marks.

The story is in `stories/`: the beats as written (`stories/beats/`) and the session the vizmode CLI committed them to, with its narration (`stories/sessions/protein-dialog/`). `scripts/assets.ts` writes the story's content and narration from that session into `public/stories/conversation/` (`story.json`, `assets/`), and draws each turn's end as the view's picture while it loads. Each view frames the site's player with `#relay&story&turn=b2`, which shows that one turn, resting on its end with Play to replay it, as a reply's view does in a chat. To change the story, edit a beat and commit it with `--replace` against a copy of the session (`VIZMODE_HOME=<dir> node packages/host-local/src/cli.ts beat stories/beats/b2.json --replace b2 -s protein-dialog`), and copy the session back. The words of the chat are in `src/conversation.ts`.

## More stories on the home page

Below the conversation, "More stories" is a row of gallery stories chosen by hand, as compact gallery cards (poster, length, title) linking to each story's page. It is part of the prerendered page and changes only with a deploy. The list is `FEATURED` in `src/featured.ts`, by gallery id, in order. After changing it, run `pnpm --filter @vizmode/site featured`: it reads each story's card from the live gallery's `/gallery.json` and its posters, dark and light, from `/gallery/<id>/poster.png`, refuses any id that isn't published, and writes `src/featured.json` and `featured/<id>.png` to commit. The build copies the posters to `/featured/` and never asks the gallery.

## Run it

```sh
pnpm build                              # at the root: the viewer, vizmode-mcp, and this
pnpm --filter @vizmode/site dev         # http://localhost:4321
```

`cloudflare.config.ts` is the Worker's config, in two modes. `development` is local development's: `astro dev`, and `pnpm build`, which builds in it (`astro build --mode development`) for the tests and `astro preview`. `production` is vizmode.ai's, and Vite's default for a build, so a build that names no mode gets production's config, never local development's under production's name; such a build refuses to write into the checkout, and goes to a folder of its own (`scripts/build-dir.ts`), as the deploy builds it. Any other mode is refused. The build's output is the Cloudflare plugin's Build Output, `.cloudflare/output/` (ignored by git): the Worker's config, its bundle and its static assets. The Worker's bindings and vars are typed by hand in `src/env.ts`, never generated.

By default the gallery and "Your stories" come from fixtures (`VIZMODE_STORIES=fixtures`, below), so the pages work with nothing else running. Signing in needs vizmode-auth, and the viewer at `/s/<id>` needs vizmode-mcp:

```sh
export CLOUDFLARE_DEV_REGISTRY_PATH=/tmp/vizmode-registry
VIZMODE_APP_ORIGIN=http://localhost:4321 WRANGLER_REGISTRY_PATH=$CLOUDFLARE_DEV_REGISTRY_PATH \
  pnpm --filter @vizmode/mcp dev        # vizmode-auth on :8788, vizmode-mcp on :8787
pnpm --filter @vizmode/site dev
```

The two variables name one dev registry for both: wrangler and the Cloudflare Vite plugin that `astro dev` runs keep theirs in different places, so without them the site's bindings find neither Worker. A private path also keeps other worktrees' Workers out. To see a person's real stories rather than the fixtures, put `VIZMODE_STORIES=viewer` in `packages/site/.dev.vars`.

Sign-in through the stand-in works from Chrome, except that vizmode-auth's pages allow forms to post only to their own origin, and locally the site is another port, so the stand-in's redirect back here is blocked. In production the two are one origin. Open the site's page again after signing in, or test with a browser that ignores the CSP (`bypassCSP` in Playwright).

**The fixtures** are the six stories whose frames are already public, in the README and the brand's mocks, and the owl pellet the user chose for the gallery: their metadata and narration are committed in `src/fixtures/stories.json`, their content, narration and exported pages are not (each is megabytes). `pnpm --filter @vizmode/site fixtures` writes them all from the sessions in `~/.vizmode/sessions`, and `pnpm dev` serves them; a computer without the sessions shows a note in the player instead.

`scripts/assets.ts` gathers `public/` before every build: the favicons and social card from `brand/kit`, the MCP server icons at `/icons/`, story frames from `docs/images`, the featured stories' posters from `featured/`, Inter and JetBrains Mono cut to WOFF2 in `type/` (ignored by git), which Vite fingerprints into `/_astro/`, and the site's player, at `/viewer/<digest>/frame` (`scripts/player-build.ts`). `public/` is generated and ignored by git.

`astro check` runs with this package's own TypeScript 6, since `@astrojs/check` needs TypeScript 5 or 6 and the workspace is on 7; `pnpm check` runs it. Unit tests are in `test/` and run with the workspace's `pnpm test`.

## The story contract

`src/contract/` is what the site asks of the stories behind it, written for vizmode-mcp to implement. It is exported as `@vizmode/site/contract`, `/search` and `/categories`.

```ts
interface StoryService {
  listGallery(query: GalleryQuery): Promise<GalleryPage>;
  galleryStory(id: string): Promise<GalleryStory | null>;
  sharedStory(shareId: string): Promise<SharedStory | null>;
  media(
    of: MediaOf,
    part: "poster" | "poster-light" | "play" | "fork",
  ): Promise<Response | null>;

  myStories(personId: string, cursor?: string): Promise<MyStoryPage>;
  myStory(personId: string, storyId: string): Promise<MyStory | null>;
  share(personId: string, storyId: string): Promise<Outcome>;
  unshare(personId: string, storyId: string): Promise<Outcome>;
  setCategory(
    personId: string,
    storyId: string,
    category: CategoryId,
  ): Promise<Outcome>;
  rename(
    personId: string,
    storyId: string,
    name: { title?: string; description?: string },
  ): Promise<RenameOutcome>; // Outcome, with `unsent: string[]` when ok
  publish(
    personId: string,
    storyId: string,
    request: {
      category?: CategoryId;
      license: LicenseId;
      credit: string;
      pictures?: boolean;
    },
  ): Promise<Outcome>;
  unpublish(personId: string, storyId: string): Promise<Outcome>;
}

interface GalleryQuery {
  category?: CategoryId;
  q?: string;
  cursor?: string;
  limit?: number;
}
interface GalleryPage {
  stories: GalleryStory[];
  counts: Partial<Record<CategoryId, number>>; // per shelf, under the same q
  total: number; // in the chosen shelf
  next: string | null; // opaque cursor
}
interface GalleryStory {
  id: string;
  title: string;
  description: string;
  category: CategoryId;
  audience: "child" | "general" | "expert";
  beats: number;
  durationSeconds: number;
  sources: Source[];
  publishedAt: string;
  forkedFrom: { id: string; title: string } | null;
}
type MediaOf =
  | { gallery: string }
  | { share: string }
  | { personId: string; story: string };
type Outcome = { ok: true; story: MyStory } | { ok: false; problems: string[] };
```

`MyStory` carries `share: { shareId, sharedAt } | null` and `publication: { state: "in-review" | "held" | "published" | "declined", category, submittedAt, galleryId, reason } | null`: sharing and publishing are two operations, at the user's word, and undoing one leaves the other. It carries `category` and `categoryChosen` too: the model sets every story's category as it sets the title, so the share sheet offers it already chosen and `publish` needs no category; `setCategory`, or publishing in another, makes it the person's, which the model then keeps. `rename` does the same for the title and description, field by field: what the person changes is theirs, an emptied field is the model's again, and a story in the gallery or in review goes back to review with its new name while the gallery keeps the approved one. The full types and their rules are in `src/contract/contract.ts`.

**Categories** (`categories.ts`, re-exported from `@vizmode/core/categories`, the one list the model's tools check against): nine shelves, one per story, set by the model and changeable by the author: Science; How things work; Computing; Math; Music and art; History; People and minds; Language and writing; Food, home and craft. They come from the subjects the test sessions' stories covered, so that none holds more than about a quarter of them and each name says what is on it. One shelf a story rather than tags: nine filters read at a glance, and search covers what a shelf can't. "How things work" stands apart from science because machines are among what VizMode shows best; "People and minds" because the user found it good at social concepts.

**Search** (`search.ts`): title (weight 8), description (4), category name (2), sources' titles and authors (2), and narration (1). Narration is searched because it is where a story names what it shows (the cell story says "mitochondria" only there), and it counts least because a word said in passing says little about what a story is about. On-screen text is left out: it repeats the narration, and reading it means evaluating the scene. Words are folded (accents, case, apostrophes); a term matches any word it begins, and a plural its singular; every term must match somewhere; common English words drop out of a query that has others. Without a query, newest first. With SQLite FTS5 the same is a five-column table with `unicode61 remove_diacritics 2`, prefix terms and bm25 weights 8, 4, 2, 2, 1. `searchGallery` implements it in memory, and vizmode-mcp may use it as is while the gallery fits in one object.

## What vizmode-mcp implements

vizmode-mcp's `src/site/` implements the contract, and its README says how.

- **`SiteRpc`**, a named entrypoint implementing `StoryService`, refusing any binding whose props do not name the caller `vizmode` (as `ViewerRpc` does). The site binds it as `STORIES`, and `VIZMODE_STORIES=service`, production's, switches the pages to it.
- **Pages and share links**: a story's page id, its `shareId` once shared, of 128 random bits, never the story's id (explainer names are not secret), made the first time it is asked for and kept; sharing twice, or again after unsharing, gives the same link; unsharing breaks it at once for anyone but the owner, and nothing caches it (pages, content, poster and oEmbed are `no-store`). `story(page, personId)` decides what the person looking may see. A link to `/story/<id>` or `/shared/<id>` forks the story as anyone else sees it (#102).
- **Gallery ids** of 72 random bits, which don't reveal the story's id; `/gallery/<id>` leads to the story's page.
- **Publishing** refused unless the story has a title, a description, a category, a committed beat, and audio on every line, with each refusal a sentence for the person. A submission goes to `in-review`, with its content, public form, page and poster kept as review saw them; the maintainer's `review` script (until the review agent, #103) moves it to `published`, `held` or `declined` with a reason. The gallery plays what was approved: a story changed since leaves the gallery when it is published again, until approved again.
- **`media`** and **`asset`**: posters (PNG, 16:9), a story's content (core's `StoryContent`: its beats, compiled components, name and poster, each narration and picture by key), its assets by key, and its page to download, for published, shared and own stories, null for anything the asker may not see. A published story's are the revision review approved, and an asset only one its content names. The site serves the content and assets as data no browser runs (`default-src 'none'; sandbox`), and the site's player plays them at its current build, so a fix to the player reaches every story, published ones included, without publishing them again.
- **Search and shelves** as above, with `counts` under the same query, by `searchGallery` over the published stories in one object.

`VIZMODE_STORIES=viewer` serves the contract from `ViewerRpc` alone (`src/viewer-stories.ts`): a person's own stories are real, the gallery is empty and says so, and sharing and publishing say they are not available and offer the story's exported page to download from its player.

## Sign-in and the viewer

The site has no sign-in of its own. It is served on the issuer's host, so it receives vizmode-auth's `__Host-vizmode-session` cookie, and asks `AuthRpc.siteVisitor` whose it is (`src/session.ts`). Signing in and out are vizmode-auth's `/signin?return_to=<a page here>` and `POST /signout`.

**The viewer never runs as vizmode.ai.** It runs code Claude wrote for each story, and same-origin script on the apex could act as the person: read the consent page, take its one-time handle and approve a client. So:

The site embeds a story as Claude embeds an MCP App view, with the same strict policy (`src/security.ts`):

- A story's page frames the site's player (`src/islands/StoryPlayer.tsx`) with `sandbox="allow-scripts"` and nothing else: an opaque origin, no forms, popups, modals or top-level navigation. A link the story offers (a source, or the owner's own download) it asks the page to open by postMessage, as an MCP App's `openLink` does, and the page opens only pages elsewhere and the owner's own downloads (`src/links.ts`).
- The viewer's relay (packages/viewer's `relay.ts`) answers the framed player's calls by postMessage, as an MCP host carries the in-chat view's calls: only its own frame, and only a viewer's calls about its own story: the state, an asset by key, live messages, and events. A finished story's page answers from packages/viewer's `ContentSource`; the owner's, live, from its session's `Connection`: the viewer API over HTTP, and its live socket.
- The site's player (`src/player.ts`) is the viewer itself: the in-chat view's code without the MCP App, built for the site (packages/viewer's `dist-player/player.html`, one file carrying its code and styles) at `/viewer/<digest>/frame`, its address a digest of its bytes, kept for good (`cache-control: public, max-age=31536000, immutable`). Its fonts and MathJax are chunks beside it, under `/viewer/lib/`, each named by its family and digest and kept for good too: the page around the frame fetches them for it (packages/viewer's `relay.ts`), the fonts as it starts and MathJax only for a story that typesets, and a picture that waits on one is never drawn without it. A deploy keeps serving the chunks earlier builds named for 30 days, for pages made before it (`scripts/chunks.ts`, `/viewer/lib/chunks.json`). What the page tells it is in the fragment (`#relay&session=…`, `#relay&story`), so its address is the same for every story. It is static and holds nothing private. Its CSP is `STORY_CSP`: the sandbox again, so it is sandboxed even opened on its own, and `default-src 'none'` with only inline script and style and data or blob images, fonts and media, and `connect-src 'none'`: it can reach nothing, and everything it shows arrives by postMessage. Every player on the site is this page, framed with the same sandbox: a story page's, an embed's and the home page's conversation.

The MCP App resource declares no `_meta.ui.csp`, so a host gives it the specification's default: no network, its own inline code. The site's policy differs in three ways: it states the sandbox in the CSP too, which a host applies only as the frame's attribute; it allows no `eval` (the viewer runs a story's components in its interpreter, as it does where a host refuses `eval`); and a story's document may be framed by any page (`frame-ancestors *`), since the embed page nests it inside other sites. The site's own pages may be framed only by the site, and the embed page by anyone (`EMBED_CSP`).

- The viewer API (`/api/explainers`, `/api/sessions/<id>/…`) goes to vizmode-mcp's `ViewerRpc.fetch` with the signed-in person in `x-vizmode-person`, which the site always sets itself and never passes through from a browser.

`packages/host-local/e2e/sandbox.e2e.ts` proves the boundary in Chrome, with the site's own sandbox, CSP and the viewer's build: a story's component tries `document.cookie`, `fetch('/authorize')` with credentials, `parent.document`, `top.location` and a form post, and each fails; no request reaches the site; the story still plays; the frame's address opened in a tab of its own is still an opaque origin; and the same holds with the player nested in the embed page inside another site. Run with `allow-same-origin`, it fails. `test/security.test.ts` fails if the sandbox attribute or the CSP ever changes.

Deploy the site and vizmode-mcp from one build: a viewer reloads itself when its build is not the one vizmode-mcp expects. `/auth/callback`, where mcp.vizmode.ai's old viewer sign-in returned, goes on to the page it names.

## Production

`production` in `cloudflare.config.ts`: the custom domain `vizmode.ai`, beneath vizmode-auth's path routes (`/authorize*`, `/oauth/*`, `/signin*`, `/signout*`, `/.well-known/oauth-authorization-server*`), which outrank it; every other path of the apex is this Worker's. www stays a vizmode-auth route that redirects to the apex. No resources, no Worker secrets, `workers.dev` and previews off. Its build takes one secret, `ASTRO_KEY`, the server islands' key, the same for every deploy so that a page from one deploy can still load its islands after the next; the deploy script reads it from `<private folder>` or the environment and refuses to deploy without one. It is deployed with the others by vizmode-mcp's `scripts/deploy.ts`, last: built here with `pnpm run build:production` in a folder of the deploy's own, then deployed from that Build Output by `cf deploy --prebuilt`, Cloudflare's CLI, which the adapter's Build Output needs (wrangler refuses one). `scripts/production.ts` checks it with them, and the Build Output against `cloudflare.config.ts` ([vizmode-mcp's README](../mcp/README.md#deploy-to-production)).

## Privacy and terms

`/privacy` and `/terms` are written from what the code stores and sends, in plain words. Two facts are for the operator to fill in, shown in brackets until they are: the operator's legal name (both pages) and the governing law (`/terms`), each a constant at the top of its page. They have not been reviewed by a lawyer.

## Visit statistics

The site's public pages may carry Cloudflare Web Analytics' beacon (`src/analytics.ts`): cookieless, storing nothing on the device, counting visits, referrers, countries, devices and Web Vitals in aggregate, so no consent banner. It needs the site's token from Cloudflare's dashboard, which is public: set `VIZMODE_WEB_ANALYTICS_TOKEN` in `env.production`. Unset, no page carries it. It never goes on `/mine`, `/s/…`, a story's page (`/story/…`, its owner's own page when they look at it), `/embed/…`, a story's player, or vizmode-auth's pages, and only the pages that may carry it allow its hosts in their CSP (`script-src https://static.cloudflareinsights.com/beacon.min.js`, `connect-src https://cloudflareinsights.com`).
