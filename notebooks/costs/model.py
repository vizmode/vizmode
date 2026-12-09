"""VizMode hosted-service cost model (issue #104).

Run:  python3 -I model.py              # writes tables.md beside this file
      python3 -I model.py stories=6 tts=0.08 allowance=20000   # override any assumption
      python3 -I model.py credits         # the credits model: writes credits.md
      python3 -I model.py credits buy_share=0.1 free_min=15    # with its own assumptions

The subscription model (the first, 2026-12-06) is kept for comparison;
the credits model (2026-12-08) is the one the service is priced by.

Every assumption is in ASSUME below, with where it came from. Money is
US dollars per month unless a name says otherwise.
"""

import math, os, sys
from statistics import NormalDist

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------------------------------------------------------- assumptions
ASSUME = {
    # Narration, measured from ~/.vizmode/sessions (measure.py, narration.json):
    # 34 voiced stories, median 2,249 chars, mean 2,233, p90 3,363, max 4,856.
    "chars": 2250,            # characters narrated per finished story
    "revoice": 0.15,          # extra characters re-voiced by edits (measured ~0% in
                              # one-shot test sessions; 15% assumes real iteration)
    # ElevenLabs, dollars per 1,000 characters, same on every API plan
    # (elevenlabs.io/pricing/api; confirmed on this account: 30,057 credits
    # for 137,708 v4 Turbo characters on Creator = $0.040 / 1K).
    "tts": 0.04,              # eleven_v4_turbo (today's model); eleven_v4 is 0.08
    "el_min": 22.0,           # smallest ElevenLabs plan assumed (Creator); usage
                              # below it still costs this much
    # Usage across creators.
    "stories": 3.0,           # mean stories made per active creator per month
    "spread": 1.0,            # lognormal sigma of stories per creator (1.0: the
                              # top 10% make ~3.6x the mean; top 1% ~10x)
    "voiced": 1.0,            # share of a free creator's stories voiced (hosted voices
                              # each beat as it commits, so ~all until the cap; 0.5
                              # if voice were opt-in)
    "paid_uplift": 1.5,       # a paying creator voices this much more once unlimited
    # Plan design.
    "allowance": 10000,       # free voiced characters per account per month
    "ceiling": 250000,        # fair-use ceiling on "unlimited" (chars/month)
    "convert": 0.05,          # share of active creators who pay
    "price": 5.0,             # monthly price
    "annual_share": 0.0,      # share of payers on annual billing (10 months' price)
    # Stripe (stripe.com/pricing): 2.9% + 30c a card charge, Billing 0.7%.
    "stripe_pct": 0.029 + 0.007,
    "stripe_fixed": 0.30,
    # Plays and publishing.
    "plays": 10,              # plays per story over its first month (author + shares)
    "publish": 0.10,          # share of stories published to the gallery
    "review": 0.04,           # Claude review of one published story (Sonnet 5.5,
                              # ~16K tokens in with 8 contact sheets, ~1K out)
    # Fixed monthly costs.
    "cf_base": 5.0,           # Workers Paid
    "other_fixed": 0.0,       # domain, email, etc. (not modeled; add your own)
}

# Cloudflare unit prices (developers.cloudflare.com, read 2026-12-06): (included per month, price per unit)
CF = {
    "worker_req": (10e6, 0.30 / 1e6),
    "cpu_ms": (30e6, 0.02 / 1e6),
    "do_req": (1e6, 0.15 / 1e6),
    "do_gbs": (400e3, 12.50 / 1e6),
    "do_rows_w": (50e6, 1.00 / 1e6),
    "do_gb_month": (5, 0.20),
    "r2_a": (1e6, 4.50 / 1e6),
    "r2_b": (10e6, 0.36 / 1e6),
    "r2_gb_month": (10, 0.015),
    "kv_read": (10e6, 0.50 / 1e6),
    "log_gb": (50, 0.25),             # Observability ingestion, from 2026-12-01
    "log_gb_month": (10, 0.10),       # storage at 7-day retention = ingest * 7/30
    "dyn_worker_day": (1000, 0.002),  # unique Dynamic Worker per day
}

# Cloudflare units for one story created (6 beats, 25 lines), from packages/mcp:
# ~40 MCP calls (each: Worker + auth RPC + KV token read + 2 studio RPCs + 1 story
# fetch), engine jobs in Dynamic Workers (validate 40-200 ms, cold start ~100 ms),
# 2 R2 puts per voiced line, poster redraws, whole-record SQLite rewrites per save.
PER_STORY = {
    "worker_req": 105, "cpu_ms": 3500, "do_req": 190, "do_gbs": 4.5,
    "do_rows_w": 1000, "r2_a": 60, "r2_b": 30, "kv_read": 80,
    "log_gb": 300 * 1.2e3 / 1e9, "dyn_worker_day": 5,
    # Kept: SQLite record ~0.3 MB; R2 audio ~2.5 MB + exported page ~3.5 MB + poster.
    "do_gb_stored": 0.3e-3, "r2_gb_stored": 6.2e-3,
}
# One play of a story (page, state, live socket, 25 audio fetches, poster).
PER_PLAY = {
    "worker_req": 30, "cpu_ms": 60, "do_req": 62, "do_gbs": 0.13,
    "do_rows_w": 40, "r2_b": 27, "log_gb": 90 * 1.2e3 / 1e9, "dyn_worker_day": 0.2,
}


def cf_cost(stories, plays, months_kept=1.0, marginal=False):
    """Cloudflare usage cost for a month. marginal=True ignores the included amounts."""
    use = {k: 0.0 for k in CF}
    for k, v in PER_STORY.items():
        if k in use: use[k] += v * stories
    for k, v in PER_PLAY.items():
        if k in use: use[k] += v * plays
    use["do_gb_month"] = PER_STORY["do_gb_stored"] * stories * months_kept
    use["r2_gb_month"] = PER_STORY["r2_gb_stored"] * stories * months_kept
    use["log_gb_month"] = use["log_gb"] * 7 / 30
    total, parts = 0.0, {}
    for k, (free, price) in CF.items():
        billable = use[k] if marginal else max(0.0, use[k] - free)
        parts[k] = billable * price
        total += parts[k]
    return total, parts


# ------------------------------------------------------------ usage spread
def quantiles(mean, sigma, n=2000):
    """n equal-probability usage levels of a lognormal with this mean."""
    mu = math.log(mean) - sigma * sigma / 2
    nd = NormalDist()
    return [math.exp(mu + sigma * nd.inv_cdf((i + 0.5) / n)) for i in range(n)]


def month(a, creators):
    """One month's money for `creators` active creators under assumptions a."""
    per_story = a["chars"] * (1 + a["revoice"])
    q = sorted(quantiles(a["stories"], a["spread"]))
    n = len(q)
    cut = int(round(n * (1 - a["convert"])))        # heaviest users are the ones who pay
    free_q, paid_q = q[:cut], q[cut:]
    free_chars = sum(min(s * a["voiced"] * per_story, a["allowance"]) for s in free_q) / n
    paid_chars = sum(min(s * a["paid_uplift"] * per_story, a["ceiling"]) for s in paid_q) / n
    stories = creators * a["stories"] * (1 + a["convert"] * (a["paid_uplift"] - 1))
    chars = creators * (free_chars + paid_chars)
    tts = max(chars / 1000 * a["tts"], a["el_min"])
    plays = stories * a["plays"]
    cf, _ = cf_cost(stories, plays)
    review = stories * a["publish"] * a["review"]
    cost = tts + cf + a["cf_base"] + review + a["other_fixed"]
    payers = creators * a["convert"]
    # Revenue after Stripe: monthly payers pay each month; annual payers pay 10x once a year.
    m_net = a["price"] * (1 - a["stripe_pct"]) - a["stripe_fixed"]
    y_net = (10 * a["price"] * (1 - a["stripe_pct"]) - a["stripe_fixed"]) / 12
    net_per = (1 - a["annual_share"]) * m_net + a["annual_share"] * y_net
    revenue = payers * net_per
    # Break-even monthly price (monthly billing): payers * (P*(1-pct) - fixed) = cost
    be = (cost / payers + a["stripe_fixed"]) / (1 - a["stripe_pct"]) if payers else float("inf")
    # Cost a single paying user brings, and what a free user costs.
    return {
        "creators": creators, "payers": payers, "stories": stories, "chars": chars,
        "tts": tts, "cf": cf + a["cf_base"], "review": review, "cost": cost,
        "revenue": revenue, "net": revenue - cost, "breakeven": be,
        "free_user_tts": free_chars * (n / max(len(free_q), 1)) / 1000 * a["tts"],
        "paid_user_tts": paid_chars * (n / max(len(paid_q), 1)) / 1000 * a["tts"],
    }


def worst(a, creators):
    """Every free account voices its whole allowance; every payer hits the ceiling."""
    payers = creators * a["convert"]
    free = creators - payers
    tts = (free * a["allowance"] + payers * a["ceiling"]) / 1000 * a["tts"]
    stories = (free * a["allowance"] + payers * a["ceiling"]) / (a["chars"] * (1 + a["revoice"]))
    cf, _ = cf_cost(stories, stories * a["plays"])
    cost = tts + cf + a["cf_base"] + a["other_fixed"]
    m_net = a["price"] * (1 - a["stripe_pct"]) - a["stripe_fixed"]
    return {"free_tts": free * a["allowance"] / 1000 * a["tts"],
            "paid_tts": payers * a["ceiling"] / 1000 * a["tts"],
            "cost": cost, "revenue": payers * m_net, "net": payers * m_net - cost}


# ------------------------------------------------------------------- output
def money(x):
    if x == float("inf"): return "n/a"
    s = f"{abs(x):,.0f}" if abs(x) >= 100 else f"{abs(x):,.2f}"
    return ("-$" if x < 0 else "$") + s


def table(head, rows):
    out = ["| " + " | ".join(head) + " |", "|" + "|".join("---" for _ in head) + "|"]
    out += ["| " + " | ".join(str(c) for c in r) + " |" for r in rows]
    return "\n".join(out)


def main(argv):
    a = dict(ASSUME)
    for arg in argv:
        k, v = arg.split("=", 1)
        if k not in a: sys.exit(f"unknown assumption {k}; known: {', '.join(a)}")
        a[k] = float(v)
    md = ["# VizMode hosted cost model: tables", "",
          "Generated by model.py. Assumptions: " + ", ".join(f"{k}={v:g}" for k, v in a.items()), ""]

    # 1. Unit costs.
    per_story_chars = a["chars"] * (1 + a["revoice"])
    cf1, parts = cf_cost(1, 0, marginal=True)
    cfp, _ = cf_cost(0, 1, marginal=True)
    md += ["## 1. Unit costs (marginal, past Cloudflare's included amounts)", "",
           table(["What", "eleven_v4_turbo", "eleven_v4"], [
               ["Voice for a median story (2,250 chars)", money(2.25 * 0.04), money(2.25 * 0.08)],
               ["Voice for a p90 story (3,363 chars)", money(3.363 * 0.04), money(3.363 * 0.08)],
               ["Voice for the longest story (4,856 chars)", money(4.856 * 0.04), money(4.856 * 0.08)],
               ["Voice per minute of narration (~861 chars)", money(0.861 * 0.04), money(0.861 * 0.08)],
           ]), "",
           table(["Cloudflare item", "per story created"], sorted(
               ([k, f"${v:.5f}"] for k, v in parts.items() if v > 0), key=lambda r: -float(r[1][1:]))
               + [["**total per story created**", f"**${cf1:.4f}**"], ["total per play", f"${cfp:.6f}"]]), ""]

    # 2. Main grid.
    rows = []
    for creators in (100, 1000, 10000):
        for conv in (0.02, 0.05, 0.10):
            b = dict(a, convert=conv)
            r = month(b, creators)
            cells = [f"{creators:,}", f"{conv:.0%}", f"{r['payers']:,.0f}", money(r["tts"]), money(r["cf"]),
                     money(r["review"]), money(r["cost"])]
            for p in (3, 5, 8, 10):
                cells.append(money(month(dict(b, price=p), creators)["net"]))
            cells.append(money(r["breakeven"]))
            rows.append(cells)
    head = ["Active creators", "Pay", "Payers", "Voice", "Cloudflare", "Reviews", "Total cost",
            "Net at $3", "Net at $5", "Net at $8", "Net at $10", "Break-even price"]
    md += [f"## 2. Monthly cost, and net after Stripe, by price (model {'v4 Turbo' if a['tts'] < 0.06 else 'v4'})", "",
           table(head, rows), ""]
    b8 = dict(a, tts=0.08)
    rows = []
    for creators in (100, 1000, 10000):
        for conv in (0.02, 0.05, 0.10):
            b = dict(b8, convert=conv)
            r = month(b, creators)
            cells = [f"{creators:,}", f"{conv:.0%}", f"{r['payers']:,.0f}", money(r["tts"]), money(r["cf"]),
                     money(r["review"]), money(r["cost"])]
            for p in (3, 5, 8, 10):
                cells.append(money(month(dict(b, price=p), creators)["net"]))
            cells.append(money(r["breakeven"]))
            rows.append(cells)
    md += ["## 3. The same on eleven_v4 (best quality, twice the price per character)", "",
           table(head, rows), ""]

    # 4. Free allowance: what it buys and what it risks.
    rows = []
    for allow in (5000, 10000, 20000, 40000):
        mins = allow / 14.35 / 60
        st = allow / per_story_chars
        w = [worst(dict(a, allowance=allow), c) for c in (100, 1000, 10000)]
        rows.append([f"{allow:,}", f"{mins:.0f} min", f"{st:.1f}",
                     money(allow / 1000 * 0.04), money(allow / 1000 * 0.08)]
                    + [money(x["free_tts"]) for x in w])
    md += ["## 4. Free allowance: what it buys, and the worst case (every free account at its cap, v4 Turbo)", "",
           table(["Free chars/month", "Narration", "Median stories", "Max cost per free account (v4 Turbo)",
                  "(v4)", "Worst case, 100 creators", "1,000", "10,000"], rows), ""]

    # 5. Fair-use ceiling on unlimited.
    rows = []
    for ceil in (100000, 150000, 250000, 500000):
        rows.append([f"{ceil:,}", f"{ceil / 14.35 / 3600:.1f} h", f"{ceil / per_story_chars:.0f}",
                     money(ceil / 1000 * 0.04), money(ceil / 1000 * 0.08)])
    md += ["## 5. Fair-use ceiling: what one payer at the ceiling costs in voice", "",
           table(["Ceiling chars/month", "Narration", "Median stories", "Cost (v4 Turbo)", "Cost (v4)"], rows), ""]

    # 6. Worst case under the recommended plan.
    rows = []
    for creators in (100, 1000, 10000):
        for conv in (0.02, 0.05):
            w = worst(dict(a, convert=conv), creators)
            rows.append([f"{creators:,}", f"{conv:.0%}", money(w["free_tts"]), money(w["paid_tts"]),
                         money(w["cost"]), money(w["revenue"]), money(w["net"])])
    md += [f"## 6. Worst case: every free account at {a['allowance']:,.0f} chars and every payer at {a['ceiling']:,.0f}", "",
           table(["Creators", "Pay", "Free voice", "Paid voice", "Total cost", "Revenue", "Net"], rows), ""]

    # 7. Sensitivity: break-even price at 1,000 creators, each assumption low/high.
    base = month(a, 1000)["breakeven"]
    tests = [("tts", 0.04, 0.08, "voice model: v4 Turbo / v4"),
             ("convert", 0.02, 0.10, "share who pay: 2% / 10%"),
             ("stories", 1, 8, "stories per creator per month: 1 / 8"),
             ("paid_uplift", 1.0, 3.0, "payers voice more once unlimited: 1x / 3x"),
             ("chars", 1500, 3400, "characters per story: 1,500 / 3,400 (p90)"),
             ("revoice", 0.0, 0.5, "re-voicing from edits: 0% / 50%"),
             ("allowance", 5000, 40000, "free allowance: 5K / 40K chars"),
             ("voiced", 0.5, 1.0, "share of free stories voiced: 50% / 100%"),
             ("spread", 0.5, 1.5, "how uneven usage is: sigma 0.5 / 1.5"),
             ("plays", 1, 100, "plays per story: 1 / 100"),
             ("publish", 0.0, 0.5, "share published (reviewed): 0% / 50%")]
    rows = []
    for k, lo, hi, label in tests:
        l, h = month(dict(a, **{k: lo}), 1000)["breakeven"], month(dict(a, **{k: hi}), 1000)["breakeven"]
        rows.append((abs(h - l), [label, money(l), money(h), money(h - l)]))
    rows.sort(key=lambda r: -r[0])
    md += [f"## 7. What moves the break-even price most (1,000 creators; base {money(base)})", "",
           table(["Assumption (low / high)", "Break-even at low", "at high", "Swing"], [r[1] for r in rows]), ""]

    # 8. Stripe on small charges.
    rows = []
    for p in (3, 5, 8, 10):
        m = p * (1 - a["stripe_pct"]) - a["stripe_fixed"]
        y = (10 * p * (1 - a["stripe_pct"]) - a["stripe_fixed"]) / 12
        rows.append([money(p), money(p - m), f"{(p - m) / p:.1%}", money(m), money(10 * p), money(y)])
    md += ["## 8. Stripe on a small monthly charge (2.9% + 30c + Billing 0.7%; add 1.5% for non-US cards)", "",
           table(["Monthly price", "Fee", "Fee share", "Kept per month", "Annual (10 months' price)",
                  "Kept per month, annual"], rows), ""]

    # 9. Allowance x conversion x usage at the chosen price, 1,000 creators.
    rows = []
    for st in (1.5, 3, 5):
        for allow in (5000, 10000, 15000, 20000):
            cells = [f"{st:g}", f"{allow:,} ({allow / 14.35 / 60:.0f} min)"]
            for conv in (0.02, 0.03, 0.05, 0.08):
                r = month(dict(a, stories=st, allowance=allow, convert=conv), 1000)
                cells.append(f"{money(r['net'])} / {money(r['breakeven'])}")
            rows.append(cells)
    md += [f"## 9. Net per month at {money(a['price'])} / break-even price, 1,000 creators, by usage, allowance and share who pay", "",
           table(["Stories per creator", "Free allowance", "2% pay", "3% pay", "5% pay", "8% pay"], rows), ""]

    # 10. What one free and one paying creator cost on average.
    r = month(a, 1000)
    md += ["## 10. Average voice cost per creator (base assumptions)", "",
           f"- a free creator: {money(r['free_user_tts'])} a month in voice",
           f"- a paying creator: {money(r['paid_user_tts'])} a month in voice", ""]

    # 11. Break-even share of creators who must pay, by price and usage.
    def be_conv(**kw):
        for c in [x / 1000 for x in range(5, 600)]:
            if month(dict(a, convert=c, **kw), 1000)["net"] >= 0:
                return f"{c:.1%}"
        return "over 60%"
    rows = []
    for tts, name in ((0.04, "v4 Turbo"), (0.08, "v4")):
        for st in (1.5, 3, 5):
            rows.append([name, f"{st:g}"] + [be_conv(price=p, stories=st, tts=tts) for p in (3, 5, 6, 8, 10)])
    md += [f"## 11. Share of creators who must pay to break even (1,000 creators, free {a['allowance']:,.0f} chars, ceiling {a['ceiling']:,.0f})", "",
           table(["Model", "Stories per creator", "$3", "$5", "$6", "$8", "$10"], rows), ""]

    path = os.path.join(HERE, "tables.md")
    open(path, "w").write("\n".join(md))
    print("\n".join(md))


# ================================================================ credits
# Pure credits (the user, 2026-12-08): no subscription. Some minutes of
# narration free each month, which refill and don't accumulate; packs of
# minutes bought by one-time card payments, which never expire and are
# spent after the free ones; and an opt-in auto top-up that buys the same
# pack again when the balance runs low. The price is what a minute costs
# (ElevenLabs, Cloudflare), Stripe's fee on each pack, and the free
# minutes others use, spread over the minutes bought.
CREDITS = {
    "chars_min": 860,         # characters a minute of narration: measured
                              # ~14.35 a second (34 sessions); the unit the
                              # service meters minutes in
    "free_min": 10.0,         # free minutes a month, per account
    "buy_share": 0.05,        # share of active creators who buy in a month
    "buyer_uplift": 1.5,      # a buyer voices this much more than they would free
    "price_min": 0.1333,      # price per bought minute (the middle pack's, $10 for 75)
    "pack_min": 75.0,         # minutes in the pack a buyer buys most
    "stripe_pct": 0.029,      # card charge, no Billing fee (no subscription)
    "stripe_fixed": 0.30,
    "intl_share": 0.3,        # share of charges on non-US cards (+1.5%)
    "intl_pct": 0.015,
}


def story_minutes(a, c):
    return a["chars"] * (1 + a["revoice"]) / c["chars_min"]


def cost_per_minute(a, c):
    """Voice, and Cloudflare with reviews, for one minute of narration, marginal."""
    voice = c["chars_min"] / 1000 * a["tts"]
    cf_story, _ = cf_cost(1, a["plays"], marginal=True)
    review = a["publish"] * a["review"]
    return voice, (cf_story + review) / story_minutes(a, c)


def stripe_fee(price, c):
    return price * (c["stripe_pct"] + c["intl_share"] * c["intl_pct"]) + c["stripe_fixed"]


def credits_month(a, c, creators):
    """One month under credits for `creators` active creators."""
    per_story = story_minutes(a, c)
    q = sorted(quantiles(a["stories"], a["spread"]))
    n = len(q)
    cut = int(round(n * (1 - c["buy_share"])))     # the heaviest users buy
    free_q, buy_q = q[:cut], q[cut:]
    free_min = sum(min(s * a["voiced"] * per_story, c["free_min"]) for s in free_q) / n
    buyer_total = [s * c["buyer_uplift"] * per_story for s in buy_q]
    buyer_free = sum(min(t, c["free_min"]) for t in buyer_total) / n
    bought = sum(max(0.0, t - c["free_min"]) for t in buyer_total) / n
    voice_m, cf_m = cost_per_minute(a, c)
    minutes = creators * (free_min + buyer_free + bought)
    voice = max(minutes * voice_m, a["el_min"])
    cost = voice + minutes * cf_m + a["cf_base"] + a["other_fixed"]
    bought_total = creators * bought
    pack_price = c["price_min"] * c["pack_min"]
    packs = bought_total / c["pack_min"]
    revenue = bought_total * c["price_min"] - packs * stripe_fee(pack_price, c)
    # Break-even price per minute at this pack size: revenue = cost.
    per = 1 - c["stripe_pct"] - c["intl_share"] * c["intl_pct"]
    be = ((cost + packs * c["stripe_fixed"]) / (bought_total * per)) if bought_total else float("inf")
    return {
        "minutes": minutes, "free_minutes": creators * (free_min + buyer_free),
        "bought": bought_total, "buyers": creators * c["buy_share"],
        "bought_per_buyer": bought / max(c["buy_share"], 1e-9),
        "cost": cost, "revenue": revenue, "net": revenue - cost, "breakeven": be,
    }


PACKS = [(5, 35), (10, 75), (20, 160)]


def credits_main(argv):
    a, c = dict(ASSUME), dict(CREDITS)
    for arg in argv:
        k, v = arg.split("=", 1)
        if k in c: c[k] = float(v)
        elif k in a: a[k] = float(v)
        else: sys.exit(f"unknown assumption {k}; known: {', '.join(list(c) + list(a))}")
    voice_m, cf_m = cost_per_minute(a, c)
    unit = voice_m + cf_m
    shown = {**c, **{k: a[k] for k in ("chars", "revoice", "tts", "stories", "spread", "plays", "publish", "el_min", "cf_base")}}
    md = ["# VizMode credits model: tables", "",
          "Generated by `model.py credits`. Assumptions: " + ", ".join(f"{k}={v:g}" for k, v in shown.items()), ""]

    # C1. What a minute costs.
    v4 = c["chars_min"] / 1000 * 0.08
    sm = story_minutes(a, c)
    md += ["## C1. What one minute of narration costs (marginal)", "",
           table(["Item", "eleven_v4_turbo", "eleven_v4"], [
               ["ElevenLabs voice", f"${voice_m:.4f}", f"${v4:.4f}"],
               ["Cloudflare (the story made, its plays, its review), per minute", f"${cf_m:.4f}", f"${cf_m:.4f}"],
               ["**Total per minute**", f"**${unit:.4f}**", f"**${v4 + cf_m:.4f}**"],
               [f"A median story (~{sm:.1f} min, re-voicing included)", money(unit * sm), money((v4 + cf_m) * sm)],
               [f"{c['free_min']:g} free minutes, used in full", money(unit * c["free_min"]), money((v4 + cf_m) * c["free_min"])],
           ]), ""]

    # C2. Stripe on each pack size, at the base price per minute.
    rows = []
    for price in (1, 2, 3, 5, 10, 20, 50):
        fee = stripe_fee(price, c)
        mins = price / c["price_min"]
        cost = mins * unit
        left = price - fee - cost
        rows.append([money(price), f"{mins:.0f}", money(fee), f"{fee / price:.1%}",
                     money(cost), money(left), f"{left / price:.0%}",
                     f"{left / (unit * c['free_min']):.1f}"])
    md += [f"## C2. A pack at ${c['price_min']:.3f} a minute: what Stripe takes, and what is left for free minutes", "",
           f"Stripe's fee is 2.9% + 30c, and 1.5% more on a non-US card (here {c['intl_share']:.0%} of charges).", "",
           table(["Pack price", "Minutes", "Stripe fee", "Fee share", "Voice + Cloudflare", "Left over", "Left share",
                  f"Free accounts it carries (each using all {c['free_min']:g} min)"], rows), ""]

    # C3. Break-even price per minute by share of buyers and usage.
    rows = []
    for st in (1.5, 3, 5):
        cells = [f"{st:g}"]
        for b in (0.02, 0.05, 0.10, 0.20):
            r = credits_month(dict(a, stories=st), dict(c, buy_share=b), 1000)
            cells.append(f"${r['breakeven']:.3f}")
        rows.append(cells)
    md += [f"## C3. Break-even price per minute (1,000 creators, {c['free_min']:g} free minutes, {c['pack_min']:g}-minute packs)", "",
           table(["Stories per creator a month", "2% buy", "5% buy", "10% buy", "20% buy"], rows), ""]

    # C4. Free minutes: what they cost at each share of buyers.
    rows = []
    for fm in (5, 10, 15, 20, 30):
        cells = [f"{fm:g}", money(fm * unit)]
        for b in (0.02, 0.05, 0.10):
            r = credits_month(a, dict(c, free_min=fm, buy_share=b), 1000)
            cells.append(f"${r['breakeven']:.3f}")
        rows.append(cells)
    md += ["## C4. Free minutes a month: the most one account costs, and the break-even price per minute (1,000 creators, 3 stories each)", "",
           table(["Free minutes", "Most one account costs", "2% buy", "5% buy", "10% buy"], rows), ""]

    # C5. Net a month at candidate prices.
    rows = []
    for creators in (100, 1000, 10000):
        for b in (0.02, 0.05, 0.10):
            base = credits_month(a, dict(c, buy_share=b), creators)
            cells = [f"{creators:,}", f"{b:.0%}", f"{base['minutes']:,.0f}", f"{base['bought']:,.0f}", money(base["cost"])]
            for p in (0.08, 0.10, 0.125, 0.1333, 0.15):
                cells.append(money(credits_month(a, dict(c, buy_share=b, price_min=p), creators)["net"]))
            rows.append(cells)
    md += [f"## C5. Net a month after Stripe and every cost, by price per minute ({c['pack_min']:g}-minute packs, {c['free_min']:g} free minutes)", "",
           table(["Creators", "Buy", "Minutes voiced", "Minutes bought", "Cost", "$0.08/min", "$0.10/min", "$0.125/min", "$0.133/min", "$0.15/min"], rows), ""]

    # C6. The recommended packs.
    rows = []
    for price, mins in PACKS:
        fee = stripe_fee(price, c)
        cost = mins * unit
        left = price - fee - cost
        rows.append([money(price), f"{mins}", f"${price / mins:.3f}", money(fee), money(cost),
                     money(left), f"{left / (unit * c['free_min']):.1f}", f"{mins / sm:.0f}"])
    md += ["## C6. The recommended packs", "",
           table(["Price", "Minutes", "Per minute", "Stripe fee", "Voice + Cloudflare", "Left over",
                  "Free accounts it carries", "Median stories"], rows), ""]

    path = os.path.join(HERE, "credits.md")
    open(path, "w").write("\n".join(md))
    print("\n".join(md))


if __name__ == "__main__":
    if sys.argv[1:2] == ["credits"]:
        credits_main(sys.argv[2:])
    else:
        main(sys.argv[1:])
