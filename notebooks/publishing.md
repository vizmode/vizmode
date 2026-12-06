# Publishing

## 2026-12-05: the first push (session `03a8833d`)

The user created the vizmode GitHub organization and asked for:
- a public repo, vizmode/vizmode, with a README;
- a history with nothing specific to their computer, and none of the material from an unrelated project that the record had picked up.

They also set the terms:
- MIT;
- easy to run locally with your own ElevenLabs key;
- a hosted Cloudflare service, billed through Stripe, later;
- the backlog in GitHub Issues, small fixes made directly.

**The survey, over every commit and message.**
- Searched for home paths, usernames, scratchpad paths, emails, stray files (`.env`, `.DS_Store`, session data) and the unrelated project's material.
- Machine traces were limited to a sibling directory's name in three files and one commit message. The other material sat in an image, a probe log, a few notebook sentences and two phrases of the founding brief.

**The cleanup.**
- `git filter-repo` in a fresh clone: the image dropped from every commit; literal replacements in every blob and message; one section of the probe log replaced by a line saying it is left out. Each rewritten passage keeps its meaning and its measurements.
- **A miss, caught.** The first pass missed one phrase in PLAN.md. I found it by searching every rewritten commit for each pattern, not just the tip, and redid the cleanup from a fresh clone.
- **Verified:** no pattern matches any commit or message; no image remains in history; the final tree differs from the original only in the seven intended files.
- **A second miss, caught before it shipped.** The first draft of this entry quoted what was removed. Publishing the entry would have put it all back. A record of a cleanup has to describe it without repeating it.

**Then:**
- the README, the MIT license, and `license` in each package;
- 39 issues, from the backlog in STATUS.md and the test reports since, labeled component, motion, lint, layout, hosting and bug.

## The brand identity (2026-12-06)

The user asked for a brand identity, and merged the proposal in `brand/` (board `brand/index.html`, guide `brand/README.md`).
- **The mark:** "word to picture". A word bar, an in-between pill and a disc on one baseline: the last frame of its own motion, a picture arriving on its word without leaving the sentence.
- **The user's verdict:** "I love the brand concept. I love the way the bug can be animated."
- **Their two changes:**
  - the word bar was "just a bit too wide", so it went from 28 to 24.5 units (12.5%), with the gap from 4 to 3.5;
  - the favicons ran the bar in from the edge so the parts could be larger, which they judged "reads like a mistake", so every icon now holds the whole symbol inside.

**The system:**
- **Color:** Claude's own backgrounds, the viewer's blue, and the light theme derived through the renderer's own conversion.
- **Type:** Inter with Inter Display, JetBrains Mono, and New Computer Modern for math.
- **Motion:** timed on VizMode's own changes.
- **Voice:** a short guide.

Nearly all of it survives a rename. Nothing in the product uses it yet.

**The bar's final width (2026-12-06).** The user found the 24.5 bar read "slightly wider" than the disc: "Humans are very attuned to that kind of asymmetry."
- At 24, measured equal, it still read wide, because a disc is full width only across its middle.
- At 23.5 it reads equal in both themes, in a test stacking each bar against the disc.

The user confirmed 23.5 ("I'm good with 23.5"). The symbol is a word bar of 23.5 × 7, an in-between of 11 × 19 and a disc of 24, with gaps of 3.5 and 3: 65 units wide.
