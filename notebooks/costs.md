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

## Credits, not a subscription (2026-12-08)

The user, 2026-12-08: "I don't want any recurring plans. It should just be pure credits. Some number free per either week or month, and then you can just buy more. If anything, we could do an auto top-up… but no subscription. And just a markup on what 11 Labs cost us. Though we don't position it that way… those are the costs we need to cover, plus Cloudflare, which is pretty small." PLAN.md, "Paying for voices", has the decisions; this entry has the numbers, and the build.

**The model** is `model.py`'s credits mode: `python3 -I notebooks/costs/model.py credits`, with every assumption overridable (`buy_share=0.1 free_min=15 tts=0.08`). It keeps the first model's usage (2,250 characters a story, 15% re-voicing, 3 stories a creator a month, lognormal spread with σ 1, the heaviest users the ones who buy, buyers voicing 1.5× more) and adds:
- **The unit:** a minute is 860 characters, the measured ~14.35 a second. Metering stays in characters actually voiced, re-voicing included.
- **Stripe on a one-time charge:** 2.9% + 30¢, with no Billing fee now there is no subscription, and 1.5% more on a non-US card, assumed for 30% of charges.
- **Free minutes others use:** the free creators each buyer carries, at a given share of creators who buy in a month.

**What a minute costs** (marginal, `eleven_v4_turbo`):

| Item | Per minute |
|---|---|
| ElevenLabs | $0.0344 |
| Cloudflare: the story made, its ten plays, its review if published | $0.0069 |
| **Total** | **$0.041** (a median story, ~3 minutes with re-voicing: $0.12) |

`eleven_v4` doubles the voice to $0.069, $0.076 in all.

**Stripe's fixed fee decides the smallest pack.** At about 13¢ a minute:

| Pack | Stripe takes | Share | Voice and Cloudflare | Left for free minutes |
|---|---|---|---|---|
| $1 | 33¢ | 33% | 31¢ | 36¢ |
| $2 | 37¢ | 18% | 62¢ | $1.01 |
| $3 | 40¢ | 13% | 93¢ | $1.67 |
| $5 | 47¢ | 9.3% | $1.55 | $2.98 |
| $10 | 64¢ | 6.3% | $3.10 | $6.27 |
| $20 | 97¢ | 4.9% | $6.20 | $12.83 |

So **the minimum pack is $5**: below it, the 30¢ takes more than a tenth, and at $1 a third. The deploy checks refuse a cheaper pack. Auto top-up helps the same way: it buys a whole pack, never a dollar at a time.

**What a minute must sell for to break even** (1,000 creators, 10 free minutes, buyers buying 75-minute packs):

| Stories per creator a month | 2% buy | 5% buy | 10% buy | 20% buy |
|---|---|---|---|---|
| 1.5 | $0.259 | $0.180 | $0.149 | $0.144 |
| 3 | $0.192 | $0.132 | $0.107 | $0.092 |
| 5 | $0.151 | $0.107 | $0.088 | $0.077 |

The price is three things over the cost of a minute: Stripe's fee (6–9% on these packs), Cloudflare (17% of a minute's cost), and, most of all, **the free minutes others use**. At 5% buying, each buyer carries nineteen free creators, which more than doubles what a bought minute must cover. On `eleven_v4` the break-even at 5% and 3 stories is $0.237.

**Free minutes a month**, at 5% buying: 5 free breaks even at $0.100 a minute, 10 at $0.132, 15 at $0.156, 20 at $0.178. One account can cost at most $0.41 a month at 10.

**Net a month** at 1,000 creators, 3 stories each, by price per minute:

| Buy | $0.10 | $0.125 | $0.133 | $0.15 |
|---|---|---|---|---|
| 2% | -$156 | -$114 | -$100 | -$71 |
| 5% | -$93 | -$20 | +$4 | +$52 |
| 10% | -$28 | +$74 | +$108 | +$177 |

**The recommended defaults,** set in `packages/auth/wrangler.jsonc` and `DEFAULT_PRICING`:
- **10 free minutes a month** (8,600 characters, about three typical stories), refilling on the 1st (UTC), never accumulating.
- **Three packs:** $5 for 35 minutes (14.3¢ a minute), $10 for 75 (13.3¢), $20 for 160 (12.5¢). The middle pack breaks even if one creator in twenty buys, and leaves a little over at one in ten, the "cover my costs, with a little extra" the user asked for. A larger pack costs less a minute because Stripe takes less of it.
- **Auto top-up** buys when fewer than 5 minutes are left (under two typical stories), the middle pack unless the person picks another, up to $20 a month unless they set their own limit (whole dollars, from the pack's price to $500).
- **Presented as minutes for a price**, never as a markup; the account page says "75 minutes, $10".

**The dominant unknowns,** in order: the share who buy (2% would need about 19¢ a minute), stories per creator, the voice model, and story length. The global monthly budget for free voicing (the first model's key guardrail) matters more under credits than under a plan, since nothing caps what free creators cost but their number. Production keeps an interim 1,200 free minutes until billing is live, so nobody goes silent before there is anything to buy.

**Built** (branch `credits`, issue #104):
- **The ledger** (`packages/auth/src/credits/`): free grants, purchases, spends and refunds appended to `CreditEntry`, never edited. Spends take the month's free minutes first; purchases are credited once per PaymentIntent; refunds take back what is left of what they paid for. The plan aspect's rows were carried over and its table dropped; usage history is untouched.
- **Stripe:** Checkout in payment mode, priced per session (no products or prices made), saving the card off session; the webhook acts on `checkout.session.completed`, `payment_intent.succeeded` and `.payment_failed`, and `charge.refunded`.
- **Auto top-up:** off-session PaymentIntents with an idempotency key per top-up. A decline or SCA turns it off and tells the person. It holds at the ceiling, and runs one at a time.
- **Removed:** the subscription plan, the fair-use ceiling, and the customer portal.
- **The model's line** when minutes run out: "paused: the user is out of voice minutes (this month's free 10 minutes are used, and none bought are left), so new lines play with captions until the free minutes refill on January 1. Lines voiced already keep their voice. Tell the user once; they can buy minutes at https://vizmode.ai/account#minutes."
- **Verified** without Stripe, ElevenLabs or Anthropic: unit tests of the ledger (month boundaries, spend order, idempotent purchases, refunds in parts, the ceiling, declines and SCA turning auto top-up off, a lost answer retried as the same charge, the migration), and workerd tests of the whole loop with signed fixture events and Stripe's API faked.

**Open:**
- **ElevenLabs' resale terms** (above) still need confirming before charging.
- **The account page's copy and look,** for the user's eye (screenshots in the agent's report).
- **Real numbers:** the share who buy, and what they buy, once billing is live.
