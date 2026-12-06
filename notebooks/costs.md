# Costs

What the hosted service costs to run, and what to charge for it (#104). The user's goals, 2026-12-06: "I do want the full capability to be free up to a point though. With a simple paid tier beyond that. My goal isn't to make a bunch of money off of this. I want it to be used. I just want to cover my costs, with a little extra." And: "high quality voices are incredibly important. I don't want to fall back to shitty voices."

## The first model (2026-12-06)

By an agent. The model is in `costs/model.py`, with every assumption at its top and overridable: `python3 -I notebooks/costs/model.py price=6 allowance=8600`. Nothing in any account was changed, and no paid calls were made.

**Narration, measured on 34 voiced sessions:**
- **Per story:** 2,249 characters (median), 3,363 at the 90th percentile, 4,856 at most.
- **Per story, in time:** 6 beats, 24.5 lines and 2.6 minutes, at about 14 characters a second.
- **Re-voicing:** almost none in these test sessions; 15% is assumed for real use.

What re-voices:
- **An edited beat:** only its changed lines.
- **Identical lines and forks:** reuse the content-keyed audio.
- **Whole-story re-voicing:** a `pronounce` or audience-speed change re-voices every line it affects.

**Unit costs** (sources in the agent's report, read 2026-12-06):

| Item | Cost |
|---|---|
| ElevenLabs `eleven_v4_turbo` | $0.04 per 1,000 characters (confirmed on the Creator plan), so about 9¢ for a median story |
| `eleven_v4` | twice that |
| Cloudflare, per story created | about 1.2¢, most of it Dynamic Workers: each new library version is a billable worker, at $0.002 a day beyond 1,000 a month |
| Cloudflare, per play | about 0.05¢ (R2 has no egress fee) |
| Stripe on $5 | leaves $4.52; on $8, $7.41; annual billing saves fees, a discount doesn't |
| A Claude review of a published story | about 4¢ |

**What drives the price** is not a story's cost but how many free creators each paying one carries.
- **Break-even at 1,000 creators and 3 stories each:** $17.56 if 2% pay, $8.08 at 5%, $4.63 at 10%.
- **On `eleven_v4`:** break-even roughly doubles.
- **The dominant assumptions,** in order: the share who pay, stories per creator, the model, and story length.
- **The worst case:** every free account at its cap costs $0.40 a month each, so a per-account cap alone doesn't bound the total.

**The recommendation:**
- **Price:** $8 a month or $80 a year, which breaks even near 5% paying. $5 works only with light use or 9% or more paying.
- **Free allowance:** 10 minutes of narration a month (about 8,600 characters, about three typical stories), counted in characters actually voiced, re-voicing included. Past it, stories stay silent with captions.
- **"Unlimited" with a fair-use ceiling** of 150,000 characters a month (about 3 hours). Past it, voicing pauses and the person is contacted. Never a lower-quality voice.
- **A global monthly budget for free voicing:** the key guardrail. A fixed amount plus last month's paid surplus, with alerts, so the free tier cannot run away whatever the share who pay. ElevenLabs overage stays off or capped as a backstop.
- **Other guardrails:** sign-in before voicing, one allowance per verified identity, Turnstile at sign-up, a daily cap and a per-story cap.
- **The model:** stay on `eleven_v4_turbo`, which the user judged "very similar quality to v4" at half the price; it is not a lower-quality fallback.

**Open:**
- **Whether ElevenLabs' terms allow charging for voicing:** the ElevenAPI terms allow a customer application, but bundling and sublicensing points to separate OEM terms. Confirm with ElevenLabs before charging.
- **The production VizMode ElevenLabs account's plan and overage setting:** not checked.
- **The real numbers after launch:** the share who pay, stories per creator, re-voicing, and calls and Dynamic Workers per story, from production metrics.
