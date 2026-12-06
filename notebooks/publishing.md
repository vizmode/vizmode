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
