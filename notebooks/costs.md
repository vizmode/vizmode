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
- **Rounded, 2026-12-08:** $5 for 30 minutes (16.7¢ a minute), $10 for 70 (14.3¢), $20 for 150 (13.3¢). The user found 35, 75 and 160 odd, and: "covering costs needs to account for unexpected costs and stuff too." Each pack now sits above the ~13¢ break-even, by 10–30%, as margin for what the model doesn't see (price changes, re-voicing above 15%, abuse, refunds and chargebacks), and each larger pack is still a little cheaper a minute.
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

## ElevenLabs plans for VizMode (2026-12-08)

By an agent, at the user's request: "Can you please have an agent check on Eleven Labs plans. specifically as it pertains to how we're using them. I'm on the creator plan right now, which I'm guessing is insufficient, but we're still in testing. I know the pro plan gives increased concurrency. They also have Scale and Business plans. They don't list any licensing differences though, just more custom voices and stuff." Every page below was read on 2026-12-08. **Verified** means stated on an ElevenLabs page or measured; **inferred** means my reading. No account setting was changed and no speech was made; the only API calls were two free reads (`GET /v1/user/subscription`, `GET /v1/voices/{Elise}`) with the key in this shell.

### How VizMode uses ElevenLabs (from the code)

- **One request per line.** `POST /v1/text-to-speech/{voice}/stream/with-timestamps?output_format=mp3_44100_128`, model `eleven_v4_turbo` by default, Elise (`EST9Ui6982FZPSi7gCHi`), with `previous_text`/`next_text` for context (`core/src/elevenlabs.ts`). MP3 at 128 kbps works on every plan; 192 kbps needs Creator and PCM 44.1 kHz needs Pro ([API reference](https://elevenlabs.io/docs/api-reference/text-to-speech/stream-with-timestamps)), neither of which we use.
- **How many at once.** A beat's lines are voiced in parallel (`Session.#speak`) through a `SpeechQueue` of 3 (`core/src/speech.ts`, `SPEECH_CONCURRENCY`). Requests refused with 429 or 5xx are retried, up to 7 tries in 30 s, honoring `Retry-After`. A line that still fails plays with captions and is voiced later.
  - **Locally,** one queue per server process (`VIZMODE_TTS_CONCURRENCY`), with the person's own key: VizMode isn't the ElevenLabs customer there.
  - **Hosted,** the queue is a module variable in the story Durable Object's isolate (`mcp/src/story/story-ops.ts`). So it caps one story, or the stories sharing an isolate, at 3. **Nothing caps the fleet:** N stories voicing at once can ask for 3N, and the account's limit is enforced only by ElevenLabs' 429s and our retries (inferred from the code).
- **Caching.** Audio is keyed by a digest of voice, model, the neighboring lines, the spoken text and pace. Hosted, R2 shares it across every story (forks, imports). Only uncached lines are asked for, and only those are metered.
- **Re-voicing.** An edited beat re-voices only its changed lines (and the neighbors whose context changed). A `pronounce` or audience-speed change re-voices every line it touches: a typical story's 24 lines, 3 at a time, about 8 s.
- **Volumes** (from the first model above): 2,250 characters a median story, 15% re-voicing assumed, so about 2,590 voiced; a minute is 860 characters.

### The plans (verified, [pricing](https://elevenlabs.io/pricing) and [API pricing](https://elevenlabs.io/pricing/api))

| Plan | Monthly (annual) | `eleven_v4_turbo` characters included | TTS concurrency, v4 Turbo | Self-serve licensing |
|---|---|---|---|---|
| Free | $0 | 20,000 | 2 | non-commercial only; no Voice Library voices by API |
| Starter | $6 ($5) | 150,000 | 3 | commercial use; OEM resale prohibited |
| Creator | $22 ($18.33) | 550,000 | 5 | same |
| Pro | $99 ($82.50) | 2,475,000 | 10 | same |
| Scale | $299 ($249.17) | 7,475,000 | 15 | commercial; OEM allowed to a Business Entity |
| Business | $990 ($825) | 24,750,000 | 15 (25 on the pricing page) | same |
| Enterprise | custom | custom | "Elevated", best effort past it | custom, with an OEM Exhibit possible |

- **The price per character is the same on every plan** (verified). The API page: "Dollar prices are the same on every plan. Self-serve plans deduct credits at a plan-specific rate." v4 Turbo, v3 Conversational and Flash are **$0.04 per 1,000 characters**; v4, v3 and Multilingual v2 are **$0.08**. Each plan's included characters are exactly its fee at that rate ($22 / 550,000 = $299 / 7,475,000 = $0.04 per 1,000). So **a bigger plan is prepayment, not a discount**, and there is no break-even point where moving up lowers the price per character. Only Enterprise lists "Significant discounts at scale".
- **Plan "credits" are a UI unit.** The 121k/600k/1.8M/6M credits on the pricing page are for the website, at 1 credit a character; API generations deduct at a plan-specific rate that comes to the dollar prices above.
- **Concurrency** ([help center](https://elevenlabs.io/docs/help-center/technical/how-many-text-to-speech-requests-can-i-make-and-can-i-increase-it), [models](https://elevenlabs.io/docs/overview/models#concurrency-and-priority)): two columns, "Flash v2 and v2.5" (4/6/10/20/30/30) and "All other models" (2/3/5/10/15/15). v4 Turbo is in the second (inferred: it isn't Flash, and on Creator we measured 429 "max 5 concurrent" on 2026-12-05, when the default was already v4 Turbo). Scale and Business are both 15 there; the pricing page's comparison table says Business is 25. To be confirmed. The 4/6/10/20/30/40 on the API page are Realtime and Speech Engine calls, not TTS.
- **Past the limit:** [error 429](https://elevenlabs.io/docs/help-center/technical/api-error-code-429) `too_many_concurrent_requests` (or `system_busy` under load). The models page also says requests over the limit queue "alongside lower-priority requests", but we were refused, not queued. Only Enterprise requests "may still succeed, albeit slower, on a best efforts basis". Responses carry `current-concurrent-requests` and `maximum-concurrent-requests` headers.
- **Overage is prepaid and can be capped** ([Pay As You Go](https://elevenlabs.io/docs/overview/administration/pay-as-you-go)). New self-serve plans have no usage-based billing (now "a legacy feature"); past the included characters, usage draws from a prepaid Top Up balance at the same dollar prices. Details:
  - **Top Ups:** a $5 minimum, optional Auto Top Up and an optional monthly spend cap. Without 2FA, purchases are capped per month ($100 on Creator, $200 Pro, $600 Scale, $2,000 Business).
  - **At $0 "your service will pause immediately… by design".**
  - **Expiry:** Top Ups expire after 12 months and are non-refundable.
  - **Rollover:** unused included credits roll over up to 2× the monthly quota, a balance of at most 3×, and are lost on downgrade or cancellation ([rollover](https://elevenlabs.io/docs/help-center/account/general/how-does-credit-rollover-work)).
- **The account behind the key in this shell** is `creator`, monthly, with `can_extend_character_limit: false` (no usage-based overage), 142,303 of 305,401 credits used. I couldn't tell whether this is the production "VizMode Prod" account; the user can check that one's tier and Top Up settings the same way.

### What VizMode needs at once

A beat is about 4 lines, about 1 s each on v4 Turbo (measured, notebooks/foundations.md), so one beat holds up to 3 requests for about 2 s. I assumed a creator commits a beat every 45 s while making a story, about 4.5 active minutes a story (inferred; not measured). With Poisson arrivals, the share of moments when more beats are voicing at once than the limit holds (3 requests each):

| Creators making a story at the same moment | Creator (5) | Pro (10) | Scale (15) |
|---|---|---|---|
| 5 | 2.1% | 0.01% | 0 |
| 10 | 7.4% | 0.1% | 0 |
| 20 | 22% | 1.3% | 0.03% |
| 40 | 53% | 11% | 1.0% |
| 60 | 75% | 28% | 5.4% |

An excess request is refused and retried after 0.5 s and more, so it delays a line rather than silencing it, until the retries' 30 s run out. Simultaneous creators are few for the volumes modeled. At 3 stories a month, the average is 0.03 at 100 creators, 0.3 at 1,000 and 3 at 10,000. At four times that in a busy hour, that's about 1 at 1,000 creators and about 12 at 10,000. Creator's 5 is enough for testing and close to enough for a modest launch. Pro's 10 is comfortable up to roughly 10,000 creators a month, and Scale's 15 holds about 40 at once. A whole-story re-voice holds 3 for about 8 s, and dev and test traffic on the same account shares the limit, which argues for keeping production on its own account, as it is.

### The terms (verified quotes; what they mean for us is inferred)

- **Paid plans allow commercial use and the Output is ours.** [Terms of Service](https://elevenlabs.io/terms-of-use) (last updated 9 October 2026):
  - §1(c): a Free User "may only use the Services for non-commercial purposes"; a Paid User "may use the Services for commercial purposes, but… any Output must still comply with the Prohibited Use Policy."
  - §4(c)(ii): "as between you and ElevenLabs, you retain all rights in and to your Output."
  - §4(a): downloaded Output may be used "outside of the Services but always subject to these Terms and our Prohibited Use Policy."
- **The ElevenAPI Terms contemplate a product like ours.** [ElevenAPI Terms](https://elevenlabs.io/elevenapi-terms) (last updated 8 December 2026, the day read), §2.3: "A 'Customer Application' is any application, product, or service of yours through which you access the Services through the API… You are responsible for each Customer Application, including for authenticating and authorizing its users." They say nothing about charging those users.
- **The OEM Terms govern "incorporating the ElevenLabs Services in your own solution"** (ToS, Supplemental Terms). They exclude Creator and Pro outright. [OEM Terms](https://elevenlabs.io/oem-terms) (last updated 28 February 2025):
  - **The scope:** they cover how a customer "may bundle, make available and sublicense ('Make Available') certain ElevenLabs' Services… to its End Users".
  - **§2.B(f):** no Making Available "if Customer is not accessing the Services as a Business Entity", meaning a Scale, Business or Enterprise plan, and "expressly exclude individual users acting in their personal capacity". Then: "if you are a Customer accessing the Services under a Free, Starter, Creator, or Pro tier plan, you are expressly prohibited from Making Available the Services or any Bundled Service."
  - **§2.B(e):** no Making Available "to any Government Entity without ElevenLabs' prior written consent". §2.B(d): no "public statement regarding its business with ElevenLabs without ElevenLabs' prior written approval".
  - **§3.A:** every End User signs an End User Agreement with restrictions "at least as restrictive as those found in the ElevenLabs Terms of Service", ElevenLabs as third-party beneficiary.
  - **The rest:** audits (§3.C), "Customer will independently establish the subscription price of the Bundled Service" (§5.A), and our indemnity for End Users' misuse (§7).
- **The [Prohibited Use Policy](https://elevenlabs.io/use-policy)** (last updated 9 October 2026) applies to products "built with our technology". It prohibits:
  - "Making our Services or Output available to your own end users or other third parties on terms more permissive than those that apply to you";
  - "Apps, products, or experiences directed at individuals under 18… unless we have assessed and approved them in writing";
  - for a Government Entity, use or "make our Services available to one" without "our prior written approval". The definition covers organizations "wholly or partly owned or controlled by a government and that perform public functions", which would include public schools and universities (inferred).
  - It also says "You must not remove, alter, or conceal ElevenLabs watermarks… for the purpose of disguising AI-generated content." ElevenLabs now watermarks audio ([help center](https://elevenlabs.io/docs/help-center/legal/audio-detector/will-watermarks-cause-my-content-to-be-flagged-downranked-or-demonetized-on-you-tube-or-other-platforms)). Our MP4 export re-encodes the audio, without that purpose.
- **Elise** is a shared Professional Voice Clone. Read from the API, its notice period is 730 days, its rate is 1.0 (no credit multiplier) and it is free of live moderation. The [Voice Library Addendum](https://elevenlabs.io/vla) (6 March 2026): "any Outputs generated using your User Voice Model prior to the end of the Notice Period will continue to exist and remain available for use thereafter."
- **After a plan ends.** Cancellation moves the account to Free at the cycle's end and forfeits included credits ([help center](https://elevenlabs.io/docs/help-center/account/cancellation-refunds/how-do-i-cancel-my-subscription)). ToS §14: "You are responsible for exporting any Content you wish to retain". The terms don't say whether Output made on a paid plan may still be used commercially after a downgrade to Free; I read §4(c)(ii)'s ownership as unaffected, but it isn't stated.

**What this means for us (inferred).**
- **Whether VizMode "Makes Available" the Services** is the ambiguous point. For the narrow reading: end users never touch the API or a key; we generate on our server and serve the audio as part of a story, a Customer Application with commercial Output. For the broad reading: the ToS itself names "incorporating the ElevenLabs Services in your own solution" as OEM, and selling minutes of narration is selling generation.
- **Under the broad reading,** Starter, Creator and Pro may not be used for the hosted service at all, charged for or not. Scale or above is needed, held by a business entity rather than a person, along with a clickwrap end-user agreement carrying ElevenLabs' restrictions.
- **The OEM text fits us poorly.** It assumes subscriptions sold to business End Users "for its own internal business operations", where ours are individuals buying one-time packs or nothing.
- **Two things apply whichever reading holds,** because the use policy covers products built on ElevenLabs:
  - **minors:** our terms admit 13+, 16 in parts of the EU, and we court educators and students;
  - **public institutions:** they can reach VizMode through sign-in or work accounts.
- **The CC licenses on published stories** grant anyone reuse of the narration audio, free of ElevenLabs' use policy. That may be "more permissive than those that apply to you". This is the PLAN's open question for counsel, now with the governing clause.

**What to ask ElevenLabs, in writing** (sales, or legal@elevenlabs.io):
1. VizMode's hosted service voices narration server-side through our key, stores the audio, and plays it inside stories that people make and share. End users never get API access, and they buy minutes of narration in one-time packs, with a free monthly allowance. Is this a Customer Application under the ElevenAPI Terms on a paid self-serve plan, or Making Available a Bundled Service under the OEM Terms?
2. If OEM: does a one-time pack and free use satisfy "End User Agreement" and "subscription-based" Customer Solution, and may End Users be individuals, not businesses? Which plan is the minimum, and must the account be held by a company?
3. Minors: our accounts are 13+, and teachers use VizMode with students. Does that need written approval, or must accounts be 18+?
4. Government entities: may public schools and universities use VizMode, including through their organization's Claude?
5. May published stories carry Creative Commons licenses (CC BY by default) that cover the narration audio?
6. May audio generated on a paid plan be served, and sold, after a downgrade or cancellation?
7. Is Business's TTS concurrency 15 or 25? Which column is `eleven_v4_turbo` in? Do requests over the limit queue or fail?
8. Does naming ElevenLabs as our voice provider in our privacy page and terms count as a "public statement" needing approval?

### Data and the rest (verified)

- **Training:** ElevenLabs trains on customer data by default, except Enterprise. Anyone can opt out at Terms and privacy → Data use → "Improve the models for everyone" ([help center](https://elevenlabs.io/docs/help-center/legal/is-my-data-used-to-improve-eleven-labs-ai-models)). The production account should turn it off, since narration is the person's words; I didn't change it.
- **Zero Retention Mode** (`enable_logging=false`) "may only be used by enterprise customers" ([ZRM](https://elevenlabs.io/docs/eleven-api/resources/zero-retention-mode)). Data residency (US, EU, India), SSO, SLAs and custom DPAs are Enterprise too ([enterprise](https://elevenlabs.io/enterprise)).
- **The [DPA](https://elevenlabs.io/dpa)** (8 April 2026) applies to self-serve: "For entities using Self-Serve Services… references to 'Agreement' herein refer to the Terms".
- **Latency:** no tier differences for TTS on self-serve plans. The [models page](https://elevenlabs.io/docs/overview/models#concurrency-and-priority) gives queue priority 3 on Free, 4 on Starter, 5 on Creator through Business and 6 on Enterprise.
- **[Startup Grants](https://elevenlabs.io/startup-grants):** Scale-level benefits and 33,000,000 characters for 12 months, for startups under 25 employees. But "You cannot exchange or resell your text characters", which question 1 also settles.

### Recommendation

- **Testing now: Creator is enough.** It costs $22, and a hosted Story's 3 at once fit under its 5. Per the OEM Terms, keep the hosted service to people we invite until ElevenLabs answers question 1, since a public hosted service on Creator may already count as Making Available, charged for or not.
- **A public launch with modest use:** the plan is set by licensing, not load. Pro's 10 covers the concurrency, and even Creator's 5 mostly would.
  - **If ElevenLabs confirms the narrow reading:** Pro, $99 ($82.50 a year).
  - **Otherwise:** Scale, $299 ($249.17 a year), under a business entity, with a clickwrap that carries ElevenLabs' terms. Scale also has 15 at once.
  - **Overage:** Top Ups with a monthly spend cap, Auto Top Up off, so a runaway month pauses voicing rather than billing. VizMode's own global free budget should trip first, since at $0 every person's lines go silent at once.
- **Growth:** stay on Scale and add Top Ups. Business costs $990 and buys VizMode nothing at the documented 15, since the price per character doesn't fall. Move to Enterprise when either:
  - **concurrency binds:** about 40 creators making stories at once;
  - **spend reaches the point where a volume discount, ZRM or an OEM Exhibit pays off.**
- **Before that,** give the hosted service a fleet-wide speech limiter. It could be one Durable Object holding the account's slots, or one that reads `maximum-concurrent-requests`, so a crowd queues fairly instead of retrying into 429s.
- **The break-even of moving up is a fixed fee, not a rate.**
  - **Scale's $299** is used up at 7.48M characters a month, about 8,700 minutes or 2,900 stories, near 1,000 creators at 3 stories each.
  - **Pro's $99** is used up at 2.48M characters, about 2,900 minutes or 960 stories.
  - **Below those,** the unused part is overhead, softened by rollover.
- **The cost per minute in the credits model stays $0.0344** (860 × $0.04 / 1,000) on every self-serve plan, and $0.0688 on `eleven_v4`. What changes is a fixed monthly cost to add beside Cloudflare's:
  - **at 100 creators (about 900 minutes):** Scale's fee comes to about $0.33 a minute, and Pro's $0.11;
  - **at 1,000 creators (about 9,000 minutes):** the fee is fully used and the marginal $0.0344 holds.
  - **For `model.py`:** a `plan_fee` assumption, Scale's $299 by default, counted as overhead the packs must cover. That would move the modest-launch break-even well above the 13.3¢ a minute modeled (not run here).

**Open:** ElevenLabs' answers to the eight questions; the production account's tier, Top Up settings and data-use toggle; Business's concurrency; and the real cadence of beats, which this entry assumed.
