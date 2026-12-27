# Costs

What the hosted service costs to run, and what to charge for it (#104). The aims the model is held to, set 2026-12-06: the full capability is free up to a point, with a simple paid tier past it; the price covers the costs with a little extra, never a profit to chase, since the point is that VizMode is used; and the voice is never traded down, since a narrated scene is only as good as its narration.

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

| Item                                 | Cost                                                                                                                        |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| ElevenLabs `eleven_v4_turbo`         | $0.04 per 1,000 characters (confirmed on the Creator plan), so about 9¢ for a median story                                  |
| `eleven_v4`                          | twice that                                                                                                                  |
| Cloudflare, per story created        | about 1.2¢, most of it Dynamic Workers: each new library version is a billable worker, at $0.002 a day beyond 1,000 a month |
| Cloudflare, per play                 | about 0.05¢ (R2 has no egress fee)                                                                                          |
| Stripe on $5                         | leaves $4.52; on $8, $7.41; annual billing saves fees, a discount doesn't                                                   |
| A Claude review of a published story | about 4¢                                                                                                                    |

**What drives the price** is not a story's cost but how many free creators each paying one carries.

- **Break-even at 1,000 creators and 3 stories each:** $17.56 if 2% pay, $8.08 at 5%, $4.63 at 10%.
- **On `eleven_v4`:** break-even roughly doubles.
- **The dominant assumptions,** in order: the share who pay, stories per creator, the model, and story length.
- **The worst case:** every free account at its cap costs $0.40 a month each, so a per-account cap alone doesn't bound the total.

**The recommendation:**

- **Price:** $8 a month or $80 a year, which breaks even near 5% paying. $5 works only with light use or 9% or more paying.
- **Free allowance:** 10 minutes of narration a month (about 8,600 characters, about three typical stories), counted in characters actually voiced, re-voicing included. Past it, stories stay silent with captions.
- **"Unlimited" with a fair-use ceiling** of 150,000 characters a month (about 3 hours). Past it, voicing pauses and the person is contacted. Never a lower-quality voice.
- **No cap of VizMode's own on free voicing** (decided 2026-12-10). ElevenLabs' account limits, with overage off or capped there, bound what voicing can cost; a cap inside VizMode would only add another way for voice to go silent.
- **Other guardrails:** sign-in before voicing, one allowance per verified identity, Turnstile at sign-up, a daily cap and a per-story cap.
- **The model:** stay on `eleven_v4_turbo`, which compared by ear sounds very close to v4, at half the price; it is not a lower-quality fallback.

**Open:**

- **Whether ElevenLabs' terms allow charging for voicing:** the ElevenAPI terms allow a customer application, but bundling and sublicensing points to separate OEM terms. Confirm with ElevenLabs before charging.
- **The production VizMode ElevenLabs account's plan and overage setting:** not checked.
- **The real numbers after launch:** the share who pay, stories per creator, re-voicing, and calls and Dynamic Workers per story, from production metrics.

## Credits, not a subscription (2026-12-08)

Decided 2026-12-08: credits, never a recurring plan. Some minutes are free each week or month, and a person buys more when they want them, perhaps by an auto top-up, but never by subscription: what costs money is each minute voiced, so a person pays for minutes they use, never for a month whether they use it or not. The price is ElevenLabs' cost marked up to cover the rest (Stripe, and Cloudflare, which is small), and it is presented as minutes for a price, not as a markup, since minutes are what the person buys. PLAN.md, "Paying for voices", has the decisions; this entry has the numbers, and the build.

**The model** is `model.py`'s credits mode: `python3 -I notebooks/costs/model.py credits`, with every assumption overridable (`buy_share=0.1 free_min=15 tts=0.08`). It keeps the first model's usage (2,250 characters a story, 15% re-voicing, 3 stories a creator a month, lognormal spread with σ 1, the heaviest users the ones who buy, buyers voicing 1.5× more) and adds:

- **The unit:** a minute is 860 characters, the measured ~14.35 a second. Metering stays in characters actually voiced, re-voicing included.
- **Stripe on a one-time charge:** 2.9% + 30¢, with no Billing fee now there is no subscription, and 1.5% more on a non-US card, assumed for 30% of charges.
- **Free minutes others use:** the free creators each buyer carries, at a given share of creators who buy in a month.

**What a minute costs** (marginal, `eleven_v4_turbo`):

| Item                                                               | Per minute                                                     |
| ------------------------------------------------------------------ | -------------------------------------------------------------- |
| ElevenLabs                                                         | $0.0344                                                        |
| Cloudflare: the story made, its ten plays, its review if published | $0.0069                                                        |
| **Total**                                                          | **$0.041** (a median story, ~3 minutes with re-voicing: $0.12) |

`eleven_v4` doubles the voice to $0.069, $0.076 in all.

**Stripe's fixed fee decides the smallest pack.** At about 13¢ a minute:

| Pack | Stripe takes | Share | Voice and Cloudflare | Left for free minutes |
| ---- | ------------ | ----- | -------------------- | --------------------- |
| $1   | 33¢          | 33%   | 31¢                  | 36¢                   |
| $2   | 37¢          | 18%   | 62¢                  | $1.01                 |
| $3   | 40¢          | 13%   | 93¢                  | $1.67                 |
| $5   | 47¢          | 9.3%  | $1.55                | $2.98                 |
| $10  | 64¢          | 6.3%  | $3.10                | $6.27                 |
| $20  | 97¢          | 4.9%  | $6.20                | $12.83                |

So **the minimum pack is $5**: below it, the 30¢ takes more than a tenth, and at $1 a third. The deploy checks refuse a cheaper pack. Auto top-up helps the same way: it buys a whole pack, never a dollar at a time.

**What a minute must sell for to break even** (1,000 creators, 10 free minutes, buyers buying 75-minute packs):

| Stories per creator a month | 2% buy | 5% buy | 10% buy | 20% buy |
| --------------------------- | ------ | ------ | ------- | ------- |
| 1.5                         | $0.259 | $0.180 | $0.149  | $0.144  |
| 3                           | $0.192 | $0.132 | $0.107  | $0.092  |
| 5                           | $0.151 | $0.107 | $0.088  | $0.077  |

The price is three things over the cost of a minute: Stripe's fee (6–9% on these packs), Cloudflare (17% of a minute's cost), and, most of all, **the free minutes others use**. At 5% buying, each buyer carries nineteen free creators, which more than doubles what a bought minute must cover. On `eleven_v4` the break-even at 5% and 3 stories is $0.237.

**Free minutes a month**, at 5% buying: 5 free breaks even at $0.100 a minute, 10 at $0.132, 15 at $0.156, 20 at $0.178. One account can cost at most $0.41 a month at 10.

**Net a month** at 1,000 creators, 3 stories each, by price per minute:

| Buy | $0.10 | $0.125 | $0.133 | $0.15 |
| --- | ----- | ------ | ------ | ----- |
| 2%  | -$156 | -$114  | -$100  | -$71  |
| 5%  | -$93  | -$20   | +$4    | +$52  |
| 10% | -$28  | +$74   | +$108  | +$177 |

**The recommended defaults,** set in `packages/auth/wrangler.jsonc` and `DEFAULT_PRICING`:

- **10 free minutes a month** (8,600 characters, about three typical stories), refilling on the 1st (UTC), never accumulating.
- **Three packs:** $5 for 35 minutes (14.3¢ a minute), $10 for 75 (13.3¢), $20 for 160 (12.5¢). The middle pack breaks even if one creator in twenty buys, and leaves a little over at one in ten, the costs covered with a little extra that the aims above ask for. A larger pack costs less a minute because Stripe takes less of it.
- **Rounded, 2026-12-08:** $5 for 30 minutes (16.7¢ a minute), $10 for 70 (14.3¢), $20 for 150 (13.3¢). 35, 75 and 160 read as odd numbers to price by, and covering costs has to allow for the costs no model foresees. Each pack now sits above the ~13¢ break-even, by 10–30%, as margin for what the model doesn't see (price changes, re-voicing above 15%, abuse, refunds and chargebacks), and each larger pack is still a little cheaper a minute.
- **Auto top-up** buys when fewer than 5 minutes are left (under two typical stories), the middle pack unless the person picks another, up to $20 a month unless they set their own limit (whole dollars, from the pack's price to $500).
- **Presented as minutes for a price**, never as a markup; the account page says "75 minutes, $10".

**The dominant unknowns,** in order: the share who buy (2% would need about 19¢ a minute), stories per creator, the voice model, and story length. Production keeps an interim 1,200 free minutes until billing is live, so nobody goes silent before there is anything to buy.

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

By an agent: which ElevenLabs plan fits how VizMode uses the service. The account was on Creator, enough for testing and likely not past it; Pro raises concurrency; Scale and Business list no licensing differences, only more custom voices. Every page below was read on 2026-12-08. **Verified** means stated on an ElevenLabs page or measured; **inferred** means my reading. No account setting was changed and no speech was made; the only API calls were two free reads (`GET /v1/user/subscription`, `GET /v1/voices/{Elise}`) with the key in this shell.

### How VizMode uses ElevenLabs (from the code)

- **One request per line.** `POST /v1/text-to-speech/{voice}/stream/with-timestamps?output_format=mp3_44100_128`, model `eleven_v4_turbo` by default, Elise (`EST9Ui6982FZPSi7gCHi`), with `previous_text`/`next_text` for context (`core/src/elevenlabs.ts`). MP3 at 128 kbps works on every plan; 192 kbps needs Creator and PCM 44.1 kHz needs Pro ([API reference](https://elevenlabs.io/docs/api-reference/text-to-speech/stream-with-timestamps)), neither of which we use.
- **How many at once.** A beat's lines are voiced in parallel (`Session.#speak`) through a `SpeechQueue` of 3 (`core/src/speech.ts`, `SPEECH_CONCURRENCY`). Requests refused with 429 or 5xx are retried, up to 7 tries in 30 s, honoring `Retry-After`. A line that still fails plays with captions and is voiced later.
  - **Locally,** one queue per server process (`VIZMODE_TTS_CONCURRENCY`), with the person's own key: VizMode isn't the ElevenLabs customer there.
  - **Hosted,** the queue is a module variable in the story Durable Object's isolate (`mcp/src/story/story-ops.ts`). So it caps one story, or the stories sharing an isolate, at 3. **Nothing caps the fleet:** N stories voicing at once can ask for 3N, and the account's limit is enforced only by ElevenLabs' 429s and our retries (inferred from the code).
- **Caching.** Audio is keyed by a digest of voice, model, the neighboring lines, the spoken text and pace. Hosted, R2 shares it across every story (forks, imports). Only uncached lines are asked for, and only those are metered.
- **Re-voicing.** An edited beat re-voices only its changed lines (and the neighbors whose context changed). A `pronounce` or audience-speed change re-voices every line it touches: a typical story's 24 lines, 3 at a time, about 8 s.
- **Volumes** (from the first model above): 2,250 characters a median story, 15% re-voicing assumed, so about 2,590 voiced; a minute is 860 characters.

### The plans (verified, [pricing](https://elevenlabs.io/pricing) and [API pricing](https://elevenlabs.io/pricing/api))

| Plan       | Monthly (annual) | `eleven_v4_turbo` characters included | TTS concurrency, v4 Turbo       | Self-serve licensing                                |
| ---------- | ---------------- | ------------------------------------- | ------------------------------- | --------------------------------------------------- |
| Free       | $0               | 20,000                                | 2                               | non-commercial only; no Voice Library voices by API |
| Starter    | $6 ($5)          | 150,000                               | 3                               | commercial use; OEM resale prohibited               |
| Creator    | $22 ($18.33)     | 550,000                               | 5                               | same                                                |
| Pro        | $99 ($82.50)     | 2,475,000                             | 10                              | same                                                |
| Scale      | $299 ($249.17)   | 7,475,000                             | 15                              | commercial; OEM allowed to a Business Entity        |
| Business   | $990 ($825)      | 24,750,000                            | 15 (25 on the pricing page)     | same                                                |
| Enterprise | custom           | custom                                | "Elevated", best effort past it | custom, with an OEM Exhibit possible                |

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
| ------------------------------------------ | ----------- | -------- | ---------- |
| 5                                          | 2.1%        | 0.01%    | 0          |
| 10                                         | 7.4%        | 0.1%     | 0          |
| 20                                         | 22%         | 1.3%     | 0.03%      |
| 40                                         | 53%         | 11%      | 1.0%       |
| 60                                         | 75%         | 28%      | 5.4%       |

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
  - **Overage:** Top Ups with a monthly spend cap, Auto Top Up off, so a runaway month pauses voicing rather than billing.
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

## Promo codes (2026-12-08)

By an agent, on branch `promo-codes`. Promo codes give free minutes or a discount, so VizMode can be given to a group, such as a class of teachers, without anyone paying. A code is limited in total uses and in uses per account, so one code, such as TEACHER for 50 uses at once per account, reaches as many people as meant and no more. The capability is in the repository; the codes never are, since a code in a public repository is a code anyone can redeem.

The maintainer decided the design: codes only in production storage; one Durable Object per code; the per-account limit in the person's ledger; free minutes, or a discount on one pack; the fields a code has; the outcomes a person is told; a `review promo` command line; the model never sees a code. This entry records what was built, the details refined and why, and the protocol between the two objects.

### What a code is

- **Kinds:**
  - **Free minutes** (`--minutes`): a ledger entry, never expiring unless the code sets `--expire-days`. They work whether or not billing is on.
  - **A percent off one pack** (`--percent`, 1 to 99).
  - **A fixed amount off one pack** (`--off`, in dollars).
- **Limits and dates:** total uses (`--uses`), uses per account (`--per-account`, 1 by default), and an optional start and end (`--starts`, `--ends`). A day means UTC, from the start of the `--starts` day through the whole of the `--ends` day.
- **Who and state:** whether work accounts may use it (`--work`, off by default), a private note, and paused or active.
- **The name:** letters, digits and single hyphens, 3 to 32, trimmed and upper-cased: `teacher` is TEACHER. That form names the code's object, so the same code is always the same object.

**Refined, and why:**

- **100% off is refused** at creation. A code for a whole pack is a minutes code, and a Checkout below Stripe's 50 cents can't be charged. A discount that would take a particular pack below 50 cents is refused for that pack at checkout, with the reason ("With that code, 35 minutes would cost less than Stripe's smallest charge, $0.50. Choose a larger pack."), and that pack is shown at its full price.
- **Expiring minutes are a separate pot.** Free minutes that never expire join bought minutes, as the maintainer's grants do. Those that expire are their own lot, one per use, spent after the month's free minutes and before bought ones, the soonest to expire first. So expiring minutes are never lost while minutes that would have kept are spent. An expired lot simply stops counting: no entry is written, as no entry is written when a month's free minutes lapse.
- **One field, not two.** The brief asked for "Have a code?" in the Voice minutes section, and a field at the pack choice for a discount. Two fields taking the same thing would make people choose between them. So there is one field for both kinds: beneath the packs where buying is offered, since that is where a discount is used, and a row of its own where it isn't (billing off, or a work account). A discount entered there is applied at the pack choice: each pack shows its price with the code and the price without it struck through, with "SPRING: 20% off one pack." and a way to remove it.
- **The stat over minutes that never expire** is titled by where they came from: "Bought", "Given" (a code's or VizMode's), or "Bought and given". Someone who only redeemed TEACHER shouldn't read "Bought 180 minutes".

### The protocol between the two objects

Each use touches two objects: the code's (`PromoDomain`), which counts every use against the code's total, and the person's (`PersonDomain`), which records it in their ledger and holds the per-account limit. A Durable Object runs one request at a time, but it may take another while it awaits a call to a second object. So neither object's check is enough by itself. Each use goes through four steps, keyed by a random use id:

1. **Pending.** The person's object writes the use, pending, before asking the code anything. Its count of the person's pending and committed uses of the code is their per-account count, so a second redemption of the same code a moment later already sees the first.
2. **Reserve.** The code's object checks the definition, the dates, work accounts and both limits. It counts reserved and committed uses as one, and takes the larger of its own count for the person and the person's object's count. Then it reserves the use, counted at once, or refuses. Its check and its write run with no await between them, so two reservations can never both take the last use.
3. **Decide.** The person's object decides the use, once, from pending to committed or released:
   - **Free minutes:** the ledger entry and the decision are written in one step, with nothing awaited between them.
   - **A discount:** committed when Stripe's webhook says the pack was paid for. Released when the session expires (`checkout.session.expired`), a delayed payment fails (`checkout.session.async_payment_failed`), or the person starts another checkout with the same code. A card refused on Checkout's own page leaves the use held, since the person may try another card there.
4. **Tell.** The code's object is told: committed or released. Both are idempotent, and a committed use is never released.

**Failure:**

- **A lost reply at step 2** (the reservation made, its answer lost): the person's object releases the use and gives it back.
- **A lost call at step 4,** or a person's object that failed between 2 and 3: the code's alarm asks once the use's hold runs out. That is 2 minutes for free minutes; for a checkout, the session's 31 minutes plus 5. The person's object answers what it decided. It decides "released" for a redemption still pending by then, which can then never be committed. A checkout waits for its session to end and then for the webhook, up to Stripe's three days of retries, and is asked again each hour meanwhile.
- **A person's object that failed after step 1, before it asked the code,** leaves a pending use no code holds, so no alarm would ever ask about it. The person's next try of the same code releases any of their pending uses past its hold first, so a lost try never counts against them.
- **A payment that arrives after its use was released** (later than three days) is committed anyway, since the money was taken. The code then counts it past its limit, by one, rather than refuse a paid customer. This is logged without the code. The coordinator confirmed this on 2026-12-08.
- **An account deleted:** before the person's object is emptied, every code their ledger names forgets them. A use of theirs still held is released, and each of their uses loses its person id, so no code's object says who used it. Their committed uses still count against the code's total. So an account made again (the same Google or GitHub sign-in gets the same id) may redeem a once-per-account code again, still within the code's total uses. A code's object that can't be reached stops the deletion, which the person can try again; nothing is deleted with a code still naming them. The coordinator decided this on 2026-12-08: the user wants nothing near GDPR territory. The privacy page's deletion section says it in one sentence.

**Retries:** the page names each try (a UUID). A try sent again after its answer was lost is answered again from the person's object, rather than redeemed twice. Starting a second checkout with the same code expires the first session at Stripe before reserving again. One that was already paid for is refused ("A checkout you began with that code is finishing."). So two tabs can't both pay at the discount on one use.

### Security

A red-team review of billing is under way, and codes are a target. What stops each attack:

- **Concurrency on the counters:** each code is one object, and its check and reservation are one synchronous step. The person's pending row closes the gap between the two objects. Tested with 60 concurrent redemptions of a 50-use code in the unit tests, and 8 of a 5-use code against real Durable Objects in workerd.
- **Replay and idempotency:** use ids are random and scoped to the person; reserve, commit and release are idempotent; a webhook event applies once by id, and a purchase once by PaymentIntent. The page's attempt id makes a resent try answer again. The use id travels in Stripe's metadata, never the code, and only inside events whose signatures verify.
- **The price:** set server-side from the code's object and the pricing, at the moment Checkout is made. The prices the page shows are for display, and nothing the browser sends sets an amount.
- **CSRF:** redeeming is a post to `/account`, behind the same check as every account change (`fromThisSite`: the Origin, or Sec-Fetch-Site, must be the site's), and then the signed-in session. SiteRpc only takes the site's binding, and AuthRpc only vizmode-mcp's.
- **Enumeration:**
  - **Same answer:** a code that doesn't exist and one paused give the same answer, word for word, and a malformed one gives it too.
  - **Nothing written:** an unknown code's object writes nothing, so guesses don't create storage.
  - **Limits:** each person may try 10 codes an hour (their `promo` bucket, exact). Each address may miss 20 times an hour, kept by a SHA-256 digest of the address in the directory, never the address. A try that named a real code gives its turn back, so a classroom on one address redeeming its teacher's code is never stopped.
  - **What a refusal reveals:** other refusals (expired, not started, used up, already used, not for work accounts) do say that a code exists, as the brief's outcomes require. None says a limit or a count.
  - **Timing:** an existing code reads a few more rows than an unknown one. The difference is well under a millisecond against an RPC hop of several, and at 10 tries an hour it can't be measured usefully. I didn't pad it.
- **Work accounts:** free minutes only from a code made with `--work`. Never a discount, since work accounts don't buy (PLAN.md).
- **Logs:**
  - **Where a code travels:** only in a request's body (the maintainer's routes and the site's form), in RPC arguments, in the code's object, and in the person's ledger, where their own history shows it.
  - **Tested:** the workerd suites check that no Worker's log line names any code they used.
  - **The shell:** a code typed on the maintainer's command line is in the shell's history, unless the line begins with a space and the shell drops such lines (zsh's `HIST_IGNORE_SPACE`).
- **The model** has no tool that sees or redeems a code. Redemption is the person's, like sharing.

### Built

- **vizmode-auth:**
  - `src/promo/` (the code's object, its decisions and storage);
  - `src/redemption/` (the person's side and the words they are told);
  - `src/guard/` (the per-address bucket, in the directory);
  - the ledger's `promo` entries and lots (`migrations/credits/0002-promo.sql`);
  - Checkout's discount, expiry and two more webhook events (`billing/`);
  - AuthRpc's `redeemCode`, `buyMinutes` with a code, and the maintainer's `createPromo`, `listPromos`, `promoUses` and `changePromo`;
  - a new Durable Object class, `PromoDomain` (wrangler migration `v3`).
- **vizmode-mcp:**
  - SiteRpc's `redeemCode`, and `buyMinutes` with a code and the request's address;
  - the review routes `/review/promo` (`src/review/review-promo.ts`);
  - `review promo` (`scripts/review-promo.ts`).
- **The site:** the contract's `redeemCode` and `CodeOutcome`, the account page's `redeem` action, and the Voice minutes island's code field, discounted packs and "From codes" stat.

### Verified

No test called Stripe, ElevenLabs or Anthropic.

- **Unit tests,** 37, in `packages/auth/test/promo.test.ts`:
  - concurrent redemptions never past the uses;
  - the per-account limit;
  - start and end dates;
  - pause read as unknown;
  - work accounts;
  - reserve, commit and release idempotent;
  - a lost reservation reply, a lost commit, a person's object that failed between reserving and deciding, and one that failed before it asked the code;
  - expiring minutes spent in order and gone at expiry;
  - a discount reserved, then committed by the webhook or released by expiry, a failed delayed payment, a second checkout, or Stripe unreachable;
  - the minimum charge;
  - late payment;
  - the person's and the address's limits.
- **Workerd,** 15, in `packages/mcp/test/promo.test.ts`:
  - the command line end to end;
  - redemption through SiteRpc;
  - 8 people at once at a 5-use code;
  - unknown and paused identical;
  - `show` by handle;
  - `change`;
  - the address guard;
  - only the app may call;
  - a discount through Checkout and its signed webhooks;
  - an account deleted through the site's Delete: the code forgets it, still counts its use, and the same sign-in, made again, may redeem once more;
  - no log names a code.
- **E2e** in Chromium (`packages/mcp/e2e/promo.e2e.ts`): a mistyped code, free minutes, a discount at the pack choice and on to Checkout, and the row with expiring minutes. axe is clean at 1280 and 390, light and dark. The voice minutes, account and work-account e2e suites pass as before.
- **The whole repository:** `pnpm build`, `check`, `lint` and `test` pass: 2,771 tests after rebasing on main, and the one skipped before.

### Open

- **Deploying** adds the `PromoDomain` class (migration `v3`). Stripe's webhook endpoint must also send `checkout.session.expired` and `checkout.session.async_payment_failed`, and the restricted key needs read on Checkout Sessions (packages/auth/README.md, "Billing"). Free-minutes codes work before billing is on.
- **A look by eye** at the account page's code field and discounted packs (screenshots in the agent's report).

## Stripe review (2026-12-08)

By an agent: whether billing uses Stripe's latest APIs and its practices for metering, and whether Stripe is the system of record. I read the code on the newest billing branch (`worktree-agent-aa0a8864e505b0bc9`: `packages/auth/src/billing`, `credits`, `promo`), this notebook's Credits and Promo codes entries, PLAN.md "Paying for voices", and the site's terms. Every Stripe page cited was read on 2026-12-08. **Verified** means stated on the cited page or seen in our code; **inferred** means my reading. I made no Stripe API call and changed no account. Billing is still off in production (STATUS.md), so nothing below has affected a customer yet.

### The design, from the code

- **Money:** one-time Checkout Sessions (`mode=payment`, hosted page, `price_data`, `payment_method_types[0]=card`, `payment_intent_data[setup_future_usage]=off_session`, `customer`, metadata naming the person, pack, characters and kind). Auto top-up is `POST /v1/payment_intents` with `off_session=true`, `confirm=true` and an idempotency key `vizmode-topup-<person>-<attempt>`. Customers are made under the key `vizmode-customer-<person>`.
- **Events:** a snapshot webhook, HMAC-verified by hand (`stripe-signature.ts`), acting on seven types, applied once by event id and credited once by PaymentIntent. A refund's or dispute's person is read from its PaymentIntent's metadata.
- **Minutes:** the person's append-only ledger in their PersonDomain, checked (with holds) before each line is voiced. Stripe never sees a minute.
- **The client:** hand-written `fetch`, pinned to `Stripe-Version: 2026-11-18.endive`.

### Verdict: Stripe is the master of money, not of minutes

Stripe is the source of truth for whether a payment succeeded, was refunded or disputed, and for the customer and card. It can't be the source of truth for a minutes balance checked before every voiced line. The ledger should stay where it is. Reasons:

- **Billing Credits don't fit (verified).** Credit grants "only apply to subscription items that use metered prices and report usage through Meters". They can't be applied to "one-off invoices that weren't created by a subscription", and "Credits apply to invoices only at the time of finalization." Setup "assumes" a meter, a price and "a subscription" ([billing credits](https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits), [implementation guide](https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits/implementation-guide)). Using them would bring back the subscription the user ruled out on 2026-12-08, and the balance would only move at invoice finalization, not per line.
- **Meters are asynchronous (verified).** "Stripe processes meter events asynchronously, so aggregated usage in meter event summaries and on upcoming invoices might not immediately reflect recently received meter events." Live limits are 1,000 meter events a second, and "one concurrent call per customer per meter" ([recording usage](https://docs.stripe.com/billing/subscriptions/usage-based/recording-usage-api)). Spend and credit-balance alerts are in early access ([alerts](https://docs.stripe.com/billing/subscriptions/usage-based/alerts)).
- **Reads are rationed (verified).** Live mode allows 100 requests a second for the account and 25 for each endpoint. Read requests "must not exceed an average of 500 per transaction" over 30 days, with a minimum of 10,000 a month ([rate limits](https://docs.stripe.com/rate-limits)).
  - **What that means here (inferred):** a balance read per line comes to about 24 reads a story, which is about 550 for a $10 pack's 70 minutes. That is over the allowance for paying users alone, and free users bring reads with no transactions.
  - **The hop:** every check would also add a cross-network round trip, which a Durable Object read doesn't.
- **Stripe recommends local state (verified).** For entitlements: "We recommend you persist these entitlements internally for faster resolution" ([entitlements](https://docs.stripe.com/billing/entitlements.md?dashboard-or-api=api)). Entitlements are on-or-off features tied to subscriptions, not balances.
- **What our ledger does that Stripe has no model for (verified from our code):** a monthly free allowance that refills and never accumulates, promo lots that expire in order, holds while a line is voicing, and an exact single-threaded check. Stripe's own marketing promises "real-time alerts on usage, credit, and spend thresholds" and offers Metronome as an add-on ([usage-based billing](https://stripe.com/billing/usage-based-billing)), but nothing I read offers a synchronous spend check for one-time prepaid balances.

**What to take from Stripe instead:** reconcile against it. A daily job could list the day's succeeded PaymentIntents that carry our `kind` metadata and credit any the ledger lacks. Stripe retries a failed delivery for up to three days ([webhooks](https://docs.stripe.com/webhooks)), and after that only reconciliation would catch a missed event (inferred).

### Gaps, most important first

1. **Every Checkout would fail: `payment_method_types` is gone at our pinned version (verified; a blocker).**
   - **The change:** from `2026-09-30.endive`, "Passing `payment_method_types` as a parameter when you create a Checkout Session now returns a `400` error" ([changelog](https://docs.stripe.com/changelog/endive/2026-09-30/remove-payment-method-types-checkout-sessions)). PaymentIntents lost the parameter too, with error `payment_method_types_no_longer_supported` ([changelog](https://docs.stripe.com/changelog/endive/2026-09-30/removes-the-payment-method-types-parameter-from-payment-intents-and-setup-intents)).
   - **Where it hits us:** `stripe.ts` sends `payment_method_types[0]=card` under `2026-11-18.endive`, and `packages/auth/test/billing.test.ts:738` asserts it. The faked Stripe can't catch a 400 from the real one.
   - **The fix:** replace it with `allowed_payment_method_types[0]=card`, a filter on the dynamically eligible set ([Checkout Session create](https://docs.stripe.com/api/checkout/sessions/create)), and update the test. `chargeSaved` doesn't send the parameter and is unaffected.
   - **Wallets (inferred):** Apple Pay and Google Pay stay available, since they are card payment methods, while Link drops out, since it is its own type.
   - **Before billing goes on:** one manual Checkout in a Stripe sandbox, which is the only check that would have caught this.
2. **Tax: as built, we would sell digital services with no sales tax or VAT and no customer location collected (verified from the code: no `automatic_tax`, no `tax_code`, no address collection).**
   - **What Stripe's docs say (verified):**
     - **UK:** a business based outside the UK "must register in the UK within 30 days of performing the first taxable transaction there", which is one sale to a UK consumer ([UK](https://docs.stripe.com/tax/supported-countries/europe/collect-tax?tax-jurisdiction-europe=united-kingdom)).
     - **EU:** "If your business is based outside the EU, you might need to register to collect VAT from your first sale in an EU country", with non-Union OSS as the single registration ([EU](https://docs.stripe.com/tax/supported-countries/european-union)).
     - **Registrations:** "Stripe Tax only collects tax in jurisdictions where you have an active registration" ([Checkout tax](https://docs.stripe.com/tax/checkout/page)).
     - **Who decides:** Stripe's docs leave where to register to "your tax advisor" ([registering](https://docs.stripe.com/tax/registering)), and so do I.
   - **Option A, Managed Payments (Stripe as merchant of record).** It "handles sales tax, VAT, and GST compliance in more than 80 countries, along with fraud prevention, dispute management, and transaction-level customer support" ([Managed Payments](https://docs.stripe.com/payments/managed-payments)). The fee is 3.5% on top of processing ([pricing FAQ](https://support.stripe.com/questions/managed-payments-pricing)). Eligible codes include `txcd_10105001`, AI as a service, personal use ([eligibility](https://docs.stripe.com/payments/managed-payments/eligibility)). Its catches:
     - **Auto top-up:** it doesn't support "advanced integrations with the Payment Intents API", so auto top-up as built (an off-session PaymentIntent) wouldn't work under it (inferred from that list).
     - **What customers see:** they see Link as the seller ("Sold through Link"), with `LINK.COM*` on statements ([how it works](https://docs.stripe.com/payments/managed-payments/how-it-works)).
     - **Refunds:** Stripe "can issue refunds within 60 days" without asking.
   - **Option B, Stripe Tax on our own Checkout.** On the session: `automatic_tax[enabled]=true`, `line_items[0][price_data][product_data][tax_code]=<code>`, `line_items[0][price_data][tax_behavior]=exclusive|inclusive`, `customer_update[address]=auto` (we pass an existing customer), and `billing_address_collection=auto` ([Checkout tax](https://docs.stripe.com/tax/checkout/page), verified). Other consequences:
     - **Top-ups:** a top-up then needs the [Tax Calculations and Transactions APIs](https://docs.stripe.com/tax/custom) against the saved address (verified that the APIs exist; the PaymentIntent recipe wasn't read in full).
     - **Google Pay:** "To make sure Google Pay is offered… while using Stripe Tax in Checkout, you must collect a shipping address" (verified).
     - **Registrations:** we would file in each jurisdiction ourselves.
   - **The price model:** whichever option, `model.py` has neither tax nor a merchant-of-record fee. Tax-inclusive or exclusive changes what "$10 for 70 minutes" means abroad.
   - **My read (inferred):** for one maintainer selling small packs worldwide, Managed Payments costs less effort than registering for UK VAT and EU OSS. The price is auto top-up or a redesign of it. Either way, decide before billing goes on.
3. **Terms and consent for saving the card and charging it off session (verified requirement; our terms don't meet it yet).**
   - **What Stripe requires before saving or charging a card:** terms stating "the customer's agreement allowing you to initiate a payment", "the anticipated timing and frequency of payments (for example… unscheduled top-ups)", "how you determine the payment amount", "explicit consent… for this specific use", and "a record of your customer's written agreement" ([save during payment](https://docs.stripe.com/payments/advanced/save-during-payment)).
   - **Where we stand:** our terms page still says "VizMode is free for now" and speaks of "a paid plan". Every Checkout saves the card (`setup_future_usage`) whether or not the person ever turns auto top-up on.
   - **What Stripe recommends:** "custom text to link out to any relevant terms regarding the usage of saved payment information", and it points to the EDPB's guidance on storing cards ([Checkout save](https://docs.stripe.com/payments/checkout/save-during-payment.md?ui=full-page)).
   - **The changes:**
     - **Terms:** describe auto top-up: the threshold, the pack, the monthly ceiling, and how to turn it off.
     - **At Checkout:** `custom_text[submit][message]` saying the card is kept for auto top-up per the terms.
     - **Consent:** `consent_collection[terms_of_service]=required`, which needs the terms URL set in the Dashboard (inferred).
     - **Saving:** set `setup_future_usage` only when the person chose auto top-up before paying.
     - **The record:** keep the consent (time, terms version) in the ledger.
4. **Credential-on-file indicator on top-ups (verified).**
   - **The requirement:** "Credential-on-file (CoF) is a card network requirement." For an off-session charge, "make sure you set `stored_credential_usage`". `unscheduled` is for "top-ups" ([save and reuse](https://docs.stripe.com/payments/cards/save-and-reuse)).
   - **The change:** add `payment_method_options[card][stored_credential_usage]=unscheduled` to `chargeSaved`.
   - **The matching save-side `setup_credential_usage`:** not in the Checkout Session API reference I read, so it may not be settable from Checkout. To be checked in a sandbox.
   - **SCA:** with `off_session=true`, "Stripe requests exemptions using customer information from a previous on-session transaction" (verified). Our handling of `authentication_required` (turn auto top-up off and tell the person) is right.
5. **EU and UK withdrawal rights (verified law; what it means for us is inferred, and for the lawyer reviewing this week).**
   - **The rules:** Directive 2011/83/EU gives consumers "a period of 14 days to withdraw" (Art. 9). Digital content loses the right only "if the performance has begun with the consumer's prior express consent and his acknowledgment that he thereby loses his right of withdrawal" (Art. 16(m)). Without that consent the consumer "shall bear no cost" (Art. 14(4)(b)) ([EUR-Lex](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32011L0083)).
   - **Where we stand:** we collect no such consent.
   - **The changes:**
     - **At Checkout:** `consent_collection` with `custom_text[terms_of_service_acceptance][message]` asking for that consent and acknowledgment.
     - **The confirmation:** a receipt that confirms it.
     - **A simpler policy alongside:** refund unused bought minutes on request within 14 days. `CreditsOps.refund` already takes back only what is left.
6. **Receipts (verified; Dashboard settings, not code).**
   - **Turning them on:** "Stripe doesn't email every receipt it creates": turn on Customer emails › Successful payments and Refunds. Receipts go to the payment's customer email in live mode only.
   - **Required details:** legal business name, support address and email, and privacy policy URL.
   - **Invoices:** `invoice_creation[enabled]=true` gives an itemized paid invoice (for EU business buyers), "priced separately" ([receipts](https://docs.stripe.com/receipts)).
   - **Under Managed Payments:** Link sends them instead.
7. **Webhook hardening (verified recommendations).**
   - **Thin events.** Stripe now says "We recommend using thin events instead of snapshot events" and "Create thin event destinations instead of snapshot webhook endpoints" when you have none ([upgrades](https://docs.stripe.com/upgrades)). Our README says to create a snapshot destination.
     - **Why it matters:** thin payloads don't change across API versions. Each event costs one or two reads, of the event and its object.
     - **Our types:** they have `v1.` equivalents ([migration](https://docs.stripe.com/webhooks/migrate-snapshot-to-thin-events)).
     - **When:** since no destination exists yet, choosing thin now saves a migration later. Snapshot pinned to `2026-11-18.endive` still works.
   - **IP allowlisting.** "Use both of these protections: IP allowlisting… Signature verification" ([webhooks](https://docs.stripe.com/webhooks), list at [docs.stripe.com/ips](https://docs.stripe.com/ips)). We rate-limit the route per address at 300 a minute, which could also throttle Stripe's own bursts (inferred). Allowlist Stripe's addresses instead.
   - **Early fraud warnings.** Add `radar.early_fraud_warning.created`. About 40% of Visa and Mastercard warnings become fraud disputes if not refunded. Refunding "is most worthwhile on charges at or below your dispute fee" ([how disputes work](https://docs.stripe.com/disputes/how-disputes-work)). Our packs ($5 to $20) are near or below it (inferred), so refund the unspent part and turn auto top-up off, as a dispute does now.
   - **`charge.dispute.closed`.** A won dispute returns the money, and we never give the minutes back (verified from the code). Small, but fair.
   - **Landing-page fulfillment.** Stripe recommends `success_url=…?session_id={CHECKOUT_SESSION_ID}` and running fulfillment from the landing page too ([fulfillment](https://docs.stripe.com/checkout/fulfillment.md?ui=full-page)). Checkout already "waits up to 10 seconds" for our webhook's answer before redirecting, so this is minor.
8. **Idempotency edge cases (verified rules; the failure paths are inferred from our code).**
   - **The rules:** keys "can be removed… after they're at least 24 hours old. We generate a new request if a key is reused after the original is pruned." Retries "return the saved response, including `500` errors". "Avoid using… personal identifiers" as keys ([idempotency](https://docs.stripe.com/api/idempotent_requests)).
   - **Top-ups:** a top-up whose answer was lost, retried more than 24 hours later at the next spend, and whose webhook also never arrived, would be a second charge.
   - **Customers:** `createCustomer` within 24 hours of an account's deletion and re-creation returns the deleted customer.
   - **The fixes:** use a random key per attempt, stored in the ledger. Before retrying an attempt older than about 20 hours, list the customer's PaymentIntents and match the attempt in their metadata.
9. **Smaller items.**
   - **Keys:** require an `rk_` key in production (`billingOf` accepts `sk_`). Rotate it, and the webhook secret, on a schedule ([keys](https://docs.stripe.com/keys-best-practices)).
   - **Previews to watch, not adopt:**
     - **The Off-Session Payments API:** `cadence: unscheduled` and built-in retries, but it needs `2026-04-22.preview` ([migration](https://docs.stripe.com/payments/off-session-payments/migrate-from-payment-intents)).
     - **Accounts v2 as customers:** "public preview for other Stripe users" ([Checkout save](https://docs.stripe.com/payments/checkout/save-during-payment.md?ui=full-page)).

### What we already do right (verified against the pages above)

- **Hosted full-page Checkout:** Stripe's "Recommended" payment UI ([online payments](https://docs.stripe.com/payments/online-payments)). No card data touches us.
- **The API version:** pinned on every request. `2026-11-18.endive` is the newest GA version, and its section of the changelog has no breaking changes ([changelog](https://docs.stripe.com/changelog), [upgrades](https://docs.stripe.com/upgrades)).
- **Signature verification:** as Stripe specifies. Only `t` and `v1` are used, debug entries are ignored, the comparison is constant time, any `v1` may match while a secret rolls, the tolerance is 300 s (the libraries' default), and the raw body is verified before parsing ([webhooks](https://docs.stripe.com/webhooks)).
- **Duplicates and order:** events are applied once by id, purchases credited once by PaymentIntent (Stripe warns of "two separate Event objects" for one change), nothing depends on order, and refunds or disputes that arrive before their payment are kept.
- **Failures and scope:** a failure answers 500 so Stripe retries, and the route listens only to the event types it needs.
- **Off-session top-ups:** `off_session=true` and `confirm=true` with idempotency keys; declines and `authentication_required` stop auto top-up and tell the person; there is a monthly ceiling; one top-up runs at a time.
- **Pricing and session creation:** prices are set on the server only. Checkout creation is rate-limited per person, as the API reference asks ("protect your Session-creation endpoint"). Discounted sessions expire in 31 minutes, inside Stripe's 30-minute-to-24-hour range.
- **Keys and deletion:** a restricted key is recommended in the README, with right-sized permissions. Deleting an account deletes the Stripe customer, detaching the card.
- **Minutes in our own ledger:** matches Stripe's advice to persist entitlements locally. Billing Credits' prohibited uses (gift cards, stored value, third parties) don't apply to us either way.

### Open

- **The blocker:** fix gap 1, then run one sandbox Checkout and one sandbox top-up before billing goes on.
- **For the user:** merchant of record (Managed Payments, without auto top-up as built) or Stripe Tax with our own registrations, decided with a tax advisor. The tax code, and inclusive or exclusive pricing, follow from that.
- **For the lawyer (week of 2026-12-07):** the payment and auto top-up terms, the withdrawal consent wording, and the refund-within-14-days policy.
- **Not verified:** whether Checkout shows its own save-card disclosure for `setup_future_usage`; whether `setup_credential_usage` can be set through Checkout; Stripe Tax's fee; the current US dispute fee.

## Running out of voice minutes, built (2026-12-10)

By an agent, on branch `upgrade-voice-minutes`, from the approved design (branch `design/upgrade-mockups`, `packages/site/design/upgrade/DECISIONS.md`, commit `ad2be0ac`). Every surface shows what the server says, and nothing runs on a timer.

### Where the state comes from

- **The person's minutes:** vizmode-auth's `Minutes` (`usage/usage.ts`): `ok`, `low` at `LOW_VOICE_MINUTES` (5) whole minutes or fewer, or `out` at none. It also carries what is left of every pot less what is being voiced, the month's free share and allowance, when they refill, whether the person may buy, and about how many typical stories are left (`STORY_MINUTES`, 2.5). `LOW_VOICE_MINUTES` moved here from vizmode-mcp's `usage-text.ts`, which re-exports it, so the player, the menu, Account and the readout share one threshold.
  - **To the site:** `siteVisitor` answers it. The person's object is already asked once per page for who is signed in, so the header's badge costs no new round trip.
  - **To a story:** every voice admission answers it, and `minutesOf` asks for it when a view opens (at most every 5 s, one read at a time). A grant or purchase found there lifts a pause for want of minutes.
  - **To Account:** `CreditsView` gains `state` and `stories`.
- **The story's lines:** core's `Session.voice()`.
  - **Held:** lines with no voice that aren't being made and didn't fail.
  - **Voicing:** lines without voice when the story was opened or played (`revoice`) whose speech is being made now.
  - **How it travels:** the owner's views get it as `voice` in their state: the site's owner page (`viewerState`) and Claude's view (`scene_view_state`, its stamp included). A live socket also gets a `voice` message when it changes. A shared, published or exported story never carries it.

### What changed on the way

- **Revoicing:** `Session.revoice` was guarded by `meter.note()`. That is the readout's said-once line, so calling it both skipped a revoice while a low line was unsaid and used the line up. It now checks `meter.paused()`.
  - **On a play:** the meter asks again first (`recheck`), so minutes bought since a pause began voice at the next play rather than after the 5-minute recheck.
  - **On opening:** a view opening (`Session.opened`) asks where the minutes stand and voices what it can, as `content()` already did for the site's player.
- **Auto top-up:** gone from Account (#182 drops it), with its words and tests. Its backend and `setAutoTopUp` stay until #182 removes them.
- **The readout:** its out and low lines are the design's drafts, with variants where the user can't buy (no link) or has no free minutes. The text test's ceiling went from 320 to 480 characters, since the paused line now says what to tell the user and how often.
- **The guide sentence:** the design put it "under narration", but `scene_guide` has no narration topic. It is in the manual's WORKFLOW, beside the line on what to write in chat.
- **"Get more minutes":**
  - **In Claude:** it opens Account through the host.
  - **On the site:** the frame asks the page (relay op `account`), which goes to `/account#minutes` in the same tab. The story can't name the address, as links.ts requires.
- **On a phone:** the page opens the sheet (relay op `minutes`) from the voice state it relayed itself, never from what the frame says.
- **The working number:** the e2e runs with the design's 15 free minutes. `DEFAULT_PRICING` still gives 10 until the price is settled.
- **Words not drafted in the design**, for cases the mockups don't show:
  - minutes left from bought ones ("4 minutes are left, …");
  - no free allowance;
  - under a minute ("Under a minute left");
  - billing off, where Account's out line drops "or you buy minutes".

### Verified

- **The suite:** `packages/mcp/e2e/voice-minutes.e2e.ts` drives every state through the hosted test stack, in Chromium and WebKit, at a desktop's width and a phone's, light and dark. It uses the test voice slowed by a new test fault (`voice-ms`), so a story being voiced stays so long enough to see. axe finds nothing in any state, in the page or in the player's frame.
  - **Healthy:** nothing in the player, no badge, no menu row.
  - **Low:** a long beat spends all but 5½ minutes. The pill says "5 minutes left", with its sheet (the frame's popover on a desktop, the page's sheet on a phone), the blue badge and the menu's row, and Account says "About two stories' worth."
  - **Out:** a beat in a second reply spends exactly what is left, and three lines show captions. The player shows "Captions only" and its sheet, and its button goes to `/account#minutes`. The badge turns orange, the row says "None left until January 1", and Account's line is calm. In Claude, the earlier reply's view shows no pill and the latest shows it, its sheet and its link.
  - **Visitors:** the story shared by link shows none of it.
  - **A maintainer's grant:** the opened story shows "Voicing this story" in every player and in Claude's view, then no pill.
  - **Bought through Checkout:** Account says "Thank you. Your 70 minutes are here. …".
- **The live socket:** the stack's port carries no WebSocket, so the site's pages there learn the voice state as they open. The `voice` messages are checked in host-local's `meter.test.ts`, and Claude's view, which polls, follows them live in the e2e.
- **Side by side with the mockups** (`design/upgrade-mockups`): the bar, the pill, both sheets, the badge, the row and Account match. The differences come from the test data (a different story, long captions, "Bought and given 139" after the grant and a purchase) or from the player's existing behavior: WebKit's Play overlay, no Fullscreen on a WebKit phone, and a keyboard press's focus ring.
- **Fixed on the way:**
  - **The low pill's name:** it was "5 voice minutes left this month", which axe refused because a name must hold what the button shows. It is now "Voice minutes: 5 minutes left".
  - **The menu's line on a highlight:** its quieter line failed contrast on the highlight (4.4:1), so on a highlighted menu line it moves a step toward the ink (components.css).
- **Also run:** the credits, sharing, account, interface and share-view e2e suites. The credits suite lost its auto top-up steps. share-view now takes its host harness from `e2e/claude-view.ts`.

## Narration on request (2026-12-11)

By an agent, on branch `narration-on-request`, from the coordinator's design, which rests on one principle: **spending voice minutes is the owner's decision, made where they see the cost; only new beats spend automatically.** It replaces the 2026-12-10 entry's revoicing, its pill and its sheet. The "Narrate new beats" switch was built beside it, on branch `narration-switch`, and merged.

### What was removed, and why

- **Voicing on opening and playing.** `Session.revoice`, called from `opened`, from `receive` on a play (after the meter's `recheck`), from the story object's first opening and from the site player's `content()`, voiced every line without audio once minutes were back. It spent minutes the owner never chose to spend, on stories they might never play again. Gone, with `SpeechMeter.recheck`.
- **The story's alarm voicing lines left for want of minutes.** A refusal for minutes that ended within the hour (the month's turn) set the alarm, which narrated the whole story. Now only the hourly limit sets it, and the alarm voices only lines whose speech failed or waited on that limit (`Session.retry`).
- **Publishing voicing the story.** Submitting to the gallery called `narrate()` behind the owner's back. Now it says: "Gallery stories are always narrated, and 3 lines have no narration yet. Narrate the story from the captions button on its player, then publish again." (`publishUnvoiced` went with it.)
- **The pill and its sheets** ("Captions only", "N minutes left", "Voicing this story"), in the bar and as the site's phone sheet, and the sandbox view's "Add narration" sheet. The person's minutes stay where they were: the account badge, the menu's row and Account.

### Where the state lives

- **Why a line has no narration** is kept on the line, in the story's own record, hosted and local alike: `LineEntry.unnarrated`, one of `out` (minutes ran out), `off` ("Narrate new beats" was off), `sandbox` (committed through the sandbox endpoint), `none` (the host had no voice, as a local install without a key) or `failed` (its speech failed, or waited on the hourly limit). It goes once the line is voiced. Lines from before carry none, and nothing voices them unasked either.
- **What is voiced without asking:** a new beat's lines (a replaced beat is a new commit); lines whose speech failed (`failed`, and not a failure this session knows retrying won't change); and lines a change to the lexicon or the audience took the voice from. Nothing else.
- **The meter's admission says why** it held lines back (`SpeechGrant.held`: `out`, `off`, or `failed` for the hourly limit), and the lines keep it. The switch is read where admission is decided, in vizmode-auth's `admit`: unasked voice with the switch off is refused as `off`, holding and spending nothing.
- **The story's narration for its owner** (core's `ViewerVoice`, rebuilt): whether the host speaks, the lines with none and none on their way, how many for each reason, what narrating them would send the voice in characters, a request under way (`narrating: {done, total}`), and the owner's minutes where metered. It reaches the owner's views as before (the site's owner page, Claude's view, its stamp included) and now the local window too, and a `voice` message when it changes. A sandbox request tells the views nothing.

### "Narrate this story"

- **The request:** `Session.narrateStory()` voices every line with no narration and none on its way, admitted and metered as a beat is, but `asked`, so the switch doesn't hold it back. Asked again while under way, it is the same request; each line is voiced once. What the minutes don't cover is left with captions, kept as `out`, and the popover then says so.
- **How it arrives, always through the owner's authenticated view:** `POST /api/sessions/:id/narrate` (viewer-api.ts, from the app's own origin; host-local's server, from its own page), and the hidden app tool `scene_view_narrate` for Claude's view. Through the sandbox endpoint the host has no voice, so the request voices nothing, and its view never offers it. The site's framed player asks the page, which holds the session's source (relay op `narrate`).

### The captions button and its popover

The captions (CC) button always opens a popover, as a television's subtitles button opens a menu; "c" turns captions on and off directly, as video players' do. Its name is "Captions and narration" (a visitor's, "Captions"). The popover is rows, so a "Voice" row can join the switch later.

- **The captions switch, always.** A line with no narration always shows its words, since they are its narration then; the switch governs the lines that have a voice. Beneath it, where no narration section says so: "Always on for lines with no narration.", or "Always on while muted."
- **While lines have no narration** (the owner's views, and the sandbox's), a small yellow badge on the button, in the latest view of a conversation only, and the button's name says why: "Captions and narration: 3 lines have no narration". Then a section under a hairline, with the badge's dot beside its state:

| Who and where                      | State                                                         | Reason                                                                                                                                                                                                                                                                                    | Action                                                                                           |
| ---------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Owner, minutes enough              | "3 lines have no narration", or "This story is captions-only" | "Your voice minutes ran out when they were made." · "Narration was off when they were made." · "They were made with the captions-only version of VizMode." · "They were made with no voice set up." · "Their narration couldn't be made." (of one line, or the whole story: "it was")     | **Narrate this story**, "About 2 min of your 38"                                                 |
| Owner, not enough                  | the same                                                      | the same                                                                                                                                                                                                                                                                                  | **Get more minutes**, "Needs about 6 min. You have 2 left." (nothing where the person can't buy) |
| Being narrated                     | "Narrating this story"                                        | —                                                                                                                                                                                                                                                                                         | a progress bar, "1 of 3 lines"                                                                   |
| Sandbox view                       | the same                                                      | "This version of VizMode makes no narration. Narrate this story on its page, or add the full VizMode as a custom connector."; where some lines are narrated, "…makes no narration, though narration made with the full VizMode still plays. …" (the sandbox's own sheet's words, trimmed) | **Open on vizmode.ai** (the share popover's sign-in link to the story's page)                    |
| Local, no key or `VIZMODE_TTS=off` | the same                                                      | "Narration is off on this computer."                                                                                                                                                                                                                                                      | none                                                                                             |
| Local, with a key                  | the same                                                      | its reason                                                                                                                                                                                                                                                                                | **Narrate this story**, no cost line                                                             |
| Visitor                            | no badge, no section                                          | —                                                                                                                                                                                                                                                                                         | —                                                                                                |

- **On a phone, on the site,** the owner's popover is the page's own sheet, titled "Captions and narration", as Share's is: its narration is worded from the state the page relayed, its switch turns the frame's captions through the relay, and its button asks the page's source. Elsewhere it is the frame's popover.
- **Decided against:** a badge for visitors (captions just show); a quiet "Some lines have captions only" line for them (the coordinator's revision gives them the switch alone); the cost on the local button (no minutes are spent there); the switch's hint repeated under a narration section (the popover then overflowed a reply's view on a phone).

### Downloads and exports

An export narrated the whole story first (`narrate()` in host-local's `exportPage`, the hosted `export-ops`, and core's video), spending minutes, or the local key's credit, without a word. Now an export waits for narration under way (`Session.speechDone`) and narrates nothing; lines without narration show captions in it.

- **The local window's Share menu**, where lines lack narration: the state ("This story is captions-only"), **Narrate first** (with its cost where minutes are counted: "About 1 min of your 38"), then "Or download with captions, as" over the web page and the video. While it is being narrated, "Narrating this story" with its progress.
- **The site's share sheet, for the owner** (its Download view): "Lines with no narration download with captions. To narrate them first, use the captions button on the player." The site makes its video in the browser from the narration there, and its web page from the server's export, which no longer narrates.
- **What the download rows say they hold**, by state: fully narrated, "Plays offline, narration and captions" and "With its narration and captions"; not, "Plays offline" and "With captions", the note above saying the rest; for a visitor, whose page can't tell, "Plays offline, as it plays here" and "As it plays here, with captions".
- **The story page's label**, for its owner, replacing "Voiced" / "Not voiced": "Narrated", "20 of 23 lines narrated" or "Captions only", from counts each story now tells its studio (`lines`, `narrated`, studio migration 0009); "Not all narrated" for a story whose counts its studio wasn't yet told.
- **`scene_export`'s answer**, where lines lack narration: "3 lines have no narration, so they show captions in it. To narrate them first, the user presses "Narrate this story" under the captions button in the player, which says what it costs; then export again."

### Claude's side

- **Paused (out):** "… Once the free minutes refill on January 1, or the user gets more at …, new beats are narrated again, and the user can narrate these lines from the player's captions button. Tell the user once …".
- **Off,** said once until narration is on again: "off: the user turned off "Narrate new beats" on their account, so new lines show captions and spend no voice minutes. They can narrate this story from the captions button in the player, or turn narration back on at …/account#minutes. Mention it only if the user asks why there is no voice; keep building."
- **The lines,** while paused: "voice: no narration: b3 l1, l2 (voice is paused, as its own voice line says). They play with captions, and VizMode does not voice them later on its own: the user can narrate the story from the captions button in the player. Nothing needs to be sent or committed again."

### The sandbox

Merged with branch `sandbox-endpoint` (`/unvoiced` became `/sandbox`, commit `1880e543`). Its mark (`sandbox.ts`'s `sandboxNow`) sets `Host.sandbox` in story-ops.ts's `hostOf`, and its view's meta tag (`SANDBOX_META`) the viewer's `sandbox` option. Its "Captions only" pill and sheet folded into the popover: the reason is its sheet's words, trimmed, and the action is the story's page, where its owner can narrate this story now, rather than the connector, which narrates only new lines. Its two closed paths stay closed: opening a story's session voices nothing for anyone (so the object's own work no longer needs a quiet opening), the alarm retries only `failed` lines, which a sandbox beat never has, and a report that spends no voice starts no auto top-up. `scene_view_narrate` is registered on both endpoints; through the sandbox it voices nothing.

### Voices

Merged with branch `voices-groundwork` (`8ec47b42`): each story has a voice, and each line records the voice that made it. A line narrated in another voice than the story's plays, in that voice; the story's narration counts it as `otherVoice`, and its cost with the rest. Where no line lacks narration, the popover says "2 lines are in another voice", with no reason, since one voice is all the catalog has. "Narrate this story" narrates those lines too, keeping their old audio, which plays, until the new lands; nothing else voices them.

### Verified

- **Unit tests:** host-local's `narration.test.ts` (no retroactive voicing, out of minutes and from disk; a lexicon change voicing only the lines it took the voice from; the request, asked, with its progress, once however often asked; partial, minutes running out; narration off; the sandbox; no voice on this computer; a failed line retried and an `out` one not), mcp's `narration-request.test.ts` (the same through the hosted stack: the switch off, said once, narrated by hand and spent once; the sandbox narrating nothing; minutes back, opened and played, nothing spent until asked), viewer's `narration.test.ts` (every state's words), auth's six on the switch, and story-voice's lines in another voice narrated by hand.
- **The gate, on the branch with origin/main merged** (`85bd08ae`'s descendant `5b3541f8`: the sandbox, voices, #199, #200): `pnpm build`, `check` and `lint` exit 0; `pnpm test`, 3,626 tests, 3,625 passed and 1 skipped; every hosted e2e suite at once, 67 of 67; narration and the sandbox again for their pictures, 7 of 7; the local window's narration and the app, 33 of 33.
- **Earlier, under the full load of other sessions' runs** (load average near 300), narration's e2e timed out waiting on menus and sheets; it now waits for a popover to close before the menu opens, for the share sheet to land before its row is pressed, and a minute for the badge as a page loads.
- **axe** finds nothing in any state: the page and the player's frame, Claude's view, the local window, the popover and the phone sheet, in Chromium and WebKit, desktop and phone, light and dark.
- **Pictures** of every state, looked at one by one, in the session's scratchpad: `player-*` (the site), `chat-*` (Claude's view), `local-*` (the local window), `switch-*` (the menu and Account).

### The switch on Account alone

The account menu carried "Narrate new beats" as a switch line, beside Voice minutes. It was taken out: a setting changed rarely belongs on the Account page, and the menu is for going places. The switch is now the Account page's row alone, working as before (a form that posts, so it works before script). With it went the design system's `MenuSwitch`, built only for that line, and the `NARRATE_CHANGED` event that kept the two in step. The menu is the handle, Voice minutes while low or out, My stories, Account and Sign out.

### Left open

- **The changelog** has an entry, "Narration when you choose", pictured from a local window with a meter standing in for the hosted one.

## Billing under Managed Payments (2026-12-12)

By an agent, for #182: billing made ready to turn on, all but what needs the owner's Stripe keys. Billing is still off everywhere. No Stripe account or object was made and no request reached Stripe's API; the tests fake it. Every Stripe page below was read on 2026-12-12, as Markdown from `docs.stripe.com/<page>.md`. **Verified** means the quoted page says it, or our code or tests show it; **inferred** means my reading.

### Decided before this work

- **Managed Payments** (Stripe as merchant of record), decided 2026-12-08, for tax: Stripe collects and remits sales tax and VAT, which one maintainer selling small packs worldwide would otherwise register for country by country.
- **No auto top-up:** Managed Payments doesn't support "advanced integrations with the Payment Intents API", so the off-session charge auto top-up made can't run under it. The low-balance reminders take its place.

### What the docs say, and what follows

**Enabling it** (verified, [Build a Checkout integration](https://docs.stripe.com/payments/managed-payments/set-up)): "To enable Managed Payments, set `managed_payments[enabled]` to `true`." It needs "an API version of `2025-03-31.basil` or later"; ours is `2026-11-18.endive`. The one-time example is `mode=payment` with `managed_payments[enabled]=true`.

**The tax code** (verified, [eligibility](https://docs.stripe.com/payments/managed-payments/eligibility)): "You must assign an eligible tax code ... for each product sold with Managed Payments." `txcd_10105001` is in the eligible table: "Artificial Intelligence as a Service (AIaaS) - Cloud Based - Personal Use ... Access to artificial intelligence tools (such as LLMs, image generators, or chatbots) hosted entirely on the provider's servers and accessed via a web browser or mobile app." Narration a model voices on our servers, bought by a person for their own stories, fits it (inferred).

- **Inline prices** (verified, [Update your Checkout integration](https://docs.stripe.com/payments/managed-payments/update-checkout)): "If you create your products inline when creating your Checkout Session, include `tax_code` in the `product_data` object", with a one-time example using `line_items[0][price_data][product_data][tax_code]`. So we still make nothing in Stripe ahead of time.

**Payment methods, and Link** (verified, [Update your Checkout integration](https://docs.stripe.com/payments/managed-payments/update-checkout), "Remove unsupported parameters", one-time payments):

- **What it removes:** `excluded_payment_method_types`, `adaptive_pricing`, `payment_method_configuration` and `payment_method_types`, because "Managed Payments controls the payment methods available in the Checkout Session using dynamic payment methods to display the most relevant payment methods to your customer."
- **`allowed_payment_method_types`:** the review's fix for gap 1. It isn't in that table, but it is a filter on those same dynamic methods ([Checkout Session create](https://docs.stripe.com/api/checkout/sessions/create): "this acts as a filter on the dynamically computed set of eligible payment methods"). So we send none of the four, and not it either (inferred).
- **What customers can pay with** (verified, [How Managed Payments works](https://docs.stripe.com/payments/managed-payments/how-it-works)): "customers can pay with cards, Apple Pay, Google Pay, or Link, and select local payment methods"; "Managed Payments checkout pages use Link for the transaction".
- **Link:** it isn't lost, as the review feared for `allowed_payment_method_types=card`. It is both a way to pay and the seller ("The customer sees Link as the merchant of record").
- **Gap 1 is closed:** no payment method parameter is sent, so the `400` the review found at our pinned version can't happen (verified by the client test that lists every parameter sent).

**Also removed under it** (verified, same table): `automatic_tax`, `tax_id_collection`, `customer_update[name]` and `[address]`, shipping, Connect fields, `custom_text[submit][message]` ("Managed Payments doesn't support custom text alongside the payment confirmation button"), `invoice_creation`, `payment_intent_data.statement_descriptor`, `statement_descriptor_suffix` and `receipt_email`. We sent none of them. The client test asserts that none is sent, nor `setup_future_usage`.

**What it allows, which we keep** (verified unless marked):

- **`customer`:** "If you provide the ID of an existing ... customer when you create the Checkout Session, that object is updated with any changes to the customer's name or billing address."
- **`metadata` and `payment_intent_data[metadata]`:** not in the unsupported table, and our events need them (inferred to be allowed).
- **`expires_at` and `client_reference_id`:** likewise (inferred).

**Tax on top, or included** (verified, set-up page, "Configure the tax behavior of your prices"): "Managed Payments uses the tax behavior specified on your price. If you don't specify the price's tax behavior, Managed Payments adds tax on top of the price you set, by default." We set `price_data[tax_behavior]=exclusive` on every session, so the code says what the Dashboard's default would otherwise decide. Why exclusive:

- **The margin:** the packs sit 10 to 30% above break-even (2026-12-08). VAT of around 20% taken out of an inclusive price would put the $5 pack below cost in Europe.
- **The page says so:** the Account page's "Buy minutes" hint now reads "Paid once through Stripe, which adds sales tax or VAT where it applies."
- **To revisit:** EU law expects consumer prices shown with VAT included. Under Managed Payments, Checkout shows the full price before payment. Whether our Account page's "$10" must already include VAT is for the lawyer (inferred). Changing it is one parameter.

**Currency** (verified, [Adaptive Pricing](https://docs.stripe.com/payments/currencies/localize-prices/adaptive-pricing?payment-ui=stripe-hosted)): Adaptive Pricing "is always enabled for Managed Payments".

- **Amounts stay in dollars:** "The Checkout Session and the underlying PaymentIntent objects reflect what your customer paid in your integration currency and amount."
- **Refunds:** "You can issue a refund in your integration currency".
- **What the ledger keeps:** the amount charged, tax included, in US cents (`amount_total`, `amount_received`). Refunds include tax ("the refund includes any sales tax the customer paid", how it works), so a refund's share of that is the pack's share, as `takeBack` computes it.

**Receipts, disputes, refunds and deletion** (verified, how it works):

- **Receipts:** "Stripe always sends receipts, invoices, and any refund or credit note notifications directly to the customer after payment ... These emails are sent from Link. Your receipt settings in the Dashboard don't affect these emails." Gap 6's Dashboard steps no longer apply; the business details' support email does (README, Billing, step 2).
- **Refunds:** "Stripe can issue refunds within 60 days of the original transaction in certain cases," approved automatically by default. Such a refund reaches us as `v1.charge.refunded`, which takes back what is left.
- **Disputes:** "Stripe handles disputes for you", "If we determine that you're unlikely to win a dispute, we might accept it instead of countering it."
- **Customer deletion:** a customer may ask Stripe to delete their data, which "Deletes their data from any data objects ... This includes the ... Customer, PaymentMethod, Invoice, PaymentIntent ... and Charge objects." Then a later refund or dispute event couldn't be traced to the person through the PaymentIntent's metadata, and their minutes would not be taken back (inferred; rare, and in the customer's favor).

**Withdrawal rights** (gap 5; verified, eligibility, "Ongoing eligibility"): "Consumer protection compliance: Stripe applies applicable consumer protection requirements, such as regional cooling off periods where required." The sale's contract is Link's, and its "checkout page footer displays standardized payment terms" (how it works).

- **No consent at Checkout:** so we add no `consent_collection` withdrawal consent of our own. It would ask the buyer to waive, on our behalf, a right the seller of record administers. Whether a custom ToS consent checkbox is allowed under Managed Payments isn't documented either (inferred; for the lawyer).
- **Our part:** any refund, Link's within the cooling-off period included, takes back the minutes left unspent. The terms now say "Link applies any right to cancel a purchase that the law gives you where you live."

### What changed, gap by gap

1. **`payment_method_types` (the blocker): gone.** Checkout sends `managed_payments[enabled]=true` and no payment-method parameter (`src/billing/stripe.ts`).
2. **Tax:** Managed Payments, `tax_code=txcd_10105001`, `tax_behavior=exclusive`. Payments are counted tax included.
3. **Consent to save a card for off-session charges:** moot, since nothing is saved now. `setup_future_usage` is gone.
   - **Terms:** the terms' "Paid plans" ("VizMode is free for now") is now "Voice minutes": free minutes each month, packs paid once, Link as seller, prices before tax, receipts from Link, cancellation rights per Link, and minutes taken back on a refund or chargeback. It is true before billing goes on as after ("When we offer more minutes to buy").
   - **Privacy:** its Stripe paragraph names Link as seller, and the billing address Stripe receives. Its deletion paragraph no longer mentions auto top-ups or a saved card.
   - **The delete dialog:** it says "your customer record at Stripe if you bought any" instead of "any card saved with Stripe".
   - **For the lawyer:** both pages are dated December 12, 2026.
4. **Credential-on-file indicator:** moot; nothing is charged off session.
5. **Withdrawal rights:** Link's to apply (above). No Checkout consent added, for the reasons above.
6. **Receipts:** Link's (above). The README's steps now set the support email, and the terms and privacy URLs in Checkout settings.
7. **Webhooks** (`src/billing/billing-routes.ts`, `billing.ts`, `billing-ops.ts`):
   - **Thin events.** The route takes a notification's id and type only ([Migrate to thin events](https://docs.stripe.com/webhooks/migrate-snapshot-to-thin-events): the notification's "`id` identifies the event. `type` tells your application what happened"). For a type acted on, it reads the event back with `GET /v2/core/events/:id` (verified, [Retrieve an Event](https://docs.stripe.com/api/v2/core/events/retrieve), with `Stripe-Version: 2026-11-18.endive` in its example) and refuses one whose type isn't the one notified. Then it reads the object at our own path for that type (`OBJECTS` in `stripe.ts`), in its latest state: "Retrieve the resource at `related_object.url` ... The resource's latest state, not its state at event time."
     - **The types** (verified in the [thin event catalog](https://docs.stripe.com/api/v2/core/events/event-types)): `v1.checkout.session.completed`, `.expired`, `.async_payment_failed`, `v1.payment_intent.succeeded`, `v1.charge.refunded`, `v1.charge.dispute.created`, `.closed`, and `v1.radar.early_fraud_warning.created`.
     - **Dropped:** `payment_intent.payment_failed`, which only auto top-up used.
     - **Latest state, in our favor:** a dispute's opening read after it closed in our favor takes nothing, whatever order the events come in.
   - **`v1.radar.early_fraud_warning.created`.** The share of the payment whose minutes are left unspent is refunded through `POST /v1/refunds`. Those minutes are taken back first, so none can be spent while Stripe answers. A warning that is no longer `actionable` ("not received a dispute and has not been fully refunded", [EFW object](https://docs.stripe.com/api/radar/early_fraud_warnings/object)) is ignored. [How disputes work](https://docs.stripe.com/disputes/how-disputes-work): "A significant number of Visa and Mastercard early fraud warnings become fraud disputes if you don't refund the payment."
     - **Refused or failing:** a refusal from Stripe (already refunded or disputed) ends the plan, and that refund's or dispute's own event settles the rest. A failure answers 500 for a retry.
     - **Not yet credited:** a warning on a payment not credited yet also answers 500, to come again.
   - **`v1.charge.dispute.closed`.** The [Dispute object](https://docs.stripe.com/api/disputes/object) lists the statuses. With `won`, `warning_closed` ("An inquiry closed without becoming a formal dispute") or `prevented`, what the chargeback took is given back, once, as a ledger entry of kind `restore`, shown as "Restored". `lost` keeps it. A chargeback still waiting for its payment to be credited is dropped instead.
   - **IP allowlist.** [Webhooks](https://docs.stripe.com/webhooks): "IP allowlisting: Stripe sends webhook events from a set list of IP addresses. Configure your server or firewall to only accept webhook requests from these addresses."
     - **The list:** the fifteen at [docs.stripe.com/ips](https://docs.stripe.com/ips), "Webhook notifications", are `STRIPE_WEBHOOK_IPS`. Any other address gets 403 when the issuer isn't loopback http. Stripe gives "seven days' notice through that mailing list before making changes" (README step 3).
     - **The rate limit:** the per-address limit (`WEBHOOK_LIMIT`, 300 a minute) is gone from the route, the Env and both configs.
     - **The body cap:** down from 512 to 64 KB, since thin notifications are small.
   - **Landing-page fulfillment** (the review's minor item): not added. The Account page already reads the minutes again after `?billing=done` until the webhook's purchase appears, and with thin events Checkout's redirect no longer waits on our answer to an event it carries in full (inferred).
8. **Idempotency.** [Idempotent requests](https://docs.stripe.com/api/idempotent_requests): "we suggest using V4 UUIDs ... Avoid using sensitive data (for example, email addresses or personal identifiers) as idempotency keys"; "Stripe automatically removes keys after they're at least 24 hours old. If you reuse a key after Stripe removes it, Stripe treats the request as new."
   - **Customers:** made under a random UUID kept on the account (`CreditAccount.customerKey`, `customerKeyAt`), reused within the hour, dropped when a customer is linked, when Stripe refuses it (`idempotency_error`, as when the email changed), and when billing is forgotten. An account deleted and made again (the same sign-in, so the same person id) asks under a new key and never gets back the deleted customer. After the hour a lost answer could leave one unused customer, with no card and no payment.
   - **Refunds:** each early fraud warning's refund is planned once in `FraudRefund`, under a random UUID that is also in the refund's metadata. A retry older than 20 hours first lists the payment's refunds for that key (`findRefund`) rather than trusting Stripe to remember it.
   - **Top-ups:** the review's double-charge case is gone with auto top-up.
9. **Keys.** In production (an https issuer) only a restricted key turns billing on. An `sk_` key leaves it off, and the log says why once (`billingOf`). The deploy plan's "Billing:" line says a restricted key is needed, since a deploy can't read a secret's value. The README lists the key's permissions and says to rotate it and the signing secret periodically ([keys best practices](https://docs.stripe.com/keys-best-practices): "Rotate secret API keys periodically").

### Auto top-up, removed

- **vizmode-auth:**
  - **The code:** `chargeSaved` and `TopUpParams`; `topUp`, `topUpDue`, `settle`, `setAutoTopUp`, `saveCard`, `defaultPack` and `TOPUP_PENDING_MS`; the `auto` purchase kind and its `attempt`; `payment_intent.payment_failed`; `setup_future_usage` on Checkout; the `Notice` type; `TopUpSetting` and `CreditsOutcome`; `AuthRpc.setAutoTopUp`; the top-ups started from `admitWork` and `reportUsage`.
  - **The pricing:** `topUpBelowMinutes` and `defaultCeilingCents` with their vars, `VIZMODE_TOPUP_BELOW_MINUTES` and `VIZMODE_TOPUP_CEILING_CENTS`; and `MAX_CEILING_CENTS`.
  - **The schema:** migration `credits/0006-managed-payments.sql` drops `CreditAccount`'s `paymentMethod`, `autoTopUp`, `autoPack`, `autoCeilingCents`, `topUpAttempt`, `topUpStartedAt`, `topUpProcessing`, `notice` and `noticeAt`, and `CreditEntry.auto`. Billing never ran in production, so they hold nothing. The drops run on Durable Object SQLite in the workerd tests.
- **vizmode-mcp:** `SiteRpc.setAutoTopUp`; the deploy checks on the two vars; `review minutes`' "auto top-up" clause.
- **The site:**
  - **The contract:** `autoTopUp`, `notice`, `CreditsNotice`, `TopUpSetting`, `CreditsOutcome` and `setAutoTopUp`, and the history kind `auto` and its words "Auto top-up".
  - **The page:** the `autotopup` action, `ceilingCents`, and `.minutes-topup`'s styles.
  - **The stand-in** auto top-up.
  - **The copy:** in the terms, the privacy page and the delete dialog.
- **The tests:** credits.test.ts's two top-up suites (16 tests), billing.test.ts's top-up client and failure tests, the workerd suite's top-up steps, and site-security's ceiling checks. In their place, tests that nothing is left:
  - the client has no off-session charge;
  - the view has no `autoTopUp` or `notice`;
  - the site's `setAutoTopUp` route is gone;
  - the `autotopup` form action is refused;
  - an old `kind: "auto"` payment is not this service's;
  - the migration drops the columns and keeps the minutes.
- **The docs:** PLAN.md, the auth, mcp and site READMEs.

The low-balance notices (`Minutes.state` `low` and `out`, the account badge, the menu's row, Account's lines, the model's readout) are untouched.

### Tests

The fake Stripe (`auth/test/stripe.ts`) and the workerd suites now speak thin events: signed notifications, and the event and object read back from the fake API.

- **Fixtures known before the stack starts:** static fixtures name the payer by the person id the stand-in derives from their email (`mcp/test/stripe-fixtures.ts`).
- **Fixtures known only once it runs** (a promo code's random use id in a session's metadata): a test adds them through vizmode-auth's `POST /test/fixtures`. That path exists only under the tests' network guard with a loopback issuer, and production's routes never send it to the Worker.

**Run** (none against Stripe, ElevenLabs or Anthropic):

| Suite                                                                          | Result                                      |
| ------------------------------------------------------------------------------ | ------------------------------------------- |
| vizmode-auth, all of it                                                        | 320 of 320, billing.test.ts's 61 among them |
| vizmode-mcp's `billing`, `promo`, `account` and `production` tests, in workerd | 60 of 60                                    |
| the site's tests                                                               | 206 of 206                                  |
| `pnpm check`, `pnpm lint`                                                      | clean                                       |

- **Not run here:** the full suite and the e2e suites, the coordinator's gate. The e2e helpers (`minutes-stack.ts`'s `paid`, `site-security.e2e.ts`) were moved to thin events and typecheck. The Account page was pictured through the same stack in Chromium, light and dark, desktop and phone: the new hint, and a history with "Restored". "Returned after a dispute", tried first, wrapped on a phone.

### The one step left, which needs the owner's Stripe keys

In a Stripe sandbox, with Managed Payments activated there and a restricted test key with the README's permissions:

1. **Listen:** run `stripe listen --forward-thin-to localhost:8788/stripe/webhook --thin-events "*"`, and put its secret and the key in `packages/auth/.dev.vars`.
2. **Buy:** in `pnpm dev`, buy the 70-minute pack on the real Checkout page, with `4242 4242 4242 4242` and an address abroad. Check that tax is added on top, that Link is the seller, and that the minutes arrive.
3. **Refund:** refund it from the Dashboard, and check the minutes are taken back.
4. **Discount:** repeat with a discount code.

That one run checks what no test here can. It is the only check of everything below marked unverified.

### Not verified

- **Thin notifications are signed** with the same `Stripe-Signature` scheme as snapshot events (inferred: the docs describe one scheme for all webhook endpoints).
- **Under Managed Payments, Stripe accepts:** `price_data[tax_behavior]`, `payment_intent_data[metadata]` and `expires_at` (none is in the unsupported list).
- **The restricted key's permissions:** their exact names, and whether reading v2 events needs one of its own.
- **Events under Managed Payments:** whether early fraud warnings and dispute events are sent for its transactions, since Stripe handles fraud and disputes itself. Our handlers are harmless if they never come.
- **The thin event's `related_object.type` strings** for v1 objects. We don't rely on them: the object's path comes from the event's type, and its own `object` field is checked.
- **Pricing:** Managed Payments' fee (3.5% on top of processing, per the 2026-12-08 review) is still not in `model.py`. On the $10 pack that is 35¢ more, about 9.4% in all with Stripe's processing; on the $5 pack, about 12.4%.

## A tamper-evident audit trail for billing (2026-12-12)

By an agent, for #183: billing actions get tamper-proof, immutable audit logs (2026-12-08), so any change to a person's minutes or money can be shown afterward to be what happened. Billing is still off everywhere. No Cloudflare resource was made, and no request reached Stripe's or ElevenLabs' APIs; the tests fake both. Every page cited was read on 2026-12-12. **Verified** means the page says it, or our code or tests show it; **inferred** means my reading.

### Decided before this work

By the coordinator, from the issue: hash-chain the credit ledger; anchor the chain's head daily in a write-once R2 bucket, built but not made (the bucket is the owner's call); reconcile daily against Stripe and ElevenLabs, recording discrepancies and acting on none; `review audit` to verify and show it all.

### What is chained, and how

- **Every ledger entry** (`CreditEntry`): free grants, purchases, spends, refunds (a chargeback's take and an early fraud warning's included), restorals, the maintainer's grants and promo minutes. That is every change to anyone's minutes or money; there are no other kinds.
- **The hash** (`src/credits/credits-chain.ts`): SHA-256 of a canonical encoding, a JSON array in fixed order of the encoding's version, the ledger's pseudonym, `seq`, `at`, `kind`, `pot`, `month`, `chars`, `cents`, `paymentIntent`, `note`, `lot`, `expiresAt` and `prevHash`. Integers, strings and nulls only, which JSON writes one way. The first entry links to 64 zeros.
- **Appended in the same synchronous run** as whatever decided it (`CreditsSql.insertEntry` numbers the entry after the last and links it). The ledger's operations never wait (credits-ops.ts's rule): what they read is what they write against, and two appends can't both link to one entry. An `await` on WebCrypto's asynchronous digest would let another request into the Durable Object between reading the last entry and writing the next, and keeping the guarantee would then need a lock round every one of the seven appending functions and their callers. So SHA-256 is synchronous, by `@noble/hashes` (an audited pure-JavaScript implementation).
  - **Corrected the same day:** the first build used a hand-written SHA-256, checked against Node's. That was replaced: an audited library is the smaller risk.
  - **One SHA-256:** `util/crypto.ts` now uses noble's for everything, its stored-secret digests and constant-time comparison included, which became synchronous with it. Before, it held a WebCrypto one too.
- **The pseudonym** (`ledgerOf`): SHA-256 of the person's id and the time of the ledger's first entry. It names no one outside their object, so the directory's copy and the anchor hold nothing personal. Its time makes an account deleted and made again under the same sign-in (the same person id) a new ledger whose chain begins again, not a closed ledger written to again.
- **What a broken chain says** (verified by test/audit.test.ts):
  - an entry changed is caught at itself ("changed");
  - changed and hashed again, at the next ("it links to another entry than #3");
  - deleted, at the next, naming the gap;
  - reordered, at the first moved;
  - the first entry removed, everywhere (the pseudonym changes);
  - the last entries removed leave a shorter chain that verifies alone, and is caught against the directory's copy.

### The migration

`credits/0007-chain.sql` adds `prevHash` and `hash`. Then its step in code, `CreditsSql.sealChain`, hashes every entry already there in order, as if each had been appended so. It runs in the same synchronous run as the SQL and before the migration is recorded (`Migration.then`, new in `util/migrations.ts`), so the two commit together, once. The seal attests entries from then on, not before: what an entry said until it was sealed is whatever it said then. Production's ledgers hold free grants and the maintainer's grants, since billing never ran.

### The directory's log

Each PersonDomain tells the DirectoryDomain every entry the log doesn't hold yet (`AuditTold`, `AuditOps.tellLedger`), after each change that moves minutes or money: usage reported, a Stripe event applied, an early fraud warning, a code redeemed, a grant. A month's free grant, written when the minutes are first read, is told with the next of those. Telling never stops the change; a telling that fails is told with the next. Deleting an account tells the rest and then closes the ledger.

- **The log** (`AuditLog`, `src/audit/`): every entry told, whole, under its pseudonym, in the order told, each row linked to the one before by its own hash (the row's place, the row before, the event, the ledger, the entry's number and hash, and when it was told).
- **Checked as it comes:** an entry that doesn't hash to its hash, or doesn't link to the last one logged of its ledger, is logged as told and recorded as a discrepancy. One told again with another hash is not logged again, and is recorded.
- **So a ledger rewritten whole,** every hash made again to match, verifies alone and disagrees with the log at the last entry the log holds of it (tested). Rewriting the log too breaks the log's own chain or, rehashed whole, disagrees with an anchor (tested).
- **Retention, for the lawyer:** the log keeps a deleted account's money entries under a pseudonym nothing else links to a person once the account is gone. Keeping transaction records is usually what tax law asks; whether a pseudonymous ledger kept after erasure is right under the GDPR is the lawyer's question, not a hold.

### The anchor, and the owner's step

Once a day the log's head is written to `anchors/<day>.json` in an R2 bucket under a bucket lock (`AuditOps.anchor`): its row count and the last row's hash, with how many ledgers and entries it holds. It is a count and a hash, naming no one. The write is `If-None-Match: *`, so a second run the same day leaves the first; a locked object refuses it in any case. `review audit` reads every anchor back and checks that the row it names still has the hash it names.

What R2's [bucket locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) page says (verified):

- **What they do:** they "prevent the deletion and overwriting of objects in an R2 bucket for a specified period — or indefinitely"; "Once a rule update succeeds, changes to protected objects are blocked from that point on. This includes overwrites, deletes ...".
- **How a refusal looks:** "A single-object S3 API request blocked by a bucket lock rule fails with HTTP `409` and the `ObjectLockedByBucketPolicy` error code ... The lock check runs before conditions on the object being written, such as `If-None-Match`". That is why the anchor looks again before calling a refused write a failure.
- **What they don't do:** the page documents removing a rule (`wrangler r2 bucket lock remove`, or the dashboard). **A lock binds the Worker, which has no way to change rules, not the account's admins.** To hold against them too, the anchor hashes `review audit` prints would have to be kept somewhere else as well.

**What the owner makes** (packages/auth/README.md, "Billing", step 8):

- **The bucket:** `vizmode-audit-anchors`, default location.
- **One lock rule:** named `anchors-ten-years`, prefix `anchors/`, age-based retention of **3,650 days** (`--retention-days 3650`).
- **Why ten years:** an anchor is worth what the records it attests are worth, for as long as they must be kept. Accounting records are kept up to ten years in the strictest places we sell to (inferred: Germany's §147 AO and §257 HGB keep books ten years; the US IRS asks three to seven). An anchor names no one, so keeping it that long keeps nothing personal, and a year's anchors are 365 objects of about 250 bytes.
- **Why age-based, not indefinite:** an indefinite rule never lets the anchors go; ten years is a decision that ends. An admin can remove either, so neither is stronger against one.
- **Why the binding is commented out** in `wrangler.jsonc`, at the top level and in `env.production`: a deploy makes any bucket a binding names that the account lacks (vizmode-mcp's wrangler.jsonc says so of `vizmode-media`), and that one would have no lock. Uncomment both once the bucket and its rule exist (the deploy's checks compare the two lists), deploy, and run `review audit run --yes` for the first anchor.

### Reconciliation

The daily run (vizmode-mcp's `scheduled`, cron `17 3 * * *`, production only; or `review audit run --yes`) reconciles the day two days back, so the span compared around it is wholly past.

**Stripe** (`AuditOps.reconcileWithStripe`, `audit-reconcile.ts`):

- **Which API:** Managed Payments' transactions are the account's own, listed with the rest. [How Managed Payments works](https://docs.stripe.com/payments/managed-payments/how-it-works), "Reports" (verified): "View your Managed Payments transactions in the Dashboard alongside your other transactions, and filter them by transaction type. Access detailed records in the Dashboard or with the API." Its reports' `fee` "includes both Stripe fees and withheld tax"; the amount is gross, tax included, as the ledger counts it.
- **The call:** [List all balance transactions](https://docs.stripe.com/api/balance_transactions/list) (verified): `GET /v1/balance_transactions` with `created` as an interval, at most 100 a page, newest first, `starting_after` for the next. `expand[]=data.source` gives each its charge, refund or dispute, and so its `payment_intent`.
- **What counts:** by [reporting category](https://docs.stripe.com/reports/reporting-categories) (verified): `charge` (types `charge` and `payment`), `refund` (`refund` and `payment_refund`), `refund_failure`, `dispute`, `dispute_reversal`. Fees and the rest move no minutes.
- **Matching:** every PaymentIntent touched on the day by either side is compared over the day and one either side, since a payment late on one day may be credited on the next: what was paid, refunded, and taken by a chargeback less what one won gave back. Each difference is a discrepancy naming the PaymentIntent; a run repeated records nothing twice.
- **With billing off:** skipped, and said.
- **The key:** reading balance transactions needs the restricted key's Balance read (README step 4, added). The permission's exact name is unverified, as the others' were.

**ElevenLabs** (vizmode-mcp's `src/audit/audit-daily.ts`, which holds the key; `reconcileVoice` in vizmode-auth):

- **The endpoint:** `GET /v1/usage/character-stats` with `metric=tts_characters`, `include_workspace_metrics=true`, `breakdown_type=none`, `aggregation_interval=day`, the window in ms from 00:00:00 to 23:59:59 ([reference](https://elevenlabs.io/docs/api-reference/legacy/usage/get), verified, including "To include the last day of the window, the timestamp should be at 23:59:59 of that day").
- **It is deprecated** (verified, same page): "For self-serve workspaces, use /v1/workspace/analytics/query/usage-by-product-over-time instead". That one ([reference](https://elevenlabs.io/docs/api-reference/analytics/workspace/usage)) "Returns credit usage broken down by product type", in `columns` and `rows` whose names it doesn't document. Credits are deducted "at a plan-specific rate" (2026-12-08, above), and the ledger counts characters, so the deprecated endpoint is the one that answers what we can compare. If it stops answering, the run records "failed" with ElevenLabs' status, never a discrepancy; moving to the new one is then a change to that one function.
- **The comparison:** characters billed that day against the ledger's spends written that day. They agree within 2% or 2,000 characters, whichever is more (`VOICE_TOLERANCE`): some voice is never a person's to spend (the curated studio's imports), and a spend is written when its story reports it, which can fall on the next day.

### `review audit`

`pnpm --filter @vizmode/mcp review audit [--log-only] [--json]`, and `review audit run --yes`, which makes the daily run now:

- **The log,** verified row by row: each row in place, linked, and hashing to its hash; each entry hashing to its own and linked to its ledger's last; nothing after a close.
- **Every person's own chain** against it, visited through Cloudflare's API as the census's backfill is (production only; `--log-only` skips it): breaks, disagreements with the log, entries not yet told, and ledgers the log holds open that no object holds.
- **Every anchor** in the bucket, checked against the log, the latest shown; the latest daily runs; the discrepancies, the newest first.
- **The exit:** 1 when anything fails to verify. Discrepancies are listed for the maintainer to judge and don't change it.

### Tests

None calls Stripe, ElevenLabs or Anthropic.

| Suite                                                                                                            | Result                                           |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| vizmode-auth, all of it                                                                                          | 358 of 358, `test/audit.test.ts`'s 38 among them |
| vizmode-mcp's `audit` (9) and `billing` (17, one new: the log of a whole billing run verifies, in workerd) tests | pass                                             |
| vizmode-mcp's `production`, `promo`, `account`, `census-counts`, `deletion` and `credit` tests                   | pass                                             |
| `pnpm check`, `pnpm lint`                                                                                        | clean                                            |

- **vizmode-auth's `test/audit.test.ts`:**
  - SHA-256 against Node;
  - the chain: append and verify, an entry changed, changed and rehashed, deleted, reordered, the first removed, a ledger made again;
  - the migration: sealed as if appended, continued, run once, an empty ledger;
  - the log: told once, forged entries recorded, a told entry changed, rows changed or removed, a close;
  - a person's chain against the log: agrees, rewritten whole, last entries removed;
  - the anchor, in a fake bucket that refuses overwrites both ways a lock can (null under `If-None-Match`, or a thrown 409): unbound, written, written again, a failed write, and anchors checked against a log rewritten or cut short;
  - reconciliation with fixtures for both sides, and the daily run and report.
- **vizmode-mcp's `test/audit.test.ts`:** the ElevenLabs request and its answers, from recorded bodies; the daily run; the CLI's output.

### Not verified

- **ElevenLabs:** that `metric=tts_characters` with `include_workspace_metrics=true` counts what the account is billed (characters, not credits); whether the time axis is in seconds or ms (both are read); whether production's key may read usage, if it is a key restricted to speech.
- **Stripe:** the restricted key's permission for balance transactions, by name; that `expand[]=data.source` gives `payment_intent` on Managed Payments' `payment` transactions as on cards'; that Managed Payments' balance transactions are in USD, as its PaymentIntents are (one that isn't is recorded as a discrepancy).
- **R2:** whether a Worker binding's `put` under a lock throws or answers null; the docs describe the S3 API, and the fake covers both.
- **Production:** none of it has run there. The first deploy migrates each person's ledger as it wakes, sealing a handful of entries each. The log fills as people next spend, buy or are granted minutes, so until then `review audit` lists people's entries not yet told.
- **A flake, not this change's:** vizmode-mcp's `census.test.ts` failed once ("a draft never shown leaves the counts") while `pnpm check` ran alongside it, and passed run again alone; it counts stories, not ledgers.

**2026-12-12, night: the anchors' bucket made.** `vizmode-audit-anchors` was created with its one lock rule, `anchors-ten-years` on `anchors/` for 3,650 days (`wrangler r2 bucket lock list` shows it enabled), and `AUDIT_ANCHORS` bound at the top level and in `env.production`, at the owner's word to make it rather than wait for them.

**2026-12-13: the first anchor, and a gap that was the log's.** The first `review audit run` wrote `anchors/2026-12-13.json` over an empty log, and reconciled 2026-12-11's voice as "ElevenLabs billed 46,883 characters; the ledger spent 0". I first put it down to local `vizmode serve` sharing the key; wrong: the local key is another account, and the reconciliation reads the log, which held none of the 841 entries the ledgers had written before it existed (a ledger tells only with its next change). `review audit tell --yes` (new) has every person's object tell the log now: 841 entries from 7 records; rerun, 2026-12-11's voice matched exactly, 46,883 against 46,883. Today's anchor, locked, still attests the empty log; the next attests the 841. The recorded discrepancy stays in the audit's history, as recorded ones do.
