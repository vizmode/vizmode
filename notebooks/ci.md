# CI

## 2026-12-08: three lanes and a deploy gate (session `03a8833d`)

CI is sized to what it protects, a working main and a deploy that works, and no larger, since CI that runs too much or comes too early slows a project that changes daily. Tests never call ElevenLabs or Claude for real: a real call costs money on every run, depends on another company's service, and can't be repeated exactly. So none of the workflows has a secret.

**The fast lane** (`.github/workflows/ci.yml`), on every push to any branch and on a fork's pull request:

- `pnpm install --frozen-lockfile`, `pnpm build`, `pnpm check`, `pnpm lint`, `pnpm test`;
- then `pnpm --filter @vizmode/mcp deploy:production --dry-run`. It needs no Cloudflare login: signed out it reads no account, builds everything for production, checks the configs and bundles each Worker, uploading nothing. It runs last because it leaves a production build of the site, which the tests' stack refuses.
- A newer push to the same branch cancels the older run. A pull request from a branch of this repository doesn't run twice: its push ran it.
- **Arm Linux** (`ubuntu-24.04-arm`), for two reasons found on the first run, on x86:
  - The golden hashes of drawn icons and rigs (`scene/test/icons.test.ts`, "timer", and `rigs.test.ts`, Dog lying afraid) differ on x86 in the last bits of a float. They were made on Apple Silicon and match on Arm Linux. This is not CI's to fix, but it matters beyond CI: the hosted engine runs in workerd on Cloudflare's machines, which are x86, so a drawing's numbers can differ in the last bits between a Mac and the service, and the parity suite's "byte for byte" holds on Macs and Arm but not necessarily in production. The likely cause is V8's C++ math (fdlibm) compiled with fused multiply-add on arm64. Not measured further. Issue #168 asks whether to round coordinates before hashing.
  - `host-local/test/mcp.test.ts` exports a video, so the lane installs ffmpeg with apt (about 20 s).
- Measured: 5 min 32 s to 6 min 54 s a run; the unit tests take about 4 min of that, the dry run about 30 s.
- One flake seen once: `mcp/test/import.test.ts`, "limits attempts without the token", failed once on x86 and passed on every run since. It expects 40 bad guesses in a second to reach a limit of 30 a minute. A plausible cause is a window that turns over partway through the burst. Left as it is, by the coordinator's decision: unit tests have no quarantine, and one failure isn't a pattern. If it fails again, look at how workerd's local rate limiter counts its window.

**The browser lane** (`.github/workflows/e2e.yml`), on each push to main, by hand, and nightly. One job each for host-local, mcp and auth, run in parallel, on **macOS**:

- Playwright's own Chromium and WebKit (`pnpm e2e:browsers`), cached by Playwright's version. ffmpeg comes from Homebrew for host-local (40 s).
- `ELEVENLABS_API_KEY` and `ANTHROPIC_API_KEY` are set empty in both lanes.
  - The end-to-end tests speak through a fake voice and refuse every connection off the machine (`host-local/e2e/offline.ts`, merged the same day). The Workers under test get stand-in secrets from the tests.
  - `VIZMODE_TTS` is not set. Each test says whether its server speaks, and a speaking server inherits the rest of the environment, so `VIZMODE_TTS=off` there would silence the fake voice.
  - The first runs, from before that merge, set `VIZMODE_TTS=off` and left the keys unset, because the old `live.e2e.ts` treated any defined key as speech.
- On failure, the screenshots and videos the tests leave (`VIZMODE_E2E_OUT`, `VIZMODE_SHOTS`, `VIZMODE_AUTH_SHOTS`) are uploaded as an artifact, kept 7 days. The tests take no Playwright traces.
- **Why macOS and not Linux.** The first runs were on Linux (ubuntu-latest, x86). auth passed. host-local and mcp failed seven tests, all for the platform:
  - Playwright's Chromium on Linux has no H.264 or AAC encoder. So `video.e2e.ts` fails ("this browser cannot encode AAC sound"), and four mcp tests wait in vain for the Video and Download buttons, which the player shows only where a video can be made (interface, license, sharing, and share-view's popover).
  - WebKit on Linux is the GTK port. `video.e2e.ts`'s audio length differs there, and `my-stories.e2e.ts`'s cookie by header (a workaround for macOS WebKit) found no rows.
  - Quarantining seven tests would have dropped exactly what the tests are for. The browsers to serve are Chrome and Safari, on Macs, iPads and phones, which Linux's codec-less Chromium and GTK WebKit are not, and macOS runners cost nothing for a public repository.
- On macOS, three tests failed, and none was the platform:
  - `raster.e2e.ts`'s painting budget, quarantined (below).
  - `share-view.e2e.ts`, the popover at every size: axe found the Link field's Copy button (`.vm-button > span[aria-live="polite"]`) short of contrast. It failed in a different size and theme each run, and never on a Mac at a desk. The button is disabled, at opacity 0.45, until the link arrives. When it is enabled it fades in over `--vm-fast` (120 ms), and `linkIn` returns just as the link arrives. On the slower runner axe measured mid-fade, a color the button never rests at. It isn't a contrast problem in the style. The fix is the test's: `mcp/test/axe.ts`'s `audit` now waits for the page's CSS transitions to end, up to 2 s, before axe runs. That serves every caller. Only transitions: an animation may loop.
  - `interface.e2e.ts`, "axe finds nothing on any page or surface…": timed out at 300 s, twice. Measured on a Mac alone (M-series, 2026-12-08), it takes 221 s:
    - 260 surfaces audited, in 6 schemes and widths, 30–52 s each;
    - axe itself takes 21 s of that;
    - the fixed 450 ms settles take 117 s;
    - loading and acting take the rest.

    So the test is 73 % of `pnpm e2e`'s limit even locally, and the three-core runner, with the package's other files beside it, is simply slower. In CI (`CI` set), that test has 600 s; elsewhere the limit is unchanged. If it grows further, the 6 schemes and widths could be 6 tests, which `node --test` would spread across cores.
- Measured on macOS, last on the merged tree (run 48133101161, 2026-12-08):
  - auth: 2–3 min of tests, a 4–6 min job;
  - host-local: 9.5–11 min of tests, a 12–13 min job;
  - mcp: 13 min of tests, a 16 min job, with the interface audit's longer time.

  Linux took host-local's tests in 6 min 16 s. The lane takes as long as its slowest job, about 16 minutes.

- The free plan runs 5 macOS jobs at once. Queued macOS jobs sometimes waited 10–20 minutes for a runner, and twice one was cancelled after 16–18 minutes without ever getting one. The cause wasn't established; probes and comparison runs were taking macOS runners at the time. A job lost that way shows as cancelled, with no steps, and `rerun.yml` runs it again (2026-12-15, at the end).

**The quarantine** is `.github/e2e-quarantine.txt`: exact test names, one a line, each with its reason. The workflow passes each to `node --test --test-skip-pattern` and posts a warning on the run's page naming it, since Node doesn't list a test it skips by pattern. Nothing is retried until it passes. On 2026-12-08 it held two, and now holds one:

- `raster.e2e.ts`, "a 100 by 100 field animating draws within a frame's time in Chrome": a 40 ms painting budget set on a developer's Mac. The runner, a three-core VM with no GPU and the package's other test files running beside it, took 62.8 ms. It still runs locally.
- `live.e2e.ts`, "a Tone sounds while its turn plays, and at rest follows its slider as the user moves it". It found a real bug, issue #175. A slider's arrow key steps from the value of the last frame drawn (`viewer/src/controls.ts`), so two presses within one frame make one step. On the runner's slow frames, one of five presses was lost: the tone sounded at 406.56 Hz, exactly 264 × 1.54, for 1.55. It passed in an earlier run on the same runner. Fixed the same day: a control's keys now step from the value it last set until a frame shows it (`viewer/test/controls.test.ts`), and the test left the list.
- The WebKit audio test in `live.e2e.ts` ("in WebKit, sound cut off mid-turn pauses…") passed on Linux and macOS, so it isn't quarantined. Another agent was changing `live.e2e.ts` to recorded narration at the time, and this work didn't touch it.

**Nightly** (`.github/workflows/nightly.yml`), at 09:00 UTC and by hand: the browser lane on main, and `packages/mcp/scripts/smoke.ts` against production. The smoke test reads only and needs no account:

- `/`, `/gallery`, `/standards`, `/terms` and `/privacy` on vizmode.ai answer 200;
- `/.well-known/oauth-authorization-server` parses and lists `urn:ietf:params:oauth:grant-type:jwt-bearer`;
- an MCP `initialize` posted to mcp.vizmode.ai with no token answers 401, and its `WWW-Authenticate` names `resource_metadata`, which answers with a `resource`. A GET of `/` redirects browsers to vizmode.ai/mcp, so the check posts, as a client does;
- the first story the gallery lists has an `og:image`, and that image is a 1200×630 PNG.

It takes 4 s, and runs by hand with `node packages/mcp/scripts/smoke.ts` (`--site`, `--mcp` and `--story` move it).

**A smoke test that signs in** was not built: it needs an account for CI, which nobody has made. What it would take:

- Refresh tokens rotate on every use (`auth/src/oauth/oauth.ts`), so a refresh token kept as a GitHub secret works once. Writing the next one back needs a GitHub token that can write secrets, which is worse.
- The clean route is the jwt-bearer grant that auto-connect already serves (`auth/src/ema/`). Production would trust one more issuer, CI's, whose public key is in the auth Worker's config and whose private key is a GitHub secret, mapped to one CI account in an organization of its own. Each night the job signs an identity assertion, exchanges it for an hour's access token, and calls `scene_new`, a beat and `scene_get` over MCP with narration off.
- To decide first:
  - whether production may trust an issuer whose key sits in GitHub, and how far that issuer's mapping is fenced to the one account;
  - that the account's stories stay private and out of the gallery and the metering totals;
  - that the account never voices narration, by a plan limit of zero characters, so the test can't spend ElevenLabs credits even by mistake.

**The deploy gate.** `pnpm --filter @vizmode/mcp deploy:production`, but not `--dry-run`, now runs `scripts/ci-gate.ts` before building:

- It refuses a tree with changes to tracked files, since the deploy builds the tree, not the commit.
- It fetches origin and refuses a HEAD that no remote branch contains.
- It asks GitHub's REST API, with no token (a `GITHUB_TOKEN` is sent if set), for `ci.yml`'s runs at HEAD's commit. Any passed run passes it. Otherwise the latest run decides: one still running is waited for, up to 15 minutes, polling every 15 s; one that failed or was cancelled refuses with its link; none at all is waited for up to 2 minutes, then refused.
- `--skip-ci=<reason>` skips the gate and prints the reason. The browser lane gates nothing: it runs longer, and on main only after the push.
- `test/ci-gate.test.ts` covers the run verdicts and reading the repository from https and ssh remotes.
- Making the dry run fit CI turned up a bug: `wrangler whoami` exits 0 when signed out, so a signed-out dry run said "after reading the account" and listed every secret as unset. `lookAtAccount` now also reads its output.

**Not set:** branch protection on main, which would make the fast lane required for merging. It is an account setting, for the user to decide. The deploy gate makes the lane required where it matters most.

**Pushing workflows.** The gh OAuth token in the keychain lacks the `workflow` scope, so pushes over https that touch `.github/workflows/` are refused. These were pushed over ssh, which the user's key allows.

**Real Safari, not built (issue #169).** Probed on `macos-latest` (macOS 26.7.2, Xcode 26.6), by the coordinator's decision for later:

- Desktop Safari 27.2 works. `sudo safaridriver --enable` needs no password there, and a WebDriver client of about 20 lines (plain `fetch`) made a session in 7.7 s, navigated, ran scripts, sent touch actions and took screenshots.
- The iPad simulator's Safari works only booted and set up first:
  - `xcrun simctl boot` and `bootstatus -b` (1.5–2 min, data migration first);
  - `defaults write com.apple.WebInspector RemoteAutomationEnabled -bool true` (and `IsEnabled`), through `simctl spawn`;
  - `simctl openurl` to launch Safari, allowed to time out;
  - a wait for safaridriver's `/status`;
  - then a session by `safari:deviceUDID`. The first took 40 s and the next 7 s: Safari 26.5, an 834×1124 viewport, 5 touch points.

  Asking safaridriver for a simulator by type alone times out. A boot that is still migrating fails `openurl`.

- **Cost:** 7.5 minutes of a macOS job an attempt, about 4 of them booting. Each failed attempt cost 8–15 minutes of queue and run.
- Playwright's WebKit in the browser lane covers most of what real Safari would. Desktop Safari is the first candidate.

**What the lanes don't cover:**

- real narration (ElevenLabs) and the review agent's Claude calls: never called, by design;
- Claude Desktop's MCP App host and Claude Code's MCP client: the tests stand in for both;
- production signed in (above);
- real Safari, and Safari on iOS or iPadOS (above);
- Linux browsers, and Windows.

## 2026-12-08, evening: the browser lane red since series (session `03a8833d`)

The mcp job failed on every main run that got a runner after series merged (#171), each time on something else; main's run at a36cdd0 (48178637230) then passed. Four failures and two kinds of cancelled run, each found at its cause.

**import.e2e, "import, approve, and find them page by page"** (run 48174772288): it timed out waiting for 26 gallery cards after "More stories".

- The gallery's search is an island loaded with `client:load`, which wakes after the page's `load` event, when its script has arrived. Until then "More stories" is a plain link to the next page alone, as the page works without script. The test clicked it as soon as it showed, so on a slow runner Chrome opened the next page, which holds 2 cards, and the wait for 26 could never end.
- Reproduced here by holding the site's scripts (`/_astro/*.js`) 4 s: the same timeout at the same line. With the fix, it passes under the same delay.
- The fix is the test's: it waits for the island to wake (`e2e/island.ts`'s `awake`, which series-owner.e2e had its own copy of; both use it now). `cardsDrawn` also polls every 100 ms rather than on animation frames.
- Gallery folding (#171) doesn't change the count: the lanterns are in no series, and the test passed on the runs where the island woke first.
- My stories' "More stories" doesn't race the same way: its handler is a page script, which runs before `load`, and `goto` waits for `load`.

**sharing.e2e, "share, embed, unshare, publish and approve"** (run 48162870905): "the poster drew" failed.

- The embed's poster is an `img` placed absolutely at 100% of its frame, so it has a box, and Playwright calls it visible, before its picture has loaded. The test read `naturalWidth` as soon as it was visible.
- Reproduced by holding `poster-light.png` 3 s: at "visible" the image was `complete: false`, `naturalWidth: 0`, 1264 px wide. It now waits for `decode()`, as interface.e2e's poster check does, and passes under the same delay.
- "anyone on a gallery story's page shares it" failed 11 ms later only because it shares the story the first test publishes.

**interface.e2e, the whole-interface audit**: it took 420 s, 476 s and 512 s on the runner, and timed out at its 600 s once (48162870905). Since the 221 s measured this morning it had gained a press on Play before load (Chromium and WebKit, four presses) and the home page's featured stories. Series added no surface to this file: series-owner.e2e audits its own.

- It is now 14 tests. The suite's `before` makes the stack, the stories, the votes and the views, and launches Chromium. A video asked for as the page opens and the presses before load are a test each, and the audit is two tests for each width in each theme: what a visitor meets, and what someone signed in does. (At first it was one test for each width and theme; see the slow runner below.)
- The suite runs 3 at a time (`concurrency`): much of each test is waiting, on 450 ms settles, page loads and a video's frames. One Chromium serves them all, a context each. Each width and theme has a voter of its own, so no test sees another's vote; before, one voter cast and took back a vote in turn.
- Every surface is still audited: the same names in axe.json, the same 260.
- Measured here (M-series, 2026-12-08): the file alone takes 81 s; each audit 28–48 s, the dark desktop one longest, since it plays a story to its end. The mcp suite takes 121 s, down from 214 s. The CI-only 600 s limit is gone: each test has `pnpm e2e`'s 300 s.
- On the runner (48181717372), as 6 audits: the file took 322 s, and each audit 106–165 s. The job's tests took 815 s in all, about as before: three audits at once take the cores the other files would have had.
- But on a slow runner (48198649317, a probe job whose every file ran about twice as long as usual) those 6 audits took 212–300 s each, and one passed 300 s. So each width and theme is now two tests, of about 20 surfaces each, still 3 at a time: each takes half as long, and the file as long as before. Here the file takes 79–93 s.
- With all of this (48205752976, f8e1267, green, and two more mcp jobs of the same tree green beside it): the 12 audits took 23–52 s each on the runner, the file 153 s, and the mcp job's tests 261 s, down from 690–815 s. Not measured apart: part may be a quicker runner, and part the videos, which the audits now stop before they begin to draw, where before each drew for a second or more first, two per width and theme.

**sharing.e2e again, the Share sheet in fullscreen** (48181717372, the first run of these fixes): after the player's Share had closed the sheet, the sheet never opened from the Share pressed in fullscreen. A product bug, not the test's.

- A press on the player's Share moves the focus into the player's frame, which closes the page's sheet at once; the frame's word that Share was pressed reaches the page later, by postMessage. The page took a Share within 500 ms of such a close as the same press (`share-asked.ts`'s `SAME_PRESS_MS`). When the word took longer, the closing press opened the sheet again, and the next Share closed it. On the runner that is what happened; on a busy phone it would too.
- Reproduced by holding every message the page hears 800 ms: the sheet came back after the press that closed it.
- The fix: the frame says when the press on Share began (`ShareAt.pressedAt`: its pointer going down or its key, as `performance.timeOrigin` plus the event's `timeStamp`, which the frame and the page read alike), and a press that began before the close, give or take 100 ms for the two clocks, is the press that closed it, however late its word comes (`samePress`, with unit tests). A frame that doesn't say is judged by the old 500 ms. With the messages held 800 ms the test now passes.

**The `[mcp-sdk] Could not refresh OAuth tokens` line**, in every run's log: the test harness, not the token endpoint.

- wrangler's test harness answers with the Response class of the undici it bundles, not Node's. The SDK reads an OAuth error only from a Response it recognizes (`input instanceof Response`), and otherwise takes the input for the body itself, a string: "[object Response]".
- The test client (`mcp/test/oauth-client.ts`) now hands the SDK Node's Response, as a real client gets. The SDK then reads the token endpoint's answer, JSON per RFC 6749 §5.2: `invalid_grant`, "Grant not found", after account.e2e deletes the account whose refresh token the client still holds.
- The SDK next said the client couldn't forget the refused tokens. The test client now implements `invalidateCredentials`, and the line reads `OAuth "invalid_grant" — invalidating the stored tokens and retrying authorization`.

**host-local's live.e2e, "clicking a node tops up a param that drains…"** (run 48151551200, once): "praise topped it up: 0.72 → 0.7". A control's `aria-valuenow` is the value of the last frame drawn, and the test read it a fixed 100 ms after the click; on the runner no frame had drawn the top-up yet. Its four fixed waits (the top-up, the drain after it, the slider's snap and Page Up) now poll until the value holds, up to 5 s.

**sharing.e2e, the Share pressed in fullscreen, again** (48189396951, after the fix above): the sheet still never showed. A probe on the runner (temporary, branch `browser-lane-probe`, three mcp jobs at once) logged what the page heard. In every sample:

- the Share's word came 3–15 ms after its press, so the run above wasn't a slow relay;
- `exitFullscreen`'s promise settled before the `fullscreenchange` that ends the fullscreen, so StoryPlayer asked for the sheet while the player was still fullscreen, against its own comment ("out of fullscreen first"), and in one sample the sheet opened before the fullscreen ended;
- and here, focus moving into the player's frame closes an open sheet, as a press in the player does (checked by focusing the frame with the sheet open).

So a sheet opened before the fullscreen ends can be closed by the focus the ending gives back to the frame. The last step, the focus coming back, wasn't caught on the runner: the three probe runs all passed. StoryPlayer now opens the sheet once `fullscreenchange` says the fullscreen has ended, in a task after it, or after 2 s if it never says.

**sharing.e2e, Stop in the Download menu** (48193337202, and, by its trace, 48143087925 this morning): after the video started, the busy Download button was clicked and its menu showed no Stop within 10 s. Not seen in the probe runs, but found here once the interface audit was split further (below): the same step in interface.e2e failed on three of six runs with screenshots on, "element was detached" on Stop. The story is 4 seconds long, and its video is made in a second or two: the video was finished, and its Stop gone, before the test had looked. The tests now hold each video they look at being made at its first step, the load of the player that draws it (`e2e/videos.ts`'s `holdVideos`), so its progress and Stop show for as long as the test needs; sharing.e2e then lets it go and waits for the file. The surfaces audited show "Loading the story" with Stop, where they showed a percentage when the test was quick enough.

**my-stories.e2e, "renamed from its row and from its page…"** (48189396951): `AbortError` from its screenshot helper, which waited on every animation's `finished`; an animation cut short, as a menu's is when the dialog it opened takes over, rejects that promise. It now takes a rejection as an end, as `axe.ts` already did.

**series.e2e, "a person's series…"** (48189396951): "Body is unusable: Body has already been read" when it read a 404 page it had held while asking for another. The harness's bodies are to be read at once (miniflare's `dispatchFetch` checks exactly that under `MINIFLARE_ASSERT_BODIES_CONSUMED`). Not reproduced; the test's `get` now reads each body as it arrives and hands back a Response of it.

**host-local's live.e2e, "a click on the bar plays with sound…"** (here, once, with the whole host-local suite running): the play was reported silent, "its narration audio never arrived". The test waited for the line's audio on disk, then clicked; but the page hears of the audio by its live connection, later on a busy machine, and a turn played before the page has its voice plays without it, as it should. The test now also waits until the page has fetched each line's audio, which it does as its word arrives.

**Still open, after the lane went green** (each seen once, in runs of the final code):

- **sharing.e2e, the download step** (48208187094, fc52f1e): the test failed 52 s in with "page.waitForEvent: Target page, context or browser has been closed … waiting for event "download"", and left no "making video" screenshot, so it failed between starting the video and seeing its Stop. That message hid the step: a failed step closes the browser, and the download wait made before it then fails unawaited, which the test reported instead (this morning's 48143087925 failed the same way). The wait's failure is now handled (64c13a9), so the next failure names its step, and a missing Stop says what the bar and menu showed and leaves `sharing-no-stop.png` in the artifact. A Download pressed while its menu is still closing opens it here, so that isn't it.
- **interface.e2e, the presses before load, WebKit on the poster** (48210702814, a probe job of 64c13a9): the story's Play for sound (`.start`) never showed within 30 s. Not looked into further. Since the split, that test runs beside two audits instead of before them.

**After rebasing on main (9ba8c79), a slow machine made here.** The coordinator saw share-view.e2e fail one test in two of its full runs on main, and pass alone. Here share-view.e2e passed three copies at once with 8 of the 10 cores held busy, and the mcp suite passed twice as it is. With 6 cores held busy, the whole mcp suite failed two other tests, both the same race as import.e2e's, a control pressed before its island woke:

- my-stories.e2e: the More menu of a row that "More stories" had just added (`client:visible`, so it wakes as it scrolls into view);
- work-account.e2e: the series page's Share, pressed as the page opened (and, to be safe, the story's More and the account menu in the same test).

Each now waits for its island (`e2e/island.ts`'s `awake`, which my-stories.e2e also had a copy of). The suite then passed with the cores held busy. The share-view failure wasn't reproduced; which of its tests failed isn't known here.

**interface.e2e on main (3ab5473), the share sheet found closed.** On main it failed in every local run, waiting in the sheet for Download, Stop sharing or Publish; it failed so on another branch too, and on this one after the rebase, with the fixes above. This Mac's load average was 60–140 at the time, from other sessions' work: a slower machine than any runner. A probe of the page's own events showed it:

- `5415 share {pressedAt…}`, `5425 dialog open`, `5429 blur IFRAME`, `5431 dialog closed`: the player's word came, the sheet opened, and then came the page's blur from the very press that opened it, which `share-asked.ts` takes for a press in the player and closes the sheet on. As a rule that blur comes first, while the sheet is still closed.
- The fix is the product's: a sheet opened while the page still has the focus lets the next blur go, since it is that press's.
- And the tests' toggle helpers pressed again when the first press hadn't answered within 1–2 s (`openStoryShare`, and `clickUntil` in interface.e2e and account.e2e): on a slow machine the first press's answer was still coming, and the second closed it. They now wait for the page's islands (`island.ts`'s `pageAwake`), press once, and wait up to 30 s.
- With both, interface.e2e passed twice at a load average of 66–82, where it had failed 1–7 tests a run.

**Runs of the final code:** 48205752976 (f8e1267) and 48210679288 (64c13a9) green, all three jobs; of the four extra mcp jobs run beside them, two green and the two failures above.

**Cancelled runs.** Two causes, told apart by the job's runner and annotations:

- Most never got a runner. All three jobs of 48157350483 and 48173191828, host-local in 48143087925 and 48162870905, mcp and auth in 48168671658: each was cancelled after 15 minutes queued with "The job was not acquired by Runner of type hosted even after multiple attempts", beside GitHub's notice "Due to capacity constraints, jobs targeting macOS arm64 runners may experience longer queue times." That is GitHub's capacity, not this repository's; such a job is re-run by hand. The 10–20 minute waits noted this morning were probably the same.
- One was this workflow's own concurrency: 48172463063 was cancelled after 4 minutes by the next push to main.

**Decision: main's lane no longer cancels a run in progress.** `cancel-in-progress` is now `${{ github.ref != 'refs/heads/main' }}`. Only one run was lost that way today, but pushes to main come about every half hour, sometimes minutes apart, and the lane takes 15–20 minutes: in a busy stretch every run could be cancelled, and main would have no finished answer at all. Now a push to main waits for the run in progress, and a newer push replaces a waiting one (GitHub keeps one running and one pending in a group), so every run that starts on main finishes. On other branches a newer push still cancels the older run. Nightly calls the workflow from its own workflow, so its group is apart from the push's.

## 2026-12-09: the lane after rebasing on main (session `03a8833d`)

Main had moved a long way (the sandbox gate, series publishing, the read path, the site's hashed CSP). Rebased on it, the browser lane met new failures, each found at its cause on GitHub's runner by probes: branches named `browser-lane-probe` whose workflow ran two or three mcp jobs at once and whose tests logged what the page saw, deleted afterwards.

**A regression of the late-blur fix, live for a few hours.** `share-asked.ts` let the next blur go when the page had the focus as the sheet opened, by `document.hasFocus()`. That is true while the player's frame has the focus too, as it does after any press there, so the first press in the player after the sheet opened no longer closed it. Now a blur is let go only when the page itself, not the frame, had the focus (`document.activeElement !== playerFrame()`). sharing.e2e presses Chapters with the sheet open and sees it close; without the fix it stays open.

**site-security.e2e, "every island hydrated", owner `/`** (failing on main's lane too). The coordinator asked first whether production was broken, since the hashed CSP was deployed: it wasn't. Signed out, every inline script's hash is in the policy; in WebKit and Chromium every island and player on `/` and a story page loads, with no CORS or CSP errors, before and after that day's deploy, and the player's chunks carry `access-control-allow-origin: *` on both 200 and 304. Probes on the runner then ruled out, one at a time: CSP violations, failed requests, console and page errors, a reload (StoryPlayer's `onStale`), the page being hidden or unfocused. The last probe found it: "first at 1117 of 900; scrolled 0 of 4089".

- The test's first pass scrolls the page 400 px every 30 ms. On a slow runner an island is in view for less than a frame, and the IntersectionObserver never sees it.
- Its fallback called `scrollIntoView()` on the `astro-island` itself, which is `display: contents` and has no box, so the page never scrolled at all. Locally the first pass catches every island, which hid this.
- It now scrolls the island's first element into view, waits up to 20 s for the count of sleeping islands to fall, and goes on to the next; a failure says where each was.
- Awake, the home page's players load their story, and WebKit reports a load it cancels as the test leaves the page as "… due to access control checks": the test waits for the network to go quiet first. That was also the WebKit "access control" error seen here under load.

**A 429 that names itself to the player's frame**: not needed. The frame never fetches a rate-limited path; `/viewer/lib/*` and `/stories/*` are static assets, served before the Worker and its limiter.

**Home players never reload the page** (`storyPlayer({ stays })`). A player that meets a turn it can't draw, with a newer viewer on the server, has its page reloaded once per build; on the home page, whose players are a few of its parts, the bar says the player is too old instead.

**work-account.e2e**: the account menu, opened while the story's sheet was still closing, was closed by the focus the sheet gives back to the player as it finishes. It waits for the sheet to be gone first.

**sharing.e2e, the Share pressed in fullscreen** (open since the evening before): it hasn't recurred since 955ce49, in two lane runs and two probe jobs that logged the page's focus, fullscreen and dialog events around it (48349703856), nor in three runs here with the cores held busy; closed.

**share-view.e2e, the popover fits**: measured at once on the runner, the popover overhung the in-chat view by a pixel (bottom 268.05 of 267), just after its Embed field filled. It now gets up to 5 s to fit, then is measured.

**Runs:** mcp green on the runner on 2fbd07d (48343777270), the first full mcp pass there since series landed; that run's auth and host-local got no runner and were run again. Runner capacity kept cancelling jobs all day ("The job was not acquired by Runner of type hosted"): re-run those jobs, never the whole lane.

## 2026-12-09: a refused command that never ended (session `03a8833d`)

**The failure.** `host-local/test/cli.test.ts`, "delete takes a session's folder, whole, only with --yes, and nothing else", failed on the fast lane twice: 48326173543 (551c549) at `delete a/b --yes`, and 48456054719 (1e9fb76, first attempt) at the second `delete gone --yes`. Both are refusals: the command prints a line and ends with code 2, after a second's work at most. Each time the child was still running at the test's one-minute exec limit, was killed (`code: null`, so `null !== 2`), and the test took 66–69 s. Alone the test passes in 12 s.

**Reproduced here.** A driver ran `vizmode delete a/b --yes` 8–16 at a time, hundreds of times, with 6 cores held busy (load average 35–60), timed each child, and noted when its JS reached `exit` (a preload's `process.on("exit")`). 15 of 3,100 never ended: each reached `exit` within 1–2 s, then sat there until killed (one for 3.5 minutes, asleep, using no CPU). `sample` showed the same stacks in all 11 sampled:

- the main thread in `process.exit` → `Environment::Exit` → `DisposePlatform` → `NodePlatform::Shutdown` → `WorkerThreadsTaskRunner::Shutdown`, joining V8's worker threads;
- one or two worker threads in a Maglev compilation job (`MaglevCompilationJob::ExecuteJobImpl`), which needed memory and waits for a garbage collection (`Heap::TriggerAndWaitForGCFromBackgroundThread`).

So it is a deadlock in Node 26.8's `process.exit`. Exit joins the worker threads without stopping the isolate first. A compile job on a worker thread waits for a collection that only the main thread can run, and the main thread is waiting for that worker thread. The command imports a lot (the MCP server, mathjax, fonts, esbuild) and refuses as soon as it has loaded. Maglev is then still compiling what loading made hot, so the hang needs a busy machine to leave those jobs running at the moment of exit. It is likely the upstream report nodejs/node#64274, cited by a WordPress ticket with the same stacks during `process.exit` (not read here). It is not VizMode's state: no engine, server or lock was involved. `delete` never starts the engine, and `a/b` is refused before any file is read.

**The fix** (`cli.ts`): the command never calls `process.exit`. `fail()` throws a refusal. The command's body is a function, and the top level catches the refusal, prints it, sets `process.exitCode = 2` and closes the engine's process in a `finally`. The process then ends as its event loop empties, the way every successful command already did: Node disposes the isolate before it stops the platform, and the isolate cancels its compile jobs. A fault that is no refusal still prints its stack and ends with code 1. A test checks that `cli.ts` has no `process.exit(` call.

**Shown under the same load**, the old and new command side by side in the same minutes (`ab.sh`, two drivers of 8 at once, 6 cores busy):

| run | command             | old: hung  | new: hung  |
| --- | ------------------- | ---------- | ---------- |
| 1   | `delete a/b --yes`  | 6 of 1,000 | 0 of 1,000 |
| 2   | `delete nope --yes` | 5 of 1,000 | 0 of 1,000 |

The new command also ran 1,600 more times, 16 at once, with none hung. Every hang on the old one was the deadlock above. The full `pnpm test` with the new command and 8 cores busy passed three times, with all 3,076 tests passing each time in 167–175 s, at a load average of 39–52. Under that load the delete test took 15–17 s.

Seen once, not followed: in one full run before the fix, with the cores held busy, mcp's "an import into a curated story, and a curated series' words" failed after 16 s, and four tests after it failed in under a millisecond. It passed in the next run and in the three runs above.

**Not changed:** `engine-child.ts` ends itself with `process.exit(0)` when its parent goes away, which is the same call during the same kind of busy moment. The process is long past loading by then and nothing has shown it hanging, so it is left as it is. If an engine process is ever found alive after its parent ended, look here first. The scripts under `packages/*/scripts` exit the same way. They are run by hand and aren't in the tests.

## 2026-12-10: the actions off Node 20 (session `03a8833d`)

GitHub flagged every run: "Node.js 20 is deprecated. The following actions target Node.js 20 but are being forced to run on Node.js 24". The pins moved to each action's latest release, all on `node24`:

| action                  | was    | now               |
| ----------------------- | ------ | ----------------- |
| actions/checkout        | v4.4.0 | v7.0.1 `3d3c42e5` |
| actions/setup-node      | v4.4.0 | v7.2.0 `8fccf151` |
| pnpm/action-setup       | v4.3.0 | v6.1.1 `73e46992` |
| actions/cache           | v4.3.0 | v6.1.0 `55cc8345` |
| actions/upload-artifact | v4.6.2 | v7.0.2 `cf430e03` |

Each pin is still a full commit, read from its tag through the API, with pnpm/action-setup's annotated tag dereferenced to its commit.

**What the releases between changed, against what these workflows use.** Nothing needed a change.

- checkout: v6 keeps persisted credentials in a separate file, and v7 refuses a fork's pull request under `pull_request_target` or `workflow_run` unless `allow-unsafe-pr-checkout` is set. Neither touches us: we pass `persist-credentials: false` and run fork pull requests under `pull_request`.
- setup-node: v5 started caching on its own when package.json names a `packageManager`, and v6 narrowed that to npm. Ours is pnpm, so the smoke job's bare setup-node caches nothing, and `cache: pnpm` is explicit elsewhere.
- pnpm/action-setup: v6 starts from a pnpm 11 bootstrap and updates itself to the `packageManager` version (pnpm 12, supported since v6.1.0). Its `cache` input defaults to false. Its README now points to a successor, `pnpm/setup`, which we haven't adopted.
- cache and upload-artifact: the majors are the runtime and ESM. upload-artifact v7 adds `archive`, default true, so the zip we upload is unchanged. Our `name`, `path`, `retention-days` and `if-no-files-found` are as they were.

**Runs** (branch `ci-node24-actions`): CI 48610013993 passed with no annotations; main's 48607315972 on the old pins carries the warning. Its first attempt failed `mcp/test/security.test.ts`'s "no tool reaches another person's story": `doesNotMatch(mine.text, /b2/)` matched the readout's random session id (`…-5b21284a`), about a 3% chance a run. That is a test flake, not the actions. E2E 48610020647: auth and mcp passed, with no Node 20 warning. host-local got no macOS runner on three attempts ("not acquired by Runner of type hosted"), and neither did main's host-local that afternoon (48612526217, 48622707735). Its steps use the same actions as mcp's. The upload step runs only on failure, so it didn't run in these runs.

## 2026-12-10: the fast lane in parallel, 9½ minutes to 2½ (session `03a8833d`)

The deploy waits on the fast lane, so its length is how long every deploy waits. It was one job of about 9 minutes, and 7 of them were `pnpm test`, run on one runner.

**Before**, main's run 48682914150 (ec8908bb), one job of 562 s, a run of 583 s; main's four runs before it took 547–577 s. The job's steps:

| step                          | s   |
| ----------------------------- | --- |
| checkout, pnpm, Node, install | 21  |
| ffmpeg from apt               | 22  |
| `pnpm build`                  | 30  |
| `pnpm check`                  | 32  |
| `pnpm lint`                   | 5   |
| `pnpm test`                   | 422 |
| deploy dry run                | 26  |

**Each file alone on the runner** (probe run 48706038780, branch `ci-timing-probe`: ten jobs, each running every tenth file by itself with `node --test`):

- 285 files, 867 s in all. 55 files of 4 s or more make 726 s of it; the other 230 average 0.6 s, mostly a process starting.
- The slowest: host-local `mcp.test.ts` 54 s, `review-daily-cap.test.ts` 50 s, host-local `cli.test.ts` 37 s, `sharing.test.ts` 34 s, `series-publish.test.ts` 28 s, `worker.test.ts` 27 s, `exports.test.ts` 26 s, `series-queue-review.test.ts` 25 s.
- `pnpm test` ran them 3 at a time (the runner's 4 cores less one), in 422 s: 2.1 times faster than one at a time.

**The lane now** (`ci.yml`): four jobs side by side.

- _Build, check, lint_.
- _Production deploy, dry run_, which builds for itself. It no longer has to run last: its production build of the site is in a job of its own.
- _Test i of 6_, six shares of the unit tests. Each runs `node packages/mcp/scripts/test-shard.ts i/6`.
- _CI_, which needs the others and passes only if every one of them passed. It is the one status to require of a branch, if main is ever protected (`notebooks/security.md` now names it).

**The shares** are split by measured time, not by Node's `--test-shard`.

- Node deals the files out in turn by name. At 6 shares that gave 84–169 s of files a share, and at 8, 61–166 s.
- `test-shard.ts` holds each file's seconds, for every file of 2 s or more. A file it doesn't name counts 0.5 s. Each file goes, longest first, to the share with the least so far, so the shares came out at 140–141 s each, and the slowest files land in different shares. The table goes stale as tests are added: "the drawings outgrew one runner", below, says how it was measured again.
- Every file is in exactly one share, whatever the table says, so a stale table only unbalances the shares; it never drops a test. `test/test-shard.test.ts` checks this for 1–10 shares. It also checks that the pattern is `pnpm test`'s, and that the table names no file that is gone, so a renamed slow file is noticed.
- Node runs a share's files in order of name, whatever order they are given in, so a share's slowest file may start last.
- The 6 shares ran 3,202 tests, the 3,197 before plus the splitter's 5. As before, one was skipped.
- Six rather than eight: the slowest file, host-local `mcp.test.ts`, takes 72–75 s with others beside it, and that is already about a share's time. More shares would mostly add jobs, and 9 a run already share the account's concurrent Linux runners with other pushes.

**Built in each share, not once.** The probe also built once and passed the outputs on as an artifact, a 100 MB tar:

- build 23 s, upload 3 s, the next job starting 5 s later, download 2 s.
- But the building job pays its own setup first (14 s), and each share still sets up for itself. So a share's tests would start about 60 s into the run, against 43 s when the share builds for itself. Building in each costs runner minutes, which are free for a public repository, and saves wall time.

**ffmpeg installs in the background.** A share starts apt at its first step, and waits for it, reading its status file, just before the tests. That wait has been 0–1 s, where the step took 22 s. Every share installs it: `video.test.ts`, `cli.test.ts` and viewer's `rights.test.ts` skip their ffmpeg checks quietly without it, and which share they land in depends on the table.

**Caches.** pnpm's store was cached already, by `setup-node`'s `cache: pnpm` (install 3 s). The unit tests launch no browser, so the lane needs no Playwright; `e2e.yml` caches its browsers by Playwright's version already.

**The deploy gate is unchanged.** `scripts/ci-gate.ts` reads the conclusion of `ci.yml`'s run at HEAD, never a job's name, and a run succeeds only if every job does. A share that fails, or is cancelled, fails the run, and so does _CI_. The run is now about 2½ minutes, well inside the gate's 15 minute wait.

**A slow test fixed.** `review-daily-cap.test.ts` waited for a new day of its 30 s days every time before publishing: 15 s on average, up to 30, of nothing. It now waits only when less than half a day is left, as `series-queue-review.test.ts` already did. Its own probe (48708075084): 30–33 s alone, four times on each of two runners, where it was 50.

**Slow, but not for a bad reason:**

- host-local `mcp.test.ts`: 18 tests, each starting its own `vizmode serve` and talking to it over stdio, about 4 s apiece. It is the lane's floor now. Running that suite's tests 3 at a time would be the next lever. It wasn't done: they share one `VIZMODE_HOME`, so each would first need checking for what it reads there that another writes.
- `cli.test.ts`: the same, a process per command.
- `review-agent.test.ts` waits 5 s for the fixture's answer, which comes 3 s after the review is asked; `voicing.test.ts` waits out the 3 s after which a line is "still being voiced". These waits are the behavior under test.

**After** (branch `ci-fast`):

| run         | commit                       | run, s | check | dry run | shares, job s | shares' tests, s |
| ----------- | ---------------------------- | ------ | ----- | ------- | ------------- | ---------------- |
| 48707120390 | 6954327                      | 161    | 88    | 73      | 119–149       | 69–94            |
| 48707669498 | daily cap fixed              | 138    | 65    | 54      | 93–125        | 54–77            |
| 48708006261 | the same, again              | 150    | 64    | 59      | 115–136       | 69–90            |
| 48708353527 | the same, again              | 141    | 85    | 66      | 101–127       | 61–77            |
| 48708727408 | e4fbe10, daily cap reweighed | 147    | 84    | 44      | 103–134       | 58–83            |

A share's job is: setup 11–16 s, build 29–31 s, the ffmpeg wait 0–1 s, then its tests. _CI_ takes 2–3 s after the last share. So a run takes 2:18–2:41, against 9:07–9:43 before.

## 2026-12-10: tests leave their temporary homes behind (#184, session `03a8833d`)

A day of test runs left over 20,000 folders, about 18 GB, in the Mac's temporary directory. **The cause:** about 60 test, e2e and bench files each made a home with `mkdtemp(os.tmpdir())`. Most never removed it, and the rest removed it only at the end of a test that passed. A failure, a timeout or a Ctrl-C left the home behind, and so did every top-level `const root = await fs.mkdtemp(...)`. Four other things leaked as well:

- Chrome for Testing keeps its profile lock, a socket, in a folder of its own: `com.google.chrome.for.testing.*`. On macOS it finds that folder through `MAC_CHROMIUM_TMPDIR`, not `TMPDIR`, and leaves it behind even after a clean `browser.close()`. Every Chromium launch left one; 506 were on disk.
- `video.e2e.ts` and `sandbox.e2e.ts` wrote their screenshots and videos straight into the temporary directory when `VIZMODE_E2E_OUT` was unset.
- `after-commit.test.ts` and `naming.test.ts` used a temporary folder as the sessions root. The series file is kept beside the root (`series.ts`), so every run wrote one shared `series.json` at the top of the temporary directory.
- Production code under test makes kept folders: `sessionTemp`'s exports and `review page`. So do wrangler's harness (`miniflare-*`) and Playwright, when their process is killed.

**The fix, in two layers.**

- `packages/host-local/test/temp.ts`: `tempDir(prefix)` and `tempDirSync(prefix)` make every temporary folder in the tests, e2e, benches and scripts. They remove it when the process ends: on exit, after an uncaught error, and on SIGINT, SIGTERM or SIGHUP, after which the signal is raised again so the process still ends by it. Under `node --test` each file is a process, so a test's home lasts until its file is done. Removal after each test was tried first, with node:test's `after`. Called in a `before` hook, `after` belongs to the hook, so it took suites' homes away before their tests ran: nine tests failed. Hence the process scope. `launch.ts` gives each Chromium a `MAC_CHROMIUM_TMPDIR` of its own and removes it when the browser disconnects. The two sessions roots are now `<temp>/sessions`, and the e2e shots go to a temporary folder.
- `packages/host-local/test/with-temp.ts` is a wrapper. `pnpm test`, `pnpm test:file` and `pnpm e2e` run through it, and so does e2e.yml. It makes `vizmode-run-<pid>-*`, sets `TMPDIR`, `TMP`, `TEMP` and `MAC_CHROMIUM_TMPDIR` to it for every process the run starts (servers, engines, browsers, harnesses), passes signals on, and removes the folder when Node ends. It ends with Node's code or signal. A run killed outright (SIGKILL) leaves its folder, and the next run sweeps any `vizmode-run-<pid>-*` whose process is gone.

**The check:** `temp.test.ts` fails if any `.ts` file under a package's `test`, `e2e` or `scripts` calls `mkdtemp`, `tmpdir()` or reads `TMPDIR`, with six exceptions, each with its reason. The exceptions are the helper, the wrapper, the test itself, the engine escape probe, and `drive.ts` and `review.ts`, whose output the person opens. It also checks that a folder goes when its process ends, throws, or is interrupted or terminated, and that a home made in a suite's `before` lasts through the suite's tests. For the wrapper, it checks the exit code and signal, the removal, and the sweep of a dead run's folder (but not a live one's). Failing a run on whatever is left in the run's folder would not be reliable: production exports and the harness's state legitimately land there. So the wrapper removes them, and the static check stops new leaks at the source.

**Measured** on this Mac, origin/main `ec8908bb` against the branch, each run in an empty `TMPDIR` of its own. The machine was shared: other sessions were running e2e in their own worktrees, with load averages up to 212.

| run                                                                    | before: left behind                                                                                                                           | after: left behind                                                                                          |
| ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                                            | 36 entries, 38 MB: 33 homes, 2 exports, `series.json`                                                                                         | 0                                                                                                           |
| `pnpm e2e`                                                             | 67 entries, 47 MB: 26 `vizmode-e2e`, 23 `vizmode-app`, 2 offline logs, 5 other homes and output folders, 11 screenshots and videos at the top | 0                                                                                                           |
| Chrome lock folders in the real temporary directory, during `pnpm e2e` | 69 new                                                                                                                                        | none from this run (9 appeared, each dated to another worktree's `live.e2e.ts` running without the wrapper) |
| bare `node --test` on the unit tests, no wrapper                       | n/a                                                                                                                                           | 2 entries, 8 KB: two `sessionTemp` exports from the cli suite, cancelled by its 120 s timeout under load    |

Near the end of the run, the wrapper's folder held 2 `miniflare-*`, 2 session exports and `series.json` (since fixed in `naming.test.ts`), 4 MB in all, for the unit run. For e2e it held up to 56 MB mid-run: app.e2e's homes, which go when its file ends.

The unit tests took 177 s after against 416 s before, all 3,205 passing, but the load differed too much between the runs to credit the change. Before: 2 failed and 2 were cancelled (the cli suite's 120 s timeout, voice-gate, chunks). After, e2e had 144 of 145 passing: WebKit's "Allow, Deny and the stand-in land where their forms are answered" timed out, as it did in the run before, along with "sound idle lets the audio device go". Both are flakes on a loaded machine, not this change.

What was on disk from before is left alone: about 5,300 entries in this Mac's temporary directory, many of them other programs'. Deleting them is the owner's call. Test leftovers carry the `vizmode-*`, `com.google.chrome.for.testing.*`, `playwright*` and `miniflare-*` prefixes.

## 2026-12-11: a deploy leaves the checkout's builds as `pnpm build` left them (#212, session `03a8833d`)

**The cause.** `deploy:production`, and its dry run, built the site for production in place: `astro build` with `CLOUDFLARE_ENV=production` wrote `packages/site/dist/` and `public/` over local development's, and fetched the live site's kept chunks into `packages/site/kept-chunks/`, where every later local build served them too. Until `pnpm build` ran again, the tests' stack refused the build, and one e2e failed with a misleading symptom instead ("b1 never ended", 2026-12-11), which cost a bisect.

**The fix.** A build of the site for production goes to a folder of its own, outside the checkout:

- `packages/site/scripts/build-dir.ts` says where a build writes: `public/` and `dist/` in the package by default; under `VIZMODE_SITE_BUILD` (`public/`, `dist/`, `kept-chunks/`) when it is set. `astro.config.ts` (`publicDir`, `outDir`), `scripts/assets.ts`, `scripts/static-csp.ts` and `scripts/chunks.ts` all read it. A build for `CLOUDFLARE_ENV` that names no folder of its own, or names one inside the package, is refused, so production can't land in `dist/` by hand either.
- The deploy makes that folder with `tempDir` (host-local's `temp.ts`), so it goes when the deploy ends, however it ends. The dry run's bundles go there too, no longer in each package's `.wrangler/deploy-dry-run`. Wrangler deploys the site with `-c <folder>/site/dist/server/wrangler.json`, the same file the plugin's pointer used to lead to.
- The Cloudflare Vite plugin always writes its pointer, `packages/site/.wrangler/deploy/config.json`, at the project's root, aimed at the build it last made. The deploy keeps the pointer as it was and puts it back after the build, or as the process exits. `astro preview` and a bare `wrangler deploy` follow that pointer.
- **The check.** The deploy still runs `pnpm build` first, since it uploads the viewer and vizmode-mcp as that builds them. It digests every build `pnpm build` leaves in the checkout (`scripts/checkout-builds.ts`: the viewer's outputs, `packages/mcp/dist`, and the site's `public/`, `type/`, `dist/` and its pointer), builds the site for production, and digests them again. If any file changed, it stops and names it. CI's dry run runs this check on every push. The unit tests cover where each build writes, the refusals, the digest's comparison, and putting the pointer back.

**Measured** on this Mac. I digested the checkout's builds (1,080 files), ran `deploy:production --dry-run`, then digested them again:

- The dry run passed its own check, so the build for production changed nothing.
- Between the digests, 42 files differed: the viewer's bundles and everything that names them (the player's digest address, the site's server chunks, `chunks.json`'s date). A plain `pnpm build` straight after changed the same 42, by name and kind, because every build stamps a new build id (packages/viewer's `build-id.ts`). So the deploy's only change to the checkout is its own `pnpm build`.
- Afterwards the site's `dist/server/wrangler.json` still had `VIZMODE_ISSUER` `http://localhost:8788`, and the pointer pointed at `../../dist/server/wrangler.json`.
- The dry run bundled all three Workers as before: vizmode-auth 0.64 MiB, vizmode-mcp 27.97 MiB, vizmode 2.70 MiB.

**The cost:** in an empty `public/`, `assets.ts` draws the home page's conversation posters again (the vizmode CLI, two frames a turn), which it used to skip when they were up to date. One build for production in its own folder took 88 s on this Mac, under load from other sessions. CI's dry run job has a 15-minute limit, so this is well inside it.

**Kept:** the tests' stack still refuses a site build that is production's, in case a checkout was left so by a deploy before this change. `packages/site/.gitignore` still ignores `kept-chunks/` for the same reason; nothing makes it now.

**Since 2026-12-14** the site builds with `@astrojs/cloudflare` 15 (hosting.md). Its Build Output, which the plugin always writes under the package, takes the place of `dist/server/wrangler.json` and the pointer. The deploy keeps the checkout's aside while it builds, and `cf deploy --prebuilt` deploys its own from the deploy's folder. The digest covers `packages/site/.cloudflare/output`.

## 2026-12-11: tests that wait on states, and the races load found in the viewer (#210, session `03a8833d`)

On a loaded Mac (load 50–200, from other sessions' suites), the live e2e failed a different test each run, and some unit tests failed too. Each passed alone.

**First, three races in the viewer, which load exposed:**

1. **A turn committed while a window connects was lost.** The view dropped a socket `open` that came while it was reading the state. A turn committed after the server read the state, and before the socket reached the server, was in neither. The window showed nothing and logged nothing: "b1 never ended: []". Now the view catches up once more when it is ready.
2. **A catch-up could take a turn away.** It applied live messages as they came, then merged a state the server may have read before them. A turn they brought was removed mid-play. Now messages wait while the state is read.
3. **A missed word played a turn unvoiced.** `speaking` is sent before its turn, and a socket that reached the server between the two played the turn at once with captions. That was the stall test's play 205 ms after the commit, where the stall comes at 1.5 s. Now the local server numbers its messages, and the state says the count it holds. The view drops what it holds, and catches up on a gap first.

Each has an e2e that holds each step with Playwright and fails against the viewer without the fix (notebooks/viewer.md).

**The tests, per kind:**

- **Waits on a state** (a page loaded, a turn played, a button shown, a status said) have one outer bound in `live.e2e.ts`, `STATE_MS`, two minutes. Before, they had 3 to 30 s each, and these were the failures: "Timeout 9000ms exceeded" waiting for "narration is on its way…". The census's and the stack's polls now wait up to a minute.
- **The fake voice is held, not delayed.** `fakeVoice().hold()`/`release()` replace `delay`. Tests that hold it make the server patient (`VIZMODE_TTS_STALL_MS` ten minutes), so only what they test ends a wait. They assert order: the play is logged after the voice is let go, after Play is pressed, after the socket is lost, or after the refusal. The waits whose length is the point stay timed: 9.5 s and 6 s with the voice held, nothing played. Gone are `after < 11_000`, `< 15_000`, `< 3000` and `< 4000` from the commit or press, which counted page boot and delivery under load. The captions-only case now asserts the page never said narration is on its way.
- **The WebKit sound test** read the server's log as soon as the play was logged. The page's report of its audio reaches the log apart from the play. It now waits for the line.
- **Rate limits.** Miniflare's limiter counts in fixed windows aligned to the wall clock (its `ratelimit-object.worker.js`), and a burst that straddles a turn stays under the limit in each window. `auth/test/limit-window.ts`'s `inOneWindow` runs the burst again if it straddled. This covers view-limit (both tests), import, census, and auth's registration and token grants. The census and import bursts are now concurrent: the census's 1,000 sequential requests could span three windows.
- **Cost.** pronounce's and validate's linear-time checks measure this thread's CPU time (`process.threadCpuUsage`), with the same bounds.
- **cli.test.ts** lost its 120 s budget for the suite, which cancelled whatever tests were left when it ran out. Each test is now bounded by its commands' own bound, 60 s each. The suite took 50–140 s in the runs below.

**Measured.** Each run is `live.e2e.ts` beside a full `pnpm test`. "Heavy" adds 16 busy Node processes. Before is origin/main `92e496b6` in a worktree of its own, after is this branch. The heavy pairs alternated before and after, so each side met the same load. The load is the 1-minute average at the end.

| run            | live e2e                                                                                    | unit (3,442 run)                                                    | load |
| -------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- | ---- |
| before 1       | 23/26: slow voice, Play pressed, lost connection (each "narration is on its way" timed out) | 1 failed: view-limit straddled                                      | 59   |
| before 2       | 26/26                                                                                       | all                                                                 | 20   |
| before 3       | 25/26: replaced beat, "b1 never ended: []"                                                  | all                                                                 | 11   |
| before heavy 1 | 24/26: slow voice (status timed out), voice not coming ("b1 never played: ", an empty log)  | cli suite out of time (1 failed, 2 cancelled), view-limit straddled | 145  |
| before heavy 2 | 24/26: slow voice, Play pressed (status timed out)                                          | all                                                                 | 224  |
| after 1        | 29/29                                                                                       | all                                                                 | 35   |
| after 2        | 29/29                                                                                       | all                                                                 | 27   |
| after 3        | 29/29                                                                                       | all                                                                 | 32   |
| after heavy 1  | 29/29                                                                                       | all (cli suite 130 s, past the old budget)                          | 167  |
| after heavy 2  | 29/29                                                                                       | all (cli suite 140 s)                                               | 146  |

The after runs have 29 tests: the three races' tests are new. Between, the branch went through two runs that found races 2 and 3. Races 2 and 3 failed the live e2e twice there, by waiting out the two minutes, and once in the stall test (205 ms). `import-into.test.ts` failed once in those runs: "refuses a story not of the curated studio" got exit code 2 where it wanted 1, within 1.3 ms. That is not a time bound, and it is not explained (see What is left).

**Also:** `app.e2e.ts` and `sandbox.e2e.ts` on the branch, 41 of 41.

**Follow-up, the same day (branch `issue-210-hosted`):**

- **The hosted path** had all three races, and its in-chat views had a fourth. All are fixed: notebooks/hosting.md, "The hosted viewers' races, and numbered messages".
- **`import-into.test.ts`'s exit 2 was a bug in the review command, not timing.** `positionalsLast` passed an option's value as a separate word, and Node's `parseArgs` refuses one beginning with a dash as ambiguous (`ERR_PARSE_ARGS_INVALID_OPTION_VALUE`). The test's gallery ids are random base64url, so one in 64 begins with "-", and then `import --into <id>` was a usage error before anything ran. Each value is now joined to its option (`--into=…`). `--reason "-- not yet"` had the same fault. A test in `import.test.ts` covers it.
- After the fix, `import-into.test.ts` passed 20 of 20 alone and 20 of 20 beside a looping `pnpm test` (load 36–68). A run finds the fault only when its id begins with "-", so 40 passing runs alone can't show the fix; the unit test does.

**What is left:**

- host-local `session.test.ts` asserts verdicts within 5 s and 10 s of the clock, and scene's `lint.test.ts` a lint within 10 s. These were not seen to fail, and were left alone.

## 2026-12-11: a signal as with-temp.ts starts its run, and a test that waited an hour (session `03a8833d`)

**The failure.** A full `pnpm test` at a load average of 70–200 hung for over an hour in `host-local/test/temp.test.ts`, at "with-temp.ts passes a signal on and still removes the folder". Killed, Node said "Promise resolution is still pending but the event loop has already resolved". Alone the file passed every time.

**The cause.** The test runs `with-temp.ts`, whose run prints the temporary folder and then waits, and sends SIGTERM at the first output. `with-temp.ts` started the run, then installed its signal listeners. A loaded computer can stop a process for longer than Node takes to start and print, and a stop between those two lines let the SIGTERM find no listener. Its default action ended `with-temp.ts` then and there, so it never passed the signal on or removed its folder. The run, orphaned, went on holding the test's stdout pipe, so the child's `close` never came, and the test waited with no bound. The same orphan was found on this computer an hour after the hang, its parent process 1. Shown deterministically by a preload that holds `with-temp.ts` for a second after its `spawn`: SIGTERM at the first output ended it by the signal, and 10 s later there was still no `close`, the run's folder was still there, and the run still ran.

**The fix.**

- `with-temp.ts` installs its listeners before it sweeps, makes the folder or starts the run. A listener runs from the event loop, after the module's synchronous body, so a signal that comes while the run is being started waits and is passed on once it has started. A signal before the listeners exist ends `with-temp.ts` before there is a run or a folder to leave.
- `temp.ts` hooks the signals before it makes a folder, not after. For `tempDirSync` that closes the gap between making and keeping. For `tempDir` a signal during the asynchronous make can still leave the folder, which `with-temp.ts` takes with the run's.
- `temp.test.ts`: every child is bounded. `node()` runs each one as the leader of a process group. If it has not ended and closed its output within 60 s, the whole group is killed and the test fails, naming the command, the signal sent, whether the child had ended or something it started still held the output, and what it printed. Groups still open when the file exits are killed too. The last test used `execFile` with no bound and now uses `node()`; `execFile`'s own timeout would kill the child but still wait for `close`. A new test holds `with-temp.ts` for a second after its spawn with an `--import` preload, so the signal comes in the window every time. It fails against the old `with-temp.ts` and passes against the new.
- No other host-local test sends a signal to a child. Six files (`video`, `naming`, `engine-sandbox`, `export`, `series`, `category`) wait on `execFile` with no timeout. Nothing signals their children, so this race cannot reach them, and they were left.

**Measured.** The whole file in a loop, `--test-timeout=60000`, with 24 `yes` processes on 10 cores and the other sessions' suites (load average 175–295). Before is origin/main `ef453285` exported to a folder of its own, after is this branch; the two loops overlapped for all but after's last ten runs. A reaper killed any orphaned run every 30 s, so each hang ended as a failure ("the folder was left") instead of stopping the loop.

|        | runs | passed | hung                                                             |
| ------ | ---- | ------ | ---------------------------------------------------------------- |
| before | 60   | 54     | 6, each at the signal test, cut short after 9–30 s by the reaper |
| after  | 60   | 60     | 0                                                                |

An earlier loop of the signal test alone on origin/main, without the reaper, hung at its 39th run and was still waiting five minutes later, the orphan alive. Stopping that loop gave Node's "Promise resolution is still pending" message, as the full run had.

**Also run:** `pnpm build`, `pnpm check` and `pnpm lint` exit 0. The full `pnpm test`, 18 minutes long, the same `yes` load for its first ten (load average 230–440), ran 3,543 tests: 3,540 passed and `temp.test.ts` passed whole. Two others failed, and both passed when run again alone (load 230). Neither touches the code changed here, and neither was followed:

- host-local `engine-sandbox.test.ts`, "a component stuck in native work…": the beat after the stopped one was refused too, for taking more than its 3 s of computation.
- mcp `voice-gate.test.ts`, "many stories speaking at once…": 3 lines were refused where it wants none.

## 2026-12-11: drawings the same on x86-64 as on Arm (#168, session `03a8833d`)

**Measured first.** Node 26.8.2 for x86-64 under Rosetta 2 on an Apple Silicon Mac, beside the native arm64 build. It reproduces the first CI run's hashes exactly: timer at level 1 `e7334bd4405f2345`, the Dog lying afraid `46327ae256e75109`. Rosetta has no fused multiply-add, and neither has the baseline x86-64 that V8 is compiled for. Over 200,000 inputs each, `Math.sin` differs between the two in 906, `cos` 775, `log` 1,081, `atan2` 306, `pow` 197, `exp` 113, always by one bit (relative 2.2e-16 at most). `sqrt`, `cbrt`, `hypot` and `log2` never differ. That fits fdlibm's polynomials compiled with fused multiply-add on arm64, but which instruction was not looked into. The issue named no other source. Array sorts are stable by the language's rules, the engine formats numbers with its own code (`format.ts`), not `Intl`, and `Intl.Segmenter` (graphemes in `code.ts`) depends on ICU's version, not the machine.

**A corpus, drawn on both.** 1,500 drawings, each written as SVG and its marks as JSON: 93 icons in the golden tests' four variants (372), each of 83 components with no props, and every step of every beat of the 18 stories on disk that use only standard components (1,045 states). Unsettled, the marks' JSON differed in 95 of them. One SVG differed, the Helix's: a strand and a rung whose depths are equal in exact arithmetic drew in either order, by the last bit of a sine. That is a different picture, not only different digits.

**The fix, one rule: settle a number to a millionth before anything that jumps on it.** `settle` (`scene/src/geometry.ts`) rounds to a millionth of a unit, a quarter of a thousandth of a pixel at 4K and hundreds of millions of times a last bit. A value that exact arithmetic puts on an edge or a tie then lands on the same side everywhere. A millionth's own edges lie halfway between millionths, where none of the numbers drawings land on exactly do.

- **Goldens.** `scene/test/drawing-digest.ts` hashes a drawing's JSON with every number settled. The goldens in `icons.test.ts`, `rigs.test.ts` and `rig.test.ts` (which rounded to 1e-8 before) are made and checked only through it. Every old golden still matched the code on arm64 before the change, so each new digest is of the same drawing. 157 distinct digests, identical on both machines.
- **Depth.** Siblings by depth (`flatten.ts`) and nodes merged in a space (`space.ts`) compare settled depths. Equal to a millionth is a tie, which keeps the order given. This changed two of the 1,500 drawings on arm64 as well: the Helix, and the Points ring, whose mirrored points tie.
- **The SVG writer.** It already wrote paths and widths to a hundredth of a pixel, colors to 1/255 and transforms to 1e-4. Rounding alone does not make bytes the same, though: 829.285 is no double, so a value computed to it lands a bit below or above, and one bit decides between 829.28 and 829.29. The writer now settles before each rounding (`toSvgPath`, `svg.ts`, `effects.ts`, `formatColor`) and before each floor or ceil of a filter's or mask's region. No mark moved, but the bytes of 714 of the 1,500 SVGs changed on arm64, each by a hundredth of a pixel at such an edge. Nothing compares SVG bytes with an earlier build's: posters and cards are stamped with the engine's build.
- After both, all 1,500 SVGs and settled digests are identical across the two machines. The marks' raw JSON still differs in 95, as it should: the engine's numbers keep their bits, and only what is hashed, ordered or written is settled.

**Not settled:** the engine's other floors and thresholds on computed values (about 140 in `scene/src`), such as a piece count from an arc length. One that lands exactly on its edge could still draw differently on the two machines. None did in the corpus. The CI job below would catch one that a test draws.

**CI.** A job in `ci.yml`, "Drawings on x86-64" (`ubuntu-24.04`), runs the scene package's tests, so goldens and drawings are held to x86-64 as production's workerd runs them. The rest of the lane stays on Arm. It runs in shares: three since 2026-12-19 ("the drawings outgrew one runner", below), four since 2026-12-24.

**Verified:** the full scene suite (1,478 tests) passes on arm64 and on x86-64 under Rosetta, `pnpm check` and `pnpm lint` exit 0. resvg's x86-64 binary was fetched into a scratch folder for the four files that rasterize. New tests: depths equal but for a last bit draw as returned (`evaluate.test.ts`) and merge to the earlier list (`mesh.test.ts`), and a point a bit either side of a rounding edge is written the same (`path.test.ts`). Each fails against the old code.

## 2026-12-11: WebKit's clicks landed far from where they were sent, and launchWebkit now checks (branch `fix-webkit-clicks`)

**The failure.** On this Mac, WebKit tests that click (export.e2e.ts's slider press, scripts.e2e.ts's Play) failed though they had passed on main hours before. A plain one-button page clicked at (24, 778) got its pointerdown at (−1191.11, 1955.56) on `<html>`, every run; Chromium was unaffected. Five points fit one transform, received = sent × 10/9 + offset, unchanged by viewport, device scale factor or headed/headless.

**The mechanism**, from two agents working it at once. Playwright's WebKit on macOS builds mouse events as AppKit events at a window point (`WebPageInspectorInputAgentMac.mm`), so AppKit maps them through the screen. The one display (a 4K at "looks like" 1920×1080) had been asleep since 18:07, and `CGGetActiveDisplayList` was empty; waking it (`caffeinate -u -t 20`) made clicks land exactly, and they stayed exact when it slept again, with WindowServer logging the display re-plugging on wake. So the broken state is a WindowServer display state reached after a long sleep and cleared by a wake. 10/9 is 1920/1728, which suggests a mapping through the closed built-in panel's geometry; not shown. One agent saw the cached webkit-2359 land exactly at the same moment webkit-2388 missed; the other saw both land after the wake. No upstream issue found.

**The fix** (`packages/host-local/e2e/launch.ts`): `launchWebkit` clicks a blank page after launch and checks the click lands within a pixel; if it misses, it relaunches with the newest other cached Playwright WebKit build whose clicks land, warning once, and fails at launch with a message naming the cause if none does. macOS only; nothing outside Playwright's cache is touched.

**Rejected:** waking the display with `caffeinate` from the test harness, which the second agent built and which works. It turns the person's screen on for a test run (at any hour), an effect on their machine a harness should not have. If the fallback build ever stops landing too, the launch fails loudly and the remedy is to wake the display by hand.

## 2026-12-11: the voice gate's tests, which a 400 ms slot life made load-sensitive (branch `fix-voice-gate-flake`)

**The failures.** Full `pnpm test` runs on a loaded Mac failed mcp `voice-gate.test.ts` in two places. "starts from the configured limit…" failed twice on 2026-12-11. "many stories speaking at once…" failed once the same day, refusing 3 lines where it should refuse none (the #210 entry's full run). Each test passed alone every time.

**The cause was the tests, not the gate.** The whole suite ran one VoiceDomain with `VIZMODE_TEST_SLOT_MS=400`: every slot it granted was taken back 400 ms later, on the wall clock. Only the expiry test needed that. The gate did exactly what it was told. Under load, the RPCs between a grant and its release took longer than 400 ms:

- **The headers test.** Its three slots were taken back before the test released them. Then the release that reported four open at ElevenLabs found none of the gate's own still held, so the gate counted three as someone else's. The loop below caught both forms: `external` 3 where 1 (twice), and `held` 0 where 3 (once). If a waiter's 300 ms wait outlasted a slot's 400 ms life, it would also have been granted a fourth slot.
- **The stories test.** A line that held its slot past 400 ms lost it to the gate, which let a fifth request through. The fake ElevenLabs refused that one.

In production a slot lives a minute (`SLOT_MS`), and a line's request takes seconds, so this is not a race in the product.

**The fix.**

- The workerd suite no longer sets a slot life, so slots live their production minute, and nothing a test holds is taken back while a loaded computer is slow to return it. The headers, first-come, stories and latency tests are unchanged; what they assert is now true whatever the load.
- A new unit test, `packages/mcp/test/gate.test.ts`, runs the Gate (`gate-ops.ts`) on node:test's mock clock (`setTimeout` and `Date`, through the Gate's `now` option). It covers each timing to the millisecond: a Retry-After of 1 pauses grants for exactly 1,000 ms; with no Retry-After the pause doubles, 1,000, 2,000, 4,000, then stays at 8,000; an answer resets it, so the next request is granted at once and the next refusal pauses 500 ms; an overdue slot is taken back at 400 ms and not a millisecond sooner; a slot returned late changes nothing; and a waiter gets no slot after exactly its wait. The test fails against each of three broken gates, each tried: a slot taken back a millisecond late, a pause that never doubles, and a pause an answer never resets.
- The workerd expiry test moved there whole. The workerd backoff test kept what only workerd shows, and asserts it against the gate's own state instead of elapsed times: the pause the gate holds (`pausedUntil`) ends at least 1,000 ms after the refusal was sent; the waiting request is granted only once the pause has passed, woken by the object's own timer; then the gate holds no pause and no slot. Gone: `waited >= 900` measured from after the release returned, `first < 2000`, `second >= first + 400` and `< 300` for "no pause after an answer". Each was a wall-clock bound that load could break, and the unit test now proves what they meant exactly.
- `VIZMODE_TEST_SLOT_MS`, whose only reader was this suite, is gone from `voice-domain.ts` and `Env`.

**Measured.** The file in a loop with 16 `yes` processes on 10 cores, beside other sessions' suites. Before is origin/main `1aa3dbfd`; after is this branch, running `voice-gate.test.ts` with `gate.test.ts`.

|        | runs | passed | failed                                                               | load (5 min) |
| ------ | ---- | ------ | -------------------------------------------------------------------- | ------------ |
| before | 20   | 17     | 3, all the headers test: `external` 3 where 1 (×2), `held` 0 where 3 | 102–212      |
| after  | 25   | 25     | 0                                                                    | 93–232       |

The stories test didn't fail in these 20 runs, but its failure has the same mechanism, and it is gone with the short slot life. The latency test's average acquire stayed at 2.6 ms or less before, and 4.0 ms or less after, under its 20 ms bound.

## 2026-12-12: the gate's last two failures, a narration race and the fallback WebKit's video (session `03a8833d`)

**The narration e2e, "minutes come back".** The step "opened while it is under way, every player says so" opens eight story pages one after another, two browsers by four settings, while three lines are voiced at 30 s each. In the full hosted run the badge never showed on a page within 60 s. Alone the file passed, 6 of 6. A narration of fixed wall-clock length raced pages whose opening time grows with load. A longer narration would only move the edge. The test now holds it instead:

- a test fault, `voice-hold`, makes the test voice wait before each line while the media bucket holds `VOICE_HOLD_KEY` (`packages/mcp/src/util/voice-hold.ts`, a module with no Worker types so the e2e can import it);
- the test puts the key before asking for narration and deletes it once every player has been checked;
- the narration then lasts exactly as long as the checks.

The next gate's hosted run passed 69 of 69 (`10b32730`).

**The video e2e, "in WebKit".** b1/l1 began at sample 11722 in the browser-made video, against 9600 planned and 9610 in the local server's video, in the gate and in three runs alone, every time with `launchWebkit`'s fallback to webkit-2359, since this Mac's display slept. The 2122-sample offset is AudioToolbox's 2112 samples of AAC priming plus the 10 every video shows. The likely cause: 2359's AudioDecoder trims priming itself, so `primingOf`'s round trip reads 0 and the file gets no edit list. The pinned build, 2388, passed the test at the 21:45 deploy, and nothing in this batch touches video. So the gate finished its remaining steps (visibility, the dry run, push, deploy, smoke) and the question is #216: whether a shipping Safari does the same, and a measurement that doesn't depend on the decoder.

**Also:** stopping a gate mid-run left `packages/mcp/.wrangler-deploy-<pid>.jsonc` behind, which would fail the deploy's clean-tree check. The republishing test wrote it beside the real config and removed it only in a `finally`. temp.ts's `tempPath` now makes such a file temporary, removed with the folders however the process ends (`436a3b82`).

## 2026-12-12: the browser-made video's priming, measured in every engine (#216, branch `worktree-agent-a807356ca02368d59`)

**The hypothesis was wrong.** 2359's AudioDecoder does not trim the priming. It fails. A page on `localhost` encoded a click with the video's own AAC config (48 kHz stereo, 160 kb/s) and decoded it again, in Chrome for Testing 159 and in Playwright's WebKit 2359 and 2388 (`VIZMODE_E2E_WEBKIT`, below, picks the build):

|                                                              | Chromium 159                                              | WebKit 2388             | WebKit 2359                                                                                                                                                                |
| ------------------------------------------------------------ | --------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| encoder's description                                        | `1190` (the AudioSpecificConfig)                          | `1190`                  | `038080802200000004808080144014001800000000000000000005808080021190068080800102`, the whole ES descriptor around `1190`, byte for byte what Safari 26.4 gave (mp4.test.ts) |
| chunks for a click at 4096 of 8192                           | 11, timestamps 0, 21333, 42666 … 213333 µs, each 21333 µs | 11, the same            | 11, the same                                                                                                                                                               |
| chunks for a click at 9600 of 48000, fed 16 × 1024 at a time | 50                                                        | 49                      | 49                                                                                                                                                                         |
| decoded with the encoder's own description                   | 11 outputs × 1024, timestamps as sent; click at 6208      | the same; click at 6208 | `EncodingError: InternalAudioDecoderCocoa decoding failed`, 0 outputs                                                                                                      |
| decoded with the AudioSpecificConfig the MP4 carries         | (the same bytes)                                          | (the same bytes)        | 11 outputs × 1024, timestamps as sent; click at 6208                                                                                                                       |
| priming                                                      | 2112                                                      | 2112                    | 2112                                                                                                                                                                       |

The click at 9600 came back at 11712 in all three, again 2112. A first timestamp of 1 s instead of 0 moved nothing but the timestamps.

**The mechanism.** 2359's encoder describes its AAC as an ES descriptor (AudioToolbox's magic cookie), and 2359's own decoder refuses that description. `primingOf` caught the error and returned 0, so the file had no edit list. Every player then heard the 2112 samples of priming before the sound: 11722 = 9600 + 2112 + the 10 every video shows. The file itself was always sound, since mp4.ts writes the AudioSpecificConfig taken out of the descriptor (`audioSpecificConfig`). 2388's encoder gives the bare config, so its round trip never met the problem.

**What the encoder and decoder don't show.** No engine's chunk timestamps carry the priming: each starts at the first input's timestamp and steps by 1024 samples. The chunk count only bounds it, and not alike: Chromium emits one frame more than WebKit for the same second of input. No decoder trims, and each returns `chunks × 1024` samples, timestamped as the chunks were. So the round trip is the only measurement, and it needs a decoder that accepts the config.

**The fix** (`packages/viewer/src/video/encode.ts`):

- `primingOf` decodes the click with the AudioSpecificConfig the MP4 carries, as a player of the file reads it and as WebCodecs' AAC registration defines `description`. Only if that fails does it try the description the encoder gave. This covers a decoder that, like 2359's, refuses the descriptor, and one that might take only its own form.
- `primingFrom`, a pure function, does the arithmetic. The priming is where the click came back, less where it went in, plus the samples the decoder gave back short of `chunks × 1024`. That last term is zero in every engine measured. It keeps the measurement right for a decoder that trims the priming from the front, which the issue suspected. It is null when the click wasn't heard, when the decoder gave back more than the frames hold, or when the value isn't between 0 and 4096.
- If nothing can be measured, the priming is still 0, which means no edit list. Every engine measured is now measured, so there is no evidence for any other default: 2112 is AudioToolbox's priming, not every encoder's.

**Shipping Safari.** Safari 26.4's encoder gives the same descriptor (recorded on 2026-12-06). The commit that made browser videos says it measured 2112 "in Chrome and Safari", which suggests 26.4's decoder accepted the descriptor. That is not verified here, since tests never launch an installed browser. With the fix it no longer matters: the ASC is tried first and the descriptor second.

**`VIZMODE_E2E_WEBKIT`** (`packages/host-local/e2e/launch.ts`) names a build of Playwright's WebKit in its cache to launch, as `webkit-2359`. It is launched as it is, with one warning that names it and says if its clicks miss. This way a run can use the fallback build with a display awake, or the installed one with it asleep. The video e2e doesn't click.

**Tests.** `mp4.test.ts`'s `primingFrom` suite runs the arithmetic on the recorded numbers for each engine, a trimming decoder, a decoder that failed, and readings out of range: 16 of 16 in the file. `video.e2e.ts`, each run Chromium and WebKit:

- 2359 forced: 3 of 3 runs passed, 2 of 2 tests each.
- 2388 forced, with the display asleep: passed, 2 of 2.
- Not forced: the launch fell back to 2359 as the display slept, and it passed, 2 of 2.
- The old `encode.ts` with 2359 forced: failed "in WebKit" with "b1/l1 begins at sample 11722; the local video's at 9610; the plan's at 9600", as the gate did.

## 2026-12-12: a push refused for a fake key, and the history rewritten (session `03a8833d`)

The gate on `243c8182` passed every step, then GitHub's push protection refused the push. It flagged a "Stripe Live API Restricted Key" in `packages/auth/test/stripe.ts:24`, from the billing commit `20d9a863`. The value was `rk_live_` followed by 28 zeros: a fixture the test uses to check that production takes a restricted key. A second fixture, `sk_live_abc`, wasn't flagged.

GitHub's bypass link was not used. It overrides a security control on the owner's account, and a live-shaped literal left in the history would trip every later scanner. Instead:

- the 13 unpushed commits were rewritten (`git filter-branch --tree-filter`, `origin/main..main`, with a backup branch kept until the push landed) so that both fixtures are built at run time;
- only those two test lines changed;
- the billing test passed 61 of 61, and every other gate result stood.

**CI's own lint then failed:** my rewritten line in `billing.test.ts` wanted oxfmt's line break. A local check had put `--check` after the file names, where it didn't take effect, so it missed this. It was formatted, pushed, and deployed at 11:15:53.

**Afterward:**

- **The convention:** CLAUDE.md now says fake credentials are never written in a real one's shape.
- **The manual agent's branch:** it had merged the old main, so it was rebuilt from the rewritten one as a fresh diff (`manual-search`). Its ancestry was checked to be free of `20d9a863` before merging.
- **The leftovers:** the backup branch and filter-branch's saved refs, which held the old commit, were deleted once main was pushed.

## 2026-12-12: the real-Safari lane (#169, branch `worktree-agent-ad560e93d7fcc6989`)

The owner ran `sudo safaridriver --enable` on this Mac, so real Safari could be driven here: Safari 26.4 on macOS 26.4.1, and Safari 26.5 in an iPad Pro 11-inch (M5) simulator on iOS 26.5 (Xcode 26.6).

**The client** (`packages/host-local/e2e/safari.ts`): W3C WebDriver over plain `fetch`, no dependency.

- `startDriver` runs `safaridriver -p <a free port>` and waits for `/status` to say ready.
- `Session`: create, navigate, execute, find, click, actions (a touch `tap` and `swipe`), screenshot, window rect, minimize, delete, and `until` (polls a script until it returns something).
- `withSafari(target, use)` always deletes the session, stops safaridriver and shuts down a simulator it booted, in a `finally`. If the process ends first, an exit and signal hook kills the driver's pid and shuts the simulator down. Only pids it started are signalled; a simulator already booted is used as it is and left booted.
- For an iPad it boots the simulator and waits out `bootstatus -b`, up to 3 attempts with a shutdown between (the boot is retried, never a test), writes Web Inspector's `RemoteAutomationEnabled` and `IsEnabled`, and runs `simctl openurl` on the story's own address until Safari's process runs (`launchctl list` in the simulator), up to 3 times, a failed openurl being no failure. Then a session by `safari:deviceUDID`, in 2–10 s here.
- Why it waits for Safari: once here `openurl` failed on a fresh boot, Safari never started, and the session timed out after about 60 s "waiting for its RWIApplication", the failure #169 saw on the runner. The issue's recipe slept 30 s instead.
- `node packages/host-local/e2e/safari.ts boot` boots the iPad for CI and prints its id for `VIZMODE_E2E_SIM_UDID`.
- `launch.ts`'s rule, that tests never launch an installed browser, now names this as its one exception.

**The tests** (`packages/host-local/e2e/safari.e2e.ts`), skipped unless `VIZMODE_E2E_SAFARI` names `desktop`, `ipad`, or both, so the gate's run of every e2e file never opens Safari. The story has two turns and three lines, the first citing 14 long sources, and closes on its sources card. It is committed in a temporary home with a fake voice (a quiet 220 Hz tone, no ElevenLabs), exported by `vizmode export html` as a child process with the keys stripped and the network guard preloaded, and served on 127.0.0.1. A probe script runs ahead of the page's own: it records every AudioContext and its states, every source started, and the loudest sample from each context, through an analyser tapped on whatever connects to the destination.

- _On this Mac, Play starts it…_: no narration before Play; after Play, each line's caption shows and its voice is heard (the analyser's peak over 0.001, about 0.012 measured); Replay at the end, the scrubber at `0:11 / 0:11`, the sources card, three lines started, no page errors, nothing fetched from another origin.
- _On this Mac, its narration comes back… (#28)_:
  - while it plays, Safari holds a WebContent "WebKit Media Playback" claim (`pmset -g assertions`) that wasn't there before Play;
  - 5 s after the end the page suspends its context (measured 5.0–5.1 s), and Safari lets go of the claim;
  - after about 40 s idle, Replay, pressed with no gesture, wakes the same context, and the voice is heard;
  - minimized for 62 s, the page is hidden past `HIDDEN_TOO_LONG`; shown again, the next real click replaces the context (the old one is closed) and the new one's voice is heard.
- _On an iPad simulator…_: iPadOS Safari's autoplay policy (no narration and no context running before a gesture); the card at the story's end (reached by the scrubber's End) is in pages (2 at 834×1124), every page whole, every source once, turned by Next to the end and back by Previous. Then WebDriver's tap on Next and on Previous, and a swipe left and right on the list, are performed and what the page heard is recorded (`safari-ipad-gestures.json`), not asserted.

**The open question: does a WebDriver touch swipe page the card as a finger does? No.** On iOS 26.5's simulator, in every run:

- a touch action reaches the page as `pointerdown` and `touchstart` at the right point, and `pointermove` and `touchend` at the right points, but **every `pointerup` reports (0, 0)**. The card's swipe reads the lift from `pointerup` (`Chrome.tsx`), so a 160 px swipe either way measured dx ≈ −417, dy ≈ −527 and turned nothing;
- a tap became a click only now and then: 4 of the 12 taps on Next or Previous in 6 runs, with no pattern seen. The rest were `pointerdown`, `touchstart`, `pointerup` (0, 0), `touchend`, and no `mousedown` or `click`, so the card didn't turn;
- WebDriver's element click on iOS sent only `pointerdown` and `touchstart`, with no lift; pointer type `mouse` sent the same touches;
- no tap counted as a gesture for sound: Play pressed from within the tap's own `touchend` left the context suspended and nothing sounded.

So these are touches dispatched into the page, not UIKit touches, and they can't stand in for a finger. A finger's tap and swipe on the card stay a manual check on an iPad (or the simulator's window), as the notebooks' earlier "real UIKit touches" were. **Not known:** whether WebKit also gives a real finger's `pointerup` (0, 0). If it did, the card's swipe would never turn on an iPad; tracking the last `pointermove` instead of the lift would be robust either way. Worth one look on the owner's iPad.

**Why the iPad test doesn't play the story:** with no gesture the context stays suspended, and muted the story still doesn't advance, since the picture's clock is the context's: muted Play pressed by script showed Pause at `0:00` for 30 s. With a real tap that is no issue for a person; it is why the test goes to the end by the scrubber.

**On a Mac in use, Safari's clicks don't arrive.** While another app is in front, WebDriver answers a click Safari never delivered: the page hears no event, and `document.hasFocus()` is false. Neither switching to the window nor minimizing and restoring it brought Safari back (macOS lets no app take the front from the one in use). So the desktop tests click for real only where a gesture is what they test (Play, and the click that replaces the context), press other buttons from the page's script, and send an undelivered click twice more before failing with that explanation. The runner has no one in front of it.

**What stays manual (#28):**

- another app taking the audio output (a call, or another player that takes the device exclusively), then Play: automation can't take macOS's audio output from Safari;
- the Mac sleeping and waking;
- the original incident (no narration after a long idle; a reload didn't help, a new window did), never reproduced;
- a real iPad's silent switch.

**Local runs** (this Mac; each test file run as `pnpm test:file` under with-temp.ts; screenshots and `run.log` in the session scratchpad):

- Desktop, on the committed code: 3 runs, 3 of 6 tests passed, one run whole (171 s; the #28 test takes about 125 s, the first about 15 s). Every failure was a click Safari never delivered, with `document.hasFocus()` false: the session's first Play twice, and once the real click after the minute hidden. Over the day's 15 desktop runs after the tests' own first mistakes were fixed, every failure was that, or, before the check was written, its symptom (a press and nothing after it); no assertion about the story failed. The first test passed in 11 of the 15, the #28 test, with its 30 s idle and its minute hidden for another app to take the front, in 3, those 3 runs passing whole.
- iPad: 2 runs before the commit passed; of 2 on the committed code, one passed and one failed as above, `openurl` having failed; the 2 after the wait for Safari passed. 75–149 s each, the boot included (10–16 s here, the device long since migrated). The simulator was shut down after every run, passed or failed, and no safaridriver was left running.

**The CI jobs** (`.github/workflows/nightly.yml`), nightly and by hand only, never on a push, with no secret and the keys set empty:

- _Real Safari (macOS)_: `needs: e2e` with `if: !cancelled()`, so the browser lane's 3 macOS jobs finish first and the free plan's 5 concurrent macOS jobs aren't all taken at once; install, the viewer's build only, `sudo safaridriver --enable`, the tests (step limit 8 min, job 20 min); screenshots uploaded on failure.
- _Real Safari (iPad simulator)_: the same, then `node packages/host-local/e2e/safari.ts boot` (step limit 20 min; 3 boot attempts inside it), then the tests (12 min; job 40 min).
- Not run on GitHub yet: this branch isn't pushed. Unknown there: whether the runner's Safari 27 sounds through the VM's audio device (the analyser and `pmset` checks need a context that runs), and whether its iOS simulator behaves as this one.

## 2026-12-12, evening: the Safari lane's first run on GitHub, and three host-local failures there (coordinator)

**The Safari jobs on GitHub.** The lane's branch, pushed as `safari-lane` and run by hand through the nightly workflow (actions run 49041960400, 23:46–00:18 UTC): _Real Safari (macOS)_ and _Real Safari (iPad simulator)_ both passed on their first run. The runner's Safari hears its clicks (nothing else is in front there) and its context runs; the open questions above are answered. The local failures were this Mac in use, not the lane. Merged as `8575632a`.

**The host-local browser lane fails on GitHub one run in two, on a different test each time, and passes here.** Three runs, three failures, each traced to its mechanism:

- _A Toggle on a number… (#197)_, failed twice ("a jump of 0.115 rad in 0.018 s at 1.58 s"; "slow at first: NaN"). The scene draws every frame, but the test's own frame callback can run before the scene's in each frame, so every reading is the frame before's picture: a step shows the motion of the interval before it. On the runner, frames are uneven, and a 77 ms frame then an 18 ms one reads as a jump. "NaN" was no frame at all in the first 0.2 s after the click, so the early window was empty, 0/0. The test now bounds each step by the longer of its own interval and the one before, and "slow at first" is the average speed from the click, from where the electrons stood at rest, to the first reading 0.2 s on: defined however late that reading comes, and 1.5 rad/s for a switch that snapped to full speed. Test only; the scene was right.
- _with a voice: … the badge goes_ (narration.e2e.ts), failed once: the badge never went. **A real bug in the view.** It took a voice state from three places: the socket's `voice` messages and state reads, which come in the server's order, and the answer to its narrate request, which doesn't. Two lines narrated fast (the fake voice), the socket's word that the narration was over could arrive before the request's answer, which still said "narrating 0/2" and overwrote it; nothing came after to correct it, so the badge stayed until a reload. The view now counts the states it takes from the socket and state reads, and takes the answer only if none came while it was on its way; the server tells the views a request's own state as it takes it, so whatever came meanwhile is as new or newer. The test now holds the answer until the badge has gone, then delivers it and checks the badge stays gone: against the old view it fails, "the badge came back with the request's late answer"; with the fix it passes.
- _a pause in one view holds the next view…_ (app.e2e.ts, the hosted backend), failed once ("4.848 is not 4.608"). The test read the first view's scrubber the moment Play showed. A pause sets the button at once and the scrubber on the view's next frame (before the browser paints, so no one sees the old value), and while playing the scrubber took the time only ten times a second: on a loaded runner the value read was 240 ms old. The shared pause point (4.848) was right. The test now reads the scrubber after two frames.

Also found on the way: `pnpm check` failed in vizmode-mcp's scripts, tests and e2e, which check the ledger's code under Node's types. Since the switch to @noble/hashes, the ledger took `sha256Hex` from `util/crypto.ts`, which also holds Workers-only calls (WebCrypto's `timingSafeEqual`; AES with any typed array). `sha256Hex` now has a module of its own, `util/sha256.ts`, with nothing of the Workers runtime in it.

Not yet seen: any of these fixes on GitHub's runner. The full gate on main runs next.

## 2026-12-12: app.e2e and live.e2e, faster (branch `worktree-agent-a4dd56db44e9f2805`)

The full gate took 63 minutes, 40 of them the local e2e files run one at a time. Two files took the most: `app.e2e.ts` about 19 minutes and `live.e2e.ts` about 14, by the gate's log. The task was to make each file faster on its own, keeping every assertion against the same kind of evidence. The files still run one after another.

**Where the time went.** From gate10's per-test times (app 1,224 s, live 515 s), from runs here, and from Playwright's call log (`DEBUG=pw:api`) of single tests:

- **Real-time playback, which is what the tests assert.** Each test plays its stories in real time, captions at the estimated pace or the fake voice's audio. It then asserts what played in what order, a click while a line plays, or a pause partway through. Most stories are already 4 to 8 words. The longer ones are long for a reason: b1 still playing when b2 commits (14 words), a pause 1.5 s in with room to spare (20 words), a caption mark to tap while its line plays (19 words).
- **The product's own timers, which the tests wait out by design:**
  - the sources card shows 4 s after a story comes to rest (`CARD_GRACE`), in nine tests;
  - the audio context parks after 5 s idle (`PARK_AFTER`), twice in "sound idle";
  - the 9.5 s and 6 s waits with the voice held, timed on purpose (#210).
- **Setup each test repeats:**
  - Its own `vizmode serve`, which took 1–4 s to connect at a load of 20–70, and 9 s once at 400. Kept: each test has a home, a session and a voice of its own.
  - **Stopping that server took 2 s every time.** The MCP SDK's `close()` ends the server's input, waits 2 s for it to exit, then sends SIGTERM. `vizmode serve` doesn't exit when its input ends, so every close waited the full 2 s. There are about 30 servers a file, so this cost about a minute in each.
  - A browser launched per test: 0.3–0.7 s for Chromium, 0.6 s for WebKit, and 11.5 s once to close at a load of 400.
  - app.e2e's eight hosted tests each started the whole stack, three Workers in wrangler's harness: 3–8 s each.
- **Fixed sleeps.**
  - The sources card tests slept 250–400 ms after each press, swipe, key, theme change and resize, 15–20 times a test.
  - The first in-chat test slept 3 s before its first screenshot.
  - live.e2e slept 0.3–1.8 s in five places where it could have waited for a state.

**What changed** (four commits on the branch, rebased on main `78aaaeb4`):

- `e2e/stop.ts`: a test's server gets SIGTERM as its client closes, so the close returns as soon as the server exits.
- One browser of each kind for the file, closed as the file ends. Each page has a context of its own, so each test still has storage of its own. live.e2e has three browsers: Chromium, Chromium with sound allowed to start, and WebKit.
- app.e2e: one hosted stack for the file, started when a test first needs it, with someone new signed in for each test.
  - A test's chunk lines are those its own story's views reported (`view <session>: chunk …`), where before they were the stack's whole log.
  - The host page's script is bundled once.
- The sources card's tests wait for states:
  - the page a press, swipe or key turned to (`cardAt`);
  - the size the view was given, and two frames that read the same after it (`measured`);
  - the theme the view faded to, and its animations' end (`still`).

  Where a test asserts that nothing happened (a swipe up or down, Next on the last page), it waits for the two frames that would show it (`drawn`). Main's new pointerup-at-(0, 0) swipes (`3ee5aa53`) got the same treatment in the rebase.

- live.e2e: five checks now wait on what they assert, through the file's own `eventually`: the moon moving on, the tones falling quiet, the tones following their slider, "quiet at rest", and the edit's drawing. The first in-chat test waits for its turn to end, where it slept 3 s.
- app.e2e's short list of sources is a test for each engine and device, as the long list is.
- **app.e2e made load-proof, as live.e2e was in #210.** Its state waits had bounds of 5–40 s; now `STATE_MS`, two minutes, is every page's default. The 3 s bounds on "Replay at once" stay, since time is what they check. Two races that load exposed, in the experiment below:
  - `mount` took the gate's frame from `page.frame({ name })`, which Playwright fills in a moment after the page has the frame. It was null once, and the test failed on `childFrames` of null. It now gets the frame from the iframe's element.
  - The sources test read the caption's marks, took a screenshot, then tapped [1]. Under load the line ended first, and the tap found the mark gone. Now it reads both marks in one evaluation as they first show, and taps at once.
- A view that never draws or captions now says what it shows instead (`shownBy`, used by `untilDrawn` and `untilCaption`): its state, status, button, caption, Play prompt and path count. Below is why.
- Found by the runs under load: `cardOf` taps the view's Play where the browser holds sound. The Play went as the view's sound started, before the tap landed, and the tap waited for it to come back. Since `STATE_MS` became the page's default, that wait lasted two minutes, while the card it was looking for had already shown. Two tests failed so in one run. The tap now gives up at once, and the loop looks again.

**Tried and rejected: three tests at once within app.e2e.** The tests are independent (each has its own server, home and browser context), and interface.e2e runs 3 at a time. Two runs:

- 543 s at a load of 420–750, with two failures: the caption race and the frame race, both fixed above.
- 507 s at a load of 140–440, with three failures. The first three tests to start all timed out after 120 s. Each view had reported `open b1` and never drew or played, while the 31 tests after them passed in 21–40 s each.

Running tests at once adds the very load these files were made serial against, and it brought a failure whose cause is unknown, so it was reverted. The fixes it exposed are kept.

**Still open: an in-chat view that never plays, under load, before these changes and after.** It was seen in three runs:

- concurrent run 2 above;
- before-2: the hosted scripts test, "Writing began in Sumer…" never captioned within the old 30 s bound;
- after-2, serial: the local WebKit scripts test. Its second view had loaded every script font it needed, then never drew the story in 120 s.

Each time the view had its story and did nothing with it. The failure messages now say what the view shows, so the next occurrence will tell more. Look first at what the view waits on: the reply above it, its sound, or its fonts.

**Left slow, on purpose:**

- Playback in real time, and the product's timers above: they are what the tests check.
- One server a test. Sharing one would save 1–4 s a test, but the tests rely on each having its own home, voice, preferences and event log.
- Not changed, in the product: `vizmode serve` doesn't exit when its client closes its input. With MCP's stdio transport, a client closes the input, waits, then sends SIGTERM, so every client waits out its grace period (2 s in the SDK). A clean exit on end of input needs the engine's process, the web server and the viewers' sockets closed without `process.exit` (see the 2026-12-09 deadlock). That is a product change, outside this task.

**Measured.** Each file alone (`node packages/host-local/test/with-temp.ts --test --test-timeout=600000 <file>`), before and after alternating. "Before" is the files as on main at `73e7cd97`, copied beside them.

The machine was shared all afternoon:

- Other sessions' Rust, Xcode and workerd builds held the 1-minute load average between 14 and 750 on 10 cores. The coordinator's e2e runs and builds added to it from 16:20 to 17:03 and from 17:10 to 17:40.
- So single runs vary by a factor of two or more for the same code, and each run's load is given: the median and range of the 1-minute average, sampled every 30 s.
- A Homebrew upgrade by another session replaced Node 26.8.2 with 26.15.0 at 13:30. Every run here is on 26.15.0.

app.e2e (31 tests before; 34 after, since the short list is four tests now):

| run      | time                 | wall    | passed                                           | load, median (range) |
| -------- | -------------------- | ------- | ------------------------------------------------ | -------------------- |
| gate10   | earlier, in the gate | 1,224 s | 31/31                                            | not recorded         |
| before 1 | 13:34                | 770 s   | 31/31                                            | 73 (28–119)          |
| after 1  | 14:47                | 863 s   | 34/34                                            | 250 (49–431)         |
| before 2 | 15:02                | 2,120 s | 30/31: hosted scripts, never captioned in 30 s   | 266 (140–612)        |
| after 2  | 15:37                | 1,368 s | 33/34: local WebKit scripts, never drew in 120 s | 278 (157–396)        |
| before 3 | 16:28                | 1,435 s | 31/31                                            | 257 (128–365)        |
| after 3  | 16:52                | 483 s   | 34/34                                            | 61 (19–182)          |

live.e2e (29 tests):

| run      | time                 | wall    | passed | load, median (range) |
| -------- | -------------------- | ------- | ------ | -------------------- |
| gate10   | earlier, in the gate | 515 s   | 29/29  | not recorded         |
| before 1 | 13:58                | 805 s   | 29/29  | 364 (60–557)         |
| after 1  | 14:12                | 662 s   | 29/29  | 429 (357–639)        |
| before 2 | 16:00                | 1,206 s | 29/29  | 269 (92–384)         |
| after 2  | 16:20                | 487 s   | 29/29  | 180 (87–224)         |
| before 3 | 17:00                | 801 s   | 29/29  | 114 (19–278)         |
| after 3  | 17:13                | 446 s   | 29/29  | 141 (115–198)        |

The medians of the three: app 1,435 s before and 863 s after; live 805 s before and 487 s after. That is about 40% off each, but with the load as it was, that figure is rough.

The closest pairs by load are clearer:

- **app.e2e, before 1 against after 3** (load 73 and 61): 770 s and 483 s.
  - The four long-card tests went from 164 s to 94 s.
  - The short list went from 106 s, as one test, to 58 s as four.
  - The simplest tests lost about 2 s each, the server's stop.
- **live.e2e, before 3 against after 3** (load 114 and 141): 801 s and 446 s.

after 3 of live ran on the code rebased on main at `b0178004`.

**Under load.**

- app.e2e ran beside a copy of its "before", started together, three times. The two met the same outside load and each other's, so each pair also compares the two fairly.
- live.e2e can't run beside another e2e file: its stale-build test rewrites the viewer's `.build-id`, which every server reads. It ran three times beside 8 busy processes (`yes`) instead.
- Both on the code rebased on main `78aaaeb4`, built.

| run                                                                | wall          | passed                              | load, median (range)        |
| ------------------------------------------------------------------ | ------------- | ----------------------------------- | --------------------------- |
| app, pair 1: before / after                                        | 988 s / 565 s | 31/31 / 34/34                       | 101 (59–297) / 99 (64–169)  |
| app, pair 2: before / after                                        | 915 s / 514 s | 31/31 / 34/34                       | 123 (64–278) / 113 (64–232) |
| app, pair 3: before / after                                        | 984 s / 795 s | 31/31 / 32/34: the tap above, twice | 130 (57–185) / 117 (57–180) |
| live, beside 8 busy, 1                                             | 528 s         | 29/29                               | 256 (186–405)               |
| live, beside 8 busy, 2                                             | 431 s         | 29/29                               | 235 (207–289)               |
| live, beside 8 busy, 3                                             | 519 s         | 29/29                               | 264 (175–402)               |
| app's 8 card tests with the tap fixed, beside live's runs, 3 times |               | 8/8 each                            | 174–405                     |
| app, final, beside 8 busy, 1                                       | 727 s         | 34/34                               | 278 (137–353)               |
| app, final, beside 8 busy, 2                                       | 1,015 s       | 34/34                               | 359 (305–524)               |
| app, final, beside 8 busy, 3                                       | 622 s         | 34/34                               | 318 (185–487)               |

In the pairs, app.e2e took 52–57% of its before's time; in pair 3, 81%, with two two-minute waits.

## 2026-12-12, night: `vizmode serve` ends when its client closes its input (coordinator)

Found by the e2e speed-up (above): `vizmode serve` kept running after its client closed its input. The SDK's stdio transport already closes itself on end of input and fires `onclose`, per MCP's stdio binding; nothing in `serve` listened, and the web server, its viewers' sockets and the engine's process kept the process alive. So every client waited out its grace period before a SIGTERM, and a client that closes the pipe without a signal after leaves the server running, holding its port. Now `serve` sets `mcp.server.onclose` to stop the web server and end the engine's process, and with nothing left to hold it the process ends by itself, never by `process.exit` (the 2026-12-09 deadlock). `LocalServer.stop()` now also terminates the viewers' sockets (an upgraded socket is no longer the web server's to wait for) and closes idle connections. host-local/test/serve-exit.test.ts starts the real `vizmode serve`, completes an MCP handshake, closes its input, and asks for exit code 0 within 10 s with no signal: on the old code it was still running at 10 s; now it passes, five runs of five, and the host-local unit suite passes (491 of 492, none failing). e2e/stop.ts's SIGTERM is now a fallback that usually finds the process gone.

## 2026-12-12, night: two hosted-suite failures and the view that never draws, caught on GitHub rather than here (coordinator)

**The hosted suite failed once on `78aaaeb4`** (the deployed commit; run 49059208151), after 12 passes in a row, and passed on `e261322c`, the same product code. Two tests:

- _axe on the "Stop sharing" dialog, phone, light_: the button read below contrast. The same button passed at the other widths. `settle` was a fixed 450 ms, and three audits run at once there: the dialog was still fading in. `settle` now also waits for every finite animation and transition in the page and its frames to end (`a19e2e3d`).
- _the share sheet after fullscreen_ (sharing.e2e): it never showed. Recorded locally, the page's events run: fullscreen out (105 ms), the player's share asked a task later (106), the sheet opens, the page takes focus (109), and no blur. The page closes its sheet when its window loses focus to the player, taken as a press there; if the browser hands focus back to the player only after the sheet opened, as on a loaded machine it may, that closes it at once. Not yet seen; the step now records these events and gives them in its failure. Branch `flake-share` runs it 24 times under load on GitHub's runner to catch it.

**The in-chat view that never draws** (the e2e speed-up's finding): three times under heavy load here, before and after that change, a view had its story, `open b1`, and never drew or captioned. Two of the three were stories in a script or in symbols, whose faces come on demand. Playback never shows a picture missing a part and draws once a later frame finds it loaded, so a view waits forever only on a part whose load never settles; in the in-chat view, fonts and pictures are tool calls relayed through the host. The host page in app.e2e now keeps the calls in flight and the failure names them (`shownBy`), which tells a call lost in the relay from a server slow to answer. Branch `flake-draw` runs those tests 12 times under load on GitHub's runner.

Both branches are temporary and come down once they have answered.

## 2026-12-12, night: the e2e suites wait on state, and move the page's clock, instead of sleeping (coordinator)

Why did the tests sleep fixed times rather than use mock timers? There was no reason: Playwright's `page.clock` fakes `Date`, `performance`, timers and animation frames in a page and its frames, and nothing used it. 132 fixed waits across 17 e2e files were each a guess at how fast a machine is, and the hosted suite's two failures this evening were two of them.

Each kind has its answer now:

- **After an input or a change:** the state the assertion checks is waited for (the scrubber's value, a caption, the notes heard, a key held down), not 80–1500 ms.
- **Before a screenshot or an axe audit:** `host-local/e2e/settled.ts`, two frames for what was set off to begin, every finite animation and transition in the page and its frames to its end, then two frames.
- **A product timer that must not fire** (the player giving up on a voice, b2 starting by itself, a retry, Up next counting down): `page.clock.install()` before the page loads, then `fastForward` past it. The voice test that slept 9.5 s now takes 6.8 s whole.
- **An absence a later event proves:** a replay of b1 would come before b2's play; a reload is marked in sessionStorage before the page goes; the second view opens once the first's transport word is in the log; a view that stays quiet shows no Pause once settled.

Left, each with its reason in a comment: polls inside loops that wait for a state against a deadline; windows that measure work over time (visibility.e2e); frames shot at set points of real-time playback, which runs on the audio clock no fake clock moves; and the security tests' windows for a refused navigation, post or call, which the sandbox may stop with no sign.

Found on the way: "praise" was clicked after a fixed second of draining; waited for only until the drain showed, the click met the param's max of 1 (fixed: it waits for room under the max).

**What the repeated runs showed (flake-share, 3 rounds of 24 under load on GitHub's runner; flake-draw, 12):**

- _The view that never draws_: 0 of 12. Not caught; its failure now names any tool call the host never answered.
- _sharing.e2e_: 3, then 8, then 5 of 24. The fullscreen step failed once in the first round, with the page's record showing fullscreen begun and then nothing: no share asked, fullscreen never left. Every other failure was the Chapters menu, and the player's record settles it: a click on Chapters 0.1–0.3 s after Escape closed the menu reached the trigger whole (pointerdown, pointerup, click), the document's pointer-events normal, and the menu stayed closed. Two guesses of mine were wrong and are struck: a late focus return closing the share sheet (the sheet never opened), and a closing menu dismissing the press (`.vm-menu` has no closing animation, so Radix unmounts it at once). Which of Radix's handlers closed it is still not known. `useClickToo` now holds the outcome either way: a pointer's press on the trigger that began with the menu closed ends with it open (nothing in the press closes it; its click opens it if still closed). Its 24-run check is the next round.

**How it ended (flake-share, rounds 4–6 of 24 under load):**

- With `useClickToo` holding a press that began closed to open, the full-press failure (down, up and click on Chapters, menu shut) didn't come back. What remained had another cause: the player's record held only the `pointerup`, never the `pointerdown`, and the frame lacked focus. Chromium silently discards pointer input aimed at a cross-origin frame that has recently moved or resized, against clickjacking (blink-dev, "Discard input events to recently moved cross-origin iframes", 2019, extended to all cross-origin frames in 2023). Under load the story page still reflows as the player becomes active, and going fullscreen moves the frame: the fullscreen Share press reached the page, not the player, the same way. A person waits a moment after a page moves; a test pressing at once doesn't. Those presses are made from the keyboard (`press.ts`), which goes to the button wherever it is.
- Pressed from the keyboard, the next Chapters press found the previous menu still open over the bar, 12 of 24: Escape was pressed before the effect, run after the menu paints, that listens for it. The menu is now settled before Escape and waited on until it has gone.
- Round 6, all of it in place: 0 of 24.
- Checked for the product: a page that moved its player as it settled would drop a quick first press on it, by Chromium's rule. Measured on vizmode.ai's story page (a public story, Playwright's Chromium, 1280×800 and 390×844, 6 s from load): no layout-shift entries, and the player's frame keeps one box from the moment it appears. The moves were the loaded test machine's and fullscreen's; nothing to change in the page.

## 2026-12-14: the held slider's playhead, painted a frame late

`site-cf`'s browser run failed once in host-local's #219 test, on WebKit: "the playhead moved while held", with one position recorded 100 ms or more after the hold began (5.21 s). The branch touches only the site and the deploy; the same test passed on main twice that day. The scrubber shows the position playback last reported, and under load WebKit can render that report after the press, so the held position arrives as one late value. A story that went on while held would show a new position every frame for the second and a half. The test now allows at most one distinct position after the press, the held one, and no time allowance.

The rerun failed the same test on another of its checks: the second line's caption came 4.69 s after the first's, against 4.95 s expected, and the lower bound was 0.15 s. Captions are sampled on the page's frames too, so a first caption painted late shortens the gap. `site-cf` changes nothing the viewer or host-local is built from (the lockfile moves only the site's adapter, `@cloudflare/vite-plugin`, `cf` and their own dependencies), and the site's browser tests, in the MCP suite, passed both times. The check exists to tell a rest kept from a rest lost, which would be 2.5 s short, so its lower bound is now half the rest. The upper bound is unchanged.

## 2026-12-14: the census's draft read raced its own clean-up

`census.test.ts`, "a draft never shown leaves the counts when the clean-up deletes it", failed once in the full suite under a load average near 200, and passed twice alone. The test sets a draft's idle window to 3 s, drafts, then reads the counts expecting the draft among them; on a loaded computer more than 3 s passed between the draft and the read, the studio's clean-up deleted it first, and the count was one short. The window is now 15 s, five times the delay seen. `h.until` waits a minute for the deletion, so nothing else changes but the test's length. It is still a timer, not a state: the immune form would drive the studio's sweep directly, which this integration test has no hook for.

## 2026-12-15: the end-to-end retention test outlived by its own setup

`work-account.test.ts`, "unused for its retention, the account and its stories are deleted, its shared link with them", failed twice under load (once in a branch run, once at a merge gate) with a 401 from the MCP client. The suite sets `VIZMODE_TEST_RETENTION_MS` to 4,000. Retention counts from the last sign-in, and no MCP call pushes it back, by design. So signing in, committing a beat and sharing had 4 s to finish before the account was deleted under them. On a loaded machine they took longer, and the next call met a deleted account. The window is now 15 s, and the wait for the deletion is 30 s to cover it. The test now takes about 16 s, against about 5 s before, because it really waits out the retention it tests.

## 2026-12-15: a full disk fails the miniflare suites

The gate for the Anuran merge failed four files in `packages/mcp/test/` (republishing, review-daily-cap, series-publish, view-sharing). The cause was in view-sharing's error: workerd could not start because its SQLite write failed with a disk error. The volume had 2.6 GiB free. The other three failed the same way, more slowly: a stack that cannot write keeps nothing for review, and the timing assertions run out. Run alone, the four files passed 12 of 12 with 2.7 GiB free, and CI's full suite passed on the same commit.

A full run writes several gigabytes of miniflare state into its temporary directory, so a local gate needs room well beyond that. When one of these suites fails, read the first error before the assertion: a disk error is the machine's state, not the code's.

## 2026-12-15: main's runs are never cancelled

A push to main cancelled the fast lane's run on the commit before it: the concurrency group was the branch, with `cancel-in-progress`. The deploy gate (`scripts/ci-gate.ts`) waits on its commit's run and refuses one that was cancelled. So any push to main while a deploy waited on CI made that deploy fail, and the only way around it was to stop committing to main during deploys. That rule treated the symptom and froze main.

The fix is in the workflow. On main the concurrency group is the commit's sha, so every commit on main runs to a verdict, and a push never cancels another commit's run. Branches and pull requests keep cancelling their older runs, since nothing is gated on those. Committing to main is now safe at any moment, a deploy included.

## 2026-12-15: main deploys itself after CI

**The defect.** Production deploys ran from a developer's computer: `deploy:production` built that checkout's HEAD, and its gate polled GitHub until `ci.yml`'s run on that HEAD passed. So a deploy depended on the state of one checkout, commits to main interacted with a deploy waiting on CI, and a deploy happened only when someone remembered to run one.

**The structure now.** Deploying is a stage of the pipeline, after verification:

- CI verifies every commit on main to a verdict (the entry above: main's concurrency group is the commit's sha).
- `ci.yml`'s `deploy` job then deploys exactly that commit. It `needs` the aggregate job, _CI_, so it starts only after every job of its run passed, and its `if` admits only a push to main in `vizmode/vizmode`: never a pull request, a fork or another branch.
- It runs in the `production` environment, so each deploy shows in GitHub's deployments and the Cloudflare secrets are given only to it.
- It has a concurrency group of its own, `deploy-production`, without `cancel-in-progress`. Two deploys never overlap, one in progress is never cancelled, and a newer commit's deploy takes the place of one still waiting (GitHub keeps one running and one pending in a group). A superseded deploy shows as cancelled, and so its run's conclusion does too, though its CI passed.
- Its steps: check out `github.sha`; check that the commit is still main's newest; install with the frozen lockfile; `deploy:production --yes`, which builds for itself as the dry run does; then `scripts/smoke.ts`, whether the deploy passed or not, since one that failed may have put some of production up.
- **Main's newest only.** The deploys of two commits are ordered by when their CI finished, not by the commits: a slow run of an older commit could finish after a newer commit's deploy and put the older code back. So a commit that is no longer main's newest when its turn comes is not deployed, with a notice on the run; the newer commit's run deploys it once its CI passes. If that CI fails, production stays where it was until main is green again, which is the right state for a red main.

**How the deploy knows it is inside CI** (`scripts/ci-gate.ts`, `pipeline`). Polling GitHub from inside the job would wait on its own run, still in progress. The gate reads the runner's environment instead: `GITHUB_ACTIONS` is `true`, `GITHUB_WORKFLOW_REF` is `vizmode/vizmode/.github/workflows/ci.yml@refs/heads/main` (built from `GITHUB_REPOSITORY`), `GITHUB_JOB` is `deploy` and `GITHUB_EVENT_NAME` is `push`. Then the job's `needs` is the gate, and it asks GitHub nothing. If `GITHUB_SHA` is not HEAD, it refuses: the run's verdict covers `GITHUB_SHA`, not what was checked out. Anything short of all of that, a computer, another workflow, another job of ci.yml, a dispatch, is outside, and the gate polls GitHub as before. The clean-tree check applies everywhere. This is stated in the environment GitHub sets, rather than as a `--skip-ci` reason, which would have said the gate was skipped when it was in fact held by the workflow. Tested in `test/ci-gate.test.ts`, with fetch refusing every call: inside at HEAD it passes and never reaches for the network; at another commit it refuses; outside, the old gate runs (a repository with no GitHub remote is refused for that).

**The manual path stays,** gated as before, for a deploy when CI can't make one: a hotfix with GitHub Actions down, say. It signs in with the computer's logins, or with `CLOUDFLARE_API_TOKEN` if one is set.

**Its gate now reads the CI job, not the run.** A run on main now ends with the deploy, so a deploy that failed, or one superseded by a newer commit's, leaves the run failed or cancelled though every check passed. The gate read the run's conclusion (the 2026-12-10 entry: "never a job's name"), so it would have refused exactly the commit the manual path exists to deploy when CI's deploy fails. Now a run that hasn't succeeded as a whole passes if its aggregate job, _CI_, completed with success (`VERDICT_JOB`, read from the run's jobs); a run still deploying passes too. That costs one more request a poll for such a run; the gate sends `gh`'s token where there is one. `ci-gate.test.ts` covers a failed, a superseded and a still-deploying run whose CI passed, what counts as the CI job passing, and that `ci.yml` has a job named CI and a `deploy` job that needs it, so a rename that would break either gate fails a test.

**The runner: Arm Linux**, as the dry run, which makes this same production build on every push, so the deploy builds where its build is checked every day. The lanes chose Arm for the drawing goldens, which match on x86-64 too since #168; a deploy draws no golden. The build doesn't depend on the platform in a way that matters: the Workers are bundled JavaScript and WebAssembly (resvg's and HarfBuzz's wasm); the fonts are cut by HarfBuzz's wasm (`subset-font`); the viewer's chunks are named by their digests and every build stamps a new build id anyway; the home page's conversation posters are drawn by resvg's native build (`@resvg/resvg-js`), where a platform could change a pixel's last bit and nothing anyone sees. Production builds came from macOS until now.

**Signing in with a token.** Cloudflare's `cf` CI page: `CLOUDFLARE_API_TOKEN` "takes priority over any stored login", and `CLOUDFLARE_ACCOUNT_ID` selects the account. `cf`'s own code agrees: an environment token is returned before any profile is read. Wrangler's `getAPIToken` likewise prefers the environment, and `wrangler auth token --json` returns it, which the catalog's publish uses.

- The token is account-owned. `wrangler whoami --json` first calls `/user/tokens/verify`, takes a failure with code 1000 for an account token, then reads the email from `/user`, which an account-owned token cannot read, and fails on any error but 9109. Whether `/user` answers such a token with 9109 isn't documented, so the deploy doesn't depend on whoami with a token. With `CLOUDFLARE_API_TOKEN` set, `deploy.ts` requires `CLOUDFLARE_ACCOUNT_ID` and verifies the token at `/accounts/<id>/tokens/verify`, the endpoint Cloudflare's account-owned token docs give, then at `/user/tokens/verify` for a user's token. Neither needs a permission. A token active at neither is refused with Cloudflare's words, never the token.
- `cf`'s separate login, and the check that it reaches wrangler's account, belong to a computer. With a token, `cf` and wrangler read the same two variables, so they reach the same account by construction: the plan says "with the same token", and no `CLOUDFLARE_AUTH_PROFILE` is passed to `cf`.
- `test/cloudflare-api.test.ts` covers the verification: an account's token is verified at the account and `/user` is never asked; a user's token at `/user` after it; a token active at neither is refused, and the message never holds the token.

**The token as it exists:** account-owned, named "vizmode CI deploy", no expiry. Account-wide: Workers Scripts Write, Workers KV Storage Read, Workers R2 Storage Write, D1 Write. On the vizmode.ai zone only: Zone Read, Workers Routes Write. It was made with three wider permissions (KV Write, DNS Write, Account Settings Read), which the first deploy from CI (run 49620366712) showed unused; they were removed, and the same job run again with the narrower token deployed and passed the smoke test. What the deploy does with each, from its code and wrangler's:

- **Workers Scripts Write:** uploads the three Workers, lists their secrets' names, sets workers.dev and preview URLs off, the cron trigger, Durable Object migrations, and the Workflow (`PUT /accounts/<id>/workflows/vizmode-review`, which Cloudflare's docs put under Workers Scripts Write). Bindings to KV, R2 and D1 need no permission on the resource (Workers authorization docs).
- **Workers R2 Storage Write:** `r2 bucket info`, and the catalog's publish, which reads and writes objects in the media bucket.
- **D1 Write:** `d1 list`, and the catalog's publish, which writes D1 through the query API.
- **Workers KV Storage Read:** `kv namespace list` only; the namespace exists, so the deploy creates none. A deploy that adds a KV namespace needs Write, and fails naming it until the token has it.
- **Zone Read and Workers Routes Write** on vizmode.ai: wrangler finds the zone by name for vizmode-auth's routes, and routes and custom domains (`mcp.vizmode.ai`, and the apex for the site) need Workers Routes Write on each affected zone.
- **Not granted, since nothing uses them:** DNS Write (the DNS check is a lookup through the public resolver) and Account Settings Read (with a token, nothing lists accounts). A new custom domain may need DNS Write.

**Secrets beyond Cloudflare's.** The Workers' own secrets (ElevenLabs, Google, GitHub, Stripe, the auth keys) stay in Cloudflare; the deploy reads only their names. The build reads no secret but one: **`ASTRO_KEY`**, the site's server-island key, a build input that `deploy.ts` reads from the environment and without which it refuses to deploy the site. The job passes `secrets.ASTRO_KEY`; the `production` environment does not have it yet, so until it does, every deploy job stops with "ASTRO_KEY is not set". It must be the same key as the file's: a new key breaks the account link on pages built by earlier deploys. Nothing else: no `GITHUB_TOKEN` (the job asks GitHub nothing), and the ElevenLabs and Anthropic keys stay set empty for the whole workflow.

**Verified:** `pnpm check` and `pnpm lint` exit 0; the gate's tests and the token's (`ci-gate.test.ts`, 15; `cloudflare-api.test.ts`, 3) pass; actionlint 1.7.12, with shellcheck, passes `ci.yml`, including the new job's script (it reports one info item in `e2e.yml`, from before). `pnpm build` leaves no tracked file changed, so the clean-tree check holds in the job.

**Not verified:** the job itself, which runs for the first time on the push to main that merges it, and with it everything that needs the real token and account: that `/accounts/<id>/tokens/verify` calls the token active, that wrangler and `cf` deploy with it, that its permissions suffice in practice, and that `ls-remote` and the environment's branch policy behave as read here. No deploy was run, and Cloudflare's API was not called.

## 2026-12-15: browser jobs that got no runner run again

Of the last eleven red E2E runs on main, nine had no red job that had started: every one was cancelled after about 15 minutes with "The job was not acquired by Runner of type hosted even after multiple attempts", with no steps. Only two (49533157181, 49478757423) were a test's failure. A red that usually means nothing hides the one that does.

`.github/workflows/rerun.yml` answers each finished E2E run on main. When every red job has no steps, it runs the failed jobs again, up to three attempts in all. Any red job that started leaves the run red. It skips a commit that is no longer main's newest: the browser runs share one concurrency group, and an older run put back in the queue would take the place of a newer one waiting there. It checks out nothing and has only `actions: write`.

**Checked:** the test of the jobs against four past runs: one and three jobs without a runner (49620366566, 49596211606) would run again; a test's failure (49533157181) and a waiting run that a newer push replaced (49617356371) would not. actionlint passes. Not yet seen: the workflow answering a live run, since `workflow_run` acts only from main.

## 2026-12-15: three tests whose clocks run out on a loaded computer

Two full runs of `pnpm test` on a computer at a load of 150–190 over 10 cores, from other work, failed three tests that each time something real. Each passed alone on the same computer, and none has been seen to fail in CI.

- **`review-daily-cap.test.ts`, "past the cap it stays in review…"** makes a day last 30 seconds and publishes three stories within one, with at least 15 seconds left. The day turned first, and the test said so ("the day had not turned: publish the three faster, or lengthen it"). A longer day would slow every run, since the test waits for the day to turn.
- **`stall.test.ts`, "lets go of the line…"** gives up on a voice after 0.3 s with nothing arriving, and expects the line to be still on its way once the beat is committed. The commit took longer than that, so the line had already been let go.
- **`series-publish.test.ts`, "every story not yet published goes to review…"** spends the hour's publishing but one, then expects the next to be refused. Thirty an hour refills one every two minutes, and the test took 137 s, against 28 s in an ordinary run, so there was room again.

The fix is a clock the test moves itself, not a longer time. Each of the three now has one, set only by tests. Each slowed run below fails on main and passes with the fix.

- **series-publish.** The hourly limits run in the person's object in vizmode-auth. They read `Date.now()`, and now read `#limitNow()`, which is the wall clock unless a test has set the limits' clock with `setLimitClock(at)`, kept in the object's own storage. That method is a Durable Object RPC that no route or caller of the Worker reaches. It throws unless the network guard (`VIZMODE_NO_NETWORK`) is on, which only the tests set. A test reaches it through the harness's bindings (`stack.ts`'s `setLimitClock`). The test holds Ada's clock before she publishes anything, and at the end moves it on by one refill (two minutes) to show the series then goes. Slowed by six seconds after each rename, so that the spending takes about three minutes, main's version failed as on the loaded computer ("was never kept for review", 324 s) and the fix passed.
- **stall.** The ElevenLabs client takes a `stallTimer` (`core/src/elevenlabs.ts`), which defaults to `setTimeout`, and the test gives it a clock of its own (`TestClock`). The "lets go of the line" cases move it past the deadline after the commit and the assertion that the line is on its way: the "silent" case once the deadline is armed, the "headers" case once the headers have armed it again. Slowed by a second after the commit, main's version failed both ("actual: []"). The "never trips while the answer keeps arriving" case had 0.1 s to spare between pieces. Its fetch now moves the clock 200 ms before the headers and before each piece, so the pieces arrive 200 ms apart on the test's clock whatever the wall clock does. With the event loop held 350 ms at a time, main's version gave up ("sent nothing for 0.3 s") and the fix passed. With 400 ms between pieces on the test's clock, it gives up, so the clock is not a deadline that never runs out.
- **review-daily-cap.** A review past the cap waited for its person's next day in `step.sleepUntil`, on workerd's wall clock, which no test clock can wake. It now waits in `step.waitForEvent` for `DAY_TURNED` (`verdict.ts`), with the time until the day turns as its timeout, so in production it waits until the turn as before. Cloudflare's Workflows throw when such a wait times out, so the Workflow catches it as the turn and asks the gate again. `CAP_WAITS` and the rest are unchanged. The timeout runs from when the gate was asked, on the clock that counts the days (the gate's new `at`), and is at least the second a wait must be. A gate kept from before `at` existed waits from now. Review days are counted on the PublicDomain's `#reviewNow()`, which a test sets with `setReviewClock(at)`, guarded as `setLimitClock` is. The test holds the day at noon while it publishes, then moves the clock a day on and sends `DAY_TURNED` to the waiting reviews through the harness's Workflow binding. Miniflare's local engine keeps such an event until the wait asks for it, as Cloudflare's does. With half a minute added before the two submissions past the cap, main's version failed ("the day had not turned") and the fix passed. Main's version of the test, which waits for the wall clock's 30-second day, also passes against the new Workflow, which checks the timeout path.

## 2026-12-16: the cross-site form test matched a poster, not the post; no hole

`site-security.e2e.ts`, "Chromium's own cross-site form changes nothing", failed twice with the answer it waited for being 200 (main 49439468044, nightly 49715826716). Taken as a possible cross-site write until shown otherwise.

**What the 200 was.** The test signed in on `/mine`, then went to another site whose form posts `action=share` to `/mine/<id>`, and waited for the first response whose address began with `/mine/`. My stories shows each story's poster lazily (`loading="lazy"`), from `/mine/<id>/poster-light.png`, and a lazy image doesn't hold up the page's load: its fetch starts once the page has laid it out, which on a busy machine can be after `goto` has resolved. A probe on the runner (branch `e2e-flakes-probe`, run 49743481347) did the step 25 times and logged every response under `/mine/`: in 7 of 25 the first one was that poster, a GET with the session, answered 200. The post itself was answered 403 every time, with no session sent.

**What the server did with the post.** Nothing: three layers refuse it, and the first already did. Astro's origin check (`security.checkOrigin`, on by default) answers a cross-site form post 403 before any page runs ("Cross-site POST form submissions are forbidden"); the page's own `fromThisSite` would refuse it next; and Chromium sends no SameSite=Lax session with a cross-site post, so even with both checks gone it would only be sent to sign in. The test's next line, that the story is still private, held in every probe round. Not a defect: the server was right, and the test's match was too wide.

**The fix** is the test's: it waits for the request by its method and whole address (POST, `/mine/<id>`), reads that request's own response, and asserts a 403, or a redirect to sign-in, and still that the story stays private.

## 2026-12-16: the share sheet closed by the blur of the press that opened it

`sharing.e2e.ts` failed twice with the same call log (main 49736549788, "anyone on a gallery story's page shares it", and nightly 49477174003, "share, embed, unshare, publish and approve"): the sheet opened, the first button clicked in it was "not stable", then "element was detached from the DOM", then nothing for 30 s. Playwright folds repeated lines into "N ×", so a button rebuilt again and again would have shown as a count. It shows a single detach, and after that the locator never found the button again. So the sheet had closed. Nothing was re-rendering it.

**The mechanism.** A press in the player moves the focus into its frame, and the page hears that only as its window's blur. The page reads where the focus went in a task after the blur (`setTimeout(0)`) and closes an open sheet if the frame has it. The press on the player's Share is such a press. When its blur came after the Share's word, the 2026-12-08 fix already covered it (`blurOwed`). The remaining order was blur heard first, then the Share's word opening the sheet, then the blur's deferred check. That check found the sheet open and the frame focused, and closed the sheet. On the runner (probe run 49743481347) the page heard the blur 7 ms before the Share, and in the same page a blur's 0 ms check ran 78 ms after its blur. That is more than the 4 ms the sheet took to draw.

**The fix** (`share-asked.ts`) is that a blur closes only a sheet that was already open when the focus left. The rules now live in `PlayerSheet`, apart from React and the DOM, and its tests in `share-asked.test.ts` cover each order the browser may deliver. Without the new guard, the test for "heard before its Share, settled after it" fails, which reproduces the race under Node.

**Same family, not the same cause:** the three captions-popover failures (`narration.e2e.ts`; 49210703266, 49478757423, 49533157181) wait for a popover inside the player's own frame. No page sheet and no blur check are involved, so they were not looked into here.

## 2026-12-16: the Worker's startup

**The failure.** Main's deploy of 6b291660 (run 49828420322, "Deploy to production") was refused by Cloudflare: "Script startup exceeded CPU time limit" (10021). A Worker must parse and run its global scope within 1 s of CPU. 6b291660 added Gastropod and Bivalve, about 240 KiB, and 32014c33 before it had deployed. Those two body plans were only the last straw. Every component added made every cold start slower, though vizmode-mcp never draws.

**The cause.** wrangler's dry run with `--metafile` showed what the upload held. It was 32,429 KiB, and most of that was Data modules: the isolates' code (the engine's is 15 MB), resvg, HarfBuzz and the fonts. Those cost almost nothing to start. A Worker holding only them starts in 10–27 ms locally. What costs is the Worker's script, the JavaScript it compiles and runs: `worker.js`, 8,448 KiB. Of that, 2,990 KiB was `@vizmode/scene`, meaning every standard component and body plan, the evaluator and the stages; fontkit was 672 KiB and brotli 133 KiB. A startup profile spent about 120–150 ms compiling the script and most of the rest running those modules' bodies: zod schemas for every component, fontkit decoding its brotli dictionary, std.ts registering the library.

None of it was used. Core's hosted seam (`core/src/hosted.ts`) exists so that a Durable Object keeps sessions without the evaluator: it folds with the libraries the engine describes (`manifest.ts`), and the engine's isolate validates, draws and reads out (`remote.ts`). Five leaks brought it all back:

- `snapshot.ts`, `primer.ts`, `guides.ts`, `catalog.ts` and `frame-cost.ts` imported `@vizmode/scene`, the barrel, whose `std.ts` loads every component. They read only a few names and small functions from it.
- `kit.ts` took `ease` through `tween.ts`, which brings `flatten.ts`, `shape.ts` and fontkit. `expr.ts` imports the kit, and `fold.ts` imports `expr.ts`, so even `@vizmode/scene/fold` loaded the evaluator.
- `RenderError` lived in `flatten.ts`, and `PendingError` and `onRetryFailed` in `shape.ts`. So species, atlas, icons and catalog-load, which only throw them, brought the evaluator too.
- `inkBoxes` lived in `lint.ts`, which reaches the evaluator.
- `site-series.ts` took `runningTime` from `card-draw.ts`, which imports fontkit, though `card.ts` says it holds what the Worker shares with the card isolate.

**The fix** closes the leaks and moves nothing to load later. The Worker never needed the components, so it now doesn't hold them:

- `@vizmode/scene/fold` carries what readouts, the primer and guides read: the standard names (`standard-names.ts`; `standard-names.test.ts` checks them against `std.ts`, in its order, saying what to add or remove), the icons' kinds (`icon-kinds.ts`), `inkBoxes` (now in `mark.ts`, with `shows`), and the species and atlas helpers. Core's hosted modules import it.
- `kit.ts` takes `ease` from `ease.ts`. `render-error.ts` and `pending.ts` hold the errors and the retry hooks, and `flatten.ts` and `shape.ts` re-export them, so each is still one class.
- `runningTime` moves to `card.ts`.

**Why not load components on first use.** The direction given was to split each component into an eager descriptor (its name and prop schema) and its drawing code, loaded on first use from a separately uploaded module. The Worker needs neither part. It checks no beat against a schema: validation, warnings, readouts and drawing are engine jobs. The library a fold reads, signatures included, comes from the engine as manifests. The manual and guides need names only. So the descriptors would be a second copy of what the manifests already carry, loaded for nothing. The premise was checked, though: a large ES module uploaded beside the main one (`find_additional_modules`, an ESModule rule, wrangler 4.173.1) and imported only from `fetch` added about 1 ms to startup in workerd, so it isn't compiled until imported. That is the lever for what is left (below).

**Measured** (wrangler 4.173.1, workerd's startup profile, least of the runs; this computer's load average was 85–190, so single runs were noisy and only the least means much):

|          | script    | upload                   | `check startup`, alternating         | CPU to compile and run the script in Node (main thread) |
| -------- | --------- | ------------------------ | ------------------------------------ | ------------------------------------------------------- |
| 6b291660 | 8,448 KiB | 32,429 KiB (10,672 gzip) | least 282 ms of 5 (282–765), load 85 | 226–309 ms                                              |
| the fix  | 4,838 KiB | 28,368 KiB (9,549 gzip)  | least 116 ms of 5 (116–185), load 85 | 105–116 ms                                              |

On CI's runners (ubuntu-24.04-arm), the dry run measured vizmode-mcp at 104 ms (104, 105, 104; run 49845364333) and, for the same script on another runner, 158 ms (158, 159, 159; run 49847071771). vizmode-auth measured 13 and 20 in those runs. So the runners differ by about half again, though each is steady within itself, and an absolute budget can't hold on both and still mean something at Cloudflare.

**What Cloudflare measures.** Two deploys of the same code (6b291660's molluscs) bracket it: 6b291660 was refused at over 1000 ms, and 79206de5 deployed at "Worker Startup Time: 797 ms" (run 49846278622). So Cloudflare's own figure varies by a quarter between deploys too. Against a fixed reference Worker measured on the same machine (`referenceScript`: 1.5 MB of generated functions and classes, a third of them run at load), the ratio barely moves from machine to machine. The fix is 1.07 times the reference on this computer and 1.09 on CI's runner (run 49850300709: 152 ms against 140), and 6b291660 is 2.09 to 2.17 times it here. So Cloudflare spends about 380 to 500 ms per reference unit: 797/2.1 at the low end, and over 1000/2.1 at the high. The guard takes 500, the high end, so its estimates err high. By it, the fix starts in about 550 ms on Cloudflare (CI's run says 546); by 79206de5's deploy it would be about 415. These are estimates; the first deploy prints the real figure.

Not adopted: minifying the Worker. It halves the script but saves only about 10% of startup (proxy 107 ms to 97), and it costs readable stacks in Workers Logs.

**What's left in the script:** core 1,012 KiB (mostly `session.ts` and the guides' text), zod 831 KiB, the Worker's own code 675 KiB, the MCP server 407 KiB, the scene's fold 287 KiB, and acorn 227 KiB (the library's loop guard).

**The review agent's SDK is in an isolate.** `@anthropic-ai/sdk` was 1,213 KiB, a quarter of the script, for two calls that only a review makes. It loads now through the Worker Loader when a story is reviewed (`packages/mcp/src/reviewer/entry.ts`), as the compiler and the exporter do. What prompted it: a deploy of a script only 4 KiB larger than the last was timed by Cloudflare at 705 ms, where the last was 192 and the next, of the same Worker, 131, and its ratio to the reference was the usual one (1.16, after 1.15, 1.11 and 1.13). Cloudflare's figure for one script varies that much, so what keeps an upload from being refused is a script far from the limit. Measured: the script from 4,917 KiB to 3,588, and the startup from 1.16 times the reference (CI) to 0.92 (this computer). The script's budget came down with it, from 6,144 KiB to 4,608.

Not taken: a separately uploaded ES module (`find_additional_modules`), measured above at about 1 ms. Wrangler keeps such an import's path as written, relative to the bundled script and not to the file that imports it, so the built module would have to lie in `src/` beside the entry.

**Later that day: did the library still grow the startup?** Over the day's landings Cloudflare's figure for vizmode-mcp read 223, 199, 193, 128, 152, 132, 254, 211, 202, 164, 131, 140, 198, 274, 352 and 126 ms (CI runs 49856997179 to 49981394353), and the run from 132 to 352 looked as if each landing of #240's species and plans added tens of ms. Measured, it didn't; one thing did grow with the catalog, by too little to see:

- **The same script, three figures.** 3ac73995, 808b8c26 and 53635a8d bundle to the same `worker.js`, byte for byte but for the Data modules' hashed names (wrangler's dry run of each commit's sources). Cloudflare read 274, 352 and 126 ms for them.
- **Measured here, the four commits start alike.** `wrangler check startup` on each commit's bundle, eleven rounds interleaved with the reference Worker (load 16–20): the reference's median 103 ms (IQR 100–106, range 96–110); 32954bd8 104 (99–106, 96–111); 3ac73995 103 (101–104, 95–114); 808b8c26 105 (100–111, 95–119); 53635a8d 103 (99–103, 96–113). Each is 0.99 to 1.02 times the reference. A single run's spread here is about ±10%, so the least or the median of several is what means anything.
- **Cloudflare's figure is noisy.** It differs by half or more between uploads of the same size: 132 and 254 ms for two uploads of 28,569.82 KiB (8fee91f4, a7b89261), and 128 and 193 for two of 28,563.33 (1442573c, efa36447). 808b8c26 touched nothing the Worker's script holds and read 352, after 274 for 3ac73995. vizmode-auth, unchanged all day, read 8 to 38 ms, and the site 26 to 65. A least-squares line through the fifteen, against upload size, has a slope of 17 ± 12 ms per 100 KiB (r = 0.36), which is nothing measured.
- **What the dry run measured didn't grow.** On CI's runners vizmode-mcp started in 1.07 to 1.18 times the reference all day, with no trend, while its script grew by 1%, from 4,839 to 4,888 KiB. The upload grew by 500 KiB, nearly all of it the engine's isolate, a Data module. Data modules cost nothing to start: a Worker holding 0, 16 or 64 MiB of Data started in 1–7, 1–7 and 10–14 ms here, the spread of noise.
- **One table did grow with every species.** `SOURCES`, the catalog's sources in `scene/src/catalog.ts`, went from 18 entries (6 KB) to 114 (35 KB) that day, and the Worker held all of it, because `isAssetTable`, which checks a forked story's pins, looked each pin's source ids up in it. Nothing else a species brings reached the script: species are assets in the catalog, never code, and `species.ts`'s tables of parts and shows were tree-shaken away. A copy with `SOURCES` twenty times over (2,280 entries, +742 KB of script) started 7 ms later here (93 to 100 ms, least of five, load 16), about 40 ms by the dry run's estimate: a few hundredths of a ms per species, but without bound as the encyclopedia grows.
- **And a component came in through the fold.** `scene/src/fold.ts` re-exported `partShares` from `atlas.ts`, so every cold start built the Anatomy component and its zod schema. `fold.ts` fell from 12 to 8 ms in the startup profile once it went.

What a plan brings to the script is bounded by the number of plans, not of species: its name in `standard-names.ts`, its build's prop names in `species.ts`'s `BUILD_PROPS` (which `isBodyPlan` reads for the primer), and its guide's text in `core/src/guides.ts`, 1 to 4 KB in all, about a tenth of a ms by the rate above. The script budget (6 MiB) and the scene's share (512 KiB) bound that.

**The fix**, at the cause:

- `SOURCES` moved to `scene/src/sources.ts`. `isAssetTable` checks a pin's source ids by their form (`SOURCE_ID`, an asset name's), not against the table, so the Worker never reads it and esbuild drops it; `assetProblems` and `assetCredits`, which need it, are left to the hosts that run them (publishing on a computer, and the viewer). A story made where a newer source is known still forks, and a credit lists only the sources known where it is shown.
- A figure's data (`Figure`, `decodeLoop`, `partShares`) moved from `atlas.ts` to `figure.ts`, which defines no component; `atlas.ts` re-exports it.

Measured the same way (`wrangler check startup` on wrangler's bundle, beside the reference measured in the same minute; this computer, load 16): least of five, before 94 ms, 1.01 times the reference's 93, so about 507 ms by the estimate, and after 95 ms, 1.02 times, about 508; fifteen rounds interleaved, 53635a8d's median 111 ms (IQR 106–114) and the fix's 109 (103–114), against the reference's 104. The day's table was still small, so today's startup is the same, as it should be; what changed is that the script is now byte for byte the same with 20 times the sources. The script is 4,944 KB, 62 KB less.

The least-of-five profile, after (before in brackets): 96 ms (104), of which about 53 ms (56) in workerd's startup frame, compiling the script; 38 ms (37) running module bodies; 3 ms (6) collecting garbage. By module, inclusive: `core/src/hosted.ts` 18 ms (20), `core/src/beat-shape.ts` 9 (12), `scene/src/beat.ts` 8 (9), `scene/src/fold.ts` 8 (12), zod 6 (8), `scene/src/component.ts` 6 (8). The heavy self times are zod building schemas (`mergeDefs`, `$constructor`, `keyof`) and acorn's tables (`wordsRegexp`, `TokContext`).

**`import()` isn't a lever under wrangler.** wrangler bundles a dynamic `import()` into `worker.js`, not a module of its own: esbuild wraps it in a lazy initializer, so its body runs only when imported, but the script holds it and V8 compiles it at startup. A Worker with an 830 KB module imported dynamically started in 35–48 ms, one importing it statically in 38–63, and one without it in 1.2. What costs is the script's size, not what runs. So the lever, if startup needs one, stays a module uploaded beside the script (above), or data kept out of JavaScript.

**The first request that draws.** Body plans load where they are drawn, in the engine's isolate, which a story's first check or picture starts. Measured through the harness (`scripts/measure.ts --phases cold`, five new isolates): the engine's first call took 147–161 ms, then 52–56 ms to make its shaper, and a second call under 1 ms. In December's first measurement (notebooks/hosting.md), with a 12.2 MiB engine and fewer plans, it was 86–114 ms. That cold start grew with the library, since the engine's `std.ts` loaded every component, against a limit of 1 s; the Worker's startup doesn't. The next section takes the plans out of it.

**The guard** (`packages/mcp/scripts/startup.ts`), in three places:

- `test/worker-script.test.ts`, in every `pnpm test`, bundles `src/worker.ts` as wrangler does and runs `scriptProblems` on the metafile. It fails if the script holds the standard components, the scene barrel, the evaluator, fontkit, MathJax or the catalog's sources (`sources.ts`), or any of the scene's modules that defines a component (`component({`, read from each module's source), naming the chain of imports that brought each in. A module esbuild shook out to its empty wrapper (under 256 bytes) doesn't count. It also fails if the script passes 6 MiB or the scene's share passes 512 KiB, listing the largest packages or modules, which says what grew. On 6b291660 it names `src/worker.ts → story-domain.ts → core/src/hosted.ts → core/src/primer.ts → scene/src/index.ts → scene/src/std.ts`, and fontkit through `card-draw.ts`; on 808b8c26, `sources.ts` through `mcp-ops.ts → scene/src/catalog.ts`, and Anatomy through `beat-shape.ts → scene/src/fold.ts → scene/src/atlas.ts`.
- The same test bundles the Worker again with 2,000 more sources in `SOURCES`, as later species will bring, and fails unless the script is the same length. On 808b8c26 it was 392 KB longer.
- The deploy's dry run (`deploy.ts --dry-run`), on every push and so before every deploy, runs the same check, components included, on wrangler's own bundle (`--metafile`). It then runs `wrangler check startup --worker` three times on the upload as it would be sent (`--outfile`), and three times on the reference Worker. It multiplies the ratio of the least of each by 500 to estimate Cloudflare's figure, and fails if that is over 700 ms, 70% of the limit, listing the slowest modules from the profile. Otherwise it prints the estimate beside the size. 6b291660 estimates at about 1045 and fails, as does the size budget; the fix, at about 550, can grow by a quarter on that high estimate. Body plans no longer count against it at all: they live in the engine's isolate, a Data module.
- The deploy itself (`deploy.ts`, not a dry run) reads Cloudflare's figure from wrangler's report ("Worker Startup Time: N ms") for vizmode-auth and vizmode-mcp. Over 700 ms, it says so in capitals and ends the run failed, though the Worker is deployed, so the next deploy isn't the first to find out.

**Not verified:** the reference factor, which rests on two deploys of the old script. The fifteen deploys since read 110 to 300 ms per reference unit, so for this script the estimate errs high by between 1.6 and 4.4 times; it was left at 500 (`CLOUDFLARE_PER_REFERENCE`), since Cloudflare's figure is too noisy to set it lower with confidence. The deploy's report of the figure works ("vizmode-mcp starts in 352 ms on Cloudflare", run 49978521479). The site Worker's startup in the dry run (`cf deploy --prebuilt`, 2.97 MiB) is not measured; its deploys read 26 to 65 ms.

If a runner ever shows one, the fix is a clock the test moves itself, not a longer time.

## 2026-12-16: the engine's cold start

**What grew.** The engine's isolate (`src/engine/entry.ts`, built by `scripts/build.ts`) compiled and ran every component when it started: a story's first check or picture paid for all 21 body plans whether it drew one or none. Its first call took 86–114 ms in early December and 147–161 ms on 1afdfdc9, then 52–56 ms more to make the shaper, against a limit of 1 s.

**The profile.** The engine's code served as a Worker of its own (no bundling, its modules as found) under `wrangler check startup`, least of seven on this computer: 166 ms, of which 80 compiling (workerd's startup frame), 64 running module bodies and 20 collecting garbage. Built unminified, the engine was 18 MB: MathJax's fonts 11.2 MB (behind `import()` already), `@mathjax/src` 761 KB, zod 723 KB, fontkit 527 KB, acorn 187 KB, and the body plans about 1.3 MB (Echinoderm 106 KB, Crustacean 105, Annelid 103, Cephalopod 90, Cnidarian 89, Sponge 82, …). Stubbing 18 plans out of a split build saved 33 ms of startup, about 2 ms a plan, mostly compile.

**`import()` is a lever here.** Wrangler inlines a dynamic `import()` into the script (previous section), but the Worker Loader takes an isolate's modules as a dictionary and compiles each when it is first imported. Measured in a loader under `wrangler dev`, with a 1.66 MB module: an isolate's first call took 2–4 ms without it, 26–30 ms importing it statically, and 3–4 ms importing it dynamically; that import's first use then cost 24–27 ms. Compilation and evaluation are both deferred.

**The fix.**

- The engine is built with esbuild's code splitting (`splitIsolate`): its entry, `engine.js`, and a chunk for each `import()`, packed into one Data module, `dist/engine.modules.bin`, a first line of names and byte lengths, then the code (`src/engine/modules.ts`). `engine/isolates.ts` unpacks it into the loader's modules.
- For the engine alone, `scripts/lazy-plans.ts` rewrites `scene/src/std.ts`: each body plan (species.ts's `BUILD_PROPS`) and each retired name (`aliases.ts`) stands in the library by its name, its module imported on first use (`scene/src/lazy.ts`). Node, the browser and the viewer import `std.ts` as written.
- A stand-in answers its keys and the values among them that are data (`aliasOf`, `arranges`, `describe`, …), read from the real component at build time, so it cannot drift. That is all a read of every component needs: an unknown name's suggestions (`offered`), the layouts' lists. Anything else, its props or its render, starts the load and throws a `PendingError`, which a picture already waits on, and notes the name.
- The engine loads the plans a job names before running it: its JSON and the library versions' code, scanned for the plans' names by the whole word (under 1 ms for the largest beats on disk, 0.3 MB). A manifest describes every component, so it loads them all. A plan reached only by a name built at run time is loaded when first asked for, and the call runs again: calls are pure.

**Measured** through the harness, five new isolates each, interleaved in one session on this computer, before (the same tree, built as one module) and after:

|                                                                 | before     | after    |
| --------------------------------------------------------------- | ---------- | -------- |
| first call (ping), median of each group                         | 152–153 ms | 94–96 ms |
| first readout drawing a Box, shaper included                    | 54 ms      | 57 ms    |
| first readout of Fish, Quadruped, Echinoderm, Plant, Cephalopod | 53–54 ms   | 58–63 ms |
| a manifest, first call after the ping                           | 36–39 ms   | 68–74 ms |
| a second call                                                   | 0–1 ms     | 0–1 ms   |

So a plan's first use costs 1–10 ms over the eager engine, and a story's first picture comes about 50 ms sooner: 206 ms to 156. A manifest, which loads every plan, costs 33 ms more on a new isolate, which is the plans' compile moved, not added; manifests are kept by the code they describe (core's `remote.ts`). Under `wrangler check startup`, least of seven, before (after in brackets): 166 ms (102), compiling 80 (45), module bodies 64 (48), garbage collection 20 (8). The start compiles 2.94 MB in eight modules, of 15.6 MB: zod 582 KB, fontkit 323, acorn 155, `std.ts` 149 (its stand-ins about 2.5 KB a plan), the map's data 122, brotli 105. The heaviest self times are now workerd's compile, brotli decoding fontkit's dictionary, and zod building schemas, none of which grows with the plans.

**Exactness.** Through the harness: the manifest equals Node's `describeLibrary` of the standard library, all 107 components; an unknown component is refused with the same words as in Node, suggestions included ("uses unknown component \"Fsh\" (did you mean \"Fish\"?)"); a story of 23 beats adding every plan in turn checked and drew to byte-identical answers and SVGs with the eager and the lazy engine; and the parity suite (`scripts/parity.ts`) over the stories on disk matched for every beat it reached, 107 and 114, before the harness's isolates passed `capped.ts`'s 6 GB and it was stopped, the same with either engine. Not from this change: that 23-beat story's SVGs differed from Node's at b4 and after, in one path's coordinates (`C662.56 359.69` here, `C662.81 360.05` in workerd), with either engine; the next section finds the cause and removes it.

**Accepted** on that basis: rewriting std.ts for the engine is packaging, not a fork of logic: same components, same answers, proven by parity.

**The guard** (`test/engine-modules.test.ts`, in every `pnpm test`) builds the engine as `build.ts` does (`scripts/isolate-options.ts`) and follows the entry's static imports:

- no body plan's module and not `aliases.ts` may give a byte to what the isolate compiles at its start, and each plan and retired name must stand in there by its name;
- built again with six more plans, each a module of 64 KB found nowhere else, the start must not hold their code, each must be one chunk's, and it may grow by no more than their stand-ins (15,366 bytes against 15,774 allowed);
- a plan that `std.ts` does not import alone is refused at build, by name.

Importing Fish into the entry directly fails the first with "fish.ts is compiled at the engine's start, in chunk-….js".

**Since:** a manifest is answered from descriptions made at build and loads no plan, and the start was measured to hold nothing that grows with the species ("2026-12-17: a manifest loads no plan; nothing at the start grows with the species", below).

## 2026-12-17: one picture, two runtimes

**The fork.** The same beat drew differently in Node, as the local host draws it, and in the engine's isolate under workerd, as the hosted service draws it: from b4 of the 23-beat story above, one path read `C662.56 359.69` in Node and `C662.81 360.05` in workerd. Hosting must never fork the core's logic, and a picture that differs between local and hosted is such a fork, whatever its cause.

**Reduced.** A Serpent with no props, alone, is enough: four of its scale polygons (fills `#7c794e`, `#7f7b4f`, `#7f7c4f`, `#807c50`) have the same vertices but one corner, `661.4 358.57` in Node and `662.14 359.67` in workerd. Logging every transcendental Math call of that render, 41,590 of them, in both runtimes: the first to differ is the 24th, `Math.sin(0.78616440550808)`, `0.7076483885452652` in Node (V8 14.6) and `0.7076483885452653` in workerd, one bit. Cosines and arctangents differ further on. A bit that small moves a corner 0.7 px, so further on some comparison or rounding turns on it. Not locale, key order, a cache's first value or an iteration count: the inputs to that call are the same bits in both.

**The mechanism.** Node and workerd each build their own V8 and compile its math functions their own way. Over 20,000 to 40,000 inputs each, on this Mac (arm64), the two disagree in the last bit for every transcendental function: `sin` 941 inputs, `cos` 978, `tan` 1,014, `asin` 1,512, `acos` 1,984, `atan` 796, `atan2` 5,362, `exp` 2,646, `expm1` 1,570, `log` 1,165, `log1p` 960, `log2` 95, `log10` 2,316, `cbrt` 3,262, `sinh` 5,387, `cosh` 3,759, `tanh` 2,580. `sqrt`, `hypot`, `pow` and `**` never differ here, but V8 on x86-64, where production's workerd runs, differs from Arm in `pow` too (#168's measurement, above). JavaScript's arithmetic, `+ - * /` and `sqrt`, is exact IEEE 754 in every engine: only the library functions may differ, and ECMAScript lets them.

**#168's `settle`** rounded numbers to a millionth before thresholds, depth ties and the SVG writer, so that a last bit lands on the same side of an edge. It held for the edges it was put on. This tie was elsewhere, and there are about 140 such thresholds not settled, as that entry says. Settling hides a difference where we look for it; it cannot remove one. It stays, since rounding before writing is right in any case, but the cause is now removed below it.

**The fix: the scene computes its transcendental functions itself.** `scene/src/libm.ts` ports fdlibm (Sun's, as FreeBSD's msun and V8's own `ieee754.cc` carry it) to JavaScript: `sin`, `cos`, `tan` with the Payne–Hanek reduction for large arguments, `asin`, `acos`, `atan`, `atan2`, `exp`, `expm1`, `log`, `log1p`, `log2` (FreeBSD's), `log10`, `cbrt`, `sinh`, `cosh`, `tanh` and `pow` (fdlibm's, with JavaScript's special cases, and integer powers exact or, for a negative power, the correctly rounded reciprocal, so that `10 ** -5` stays 0.00001). Written in IEEE arithmetic alone, it gives the same bits in every runtime on every processor.

- Every call in `scene/src`, 2,249 in 101 files, now calls `libm.<fn>`, and `a ** b` is `libm.pow(a, b)`, rewritten by a codemod over the TypeScript AST. `expr.ts`'s functions and its `^` are among them, so a model's formulas are deterministic too.
- A component's code gets the same functions: its `Math` is `componentMath()`, Math with these in place and `Math.random` refused, in the engine's isolate (`engine/entry.ts`), the viewer (`library.ts`) and the local loader (`host-local/src/loader.ts`, which passes it to the module as `Math`).
- Left native: `sqrt` and `hypot`, and Math outside drawing (search's idf, the viewer's zoom).
- A library component's own `**` and `**=` are lowered to the same `pow` when it is compiled, and as it loads if compiled before (the next section).

**Accuracy.** Against Python's `Decimal` at exact inputs, 4,000 samples each, every function is within one unit in the last place. Not correctly rounded (of 4,000), libm beside Node's Math: `pow` 374 and 4, `exp` 394 and 393, `log` 75 and 76, `log10` 150 and 147. Against Node's Math directly, every function is within one unit, `log10` and `tanh` within two of workerd's. Cost in Node, a call: `sin` 36 ns against 21, `cos` 31 against 24, `atan2` 31 against 17, `exp` 26 against 18, `log` 21 against 17, `pow` 87 against 26. Folding and drawing a beat of 23 forms (the body plans, a Helix and a Person in a Grid), the six fastest of eight runs, twice: 899–949 ms with libm, 834–883 ms with Math's functions put back, about 7% more. The full `pnpm test` took 316 s against 265 s on c813f46a, on a computer shared with other sessions.

**Tests.**

- `scene/test/libm.test.ts`: the reduction's tables against 2/π and π/2 computed with BigInt; every function within a unit of V8's own over 4,000 inputs across magnitudes; a golden digest of every function's output over those inputs, which CI's "Drawings on x86-64" job checks as the Arm jobs do, so any machine that gave other bits fails; exact answers where the answer is representable (`10 ** k`, `log10(10 ** k)`, `2 ** k` and `log2` over every exponent, cube roots of cubes, small integer powers); JavaScript's special values; and that a component's Math is these, with `random` refused.
- `mcp/test/parity.test.ts`, in every `pnpm test`: two beats, a Serpent and six other forms with a formula, checked and drawn in Node (`runCall`) and in the engine's isolate through wrangler's test harness running the harness Worker, compared byte for byte. With the native `sin`, `cos` and `atan2` put back in libm.ts, the Serpent beat fails with the very difference above ("the SVGs differ from byte 24081: … C662.56 359.69 … C662.81 360.05"); the same forms with the snake among them, laid out in a grid, did not, so the snake has a beat of its own.
- The same file fails any module of `scene/src` but libm.ts that calls one of these Math functions or uses `**`, by transforming each with esbuild with `Math.<fn>` defined to a marker and `**` lowered; a stray `Math.cos(x) + 2 ** x` in `ease.ts` fails it, naming both.

**The parity script's memory.** `scripts/parity.ts` over every story on disk passed `capped.ts`'s 6 GB before it finished. The script itself peaked at 0.8 GB; workerd grew. Sampling workerd's resident memory and its isolates through its inspector while parity ran: it started at 980 MB and one engine isolate, and reached 4.7 GB with 38, about 100 MB each (a heap committed of 10–108 MB, plus code and V8's per-isolate share). The harness names an engine isolate by a digest of the library versions it holds (`engine/isolates.ts`), one per story or library version, and workerd keeps every isolate a Worker Loader has made for as long as it runs. Running one story three times in one harness held steady (513, 564, 561 MB): nothing leaks within an isolate, they accumulate. Not the comparison: the script keeps only results.

**Its fix.** parity.ts now starts the harness itself, through wrangler's `createTestHarness`, and starts it again between stories once it has reached eight engine isolates (`Harness.isolates` counts the cached ones its calls reach). `--harness <url>` drives one already running, never restarted.

**The result.** On this computer, every story on disk, 43, in 3 minutes, peak 3.3 GB for the script and its workerd together: 238 beats; every check and every SVG byte-identical between Node and workerd; all 43 stories folded and read out the same both ways. Three PNGs were not byte-identical, from identical SVGs (6 px by 13 levels at most, `20261205-224404-b0ef` b3): the local host rasterized with resvg's native build and the service with its WebAssembly build. The next section makes them one.

## 2026-12-17: one rasterizer for what the model sees; a component's `**`

**A component's `**`.** The scene's own code computes powers with `libm.pow` (above), and so does a component's `Math.pow`, but a component's `a ** b` was left to the runtime: esbuild (local) and Sucrase (hosted) both keep the operator, and V8 on Arm and on x86-64 compute it to different last bits (#168's measurement). Two library versions on this computer use it (`SecantPlot`, `Spacetime`).

- **The lowering.** `lowerPowers` (`core/src/instrument.ts`) rewrites compiled code after either compiler, on acorn's tree and tokens, so it holds whichever wrote it: `a ** b` becomes `__vz_pow(a, b)`; `x **= b`, and `o.p **= b` or `o[k] **= b` where the object is a name, `this` or `super` and the key a name or literal, become `x = __vz_pow(x, b)`; any other member target becomes `__vz_powAssign(object, key, b)`, so the object and key are evaluated once, as the operator evaluates them. The helpers are in the "vizmode" module beside `__loop` (`libm.ts`'s `powOperator`, `powAssign`). `powOperator` coerces as the operator does (unary minus twice: `valueOf`, strings, -0 kept), and keeps BigInt powers exact, refusing a mixed or negative BigInt power with the operator's own errors. The one form it refuses, with words quoting it, is `**=` on a private field of an expression more than a name. Code with no `**` comes back as it was, so lowering is idempotent.
- **Where.** `compileLibrary` lowers every new version (`guardLoops(lowerPowers(code))`), on every host, so a viewer playing the story runs the lowered code too. Versions compiled before are lowered as they load, by the local loader (`host-local/src/loader.ts`) and as the engine isolate's modules are written (`mcp/src/modules.ts`), so a story stored before this draws the same both ways as well; data entries are left alone.
- **Tests.** `core/test/instrument.test.ts` runs every form of the operator both ways (literals, right associativity, parentheses, unary minus, names, members, a call's member evaluated once, `i++` in a key once, private fields and `super`, string and `valueOf` coercion, BigInt, `0 ** 0`, `NaN ** 0`, `1 ** Infinity`, `(-0) ** -1`, `**` in strings and comments) and compares the results; the lowered power is `libm.pow`'s where V8's differs (`(1049 / 997) ** 2.5`, `1.1355357841688323` in V8 and `…325` in the port); and the loop guard composes with it. `mcp/test/parity.test.ts` compiles a component using `**` and `**=` on that value with esbuild and, through the harness, with Sucrase, and checks and draws it in Node and in the engine isolate: the component refuses to draw unless both give the port's value, and the SVGs are compared byte for byte. With `lowerPowers` returning its input, it fails. Then the same component's code compiled before lowering is run both ways, and lowered as it loads.

**The PNGs.** Parity showed 3 of 238 frames whose PNGs differed from identical SVGs. Measured over every frame on disk, drawn in Node with both of resvg 2.6.2's builds and in workerd with its WebAssembly build:

- The WebAssembly build gives the same PNG bytes in Node as in workerd, all 238. The difference is between the builds, not the runtimes.
- Native and WebAssembly differ in the pixels of the same 3 frames (6, 6 and 1 pixels, by 7 to 13 levels) and nowhere else; where the pixels agree, so do the PNG bytes, so the encoders are alike.
- Not a version or a feature: both are 2.6.2, both given the same options, with text as outlines and no fonts. Reduced: one stroked path, `M448 504.93C378.67 384.84 309.33 264.76 240 144.67`, a straight side the scene writes as a cubic so that it can morph, at width 3.2. Its edge pixels differ, one every 25 rows, by one step of coverage. Its fill does not differ, and nor does the same segment written as a line (`L`). So it is the stroker's arithmetic on a degenerate cubic, which the native build on Arm and the WebAssembly build compute in different floating-point code (tiny-skia's SIMD paths against its scalar ones, most likely; the sources were not read).

**Which pictures depend on those pixels.** Every picture the session rasterizes goes to the model: a beat's frame and draft pictures, scene_frame, films and sheets (`Session#png`), and the hosted review agent judges the hosted ones. So by the rule, one rasterizer. Only a local video's frames are not seen by the model, and the service never draws a video (the person's browser makes it from the story's page), so there is no hosted picture for them to match.

**The fix.** The local host's rasterizer child (`host-local/src/rasterizer-child.ts`) draws every PNG with resvg's WebAssembly build, as the raster isolate does, and keeps the native build for a video's raw frames. A WebAssembly panic traps; the child then ends, as a native panic ends it, and the parent reports the picture in the same words, with `RuntimeError: unreachable` as the cause. WebAssembly memory only grows, so the parent replaces a child that holds more than 64 MB once it has nothing in hand, as the service replaces its isolate; frames and films of every story on disk took at most 24 MB. A child's end now fails only its own pictures. `parity.ts` rasterizes with the local host's rasterizer and requires PNGs byte for byte; its tolerance is gone. PLAN.md's rendering line says so.

**Cost.** Over the 238 frames on disk (1280×720), drawing and encoding a PNG: native 23.5 ms median (renderAsync, as the child did), WebAssembly 41.4 ms; drawing alone 3.9 ms against 8.5. Most of it is the PNG encoder. So a picture the model is given costs about 18 ms more, beside a beat's seconds. A video keeps native speed.

**Tests.** `mcp/test/parity.test.ts` rasterizes the reduced stroke and both beats with the local host's rasterizer and through the harness, PNGs compared byte for byte; the stroke differs with the native build. `host-local/test/rasterizer.test.ts`: the panic still costs only its picture and the next one draws, and a child grown past 64 MB by a 4,500-pixel square is replaced while a small picture's is kept.

**A stale build is named as one.** The parity test's hosted half runs the isolates `pnpm build` wrote to `dist/`, and its Node half runs the sources, so after a rebase with an old `dist/` it reported an SVG difference that was no difference in the code. It now first builds the three isolates it runs (engine, rasterizer, compiler) in memory, as `scripts/build.ts` builds them (`isolate-options.ts`'s `engineModules` and `isolateCode`, which `build.ts` now writes from, its output byte-identical to before), and fails unless `dist/` holds the same bytes: "dist/engine.modules.bin in packages/mcp is not what its sources build to now: it is stale, … run `pnpm build`". It checks rather than rebuilds, since other suites read `dist/` while it runs and must not see it rewritten under them. Cost: 195–205 ms warm, 652 ms on a first build in the process, for the engine; 17–29 ms for the other two. Changing one string in `libm.ts` without building fails it with that message. Its first run in the full `pnpm test` found the engine and the compiler stale when they were not: esbuild writes paths relative to its working directory into a bundle (a CommonJS module's key), and `pnpm test` runs from the repository's root while `pnpm build` runs in `packages/mcp`. `isolateOptions` now sets `absWorkingDir`, so the same sources build to the same bytes from anywhere; `dist/` came out byte-identical.

**The result.** `parity.ts` over every story on disk, 43 stories, 238 beats: every check, SVG and PNG byte-identical between the local and the hosted way, including the two stories whose components use `**`; peak 3.3 GB.

## 2026-12-17: a manifest loads no plan; nothing at the start grows with the species

**Species at the start: measured, nothing to move.** The cold-start entry above said a species adds a row to `species.ts`, which the start holds. Measured, it does not:

- **What the start holds of `species.ts`:** the engine's start takes 2,017 bytes of it, the functions that apply a species' build. That is the same for 135 species as for one.
- **Species themselves:** a species is a file in `scene/rigs/species/`. The catalog publishes each one to R2, and D1 indexes it. A job's asset table pins the species it uses, and the engine loads one only when it draws it (`catalog-load.ts`). No species file is an input to the engine's build.
- **What a new species adds to code:** rows of its plan's parts in `species.ts`'s `PLAN_PARTS` and `PLAN_SHOWS`, which nothing at run time reads, so no chunk holds them. The only other per-species data is NCBI groups in `taxa.ts`, which only the catalog's publish and the local host's index read (core's `catalog.ts` `entryOf`).
- **The Worker:** its bundle (`wrangler deploy --dry-run --outdir`) holds no taxon and no species row. The search runs over D1. The only species' names in it are words in the plans' descriptions ("a ragworm, a lugworm or a fan worm").

So the guard `test/engine-modules.test.ts` holds this rather than a move:

- no input to the engine's build is a species file, a figure, `taxa.ts` or `fma-classes.ts`;
- with 40 fake part rows grafted into `species.ts`, the start keeps the same bytes and holds none of them.

**A manifest loaded every plan.** `describeLibrary` reads each component's props to write its signature. That is code, so the engine loaded all 26 stand-ins' modules (21 plans and 5 retired names) before answering.

**The fix:**

- The build writes each stand-in's description as a manifest writes it, from the real component (core's new `describeComponent`, which `describeLibrary` uses), into one chunk of its own (`lazy-plans.ts`'s `vizmode:plan-descriptions`): 127 KB of JSON.
- A stand-in answers its description under `DESCRIBED` (scene's `component.ts`) once that chunk is loaded (`loadDescriptions`). `describeLibrary` takes it in place of describing from code.
- The engine loads the chunk before a manifest and no plan.
- The start gained 534 bytes, the loader of that chunk; the chunk is not at the start.
- If a description is missing, it is described from the code as before, which loads that plan.

**Measured** through the harness: seven new isolates each, one isolate per measurement. Both engines were built from this tree, the before one with the change reverted, and runs alternated before, after, before, after. The computer was loaded by other sessions, so the first calls vary widely. The figures are medians, the two runs' in brackets:

|                              | before     | after      |
| ---------------------------- | ---------- | ---------- |
| a manifest, after the ping   | 120–152 ms | 36–44 ms   |
| a second manifest            | 42–46 ms   | 16–19 ms   |
| first call (ping)            | 168–232 ms | 129–136 ms |
| first readout drawing a Box  | 90–111 ms  | 80–95 ms   |
| first readout drawing a Fish | 143–161 ms | 130–137 ms |

- **The manifest** is the change: it no longer compiles the plans, and a second manifest no longer writes 26 signatures from zod schemas.
- **The first call and the first readouts** should not change, since the start differs by 534 bytes. Their medians fell, but that is within this load's spread. Measured earlier on a quiet computer, the ping took 89–110 ms and the Fish readout 76–83.

**Tests:**

- `mcp/test/parity.test.ts`: a manifest on a new isolate equals Node's `describeLibrary` of the standard library. The isolate then reports no plan loaded (`ping` now says which have), and after it draws a Fish, only Fish.
- `engine-modules.test.ts`: the descriptions are in one chunk, not at the start, with every plan and retired name.
- `scene/test/lazy.test.ts`: a stand-in's description is there once loaded, asks nothing of its code and notes no miss.

## 2026-12-16: the captions popover that never opened, two causes

`narration.e2e.ts` failed three times (E2E runs 49210703266, 49478757423, 49533157181) waiting for the captions popover inside the player's frame. Each call log holds a single line, "waiting for … dialog … to be visible", with no "N ×" count and no "detached": the popover never showed. The screenshots each run uploaded tell where. Runs 1 and 2 stopped in "fully narrated", in WebKit at a desktop's width (light, then dark), right after the owner's Download sheet closed. Run 3 stopped in "visitors", in Chromium at a desktop's width, its very first press. These are two mechanisms.

**WebKit, after the Download sheet: the sheet's late hand-back took the focus off the captions button.** The test presses Escape, waits for the sheet to be detached, then presses the captions button from the keyboard (`press.ts`: Playwright focuses the button, then sends Enter). The sheet hands the focus back to the player, but Radix does that in a `setTimeout(0)` after the sheet has gone (FocusScope's unmount), and `backToPlayer` focused the frame unconditionally. The probe (branch `captions-probe`, 4 runs on GitHub's runner, 3 busy processes of load) measured each step:

- _What a page focusing its frame does to a control focused inside it_ (deterministic, both engines): with the captions button focused in the frame and the page's own focus elsewhere, `iframe.focus()` from the page left the frame with no focused element (`activeElement` went from the button to the body), and the Enter that followed opened nothing, in WebKit and in Chromium. With the frame already focused on the page's side, `focus()` changes nothing. Guarded (skipped when the page's `activeElement` is already the frame, as it is whenever the focus is inside the player), the popover opened in both engines every time.
- _The order in the real sequence_ (a WebKit round, recorded): the sheet was detached at t, the hand-back's `iframe.focus()` ran at t+1 ms, Playwright's focus reached the button at t+17 ms and Enter at t+29 ms. So the hand-back runs one task after the detach the test waits for, and only a 16 ms margin keeps it ahead of the press. A delay of the size seen on the runner (a 0 ms timer 78 ms late, in the entry on the share sheet closed by its own press's blur) puts it between the focus and the Enter, which is this failure. 40 natural rounds under load (20 per engine) didn't catch it.

This is the product's defect, not only the test's. The same late hand-back follows any close that a press in the player makes, which is how a sheet is closed by a press there (share-asked.ts). It takes the focus off the control the person just pressed, and a keyboard user's next key reaches nothing. **The fix** (`backToPlayer`): the focus goes back into the player unless it is there already. `share-asked.test.ts` reproduces the order under Node, with a stand-in page: the sheet gone, a press putting the focus in the player, then the hand-back. Before the fix the frame was focused again and the test fails. Now it is left alone.

**Chromium, a visitor's first press: pressed the moment the frame began taking presses.** "visitors" waited only for the player's bar (`.transport`) inside the frame, then clicked captions. The failed test took 30.86 s, 0.86 s of it before the 30 s wait, so the press came almost at once. Until the frame's page has loaded, the poster's own button lies over the frame (StoryPlayer's `.player-press`), and the frame takes no pointer (`pointer-events: none`). The bar can be there before that, so Playwright's click finds the poster's button in the way and tries again until the frame takes presses, then presses at once. The probe measured that moment: with the frame's `framed`/`loaded` classes taken off and put back, a click sent as soon as they were back was lost in Chromium 14 times of 15. Playwright reported each as a success, because its check in the frame saw no event and counted that as done (press.ts notes the same). 300 ms later, 5 of 5 opened. In WebKit, 20 of 20 opened. A frame at opacity 0 or 0.0005, held there, took every click, so opacity isn't the cause; the moment of the change is. 75 natural visitor loads in Chromium (each a fresh story in the last 25) all opened, since the click usually comes later than that moment.

The test pressed a control no one can see yet: until the player has drawn, the frame sits at opacity 0.01 over its poster. **The test's fix:** it presses once the player shows, `.player.loaded` and the frame's fade ended, as the owner's `storyPage` already waits for `.player.loaded`.

**The same moment, for a person: a press the frame misses comes to the page, which now holds it.** A press on the poster just as the frame's page loads can be lost the same way, and a person meets that: they press Play and nothing starts. The probe reproduced it as a person would: the frame's page held back until the poster's button showed, then let through, and a click at the player's middle the moment the button gave way (Chromium, three busy processes of load, run 49877709035). As shipped, 2 of 15 clicks never reached the frame; with the frame taking pointers throughout (no `pointer-events` change at load), 2 of 15 too; with a cover kept over it for two of the page's frames after the button went, 0 of 15. Each lost click's record says where it went. The page itself got it, on the frame (`pointerdown`, `mousedown` and `click`, their target the `iframe`), and the frame got nothing. In all four, the frame's bar was not yet in its page; it came 28 to 185 ms after the click. So Chromium gives a press on a cross-origin frame that has only just begun to draw to the page around it.

That decides the fix. The page can't tell when the frame takes presses, but it can tell when the frame missed one, because then the page gets it, on the frame. **The fix** (StoryPlayer, and the embed page's player, which hands over the same way): a press on the frame that comes to the page is held as Play until the player has drawn, as a press on the poster is (`press`, relay.ts's `pressed`). A press the frame took never comes to the page, since a cross-origin frame's events stay in its own page. Holding one the frame missed costs only its sound: the page's press is not the frame's own gesture, so the story asks for sound with its Play, as after a press on the poster. A press meant for one of the bar's controls in that moment plays the story instead, as one on the poster would. The poster's button still gives way at load, so the bar's controls work while the story opens (interface.e2e's "while the story loads, captions open from the bar"), and a press then still carries the frame's own gesture.

The probe after the fix (run 49884866238, 40 rounds each, the same load, whether the story started told by its Pause showing). With the page's hearing of a press on the frame blocked, as before the fix: the frame missed 8 of 40, and those 8 never started the story. As fixed: the frame missed 6 of 40, the page held each of the 6, and all 40 started. (A first run of it, 49882383766, counted the Play on the story's resting cover as a start, so its "0 of 40" says nothing; only its count of presses the frame missed, 3 and 2 of 40, stands.) The two lost presses whose records were printed went to the page on the frame, as before, and the frame's bar came after them.

**The same pattern elsewhere in the suite.** Three more places pressed in the frame as it began taking presses:

- `story-share.ts`'s `openStoryShare` pressed the player's Share as soon as it was there, and pressed again if the page never heard the press. That retry came in after a press there once "never opened the sheet, cause unseen" (the entry of 2026-12-09); this is a likely cause. It now waits for the player to show (`playerShown`), presses once, and fails saying whether the page heard it.
- interface.e2e's "while the story loads, captions open from the bar" presses captions as soon as the frame's page has loaded and the button is in it. It now waits until the frame has drawn the button (two of its animation frames), since a missed press would now play the story rather than open the popover.
- interface.e2e's press on the frame before the story has come (`pressBeforeLoad`, `frame`) presses the player as soon as its page has loaded. It is left as it is: a press the frame misses there is held by the page, which is what the test asserts.

**Verified:** the probe rounds above. `share-asked.test.ts` fails before the fix and passes after. The browser lane ran on the fix four times, on GitHub's runner: the mcp job passed in all four (49764193660, 49764204432, 49819166971, 49819174118). host-local and auth passed in the one full run (49764193660). In 49819166971, auth passed and host-local got no runner. After the fix for a missed press, the mcp job passed again (49884999381). Five runs can't prove a failure seen three times in some dozens of runs is gone. What carries the weight is the mechanism, each step measured above.

## 2026-12-16: a press on the poster in WebKit, and no Play for sound after it

`interface.e2e.ts`, "a press on Play before the player has loaded is held, said, and played with its narration", failed once, in run 49765527164, attempt 2. It failed in its last case: WebKit, Enter on the page's poster before the player's own page has loaded (`pressBeforeLoad`, `poster`, `sounds: false`). The page said "Starting the story…", the player drew (`.player.loaded`), and then the Play that asks for sound (`.start`) never appeared in 30 s. The call log holds only "waiting for locator('.start')": it was never there.

**Not the captions popover's causes** (the entry above). No page sheet was open, so no late hand-back of the focus. The press was the page's own, from the keyboard on its poster button, so nothing was clicked in the frame.

**What should happen, measured** (branch `captions-probe`, 30 rounds of this press in WebKit on GitHub's runner, three busy processes of load, the story's narration a decodable WAV; 0 of 30 failed). A round runs like this:

1. Enter on the poster.
2. The frame's page arrives about 0.7 s later, and its bar 0.9 s after that.
3. The audio context is made suspended. The Play over the poster shows, and the held press starts the story (Pause).
4. 0.5 s later the first line's source starts, on a context that still won't run.
5. After the one-second wait for a resume that never comes (audio.ts's RESUME_WAIT), the story locks: the button reads Play, and the Play for sound shows 0.3 s later (viewer.ts's SOUND_GRACE).

**What can leave no Play for sound for 30 s**, from the code:

- the audio context ran after all: the story plays with sound, which is right, and the test's expectation of WebKit is wrong;
- the first chapter is held before it starts, waiting for its narration to arrive and decode (playback.ts's `#awaitNarration`). It shows Pause, and nothing moves;
- the narration fails to load or decode: by design the story plays silent with captions and reaches its end without asking for sound. The probe met this first. The stack's test voice stores a line's text as its "audio", which WebKit can't decode, so with it no round ever showed the Play.

The run's record can't tell these apart, so which of them happened is not known. Playing with sound and being stuck look the same to that test. It now says which, if it fails again: in place of a bare timeout, it gives the player's state twice, a second apart. The state is the play button, the Play over the scene, the status, the place on the timeline, the narration sources started, and each audio context's state. No wait is longer and nothing is retried.

## 2026-12-16: the series page's More menu, and keys pressed faster than its focus moves

`series-owner.e2e.ts`, "the series' page: … reorder …", failed once (E2E run 49895713897, attempt 1, branch `fix-captions-popover`): after Enter on Lesson four's More and then ArrowDown twice, the focus was on "Remove from series…", where the test accepted only "Move down" or "Move to the bottom". It is the only failure of this test in the failed logs of the E2E and nightly runs since 2026-12-08: 102 failed attempts searched, 57 of them with a log (the rest had no job that ran). The three tests after it in the file failed too, each after 30 s.

**What the menu does** (Radix's DropdownMenu, `@vizmode/ui`'s `Menu`; read in `@radix-ui/react-menu` 2.2.4 and `react-roving-focus` 1.2.4). Lesson four is at the top, so its menu is Move up (disabled), Move down, Move to the top (disabled), Move to the bottom, then Remove from series…. Enter on the trigger opens the menu and, since the last input was a key, puts the focus on the first item that can be taken: Move down. An arrow on an item moves the focus in a task after the key (`setTimeout(() => focusFirst(…))`), counting from the item the key was pressed on, and skips disabled items. So a person who presses Enter, ArrowDown, ArrowDown lands on Remove from series…, as the failed run did. That is the menu button pattern, and right.

**Measured** (probe branch `series-reorder-probe`, run 49909788445, the mcp job on GitHub's runner, a capture-phase log of keys, pointer moves and focus in the page):

- At the test's pace, 40 rounds: the menu opened on Move down every time. Playwright's two ArrowDowns reached the page about 1 ms apart, both on Move down, before the first one's focus move ran (in one round it ran 51 ms after the second key). Both moves started from Move down, so the focus settled on Move to the bottom. The test read the focus at once: Move down in 39 rounds, Move to the bottom in 1. No pointer moved, so the menu always knew the keyboard was in use.
- At a person's pace, 250 ms between keys, 8 rounds: Move down, then Move to the bottom, then Remove from series…, every time. Each focus move landed within a millisecond of its key.

So the test passed only while its second key outran the first key's focus move. In the failed run the first move landed before the second key, as it does for a person, and the second took the focus on to Remove. The product did what a person meets. The test's expectation was wrong; it read a race. Its "Move down" passes were the menu still between keys.

**The fix is the test's.** It asserts what a person sees: Enter opens on Move down, and each arrow's focus is awaited before the next key (Move to the bottom, Remove from series…, then ArrowUp twice back to Move down). It then presses Enter on Move down, where it used to click it, so the keyboard path is the keyboard's throughout. The probe ran these steps 20 times in a row, and they passed all 20.

**Why three more failed.** The file's five tests are one story: each continues from the state the one before left. Edit details picks "2. Lesson three" as the cover, which assumes the reorder and Lesson two taken out. "each state" adds Lesson two to a series from its row, which assumes it was taken out. Delete expects the link Edit details made. A failed step leaves another state, so each later test waited 30 s for something that state doesn't have. Making each independent would mean building the series' state (order, link, review, publication) again through the service before each test. That would duplicate what the earlier steps check on the page, and the story is what the file tests. So the dependency is made explicit instead. An `afterEach` keeps the name of the first test that failed, and each later test skips, saying `continues from "<name>", which failed`. One failure now reads as one, and the run is still red.

**Not reproduced in a Node test:** nothing in VizMode's code changed. The order of events is Radix's focus handling against Playwright's pace, and only a browser has both. The probe above is the reproduction.

**Verified:** the browser lane on the fix (run 49910910512). In attempt 1 the mcp job ran all five series tests and passed them. It failed on another test, narration.e2e's "fully narrated", where the phone's captions sheet stayed open after Escape. That test isn't this fix's and wasn't looked into here. auth and host-local got no runner. Attempt 2 passed all three jobs.

## 2026-12-16: the phone's captions sheet that Escape didn't close

`narration.e2e.ts`, "fully narrated", failed once, in run 49910910512, attempt 1, on a branch based on main at 1442573c. It ran in Chromium, at a phone's width, in dark. The owner's Download sheet was closed by Escape, then the captions button tapped, and the page opened its own captions sheet. A second Escape left that sheet open: the wait for it to go saw it, open, 62 times in 30 s. The screenshot taken just before the Escape shows the sheet with no focus ring on its Close button. The same picture of the passing light setting shows one. No earlier run failed this way: this was the only such failure in the latest attempts of the last 60 failed E2E runs, the earlier attempts of the last 20 rerun, and the failed nightlies.

**The focus that the tap moved into the player arrived after the sheet had taken it.** A probe (branch `escape-probe`, run 49926120070, Chromium at a phone's width, three busy processes of load) ran the test's steps 40 times: Share, Download, Escape, the captions button, then Escape. 8 of the 40 sheets stayed open. In each of the 8, just before the Escape, the page's focused element was the player's frame, and inside the frame the captions button had the focus. In each of the 32 that closed, the sheet's Close had the focus and the frame had none. A stuck round's record gives the order:

1. The tap's `mousedown` focused the captions button in the frame (t).
2. Its click asked the page for the sheet, and the sheet's focus scope focused its Close, the page still having the focus (t+9 ms).
3. Only then did the page's window blur, the browser having settled the frame's focus (t+12 ms).

The page hears focus going into a cross-origin frame only as a `focusout` from its control, with nowhere named for the focus to go, and then its window's blur. A focus trap ignores both, because it can't tell them from the focus leaving for another window. So the frame kept the focus, behind a modal sheet. Every key went to the player behind the sheet: Escape reached the player's captions button, not the sheet, which stayed open. Anyone with a keyboard and a window narrow enough for the sheet (640 px) meets this, so it is the product's defect. It isn't the captions fix's: the iframe click forwarding runs only on a finished story's page, and no `iframe.focus()` ran in the stuck rounds.

**The fix** (share-asked.ts's `keepInSheet`, `onBlurFrom`): when the window blurs while a sheet the player opened is open, the page takes the control the focus last left in the page. Once the browser has settled where the focus went, if it went into the player from a control in a sheet, the page puts it back on that control.

- The captions sheet does this for every blur while it is open. It lies over the player, scrim and all, so no press there can have moved the focus.
- The Share sheet does it only for the blur of the press that opened it (PlayerSheet's `left` now says so). A later press in the player still closes it, as before.

The first try read the focused control as the window blurred. It still left 5 of 40 sheets open in the same probe (run 49927923968). By the time of the blur, Chromium had already moved the page's own focus from the sheet's Close to the frame, with a `focusout` from the Close just before. So the control the focus left is taken from that `focusout`. `share-asked.test.ts` gives the page's focus in that order. Its test of the focus coming back fails with the first try and passes now. Its other tests check that a focus that went elsewhere stays there, and the Share sheet's choice.

**Verified:** the same probe after the fix (run 49932475000, 40 rounds, the same load): 0 of 40 sheets stayed open, and before each Escape the sheet's Close had the focus. It stuck 8 of 40 times before the fix, and 5 of 40 with the first try, so 0 of 40 would be unlikely by chance if the defect remained. This doesn't prove the narration test's failure, seen once, is gone; the mechanism, measured step by step, carries the weight.

## 2026-12-17: two Worker tests whose explainers the clean-up took first

The full `pnpm test` on 2026-12-16 failed two Worker tests that pass alone:

- `census.test.ts`, "a draft never shown leaves the counts when the clean-up deletes it";
- `exports.test.ts`, "are deleted once idle long enough, through the story's own deletion".

Both failed with the same message, "no explainer of yours is named 20261216-…", from the tool call right after the test had made an explainer. In census it was the first beat of a newly connected client, whose explainer the connection made. In exports it was the draft into the explainer `scene_new` had just made.

**Cause: a real clock racing a one-second deadline.** Both suites ran the studio's clean-up with `VIZMODE_EMPTY_IDLE_MS` at 1000 (a second's idleness in place of a day's), and with drafts kept for 15 and 6 seconds in place of thirty days. The clean-up discards an explainer nothing was made in once it has lain idle that long, by the wall clock (studio-ops.ts's `sweep`, story-ops.ts's `emptiness`). Each test made such an explainer and then, in its next call, made something in it. On a loaded computer more than a second can pass between the two calls, and then the clean-up has already taken the explainer. That is the product's behavior, and right: a call naming an explainer gone that way is told to start anew, and loses nothing. The census suite had met the same race once already, with its draft time, which was raised from three seconds to fifteen. A longer wait only moves the race.

**Reproduced on this computer.** The old census and exports test files ran beside the new code, which still honors the short idle times, with every core kept busy by a spinning process. The two files alone passed 3 times of 3. Run with the whole mcp test directory, as the full suite runs them, the old census test failed in 1 of 3 runs. This time it failed the other way round: the draft was still counted when the test's 60 s wait for its deletion ran out, the clean-up's pace on the wall clock no longer matching what the test expected of it.

**The fix: the clean-up's clock is one the tests move.** StudioDomain gains `setSweepClock(at)`, the same kind of seam as the review's and the limits' clocks (2026-12-15). It is for the tests alone, reached through the harness's bindings, and refuses without the network guard (`VIZMODE_NO_NETWORK`). The clean-up counts idle time as of that clock, its studio's and its stories' alike (`sweep(access, now)`, `discardIfEmpty(…, now)`), and setting it has the clean-up look at once. The three suites now keep the real idle times, a day and thirty days. Nothing a test makes can go before the test is ready. Once it is ready, the test moves the person's clock past the idle time and waits for what the clean-up does:

- the empty explainers, a day and a minute on;
- the never-shown drafts, thirty days and a minute on, while the empties suite checks a draft is still kept a day on.

No wait is longer and nothing is retried.

**Verified:** the three suites pass alone. Under the same load, run with the whole mcp test directory, the three tests passed in each of 3 runs. In those runs two other tests failed, which these changes don't touch. In one run of the old files, account.test.ts and billing.test.ts timed out starting their engines and SDK calls; in one run of the new, view-limit.test.ts's "more view reads than MCP_LIMIT allows in a minute…" failed with `fetch failed`. Both are this artificial load's, and not looked into here.

## 2026-12-16: resvg's memory

Scratch scripts that rendered thousands of frames in one process grew to about 100 GB each, four at once, and another reached 396 GB; each time the computer went down. One loop reproduces it: the same 85 KB SVG, a frame 800 × 450, drawn 300 times with `new Resvg(svg, { fitTo: { mode: "width", value: 800 } }).render()`, its `.pixels` read, `global.gc()` called every 30 renders. The process grew from 222 MB to 1,159 MB, 3.1 MB a render. The V8 heap stayed at 4 MB, and `external` and `arrayBuffers` stayed flat, so the memory is native and V8 is not told of it. Every run below went under the memory cap (`capped.ts`, below), one at a time, at 4 GB or less.

**The mechanism: not a leak, but frees that wait for the event loop.** resvg-js 2.6.2 is a napi-rs addon. Its `Resvg` (the parsed tree) and `RenderedImage` (the pixmap) give their memory back only in their finalizers, and neither has a `free()` or a dispose. Node runs a Node-API addon's finalizers from the event loop, not during garbage collection. A loop that draws without letting the event loop turn keeps every picture it has drawn until it ends, whatever `gc()` does. Yield once a render and the same loop holds flat.

Synchronous loops, 300 renders of the 800 × 450 frame, RSS before and after:

| variant                                                   | start  | end      | each render                      |
| --------------------------------------------------------- | ------ | -------- | -------------------------------- |
| `new Resvg()` only, system fonts loaded (resvg's default) | 222 MB | 230 MB   | none; 125 ms each, loading fonts |
| render, `.pixels`, system fonts                           | 222 MB | 1,159 MB | 3.1 MB                           |
| render, `.pixels`, `loadSystemFonts: false` (VizMode's)   | 20 MB  | 946 MB   | 3.1 MB; 2.6 ms each              |
| render, nothing read                                      | 20 MB  | 624 MB   | 2.0 MB                           |
| render, `.asPng()`                                        | 20 MB  | 537 MB   | 1.7 MB                           |
| one `Resvg` reused, render, `.pixels`                     | 20 MB  | 923 MB   | 3.0 MB                           |
| one `Resvg` reused, render, nothing read                  | 20 MB  | 472 MB   | 1.5 MB, the pixmap (1.44 MB)     |
| render, `.pixels`, 400 wide                               | 18 MB  | 268 MB   | 0.83 MB                          |
| render, `.pixels`, 1600 wide                              | 28 MB  | 3,360 MB | 11.1 MB                          |

What is held is the pixels: the pixmap, plus the copy `.pixels` makes, about twice the picture's bytes, whatever the SVG. It does not plateau: 1,000 renders 400 wide reached 434 MB at 500 and 850 MB at 1,000.

The same loops with `await new Promise(setImmediate)` after each render:

| variant                                                              | RSS                        |
| -------------------------------------------------------------------- | -------------------------- |
| render, `.pixels`, `gc()` every 30                                   | 142 MB at 150 and at 300   |
| one `Resvg` reused, `.pixels`                                        | 139 MB at 150 and at 300   |
| render, `.asPng()`                                                   | 77 MB at 150 and at 300    |
| render, `.pixels`, no `gc()`, 3,000 renders                          | 174 MB from 300 to 3,000   |
| render, `.pixels`, 1600 wide, no `gc()`, 1,000 renders               | 180 MB, flat               |
| `await renderAsync()`, no yield of its own, no `gc()`, 1,000 renders | 201 MB at 500 and at 1,000 |

V8 collects the wrappers on its own: the pixel buffers report their bytes. `renderAsync` draws on libuv's thread pool and answers in a later turn of the loop, so a loop of it, one at a time, needs no yield of its own.

**The alternatives measured.**

- **resvg-wasm 2.6.2**, already the hosted Worker's, initialized once in Node: drawn synchronously without `free()`, 52 MB to 585 MB over 300, since wasm-bindgen's finalizers wait for the event loop too. With `free()` on both the `Resvg` and the image, 52 MB to 154 MB, its linear memory grown to the largest picture and kept. With a yield and no `free()`, 222 MB. It draws in 5.4 ms where the native build takes 2.6 ms.
- **A newer resvg-js:** `latest` is still 2.6.2; `next` is 2.7.0-alpha.2 (January 2026). It behaves the same: synchronously 19 MB to 871 MB over 300, with a yield 81 MB, flat. Its API has no `free()` either. An alpha that changes nothing here is not taken.

**The local rasterizer child** (`ResvgRasterizer`, reused across a session) was never unbounded: each picture arrives as an IPC message, and between messages the loop turns. What it held grew with the pictures in flight. Node hands over the messages that arrive together in one turn, and the child drew each straight away, synchronously, so a burst held every picture until it ended; and drawing is faster than the parent reads 8 MB answers, so the answers queued in the child as well. Child RSS, the 85 KB SVG drawn as raw pixels:

| child                                                                   | 1600 wide, one at a time | 1600 wide, bursts of 50   | 1920 wide, bursts of 30, 120 frames |
| ----------------------------------------------------------------------- | ------------------------ | ------------------------- | ----------------------------------- |
| synchronous, as it was                                                  | 188 MB                   | 543 MB, flat over 3,000   | 545 MB, 12.4 s                      |
| `renderAsync` for each message as it came                               | 233 MB                   | 762 MB, 887 MB over 2,000 |                                     |
| one at a time, synchronous, `setImmediate` before each                  | 189 MB                   | 496 MB                    |                                     |
| one at a time, `renderAsync`                                            | 233 MB                   | 264 MB, 267 MB over 3,000 | 506 MB, 10.1 s                      |
| one at a time, `renderAsync`, each answer sent before the next is drawn |                          |                           | 293 MB, 11.1 s                      |

The last is the child now (`rasterizer-child.ts`): it holds about one picture, however many are asked for at once. One at a time, 120 frames 1920 wide took 17.3 s against 20.5 s as it was: 8 MB through the IPC channel is most of a frame's cost, and nothing waits on it longer than before.

**The rule, from the mechanism:** in Node, VizMode draws with resvg-js's `renderAsync`, one picture at a time, never with a synchronous `Resvg` in a loop. Each picture's memory is then given back before the next one is drawn, and nothing has to remember to yield. With the WebAssembly build, both the `Resvg` and its image are freed explicitly. This removes the cause, so no process needs retiring by its RSS or its count of renders. oxlint holds the rule (`no-restricted-imports` on `Resvg` from `@resvg/resvg-js`) in every package's `src` and `scripts`. Tests are exempt: each draws a few pictures fixed by its source, never a loop over data.

**Every path that rasterizes:**

- **The local host:** `rasterizer-child.ts` is the only place it draws. Core draws only through the host's `Rasterizer` (`session.ts`; `review.ts` through host-local's `review.ts`), and the video export's frame loop (host-local `video.ts`) through `RasterizerPool`'s children; both are this child. Core and scene never rasterize themselves: scene writes the SVG and its PNG encoder (`png.ts`, `raster.ts`) works on pixels it is given.
- **The hosted Worker:** resvg-wasm, already freeing both in the rasterizer isolate (`raster/entry.ts`) and recycling it past 64 MB of linear memory (`engine/isolates.ts`). The card isolate (`card/entry.ts`) freed the image but left the tree to its finalizer; it now frees both. The harness (`harness.ts`) only routes to those isolates.
- **Scripts:** `scene/scripts/illustration.ts` (the label images `anatomy.ts`, `body.ts` and `skeleton.ts` draw figures from, now async down the chain), `callouts-corpus.ts`, and mcp's `brand.ts`, `cards.ts`, `parity.ts` and `review-eval.ts` use `renderAsync`; `card-measure.ts` frees both in its wasm loop.

**The test:** `rasterizer.test.ts` asks one `ResvgRasterizer` for 120 frames of a 1080p picture, 8 MB of pixels each, 30 at a time. After each burst it asserts the child's RSS is under 400 MB. The child as it was failed after the first burst, at 781 MB; now it peaks at 271 MB.

**The cap.** The scratch watchdog these runs went under watched its command's process group, and pnpm starts a script in a group of its own, so a run through pnpm escaped it. `packages/host-local/test/capped.ts` finds the command's processes by parent pid, every tenth of a second, and kills them all once their RSS together passes the cap. `capped.test.ts` checks exactly that case: a hog that its parent starts in a process group and session of its own is counted and killed. Long render loops, benches and scripts that draw many pictures run under it (CLAUDE.md). It cannot follow a process whose parent exits first, since that one is reparented to launchd.

## 2026-12-17: a view that waited for sound that never came

`app.e2e.ts`, "a story's component reaches neither the host nor the server through the view", failed in run 50201710060, the first test in a newly launched Chromium. `untilDrawn` gave up after 120 s, with the view ready, its button on Play, the Play over the scene, `0:00 of 0:01`, and no tool call unanswered.

**Known, from the code.** The Play over the scene, with no note beside it, shows in two states of `transport.ts`: "blocked", waiting for sound, or "paused" and held, a turn that came after the user's intent became Pause. Held needs a pause shared by another view, or the page hidden while the view waited with nothing to play. This session had one view, opened after its beat, and nothing pressed or hid it, so it was blocked. A blocked view starts the moment its context runs (`statechange`), so in those 120 s the context never ran. The view asked it to resume at least three times (as it opened, as the Play was due, and 0.3 s later), not once.

**Inferred, not known:** why it didn't run. The runner's audio output not starting fits, but the record held nothing of the audio. A failure now says each audio context's state and its clock (`shownBy`'s `audio`), read from the contexts themselves.

**The product's part** is in notebooks/viewer.md, "a story whose sound never starts plays in silence": with no voice, as here, a press of Play would not have moved the picture either.

**The test's part.** It tests the sandbox, and relied on the view starting by itself. It now plays a view that waits on Play (`played`). The tests whose subject is the start still press nothing: "the scene_show view plays its reply's turn…", "a key in the reply's view…", and "each reply is one view that plays its own turns in order…". On a runner whose audio never starts they will fail, saying `suspended`.

**Two other failures that don't share the cause**, from their code; neither run's log says more than its assertion:

- "a key in the reply's view sounds its note, never pausing…" (run 50095661992: "the turn plays on"). The test had already seen Pause, which a view with no press shows only once its context runs. By the assertion the button was no longer Pause. Most likely the one line, a sentence long, had ended while a slow runner clicked and read (the test took 19 s), and the button said Replay; a pause by the click, which it tests for, would have looked the same.
- "framed as the site frames it…" (run 50180632531: no `.caption` in 2 s). The playhead had reached 0:01 with a source started, so the context ran. The test then mutes, opens the captions popover, reads it and closes it, and only then looks for the caption of a line with under two seconds left. The player is pinned to that one turn, so once the line is over no other caption comes. That is a race with the test's own pace.

**The races, and the same shape elsewhere.** Each test did something while a turn played, then asserted that it still played or was still captioned, so it passed only while the machine got through the steps before a sentence ended. No wait was made longer and nothing is retried; the state each needs now holds by construction, in one of two ways:

- **The turn outlasts the test** (`e2e/outlast.ts`): its line is said over and over for longer than the runner lets a test run (300 s, `--test-timeout`). Many lines, not one long one, so each caption is as it would be. A test that needs the turn's end goes near it itself, on the scrubber, and the turn plays to its end from there; had the test's step paused it, it would rest there and the test would fail.
- **Its end is read once the view shows it** (`endOfOutlasting`): the server hears "play b1" before the view has drawn its scrubber again, so a length read on that word could be the story's without the turn, or 0. Main's run 50219195174 failed so: the view went on from 1.42 s to 1.45 s, as it should, and the test had the turn, 300 s long, end before 3 s.
- **What was captioned is kept** (export.e2e.ts's `keepCaptions`): where the test asks which lines were captioned, the page records them as they show, and the test reads the record.

In `app.e2e.ts`, by a turn that outlasts the test:

- "a key in the reply's view…": the button must say Pause once the key has been heard everywhere, and the log must hold no pause and no end. Play now means the key paused it, and Replay that the turn ended, which it can't.
- "a caption's footnote mark…": the mark was tapped in a caption some six seconds long. A second, short turn now ends the story.
- "each reply is one view that plays its own turns in order…": the first reply's last turn had to be playing still when the second view had opened, been photographed and begun to wait.
- "turns go on within a view…" (both servers): b2 had to come during b1.
- "a pause in one view holds the next view…" (both servers): the pause had to come before b1's end.

In `export.e2e.ts`:

- "framed as the site frames it…": a long turn, and the record, which now says no caption showed at any moment while they were off, not only at one look.
- "played by a click with no audio output to start…": a long story; heard again, it must caption nothing for longer than one line.
- "a footnote mark, the closing card…": a long turn, then a short one.
- "a touch on the scrubber that ends where it began…": a long story, as the second tap had to come before the turn's end to pause it.
- "plays whole from disk…" and "muted, a play started with no gesture…": the record, in order.

## 2026-12-19: the drawings outgrew one runner

**What happened.** Main's run 50547204133 (02a4fce4, three changelog entries) had every test share pass and was not deployed. "Drawings on x86-64" was cancelled at 15 minutes, its limit. GitHub calls a job that runs out of time _cancelled_, not _failed_, so the run reads as if someone had stopped it. The same commit had passed on its branch in 10 minutes.

**Why.** The job ran all of the scene package's tests on one runner, and every drawing added makes it longer. Its last nine runs took 9 to 15 minutes, and the same commit took 10 on one runner and over 15 on another. A longer limit would have put off the next time, and left main's deploy waiting on its slowest job.

**The fix: three shares,** split by `test-shard.ts` as the unit tests are, with `--package=scene`.

**The table was stale too.** It dated from 2026-12-10 and named no scene test, so the cell's tests, 236 s, counted as half a second. Share 6 had 810 s of tests and share 1 had 296.

**Measured again,** from the logs of run 50542718716 and not by a probe: the time of every test and suite at the top of a file, added up by the file that has its name. All but 18 s of 2,861 found its file. These are times with other files beside them, as the shares run them, where the old table's were of each file alone.

- 472 files, 2,842 s in all; 170 of them take 2 s or more.
- The slowest: scene `cell.test.ts` 236 s, host-local `story-edits.test.ts` 134 s, scene `species.test.ts` 125 s, host-local `cli.test.ts` 111 s.
- Six shares now have 490 s of tests each, and the drawings' three have 438 s.

`cell.test.ts` is now the floor: no split of files makes a share shorter than its slowest file.

## 2026-12-19: the cells' labels in five files

**Why it was slow.** `scene/test/cell.test.ts` took 236 s on CI, 219 of them one test: every label of a cell ends on its own part, at rest and at each step of a division or a signal. Its 54 cases each draw a cell, then draw it again with a label for every part it shows, and check where each leader ends. A profile of the test put about 92% of its time in `Callouts`' layout, finding each leader a way clear of the others and of the parts it crosses (`clearLeaders`, `soloCost`, `runAlong`). Timed case by case, the labeled frame of the animal cell, 24 labels, took 31 s on a loaded computer, the neuron's 24 s and the muscle fiber's 6 s; the second draw of each, which `settled` makes once the first has nothing pending, took 2 s or less, from the memo, with the same marks. Nothing was done twice, and the checks themselves were a sliver: it is honest work, one layout per frame.

**The fix: five files.** The cases are listed once, in `cell-labels.ts`, in the order the test ran them, and each of `cell-labels-1.test.ts` to `cell-labels-5.test.ts` runs every fifth, so the long divisions are spread. `ends`, the check of one case, moved to that module unchanged but for its indent, and the scene it draws, the pinned assets and the shaper, to `cell-scene.ts`, which `cell.test.ts` also uses.

**The same checks.** A script ran the old test's loops with `ends` replaced by a recorder: they make the same 54 cases, in the same order, as `labelCases()`, and the five shares, 11, 11, 11, 11 and 10, make them up exactly. A new test in `cell.test.ts` holds that: the shares together are every case, none twice, there are five files, and each runs its own share. The old file and the six new ones were each run alone, all passing: 294 s of CPU before and 291 after.

**Their seconds** in `test-shard.ts` are the 236 s shared by the CPU time each took: 49, 45, 42 and 40 s for four shares, 28 for the fifth, and 30 for what is left in `cell.test.ts`. They are estimates until a run's logs measure them. The slowest unit test is then `story-edits.test.ts`, at 134 s.

## 2026-12-23: no Play for sound after a press on the poster in WebKit, answered

The failure of 2026-12-16 above came back twice (runs 50729561480 and 51245674752), and this time said what the player did. It said the same both times: Replay, 0:04 of 0:04, one source of sound started, the audio context suspended, and no Play for sound.

**The story sounded.** That state, read against audio.ts, leaves one way there:

- A story's clock is the audio context's. It counts on the page's clock only when no sound is wanted: muted, given up after a press in the frame, or with no line to sound. A story waiting for sound stands still.
- Nothing was muted, a line's source had started, and the test makes no press in the frame. Its one press is on the poster, while the frame's page is still held back.
- So the clock that reached 0:04 was a running context's. The player suspends a context that has had nothing to sound for 5 s, which is the suspended state read 30 s later.

WebKit let the story sound from the press on the page, and the player was right to ask for nothing. The test's expectation of WebKit was wrong, as that entry allowed.

**Not reproduced, and not known: when WebKit does this.** Probe branch `sound-probe`, the mcp job on GitHub's runner, WebKit, Enter on the poster. Run 51258793583 held the player's page back until the press, 40 rounds: all 40 asked for the press, their contexts never left suspended, and the player was in 1.4 to 2.7 s after it. Run 51260713316 let the page go up to 0.9 s before the press, to have the player in sooner: 8 rounds asked, and in the next the player was in before the press, so the probe ended. None of these had the held press starting the story within a second of being made. WebKit may count a page's gesture for a short time, and a quick load may fall inside it, but no round shows it.

**What the test checks now** is what a person is owed: the story sounds, or it asks for the press that lets it. Playing on unheard fails, and so does standing still. It keeps every state each context has been in, so a context that ran and was suspended when idle is told from one never let run, and it prints which of the two happened. A failure gives those states.

## 2026-12-24: the shares outgrew their times

**What happened.** Run 51654619763 was cancelled with every test passed: "Drawings on x86-64, 1 of 3" reported 1,001 passed and none failed 884 s in, as its 15 minutes ran out. The three shares had been taking 5 to 14 minutes, the second always the least.

**Why.** The table of seconds was five days old, and the library had grown by a drawing every few hours. On main's run 51649840480 the drawings' shares, 444 s each by the table, ran for 510, 274 and 543 s, and the six unit shares, 493 s each by it, for 232 to 611 s. Nothing had told anyone, since making the table again meant matching the names in a log to files by hand.

**Each share now says what its files took.** `test-seconds.ts` is a second reporter of `node --test`, beside the usual one: a share ends with a line such as `took 101 s packages/host-local/test/mcp.test.ts` for each file of 2 s or more. The same file makes the table of a run's log: `gh run view <run> --log | node packages/mcp/scripts/test-seconds.ts`. A share that comes near its limit is a reason to do that, not to raise the limit.

**Measured** on run 51658499712. The drawings' tests run on Arm and on x86-64, and each file counts for the longer. The files of 2 s or more come to 4,752 s, against 2,842 on 2026-12-19.

- `species.test.ts` took 412 s, more than a share should, and no split of files makes a share shorter than its slowest file. Its two slowest tests are now files of their own. The versions kept, 135 s, are `species-kept.test.ts`. The parts each species lists, about 207 s, are shared out by species to `species-parts-1.test.ts` to `-3`. The tests' bodies are as they were, and `species.test.ts` holds that every species is in one share and that each share has its file. Those five files' seconds are shared out from the tests' own until a run measures them.
- The drawings run in four shares, 709 s each by the table, and the unit tests in six, 818 s each. A runner has four cores, and a share's files run side by side, so a share ends in about a third of that.
- The slowest file is now `plant.test.ts`, at 231 s.

## 2026-12-25: the held slider's playhead, two positions painted late

Run 51749167315 failed once in host-local's #219 test, on WebKit: "the playhead moved while held", with two positions after the press, 5.2523 s and 5.2577 s, 116 ms apart on the page, and none in the rest of the second and a half. The commit is a drawing and touches no player.

**Not the story going on.** The story's clock moved 5 ms while the page's moved 116. Taking hold stops the clock at that moment, between two frames, and the next frame draws it there. The test's `look` runs before the player in each frame, so it reads every position a frame late: in the first frame after the press, the one the story last ran at, and in the second, the one it was held at. It took the time of the press from the page without waiting for a frame. When frames come promptly, both are read before that. Here the page drew nothing between the press and the reading of the clock, so both came after.

**The test now lets the page draw three frames before it takes that time.** What it asks is as it was: one position at most in the second and a half after, where a story going on would show dozens.

## 2026-12-28: a checkout that stood still

**What happened.** Run 52253497125 was cancelled with nothing failed. "Test 1 of 6" ran out of its 15 minutes 2 minutes into its tests. The other five shares passed in 6 to 11 minutes.

**Why.** Its log has nothing for 674 s after `git fetch` began. The checkout then finished, and the build and the tests ran at their usual pace. The other jobs fetched the same commit in seconds, so it was that one connection.

**Now** the workflow sets git's own limit: a download under 1,000 bytes a second for 30 s is an error. `actions/checkout` tries a failed fetch three times, so a stall costs about half a minute. A longer time for the job would only have hidden it, and made every stuck run longer.

**The table of seconds is new too**, from run 52235177687. The files of 2 s or more come to 5,949 s, against 4,752 on 2026-12-24, and `legible.test.ts` and the viewer's `drawings.test.ts` are measured for the first time. The unit shares are about 1,018 s each and the drawings' 976, and by the old table they had ended between 6.2 and 9.5 minutes. That is 400 s more a day over all files, or about half a minute more for each share, so six shares have about a week before they come near 15 minutes. Then there should be more shares, not a longer limit.

## 2026-12-29: `vizmode serve` serves or ends

On a computer at a load near 100, `bench.test.ts` timed out twice in its handshake, and a server left behind by a script was found nine hours later, up and silent. The engine's process had missed its 20 s to start. `Session.open`, which needs it, threw before MCP was connected; `cli.ts` printed the stack and set `process.exitCode`, and the web server, already listening, held the process open. With MCP never connected, nothing noticed the client closing its input either. A damaged story file did the same on any computer. A person's AI waited for tools that never came.

**Now it serves or ends.** The client is answered first and the story opened behind it; every tool waits for that.

- _The engine slow to start:_ the call is refused in a sentence that says the computer is probably busy and to try again, and the next call starts the engine afresh, as a job after a crash does. Slow isn't stuck, so a start now has 60 s, as a job does, and it no longer costs the handshake anything.
- _Any other failure to open, or to start at all:_ what was opened is closed, one sentence on stderr says why, the stack goes to `server.log`, and the process ends with code 1.

Every tool waits, `scene_guide` too, which needs no story: one rule, and the engine is started at launch, so on most computers it is up before the first call.

**Next door.** `view` sets no exit code once it listens, and a port it can't have fails before it does. The other commands open no server, and end the engine's process in `finally`. A command that meets an engine too slow to start now prints the sentence, without a stack.

**Tested** (`host-local/test/serve-exit.test.ts`), with the first starts given 1 ms (`VIZMODE_TEST_ENGINE_START_MS`), so neither a wait nor a load is needed: the handshake is answered, calls are refused in words, a later one is served, and closing the input ends it with code 0. A damaged story ends it with code 1 while its input is still open. On the old code both got nothing in 30 s.

## 2027-01-02: a window that asked before the story was open

**What happened.** No run of the browser lane on main finished between December 29, 13:53 UTC, and January 2. The mcp and auth jobs passed. host-local's ran out of its 40 minutes each time, and a job that runs out is "cancelled", not "failed", with no list of what failed. Its log had the same fourteen tests of `live.e2e.ts` failing in each run, most after the two minutes a test waits for a state.

**Found** by running two of the fourteen alone on two commits at once, each on a branch of its own: the last that had passed, 965634ca3, passed again, and main's failed. Alone, the test had time to say why: `could not open the session: the session could not be loaded (404)`.

**Why.** Since "`vizmode serve` serves or ends" (2026-12-29, above) the client is answered first and the story opened behind it. The web server was listening all the while. A window that asked for a new story in between was told there was none, since it isn't on disk until it is open, and a window takes that as final. The tests open their window as soon as the client is connected. A person's window opens with the first beat, after the story is open, so few people can have met it: one who reloaded a window as its server came up could.

**Now** the server knows which story it is opening (`LocalServer.opening`), and what is asked about it waits until it is. If the engine is too slow to start, the window waits as the tools do, and the next call that opens the story answers it. If the story can't be opened at all, the process ends, and the window's connection with it.

**Tested** in `serve-exit.test.ts`, where the first starts are given 1 ms: a window asks at once, has no answer while calls are refused, and gets the story when it opens. On the old code it is told 404 at once.

**The first run to finish after it**, 53300048425, had two failures in 180 tests, each a test that read a moment too soon.

- `app.e2e.ts`, "the scene_show view plays its reply's turn …": a slider set from the keyboard reaches the host's context at once and the server by a call of its own. The test waited for the first and then asked the server. It now waits for the server's log to have it.
- `import.e2e.ts`, "import, approve, and find them page by page": with no script, a link's click waits only for the next page to begin, and the test counted 23 of its 24 cards. It now waits for the page to load. What each asserts is as it was.

## 2027-01-02: one file had outgrown a share

**What happened.** Run 53320557192 was cancelled with nothing failed: "Drawings on x86-64, 2 of 4" ran out of its 15 minutes, as a share had on 2026-12-24. Over the day's runs that share took 10.1, 14.4, 10.6, 11.8, 14.3 and then 15.1 minutes.

**Why.** `flat.test.ts` took 651 s by itself. It draws every figure plain, then outlined, then outlined at five sizes, and most drawings add a figure for each of their steps. Files run side by side, but the tests in one don't, so no number of shares would have made its share shorter.

**The figures are shared out**, as the species' parts are. `flat.test.ts` is now `flat.ts`, with the list of figures and the tests as they were, and `flat-1.test.ts` to `-4` each run every fourth figure. The tests of a few figures alone are the first share's, with one that holds that every figure is in a share and each share has its file. A new drawing goes on being listed in `flat.ts`.

**Measured again** from runs 53317167354 and 53319674880, the table being six days old. The four files of figures count for a fourth of the 651 s each, until a run measures them. The drawings run in five shares now, 1,116 s each by the table, and the unit tests in six, 1,408 s each. The slowest file is `callouts.test.ts`, at 472 s, which doesn't grow with the drawings.
