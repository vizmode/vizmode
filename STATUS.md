# Status

**Phase: building.** The plan was settled on 2026-12-05.

- **Done:** steps 1 to 9; the hosted service is live at vizmode.ai (see In flight).
  - **Claude Code:** the local loop works end to end. `vizmode serve` is the stdio MCP server. A browser window follows the session and plays every turn as one continuous video, so a turn arriving mid-play follows on instead of cutting in.
  - **Claude Desktop:** works. Each committed turn renders as an MCP App carrying the whole viewer, with no network. Turns from one reply play in order across their views, keyed on the views' own open, play and ended events.
  - **The player:**
    - a bar below the scene: one play/pause/replay button, a scrubber, captions, mute, fullscreen, and a chapters menu that marks the current chapter;
    - light and dark themes, following Claude's theme or the system's.
  - **Controls are scene nodes** (`Slider`, `Toggle`), placed and scripted like any other node. Any node can also be dragged directly (`"drag"`), following the path its props trace, such as a point along a curve. While the viewer holds one, the story holds, and goes on from there when they let go; it never pauses. A line before one can rest (`"rest": true`), leaving a short quiet to reach it.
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
- **Step 9, the hosted service,** is built and live at vizmode.ai as `packages/mcp`, `packages/auth` and `packages/site`, with sharing, forking, the reviewed gallery and series (see In flight). The `packages/host-cf/` spike it grew from is superseded.
- **Next:** step 10, demo polish, and the backlog in GitHub Issues.

## Established

The evidence for each point is in `notebooks/foundations.md` and `notebooks/viewer.md`.

- **Voice.** The default is Elise (`EST9Ui6982FZPSi7gCHi`) on `eleven_v4_turbo`, chosen for its inflection over Flash v2.5's lower latency (PLAN.md, "Timing is semantic").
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

**Live in production since 2026-12-10** (from `git log` on main through `970f2809`; each change has its notebook entry):

- **Out of voice minutes:** the player's "Captions only" pill and sheet, the account badge and menu row, the Account page's states, and Claude's one-time line; those lines are narrated when the owner asks, since 2026-12-11 (below; notebooks/costs.md).
- **Narration waits for its voice:** the player waits on the server's word of each line instead of a 4-second timer, a stalled speech request fails after 20 s of silence, and Play during the wait plays at once with captions (notebooks/viewer.md).
- **Pronunciation per occurrence:** `<say ipa="…" as="…">word</say>`, sent as quoted IPA on Eleven v4, with the story lexicon as the fallback (notebooks/foundations.md, the measurement).
- **Fonts for the world's scripts** (#208), loaded only when a story writes in them, in browsers and on the server; number formatting (#195); Strands drawn partway (#204); Callouts that hold still and resolve crossings (#189, #190); warnings that name the cause (#192); component edits reaching earlier beats (#187); key props in the manual (#198); checks by id with a strict `"checked": true` (#185, #186).
- **The site:** /changelog (50 entries by 2026-12-12); /docs; the header with Add to AI as its button; security.txt; Download moved into Share; iPhone fullscreen; the terms' 14-day notice and refund of unused bought minutes.
- **The directory:** every tool annotated (read-only unless it changes or loses something the user has), scene_series split, and **`https://mcp.vizmode.ai/sandbox`**, the sandbox, the endpoint for Anthropic's Connectors Directory: it calls no third party (no ElevenLabs, no picture fetched by address), never generates speech, and plays narration already recorded with the full connector (notebooks/hosting.md, 2026-12-11; `/unvoiced` before it, which nothing used). The full server with narration stays the custom connector. The owner emailed mcp-review@anthropic.com about narration.
- **Infrastructure:** CI split into six balanced shares (about 2½ minutes); tests leave no temporary folders (#184); main deploys itself once CI passes it (`ci.yml`'s `deploy` job, then a smoke test); a deploy by hand goes through the CI gate or a stated `--skip-ci` reason.

**Live in production since 2026-12-11, overnight** (from `git log` on main through `ae16f8ee`; each has its notebook entry):

- **Drafts (#209):** `scene_beat` with `"draft": true` keeps an invisible draft by id, `{"draft": id, "edits"}` revises it, `{"commit": id}` publishes exactly it. `scene_check` and `"checked"` are gone, and `scene_beat` is titled "Write a beat", so **the directory portal needs a re-sync** (the owner's step).
- **Edits by step (#188):** `{"step": n, "old", "new"}` and `{"step": n, "remove": true}`; a draft's inspection words that can't be drawn leave a note, never refuse the call.
- **Readouts list what changed (#179)** after a story's first commit; scene_get gives the whole. Same-scene readouts about 39% shorter.
- **Params (#178):** a new scene drops the params nothing in it reads (kept hidden, so committed stories draw identically); `null` removes a param as the beat ends; `{"animate": {"a": 1, "b": 0.5}, "ease": "snap"}` sets several at once.
- **Motion whose speed changes (#197):** integrating params; a Toggle on a number param glides. `via: "arc"` is still open on the issue.
- **Drawing:**
  - lint gaps and `"overlap"` (#193);
  - plot curve labels beside the axes (#196);
  - one layout box, widths met, the placement's pivot, the Sun's disc, the title's carry (#194);
  - Callouts revealed one by one, one label for several parts, labels on a point, set by key into any keyed list (#191);
  - connectors that meet what a node draws and spread along a shared side (#180);
  - white knobs and thumbs in both themes (#213).
- **Reliability:**
  - retries follow state (#211);
  - deploys build the site for production in a temporary folder (#212);
  - three viewer races load exposed (#210): a turn lost while a window connects, a turn a catch-up took away, a voice's word missed. The live e2e now passes 29/29 under heavy load.
- **The changelog** gained four entries: curve labels, motion that speeds up and slows down, labels that arrive as they're named, arrows that leave a box side by side. `vizmode film --light` draws films in the light theme.

**Live in production since 2026-12-11, through the day and into 2026-12-12** (from `git log --first-parent` on main, `e712e2ac..10b32730`; the last deploy, `10b32730`, at 00:20:23 on 2026-12-12; each change has its notebook entry). Nothing is in flight.

- **Editing a story through change sets** (PLAN.md, "Editing a story through change sets"; notebooks/authoring.md): `scene_beat` inserts (`{"before": slug, …}`), replaces, removes and moves beats, named by slugs, in one atomic call, with the seams quoted and unbounded undo. `scene_remove_beat` and `scene_reset` are folded in, and `scene_series_change` keeps only order and naming; a story joins or leaves a series by `{"story": {"series": …}}`. Tools were removed, so **the directory portal needs a re-sync** (the owner's step).
- **Narration on request** (notebooks/costs.md, 2026-12-11): past lines are never voiced on their own. The owner narrates a story from its captions popover, at a shown cost; every line says why it has no narration; the "Narrate new beats" switch sits on the Account page alone, and the account menu is exactly as before it.
- **A voice for each story**, from VizMode's own catalog (`packages/core/src/voices.ts`), Elise the default.
- **`scene_open`** finds the person's own stories by session name, link or title words from any conversation; another person's private story is indistinguishable from a missing one (notebooks/hosting.md).
- **The sandbox, `/sandbox`** (`/unvoiced` before, removed): no ElevenLabs, no picture fetched, base64 pictures and recorded narration still play.
- **Drawing:** the standard Circuit (#201) with labels clear of a light's glow; fields whose zero is clear in both themes, memoized renders and a slow-render warning (#199), weighed against a phone budget that was never measured on a device, so speed work against it is stopped until devices are measured; drawing a beat's parts before it plays was removed for that reason (2026-12-17, notebooks/authoring.md); data components import (#200); regions that no longer crash the renderer (#214); drawings identical on x86-64 and Arm, with a CI lane (#168).
- **Reliability:**
  - the hosted socket's races (#210);
  - one alarm for every concern of a Durable Object, the earliest winning (`packages/mcp/src/util/alarm.ts`): a view counted while the public alarm ran was put off to the day's end, and the poster pushed a story's whole alarm (notebooks/hosting.md, 2026-12-11);
  - with-temp.ts's signal race;
  - tests made load-proof: the voice gate (#215), the narration e2e's hold, the sandbox's audits, auth's tamper;
  - a file a test writes in place is temporary (`tempPath`).
- **The changelog** gained fields in both themes, narration when you choose, and circuits; the day's date stands level with its first entry.

**Live in production since 2026-12-12, 09:55:51** (`48047bf8`; each has its notebook entry, `notebooks/authoring.md` unless named):

- **Molecule** (#202): ball-and-stick molecules in 3D shaped by VSEPR, with charges, dipoles and live angles; guide `diagrams/molecules`.
- **UnitChart** (#203): hemicycles, grids, stacks and sampled dots, against Bar's thresholds; guide `diagrams/counts`.
- **Eras** (#207): Scale runs either way, in rows, with a readout; a Timeline with a `range` lines up under it.
- **Planet** (#206): axis and poles; lit from a squashed orbit's depth, read through `RenderContext.riding()`.
- **Helpers** (#181): a lost packet on a flow, Brace over several parts, Box `shape: "cylinder"`.
- **WebKit videos in sync** (#216, notebooks/ci.md): the priming is measured with the config the file carries.
- **Feedback triage:** seven old local reports cleared; rundown cells, a scene's opening linted, TeX in expression strings, and more.

**Live since 2026-12-12, 22:24:17** (`2b7847e3`, through CI; smoke passed; each has its notebook entry, notebooks/ci.md unless named):

- **A menu's trigger, pressed with the menu closed, opens it** (`useClickToo`, viewer and site): on a loaded machine a quick press on Chapters after Escape could leave it shut.
- **`vizmode serve` ends when its client closes its input**, with no signal (local).
- **The e2e suites sleep no fixed time:** they wait on the state they check, settle on `settled.ts`, and move the page's clock for timers; what remains (polls, measured windows, security absence windows) says why. The player's dropped presses under load were Chromium discarding input to a just-moved cross-origin frame, and an Escape before the menu could hear it: 0 of 24 under load once handled.
- **Seen, not caught:** the in-chat view that never draws (0 of 12 under load on GitHub); its failure now names any tool call the host never answered.

**Live since 2026-12-12, 11:15:53 and 13:26:51** (`1247057e`, `30d8215e`):

- **Symbols** (#161, notebooks/viewer.md): fallback fonts for UI and terminal symbols, loaded only when used; pieces that join across lines fill Code's rows, and along a line a run of blocks or box strokes has no seams (#218).
- **Map's globe** (#205): orthographic, turnable; territories turned about a pole in every projection. Follow-ups are #217.
- **Billing ready, still off** (#182, notebooks/costs.md, "Billing under Managed Payments"): Managed Payments in Checkout, thin events, fraud warnings, disputes, random idempotency keys; auto top-up removed; Stripe's webhook addresses checked nightly. **The owner's step:** one sandbox run with Stripe test keys (the notebook lists it); and whether the packs' prices absorb Managed Payments' 3.5%.
- **`scene_guide` search** (notebooks/authoring.md, "Decided: the full manual stays, with search"): `{"search": "Callouts"}` returns a component's whole reference and its guide section; any words find the matching sections across the manual and guides. A summary manual was built and measured against the full one by an authoring eval (Sonnet 5.5, 4 runs per case, $43.8 in all): 14 of 48 first beats clean against 21 of 48, so the full manual stays, pointing to search for props. Tolerating what has one meaning (`"draft": "true"`, `"at": "start"` on a line, `cite: null`, `place` on an add step, a poster naming the beat it plans next) took replayed first-beat refusals from 54 to 29 of 137; phrase anchors in `at`. The eval: `pnpm --filter @vizmode/mcp manual-eval --yes`.
- **Reliability:** the viewer's prefs save in turn (an ENOENT under two views); the in-chat view's event tests wait on arrivals, not a clock.
- **The changelog** gained counts, eras, molecules, seasons, a turning globe and terminal symbols.

**Live since 2026-12-12, 19:19:00** (`78aaaeb4`, through CI; the smoke test passed, and the read model verified with 0 differences; each has its notebook entry):

- **Map** (#217): its world drawn once while territories move; a node at a place behind the globe fades. A part kept apart that spreads its props now also keeps which props it was given, so a later show giving a prop the first lacked draws it again (2026-12-16).
- **A tamper-evident audit trail for billing** (#183, notebooks/costs.md): ledger entries hash-chained, logged to the directory, anchored daily, reconciled daily, verified by `review audit`. The anchors' bucket `vizmode-audit-anchors` exists with its 3,650-day lock and is bound; the first anchor was written 2026-12-13. **The owner's step:** give the Stripe restricted key Balance read (Stripe's dashboard only). The ledgers' 841 earlier entries were told to the log with `review audit tell --yes`, and 2026-12-11's voice then matched exactly (46,883 characters billed, 46,883 spent); the next daily anchor attests them. The ledger's SHA-256 is @noble/hashes, in `util/sha256.ts`, apart from the Workers-only primitives.
- **A real-Safari lane** (#169, notebooks/ci.md): an exported story in macOS Safari and an iPad simulator's, nightly and by hand on GitHub, where both jobs passed on their first run. Local desktop runs pass only sometimes: Safari's WebDriver drops clicks while another app is in front.
- **Narrate's badge** no longer comes back with a late answer to the request (it stayed until a reload). Three host-local tests that failed on GitHub's runner one run in two are fixed at their mechanism (notebooks/ci.md, 2026-12-12 evening).
- **The sources card's swipe** is measured to the finger's last move, not the `pointerup`'s point, which the iPad simulator's touches give as (0, 0) (notebooks/viewer.md).
- **A muted story started with no gesture plays**, on the page's clock until its audio can run, instead of Pause over 0:00 (notebooks/viewer.md).

**In flight:** nothing. The faster app and live e2e (medians 1,435 → 863 s and 805 → 487 s) pass on GitHub. Temporary branches `flake-share`, `flake-draw`, `no-sleeps`, `gate-main`, `safari-lane` and `safari-followup-partial`, and the local `safari-lane-first-version`, served this evening's runs and can go.

**Known:**

- **WebKit e2e on this Mac:** while the display sleeps, Playwright's webkit-2388 sends clicks off target, and `launchWebkit` falls back to webkit-2359 (notebooks/ci.md, 2026-12-11). Videos made on 2359 were 2112 samples late until #216's fix (live 2026-12-12).

**Next:** #183 (the billing audit trail, after #182), #217 (Map's world kept drawn; hidden anchors), #169 (a real-Safari lane: needs `safaridriver --enable`, the owner's sudo), #105 (directory listings: the owner's submissions, with `/sandbox`; `/unvoiced` no longer exists).

**The manual sits at its 45,000-character budget:** any addition must pay for itself, or move detail into guides.

### Earlier, through 2026-12-09

Updated 2026-12-09, from `git log` on main (through `7f46aca`) and the notebooks. Agents work in worktrees, up to five at a time, and each merges only after review of its pictures and tests. Every merge is recorded in `notebooks/`.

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

**Merged on main since 2026-12-07** (each in its notebook):

- **Work accounts on the website** (`97dd97a`; PLAN.md, "Work accounts on the website"): a sign-in link from the in-chat view's "Open on vizmode.ai", 8-hour site-only sessions, no gallery, 180-day retention, the maintainer's block and proof. After its first deploy: `pnpm --filter @vizmode/mcp review member retention --yes` once, then Claude's connection test with a Team organization; neither is recorded as done.
- **Series** (#171 to #173, `ab406b2`, `65a1892`, `afe0294`): the curated studio's, a person's own on the site, and the AI's `story.series`. Publishing a series publishes its stories (`952a10c`). The "How VizMode works" series of eight curated stories is in the gallery, brought up to date on 2026-12-09 in place with `review import --into` (`4abfbc3`), which keeps a curated story's address, votes and views and sends the change through review.
- **Public reads leave the PublicDomain** (`ff14132`; notebooks/hosting.md, 2026-12-08): the PublicDomain writes and mirrors to the D1 read model, visitors read D1 and R2 alone, shared stories play R2 snapshots, and revisions have immutable addresses. Production serves revision addresses (seen 2026-12-09), so it is deployed, and the gallery reads from D1, so the backfill ran. The edge cache stays off until the owner adds `CLOUDFLARE_PURGE_TOKEN` (Zone → Cache Purge) and deploys again.
- **Voice minutes as credits** (#104, `2a854a0`) and **promo codes** (`9ba8c79`), billing still off (see To do).
- **The census,** `review stats` (`2c8ccf1`).
- **Review tooling** (`8ebddcf`): an import's dry run counts changed beats and lines and says who decides; a decline can be marked withdrawn, not about content, and agreement leaves it out; `review agent --disagreements` lists the rest (3, all cautious holds of 2026-12-07).
- **Authoring fixes from a 7-story series** (`a2f88cb`): the changed-component warning names the beat whose bare replace works, a replace may carry only `story`, a part drawn unseen gives its outline to what aims at it, `region` holds with `at`, and the containment check follows paint order. Pronunciation guidance writes respellings in lower case and says the voice reads capitals as letters (`edcfdb0`).
- **The browser lane** is green on mcp and host-local (`e611b60`, notebooks/ci.md, 2026-12-09); auth's job waits on GitHub's macOS runners.
- **Five red teams:** sign-in and accounts, the MCP service (per-person engine isolates, CPU limits, a 256 KB argument cap), privacy, the site and billing, and the code sandbox; and secrets and the supply chain in CI (notebooks/security.md).
- **CI** (`7e3eb80`, notebooks/ci.md): a fast lane on every push, a browser lane on main, a nightly production smoke test, and a deploy gate; then a green browser lane (`478ef50`).
- **Tests that never call ElevenLabs or Anthropic** (`7551a73`): a fake voice and a network guard.
- **Authoring,** from the test sessions and thirteen hosted stories (notebooks/authoring.md): errors that teach (#158), drafts on scene_beat, kept by id and committed without resending (#156, #209, which replaced scene_check), lean readouts (#157, #174), code in narration (#162), `scene_new` carrying components (#170), sequence diagrams, two rounds of standard components, guides in parts, refusals that keep nothing, a stricter check (`323664b`), and an engine process that must start in 20 s or say why (`054a5a8`).
- **The player:** it rests at the end after End on the scrubber; at the end of everything a view has, the button is Replay at once, and Play again when a beat comes, with no timer (`0768696`); stories do no work while unseen; an early Play is held.

The deployed commit is not recorded in the repo. Deploys go through the gate from a clean, pushed HEAD that passed CI.

**Built, not merged or deployed:** `review import <session> --into <gallery id>` and `review series words <page>`, on branch `review-import-into` (notebooks/hosting.md, "Updating a curated story", 2026-12-09). It imports a local session as the new revision of a curated story, keeping its ids, votes, views, series, category, license and credit. The change goes through review as a person's published change does. `--dry-run` says what would change. It needs no migration or new class. It is the way to update the eight "How VizMode works" stories without new addresses. Their redrafts are on branch `how-vizmode-works-update`, not yet voiced.

- **WebKit e2e clicks** misplace while this Mac's display sleeps in a mirror set; tests press keys instead.

**To do:**

- **The directory portal:** re-sync it, since change sets removed `scene_remove_beat` and `scene_reset` and narrowed `scene_series_change`, and `scene_guide` gains `search` once the manual work deploys (the owner's step).
- **Series' discretion eval:** run 2026-12-08 (`pnpm --filter @vizmode/mcp series-eval`, one run per model): Haiku, Sonnet and Opus each 4 of 4 expected, $4.88 in all. Haiku grouped the vaccines series but didn't say so. Report: `~/.vizmode/series-eval/2026-12-09T00-41-07-797Z/report.md`; notebooks/authoring.md.
- **The review agent:** the Anthropic key, and a few mild but unambiguous unsuitable examples in a private folder outside the repository, given with `--private`, so the eval can measure false approvals; then `pnpm --filter @vizmode/mcp review-eval --yes`.
- **macOS Safari:** allow remote automation (`sudo safaridriver --enable`) to verify #28 there.
- **Paying for voices (#104, #182):** credits are deployed with billing off: free minutes each month, and packs ($5 for 30 minutes, $10 for 70, $20 for 150) bought once through Checkout under Stripe's Managed Payments (Link the seller of record, tax added on top), with no subscription and no auto top-up (notebooks/costs.md, 2026-12-08 and "Billing under Managed Payments", 2026-12-12). Ready to turn on but for one step needing the owner's Stripe sandbox keys: activate Managed Payments, a restricted key and a thin event destination (packages/auth/README.md, "Billing"), then buy one pack end to end in the sandbox. No product or price needs making in Stripe.
- **Promo codes:** merged (`9ba8c79`): free minutes or a discount on one pack, made with `review promo` in production storage only, redeemed on the Account page (notebooks/costs.md, "Promo codes", 2026-12-08). The code field and discounted packs are to be looked at.
- **Anthropic's connector directory:** to be submitted with the sandbox, `https://mcp.vizmode.ai/sandbox`, once it is deployed; Anthropic's answer on narration awaited.
- **OpenAI's directory:** forbids upgrade prompts, which VizMode's usage text gives.
- **A real iPad:** confirming video downloads and Share in claude.ai.
- **The terms:** the operator's name and jurisdiction, and the lawyer's list in notebooks/hosting.md.
- **Work accounts' privacy and terms texts:** "If your organization connects you" in both, for the user's review.
- **ElevenLabs:** the resale terms.

**Anatomy, 2026-12-13, live since e072b2f7** (PLAN.md, "Anatomy for patient explainers"; notebooks/anatomy.md): the `Anatomy` component draws 13 figures from two open sources, BodyParts3D and the Human Reference Atlas (CC BY 4.0, credited per source in a story's sources).

- **The figures:** the heart and its four-chamber cutaway; the lungs, cut open, and the airways; the kidneys and urinary tract; the digestive tract; the liver; the brain by lobe; the eye in section; the leg's bones; the knee from the front and the side.
- **Parts are keyed** for labels, highlight, hide and colors. Figures take `at`. Every part keeps its own colors in both themes.
- **Loading:** from disk locally, as player chunks in browsers and the Worker engine, and carried in exported pages.
- **Guide:** `diagrams/anatomy`.
- **Next:** liver segments, the skeleton and joints with landmarks and real units (#228), reproductive organs, skin.
- **Known gaps:** BodyParts3D has no lung tissue, liver, menisci or cruciate ligaments (the Atlas fills the first two). A downloaded video without a sources card doesn't carry the credit yet.

**Up next, 2026-12-13** (notebooks/viewer.md): a story's end in a series offers the next story and up to two after it, beside its sources card rather than instead of it; one Play next on a phone; on the story's page and in its embed, never in chat or an export; only stories the viewer may see.

**Narrate on vizmode.ai, 2026-12-13** (notebooks/hosting.md): the sandbox's captions popover offers "Narrate on vizmode.ai". It opens the story's page (through a work account's sign-in link where needed) with its Narrate choice already open, and a second press there narrates. Nothing is generated from the chat.

**The gallery's shelves, 2026-12-13, live since 7782c325** (notebooks/hosting.md): eleven categories.

- **Health and medicine** is new, and holds the TKA series, knee alignment, scoliosis and the heart. Science is now "Science and nature" and language-and-writing is "Books and writing"; ids never change.
- **The Nightly** moved from History to News and society.
- **Moves:** the maintainer moves a published story or series with `review shelve <id> <category> (--dry-run | --yes)`, at once and without review.
- **Search:** the index rewrites itself when the labels change.

**Docs, 2026-12-13, live since 5252b9e0** (notebooks/hosting.md): /docs is a small site, linked from the header.

- **Using VizMode** comes first: Start here (a question is enough, three prompts above the stories they make), What to ask for, Stories and series, Sharing and publishing, Narration.
- **Reference** follows: Connecting and sign-in, Tools, Your data, Troubleshooting.
- **Old links:** `/docs#…` anchors land on their new pages.
- **Deploy:** two CI failures on the way were real and fixed: a hand-built `<details>` menu, and the static pages' one CSP line past Cloudflare's 2,000 characters, now a rule per page with scripts of its own (notebooks/hosting.md). 5252b9e0 went out with CI green and one E2E job red: the local narration test, which nothing in the diff reaches and which passes locally (#239).

**Docs screenshots, 2026-12-13, live since 3c11c04b** (notebooks/hosting.md): ten shots of the interface in the docs, each drawn in light and dark, with the page showing the reader's theme. `pnpm --filter @vizmode/mcp docs-shots` draws them all from a seeded local stack in about three minutes; run it again after an interface change. `site/test/docs.test.ts` holds every shot shown to both themes, and every shot drawn to a page.

**#239 fixed** (notebooks/hosting.md): a press on the player's bar while the story loaded was held and turned into Play, so captions (and Share, mute, chapters) did nothing on a slow machine. Only a click or Enter on the scene, Play or the scrubber is held now, and Space anywhere. A new test in `interface.e2e.ts` fails without the fix. With it, E2E on CI passed for 3c11c04b, its first green run since 7782c325.

**From the knee series' report** (notebooks/authoring.md): scene_frame draws a draft that names its beat, and a sweep keeps its region. **Backlog triaged 2026-12-14** (issues #219 to #238, from the knee series and githost's sessions). Declined, each with its reason on the issue: #223 boolean shapes, #229 clinical sign-off, #230 printed handouts, #233 series places, #236 per-line pronunciation, #227 text on a phone (stories read well on phones). Narrowed: #220, #221, #225, #228 (to the knee and hip; its reason, waiting for stories to ask, was wrong and is corrected on the issue) and #238. Kept, in working order: #235 (check defects), #219 (a rest after a line, and holding while a control is held, as the owner decided), #222, #232 and #234 (drawing defects, reproduced first), #224, #226, #231, #220, #237, then #221, #225, #238 and #228. #105 and #182 wait on the owner.

**2026-12-14, live since d67d2630** (deployed after CI and every browser suite passed on GitHub; smoke passed; the read model needed no backfill):

- **The backlog of 2026-12-14** (#219 to #238): fourteen issues closed with what landed in each: rests and holds while a control is held (#219), drafts read back and discarded (#220), Angle (#221), group opacity (#222), Callouts (#224), Table's backing (#225), carry's params (#226), the knee and hip (#228), `"reach": "story"` (#231), connectors' routes (#232), Sequence (#234), replaced beats and exact `at` words (#235), the story's sheets (#237), measured text (#238).
- **The encyclopedia of visuals, steps 1 to 3** (#240; PLAN.md; notebooks/assets.md): figures are immutable, content-addressed assets (`/catalog/<name>/<version>.json`, R2 with a D1 FTS5 index; locally a seed, a cache and an index on disk); stories pin versions; `scene_library {"assets": …}` searches. The whole skeleton is 58 figures and 201 bones. The catalog publishes before the Workers in every deploy (72 assets live).
- **Dependencies** in pnpm's catalog, each at its latest compatible version; the site keeps TypeScript 6 (`catalogs: astro:`) for @astrojs/check. The superseded `packages/host-cf` spike is deleted.

**Live since 2026-12-14, evening** (`27d56d14`; CI and every browser suite passed; smoke passed; 155 assets in the catalog's index):

- **Every body system** (#240 step 4; notebooks/anatomy.md): the heart and vessels, lungs and airways, kidneys and urinary tract, digestive tract and liver (33 figures, step 4a), the brain and spinal cord, eye, ear, reproductive organs and the right side's muscles (52, step 4b). A stray check finds any part lying apart from its figure; a faint neutral skeleton stands behind organ figures; label dots stay on their own part. The old `brain` is retired (it called a lobule white matter); its pinned version is kept. Skin has no figure: both sources hold it as one surface. The knee's soft parts (#240 step 4, the Atlas where BodyParts3D lacks): `knee_joint`, `knee_joint_side`, `knee_menisci` (from above) and `knee_cruciates` (cut down the notch), right and left, drawn wholly from the Human Reference Atlas's knee, which does not register with BodyParts3D's bones (each bone 2.5–3.6 mm apart at the median once fitted alone, the knee 8–17 mm as one); the menisci and femoral cartilage are the Atlas's, the ligaments, tendons and the tibia's and kneecap's cartilage placed by rule on its own attachment sites and surfaces; its kneecap is seated in its groove (moved 6.8 mm back), and every band is checked to meet its bones as drawn. `liver` is redrawn with its quadrate lobe, its old version kept.
- **Search** (notebooks/assets.md): a figure wholly of the parts named ranks above one they are only in (each part's share of its drawing, measured as the index is built); "of the back" is a place, met only by regions; a system's word is met only by a figure of that system; a figure is named only by the query's own words.

**Live since 2026-12-15, 01:23 UTC: the site on @astrojs/cloudflare 15, deployed by `cf`** (`b0374298`; notebooks/hosting.md, 2026-12-14): `cloudflare.config.ts` for the site, and `cf deploy --prebuilt` for its Worker, signed in through `cf`'s own profile, `vizmode`, which reaches only wrangler's account. The first attempt stopped before uploading: the deploy asked `cf` about its sign-in from the site's folder, where `cf` loads the site's config, and read the config's refusal as no sign-in. It now asks from the repository's root. Two WebKit timing checks in host-local's #219 test now judge the rest and the hold, not paint timing (notebooks/ci.md). The deploy's echo hides the account id. GitHub's OAuth app logo is unpadded (`brand/kit/upload/vizmode-oauth-github-512.png`), since GitHub's badge pads it.

**The brand kit is rendered by one script** (`pnpm --filter @vizmode/mcp brand`, notebooks/hosting.md): every PNG and ICO in `brand/kit/` comes from the SVG masters in `brand/kit/svg/` with resvg, held by `packages/mcp/test/brand.test.ts`. The on-ground files gained the clear space they lacked, the social card is drawn rather than screenshotted, and the duplicate masters in `brand/mark/` and `brand/icons/` are gone. Only the two page mocks in `brand/applications/` are screenshots.

**Species as assets, deployed 2026-12-14** (#240 step 5a; notebooks/assets.md): family `rig`, kind `species`, a body plan's build as data. Quadruped and Avian take `"asset": "<species>"`, pinned as figures are, the node's own props over the build. Eleven species are vetted in both themes: dog, house mouse, brown rat, red fox, cat, horse, cow, rabbit, barn owl, bald eagle, chicken. Search finds them by their names and by their NCBI taxa ("canid", "rodent", "bird of prey"), from a generated table (`scene/src/taxa.ts`). Dog and Rodent draw as before, byte for byte.

**Fish, deployed 2026-12-14** (#240 step 5b; notebooks/assets.md): a body plan in profile, its parts keyed by plain names (dorsal fin, gill cover, lateral line…), `swim` counting tailbeats and moods calm, alert, fleeing, feeding; five species vetted in both themes: goldfish, Atlantic salmon, clownfish, great white shark, European plaice; "fish", "shark", "salmonid", "flatfish" find them.

**Leaders leave the body they start on by the short way, deployed 2026-12-15** (#240; notebooks/callouts.md). A leader runs through a part's own body for no more than twice the shortest way out. Across 210 layouts, warnings went from 682 to 632. The five fish species went from 21 warnings to 2. Labels now stay in what the camera shows: Callouts lay out in `RenderContext.view()`, a label out of it weighs before any leader, and a long name wraps to the room beside the figure. Labels off the camera went from 96 to 0. The search also starts again from each label's nearest clear place (up to 16 labels) and tries pairs trading sides (up to 12). Against main, warnings went from 682 to 478 and total leader length from 3649 to 2664. The slowest layout, timed in turn, takes 20 s. The search prices a leader's dot that hides all that shows of its part, as the check measures it, and under a camera that frames them Callouts are laid out once where the first layout fits the framed view (over 244 layouts, with snakes, lizards, insects and arachnids: warnings 552 to 536). A framing camera keeps the subject and its pad clear of the captions band and the edge margins, as `fit` does, and the check measures the edge margin on screen; a leader's dot is no wider than a third of its part's narrowest width (warnings 536 to 526, parts that cannot be seen 54 to 40). Since then: the search kicks each label to its other clear places, and prices a layout by the check's own count, then by words struck, leaders across the whole figure, parts crossed and length (244 layouts: warnings 526 to 467, leaders through words 11 to 1). Every viewer laid Callouts out in the reader's browser, again in every frame; they are now laid out once for each change of the scene and kept. One layout's work is bounded, the slowest from 14.0 s to 3.7 s of processor time. A label's words take an ink that reads on what lies beneath them in both themes. A reader's page is not held for a layout. A viewer makes the same search a few milliseconds at a time between the page's other work, and ahead while a turn plays, so the longest hold over the corpus went from 4.2 s to 0.24 s with every layout drawn the same; a picture whose search has had no head start arrives late, whole. Nothing is stored or sent for it. Since 2026-12-15 (#242), a leader ends where its part shows, not on a part of its node drawn over it, as a crab's first leg lies under its claw. Its end moves to the nearest point where the part shows well, found with the layout and kept; the search prices, and the check warns of, a leader that still ends under another part. The search starts from the layout found as before, so it ends no worse than one it can reach. Over 383 layouts, leaders ending on another part went from 349 to 147 (most of the rest anchors kept as named), and warnings plus such leaders from 1021 to 855; one layout is worse, the pancreas, by a leader now warned of. On a branch, not yet merged (#242, 2026-12-17): a label to an anchor that keys no element owns the part drawn at the anchor, or nearest it, and no longer its whole node (`anchorPart`); Callouts and the check read it alike. The American alligator's "mouth" had stood beyond its tail with a leader 5.75 long through its body, unwarned; it now stands among the head's labels, its longest leader 2.82. Over the 36 layouts it changed, run alike on main and on the branch, leaders ending on another part went from 19 to 14 and the longest leader from 5.75 to 4.23. Warnings went from 71 to 82, most of them leaders from an anchor that crossed other parts unwarned before. One label is worse: rice's leaf sheath, now led in from below through the water.

**Serpent and Reptile, deployed 2026-12-15** (#240 step 5b; notebooks/assets.md): snakes, lizards and crocodilians drawn as a tube in 3D, from the side or from above; `crawl` counts a snake's undulation and `stride` a lizard's sprawling walk, with moods; eight species vetted in both themes (king cobra, western diamondback, ball python, common garter snake, green iguana, Nile crocodile, Komodo dragon, tokay gecko); "snake", "viper", "python", "lizard", "crocodilian" and "reptile" find them; turtles are left for a plan of their own. Every outline is drawn to a thousandth of the length, a third of a pixel on an animal 330 px long (2026-12-16; 45 drawings changed, each within a pixel of before). For a frame budget never measured on a phone, the body was for a while kept at points of each count and drive and carried from the nearest by fitted maps, drawn ahead and drawn before a beat played; all of that is removed (2026-12-17), and each body is drawn directly again, every drawing at rest as it was.

**Insect and Arachnid, deployed 2026-12-15** (#240 step 5b; notebooks/assets.md): insects and spiders, and the scorpion, drawn as rigid plates that turn only at their joints, on the tube's 3D drawing, from the side or from above; `stride` counts the alternating-tripod walk and the eight-legged walk, `flap` wingbeats, with moods; nine species vetted in both themes (western honey bee, monarch, seven-spot ladybird, red wood ant, common green darner, Mexican red-knee tarantula, European garden spider, bold jumping spider, emperor scorpion); "insect", "bee", "butterfly", "beetle", "ant", "dragonfly", "spider", "arachnid" and "scorpion" find them. A walk, a wingbeat, spreading the wings or baring the fangs draws the legs, wings or fangs, the body kept as it was drawn (2026-12-16), exactly the direct drawing. Rising and flying, which for a while moved or reused a kept body, and a curl or a rear, which carried the plates from kept points, draw the animal anew again (2026-12-17); flying had left a ladybird's closed elytra drawn on its back in flight.

**Cetacean and Chelonian, deployed 2026-12-15** (#240 step 5b; notebooks/assets.md): whales and dolphins on the tube, bent up and down, their flukes beating up and down, with `swim` counting beats and `blow` breaths; turtles in a rigid shell of scutes, the head, legs and tail coming out of it, with `stride` and `stroke`; moods for each; nine species vetted in both themes (bottlenose dolphin, orca, humpback whale, sperm whale, blue whale, Galápagos tortoise, green sea turtle, red-eared slider, eastern box turtle); "whale", "dolphin", "cetacean", "orca", "killer whale", "turtle", "tortoise" and "sea turtle" find them; Insect and Arachnid move to a guide page of their own, figures/insects. A whale's outlines are drawn to the snakes' tolerance (2026-12-16; 25 drawings changed, each within a pixel). A turtle's walk, stroke and the drives that move only its head, legs or tail draw those, the carapace kept as it was drawn, exactly the direct drawing; standing and splaying draw the shell again (2026-12-17).

**The species fleet, deployed 2026-12-15** (#240 step 5c; notebooks/assets.md): nineteen species vetted in both themes (zebrafish, Atlantic bluefin tuna, fruit fly, yellow fever mosquito, house fly, African bush elephant, giraffe, lion, tiger, gray wolf, polar bear, plains zebra, cheetah, peregrine falcon, ruby-throated hummingbird, mallard, American robin, American alligator, southern black widow). The plans grew where a species needed it: a trunk, tusks, fan ears, column feet, ossicones, tear marks and coats patterned all over for Quadruped; wing, cheek, throat and collar colors for Avian; finlets for Fish; halteres, a piercing and a sponging mouth for Insect; an hourglass for Arachnid; an alligator's head for Reptile. The mammals are measured against reference proportions (shoulder height to head-and-body length, leg to body depth, head length): they stand taller, the zebra on a horse's build with an upright mane (`"mane": "upright"`), the giraffe on long legs with its back sloping (`proportions.hind`), and a long snout's mouth stays at its end. The humpback's spout is a spray and the sea turtle's raised flipper clears its shell. "big cats", "bears", "flies", "mosquitoes" and "songbirds" find them. The American flamingo came when Avian grew its waders the same day (penguins and waders, notebooks/assets.md): the S neck, the bent bill fed upside down, the ankle bending back, pink. Resting on one leg, its tucked leg now folds back at the ankle under the belly, where it had folded forward like a knee, and `"bones": true` draws any bird's leg bones through its feathers, the femur and the knee inside the body, so a lesson can show that the joint bending back is the ankle (2026-12-17). The veiled chameleon followed on 2026-12-17, once Reptile grew for it: a casque as tall as an adult male's against its head (after Leavey et al. 2025), turret eyes turning each its own way (`gaze`, `gazeFar`, `scan`), grasping feet on a `branch`, a prehensile tail that coils, the tongue shot out 1.4 snout-vent lengths (`shoot`, `reach`, after Anderson 2016) and display colors it darkens to when threatened; every existing Reptile drawing is unchanged.

**Anuran, deployed 2026-12-15** (#240 step 5b; notebooks/assets.md): frogs and toads as two rigid parts hinged at the hips, legs measured against Leavey et al. 2023, with `hop`, `swim` and `call` counts and five moods; `stage` draws the life cycle from spawn and tadpole to adult, metamorphosis interpolated between; five species vetted in both themes (American bullfrog, common toad, red-eyed tree frog, African clawed frog, strawberry poison frog); "frog", "toad", "amphibian", "tadpole" and "tree frog" find them; a guide page of its own, figures/frogs (now figures/amphibians). A spawn is drawn whole at every stage: one embryo grown over eggs kept apart, built for a phone budget never measured, was removed (2026-12-17, notebooks/assets.md).

**Cephalopod, 2026-12-15** (#240 step 5b; notebooks/assets.md): octopuses, squid, cuttlefish and nautiluses, arms and tentacles as curves of fixed length bent by their curvature, a mantle that squeezes in girth and never in length, from the side or above, by counts (`jet`, `crawl`, `swim`, `strike`, `clouds`), with seven moods including camouflage, ink and a startle display, and a nautilus's shell cut open by `section`; five species vetted in both themes (common octopus, California two-spot octopus, longfin inshore squid, common cuttlefish, chambered nautilus); "octopus", "squid", "cuttlefish", "nautilus", "cephalopod" and "mollusk" find them; a guide page of its own, figures/cephalopods. A pose is drawn whole and exact: posing from a kept drawing, built for a phone budget never measured, was removed (2026-12-17, notebooks/assets.md). Cut open and drawn in, a nautilus's head now fills its body chamber up to the closed hood, where a strip of ground showed between them (2026-12-16).

**Crustacean, 2026-12-15** (#240 step 5b; notebooks/assets.md): crabs, lobsters, crayfish and shrimp on Arthropod's plates, legs and step, with a carapace, two-fingered claws and a tail fan of their own, from the side, the front, above and (a crab) below, by counts (`stride`, `sidle`, `swim`, `flip`, `pinch`, `wave`), with six moods; every segment keeps its length and planted feet do not slide; six species vetted in both themes (blue crab, Dungeness crab, Atlantic sand fiddler crab, American lobster, red swamp crayfish, giant tiger prawn); "crab", "lobster", "crayfish", "shrimp", "prawn", "fiddler crab" and "crustacean" find them; a guide page of its own, figures/crustaceans. A pose is drawn whole and exact: posing from a kept drawing, built for a phone budget never measured, was removed (2026-12-17, notebooks/assets.md).

**Cnidarian, 2026-12-15** (#240 step 5b; notebooks/assets.md): jellyfish, box jellyfish, sea anemones and hydras in one component, since a medusa and a polyp are one body plan turned over, from the side, above and cut in half, by counts (`pulse`, `feed`, `contract`), each with three moods; a see-through bell whose edge holds on white and on dark; tentacles and mouth arms that keep their length and trail the bell, on Cephalopod's strands; seven species vetted in both themes (moon jelly, lion's mane jellyfish, Pacific sea nettle, Australian box jellyfish, giant green anemone, beadlet anemone, brown hydra); a guide page of its own, figures/jellyfish. The manual now has one entry for every animal, so a new plan adds nothing to it. A polyp is drawn fasting, kept apart from `feed`, so a frame of a meal draws only the tentacles that bend, the mouth and the morsel, exactly the direct drawing. Each part is drawn with the points the eye can tell apart (within 0.004 of the drawing's units), a hydra's tentacle as a chain of smooth pieces. The feeder's bend, searched for once and kept for a frame budget never measured on a phone, is searched for each frame again (2026-12-17).

**Annelid, 2026-12-15** (#240 step 5b; notebooks/assets.md): earthworms, a leech, a ragworm, a lugworm and a fan worm in one component, a tube of segments on the 3D spine whose count and length hold through every motion, from the side and above, cut across one segment (the tube within a tube) or along the front (septa and gut); counts at rest on whole numbers (`crawl` by peristalsis, a leech's `loop`, a ragworm's `swim` with its parapodia paddling, a lugworm's `irrigate`, a fan worm's `retract`), each form with its moods; six species vetted in both themes (common earthworm, red wiggler, medicinal leech, ragworm, lugworm, peacock worm); a guide page of its own, figures/worms. The manual did not change. Each ragworm parapodium and each fan worm radiole is an element of its own under the parts that name them (2026-12-16). A pose is drawn whole and exact: posing from a kept drawing, built for a phone budget never measured, was removed (2026-12-17, notebooks/assets.md).

**Gastropod and Bivalve, 2026-12-15** (#240 step 5b; notebooks/assets.md): snails, slugs and nudibranchs in one component and clams, mussels and scallops in another, both growing their shells from one rule (`shell.ts`: a coil is an aperture's ellipse swept on a logarithmic spiral, solved from a species' height over width, aperture and spire; a valve is its margin shrunk toward the beak and turned about the hinge), so the shell never changes shape and handedness holds facing either way; a snail from the side, above and held to its aperture, cut along its axis to show the body coiled in its whorls; a bivalve from the side, above and end on, opened in its left valve; counts at rest on whole numbers (`glide`, `withdraw`, `retract`; `close`, a clam's `dig`, a scallop's `swim`), each form with its moods; seven species vetted in both themes (garden snail, common whelk, leopard slug, sea lemon, hard clam, blue mussel, bay scallop); a guide page of its own, figures/snails. The manual did not change. A pose is drawn whole and exact: posing from a kept drawing, built for a phone budget never measured, was removed (2026-12-17, notebooks/assets.md).

**Echinoderm, 2026-12-16** (#240 step 5b; notebooks/assets.md): sea stars, brittle stars and sea urchins in one component, built on five round the water vascular system: a star a height field over five sectors with its spines, madreporite, grooves, tube feet and eyespots; an urchin a test under 640 measured spines, its apical disc from above and its teeth, gills and buccal feet from below; a brittle star's jointed arms off a small disc; from above, the side and below, and cut along (a star down an arm to its madreporite, an urchin down its axis) to show the madreporite, stone canal, ring canal, radial canal, ampullae and tube feet with the gut and gonads round them; counts at rest on whole numbers (`crawl`: a star stepping on its tube feet, a brittle star rowing, an urchin walking; an urchin's `chew`), each form with its moods, a star's feeding with its stomach turned out; four species vetted in both themes (common starfish, ochre star, purple sea urchin, common brittle star); sea cucumbers left for a plan of their own; a guide page of its own, figures/echinoderms. The manual did not change. An urchin's chew draws only its teeth, the urchin kept apart from it; a crawl, which for a while carried a star, an urchin or a brittle star on whole from a kept drawing, draws the animal anew where it has gone (2026-12-17). A star's suckers are four cubic arcs, and an urchin leaves out the spines its test covers whole.

**Sponge and Coral, 2026-12-16** (#240 step 5b; notebooks/assets.md): sponges and stony corals in two components sharing `sessile.ts`, the growth of bodies that stay in one place. A sponge from its growth form (vase, barrel, tubes, crust, branches) and its water: `flow` carries it in slowly at the pores and out fast at the osculum, `"mood": "resting"` stops it; its canal system (asconoid, syconoid, leuconoid) cut along, and its wall magnified to its cells at their sizes (pinacocytes, ostia, mesohyl, amoebocytes, spicules and spongin, choanocytes with collars and flagella in chambers). A coral from its colony's form (branching, massive, brain from a labyrinth, plate on a stalk), polyps out by night and in by day, bleached; a close view at true size, calices, septa and polyps; and one polyp cut in its corallite, from tentacles to dissepiments, its algae in the gastrodermis. Coral is a plan of its own, not a Cnidarian form, as a colony's props and an animal's would refuse each other. Ten species vetted in both themes (_Sycon_, _Leucosolenia_, giant barrel, yellow tube, breadcrumb, mermaid's glove; staghorn, grooved brain, mountainous star, table coral); guide pages figures/sponges and figures/corals. After review: a sponge's section is the side view cut through (the barrel's proportions to McMurray's measures and allometry); the brain coral's dome is traced without seams and shaded with its ridges in relief; and a colony's polyps come out over a drawing kept apart from `extend`. A close view's or a section's polyp is drawn once all the way out and posed each frame: its disc, mouth and pharynx moved and scaled, its tentacles drawn at each extension (stretched from one kept capsule until 2026-12-17), a section's bending column drawn again. Its algae keep their places on the tissue, and a brain coral's septa no longer jump as its polyps come out. A sponge is drawn once with its water as slots, kept apart from `flow` and `pump`, so a frame draws the water alone, the drawings unchanged. The manual did not change.

**Marsupial, 2026-12-17** (#240 encyclopedia; notebooks/assets.md). A new plan draws a kangaroo or a koala in 3D from the side, a tube on two-bone limbs, the far legs under the belly.

- A kangaroo sits back on long hind feet and a thick tail; `hop` hops it, both feet together and the tail swinging; `walk` in mood grazing walks it on five, forefeet and tail planted while the hind feet swing (O'Connor 2014).
- A koala grips with two digits against three; it sits in a fork of a tree, sleeps, clings to a trunk or walks on the ground.
- A female has a pouch, opening forward on a kangaroo and backward on a koala (`opening`). `joey` grows her young from a newborn on a teat to its head out and out of the pouch; `section` cuts the pouch open to its lining and teats. A joey, the lining and the teats are named only while drawn.

Two species are vetted in both themes: the red kangaroo (grey as a female) and the koala. Taught on a page of its own, figures/marsupials. The manual did not change.

**Hoofed and heavy mammals, the ostrich and Pinniped, 2026-12-17** (#240 encyclopedia; notebooks/assets.md). Ten species are vetted in both themes: the pig, sheep, goat, dromedary, common hippopotamus, white rhinoceros, common ostrich, harbor seal, California sea lion and walrus.
- Quadruped takes `modeled`, a body drawn as one outline on tapered legs, for an animal known by its bulk. It brings a fleece, humps, five ways a muzzle ends, a jaw that opens to `gape`, cloven, padded and toed feet, and the pose `graze`. Horns grew spiral, scimitar and nasal, and `gait` walks, trots or paces.
- Avian takes running legs, two-toed feet and loose plumes, with poses `run`, both feet off the ground between steps, and `lie`.
- Pinniped is a new plan, a spindle of a body on flippers, from the side or above. A true seal hitches on its belly, and a sea lion and a walrus walk on all four. Seals and walruses swim by the hind flippers, sea lions by the fore.

Taught on two new pages, figures/hoofed and figures/pinnipeds. The manual did not change.

**The older animals raised, 2026-12-17** (#240 encyclopedia; notebooks/assets.md). Every four-legged species is now drawn on Quadruped's modeled body.
- The horse, cow, dog, cat, lion, elephant, giraffe, zebra, tiger, cheetah, wolf, fox, polar bear, rabbit, rat and mouse have new versions. The modeled body grew a nose pad, coats whose stripes and spots follow the body, manes of locks, a trunk, fan and long ears, short legs and a carried tail. The replaced versions are kept and draw as they did.
- The plain body stays for stories that pinned it. The guides and Quadruped's description teach `"modeled": true` for a build by hand.
- A long-necked wader's neck grows out of its breast.
- On hooves and heavy feet, `sit` lies on folded legs.
- A test holds every species' asset to its spec, to the byte. A plural in an asset search meets its own word only.

**Gaits that leave the ground, 2026-12-17** (#240 encyclopedia; notebooks/assets.md). A modeled Quadruped runs as its species does.
- `gait` takes five fast gaits, their footfalls read from studies: gallop, rotary, bound, hop and singlefoot. Each count leaps out of a pose and back to rest. `runs` names the one pose "run" strides in, and `flex` how far the back bends.
- Fourteen species have a gait of their own. The horse gathers once in the air, the cheetah twice with its back bending, the rabbit hops, the mouse bounds, and the elephant always has a foot down.
- A part kept for older stories' names points at what it names and is not listed beside the parts that replaced it.
- `forelegs` splays a grazing giraffe's and lays a bowing hippopotamus's ahead.

The other eight species still run in the long trot or pace they had.

**Beetles, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). The seven-spot ladybird's wing cases open as they do in life, and a male stag beetle is drawn.

- Each wing case is half of the dome over the back, one rigid shell that turns on its hinge and shows its hollow side. The hind wings lie folded under them and unfold. `fly` from 0 to 1 is the whole opening.
- A build asks for it with `domed`, so stories with the older ladybird keep their drawing.
- The stag beetle has its antler-like mandibles and comb antennae, and its young: a grub in rotting wood and a pupa in soil.
- "How … eat" asks the search for the feeding motion. "What … eats" still does not.

**Five garden plants, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). `potato`, `tomato`, `apple`, `common_dandelion` and `garden_strawberry`, and a fourteenth form on Plant, `scapose`, for herbs with no stem above the soil.

- Each shows what it is: a potato's tubers are stems, on stolons; a strawberry's specks are its fruits; an apple's flesh is the flower's cup, and its core the ovary.
- `scatter` empties a dandelion's head on the wind, and `runner` grows a strawberry's new plant and roots it. Both rest on whole numbers, 0 to 4.
- `grow` follows an apple's or a strawberry's cut fruit from its flower, 0 to 3.
- The apple tree blossoms, bears and drops its fruit through its year.

**Five insects, and the one thing each is asked about, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A firefly lights its tail (`glow`), a cricket sings with its wings (`chirp`), a mantis strikes (`strike`), an aphid drinks from a stem cut open (`stem`, `sap`), and a cockroach presses itself into a crack (`gap`, `squeeze`).

- `close` draws the firefly's lantern cut through, or the file and the scraper of the cricket's wings, on the same count as the animal.
- All five are data on Insect, and an insect without the part refuses the count in words.

**Five mammals, and the one thing each is asked about, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A hedgehog rolls into a ball of its spines (`curl`), a sloth hangs from a branch and walks along under it (`hang`), a mole digs its tunnel and throws up a molehill (`dig`, `tunnel`), a beaver fells a tree or builds its dam and lodge (`work`, `done`), and a red deer's antlers are dropped and grown again through its year (`year`). On an animal with no part for it, each is refused in words.

**Five fish, and the one thing each is asked about, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A porcupinefish swells to a ball with its spines out (`puff`), an anglerfish lures and gapes (`jig`, `glow`), a hammerhead is seen from above, below or the side, a manta ray beats its wings and unrolls the fins on its head, and an electric eel shocks (`shock`).

- The eel's `section` shows its three organs, and `close`: "organ" five of their cells, on the same count.
- All five are data on Fish, and a fish without the part refuses the prop in words.
- The species questions held out before are open now, and a blind set of 60 took their place.

**Two lives: the salmon and the sea turtle, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). The Atlantic salmon's `stage` goes from eggs in gravel through the alevin, fry, parr and smolt to the adult and the spawner with its hooked jaw; the green sea turtle's from a buried clutch through the hatchling and juvenile to the adult.

- Out of the egg, each turns into the next by degrees and swims as it does. Another salmon or turtle needs only its young's looks, as data.
- Fish and gills have a guide page of their own, `figures/fish`.

**Jellyfish: the sting and the life, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). Any jellyfish, anemone or hydra draws one of its stinging cells large (`close`), and `sting` fires it: shut, touched, through the skin, emptied. The moon jelly's `stage` goes from an egg to a larva, a polyp, a stack of young, one let go and the adult.

- Search finds a "life cycle" by what is drawn through its stages, and a "baby" by an animal's young.
- The figures guide's contents say only which page to open, and photosynthesis has its own page.

**How a leaf makes sugar, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A new component, `Photosynthesis`, and `photosynthesis`, at two sizes: a cut leaf and one chloroplast. `make` follows the same 27 atoms through either, from water, carbon dioxide and light to a sugar and oxygen.

- An oxygen atom keeps the color of where it came from, so the oxygen let go is seen to be water's.
- The leaf's view shows why leaves are green: it takes light's red and blue and gives the green back.

**Water up a plant, and why it wilts, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). On any broad-leaved plant, `water` follows the column from a root hair through the xylem to a stoma, in three lenses, pulled from the top by what evaporates.

- `wilt` now shows its cause: the soil dries, the stomata shut and the column stops, then the cells lose their pressure and the plant droops. Back to 0 waters it.
- `stomata` shuts them alone, which keeps water in and carbon dioxide out. `"organ": "stoma"` draws one face on.

**From pollen to seed, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). On an apple's flower cut open, `pollen` goes from the open flower through pollination (1), the tubes down the styles (2) and into the ovules (3) to fertilization (4), and the fruit's `grow` takes it on to the ripe seed.

- Pollination and fertilization are two steps, and the guide says so.
- One ovule is drawn again in a lens, down to its egg and the two sperm cells.
- Each form of Plant keeps its own measures and parts on its own guide page, so figures/plants has room again.

**A fish's gill, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A new component, `Gill`, and `gill`, at four sizes: the head, one gill, a filament and a lamella's wall.

- `breathe` opens the mouth, then the gill covers. It rests on whole numbers.
- `exchange` takes water and blood past the wall, each oxygen counted: running opposite ways the blood takes 8 of 10, and the same way 5. It rests on whole numbers, 0 to 2.

**A feather, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A new component, `Feather`, and six of them: `flight_feather`, `contour_feather`, `down_feather`, `semiplume`, `filoplume` and `bristle_feather`.

- `closeup` magnifies two barbs and the hooks between them.
- `zip` splits the vane and has the bird's bill mend it. It rests on whole numbers, 0 to 3.

**A cow's four stomachs, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). The cow opens on its rumen, reticulum, omasum and abomasum.

- `section` opens its right flank, the only side that shows all four, each drawn by its measured share of the volume.
- `digest` takes a mouthful down, round the rumen, up as cud to be chewed again, and on to the gut, with its way drawn behind it. It rests on whole numbers, 0 to 6.
- `organ` draws one stomach's lining up close: papillae, honeycomb, leaves or glands.

**Jumpers and singers, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A desert locust, a common field grasshopper and a cat flea are drawn.

- `hop` counts jumps: the hind legs fold, are held while a spring is strained, and are let go. A grasshopper's spring is at the knee and a flea's is a pad over the hip. `spring: true` shows it, with the muscle that strains it.
- `chirp` counts chirps of the field grasshopper, which rubs its hind legs on its forewings.
- An insect's box holds its whole jump and song, so nothing beside it moves.
- Not drawn: their young, and the cricket, which sings wing on wing.

**Fungus, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A new plan draws a field mushroom, a fly agaric, a penny bun, turkey tail, a puffball, bread mold and a lichen, each with the mycelium it grows from in soil, wood or bread cut open.

- `grow` takes every form from a spore through its threads and mycelium to a young body and a ripe one. `section` cuts it open, with a lens on where its spores form.
- `release`, `feed` and `exchange` count spores let go, a thread digesting its food outside itself, and the trade with a tree's root or a lichen's alga.
- Every mushroom's `notes` say that no drawing can tell whether one is safe to eat, so `scene_library` tells the model to say it.
- Yeast is left to the cells' form.
- Two rules of search came with them: a word that only qualifies a part's noun counts for less, since a "tree root" is no tree, and "through trees" asks for no figure cut open.

**Dinosaur, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). A new plan draws Tyrannosaurus, Velociraptor with its feathers, Triceratops, Stegosaurus and Brachiosaurus in profile, built on the lengths of their bones.

- They are one form with four kinds, because they share a frame: upright hind legs under the hips, the tail the counterweight.
- `bones` shows the skeleton inside the body, each bone a part. `stride` walks them, a sauropod's steps from its trackways and Tyrannosaurus's narrow ones from its; the others' are judged.
- `scene_library` says what is known of a species and what is inferred, in `notes`, and that birds are the living dinosaurs. The extinct species that were here say it too.
- Not drawn: Archaeopteryx and Diplodocus.

**Measured by what people ask, 2026-12-18** (#240 encyclopedia; notebooks/assets.md). 750 questions of a child, a student, a pet owner and a farmer, kept as data beside the search tests, are asked of the library. 677 find the right species first with every part and motion asked of it, from 106; 5 ask for something not drawn, from 523. On 60 questions nobody who draws or tunes has seen, in a file of their own, it is 32, from 13.
- Each four-legged species walks in the true order of its feet, the fore after the hind of its own side, with its own timing (`walks`). Older versions keep the walk they had.
- 26 species are new, among them the panda, the parrot, the peacock and the bumblebee, and four that are extinct, which say what is known and what is inferred.
- A furry insect has a pile of hair over its body, a tail can be a plume, an animal with paws sits up to eat (pose `upright`), and a pale belly narrows away behind the legs.
- Insects and birds have a life cycle (`stage`), a spider spins its web, a frog shoots its tongue, a snake swallows, a dolphin hunts by echo, a wolf howls.
- Search knows where a species lives and how it feeds, from the Animal Diversity Web.
- Not drawn, for want of a form: fireflies, crickets, rays and more, each listed with what it needs.

**Monotreme, 2026-12-17** (#240 encyclopedia; notebooks/assets.md). A new plan draws a platypus or an echidna, the mammals that lay eggs, low on short sprawled legs, from the side or above. Both feel for prey with electroreceptors in the skin of the snout.

- The platypus's bill is broad, flat and soft, its electroreceptors in rows from front to back. Its eyes and ears lie in a groove behind it.
- Its forefeet are webbed. Mood "swimming" spreads the web past the claws, and `swim` rows the forefeet by turns. On land the web folds back and it walks on its knuckles. `sweep` swings the bill from side to side as it hunts.
- The echidna's snout is a narrow tube. Its spines are swept back at rest and raised as mood "defensive" rolls it into a ball, and `feed` reaches its tongue out.
- A male has a spur on each hind ankle. A female lays: `lay` puts a platypus's two eggs on the ground, or an echidna's one into her pouch, and mood "incubating" curls a platypus round hers.

Two species are vetted in both themes: the platypus and the short-beaked echidna. The figures guide has a new page, "monotremes". The manual did not change.

**Cell, 2026-12-17** (#240 step 7; notebooks/assets.md, "a cell form"). A new form draws one cell cut open, every organelle a part with a lay name and, where one exists, its Gene Ontology id. Its architecture is `form`: round, walled, rod, budding, ciliate or amoeboid.
- What it holds is counts (`organelles`), with `sizes` and `colors` beside them. Their places are found for them, clear of each other, and more than fit are drawn smaller.
- `divide` steps a round cell through mitosis to two cells, a rod through binary fission and a yeast through budding. A plant cell refuses it, since its cell plate is not drawn.
- `swim`, `crawl`, `pump` and `feed` are cycles, each the same again at every whole number.

Six cells are assets of a new kind, `cell`: the animal cell, the plant (leaf) cell, _E. coli_, budding yeast, _Paramecium_ and _Amoeba proteus_. The plant cell's vacuole fills about half of it, and the guide gives the true share. "cell", "organelles", "bacteria", "microbes", "mitosis" and "binary fission" find them: search now knows every species by what its drawing can do, as a frog by "hopping". The figures guide has a new page, "cells". The manual's entry for animals and plants now takes in cells. A changelog entry is owed, with its screenshots.

A label's dot now stands where its own part shows (notebooks/callouts.md). Across 539 earlier layouts, labels ending over another part went from 620 to 249, and those the check warns of from 62 to 8. 91 of the 249 end on an anchor, a point the drawing sets, which is kept whatever lies over it: a frightened dog's "tail" still ends on its thigh. A leader through another label's words now loses to nearly any other fault: 25 became 2, and crossing leaders 43 became 17. Leaders run through other parts more often (844 warnings to 937), and laying out takes about 40% more processor time.

A redrawn figure or species now follows the version main has, and the version it replaces is kept in the repository, so a story that pinned it draws without the network (notebooks/assets.md). One rule does it for both generators, and the 52 figures and 17 species whose earlier versions were missing have them back.

**Syngnathid, 2026-12-17** (#240 encyclopedia; notebooks/assets.md). A new plan draws a seahorse or a seadragon from the side, as bony rings instead of scales, with a tubular snout and no tail fin.

- A seahorse stands upright with its coronet. Mood "holding" winds its prehensile tail round a stem of seagrass.
- A seadragon lies along the water, its tail trailing. The leafy seadragon's lobes of skin hang from its spines.
- `swim` beats the dorsal fin, a wave running down it from front to back. `strike` flicks the head up to suck in prey.
- `brood` passes the eggs to the male, into a seahorse's pouch or under a seadragon's tail, and then the young are born.

Two species are vetted in both themes: the lined seahorse and the leafy seadragon. The figures guide has a new page, "seahorses". The manual did not change.

**Myriapod, 2026-12-17** (#240 encyclopedia; notebooks/assets.md). A new plan draws a centipede or a millipede as a chain of rings on many legs, from above or the side.

- The centipede is flat, one pair of legs a ring, each pair a little longer, with venom claws (forcipules) under the head and long last legs trailing.
- The millipede is a cylinder: a legless collum, three single pairs, then two pairs a ring, and a pointed telson.
- `crawl` walks each in its own wave. A centipede's runs back along it, left and right half a step apart (retrograde, in antiphase). A millipede's runs forward from the tail, left and right together (direct, in phase).
- A millipede coils into a spiral, its legs inside and then named nowhere.

Two species are vetted in both themes: the brown centipede and the white-legged snake millipede. It is taught on the insects page, now insects, spiders, scorpions, centipedes and millipedes. The manual did not change.

**Sea cucumbers, 2026-12-17** (#240 encyclopedia; notebooks/assets.md, Echinoderm). Echinoderm draws a fourth form, `"form": "cucumber"`. The five ambulacra run along a soft body lying on its side, with tube feet down them, dendritic or peltate feeding tentacles, a sole and papillae. It can be calm, feeding or contracted. `crawl` creeps it, and `feed` pushes one tentacle at a time into the mouth. `eviscerate` throws out the gut and respiratory trees through the end the species uses, and they are named only then. A cut along shows the calcareous ring, the Polian vesicle, the gut looping three times, the cloaca, the respiratory trees and the gonad. Two species are vetted in both themes:

- the Japanese sea cucumber, which eviscerates through the anus;
- the orange-footed sea cucumber, which has no source for evisceration, so the prop is refused for it in words.

The figures contents now print a short `holds` line per page and leave the full description to the page's header. That freed about 1,100 characters and gave back the words earlier groups had lost. The manual did not change.

**Salamander, 2026-12-17** (#240 encyclopedia; notebooks/assets.md): a salamander or newt in 3D, a tube on four sprawled legs (four fingers, five toes), from the side or above; fins on the tail or from behind the head (a breeding newt's wavy crest), an axolotl's three gill stalks a side, parotoid glands, costal grooves and markings. `stride` walks with the trunk bending as a standing wave, the feet in diagonal pairs; mood swimming folds the legs back and `swim` sends a wave down the tail; `metamorphose` shrinks a gilled animal's gills and fin away, after which they are named nowhere. Three species vetted in both themes (fire salamander, smooth newt, axolotl), measured over the snout-vent length. Taught beside the frogs, on figures/frogs renamed figures/amphibians (the old name still answers). The manual did not change.

**Bat, 2026-12-17** (#240 encyclopedia; notebooks/assets.md): a bat in 3D, its wing a hand: humerus, forearm, a clawed thumb and four fingers of measured bones, with the propatagium, dactylopatagium, plagiopatagium and uropatagium between them and the calcar; from below, above, the side and the front; `flap` counts wingbeats (down, then up and folded a little); moods flying, gliding and roosting (head down by its feet, wings folded, a perch above); `call` counts echolocation calls spreading from the mouth, and with `prey` their echo back (`clicks` for a fruit bat's tongue clicks). A call, echo, prey and perch are named only while drawn. Two species vetted in both themes (little brown bat, Egyptian fruit bat), each spanning its measured wingspan in forearms; taught beside the birds on a page titled for both, figures/birds-and-bats, since the figures guide's contents and the animals page are at their budgets. The manual did not change.

**Plant, 2026-12-16** (#240 step 6; notebooks/assets.md): plants, a species drawn by its growth form from the organs every plant shares (root, stem, leaf, flower, fruit, seed). Two forms, herb and tree, in one component; four flower types (cup, head, pea, catkin) and four fruits (capsule, achenes, pod, acorn). Counts at rest on whole numbers: `grow` from seed (or bulb) to flower and fruit, a tree from seedling to grown; `open`; `days`, a flower that shuts at night shutting; `sway`, a climber held to its cane; a deciduous tree's `year`, from summer through autumn color and leaf fall to bare winter and spring's buds; `wilt`. `organ` draws a leaf, flower, fruit or seed up close, a seed germinating; `section` cuts a leaf (cuticle to stomata and the vein's xylem and phloem), a herb's stem (its bundles round a pith or a hollow) or a tree's trunk (bark, cambium, sapwood, heartwood, rings, rays, pores), a flower down its middle (a pea's to its staminal tube) and a seed (its cotyledons or endosperm by the data, its coat and an achene's or acorn's wall at their measured thickness), each from the species' own tissue measures or refused; a trunk is cut young enough that its rings read, twenty at most. While a plant is too small to see in its grown frame, a lens shows its seed and seedling up close. A catkin refuses `open`. Four species vetted in both themes (garden tulip, common sunflower, garden pea, pedunculate oak); "plants", "oak", "tulip", "legumes" and their scientific names find them, and a word matched only as a prefix now counts 0.9 of a whole match in search so the plants outrank "plantar" figures; a guide page, figures/plants. The manual names plants beside animals.

**Plant's other forms and motions, 2026-12-16** (#240 step 6; notebooks/assets.md): four forms more, each joining for a species that needs it. A grass (maize): a jointed stem, leaves in two ranks of sheath and strap blade, a tassel and an ear with its silks, brace roots; its leaf cut to its veins in Kranz wreaths and its bulliform cells, its stem to its scattered bundles, its grain (endospermic) to its aleurone, scutellum, coleoptile and coleorhiza; blades roll as it wilts. A fern (male fern): a crown of fronds that unroll from fiddleheads as `grow` counts, its sori under reniform indusia up close, a sorus cut to its sporangia and their annulus, and a spore growing into a prothallus and a young fern. A moss (common haircap moss): a carpet of shoots, sporophytes hooded by their calyptra then bare, a leaf cut to its notched lamellae, a capsule cut to its spore sac, columella and peristome, the protonema. A cactus (saguaro): a ribbed column with arms, its areoles and spines up close, its flower, its split fruit and its seedling, its stem cut to its chlorenchyma, water-storing parenchyma and woody rods with a stoma sunk in its pit, shrinking as it dries; too stiff to sway. `organ: "root"` cuts a root tip along its length (cap, quiescent center, meristem, elongation and maturation zones, hairs; maize's measured). Two motions: `light` turns a herb's or a grass's leaves to face a light and bends its top to it; a young sunflower's head (`tracks`) leans east at dawn and west at dusk and back by night, about 13° either side (Atamian 2016), stopping east once it flowers. A compound leaf's stipules sit on the node with no stalk to turn on, so they are kept apart from wilt and light, and the pea's wilt and its turn to the light draw again only what moves (3.9 and 3.7 ms).

**A conifer, a snap trap and a water lily, 2026-12-16** (#240 step 6; notebooks/assets.md): three species, one form more. Scots pine, a tree with needles in fascicles (`leaf.kind: "needle"`), its crown in bristling tufts, orange upper bark, a flat crown; up close its fascicles, its pollen and seed cones in flower, and a cone growing over its two seasons as `grow` 0 to 3 to ripe and open, winged seeds flying; its needle cut to the hypodermis, folded mesophyll, resin canals, sunken stomata, endodermis and transfusion tissue round two bundles; a seedling's whorl of six cotyledons and first needles. The Venus flytrap, a herb whose leaf is a trap (`kind: "trap"`): `catch` counts its rule, a hair touched once and remembered (1), again (2), the snap after its lag (2 to 3), shut in a cage of spikes (3), sealed round its prey (4), digesting (5), open on the remains (6), on the whole plant or up close; its lobe cut to its glands and a trigger hair on its sensory cells; a cyme of white flowers. The white water lily, the aquatic form: pads floating on long stalks from a rhizome in the mud, seen through a block of pond, flowers closing at night, fruit drawn under; its floating leaf cut with its stomata on top, its petiole across its air canals. A cup can open flat round its sepals (`spread`). Every existing drawing identical; every count under 4 ms.

**A part is named only while it is drawn, 2026-12-16** (#240 step 6; notebooks/assets.md): a component may say which parts it draws at other moments but not now, and when (`absent`); a label, a placement or a focus naming one is refused with that, written for the model, the part and the stage it shows at, and its anchor goes. A plant too small to see, a seed or seedling in the lens, has no trunk, crown or stem to point at, though they are drawn so that it grows on; a name both the lens and the plant draw, soil or roots, is the lens's while it shows; the lens's own points it clips away go. A flower at grow 3 says it shows from grow 4. A refused cut names only the organs its species is cut through, as its sections draw. The lens is fitted to every stage it shows whole, so a pine's whorl of seed leaves is in it; and a Callouts leader ends only on ink that shows through its part's clips, never on a line a clip cuts away (the lens's soil, wider than its frame). An organ up close or cut is kept apart through the drives that move none of it (a section in a wind or a wilt): the 44 Plant cases over the frame budget, all organ views at 4 to 32 ms, now cost nothing on a drive's frames.

**Named only while drawn, in six more plans, 2026-12-17** (#240; notebooks/assets.md): Serpent, Anuran, Chelonian, Cephalopod, Insect and Annelid say which parts they draw at other moments, so a label naming one is refused with when it shows and its anchor goes: a snake's tongue while it is in and its fangs while folded, a spawn's frog parts and a tadpole's legs before they grow, a turtle's head and tail drawn into its shell, a nautilus's head, eyes, funnel and tentacles under its closed hood, a wingless insect's wing, a fan worm's head and crown down its tube. Every drawing draws the same marks and boxes; 338 of 1,225 lose those anchors, and the snakes' and the red wood ant's assets are written again.

**A part the view hides is not named, 2026-12-17** (#240; notebooks/assets.md): one rule for every plan's views. A part the current view does not draw has no anchor, and a name reaching for it is refused with the views that draw it (`give "view": "side"`). Examples: a snake's or turtle's mouth from above, a belly from above, a whale's eye, a crab's mouth from above or below, a ray's mouth from above and its eyes from below, a bat's eyes from below, a polyp's foot from above. Each plan decides by its drawing's own test, now shared by the drawing and its anchors, or by the keys of its kept drawing; the hand-written view rules (a sea cucumber's sole, a crocodile's mouth, a salamander's fin and grooves, a platypus's mouth) are gone. A beetle's `wing` with its elytra shut is named on the elytra, not the thorax. Against main, over 4,037 drawings of 27 plans, every mark, box and refusal is the same; 1,144 lose exactly the hidden parts' anchors, the ladybird's wing moves in 40, and nine species assets are written again.

**A rosette, 2026-12-17** (#240 step 6; notebooks/assets.md): a ninth form, the rosette: stemless, thick water-storing leaves toothed at their margins in a spiral at the ground, offsets round its base, a scape from its middle flowering from the raceme's foot up in hanging tubes, then capsules; refusing sway and the year. Aloe vera, vetted in both themes; up close a leaf to its teeth, a tube flower on its raceme, a capsule split down its locules, the seed; cut, its leaf's green rind round the colorless water store, one ring of bundles with latex in their pericyclic cells, a stoma and the rind's cells magnified, and its CAM hours on `days`: stomata open by night, vacuoles filling with malic acid by the measured dusk and dawn acidity; a drought thins it. Every existing drawing the same.

**A floating aquatic, 2026-12-17** (#240 step 6; notebooks/assets.md): the aquatic form floats free when its root does (`root.type: "free"`): common duckweed, a colony of fronds on the water budding daughters from two pouches as it grows, one root hanging from each, wind rippling the water and drifting them. Up close a frond and its daughter, the root from sheath to cap, the flower in its spathe, the utricle and the ribbed seed; cut, the frond's stomata above, chlorenchyma over one layer of air chambers, raphides and a strand with no tracheids. Every existing drawing the same.

**A kelp, a brown alga, 2026-12-17** (#240 step 6; notebooks/assets.md): an eleventh form, `"kelp"`, and the first thing Plant draws that is not a plant, flagged as a brown alga everywhere it appears. Giant kelp in 15 m of water: a holdfast of haptera on the rock, the primary stipe and its basal dichotomies, fronds buoyed by a pneumatocyst under each blade rising to trail as a canopy, an apical scimitar blade at each tip, sporophylls with sori near the base; `grow` shows zoospores, gametophytes, the egg and the young sporophyte in the lens, then fronds reaching the surface at 4 and the canopy by 5; `sway` is the surge; wilt, year, day and light refused. Up close a blade on its bladder, the holdfast, the sporophylls and their sori, the apex splitting; cut, the stipe to its trumpet hyphae and a blade. Plant organs are refused on a kelp naming its part instead, its organs on every plant. The plants guide is split by habit into figures/herbs, figures/trees and figures/succulents-water, figures/plants keeping what every form shares, and the pseudostem's full text restored. Every existing drawing the same.

**The bull kelp, 2026-12-17** (#240 step 6; notebooks/assets.md): the kelp form's second species, as data on it, every giant kelp drawing the same: one stipe for life, solid and slim below, hollow over its top third and widening into one bulb at the surface, two clusters of long smooth blades streaming from the bulb with their sori on them. New `thallus` measures (`clusters`, `hollow`, `apophysis`, `surface`, `ruffle`, `sorus`, `anatomy.wall`); up close the bulb and its blades' forked bases, and a blade whose ripe sorus drops off whole; cut, the hollow stipe round its gas-filled cavity beside the solid lower stipe. A terminal bulb refuses an apical blade and spaced blades.

**An epiphyte, the moth orchid, 2026-12-17** (#240 step 6; notebooks/assets.md): a twelfth form, `"epiphyte"`, a plant on a tree's branch: its short stem in the sheaths of its fleshy two-ranked leaves, aerial roots silvery with velamen and green at their tips clinging to the bark and hanging free, an arching spike of orchid flowers opening in succession, a pollinated one's ovary ripening into a capsule. Up close the flower face on (sepals, petals, the lip's side lobes, midlobe, callus and cirri, the column) with its column magnified (anther cap, two cleft pollinia on a stipe to the viscidium, rostellum, stigma), the capsule split and its dust seed, the seed germinating on bark with a fungus into a protocorm; cut, an aerial root across, velamen to pith. Every existing drawing the same.

**A vine, Raffles' pitcher plant, 2026-12-17** (#240 step 6; notebooks/assets.md): a thirteenth form, `"vine"`, a tropical pitcher plant: a rosette at the ground with its squat lower pitchers facing the stem, fringe-winged, and a stem climbing a sapling, each leaf's tendril coiling to an upper pitcher hanging away from it; a raceme of small four-tepaled flowers at its top, the plant male or female (`sex`), a female's capsules splitting into four valves. A new `pitcher` measure set: lid, peristome (its ribs and teeth), column, spur, wings and fringe, the waxy zone's share and the fluid's depth. Up close a lower pitcher whole and cut down its middle (digestive zone, waxy zone, fluid, the rim rolled in, nectar glands under the lid) with its waxy surface and glands magnified, a climbing leaf with its upper pitcher, a male and a female flower, the capsule and the thread of a seed, the seedling's first pitchers in the lens; cut, the pitcher's wall through its digestive zone, glands sunk under their hoods at the bundles' ends, a gland magnified to its three layers. Every existing drawing the same.

**The lint's point tests indexed, 2026-12-17** (#240; notebooks/scene.md): a region of many rings, as a drawing painting many like shapes as one mark makes, files its rings by their boxes, so `contains` tests only the rings whose boxes hold the point, with the same answer exactly. A whole kelp evaluates in 22 ms, not 594; Map 79, not 416; the table coral 44, not 381; 262 figures together in 1.9 s, not 4.0. Every drawing and warning is the same, and the callouts corpus too.

**A pseudostem herb, 2026-12-17** (#240 step 6; notebooks/assets.md): a tenth form, the pseudostem herb: no wood, its leaf sheaths rolled into a pseudostem over a corm, suckers and a follower round it, broad leaves torn along their veins, a cigar leaf unrolling; from its top a bunch bends down to hang, female hands under lifting purple-and-red bracts, neutral flowers, the bare rachis and the male bud; the fingers turn up and ripen as the parent dies back; refusing the year, and a seed where it sets none. The Cavendish banana, vetted in both themes; up close a leaf, a female and a male flower, a hand and a finger; cut, the pseudostem's sheaths and air chambers round the peduncle, a finger's peel, pulp, locules and aborted ovules, the lamina with its hypodermis. Every existing drawing the same.

**Shrubs and the small-grain cereals, 2026-12-17** (#240 step 6; notebooks/assets.md): a fifth form, the shrub: woody canes from a crown at the ground, arching, upright or round, their leaves in masses along them, prickles where a species has them, flowers in cups or hanging urns, a rose's hip or a berry crowned by its calyx, through its year as a deciduous tree is; dog rose and highbush blueberry, vetted in both themes, up close a raceme of urns, a hip whole and opened to its hairy achenes, berries under their bloom and one cut. Wheat and rice on the grass form, each a head at the top of every culm (a spike, awned, or a nodding panicle), tillers, rice in a paddy's water; cut to what differs from maize: a C3 leaf, its veins in mestome sheaths among lobed mesophyll, no Kranz wreath; a hollow culm with its bundles in two rings; a round grain without the dent; up close a wheat spikelet and its creased grain, a rice spikelet and its hulled grain. Every existing drawing the same.

**Cartilaginous fish, 2026-12-17** (#240 step 5c; notebooks/assets.md): Fish draws a ray, `"body": "disc"`, its pectoral fins joined to its head in one flat disc, from above (eyes, spiracles, a whip tail and its sting) or below (nostrils, mouth, five pairs of gill slits, cloaca, the ampullae's pores), waves running back along its wings as it swims; and cuts a shark down its middle (`section`): the chondrocranium and brain, the gill arches, the heart's four chambers in the blood's order, the liver, the J of the stomach, the spiral valve, the rectal gland and kidneys, the column running into the tail's upper lobe, the ampullae of Lorenzini's canals. Fin spines, the snout's pores, no anal or dorsal fin, and a second dorsal fin's size are options of every fish. Two species vetted in both themes, the spiny dogfish (the shark a dissection opens) and the southern stingray; "sharks", "stingray", "batoids", "dogfish", "spiral valve" and "ampullae of Lorenzini" find them. Every existing drawing and the callouts corpus the same.

**Crocodilians, 2026-12-17** (#240 step 5c; notebooks/assets.md): Reptile's `gait` gains a crocodilian's high walk, legs held under the body and the belly lifted clear, and its belly run, sliding with the legs rowing wide. `organ` draws a crocodilian up close: its heart from below and cut open, four chambers, the pulmonary artery and the left aorta out of the right ventricle, the right aorta out of the left, the foramen of Panizza where they cross and the cog-tooth valve, with `shunt` driving the dive that sends the right ventricle's blood past the lungs to the gut; and its head cut through the secondary palate, the nasal passage running back over it to the internal nostrils behind the palatal valve, which stays shut as `gape` opens the jaws. The saltwater crocodile, vetted in both themes; "foramen of Panizza", "secondary palate" and "estuarine crocodile" find it. A label names a reptile's tongue only while it is out and its mouth only from the side, so none ends on a tongue the drawing does not show. Every existing drawing draws the same marks; 611 Reptile drawings lose those two anchors where they are absent, and six callouts corpus layouts change (notebooks/assets.md).

**Primate, deployed 2026-12-15** (#240 step 5b; notebooks/assets.md): apes, monkeys and a lemur, its own plan posed in 3D from the side or the front (refusing all fours and climbing from the front), proportioned by the intermembral index, mass and tail over head-and-body, built by cited chest girth and limb-segment mass shares (the gorilla an adult male); on all fours on knuckles, fists or palms, upright, sitting, lying, hanging (brachiating) and climbing, by counts, with six moods and a counted chest beat; nothing drawn goes into the ground, and the layout box is measured on the drawing; seven species vetted in both themes (chimpanzee, western gorilla, Bornean orangutan, lar gibbon, olive baboon, black-handed spider monkey, ring-tailed lemur); "ape", "monkey", "primate", "great ape", "lemur" and "chimp" find them; a guide page of its own, figures/primates.

**Penguins and waders, deployed 2026-12-15** (#240 step 5b; notebooks/assets.md): options of Avian, since every bird shares one skeleton. Flippers, webbed feet, long legs bending at the ankle, a long S-curved neck and a bent filter bill; `swim`, `toboggan` and `rest` (on one leg); `stride` counting steps, a penguin rocking as it waddles; moods calm, alert, stalking and display. Six species vetted in both themes, proportioned against references: emperor, Adélie and African penguins, American flamingo, great blue heron and white stork. "penguin", "flamingo", "heron", "stork" and "wading bird" find them, and Avian has a guide page of its own, figures/birds (now figures/birds-and-bats). A heron strikes forward and down, and a flamingo feeds with its neck hooked and its head upside down. `span` ties open wings to each bird's cited wingspan, so six existing birds' flight drawings change on purpose; every other drawing is byte-identical.

**The story bench, 2026-12-17** (#241; notebooks/bench.md): `packages/bench` writes whole stories from short prompts with each Claude model on an offline local server of its own (`VIZMODE_PICTURES=data`, the hosted picture rule), draws each one once, measures it from its record, and judges it against a hidden rubric. The first slate (12 dev prompts × Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5) scored Fable 84, Opus 82, Sonnet 78 and Haiku 56. Only Haiku's gap is beyond noise at one run. Judging by all four models twice chose Opus 5.5 as the default judge: it agrees with Fable as closely as either agrees with itself. About $138. The account's usage limit stopped the run, with two Fable stories still owed. Owed for the bench: more runs, the remaining dev and held-out prompts, a critique of the rubrics, human calibration, and the A/A and ablation tests.

**scene_share, deployed 2026-12-14** (notebooks/hosting.md, 2026-12-14): hosted only, the AI shares a story or series by link, or stops, when the person asks, and gets the link and a story's embed code. It goes through the view's Share checks (`mcp/sharing-ops.ts`), and never publishes. The local server lists no such tool.

**One generator for the body's figures, 2026-12-17** (#240; notebooks/anatomy.md): `scripts/body.ts` makes every figure of the body but the skeleton's, each system a module of `scripts/body/`, with one census and one check. The faults that work found in the figures are corrected, 34 figures as new versions: the larynx has its epiglottis and its hyoid bone, the anal sphincter is named as it is (`torso_muscles` takes the place of `trunk_muscles`), the kidneys from behind lie under the ribs, and no joint's or limb's frame cuts a bone down its length. Drawing every figure again gives the committed files byte for byte.

**The mouth and throat, 2026-12-17** (#240; notebooks/anatomy.md): seven figures for swallowing and the airway closing, from BodyParts3D. `throat_inside`, the head and neck cut down the middle, is the one a lesson starts from; `throat_side`, `throat_back`, `throat_open`, `vocal_folds`, `mouth_floor` and `mouth_floor_below` show the muscles, the folds and the salivary glands. An asset can say what it lacks (`lacks`), and `scene_library` tells the author: here the parotid gland, the tonsils, the chewing muscles and all lining. A search for a part by its whole name, "hyoid bone", finds the figures that have it, whatever system they are filed under.

**Measured by what people ask, 2026-12-18** (#240; notebooks/anatomy.md): 161 questions patients and students ask, kept beside the search's tests. The library's first answer shows the thing for 100 of them, where it did for 53; on 45 held out from the tuning, 27, where it was 21. Twenty new figures (the rotator cuff, carpal tunnel, nasal septum, heart's chambers and valves, teeth by kind, brain's areas, a disk's inside, the placenta and more), six with a new part, and 20 that now say what they lack. Figures are found by what commonly goes wrong with their parts, "gallstones" or "tennis elbow", each name from an open ontology and filed at the structure, never the figure.

**The nerves, laid by landmark, 2026-12-18** (#240; notebooks/anatomy.md): no source has them beyond the eye's, so each is a tube along the course two anatomy texts describe, through named points of BodyParts3D's meshes, checked to lie on the side of things the texts say and to run through no bone. Twelve figures: the sciatic nerve and its roots, the lumbar roots with the cord's end, the L4-L5 disk with the roots beside it, the ulnar nerve at the elbow, the brachial plexus, the arm's and the leg's nerves, the vagus and the phrenic. The median nerve joins the carpal tunnel's two figures and the sciatic the hip's deep muscles. Every such part is marked `laid` and credited as not modeled from a body, and search says so. The measure finds 104 of 161; the held-out 45 stay at 27.

**The questions another figure answered first, 2026-12-18** (#240; notebooks/anatomy.md): 30 of the 161, sorted by cause. Six rules of search, each over any query, and a condition filed on both sides of the body where FMA had it on one, bring the first answers that show the thing to 115 of 161 (two of them by a wider list) and 29 of the 45 held out. Of the 19 left, nine draw the place a condition happens from a side that doesn't show it, and seven use a word no entry has.

**The questions no figure answered, 2026-12-18** (#240; notebooks/anatomy.md): of the 27, eight wanted a structure whose shape is its course, so it is laid by landmark as the nerves are, in seven new figures: `heart_conduction`, `nervous_system`, `cranial_nerves`, `ankle_ligaments`, `foot_sole`, `inguinal_canal` and `neck_veins`. The villus has its capillaries. The other 18 wait for a source, each looked for in both of ours first. A nerve that stops inside a picture ends as a nerve does, and only the frame cuts one square. A ligament is a flat band that spreads onto the bone it fastens to, the knee's among them, and every nerve of `nervous_system` is joined to the cord or the brainstem. The measure finds 123 of 161, and 29 of the 45 held out, as before.

**A part is offered only if it can be seen, 2026-12-18** (#240; notebooks/anatomy.md): a part whose visible area is under 1/4096 of its picture keeps its key and its drawing and is no longer listed, found or labeled: 610 parts of 56 figures. The measure goes from 123 to 121 of 161 by it, and the notebook names what is lost.

**A neuron and its synapse, 2026-12-18** (#240 step 7; notebooks/assets.md): two more forms of Cell and two assets, `neuron` and `synapse`, which answer "how nerves carry signals". `signal` steps an action potential from the axon's start to each node and the terminals, the current running between them under the myelin; `release` steps a synapse through calcium, the vesicles opening, and the next cell's receptors. Every proportion is cited, and the guide says what is out of scale. The measure is 122 of 161 with it.

**Blood, muscle and an epithelium, 2026-12-18** (#240 step 7; notebooks/assets.md): six more cells. `red_blood_cell` (cut, or `whole`), `neutrophil` and `lymphocyte` are Cell's, and stand at one scale by their sizes. `engulf` steps a neutrophil taking in a bacterium and an amoeba a ciliate. `muscle_fiber` and `sarcomere` are a component of their own, `MuscleFiber`, whose `contract` slides filaments that keep their lengths, as a test holds. `intestinal_epithelium` is drawn by another, `Epithelium`, to its junctions and basement membrane.

**Viruses, 2026-12-18** (#240 step 7; notebooks/assets.md): a new component, `Virus`, and five of them: `bacteriophage_t4`, `adenovirus`, `sars_cov_2`, `influenza_a_virus` and `hiv_1`, each cut open to its genome or `whole`. `infect` takes each through its own life in its cell: near it, attached, entered, copied, leaving. The phage injects its DNA into `e_coli`'s cell; HIV's RNA becomes DNA in a lymphocyte's nucleus. Alone each is to scale; beside its cell it is 2 to 23 times too large, as the guide (figures/viruses) says. The cell holds its place through every step. Next: more cells and viruses, as data on these forms.

**A cell's membrane, 2026-12-18** (#240 step 7; notebooks/assets.md): a new component, `Membrane`, and three drawings on it: `cell_membrane`, `sodium_potassium_pump` and `sodium_glucose_symporter`. Two layers of lipids with the proteins that cross them, and a count for each way across: `diffuse`, `osmosis` (the membrane moves as the cell swells or shrinks), `flow`, `carry`, `pump` (three sodium out and two potassium in for each ATP) and `cotransport`. Tests count what is on each side from the first moment to the last. The guide is figures/membranes, and says what is out of scale.

**DNA and the ribosome, 2026-12-18** (#240 step 7; notebooks/assets.md): two new components, `Dna` and `Ribosome`, each drawn from a sequence, and a drawing on each, `dna` and `ribosome`. `Dna` is a double helix to its measured proportions, and counts unwind it to a ladder, copy it (a leading and a lagging strand) and read its gene into RNA. `Ribosome` builds the protein codon by codon by the standard genetic code, so a letter changed is a mutation. The guide is figures/genes, and says what is out of scale.

**Antibodies and the immune response, 2026-12-18** (#240 step 7; notebooks/assets.md): two new components and a drawing on each. `Antibody` is an IgG or an IgM, built from its chains, taking an antigen at each site. `ImmuneResponse` is one count from before a first meeting with a germ, or with a vaccine, to after the second: the B cell that fits divides, plasma cells make antibodies, memory cells stay, and the second response is faster and larger, with the blood's antibody drawn under it day by day. The guide is figures/immunity.

**How DNA is packed, 2026-12-18** (#240 step 7; notebooks/assets.md): a new component, `Chromatin`, and a drawing on it, `chromatin`. One count zooms out from bare DNA through a nucleosome, beads on a string, the uneven chain, loops and the nucleus to a chromosome, each stop to its own scale with a bar that says it. The regular 30-nanometer fiber of older books is not drawn, since it is not found in human cells. The guide is figures/packing.

**A whole cell in salt water and in fresh, 2026-12-18** (#240 step 7; notebooks/assets.md): `Cell` has a count, `osmosis`, that runs either way from the normal cell at 0. A red blood cell shrinks and grows spikes at -1, is a ball at 1 and has burst at 2, with its membrane's area held as it swells. A plant cell is limp at -1 and drawn in from its wall at -2; in fresh water its wall holds it, so it goes no higher. The guide is figures/cells, which points to the membrane's drawing for why the water moves.

**A killer T cell and an infected cell, 2026-12-18** (#240 step 7; notebooks/assets.md): a new component, `KillerTCell`, and a drawing on it, `killer_t_cell`. One count, `kill`, from a healthy cell read and passed by to the next infected cell found: its receptors fit a piece of the virus held on MHC class I, its granules open into the gap, granzymes go in by perforin's pores, and the cell shrinks, blebs and breaks into apoptotic bodies, its membrane whole throughout, while the T cell lets go unharmed. The guide is figures/immunity, which says what antibodies deal with and what killer T cells do.

**A malaria parasite in a red cell, 2026-12-18** (#240 step 7; notebooks/assets.md): a new component, `Plasmodium`, and a drawing on it, `plasmodium_falciparum`. One count, `infect`, all to one scale: a merozoite holds a red cell and goes in through its membrane, is a ring and then a trophozoite as it eats the cell's hemoglobin and leaves the dark pigment, divides into 16, and the cell bursts and they hold the next. The guide is figures/malaria, which says why the fever comes back and that the mosquito and the liver come before.

**The lysogenic cycle, 2026-12-18** (#240 step 7; notebooks/assets.md): `bacteriophage_lambda`, a sixth virus on `Virus`, with a tail that bends and never contracts (`tail`) and a life that can wait (`life.lysogenic`). Its `infect` runs to 7: its DNA closes to a ring, joins the cell's as a prophage, is copied as the cell divides into two that both have it, and comes out again in the one whose DNA is damaged, which bursts. The guide is figures/viruses. A malaria parasite's label is now "parasite", its stage left to the story.

**PCR, 2026-12-18** (#240 step 7; notebooks/assets.md): a new component, `Pcr`, and a drawing on it, `pcr`. One count, `step`, through three cycles of heat, cool and warm, with the tube's temperature beside it: 2, 4 and 8 pairs. How long each strand is follows from what it was built on, so the target alone first comes of the third cycle, 2 pairs of the 8, and the same polymerases work again after each heating. The guide is figures/genes.

**The end of a chromosome, 2026-12-18** (#240 step 7; notebooks/assets.md): a new component, `Telomere`, and a drawing on it, `telomere`: a chromosome with its four ends capped, and one of them opened out letter by letter. `copy` shows why it shortens, with the last primer's place left empty and one of the two copies shorter; `extend` shows telomerase building repeats from the RNA it carries; `divisions` shortens the caps. The guide is figures/packing.

**Closed and open chromatin, 2026-12-18** (#240 step 7; notebooks/assets.md): a new component, `OpenChromatin`, and a drawing on it, `euchromatin_and_heterochromatin`: a nucleus with both kinds in it, and one chain of nucleosomes up close. One count, `open`, takes a gene's stretch from closed and silent through tagged and let apart to read, while what lies beside it stays closed. The guide is figures/packing, which says that a cell's type is largely which DNA it keeps open.

**A virus in a helix, 2026-12-18** (#240 step 7; notebooks/assets.md): a fourth form of `Virus`, `helical`, and the tobacco mosaic virus on it: the whole rod, a stretch cut open to its RNA, and one turn from above. One count, `assemble`, builds it round its RNA. It refuses `infect`. The guide is figures/viruses.

**Neither plant nor animal, 2026-12-18** (#240 step 7; notebooks/assets.md): Euglena, on a new form of `Cell`, `flagellate`. One count, `dark`, takes it from light, where it makes its food, to days without, where its chloroplasts shrink and it takes food in. The guide is figures/cells.

**A virus like a bullet, 2026-12-18** (#240 step 7; notebooks/assets.md): the rabies virus, on a fifth form of `Virus`, `bullet`: an envelope with spikes on all but its flat end, and its RNA and protein in one coil inside, cut open or whole. It refuses `infect`. The guide, figures/viruses, gives the heights that set the eight viruses side by side at their true sizes. Ebola is not drawn.

**A water bear, and how it dries, 2026-12-18** (#240 step 7; notebooks/assets.md): `Tardigrade`, a plan of its own, and `water_bear` on it, seen through. `walk` counts steps, in the order measured, and `dry` takes it from a drop of water to a tun, 38% shorter with its legs in, and back. The guide is figures/insects, and says what people get wrong about what it survives.

**Flatworms: a planarian regrows, a tapeworm sheds, 2026-12-19** (#240; notebooks/assets.md): `Flatworm`, a plan of its own, with `planarian` and `pork_tapeworm` on it, seen through. `regrow` cuts a planarian in three and grows each piece into a small whole worm, the new tissue budding from each cut and the eyes forming in it first. `shed` counts a tapeworm's segments moving back from its neck, ripening and filling with eggs, the last breaking off each count; `view: "scolex"` shows its suckers and hooks holding on among the gut's villi. "Worms" finds the flatworms too. The guide is figures/worms. Archaeopteryx, the ammonite, the trilobite and Pteranodon wait on open sources; Ebola is not drawn, by decision.

**A lizard's tail, 2026-12-19** (#240; notebooks/assets.md): `leopard_gecko` on Reptile, its thick tail drawn with a new proportion, `tailGirth`. A lizard whose sources say it drops its tail is given `autotomy`, and `dropTail` breaks the tail across a fracture plane in its middle part, the piece falling behind and wriggling, still by 1. Every other species draws as it did.

**A tick, 2026-12-19** (#240; notebooks/assets.md): `Tick`, a plan of its own, with `deer_tick`: from above, from the side, or feeding in the skin cut through. `engorge` swells it round a scutum and legs that keep their size, red-orange going gray; `mood: "questing"` puts it on a blade of grass, its first legs held out; `remove` takes it off as the CDC says, tweezers closing at the skin and pulling straight away. The guide is figures/insects.

**A pill bug, 2026-12-19** (#240; notebooks/assets.md): `Isopod`, a plan of its own, with `common_pill_woodlouse`: from above or the side, its head, the seven plates of its pereon over fourteen legs, the five of its pleon, the pleotelson and uropods, and two pairs of antennae. `curl` rolls it into a ball, its back bending round, its legs folded in and its antennae drawn in. The guide is figures/crustaceans.

**A hermit crab, 2026-12-19** (#240; notebooks/assets.md): `HermitCrab`, a plan of its own, with `common_hermit_crab`: from the side, in a whelk's shell drawn by the rule it grew by, its large right claw, small left one, carapace, walking legs and soft abdomen. `withdraw` draws it in, its large claw across the opening; `change` moves it out of its shell, its abdomen bare, and into a larger one. The guide is figures/crustaceans.

**A sea otter, 2026-12-19** (#240; notebooks/assets.md): `SeaOtter`, a plan of its own, with `sea_otter`: from the side, afloat on its back with a stone on its chest. `crack` strikes a mussel on the stone until its shell breaks and takes it to the mouth. The guide is figures/pinnipeds.

**A crab and a lobster molt, 2026-12-19** (#240; notebooks/assets.md): `molt` on `Crustacean`, 0 to 1, takes the animal out of its old shell, soft, and lets it swell and harden. A crab backs out under the back of its carapace, seen from above; a lobster or crayfish folds up out of the joint behind its, thorax first, and flips its tail free. The guide is figures/crustaceans.

**Meiosis, beside mitosis, 2026-12-18** (#240 step 7; notebooks/assets.md): `germ_cell`, a round cell with `division: "meiosis"`. `divide`, 0 to 7, takes it from one cell to four: the pairs join and exchange an arm's end, line up, and part, and then the copies part. `lineup` turns a pair round, so the four come out otherwise. The same cell with `division: "mitosis"` stands beside it, in the same colors. The guide is figures/cells.

**What a mitochondrion does, 2026-12-18** (#240 step 7; notebooks/assets.md): `Respiration`, and `cellular_respiration` on it, is photosynthesis run back in the same atoms and colors. `respire`, 0 to 4, takes half a glucose through one mitochondrion, or through a stretch of its inner membrane, and counts what goes in and comes out: 56 protons and 16 ATP. The guide is figures/photosynthesis.

**An enzyme, used and not used up, 2026-12-18** (#240 step 7; notebooks/assets.md): `Enzyme`, and `lactase` on it, cuts three sugars with one enzyme, which is drawn the same after each. `react`, 0 to 9, counts three steps to a sugar; `heat` unfolds it, and an `inhibitor` takes its pocket or changes it from another site. The guide is figures/membranes.

**How a cut stops bleeding, 2026-12-18** (#240 step 7; notebooks/assets.md): `Clot`, and `blood_clot` on it, cuts a small vessel open and closes it again, to scale with GasExchange's red cells. `clot`, 0 to 5, goes from a whole vessel through the platelet plug and the fibrin threads to the healed wall and the clot dissolved. `hemophilia` makes no threads, so the plug gives way and the bleeding goes on; `wall: "unbroken"` is the same clot in a vessel not cut, which it blocks. The guide is figures/responses.

**How insulin lets sugar in, 2026-12-18** (#240 step 7; notebooks/assets.md): `InsulinUptake`, and `insulin_uptake` on it, is a muscle or fat cell's membrane at Membrane's scale, with its carrier and glucose. `uptake`, 0 to 5, binds insulin to its receptor, brings two vesicles of carriers up into the membrane, lets glucose in through them, and takes them back once the insulin has gone. `diabetes` is `type1`, no insulin and no carriers up, or `type2`, a weak answer and fewer. The guide is figures/responses.

**What an allergy is, 2026-12-18** (#240 step 7; notebooks/assets.md): `Allergy`, and `allergy` on it, is the lining of a nose with a B cell, a mast cell and a small vessel under it. `allergy`, 0 to 5, goes from a first meeting with pollen, through the IgE made and seated on the mast cell, to a second meeting that joins one IgE to the next and lets the granules go. At 3 the mast cell is armed and nothing has been felt. `allergic: false` makes no IgE, and nothing happens either time. Antibody draws a third class, `"IgE"`. The guide is figures/immunity.

**How a vaccine trains the body, 2026-12-18** (#240 step 7; notebooks/assets.md): `Vaccination`, and `vaccination` on it, is the cells above a line of months and years: the antibodies in the blood, the memory cells and the germ. `vaccinate`, 0 to 5, goes from a first dose, through the antibodies fallen and the memory kept, a booster that builds on it, to the germ met and gone under the line of illness. `vaccinated: false` is never vaccinated, and the germ goes over it. `HerdImmunity`, and `herd_immunity`, is a crowd: `spread` counts the times a germ is passed on, and `vaccinated` the share it can't pass through, so with most vaccinated it never reaches two babies too young for a vaccine. The blind set lost one found first to it, 34 of 60. The guide is figures/medicines.

**Why antibiotics kill bacteria and not viruses, 2026-12-19** (#240 step 7; notebooks/assets.md): `Antibiotic`, and `antibiotic`, is E. coli beside an adenovirus, a virus of colds, each as its own component draws it. `act`, 0 to 4, brings an antibiotic to both: `drug: "penicillin"` breaks the wall and bursts the cell, `"tetracycline"` sits on the ribosomes and stops its proteins, and the virus, with neither, is untouched. `AntibioticResistance`, and `antibiotic_resistance`, is an infection under a course: the easily killed die, then the hardier, and the two with a resistance gene live, multiply, and make the next course fail; `stopped: true` stops the course early and leaves the hardier too. The blind set lost one found first to it, 33 of 60. The guide is figures/medicines, its section ANTIBIOTICS.

**Why a body runs a fever, 2026-12-19** (#240 step 8; notebooks/assets.md): `Fever`, and `fever`, is a head with the hypothalamus at the base of its brain and germs in its throat, a patch of skin over a muscle, and a chart of the set point and the temperature. `fever`, 0 to 5: a white blood cell's pyrogens turn the set point up; the body, below it, shivers, which makes the heat, and narrows its skin's vessels; it reaches the set point; the set point falls and the body, above it, flushes and sweats. The germs make none of the heat. It is filed as one of the body's responses, not a cell, since the search takes a kind's word as a name; the clot, insulin uptake and the allergy are responses too, and the vaccination and the antibiotic medicine (notebooks/assets.md, "what the body does, filed under what it is"). The guide is figures/immunity, its section FEVER, and it puts Anatomy's `brain_inside` beside it for where the hypothalamus is.

**How a cut heals, 2026-12-19** (#240 step 8; notebooks/assets.md): `Healing`, and `wound_healing`, follows the clot: a patch of skin, in Fever's layers and colors, cut into its dermis, and a chart of the scar's strength against the skin's. `heal`, 0 to 5: white cells clear the cut; granulation tissue grows up, fibroblasts laying collagen and new vessels growing in, while the outer layer creeps in under the scab; the scab comes off once the skin has closed; over months the collagen is relaid in parallel, and a year on the scar has no hair or sweat gland and four fifths of the skin's strength. The clot's parts keep their names. It is a response, and the guide is figures/responses, its section HEALING.

**Why a muscle is sore after new exercise, and grows, 2026-12-19** (#240 step 8; notebooks/assets.md): `MuscleRepair`, and `muscle_repair`, builds on MuscleFiber. It draws sarcomeres along three myofibrils, a bundle of seven fibers cut across with their satellite cells, and a chart of lactate, soreness and the fibers' size. `train`, 0 to 5: lengthening under load overstretches the weakest sarcomeres and smears their Z discs; the lactate is gone within the hour; the soreness comes a day or two on, with white cells at the damage; satellite cells divide and fuse in as new nuclei; and with training each fiber grows thicker, with more myofibrils, and no more fibers. It is a response, and the guide is figures/responses, section MUSCLE REPAIR.

**Blood types, and giving blood, 2026-12-19** (#240 step 8; notebooks/assets.md): three drawings on one rule, that an antibody holds to a cell that has its sugar. `BloodTypes` (`blood_types`) draws A, B, AB and O side by side: `layers`, 0 to 3, adds the last sugar to the chain they share, then the plasma's antibodies, then RhD. `Transfusion` (`blood_transfusion`) gives any of the eight types to any other: `transfuse`, 0 to 4, and where they mismatch the receiver's antibodies hold, clump and burst the donor's cells; `give: "plasma"` turns it about, so AB can give to anyone. `RhPregnancy` (`rh_pregnancy`) is why the second pregnancy is the one at risk: `course`, 0 to 5, and `injection`. A blood type is filed as a trait, a new kind. The guide is figures/medicines, its section BLOOD TYPES.

**How an artery clogs, to a heart attack or a stroke, 2026-12-19** (#240 step 8; notebooks/assets.md): `Atherosclerosis` (`atherosclerosis`) draws one artery cut along and cut across, and the heart it feeds. `clog`, 0 to 6: LDL in under the lining, foam cells, a core of fat under a fibrous cap, the cap broken, a clot on it, the muscle past it dying. The fat is in the wall, the wall swells outward, the channel loses no more than 20 percent before the cap breaks, and the heart beats on while a part of it dies, each held by a test. `feeds: "brain"` sends a piece of the clot on, a stroke; `narrow` with `effort` is angina; `statin` leaves a thicker cap; `stent`, 0 to 3, opens the channel and leaves the plaque in the wall. Its blood, platelets and threads are Clot's. It is filed as a disease, a new kind. Of entries the search can't tell apart, the one whose title says more of what is asked now comes first. The guide is figures/responses, its section CLOGGED ARTERIES.

**Where the missing structures could come from, 2026-12-18** (#240; notebooks/anatomy.md): a table of open sources, their licenses and sizes, for the structures no figure can draw yet. Nothing is downloaded. The islet and the skin's drawings come first, by the importer we have; then the tonsils, the thyroid and an ear, as meshes.

**Every figure is what its generator draws, 2026-12-18** (#240; notebooks/anatomy.md): a part that showed nowhere was left out of the spec, not of the drawing, so 22 figures differed from their specs. They are drawn again, better framed and with small gaps closed. `drawn.test.ts` fails when a generator, a spec or a drawing changes without a redraw (`pnpm --filter @vizmode/scene redraw`).

**The pelvic floor, the tailbone and what came first, 2026-12-18** (#240; notebooks/anatomy.md): the pelvic floor is drawn on both sides, from below and, in `pelvic_floor_muscles_top`, from above; `tailbone` and `tailbone_side` draw the sacrum and the coccyx. Of the 21 questions another figure answered first, seven are put right, by two rules of search (a word in capitals is a name; the side a part lies on is not the part) and by what seven figures and two conditions are called. The measure finds 131 of 161, from 122, one of them by a question whose answer is now taken as two figures together, and 29 of the 45 held out, as before. The notebook judges each of the 13 left.

**A finger's tendons, and arteries with veins, 2026-12-18** (#240; notebooks/anatomy.md): `finger_tendons` draws one finger from the side, the source's tendons with the five pulleys laid round them; `arteries_veins` the body's main vessels, red and blue, with the heart. An everyday name no ontology has ("whiplash", "slipped disk") is filed under its term where MedlinePlus says it is that. The measure finds 135 of 161, from 131, and 29 of the 45 held out. Spinal stenosis finds the neck's and the lower back's spine, and no figure has the canal it narrows as a part.

**The spinal canal, 2026-12-18** (#240; notebooks/anatomy.md): the space in a vertebra's ring is a part of `lumbar_vertebra`, `cervical_vertebra`, `thoracic_vertebra` and `disk_nerves`, found from the bone that closes round it (`ringed`) and tinted so the page shows through. Spinal stenosis is filed at it, and finds them. The measure finds 136 of 161, from 135.

**The questions that lacked a part, 2026-12-18** (#240; notebooks/anatomy.md): of ten, five have it. `herniated_disk`, `shoulder_capsule` and `abdominal_muscles` are new, `lungs_inside` has the pleura, and `intestines` and `pelvic_floor_muscles` the anal canal. A part whose shape follows from what bounds it can be drawn with no mesh of its own (`scripts/bounded.ts`). The tonsils, the islets, the thyroid, the parotid and the wisdom teeth each need a source, named with its size in the notebook. The measure finds 140 of 161, from 136.

**Figures that move, and a heart that beats, 2026-12-18** (#240; notebooks/anatomy.md): an anatomy figure's asset can hold a motion, a few handles and where each goes, which `src/figure-motion.ts` draws; at rest its marks are the ones it always had. `heartbeat`, four counts a beat, moves `heart_chambers`, both sides at once, and the new `heart_left_side`, where the mitral valve shuts before the aortic opens. The notebook gives each number's source, or says it is judged. "How the heart beats" finds the one that beats. The measure finds 142 of 164.

**A chest that breathes, 2026-12-18** (#240; notebooks/anatomy.md): `chest_inside` is new, the chest cut from side to side, with ribs, diaphragm, heart, airways and lungs, each lung laid from what bounds it. `breath`, two counts a breath, turns the ribs and draws the diaphragm down, and the lungs follow. In search, "how it moves" now asks for a figure that does. The measure finds 143 of 165.

**A swallow, 2026-12-18** (#240; notebooks/anatomy.md): `swallow` sends food down the gullet, on `digestive_system` and on the new `esophagus`, which draws the food too: wide round it, and tight behind it. The measure finds 143 of 165, as before.

**A bend, 2026-12-18** (#240; notebooks/anatomy.md): `bend` bends the new `knee_hinge` and `elbow_hinge`, each side from its own bones, whole: the kneecap slides round the thigh bone's end on its tendon. The measure finds 146 of 168.

**The muscles that move an elbow, 2026-12-18** (#240; notebooks/anatomy.md): `elbow_muscles` bends with its biceps, brachialis and triceps, each fixed to its bones and holding its volume, so that two shorten and thicken as the third is drawn out. The measure finds 151 of 173.

**An eye that focuses, and a pupil, 2026-12-18** (#240; notebooks/anatomy.md): `eye_focus` goes from far to near with the muscle, the fibers and the lens in view at once, and in that order: the muscle tightens, the fibers slacken, the lens rounds up. `eye_pupil` opens from bright light to the dark. The measure finds 156 of 178.

**What is commonly done, 2026-12-18** (#240; notebooks/anatomy.md): nine procedures are filed as conditions are, so "tracheostomy", "spinal tap", "knee replacement" and "C-section" find the figure of where each happens. The epidural waits for a figure with the sac round the cord. The measure finds 165 of 187.

**Next on #240,** the body's other gaps, the most asked first (the notebook lists them all, with where to look):

- **Conditions of the nerves** beyond sciatica and carpal tunnel syndrome (cubital tunnel, foot drop, a pinched root): their terms are to be checked against their ontologies.
- **The sites of 83 conditions** rest on textbook knowledge, not their term's definition (marked `t` in `scripts/conditions.ts`): a clinician should read them.
- **Lymphatic organs:** BodyParts3D has the thymus and the spleen, both drawn. The Human Reference Atlas lists a lymph node, the palatine tonsils, the thymus and the spleen, not downloaded yet. Neither has the body's lymph vessels or its nodes in place.
- **Meninges:** BodyParts3D has one mesh, the tentorium cerebelli; the Atlas's catalog lists none, and no open mesh was found elsewhere.
- **Ear ossicles and the muscles of mastication:** neither source has a mesh. OpenEar (CC BY 4.0) has the ossicles; the muscles still need a source.

**New questions held out, 2026-12-18** (#240; notebooks/anatomy.md): the 45 held out from the anatomy search's tuning had been seen, so they joined the open questions, and 48 new ones are in a file of their own, `packages/core/test/anatomy-held-out.ts`, which no one who draws figures or tunes the search opens. The library's first answer shows the thing for 194 of the 232 open ones and 25 of the 48 held out.

**Breathing at the alveolus, 2026-12-18** (#240; notebooks/anatomy.md): a new component, `GasExchange`, and a drawing on it, `gas_exchange`: the wall between an alveolus's air and a capillary's blood, to scale. `exchange` takes one red cell past it, from blue to red, as oxygen goes in and carbon dioxide comes out. Every dot is the same amount of gas, so both can be counted: the blood comes with 6 of 8 oxygens and 21 carbon dioxides and leaves with 8 and 19. The guide is figures/membranes, which says that nothing pumps them. "Heart stent" finds the coronary arteries. The measure finds 197 of 238.

**The conditions no question had asked for, 2026-12-18** (#240; notebooks/anatomy.md): what goes wrong and what is done are now filed from MedlinePlus's own lists, system by system, 310 in all from 109, so "hiccups" finds the diaphragm and "hepatitis" the liver. The measure finds 200 of 238 open questions, from 197, and 28 of the 48 held out, from 25. Six rules of ranking raised only the open count, so they were taken out; the notebook has them.

**How a kidney makes urine, 2026-12-18** (#240; notebooks/anatomy.md): `nephron` moves, by `urine`, 0 to 6. A day's 180 liters go in as 120 dots, and one is left; each dot taken back stays beside the wall it went out through, and the salt goes with them. Measured against OpenStax's shares, stretch by stretch. The measure finds 203 of 242.

**A meal in the stomach, 2026-12-18** (#240; notebooks/anatomy.md): `stomach` is a new figure, the stomach and the duodenum, moved by `digest`, 0 to 7, from where `swallow` ends. A cupful goes in as 80 dots. Each wave lets one through and throws the rest back; the duodenum shoves it on and back, and then a wave takes it along. A flow can now bend with the wall round it. The measure finds 207 of 246.

**How we hear, 2026-12-18** (#240; notebooks/anatomy.md): `ear_inside`, drawn by a new component, `Ear`: the canal, the eardrum, the three small bones, the semicircular canals and the cochlea, composed from published measurements since no source we hold has them. `sound` sends a sound through in half waves, `note` is its note, heard at its own place along the cochlea, and `uncoil` straightens the cochlea to show it. The measure finds 212 of 251.

**Conditions on drawn figures, 2026-12-18** (#240; notebooks/anatomy.md): a condition is found by any figure that has its part, drawn or traced, so "otitis media" finds `ear_inside`. 29 more are filed, of the ear, the nephron, the stomach and the alveolus, 339 in all; 22 wait for a figure. The measure stays at 212 of 251.

**How we keep our balance, 2026-12-18** (#240; notebooks/anatomy.md): `ear_balance`, drawn by a new component, `Balance`: one semicircular canal opened up, beside the head it is in. `spin`, 0 to 4, turns the head and stops it: the fluid lags and the jelly bends, both come to rest as the turn goes on, and both go the other way when it stops. The lag and the bend are worked out from the measured spring and widths. The measure finds 217 of 257.

**Conditions whose place was already drawn, 2026-12-18** (#240; notebooks/anatomy.md): a hole between the atria, a patent foramen ovale, endometrial cancer and hay fever find a figure, and toothache and periodontitis are filed. 341 conditions, 18 in no figure. The measure stays at 217 of 257.

**A tooth cut open, 2026-12-18** (#240; notebooks/anatomy.md): `tooth_inside`, drawn by a new component, `Tooth`: a lower molar in its jaw, from published sizes. `decay`, 0 to 4, takes a cavity from the enamel to the pulp and past the roots, and `treat`, 0 to 4, is the root canal. The measure finds 222 of 262; 17 conditions are in no figure.

**Loose crystals in the ear, 2026-12-18** (#240; notebooks/anatomy.md): `ear_crystals`, drawn by a new component, `LooseCrystals`, why the room spins when someone lies down: the posterior canal, where most positional vertigo is, beside the head. `lie`, 0 to 6, lies back and sits up; each time the crystals fall, drag the fluid and bend the jelly while the head is still. How they fall and push is worked out from published numbers, and the canal's size and standing are measured from an open micro-CT of one ear. It shares the canal's drawing with `Balance`, which is unchanged. The measure finds 225 of 264.

**The thyroid gland, 2026-12-19** (#240; notebooks/anatomy.md): `thyroid_gland`, the gland on the windpipe below the voice box, from the front. BodyParts3D has no thyroid: its shape is one person's, from an open set of CT meshes (de Wilde and others, CC BY 4.0), set into BodyParts3D's neck at the rings the gland lies on, and credited beside it. Its four conditions find it; 13 conditions are in no figure. The measure finds 230 of 268.

**The nerves between the ribs, 2026-12-19** (#240; notebooks/anatomy.md): `intercostal_nerves`, the right half of the chest seen from inside, with the spine and the breastbone halved: each nerve out of its foramen and round under its rib, below the rib's artery, and on under the first seven cartilages. BodyParts3D has no mesh of them, so they are laid by landmark, as the limbs' nerves are. `nervous_system` draws them too, on both sides, each from the spinal cord. The measure finds 232 of 273.

**The nerves of the hand's back and deep palm, 2026-12-19** (#240; notebooks/anatomy.md): `hand_nerves`, the palm, with the ulnar nerve's deep branch round the hook of the hamate and across the deep palm with its arch, and `hand_nerves_back`, with the radial nerve's superficial branch on into its dorsal digital nerves to three and a half digits, and the ulnar nerve's dorsal branch round the ulna to the last one and a half. Each digital nerve runs with its dorsal digital artery, found in cuts square to each phalanx. `arm_nerves` and `arm_nerves_back` draw the two new branches; their replaced versions are kept. The measure finds 235 of 279.

**What is asked for by name is where it is, 2026-12-19** (#240; notebooks/anatomy.md): a figure with a place in the body, asked for by the whole of its name, no longer loses for a region it isn't in: "which spinal cord segment controls the arms" finds the spinal cord again. A blood clot, which has no place of its own, is still where the question puts it. The measure finds 236 of 279.

**The thumb's two nerves, 2026-12-19** (#240; notebooks/anatomy.md): the median nerve's palmar digital nerves now run down both sides of the thumb, with its artery; one was missing.

**The skin's layers, 2026-12-19** (#240; notebooks/anatomy.md): `skin_layers`, drawn by a new component, `Skin`: a block of an arm's skin with its layers at their true thickness, a hair with its oil gland and muscle, both kinds of sweat gland, vessels and nerve endings, and beside it the epidermis twenty times larger, cell by cell. `rise`, 0 to 2, follows one cell from the bottom to the surface. 21 skin conditions find it. The measure finds 247 of 290. Next here: how deep a burn goes, and where a tattoo's ink sits.

**Known:** E2E's MCP job on main twice got no macOS runner for 15 minutes and was cancelled (not a test failure); a rerun passed each time. The census test is flaky under load (once "no explainer of yours is named…"). Callouts and Bubble don't see each other's labels (the lint warns).

## Tree

- **Committed** on `main`, pushed to `origin` (github.com/vizmode/vizmode).
