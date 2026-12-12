/**
 * Usage and limits in a person's own SQLite, as their PersonDomain
 * keeps them: voice admitted against their minutes and held until
 * reported, reports applied once however often they are sent, and
 * token buckets on costly work, attacked with what a buggy or hostile
 * reporter could send. The ledger of minutes itself is
 * test/credits.test.ts's.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const UsageOps = await import("../src/usage/usage-ops.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const CreditsSql = await import("../src/credits/credits-sql.ts");
const CreditsOps = await import("../src/credits/credits-ops.ts");
const BillingSql = await import("../src/billing/billing-sql.ts");
const { LIMITS, level, waitFor } = await import("../src/usage/usage-limit.ts");
const { DEFAULT_PRICING } = await import("../src/credits/credits.ts");
const { monthOf, nextMonthStart } = await import("../src/usage/usage.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");

const ADA = "a".repeat(32);
/** Mid-month, so a test's hour never crosses into the next. */
const T0 = Date.UTC(2026, 11, 10, 12);
const HOUR = 3_600_000;

/** A minute of narration, in characters. */
const MINUTE = 860;

function ledger(o: { free?: number; billing?: boolean } = {}) {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...UsageSql.migrations,
    ...CreditsSql.migrations,
    ...BillingSql.migrations,
  ]);
  const billing = o.billing ?? true;
  const access = {
    context: {
      sql,
      personId: ADA,
      pricing: { ...DEFAULT_PRICING, freeMinutes: o.free ?? 10 },
      billing,
      canBuy: billing,
    },
  };
  let seq = 0;
  const entry = (
    kind: "voice" | "story" | "export" | "publish",
    amount: number,
    hold: string | null = null,
    release = false,
    at = T0,
  ) => ({ seq: ++seq, kind, amount, at, hold, release });
  return { sql, access, entry };
}

/** Characters voiced in the month `at` falls in. */
function voiced(access: Parameters<typeof UsageOps.monthUsage>[0], at = T0) {
  return UsageOps.monthUsage(access, at).voiced;
}

/** Characters being voiced now. */
function held(access: { context: { sql: SqlStorage } }) {
  return UsageSql.heldAll(access.context.sql, { personId: ADA });
}

void suite("voice against the person's minutes", () => {
  void test("admitted whole within the free minutes, held, then counted and spent as it is reported", () => {
    const { access, entry } = ledger();
    const a = UsageOps.admit(access, { kind: "voice", amount: 2_000 }, T0);
    assert.equal(a.granted, 2_000);
    assert.equal(a.refusal, null);
    assert.ok(a.hold !== null);
    // What is left once it is granted, of the month and of the hour.
    assert.deepEqual(a.left, { month: 8_600 - 2_000, hour: 60_000 - 2_000 });
    assert.equal(voiced(access), 0);
    assert.equal(held(access), 2_000);
    // 1,500 spoken of the 2,000 (the rest was found made before).
    UsageOps.report(
      access,
      {
        source: "s1",
        entries: [
          entry("voice", 900, a.hold),
          entry("voice", 600, a.hold),
          entry("voice", 0, a.hold, true),
        ],
      },
      T0,
    );
    assert.equal(voiced(access), 1_500);
    assert.equal(held(access), 0);
    assert.deepEqual(CreditsOps.left(access, T0), {
      free: 8_600 - 1_500,
      bought: 0,
    });
  });

  void test("near the end of the minutes, only what is left is admitted, and the refusal says why and until when", () => {
    const { access, entry } = ledger();
    const a = UsageOps.admit(access, { kind: "voice", amount: 8_000 }, T0);
    UsageOps.report(
      access,
      {
        source: "s1",
        entries: [
          entry("voice", 8_000, a.hold),
          entry("voice", 0, a.hold, true),
        ],
      },
      T0,
    );
    const b = UsageOps.admit(access, { kind: "voice", amount: 1_000 }, T0 + 1);
    assert.equal(b.granted, 600);
    assert.equal(b.left?.month, 0);
    assert.deepEqual(b.refusal, {
      reason: "minutes",
      kind: "voice",
      limit: 8_600,
      until: Date.UTC(2027, 0, 1),
      buy: true,
    });
    // With billing off, buying is not offered.
    const off = ledger({ billing: false });
    const c = UsageOps.admit(off.access, { kind: "voice", amount: 9_000 }, T0);
    assert.equal(c.refusal?.buy, false);
  });

  void test("bought minutes are admitted after the free ones, and never expire", () => {
    const { access, entry } = ledger({ free: 1 });
    CreditsOps.credit(
      access,
      { intent: "pi_1", cents: 500, chars: 35 * MINUTE, auto: false },
      T0,
    );
    const a = UsageOps.admit(access, { kind: "voice", amount: 5_000 }, T0);
    assert.equal(a.granted, 5_000);
    UsageOps.report(
      access,
      { source: "s1", entries: [entry("voice", 5_000, a.hold, true)] },
      T0,
    );
    assert.deepEqual(CreditsOps.left(access, T0), {
      free: 0,
      bought: 35 * MINUTE - (5_000 - MINUTE),
    });
    // Next month: the free minute is back, and the bought ones remain.
    const january = nextMonthStart(T0) + 1;
    assert.deepEqual(CreditsOps.left(access, january), {
      free: MINUTE,
      bought: 35 * MINUTE - (5_000 - MINUTE),
    });
  });

  void test("two stories speaking at once cannot both spend what is left", () => {
    const { access } = ledger({ free: 1 });
    const a = UsageOps.admit(access, { kind: "voice", amount: 700 }, T0);
    const b = UsageOps.admit(access, { kind: "voice", amount: 700 }, T0);
    assert.equal(a.granted, 700);
    assert.equal(b.granted, MINUTE - 700);
    const c = UsageOps.admit(access, { kind: "voice", amount: 1 }, T0);
    assert.equal(c.granted, 0);
    assert.equal(c.hold, null);
    assert.equal(c.refusal?.reason, "minutes");
  });

  void test("a hold no report closes expires, and stops counting", () => {
    const { access } = ledger({ free: 1 });
    UsageOps.admit(access, { kind: "voice", amount: MINUTE }, T0);
    assert.equal(
      UsageOps.admit(access, { kind: "voice", amount: 1 }, T0 + 1).granted,
      0,
    );
    const later = T0 + UsageOps.HOLD_MS + 1;
    assert.equal(
      UsageOps.admit(access, { kind: "voice", amount: 400 }, later).granted,
      400,
    );
  });

  void test("a new month refills the free minutes; what was left of the last one doesn't carry over", () => {
    const { access, entry } = ledger({ free: 1 });
    const a = UsageOps.admit(access, { kind: "voice", amount: 100 }, T0);
    UsageOps.report(
      access,
      { source: "s1", entries: [entry("voice", 100, a.hold, true)] },
      T0,
    );
    const january = nextMonthStart(T0) + 1;
    assert.equal(monthOf(january), "2027-01");
    const b = UsageOps.admit(
      access,
      { kind: "voice", amount: 2 * MINUTE },
      january,
    );
    assert.equal(b.granted, MINUTE);
    assert.equal(b.refusal?.reason, "minutes");
    assert.equal(b.refusal?.until, Date.UTC(2027, 1, 1));
    assert.equal(voiced(access, january), 0);
  });
});

void suite('"Narrate new beats"', () => {
  void test("is on for someone who never touched it, and their minutes say so", () => {
    const { access } = ledger();
    assert.equal(CreditsOps.narratesNew(access), true);
    assert.equal(CreditsOps.minutes(access, T0).narrateNew, true);
    const a = UsageOps.admit(access, { kind: "voice", amount: 1_000 }, T0);
    assert.equal(a.granted, 1_000);
    assert.equal(a.refusal, null);
  });

  void test("off, voice not asked for by hand is refused as off, and nothing is held or spent", () => {
    const { access } = ledger();
    CreditsOps.setNarrateNew(access, false, T0);
    const before = CreditsOps.left(access, T0);
    const a = UsageOps.admit(access, { kind: "voice", amount: 1_000 }, T0);
    assert.deepEqual(a, {
      granted: 0,
      hold: null,
      refusal: {
        reason: "off",
        kind: "voice",
        limit: 0,
        until: Number.MAX_SAFE_INTEGER,
        buy: false,
      },
    });
    assert.equal(held(access), 0);
    assert.deepEqual(CreditsOps.left(access, T0), before);
    // Nor did it take from the hour's limit: asked voice finds it whole.
    const asked = UsageOps.admit(
      access,
      { kind: "voice", amount: 1_000, asked: true },
      T0,
    );
    assert.equal(asked.left?.hour, LIMITS.voice.capacity - 1_000);
  });

  void test("off, voice the owner asked for by hand is admitted as ever", () => {
    const { access } = ledger();
    CreditsOps.setNarrateNew(access, false, T0);
    const a = UsageOps.admit(
      access,
      { kind: "voice", amount: 2_000, asked: true },
      T0,
    );
    assert.equal(a.granted, 2_000);
    assert.equal(a.refusal, null);
    assert.ok(a.hold !== null);
    assert.equal(held(access), 2_000);
  });

  void test("asked for by hand past the minutes, the refusal is still for want of them", () => {
    const { access } = ledger({ free: 1 });
    CreditsOps.setNarrateNew(access, false, T0);
    const a = UsageOps.admit(
      access,
      { kind: "voice", amount: 2 * MINUTE, asked: true },
      T0,
    );
    assert.equal(a.granted, MINUTE);
    assert.equal(a.refusal?.reason, "minutes");
  });

  void test("is kept with the account, back on as asked, and work other than voice never minds it", () => {
    const { access } = ledger();
    CreditsOps.setNarrateNew(access, false, T0);
    assert.equal(
      CreditsSql.selectAccount(access.context.sql, { personId: ADA })
        ?.narrateNew,
      0,
    );
    assert.equal(CreditsOps.minutes(access, T0).narrateNew, false);
    const story = UsageOps.admit(access, { kind: "story", amount: 1 }, T0);
    assert.equal(story.granted, 1);
    CreditsOps.setNarrateNew(access, true, T0 + 1);
    assert.equal(CreditsOps.minutes(access, T0).narrateNew, true);
    const a = UsageOps.admit(access, { kind: "voice", amount: 500 }, T0 + 2);
    assert.equal(a.granted, 500);
  });

  void test("the account's view carries it", () => {
    const { access } = ledger();
    const usage = UsageOps.monthUsage(access, T0);
    assert.equal(CreditsOps.view(access, usage, T0).narrateNew, true);
    CreditsOps.setNarrateNew(access, false, T0);
    assert.equal(CreditsOps.view(access, usage, T0).narrateNew, false);
  });
});

void suite("reports", () => {
  void test("a report sent twice, or in pieces out of order, counts each entry once", () => {
    const { access, entry } = ledger();
    const one = entry("export", 1);
    const two = entry("publish", 1);
    const three = entry("export", 1);
    assert.equal(
      UsageOps.report(access, { source: "s1", entries: [one, two] }, T0),
      2,
    );
    assert.equal(
      UsageOps.report(access, { source: "s1", entries: [one, two] }, T0),
      2,
    );
    assert.equal(
      UsageOps.report(access, { source: "s1", entries: [three, two, one] }, T0),
      3,
    );
    const month = UsageOps.monthUsage(access, T0);
    assert.equal(month.exports, 2);
    assert.equal(month.publications, 1);
  });

  void test("a story counts as made once, however many times it says so", () => {
    const { access, entry } = ledger();
    UsageOps.report(
      access,
      { source: "s1", entries: [entry("story", 1), entry("story", 1)] },
      T0,
    );
    UsageOps.report(access, { source: "s1", entries: [entry("story", 5)] }, T0);
    UsageOps.report(access, { source: "s2", entries: [entry("story", 1)] }, T0);
    assert.equal(UsageOps.monthUsage(access, T0).stories, 2);
  });

  void test("characters count in the month they were voiced", () => {
    const { access, entry } = ledger();
    const december = Date.UTC(2026, 11, 31, 23, 59);
    const january = Date.UTC(2027, 0, 1, 0, 1);
    UsageOps.report(
      access,
      {
        source: "s1",
        entries: [
          entry("voice", 100, null, false, december),
          entry("voice", 50, null, false, january),
        ],
      },
      january,
    );
    assert.equal(voiced(access, december), 100);
    assert.equal(voiced(access, january), 50);
    // And are spent from that month's free minutes.
    assert.deepEqual(CreditsOps.left(access, december).free, 8_600 - 100);
    assert.deepEqual(CreditsOps.left(access, january).free, 8_600 - 50);
  });

  void test("a report that is not one is refused whole, changing nothing", () => {
    const { access } = ledger();
    const good = {
      seq: 1,
      kind: "export" as const,
      amount: 1,
      at: T0,
      hold: null,
      release: false,
    };
    const bad = [
      { ...good, amount: -5 },
      { ...good, amount: 1.5 },
      { ...good, amount: 10_000_000 },
      { ...good, kind: "checkout" },
      { ...good, kind: "anything" },
      { ...good, seq: 0 },
      { ...good, at: Number.NaN },
      { ...good, hold: 7 },
    ];
    for (const e of bad) {
      assert.throws(
        () =>
          UsageOps.report(
            access,
            { source: "s1", entries: [good, e as typeof good] },
            T0,
          ),
        JSON.stringify(e),
      );
    }
    assert.throws(() =>
      UsageOps.report(access, { source: "", entries: [] }, T0),
    );
    assert.throws(() =>
      UsageOps.report(
        access,
        { source: "s1", entries: Array(1001).fill(good) },
        T0,
      ),
    );
    assert.equal(UsageOps.monthUsage(access, T0).exports, 0);
  });

  void test("work that is not work is refused before anything is admitted", () => {
    const { access } = ledger();
    for (const work of [
      { kind: "voice", amount: -1 },
      { kind: "voice", amount: Number.POSITIVE_INFINITY },
      { kind: "wishes", amount: 1 },
    ]) {
      assert.throws(() =>
        UsageOps.admit(access, work as { kind: "voice"; amount: number }, T0),
      );
    }
  });
});

void suite("limits on costly work", () => {
  void test("a burst up to the limit, then refused until the bucket refills", () => {
    const { access } = ledger();
    const story = () =>
      UsageOps.admit(access, { kind: "story", amount: 1 }, T0);
    for (let i = 0; i < LIMITS.story.capacity; i++) {
      assert.equal(story().granted, 1, `story ${i + 1}`);
    }
    const refused = story();
    assert.equal(refused.granted, 0);
    assert.equal(refused.refusal?.reason, "rate");
    assert.equal(refused.refusal?.limit, 30);
    // One more after a thirtieth of the hour, the time it says.
    assert.equal(refused.refusal?.until, T0 + HOUR / 30);
    assert.equal(
      UsageOps.admit(access, { kind: "story", amount: 1 }, T0 + HOUR / 30)
        .granted,
      1,
    );
  });

  void test("votes are limited per person, apart from costly work, and never counted by the month", () => {
    const { access } = ledger();
    const vote = (at = T0) =>
      UsageOps.admit(access, { kind: "vote", amount: 1 }, at);
    for (let i = 0; i < LIMITS.vote.capacity; i++) {
      assert.equal(vote().granted, 1);
    }
    const refused = vote();
    assert.equal(refused.refusal?.reason, "rate");
    assert.equal(refused.refusal?.limit, 120);
    assert.equal(
      UsageOps.admit(access, { kind: "publish", amount: 1 }, T0).refusal,
      null,
    );
    assert.equal(
      vote(T0 + HOUR / 120).granted,
      1,
      "one more, half a minute on",
    );
    // A report can't count votes as work done.
    assert.throws(() =>
      UsageOps.report(
        access,
        {
          source: "s1",
          entries: [
            {
              seq: 1,
              kind: "vote" as never,
              amount: 1,
              at: T0,
              hold: null,
              release: false,
            },
          ],
        },
        T0,
      ),
    );
  });

  void test("each kind has its own bucket", () => {
    const { access } = ledger();
    for (let i = 0; i < LIMITS.publish.capacity; i++) {
      UsageOps.admit(access, { kind: "publish", amount: 1 }, T0);
    }
    assert.notEqual(
      UsageOps.admit(access, { kind: "publish", amount: 1 }, T0).refusal,
      null,
    );
    assert.equal(
      UsageOps.admit(access, { kind: "export", amount: 1 }, T0).refusal,
      null,
    );
    assert.equal(
      UsageOps.admit(access, { kind: "checkout", amount: 1 }, T0).refusal,
      null,
    );
  });

  void test("voice faster than its hourly limit is admitted up to the bucket, and given back unspoken", () => {
    const { access, entry } = ledger({ free: 1_000 });
    const a = UsageOps.admit(access, { kind: "voice", amount: 60_000 }, T0);
    assert.equal(a.granted, 60_000);
    const b = UsageOps.admit(access, { kind: "voice", amount: 500 }, T0);
    assert.equal(b.granted, 0);
    assert.equal(b.refusal?.reason, "rate");
    // Only 10,000 were spoken; releasing the hold gives the rest back.
    UsageOps.report(
      access,
      {
        source: "s1",
        entries: [
          entry("voice", 10_000, a.hold),
          entry("voice", 0, a.hold, true),
        ],
      },
      T0,
    );
    assert.equal(
      UsageOps.admit(access, { kind: "voice", amount: 500 }, T0).granted,
      500,
    );
  });

  void test("the bucket's arithmetic", () => {
    const limit = { capacity: 30, windowMs: HOUR };
    assert.equal(level(undefined, limit, T0), 30);
    assert.equal(level({ tokens: 0, updatedAt: T0 }, limit, T0 + HOUR / 2), 15);
    assert.equal(
      level({ tokens: 20, updatedAt: T0 }, limit, T0 + HOUR * 5),
      30,
    );
    // A clock that went back never drains it.
    assert.equal(level({ tokens: 10, updatedAt: T0 }, limit, T0 - HOUR), 10);
    assert.equal(waitFor(29, 1, limit), 0);
    assert.equal(waitFor(0.5, 1, limit), HOUR / 60);
    // Asking for more than the bucket holds waits only for a full one.
    assert.equal(waitFor(0, 1_000, limit), HOUR);
  });
});
