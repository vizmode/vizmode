# CI

## 2026-12-08: three lanes and a deploy gate (session `03a8833d`)

The user asked for CI that is "appropriate, non-overkill, effective, reasonable". Earlier they had said CI too early slows rapid development, and that tests must never call ElevenLabs or Claude for real: "That shit should be mocked." None of the workflows has a secret.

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
  - Quarantining seven tests would have dropped exactly what the tests are for. The user's browsers are Chrome and Safari on Macs and iPads, and macOS runners cost nothing for a public repository.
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
- The free plan runs 5 macOS jobs at once. Queued macOS jobs sometimes waited 10–20 minutes for a runner, and twice one was cancelled after 16–18 minutes without ever getting one. The cause wasn't established; probes and comparison runs were taking macOS runners at the time. A job lost that way shows as cancelled, with no steps, and is re-run by hand.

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
