/**
 * Usage and limits in a person's own SQLite, as their PersonDomain
 * keeps them: voice admitted against the plan's allowance and held
 * until reported, reports applied once however often they are sent,
 * and token buckets on costly work, attacked with what a buggy or
 * hostile reporter could send.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const UsageOps = await import("../src/usage/usage-ops.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const PlanSql = await import("../src/plan/plan-sql.ts");
const BillingSql = await import("../src/billing/billing-sql.ts");
const { LIMITS, level, waitFor } = await import("../src/usage/usage-limit.ts");
const { allowancesOf, DEFAULT_ALLOWANCES } =
  await import("../src/plan/plan.ts");
const { monthOf, nextMonthStart } = await import("../src/usage/usage.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");

const ADA = "a".repeat(32);
/** Mid-month, so a test's hour never crosses into the next. */
const T0 = Date.UTC(2026, 11, 10, 12);
const HOUR = 3_600_000;

function ledger(o: { free?: number; paid?: number; billing?: boolean } = {}) {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...UsageSql.migrations,
    ...PlanSql.migrations,
    ...BillingSql.migrations,
  ]);
  const access = {
    context: {
      sql,
      personId: ADA,
      allowances: { free: o.free ?? 8_600, paid: o.paid ?? 150_000 },
      billing: o.billing ?? true,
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

void suite("voice against the plan's allowance", () => {
  void test("admitted whole within the allowance, held, then counted as it is reported", () => {
    const { access, entry } = ledger();
    const a = UsageOps.admit(access, { kind: "voice", amount: 2_000 }, T0);
    assert.equal(a.granted, 2_000);
    assert.equal(a.refusal, null);
    assert.ok(a.hold !== null);
    let month = UsageOps.monthUsage(access, T0);
    assert.equal(month.voice.used, 0);
    assert.equal(month.voice.held, 2_000);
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
    month = UsageOps.monthUsage(access, T0);
    assert.equal(month.voice.used, 1_500);
    assert.equal(month.voice.held, 0);
    assert.equal(month.voice.allowance, 8_600);
  });

  void test("near the end of the allowance, only what is left is admitted, and the refusal says why", () => {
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
    assert.deepEqual(b.refusal, {
      reason: "allowance",
      kind: "voice",
      plan: "free",
      limit: 8_600,
      until: Date.UTC(2027, 0, 1),
      upgrade: true,
    });
    // With billing off, paying is not offered.
    const off = ledger({ billing: false });
    const c = UsageOps.admit(off.access, { kind: "voice", amount: 9_000 }, T0);
    assert.equal(c.refusal?.upgrade, false);
  });

  void test("two stories speaking at once cannot both spend what is left", () => {
    const { access } = ledger({ free: 1_000 });
    const a = UsageOps.admit(access, { kind: "voice", amount: 700 }, T0);
    const b = UsageOps.admit(access, { kind: "voice", amount: 700 }, T0);
    assert.equal(a.granted, 700);
    assert.equal(b.granted, 300);
    const c = UsageOps.admit(access, { kind: "voice", amount: 1 }, T0);
    assert.equal(c.granted, 0);
    assert.equal(c.hold, null);
    assert.equal(c.refusal?.reason, "allowance");
  });

  void test("a hold no report closes expires, and stops counting", () => {
    const { access } = ledger({ free: 1_000 });
    UsageOps.admit(access, { kind: "voice", amount: 1_000 }, T0);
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

  void test("the paid plan's ceiling, and a new month, start again", () => {
    const { access, sql, entry } = ledger({ paid: 20_000 });
    PlanSql.update(
      sql,
      { personId: ADA, status: "active", subscriptionId: "sub_1" },
      T0,
    );
    const a = UsageOps.admit(access, { kind: "voice", amount: 20_000 }, T0);
    assert.equal(a.granted, 20_000);
    UsageOps.report(
      access,
      { source: "s1", entries: [entry("voice", 20_000, a.hold, true)] },
      T0,
    );
    const b = UsageOps.admit(access, { kind: "voice", amount: 10 }, T0 + 1);
    assert.equal(b.refusal?.reason, "ceiling");
    assert.equal(b.refusal?.upgrade, false);
    const january = nextMonthStart(T0) + 1;
    assert.equal(monthOf(january), "2027-01");
    assert.equal(
      UsageOps.admit(access, { kind: "voice", amount: 10 }, january).granted,
      10,
    );
    assert.equal(UsageOps.monthUsage(access, january).voice.used, 0);
  });

  void test("a subscription past due voices on the free allowance", () => {
    const { access, sql } = ledger();
    PlanSql.update(
      sql,
      { personId: ADA, status: "past_due", subscriptionId: "sub_1" },
      T0,
    );
    const a = UsageOps.admit(access, { kind: "voice", amount: 9_000 }, T0);
    assert.equal(a.granted, 8_600);
    assert.equal(a.refusal?.reason, "allowance");
    assert.equal(UsageOps.monthUsage(access, T0).voice.allowance, 8_600);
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
    assert.equal(UsageOps.monthUsage(access, december).voice.used, 100);
    assert.equal(UsageOps.monthUsage(access, january).voice.used, 50);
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
    const { access, entry } = ledger({ paid: 1_000_000 });
    PlanSql.update(access.context.sql, { personId: ADA, status: "active" }, T0);
    const a = UsageOps.admit(access, { kind: "voice", amount: 24_000 }, T0);
    assert.equal(a.granted, 24_000);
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

void suite("allowances are configured", () => {
  void test("from the Worker's vars, with the cost model's numbers when one is missing or unreadable", () => {
    assert.deepEqual(
      allowancesOf({
        VIZMODE_FREE_VOICE_CHARS: "5000",
        VIZMODE_PAID_VOICE_CHARS: "250000",
      }),
      { free: 5_000, paid: 250_000 },
    );
    assert.deepEqual(allowancesOf({}), DEFAULT_ALLOWANCES);
    assert.deepEqual(
      allowancesOf({
        VIZMODE_FREE_VOICE_CHARS: "lots",
        VIZMODE_PAID_VOICE_CHARS: "-1",
      }),
      DEFAULT_ALLOWANCES,
    );
    assert.deepEqual(DEFAULT_ALLOWANCES, { free: 8_600, paid: 150_000 });
  });
});
