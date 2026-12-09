# Status

**Phase: building.** The user approved the plan on 2026-12-05.

- **Done:** steps 1 to 8, and the hosted service is live at vizmode.ai (see In flight).
  - **Claude Code:** the local loop works end to end. `vizmode serve` is the stdio MCP server. A browser window follows the session and plays every turn as one continuous video, so a turn arriving mid-play follows on instead of cutting in.
  - **Claude Desktop:** works. Each committed turn renders as an MCP App carrying the whole viewer, with no network. Turns from one reply play in order across their views, keyed on the views' own open, play and ended events.
  - **The player:**
    - a bar below the scene: one play/pause/replay button, a scrubber, captions, mute, fullscreen, and a chapters menu that marks the current chapter;
    - light and dark themes, following Claude's theme or the system's.
  - **Controls are scene nodes** (`Slider`, `Toggle`), placed and scripted like any other node. Any node can also be dragged directly (`"drag"`), following the path its props trace, such as a point along a curve. Moving any of them doesn't pause playback.
  - **Sessions survive restarts.** Every scene readout names its session, and `scene_open` reopens one by name.
  - **Feedback:** `scene_feedback` writes a Claude session's report to the server log.
  - **Diagrams and code**, from vizmode-test-2's report:
    - layout nodes (Row, Column, Grid);
    - Connector by id;
    - emphasis steps (focus, pulse, flow);
    - a Code component with animatable emphasis;
    - identifier word anchors;
    - a text-overflow lint (`notebooks/authoring.md`).
- **The record:** the user's sessions in Desktop and Claude Code have acted as authoring probes, and the feedback they produced is fixed (`notebooks/viewer.md`, `notebooks/scene.md`).
  - **Teaching on demand:** a small core in `scene_beat`'s description plus `scene_guide(topic)` for diagrams, code, math, interaction, 3d, motion and components (`notebooks/authoring.md`).
  - **3D:** `camera3d` and element `depth` for components, and `orbit` on any node, so the user turns a drawing by dragging, pinching or scrolling.
- **How testing works now:** the user asks other sessions to explain varied subjects with VizMode and forwards their reports. Each report is worked through in value order, then the session is told what shipped. See `notebooks/authoring.md`.
  - **Merged from delegated agents** (reviewed, checked and looked at; see `notebooks/authoring.md`):
    - clock params;
    - frames at a word, scene_film and param overrides;
    - Surface, Points and Axes3D;
    - the lint measuring drawn geometry, including mid-animation;
    - `at` offsets;
    - Plot reveal and clipping;
    - the vanishing-Plot and resvg-crash fix.
  - **A stale viewer bundle** reloads itself (browser) or says so (in-chat).
  - **Unknown props** are warned about.
- **Since then, all merged after review** (notebooks/authoring.md):
  - beat editing (replace any beat, remove the latest);
  - lint gaps: camera noise, crossings, hidden text, `within`, `inside` overflow, short arrows;
  - diagram parts: Callouts, `"node.part"` everywhere, `origin`, focus and pulse on parts, `rotate`, edge-side `at`;
  - story names (title the page);
  - the Play overlay tied to the audio lock;
  - a waiting turn rests at its start;
  - arrowheads ride their lines.
- **Since then, merged after review:**
  - agents H, I and J (authoring polish, layouts and motion, mechanisms), and the story timeline with Safari audio recovery (`notebooks/authoring.md`, `notebooks/scene.md`);
  - the overlay's Play now plays, a click off the chapters menu only closes it (a modal Radix menu), and a scrub snaps only within 8 px of a turn boundary.
- **Published:** github.com/vizmode/vizmode, public, MIT. History was cleaned before the first push (`notebooks/publishing.md`).
- **The backlog lives in GitHub Issues** (#1–#76), filed from the test sessions' reports. Small fixes are made directly, without an issue: a batch of 26 landed in `ec1a1e0` (`notebooks/authoring.md`).
- **A story can name its poster** (`"story": {"poster": {"beat", "at"}}`), for a gallery later (`notebooks/viewer.md`).
- **Next:**
  - **Step 9:** `host-cf`. The spike in `packages/host-cf/` is uncommitted. Don't deploy without asking.
  - **After step 9:** sharing, forking and a moderated public gallery (PLAN.md).

## Established

The evidence for each point is in `notebooks/foundations.md` and `notebooks/viewer.md`.

- **Voice.** The default is Elise (`EST9Ui6982FZPSi7gCHi`) on `eleven_v4_turbo`, the user's choice.
- **Narration.** ElevenLabs `stream/with-timestamps` returns a whole line with character timings in 0.46–1.0 s. The voice's pace is about 2.9 words a second.
- **Math.** MathJax 4 renders TeX to SVG paths with keyed terms in 2–9 ms, and resvg rasterizes the result, so the evaluator is isomorphic.
- **MCP Apps in Desktop.** The host:
  - makes a view per tool call, often only after the whole reply has finished;
  - runs two server processes (claude-ai and local-agent-mode);
  - allows no `unsafe-eval` and no network from the view, so components run under sval there;
  - reports `theme` and `displayMode` in the host context.
- **Claude Code** does not render MCP Apps. Its browser window is the viewer.
- **Desktop caches the viewer** from when its server started. A rebuilt viewer shows only after quitting Desktop (⌘Q) and reopening it.

## Open

- **iOS.** Unknown whether the Claude iOS app renders MCP App views. A local server can't serve it in any case.

## In flight

Updated 2026-12-07, morning. Agents work in worktrees, up to five at a time, and each merges only after review of its pictures and tests. Every merge is recorded in `notebooks/`.

**Live at vizmode.ai:**
- **Story pages and the player:** the single story page; the player split by weight (a 790 KB core, MathJax and fonts as cached chunks); clickable citations with a sources card.
- **The gallery:** FTS5 search with ten shelves; votes, view counts, and Popular/Top/Newest ranking.
- **Accounts:** handles and /@handle profiles; the Account page with Plan and usage; deletion (cancels any subscription first; a deleted account's surviving tokens are refused).
- **Billing groundwork:** metering and hourly limits; Stripe built and off; production allowances an interim 1,000,000 characters.
- **The site:** one design system with axe clean; install links verified against each client's docs (/mcp); server icons.
- **Feedback triage** on the Worker (`review feedback …`); the six hosted reports so far are cleared to their issues.
- **Authoring:**
  - whole-node opacity and a Bundle node;
  - patching beats (`edits`), forgiving timing words, anchor rings;
  - component helpers, figures (poses, riding, young, moods) and 34 icons;
  - maps that travel, Card and rundown, ring markers;
  - a scene-spanning scrubber (`scrub` params);
  - morphs about pivots;
  - faults told plainly.
- **The in-chat view:** playback events sent in order.

**Since the morning, also live:**
- the gallery standards page (/standards) and the review agent (a Workflow, shadow mode, off until `ANTHROPIC_API_KEY`; Haiku by default; eval harness ready);
- review that covers every public field, with changes waiting while the gallery keeps the approved version;
- no empty stories in My stories, and untitled ones headed by their first line;
- story links for clients without views (Claude Code, Codex, Gemini CLI);
- a leaner site player;
- the length badge on gallery posters;
- idle pages releasing the audio output, and the silent-switch setting (#28, part);
- "Visually explain…" as the home page's first prompt.

**Built, not merged or deployed:** work accounts on the website (PLAN.md, "Work accounts on the website"), on branch `work-accounts`: a sign-in link from the in-chat view's "Open on vizmode.ai", the confirm card, 8-hour site-only sessions, no gallery for work accounts, 180-day retention, the maintainer's block and proof, and the privacy and terms texts. notebooks/hosting.md has what was verified and what only claude.ai can. After deploying: `pnpm --filter @vizmode/mcp review member retention --yes` once, then Claude's connection test with a Team organization.

**Built, not merged or deployed:** publishing a series publishes its stories (notebooks/hosting.md, 2026-12-08), on branch `series-publish-all`: one license and credit for all, the nearest license a copy may take, one action against the publishing limit, stories past the day's reviews waiting their turn on the studio's alarm, and Unpublish asking whether its stories go too. Deploying adds a studio migration (`series-queue/0001`) and no Durable Object class.

**Built, not merged or deployed:** public reads leave the PublicDomain (notebooks/hosting.md, 2026-12-08), on branch `public-reads-off-durable-objects`. The PublicDomain is the writer only and mirrors each change to a global D1 read model through a trigger-filled outbox. Revocations go to D1 and the edge first. Every visitor's read reaches D1 and R2 alone. Shared stories play R2 snapshots. Revisions have immutable addresses. The site keeps public pages at the edge, purged by tag. After deploying, run `review reads backfill --yes` and `review reads verify` at once. The edge cache turns on only once the owner adds a `CLOUDFLARE_PURGE_TOKEN` secret (Zone → Cache Purge) and deploys again; until then nothing is kept at the edge.

**Running:** nothing.

**Known:**
- **WebKit e2e clicks** misplace while this Mac's display sleeps in a mirror set; tests press keys instead.
- **After a deploy, run `pnpm build`** before e2e: the deploy leaves the site's build in production, and the stack now says so.

**Waiting on the user:**
- **Series (#163):** a preliminary design to approve or change (PLAN.md, "Series"; reasoning in notebooks/hosting.md, 2026-12-08). Two questions are open there: whether the AI may make a series unasked, and where a story's series goes on a phone.
- **The review agent:** the Anthropic key, and a few mild but unambiguous unsuitable examples in `~/.config/vizmode/review-eval/` so the eval can measure false approvals; then `pnpm --filter @vizmode/mcp review-eval --yes`.
- **macOS Safari:** allow remote automation (`sudo safaridriver --enable`) to verify #28 there.
- **Paying for voices (#104):** credits are deployed with billing off: free minutes each month, packs ($5 for 30 minutes, $10 for 70, $20 for 150) through one-time Checkout, and opt-in auto top-up, with no subscription (notebooks/costs.md, 2026-12-08). Waiting on a yes on the prices and the account page, and a Stripe test-mode account and its two keys (packages/auth/README.md, "Billing"). No product or price needs making in Stripe; the webhook endpoint needs the user's yes.
- **Promo codes:** built on branch `promo-codes`, not merged or deployed: free minutes or a discount on one pack, made with `review promo` in production storage only, redeemed on the Account page (notebooks/costs.md, "Promo codes", 2026-12-08). Waiting on the user's eye on the code field and discounted packs. Deploying adds a Durable Object class; once billing is on, the webhook endpoint also needs `checkout.session.expired` and `checkout.session.async_payment_failed`.
- **Anthropic's connector directory:** its policy excludes text-to-speech without written permission. Ask Anthropic, or list a voiceless variant.
- **OpenAI's directory:** forbids upgrade prompts, which VizMode's usage text gives.
- **The asset sweep:** a yes on `review assets seal`, which is permanent.
- **A real iPad:** confirming video downloads and Share in claude.ai.
- **The terms:** the operator's name and jurisdiction, and the lawyer's list in notebooks/hosting.md.
- **Work accounts' privacy and terms texts:** "If your organization connects you" in both, for the user's review.
- **ElevenLabs:** the resale terms.

## Tree

- **Committed** on `main`, pushed to `origin` (github.com/vizmode/vizmode).
- **Local only:** `packages/host-cf/`, the first Cloudflare spike, ignored by git and outside the workspace; superseded by `packages/mcp`.
- **Local only:** a backup branch of the history before the cleanup. It holds what the cleanup removed, so it must never be pushed.
