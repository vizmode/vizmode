/**
 * A person's ledger of voice minutes in their own SQLite, as their
 * PersonDomain keeps it: the month's free minutes granted at the
 * month's first touch, refilling and never accumulating; spends taken
 * from the free minutes first and then from bought ones; purchases
 * credited once; auto top-up, which charges the saved card (a fake of
 * Stripe's API) when minutes run low, never past the person's monthly
 * ceiling, never twice at once, and turns itself off when a charge
 * fails; and plan rows carried over from before there were minutes.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";
import { FakeStripe } from "./stripe.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const CreditsOps = await import("../src/credits/credits-ops.ts");
const CreditsSql = await import("../src/credits/credits-sql.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const UsageOps = await import("../src/usage/usage-ops.ts");
const BillingSql = await import("../src/billing/billing-sql.ts");
const { CHARS_PER_MINUTE, DEFAULT_PRICING, packsOf, pricingOf, minutesOf } =
  await import("../src/credits/credits.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");

const ADA = "a".repeat(32);
const MINUTE = CHARS_PER_MINUTE;
/** Mid-December, so a test's hours never cross into January. */
const T0 = Date.UTC(2026, 11, 10, 12);
const JANUARY = Date.UTC(2027, 0, 1, 0, 0, 1);

function ledger(o: { free?: number; canBuy?: boolean } = {}) {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...UsageSql.migrations,
    ...CreditsSql.migrations,
    ...BillingSql.migrations,
  ]);
  const access = {
    context: {
      sql,
      personId: ADA,
      pricing: { ...DEFAULT_PRICING, freeMinutes: o.free ?? 10 },
      billing: true,
      canBuy: o.canBuy ?? true,
    },
  };
  const ref = { personId: ADA };
  const left = (at = T0) => CreditsOps.left(access, at);
  const buy = (chars: number, intent = `pi_${chars}`, at = T0) =>
    CreditsOps.credit(access, { intent, cents: 1000, chars, auto: false }, at);
  /** A purchase whose card was saved: auto top-up may be turned on. */
  const saveCard = () => {
    CreditsOps.linkCustomer(access, "cus_1", T0);
    CreditsOps.saveCard(access, "pm_1", T0);
  };
  const account = () => CreditsSql.selectAccount(sql, ref);
  const entries = () => CreditsSql.selectEntries(sql, ref);
  return { sql, access, ref, left, buy, saveCard, account, entries };
}

void suite("the month's free minutes", () => {
  void test("are granted at the month's first touch, once, at what the pricing says then", () => {
    const { left, entries } = ledger();
    assert.deepEqual(left(), { free: 10 * MINUTE, bought: 0 });
    left(T0 + 1000);
    const grants = entries().filter((e) => e.kind === "grant");
    assert.equal(grants.length, 1);
    assert.deepEqual(
      [grants[0]!.pot, grants[0]!.month, grants[0]!.chars],
      ["free", "2026-12", 10 * MINUTE],
    );
  });

  void test("refill at the month's turn, in UTC, and what was left does not carry over", () => {
    const { access, left } = ledger();
    CreditsOps.spend(access, [{ chars: 2 * MINUTE, at: T0 }], T0);
    assert.equal(left().free, 8 * MINUTE);
    const lastMoment = Date.UTC(2026, 11, 31, 23, 59, 59, 999);
    assert.equal(left(lastMoment).free, 8 * MINUTE);
    assert.equal(left(JANUARY).free, 10 * MINUTE);
    // And December stays as it was.
    assert.equal(left(lastMoment).free, 8 * MINUTE);
  });

  void test("voice spoken late on the last day is spent from that month, whenever it is reported", () => {
    const { access, left } = ledger();
    const late = Date.UTC(2026, 11, 31, 23, 59);
    CreditsOps.spend(
      access,
      [
        { chars: 500, at: late },
        { chars: 300, at: JANUARY },
      ],
      JANUARY,
    );
    assert.equal(left(late).free, 10 * MINUTE - 500);
    assert.equal(left(JANUARY).free, 10 * MINUTE - 300);
  });
});

void suite("where the minutes stand, for what reminds the person", () => {
  void test("ok, then low at 5 whole minutes, then out at none; with the refill, the free share and about how many stories", () => {
    const { access, buy } = ledger({ free: 15 });
    const m = () => CreditsOps.minutes(access, T0);
    assert.deepEqual(m(), {
      state: "ok",
      left: 15 * MINUTE,
      free: 15 * MINUTE,
      allowance: 15 * MINUTE,
      refillsAt: Date.UTC(2027, 0, 1),
      buy: true,
      stories: 6,
      narrateNew: true,
    });
    CreditsOps.spend(access, [{ chars: 9 * MINUTE, at: T0 }], T0);
    assert.deepEqual([m().state, m().stories], ["ok", 2]);
    CreditsOps.spend(access, [{ chars: 1, at: T0 }], T0);
    assert.deepEqual([m().state, m().stories], ["low", 2]);
    CreditsOps.spend(access, [{ chars: 6 * MINUTE - 1, at: T0 }], T0);
    assert.equal(m().state, "out");
    assert.equal(m().left, 0);
    // Bought minutes count toward what is left; the free share is apart.
    buy(70 * MINUTE);
    assert.deepEqual([m().state, m().left, m().free], ["ok", 70 * MINUTE, 0]);
  });

  void test("what is being voiced is not left, and a work account can't buy", () => {
    const { access } = ledger({ free: 15, canBuy: false });
    UsageOps.admit(access, { kind: "voice", amount: 12 * MINUTE }, T0);
    const m = CreditsOps.minutes(access, T0);
    assert.deepEqual([m.state, m.left, m.buy], ["low", 3 * MINUTE, false]);
  });
});

void suite("spends", () => {
  void test("take the free minutes first, then bought ones, as one entry per pot and month", () => {
    const { access, left, buy, entries } = ledger({ free: 1 });
    buy(5 * MINUTE);
    CreditsOps.spend(
      access,
      [
        { chars: 600, at: T0 },
        { chars: 600, at: T0 },
      ],
      T0,
    );
    assert.deepEqual(left(), {
      free: 0,
      bought: 5 * MINUTE - (1_200 - MINUTE),
    });
    const spends = entries().filter((e) => e.kind === "spend");
    assert.deepEqual(
      spends.map((e) => [e.pot, e.chars]),
      [
        ["free", -MINUTE],
        ["bought", -(1_200 - MINUTE)],
      ],
    );
  });

  void test("bought minutes are never spent while free ones are left, and never expire", () => {
    const { access, left, buy } = ledger({ free: 2 });
    buy(MINUTE);
    CreditsOps.spend(access, [{ chars: MINUTE, at: T0 }], T0);
    assert.deepEqual(left(), { free: MINUTE, bought: MINUTE });
    const nextYear = Date.UTC(2027, 11, 1);
    assert.deepEqual(left(nextYear), { free: 2 * MINUTE, bought: MINUTE });
  });

  void test("voice spoken past everything (a report after its hold expired) is recorded, and bought minutes never go below none", () => {
    const { access, left, buy, entries } = ledger({ free: 1 });
    buy(100);
    CreditsOps.spend(access, [{ chars: MINUTE + 500, at: T0 }], T0);
    assert.deepEqual(left(), { free: 0, bought: 0 });
    const spent = entries()
      .filter((e) => e.kind === "spend")
      .reduce((n, e) => n - e.chars, 0);
    assert.equal(spent, MINUTE + 500);
    assert.equal(
      CreditsSql.boughtBalance(access.context.sql, { personId: ADA }),
      0,
    );
  });

  void test("the ledger is append-only: every change is a new entry, numbered in order", () => {
    const { access, buy, entries } = ledger();
    buy(MINUTE);
    CreditsOps.spend(access, [{ chars: 10, at: T0 }], T0);
    CreditsOps.grant(access, 3, "a thank-you", T0);
    const seqs = entries().map((e) => e.seq);
    assert.deepEqual(
      seqs,
      [...seqs].sort((a, b) => a - b),
    );
    assert.deepEqual(
      entries().map((e) => e.kind),
      ["purchase", "grant", "spend", "grant"],
    );
  });
});

void suite("purchases and grants", () => {
  void test("a payment is credited once, by its PaymentIntent", () => {
    const { buy, left } = ledger();
    assert.equal(buy(MINUTE, "pi_1"), "applied");
    assert.equal(buy(MINUTE, "pi_1"), "duplicate");
    assert.equal(buy(MINUTE, "pi_2"), "applied");
    assert.equal(left().bought, 2 * MINUTE);
  });

  void test("the maintainer gives whole minutes, which never expire, and nothing else", () => {
    const { access, left } = ledger();
    CreditsOps.grant(access, 30, "a test", T0);
    assert.equal(left(JANUARY).bought, 30 * MINUTE);
    for (const bad of [0, -5, 1.5, CreditsOps.MAX_GRANT_MINUTES + 1]) {
      assert.throws(() => CreditsOps.grant(access, bad, null, T0), String(bad));
    }
  });
});

void suite("auto top-up's settings", () => {
  void test("can't be turned on before a purchase saved a card", () => {
    const { access } = ledger();
    assert.match(
      CreditsOps.setAutoTopUp(
        access,
        { on: true, pack: "70", ceilingCents: 2000 },
        T0,
      ) ?? "",
      /Buy minutes once first/,
    );
  });

  void test("need a pack on offer and a ceiling in whole dollars, from the pack's price to $500", () => {
    const { access, saveCard, account } = ledger();
    saveCard();
    const set = (pack: string, ceilingCents: number) =>
      CreditsOps.setAutoTopUp(access, { on: true, pack, ceilingCents }, T0);
    assert.match(set("12", 2000) ?? "", /packs on offer/);
    for (const bad of [500, 1050, 50_100, Number.NaN]) {
      assert.match(
        set("70", bad) ?? "",
        /whole dollars, from \$10 to \$500/,
        String(bad),
      );
    }
    assert.equal(set("70", 1000), null);
    assert.equal(account()?.autoTopUp, 1);
    assert.equal(account()?.autoCeilingCents, 1000);
  });

  void test("are refused for a work account, and while billing is off", () => {
    const work = ledger({ canBuy: false });
    assert.match(
      CreditsOps.setAutoTopUp(
        work.access,
        { on: false, pack: "70", ceilingCents: 2000 },
        T0,
      ) ?? "",
      /Work accounts/,
    );
    const off = ledger();
    const access = {
      context: { ...off.access.context, billing: false, canBuy: false },
    };
    assert.match(
      CreditsOps.setAutoTopUp(
        access,
        { on: false, pack: "70", ceilingCents: 2000 },
        T0,
      ) ?? "",
      /isn't open yet/,
    );
  });
});

void suite("auto top-up", () => {
  /** A ledger with a card saved and auto top-up on for the 70-minute pack. */
  function topping(o: { free?: number; ceiling?: number } = {}) {
    const l = ledger({ free: o.free ?? 0 });
    l.saveCard();
    assert.equal(
      CreditsOps.setAutoTopUp(
        l.access,
        { on: true, pack: "70", ceilingCents: o.ceiling ?? 2000 },
        T0,
      ),
      null,
    );
    return l;
  }
  const clock = () => {
    let t = T0;
    return () => (t += 1000);
  };

  void test("buys the person's pack when fewer than five minutes are left, and credits it from Stripe's answer", async () => {
    const { access, left, buy, entries, account } = topping();
    buy(6 * MINUTE, "pi_first");
    const api = new FakeStripe();
    assert.equal(await CreditsOps.topUp(access, api, clock()), "not due");
    CreditsOps.spend(access, [{ chars: 2 * MINUTE, at: T0 }], T0);
    assert.equal(await CreditsOps.topUp(access, api, clock()), "bought");
    assert.equal(left().bought, 4 * MINUTE + 70 * MINUTE);
    assert.deepEqual(
      api.charges.map((c) => [c.pack.id, c.paymentMethod, c.attempt]),
      [["70", "pm_1", 1]],
    );
    const auto = entries().find((e) => e.auto === 1)!;
    assert.deepEqual(
      [auto.kind, auto.cents, auto.paymentIntent],
      ["purchase", 1000, "pi_auto_1"],
    );
    assert.equal(account()?.topUpAttempt, 1);
    assert.equal(account()?.topUpStartedAt, null);
    // Its webhook, arriving after, credits nothing more.
    assert.equal(
      CreditsOps.credit(
        access,
        { intent: "pi_auto_1", cents: 1000, chars: 70 * MINUTE, auto: true },
        T0,
      ),
      "duplicate",
    );
  });

  void test("counts free minutes and what is being voiced toward what is left", async () => {
    const { access, sql } = topping({ free: 6 });
    const api = new FakeStripe();
    assert.equal(await CreditsOps.topUp(access, api, clock()), "not due");
    // Two minutes being voiced leave four.
    UsageSql.insertHold(
      sql,
      { personId: ADA },
      {
        holdId: "h1",
        kind: "voice",
        month: "2026-12",
        amount: 2 * MINUTE,
        expiresAt: T0 + UsageOps.HOLD_MS,
      },
    );
    assert.equal(await CreditsOps.topUp(access, api, clock()), "bought");
  });

  void test("a beat asking for more than is left tops up even above the threshold", async () => {
    const { access } = topping({ free: 8 });
    const api = new FakeStripe();
    assert.equal(await CreditsOps.topUp(access, api, clock()), "not due");
    assert.equal(
      await CreditsOps.topUp(access, api, clock(), 9 * MINUTE),
      "bought",
    );
  });

  void test("never two at once: while a charge waits, no other top-up starts", async () => {
    const { access } = topping();
    const api = new FakeStripe();
    let second: Promise<string> | undefined;
    api.during = () => {
      api.during = undefined;
      second = CreditsOps.topUp(access, api, clock());
    };
    assert.equal(await CreditsOps.topUp(access, api, clock()), "bought");
    assert.equal(await second, "not due");
    assert.equal(api.charges.length, 1);
  });

  void test("never past the monthly ceiling: it waits for next month, and says so once", async () => {
    const { access, account, left } = topping({ ceiling: 2000 });
    const api = new FakeStripe();
    const drain = () =>
      CreditsOps.spend(access, [{ chars: left(T0).bought, at: T0 }], T0);
    assert.equal(await CreditsOps.topUp(access, api, clock()), "bought");
    drain();
    assert.equal(await CreditsOps.topUp(access, api, clock()), "bought");
    drain();
    // $20 spent of $20: a third pack would pass it.
    assert.equal(await CreditsOps.topUp(access, api, clock()), "not due");
    assert.equal(api.charges.length, 2);
    assert.equal(account()?.notice, "ceiling");
    assert.equal(account()?.autoTopUp, 1);
    const view = CreditsOps.view(
      access,
      { month: "2026-12", voiced: 0, stories: 0, exports: 0, publications: 0 },
      T0,
    );
    assert.equal(view.autoTopUp.spentCents, 2000);
    assert.equal(view.notice, "ceiling");
    // January: room again, and the notice is last month's.
    let t = JANUARY;
    assert.equal(
      CreditsOps.view(
        access,
        {
          month: "2027-01",
          voiced: 0,
          stories: 0,
          exports: 0,
          publications: 0,
        },
        JANUARY,
      ).notice,
      null,
    );
    assert.equal(
      await CreditsOps.topUp(access, api, () => (t += 1000)),
      "bought",
    );
  });

  void test("a card declined turns it off and says so", async () => {
    const { access, account } = topping();
    const api = new FakeStripe();
    api.outcomes = ["declined"];
    assert.equal(await CreditsOps.topUp(access, api, clock()), "declined");
    assert.equal(account()?.autoTopUp, 0);
    assert.equal(account()?.notice, "declined");
    assert.equal(account()?.topUpAttempt, 1);
    assert.equal(await CreditsOps.topUp(access, api, clock()), "not due");
    assert.equal(api.charges.length, 1);
  });

  void test("a bank asking for the person, who isn't there (SCA), turns it off and says so", async () => {
    const { access, account } = topping();
    const api = new FakeStripe();
    api.outcomes = ["authentication"];
    assert.equal(await CreditsOps.topUp(access, api, clock()), "declined");
    assert.equal(account()?.autoTopUp, 0);
    assert.equal(account()?.notice, "authentication");
  });

  void test("turned on again, the notice clears and it buys again", async () => {
    const { access, account } = topping();
    const api = new FakeStripe();
    api.outcomes = ["declined"];
    await CreditsOps.topUp(access, api, clock());
    assert.equal(
      CreditsOps.setAutoTopUp(
        access,
        { on: true, pack: "70", ceilingCents: 2000 },
        T0,
      ),
      null,
    );
    assert.equal(account()?.notice, null);
    assert.equal(await CreditsOps.topUp(access, api, clock()), "bought");
    assert.equal(api.charges.at(-1)?.attempt, 2);
  });

  void test("Stripe unreachable leaves it on, to try again with the same key, so a lost answer is never a second charge", async () => {
    const { access, account } = topping();
    const api = new FakeStripe();
    api.outcomes = ["unreachable"];
    assert.equal(await CreditsOps.topUp(access, api, clock()), "failed");
    assert.equal(account()?.autoTopUp, 1);
    assert.equal(account()?.topUpStartedAt, null);
    assert.equal(await CreditsOps.topUp(access, api, clock()), "bought");
    assert.deepEqual(
      api.charges.map((c) => c.attempt),
      [1, 1],
    );
  });

  void test("a charge still processing waits for its webhook, which credits it once", async () => {
    const { access, account, left } = topping();
    const api = new FakeStripe();
    api.outcomes = ["processing"];
    assert.equal(await CreditsOps.topUp(access, api, clock()), "pending");
    assert.notEqual(account()?.topUpStartedAt, null);
    assert.equal(await CreditsOps.topUp(access, api, clock()), "not due");
    CreditsOps.credit(
      access,
      { intent: "pi_auto_1", cents: 1000, chars: 70 * MINUTE, auto: true },
      T0,
    );
    CreditsOps.settle(access, 1, null, T0);
    assert.equal(left().bought, 70 * MINUTE);
    assert.equal(account()?.topUpStartedAt, null);
  });

  void test("a charge still processing counts against the ceiling, and no second starts while it does, however long it takes", async () => {
    const { access, account, left } = topping({ ceiling: 2000 });
    const api = new FakeStripe();
    api.outcomes = ["processing", "processing", "processing"];
    // A bank debit can stay processing for days: an hour between tries.
    let t = T0;
    const hourly = () => (t += 60 * 60 * 1000);
    assert.equal(await CreditsOps.topUp(access, api, hourly), "pending");
    assert.equal(await CreditsOps.topUp(access, api, hourly), "not due");
    assert.equal(await CreditsOps.topUp(access, api, hourly), "not due");
    assert.equal(api.charges.length, 1);
    // Turning it off and on again starts no second charge either.
    for (const on of [false, true]) {
      assert.equal(
        CreditsOps.setAutoTopUp(
          access,
          { on, pack: "70", ceilingCents: 2000 },
          t,
        ),
        null,
      );
    }
    assert.equal(await CreditsOps.topUp(access, api, hourly), "not due");
    assert.equal(api.charges.length, 1);
    // Its webhook settles it; the next, $20 of $20 with it, may go.
    CreditsOps.credit(
      access,
      { intent: "pi_auto_1", cents: 1000, chars: 70 * MINUTE, auto: true },
      t,
    );
    CreditsOps.settle(access, 1, null, t);
    CreditsOps.spend(access, [{ chars: left(t).bought, at: t }], t);
    assert.equal(await CreditsOps.topUp(access, api, hourly), "pending");
    assert.equal(account()?.topUpAttempt, 2);
    // Its own failure, told by webhook, frees it.
    CreditsOps.settle(access, 2, "declined", t);
    assert.equal(account()?.autoTopUp, 0);
    assert.equal(api.charges.length, 2);
  });

  void test("a pack no longer offered turns it off and says so", async () => {
    const l = topping();
    const access = {
      context: {
        ...l.access.context,
        pricing: {
          ...DEFAULT_PRICING,
          freeMinutes: 0,
          packs: DEFAULT_PRICING.packs.filter((p) => p.id !== "70"),
        },
      },
    };
    const api = new FakeStripe();
    assert.equal(await CreditsOps.topUp(access, api, clock()), "not due");
    assert.equal(l.account()?.autoTopUp, 0);
    assert.equal(l.account()?.notice, "pack");
    assert.equal(api.charges.length, 0);
  });

  void test("never for a work account", async () => {
    const l = topping();
    const access = { context: { ...l.access.context, canBuy: false } };
    assert.equal(
      await CreditsOps.topUp(access, new FakeStripe(), clock()),
      "not due",
    );
  });
});

void suite("the account's view", () => {
  void test("says free minutes used and left, bought, auto top-up, and purchases newest first", () => {
    const { access, buy } = ledger();
    buy(70 * MINUTE, "pi_1", T0 - 1000);
    CreditsOps.grant(access, 5, null, T0);
    CreditsOps.spend(access, [{ chars: 3 * MINUTE, at: T0 }], T0);
    const view = CreditsOps.view(
      access,
      {
        month: "2026-12",
        voiced: 3 * MINUTE,
        stories: 2,
        exports: 1,
        publications: 0,
      },
      T0,
    );
    assert.deepEqual(view.free, {
      allowance: 10 * MINUTE,
      used: 3 * MINUTE,
      left: 7 * MINUTE,
    });
    assert.equal(view.bought, 75 * MINUTE);
    assert.equal(view.refillsAt, "2027-01-01T00:00:00.000Z");
    assert.deepEqual(view.autoTopUp, {
      on: false,
      pack: "70",
      ceilingCents: 2000,
      spentCents: 0,
      cardSaved: false,
      belowMinutes: 5,
    });
    assert.deepEqual(
      view.history.map((h) => [h.kind, h.minutes, h.cents]),
      [
        ["grant", 5, null],
        ["purchase", 70, 1000],
      ],
    );
    assert.deepEqual(view.usage, { stories: 2, exports: 1, publications: 0 });
    assert.equal(minutesOf(view.free.left), 7);
  });
});

void suite("pricing is configured", () => {
  void test("from the Worker's vars, each falling back alone to the cost model's numbers", () => {
    assert.deepEqual(
      pricingOf({
        VIZMODE_FREE_MINUTES: "15",
        VIZMODE_PACKS: "100:1000,40:500",
        VIZMODE_TOPUP_BELOW_MINUTES: "3",
        VIZMODE_TOPUP_CEILING_CENTS: "5000",
      }),
      {
        freeMinutes: 15,
        packs: [
          { id: "40", minutes: 40, cents: 500 },
          { id: "100", minutes: 100, cents: 1000 },
        ],
        topUpBelowMinutes: 3,
        defaultCeilingCents: 5000,
      },
    );
    assert.deepEqual(pricingOf({}), DEFAULT_PRICING);
    assert.deepEqual(
      pricingOf({ VIZMODE_FREE_MINUTES: "lots", VIZMODE_PACKS: "30:5.00" }),
      DEFAULT_PRICING,
    );
    assert.equal(packsOf("30:500,30:600"), null);
    assert.equal(packsOf("0:500"), null);
    assert.equal(DEFAULT_PRICING.freeMinutes, 10);
    assert.deepEqual(
      DEFAULT_PRICING.packs.map((p) => [p.minutes, p.cents]),
      [
        [30, 500],
        [70, 1000],
        [150, 2000],
      ],
    );
  });
});

void suite("plans, carried over", () => {
  void test("a plan row's customer carries over, a granted plan becomes minutes, and the Plan table goes", () => {
    const { sql } = memorySql();
    const [planInitial, creditsInitial, planDrop] = CreditsSql.migrations;
    applyAspectMigrations(sql, [...UsageSql.migrations, planInitial!]);
    // As an object kept them before there were minutes.
    sql.exec(
      "INSERT INTO Plan (personId, customerId, status, grantedPlan, updatedAt) VALUES (?, ?, ?, ?, ?)",
      ADA,
      "cus_old",
      "canceled",
      "paid",
      T0,
    );
    sql.exec(
      "INSERT INTO UsageMonth (personId, month, kind, amount) VALUES (?, ?, ?, ?)",
      ADA,
      "2026-11",
      "voice",
      4_321,
    );
    applyAspectMigrations(sql, [
      ...UsageSql.migrations,
      ...CreditsSql.migrations,
    ]);
    assert.ok(creditsInitial !== undefined && planDrop !== undefined);
    const ref = { personId: ADA };
    assert.equal(CreditsSql.selectAccount(sql, ref)?.customerId, "cus_old");
    assert.equal(CreditsSql.boughtBalance(sql, ref), 150_000);
    assert.equal(CreditsSql.selectEntries(sql, ref)[0]?.month, "2026-12");
    assert.throws(() => sql.exec("SELECT * FROM Plan"));
    // Usage history is kept.
    assert.deepEqual(UsageSql.selectMonth(sql, ref, "2026-11"), {
      voice: 4_321,
    });
    // And applying them again on the next wake changes nothing.
    applyAspectMigrations(sql, [
      ...UsageSql.migrations,
      ...CreditsSql.migrations,
    ]);
    assert.equal(CreditsSql.boughtBalance(sql, ref), 150_000);
  });

  void test("an object made new runs every migration, with nothing to carry", () => {
    const { sql } = memorySql();
    applyAspectMigrations(sql, [
      ...UsageSql.migrations,
      ...CreditsSql.migrations,
    ]);
    assert.equal(CreditsSql.selectAnyPerson(sql), undefined);
  });
});
