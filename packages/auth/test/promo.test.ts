/**
 * Promo codes, with no Stripe account and no network: the code's own
 * object (its decisions over its own SQLite) and each person's object
 * (their uses and their ledger, in theirs), joined by a port that
 * answers as the code's object does, a hop away, so redemptions can
 * interleave as they do across Durable Objects:
 *
 * - codes named case-insensitively, and made only once and whole;
 * - concurrent redemptions never past the code's uses, nor one
 *   account's; a use released counted no longer;
 * - start and end dates, pausing (read as no code at all), work
 *   accounts;
 * - the two-object protocol: a use reserved, then committed or
 *   released, every step idempotent, and a person's object that failed
 *   between them decided when the code's object asks;
 * - free minutes in the ledger, expiring where the code says, spent
 *   after the free minutes and before bought ones;
 * - a discount reserved when its Checkout opens, counted when the
 *   webhook says it was paid, released when the session expires or
 *   the person starts another, and refused below Stripe's least charge;
 * - tries limited per person and per address.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { memorySql } from "./sqlite.ts";
import { FakeStripe, thin } from "./stripe.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const Promo = await import("../src/promo/promo.ts");
const PromoOps = await import("../src/promo/promo-ops.ts");
const PromoSql = await import("../src/promo/promo-sql.ts");
const RedemptionOps = await import("../src/redemption/redemption-ops.ts");
const RedemptionSql = await import("../src/redemption/redemption-sql.ts");
const CreditsOps = await import("../src/credits/credits-ops.ts");
const CreditsSql = await import("../src/credits/credits-sql.ts");
const UsageSql = await import("../src/usage/usage-sql.ts");
const UsageOps = await import("../src/usage/usage-ops.ts");
const BillingSql = await import("../src/billing/billing-sql.ts");
const BillingOps = await import("../src/billing/billing-ops.ts");
const { summarize } = await import("../src/billing/billing.ts");
const GuardSql = await import("../src/guard/guard-sql.ts");
const { GUESSES } = await import("../src/guard/guard.ts");
const { CHARS_PER_MINUTE, DEFAULT_PRICING } =
  await import("../src/credits/credits.ts");
const { applyAspectMigrations } = await import("../src/util/migrations.ts");

type Def = import("../src/promo/promo.ts").Def;
type Ask = import("../src/promo/promo.ts").Ask;
type PromoPort = import("../src/promo/promo-client.ts").PromoPort;

const MINUTE = CHARS_PER_MINUTE;
const DAY = 24 * 60 * 60 * 1000;
/** Mid-December, so a test's days never cross into January. */
const T0 = Date.UTC(2026, 11, 10, 12);

/** A person id: 32 hex digits, from a number. */
function personOf(n: number): string {
  return n.toString(16).padStart(32, "0");
}

function def(o: Partial<Def> = {}): Def {
  return {
    code: "TEACHER",
    kind: "minutes",
    amount: 180,
    maxUses: 50,
    maxPerAccount: 1,
    startsAt: null,
    endsAt: null,
    work: false,
    note: "for teachers",
    minutesExpireDays: null,
    ...o,
  };
}

/** A code's object: its storage, and a clock the tests move. */
function codeObject(d: Def | null = def()) {
  const { sql } = memorySql();
  let clock = T0;
  if (d !== null) {
    applyAspectMigrations(sql, PromoSql.migrations);
    assert.notEqual(PromoOps.define(sql, d, clock), "exists");
  }
  const calls: string[] = [];
  /** Loses the next call of this kind on its way, before it is made. */
  const failing = new Set<string>();
  /** Loses the next answer of this kind, after the call was made. */
  const lostAnswers = new Set<string>();
  const hop = async <T>(what: string, run: () => T): Promise<T> => {
    calls.push(what);
    await new Promise((r) => setImmediate(r));
    if (failing.delete(what)) {
      throw new Error(`the ${what} was lost`);
    }
    const answer = run();
    await new Promise((r) => setImmediate(r));
    if (lostAnswers.delete(what)) {
      throw new Error(`the ${what}'s answer was lost`);
    }
    return answer;
  };
  const made = () => PromoSql.selectCode(sql) !== undefined;
  const port: PromoPort = {
    reserve: (ask: Ask) =>
      hop("reserve", () =>
        made()
          ? PromoOps.reserve(sql, ask, clock)
          : { ok: false as const, why: "unknown" as const, at: null },
      ),
    commit: (_code, useId) =>
      hop("commit", () => (made() ? PromoOps.commit(sql, useId, clock) : null)),
    release: (_code, useId) =>
      hop("release", () =>
        made() ? PromoOps.release(sql, useId, clock) : null,
      ),
    forget: (_code, personId) =>
      hop("forget", () => PromoOps.forget(sql, personId, clock)),
  };
  return {
    sql,
    port,
    calls,
    failing,
    lostAnswers,
    at: (t: number) => {
      clock = t;
    },
    counts: () => PromoSql.counts(sql),
    uses: () => PromoSql.selectUses(sql, 1000),
  };
}

/** A person's object: their ledger, uses and limits, signed in. */
function personObject(
  n = 1,
  o: { work?: boolean; billing?: boolean; free?: number } = {},
) {
  const { sql } = memorySql();
  applyAspectMigrations(sql, [
    ...UsageSql.migrations,
    ...CreditsSql.migrations,
    ...BillingSql.migrations,
    ...RedemptionSql.migrations,
  ]);
  const personId = personOf(n);
  const billing = o.billing ?? true;
  const access = {
    context: {
      sql,
      personId,
      person: {
        personId,
        provider: o.work === true ? "claude" : "standin",
        subject: `person-${n}`,
        email: `p${n}@example.com`,
        name: null,
        createdAt: 0,
        signedInAt: 0,
      },
      pricing: { ...DEFAULT_PRICING, freeMinutes: o.free ?? 10 },
      billing,
      canBuy: billing && o.work !== true,
    },
  };
  const ref = { personId };
  return {
    sql,
    personId,
    access,
    entries: () => CreditsSql.selectEntries(sql, ref),
    uses: () => RedemptionSql.selectAll(sql, ref),
    view: (at = T0) =>
      CreditsOps.view(access, UsageOps.monthUsage(access, at), at),
    redeem: (
      port: PromoPort,
      code: string,
      at = T0,
      attempt: string | null = null,
    ) => RedemptionOps.redeem(access, port, { code, attempt }, () => at),
  };
}

void suite("codes are named and made", () => {
  void test("case and spaces around are ignored; anything but letters, digits and single hyphens is no code", () => {
    assert.equal(Promo.codeKey("  teacher "), "TEACHER");
    assert.equal(Promo.codeKey("Spring-2027"), "SPRING-2027");
    for (const bad of [
      "",
      "ab",
      "a".repeat(33),
      "TEA CHER",
      "TEA--CHER",
      "-TEACHER",
      "TEACHER!",
      "TÉACHER",
      42,
      null,
    ]) {
      assert.equal(Promo.codeKey(bad), null, String(bad));
    }
  });

  void test("a definition is checked whole: a percent below 100, uses at least one account's, expiry only for minutes", () => {
    const ok = Promo.defOf({
      code: "teacher",
      kind: "minutes",
      amount: 180,
      maxUses: 50,
    });
    assert.ok(typeof ok !== "string");
    assert.equal(ok.code, "TEACHER");
    assert.equal(ok.maxPerAccount, 1);
    assert.equal(ok.work, false);
    for (const [making, says] of [
      [{ kind: "percent", amount: 100, maxUses: 5 }, /percent/],
      [{ kind: "minutes", amount: 0, maxUses: 5 }, /minutes/],
      [{ kind: "amount", amount: 300, maxUses: 0 }, /uses/],
      [
        { kind: "minutes", amount: 5, maxUses: 2, maxPerAccount: 3 },
        /per account/,
      ],
      [
        { kind: "percent", amount: 20, maxUses: 2, minutesExpireDays: 30 },
        /only free minutes/,
      ],
      [
        { kind: "minutes", amount: 5, maxUses: 2, startsAt: 10, endsAt: 10 },
        /end after/,
      ],
      [{ kind: "gift", amount: 5, maxUses: 2 }, /kind/],
    ] as const) {
      const got = Promo.defOf({ code: "SPRING", ...making });
      assert.equal(typeof got, "string");
      assert.match(got as string, says);
    }
  });

  void test("a code is made once: a second of the same name is refused, and the first stands", () => {
    const code = codeObject();
    assert.equal(PromoOps.define(code.sql, def({ amount: 999 }), T0), "exists");
    assert.equal(PromoOps.summary(code.sql)?.amount, 180);
  });

  void test("a code no one made answers unknown and keeps nothing", async () => {
    const code = codeObject(null);
    const ada = personObject();
    const out = await ada.redeem(code.port, "NOPE");
    assert.equal(out.ok, false);
    assert.equal(!out.ok && out.why, "unknown");
    const tables = code.sql
      .exec("SELECT name FROM sqlite_master WHERE type = 'table'")
      .toArray();
    assert.deepEqual(tables, []);
  });
});

void suite("free minutes from a code", () => {
  void test("are granted at once, once, as minutes that never expire, and the person's history names the code", async () => {
    const code = codeObject();
    const ada = personObject();
    const out = await ada.redeem(code.port, "teacher");
    assert.equal(out.ok, true);
    assert.equal(out.ok && out.kind, "minutes");
    if (out.ok && out.kind === "minutes") {
      assert.equal(out.minutes, 180);
      assert.equal(out.expiresAt, null);
      assert.equal(out.credits.bought, 180 * MINUTE);
      assert.deepEqual(out.credits.history[0], {
        at: new Date(T0).toISOString(),
        kind: "code",
        minutes: 180,
        cents: null,
        code: "TEACHER",
        expiresAt: null,
      });
    }
    assert.deepEqual(code.counts(), { reserved: 0, committed: 1, released: 0 });
    const granted = ada.entries().filter((e) => e.kind === "promo");
    assert.equal(granted.length, 1);
    assert.equal(granted[0]!.pot, "bought");
    // A second try on the same account: already used, nothing more.
    const again = await ada.redeem(code.port, "TEACHER");
    assert.equal(!again.ok && again.why, "already-used");
    assert.equal(!again.ok && again.reason, "You've already used this code.");
    assert.equal(ada.entries().filter((e) => e.kind === "promo").length, 1);
    // Refused before anything was reserved.
    assert.deepEqual(code.counts(), { reserved: 0, committed: 1, released: 0 });
  });

  void test("work whether or not buying is open", async () => {
    const code = codeObject();
    const bob = personObject(2, { billing: false });
    const out = await bob.redeem(code.port, "TEACHER");
    assert.equal(out.ok && out.kind, "minutes");
  });

  void test("that expire are spent after the month's free minutes and before bought ones, and are gone when they expire", async () => {
    const code = codeObject(def({ amount: 20, minutesExpireDays: 30 }));
    const ada = personObject();
    CreditsOps.credit(
      ada.access,
      { intent: "pi_1", cents: 500, chars: 35 * MINUTE },
      T0,
    );
    const out = await ada.redeem(code.port, "TEACHER");
    assert.equal(out.ok && out.kind, "minutes");
    if (out.ok && out.kind === "minutes") {
      assert.equal(out.expiresAt, new Date(T0 + 30 * DAY).toISOString());
      assert.deepEqual(out.credits.expiring, [
        {
          chars: 20 * MINUTE,
          expiresAt: new Date(T0 + 30 * DAY).toISOString(),
        },
      ]);
    }
    assert.equal(CreditsOps.total(ada.access, T0), (10 + 20 + 35) * MINUTE);
    // 15 minutes voiced: 10 free, then 5 of the code's, none bought.
    CreditsOps.spend(
      ada.access,
      [{ chars: 15 * MINUTE, at: T0 + 1000 }],
      T0 + 1000,
    );
    assert.deepEqual(CreditsOps.left(ada.access, T0 + 1000), {
      free: 0,
      bought: 35 * MINUTE,
    });
    assert.equal(CreditsOps.expiringLeft(ada.access, T0 + 1000), 15 * MINUTE);
    // Past their expiry (and into January, whose free minutes are
    // new), what was left of them is gone, and voice past the free
    // minutes is spent from bought ones.
    const late = T0 + 31 * DAY;
    assert.equal(CreditsOps.expiringLeft(ada.access, late), 0);
    CreditsOps.spend(ada.access, [{ chars: 12 * MINUTE, at: late }], late);
    assert.equal(CreditsOps.left(ada.access, late).bought, 33 * MINUTE);
    assert.deepEqual(ada.view(late).expiring, []);
  });

  void test("voice admitted counts what a code gave", async () => {
    const code = codeObject(def({ amount: 5, minutesExpireDays: 7 }));
    const ada = personObject(1, { free: 0 });
    const before = UsageOps.admit(
      ada.access,
      { kind: "voice", amount: MINUTE },
      T0,
    );
    assert.equal(before.granted, 0);
    await ada.redeem(code.port, "TEACHER");
    const after = UsageOps.admit(
      ada.access,
      { kind: "voice", amount: MINUTE },
      T0,
    );
    assert.equal(after.granted, MINUTE);
  });
});

void suite("the limits hold under concurrency", () => {
  void test("sixty people redeeming a code with fifty uses at once: fifty granted, ten told it was used up", async () => {
    const code = codeObject(def({ maxUses: 50 }));
    const people = Array.from({ length: 60 }, (_, i) => personObject(i + 1));
    const outs = await Promise.all(
      people.map((p) => p.redeem(code.port, "TEACHER")),
    );
    const granted = outs.filter((o) => o.ok);
    const refused = outs.filter((o) => !o.ok);
    assert.equal(granted.length, 50);
    assert.equal(refused.length, 10);
    for (const r of refused) {
      assert.equal(!r.ok && r.why, "used-up");
      // Never a count or a limit.
      assert.doesNotMatch(!r.ok ? r.reason : "", /\d/);
    }
    assert.deepEqual(code.counts(), {
      reserved: 0,
      committed: 50,
      released: 0,
    });
    const minutes = people.reduce(
      (n, p) => n + p.entries().filter((e) => e.kind === "promo").length,
      0,
    );
    assert.equal(minutes, 50);
  });

  void test("one person redeeming twice at once is given it once; with two per account, twice and no more", async () => {
    const once = codeObject();
    const ada = personObject();
    const both = await Promise.all([
      ada.redeem(once.port, "TEACHER"),
      ada.redeem(once.port, "TEACHER"),
    ]);
    assert.equal(both.filter((o) => o.ok).length, 1);
    assert.equal(ada.entries().filter((e) => e.kind === "promo").length, 1);

    const twice = codeObject(def({ code: "TWICE", maxPerAccount: 2 }));
    const bob = personObject(2);
    for (const expected of [true, true, false]) {
      const out = await bob.redeem(
        twice.port,
        "TWICE",
        T0 + 1000 * Math.random(),
      );
      assert.equal(out.ok, expected);
    }
    assert.equal(bob.entries().filter((e) => e.kind === "promo").length, 2);
  });

  void test("a use given back no longer counts", async () => {
    const code = codeObject(def({ maxUses: 1 }));
    const ada = personObject(1);
    const bob = personObject(2);
    code.lostAnswers.add("reserve");
    const lost = await ada.redeem(code.port, "TEACHER");
    assert.equal(!lost.ok && lost.why, "error");
    // Ada's reservation was made, its answer lost; she gave it back.
    assert.deepEqual(code.counts(), { reserved: 0, committed: 0, released: 1 });
    const out = await bob.redeem(code.port, "TEACHER");
    assert.equal(out.ok, true);
  });
});

void suite("when a code may be used", () => {
  void test("from its start, until its end; each refusal says when", async () => {
    const start = T0 + DAY;
    const end = T0 + 10 * DAY;
    const code = codeObject(def({ startsAt: start, endsAt: end }));
    const at = (t: number) => {
      code.at(t);
      return t;
    };
    const early = await personObject(1).redeem(
      code.port,
      "TEACHER",
      at(start - 1),
    );
    assert.equal(!early.ok && early.why, "not-started");
    assert.equal(
      !early.ok && early.reason,
      "That code isn't active yet. It starts on December 11, 2026.",
    );
    assert.equal(
      (await personObject(2).redeem(code.port, "TEACHER", at(start))).ok,
      true,
    );
    assert.equal(
      (await personObject(3).redeem(code.port, "TEACHER", at(end - 1))).ok,
      true,
    );
    const late = await personObject(4).redeem(code.port, "TEACHER", at(end));
    assert.equal(!late.ok && late.why, "expired");
    assert.equal(
      !late.ok && late.reason,
      "That code expired on December 20, 2026.",
    );
  });

  void test("a paused code reads exactly as one that doesn't exist, and works again resumed", async () => {
    const code = codeObject();
    const missing = codeObject(null);
    PromoOps.change(code.sql, { code: "TEACHER", paused: true }, T0);
    const paused = await personObject(1).redeem(code.port, "TEACHER");
    const unknown = await personObject(2).redeem(missing.port, "TEACHER");
    assert.deepEqual(paused, unknown);
    PromoOps.change(code.sql, { code: "TEACHER", paused: false }, T0);
    assert.equal((await personObject(3).redeem(code.port, "TEACHER")).ok, true);
  });

  void test("work accounts only where the code says", async () => {
    const plain = codeObject();
    const out = await personObject(1, { work: true }).redeem(
      plain.port,
      "TEACHER",
    );
    assert.equal(!out.ok && out.reason, "That code isn't for work accounts.");
    const forWork = codeObject(def({ code: "STAFF", work: true }));
    const ok = await personObject(2, { work: true }).redeem(
      forWork.port,
      "STAFF",
    );
    assert.equal(ok.ok && ok.kind, "minutes");
  });

  void test("the maintainer's changes: a new end, and uses never below those counted", async () => {
    const code = codeObject(def({ maxUses: 5, maxPerAccount: 1 }));
    await personObject(1).redeem(code.port, "TEACHER");
    await personObject(2).redeem(code.port, "TEACHER");
    assert.match(
      PromoOps.change(code.sql, { code: "TEACHER", maxUses: 1 }, T0) as string,
      /at least 2/,
    );
    const changed = PromoOps.change(
      code.sql,
      { code: "TEACHER", maxUses: 2, endsAt: T0 + DAY },
      T0,
    );
    assert.ok(typeof changed !== "string");
    assert.equal(changed.maxUses, 2);
    const third = await personObject(3).redeem(code.port, "TEACHER");
    assert.equal(!third.ok && third.why, "used-up");
  });
});

void suite("the two objects' protocol", () => {
  void test("reserving, committing and releasing a use again changes nothing; a committed use is never released", () => {
    const code = codeObject();
    const ask: Ask = {
      code: "TEACHER",
      useId: "11111111-1111-4111-8111-111111111111",
      personId: personOf(1),
      purpose: "redeem",
      work: false,
      prior: 0,
      packCents: null,
    };
    const first = PromoOps.reserve(code.sql, ask, T0);
    assert.equal(first.ok && first.reserved, true);
    assert.deepEqual(PromoOps.reserve(code.sql, ask, T0), first);
    assert.deepEqual(code.counts(), { reserved: 1, committed: 0, released: 0 });
    assert.equal(PromoOps.commit(code.sql, ask.useId, T0), "committed");
    assert.equal(PromoOps.commit(code.sql, ask.useId, T0), "committed");
    assert.equal(PromoOps.release(code.sql, ask.useId, T0), "committed");
    assert.deepEqual(code.counts(), { reserved: 0, committed: 1, released: 0 });
    assert.throws(() =>
      PromoOps.reserve(code.sql, { ...ask, personId: personOf(2) }, T0),
    );
  });

  void test("a try sent again with the same attempt is answered again, not redeemed twice", async () => {
    const code = codeObject(def({ maxPerAccount: 3 }));
    const ada = personObject();
    const attempt = "22222222-2222-4222-8222-222222222222";
    const first = await ada.redeem(code.port, "TEACHER", T0, attempt);
    const again = await ada.redeem(code.port, "TEACHER", T0 + 1, attempt);
    assert.equal(first.ok && again.ok, true);
    assert.equal(again.ok && again.kind === "minutes" && again.minutes, 180);
    assert.equal(ada.entries().filter((e) => e.kind === "promo").length, 1);
    assert.deepEqual(code.counts(), { reserved: 0, committed: 1, released: 0 });
  });

  void test("a commit lost on its way: the minutes stand, and the code's object learns it when it asks", async () => {
    const code = codeObject();
    const ada = personObject();
    code.failing.add("commit");
    const out = await ada.redeem(code.port, "TEACHER");
    assert.equal(out.ok, true);
    assert.deepEqual(code.counts(), { reserved: 1, committed: 0, released: 0 });
    const [use] = PromoSql.selectDue(code.sql, T0 + PromoOps.REDEEM_HOLD_MS);
    assert.ok(use !== undefined);
    assert.equal(
      RedemptionOps.outcome(
        ada.access,
        use.useId,
        T0 + PromoOps.REDEEM_HOLD_MS,
      ),
      "committed",
    );
    PromoOps.commit(code.sql, use.useId, T0);
    assert.deepEqual(code.counts(), { reserved: 0, committed: 1, released: 0 });
  });

  void test("a person's object that failed between reserving and deciding: released when asked, and can no longer be given", async () => {
    const code = codeObject(def({ maxUses: 1 }));
    const ada = personObject();
    const useId = "33333333-3333-4333-8333-333333333333";
    // What the person's object wrote before it asked, and then the
    // code's reservation, with no decision after.
    RedemptionSql.insert(ada.sql, {
      personId: ada.personId,
      useId,
      code: "TEACHER",
      purpose: "redeem",
      attempt: null,
      pack: null,
      startedAt: T0,
    });
    PromoOps.reserve(
      code.sql,
      {
        code: "TEACHER",
        useId,
        personId: ada.personId,
        purpose: "redeem",
        work: false,
        prior: 0,
        packCents: null,
      },
      T0,
    );
    // Before the hold runs out: still pending; after: released.
    assert.equal(
      RedemptionOps.outcome(ada.access, useId, T0 + 1000),
      "pending",
    );
    const due = T0 + PromoOps.REDEEM_HOLD_MS;
    assert.equal(PromoSql.selectDue(code.sql, due).length, 1);
    assert.equal(RedemptionOps.outcome(ada.access, useId, due), "released");
    PromoOps.release(code.sql, useId, due);
    assert.deepEqual(code.counts(), { reserved: 0, committed: 0, released: 1 });
    assert.equal(
      RedemptionSql.decide(
        ada.sql,
        { personId: ada.personId, useId },
        "committed",
        null,
        due,
      ),
      false,
    );
    // So its one use is free again.
    assert.equal(
      (await personObject(2).redeem(code.port, "TEACHER", due)).ok,
      true,
    );
  });

  void test("a redemption left pending before the code was asked holds the person back only until its hold runs out", async () => {
    const code = codeObject();
    const ada = personObject();
    // Written pending, and the object failed before it asked the code.
    RedemptionSql.insert(ada.sql, {
      personId: ada.personId,
      useId: "66666666-6666-4666-8666-666666666666",
      code: "TEACHER",
      purpose: "redeem",
      attempt: "77777777-7777-4777-8777-777777777777",
      pack: null,
      startedAt: T0,
    });
    const attempt = "77777777-7777-4777-8777-777777777777";
    const soon = await ada.redeem(code.port, "TEACHER", T0 + 1000, attempt);
    assert.equal(!soon.ok && soon.why, "busy");
    const later = await ada.redeem(
      code.port,
      "TEACHER",
      T0 + PromoOps.REDEEM_HOLD_MS,
      attempt,
    );
    assert.equal(later.ok, true);
    assert.deepEqual(
      ada.uses().map((u) => [u.state, u.why]),
      [
        ["committed", null],
        ["released", "abandoned"],
      ],
    );
  });

  void test("an account deleted: every code it used forgets it, its uses still count in the total, and an account made again may redeem within it", async () => {
    const teacher = codeObject(def({ maxUses: 2 }));
    const spring = codeObject(
      def({ code: "SPRING", kind: "percent", amount: 20, maxUses: 5 }),
    );
    const ada = personObject(1);
    assert.equal((await ada.redeem(teacher.port, "TEACHER")).ok, true);
    // A discount checked only, which the person's object still names.
    await ada.redeem(spring.port, "SPRING");
    // One port per code, as each code's object is its own.
    const ports = new Map([
      ["TEACHER", teacher.port],
      ["SPRING", spring.port],
    ]);
    const forgot = await RedemptionOps.forget(ada.access, {
      ...teacher.port,
      forget: (code, personId) => ports.get(code)!.forget(code, personId),
    });
    assert.equal(forgot, 2);
    // Nothing in the code's object names her; her use still counts.
    assert.deepEqual(
      teacher.uses().map((u) => [u.personId, u.state]),
      [["", "committed"]],
    );
    assert.deepEqual(teacher.counts(), {
      reserved: 0,
      committed: 1,
      released: 0,
    });
    // Her account made again (the same id, a new, empty object): the
    // once-per-account code is hers to redeem again, within its total.
    const again = personObject(1);
    assert.equal((await again.redeem(teacher.port, "TEACHER")).ok, true);
    const bob = await personObject(2).redeem(teacher.port, "TEACHER");
    assert.equal(!bob.ok && bob.why, "used-up");
  });

  void test("an account deleted with a use still held: the use is released, not counted", async () => {
    const code = codeObject(def({ maxUses: 1 }));
    PromoOps.reserve(
      code.sql,
      {
        code: "TEACHER",
        useId: "88888888-8888-4888-8888-888888888888",
        personId: personOf(1),
        purpose: "redeem",
        work: false,
        prior: 0,
        packCents: null,
      },
      T0,
    );
    assert.equal(PromoOps.forget(code.sql, personOf(1), T0), 1);
    assert.deepEqual(code.counts(), { reserved: 0, committed: 0, released: 1 });
    assert.equal((await personObject(2).redeem(code.port, "TEACHER")).ok, true);
  });

  void test("a use the person's object never had, as for an account deleted, is released", () => {
    const ada = personObject();
    assert.equal(
      RedemptionOps.outcome(
        ada.access,
        "44444444-4444-4444-8444-444444444444",
        T0,
      ),
      "released",
    );
  });
});

/** A discount code, a person who may buy, and a fake Stripe. */
function discount(o: Partial<Def> = {}) {
  const code = codeObject(
    def({ code: "SPRING", kind: "percent", amount: 20, maxUses: 2, ...o }),
  );
  const ada = personObject();
  const api = new FakeStripe();
  const returns = BillingOps.returnsOf("https://vizmode.ai");
  const buy = (pack: string, at = T0, c = "spring") =>
    RedemptionOps.checkoutWith(
      ada.access,
      code.port,
      api,
      { pack, code: c },
      (d) => BillingOps.checkout(ada.access, api, pack, returns, () => at, d),
      () => at,
    );
  const apply = (e: Read) => {
    const s = summarize(thin(e.type, e.object), e.object);
    assert.ok(s !== null, `${e.type} is summarized`);
    return BillingOps.applyEvent(ada.access, s, T0);
  };
  return { code, ada, api, buy, apply };
}

/** A thin event's type, and its object as Stripe's API answers it. */
interface Read {
  readonly type: string;
  readonly object: Record<string, unknown>;
}

/** What Stripe's API says of a discounted Checkout, paid or ended. */
function session(
  type: string,
  o: { personId: string; session: string; promo: string; cents: number },
): Read {
  return {
    type,
    object: {
      id: o.session,
      object: "checkout.session",
      mode: "payment",
      status: type === "v1.checkout.session.expired" ? "expired" : "complete",
      payment_status:
        type === "v1.checkout.session.completed" ? "paid" : "unpaid",
      amount_total: o.cents,
      currency: "usd",
      client_reference_id: o.personId,
      // The customer the fake made for the person's first Checkout.
      customer: `cus_for_${o.personId.slice(0, 8)}`,
      payment_intent:
        type === "v1.checkout.session.completed" ? `pi_${o.session}` : null,
      metadata: {
        personId: o.personId,
        pack: "70",
        chars: String(70 * MINUTE),
        kind: "checkout",
        promo: o.promo,
      },
    },
  };
}

void suite("a discount on one pack", () => {
  void test("typed in Have a code?, it says each pack's price with it, and reserves nothing", async () => {
    const { code, ada } = discount();
    const out = await ada.redeem(code.port, "spring");
    assert.deepEqual(out, {
      ok: true,
      kind: "discount",
      code: "SPRING",
      percent: 20,
      offCents: null,
      prices: [
        { pack: "30", cents: 400 },
        { pack: "70", cents: 800 },
        { pack: "150", cents: 1600 },
      ],
    });
    assert.deepEqual(code.counts(), { reserved: 0, committed: 0, released: 0 });
  });

  void test("while buying isn't open, it says what it would take off", async () => {
    const code = codeObject(
      def({ code: "SPRING", kind: "amount", amount: 250 }),
    );
    const out = await personObject(1, { billing: false }).redeem(
      code.port,
      "SPRING",
    );
    assert.equal(
      !out.ok && out.reason,
      "That code takes $2.50 off a pack of minutes, and buying minutes isn't open yet.",
    );
  });

  void test("reserved when Checkout opens at its price, counted when Stripe says it was paid, and named in the history", async () => {
    const { code, ada, api, buy, apply } = discount();
    const opened = await buy("70");
    assert.deepEqual(opened, {
      ok: true,
      url: "https://checkout.stripe.com/c/pay/cs_test_made",
    });
    const sent = api.checkouts[0]!;
    assert.equal(sent.discount?.cents, 800);
    assert.equal(sent.discount?.off, "20%");
    assert.equal(sent.discount?.expiresAt, T0 + PromoOps.CHECKOUT_OPEN_MS);
    assert.deepEqual(code.counts(), { reserved: 1, committed: 0, released: 0 });
    const [use] = ada.uses();
    assert.equal(use?.session, "cs_test_made");
    assert.equal(use?.cents, 800);
    assert.equal(
      apply(
        session("v1.checkout.session.completed", {
          personId: ada.personId,
          session: "cs_test_made",
          promo: sent.discount.useId,
          cents: 800,
        }),
      ),
      "applied",
    );
    assert.equal(ada.uses()[0]?.state, "committed");
    await RedemptionOps.tell(ada.access, code.port, sent.discount.useId);
    assert.deepEqual(code.counts(), { reserved: 0, committed: 1, released: 0 });
    const bought = ada.entries().find((e) => e.kind === "purchase");
    assert.equal(bought?.cents, 800);
    assert.equal(bought?.chars, 70 * MINUTE);
    assert.deepEqual(
      ada.view().history.map((h) => [h.kind, h.cents, h.code]),
      [["purchase", 800, "SPRING"]],
    );
  });

  void test("released when the session expires, so its use is free again", async () => {
    const { code, ada, api, buy, apply } = discount({ maxUses: 1 });
    await buy("70");
    const useId = api.checkouts[0]!.discount!.useId;
    apply(
      session("v1.checkout.session.expired", {
        personId: ada.personId,
        session: "cs_test_made",
        promo: useId,
        cents: 800,
      }),
    );
    assert.equal(ada.uses()[0]?.state, "released");
    await RedemptionOps.tell(ada.access, code.port, useId);
    assert.deepEqual(code.counts(), { reserved: 0, committed: 0, released: 1 });
    assert.equal(ada.entries().filter((e) => e.kind === "purchase").length, 0);
    assert.equal((await buy("70")).ok, true);
  });

  void test("a delayed payment that failed releases it; a card refused on Checkout's page does not", async () => {
    const { ada, api, buy, apply } = discount();
    await buy("70");
    const useId = api.checkouts[0]!.discount!.useId;
    // A card refused on Checkout's own page: the person may try another
    // there, so the session, and its use, stand. Its PaymentIntent's
    // failure is not an event this service acts on at all.
    const refused = {
      id: "pi_refused",
      object: "payment_intent",
      amount: 800,
      currency: "usd",
      customer: `cus_for_${ada.personId.slice(0, 8)}`,
      status: "requires_payment_method",
      last_payment_error: { code: "card_declined", type: "card_error" },
      metadata: {
        personId: ada.personId,
        pack: "70",
        chars: String(70 * MINUTE),
        kind: "checkout",
        promo: useId,
      },
    };
    assert.equal(
      summarize(thin("v1.payment_intent.payment_failed", refused), refused),
      null,
    );
    assert.equal(ada.uses()[0]?.state, "pending");
    // A payment that settles later failed: the session is over.
    apply(
      session("v1.checkout.session.async_payment_failed", {
        personId: ada.personId,
        session: "cs_test_made",
        promo: useId,
        cents: 800,
      }),
    );
    assert.equal(ada.uses()[0]?.state, "released");
  });

  void test("starting another checkout with the code expires the first and gives its use back", async () => {
    const { code, ada, api, buy } = discount({ maxUses: 1 });
    assert.equal((await buy("70")).ok, true);
    // Back from Checkout, the person picks the larger pack.
    const second = await buy("150", T0 + 60_000);
    assert.equal(second.ok, true);
    assert.deepEqual(api.expired, ["cs_test_made"]);
    assert.equal(api.checkouts[1]!.discount?.cents, 1600);
    assert.deepEqual(code.counts(), { reserved: 1, committed: 0, released: 1 });
    assert.deepEqual(
      ada.uses().map((u) => u.state),
      ["pending", "released"],
    );
  });

  void test("but not one already paid for: that one is finishing", async () => {
    const { ada: _ada, api, buy } = discount();
    await buy("70");
    api.sessions.set("cs_test_made", "complete");
    const second = await buy("150", T0 + 60_000);
    assert.equal(
      !second.ok && second.reason,
      "A checkout you began with that code is finishing. Try again in a minute.",
    );
  });

  void test("a discount that would take a pack below Stripe's least charge is refused, with nothing held", async () => {
    const { code, buy } = discount({ kind: "amount", amount: 480 });
    const out = await buy("30");
    assert.equal(
      !out.ok && out.reason,
      "With that code, 30 minutes would cost less than Stripe's smallest charge, $0.50. Choose a larger pack.",
    );
    assert.deepEqual(code.counts(), { reserved: 0, committed: 0, released: 0 });
    assert.equal((await buy("70")).ok, true);
  });

  void test("Stripe unreachable: the use is given back", async () => {
    const { code, api, buy } = discount();
    api.failCheckout = true;
    const out = await buy("70");
    assert.equal(out.ok, false);
    assert.deepEqual(code.counts(), { reserved: 0, committed: 0, released: 1 });
  });

  void test("a free-minutes code given at checkout is refused", async () => {
    const minutes = codeObject();
    const ada = personObject();
    const api = new FakeStripe();
    const out = await RedemptionOps.checkoutWith(
      ada.access,
      minutes.port,
      api,
      { pack: "70", code: "teacher" },
      () => Promise.reject(new Error("never opened")),
      () => T0,
    );
    assert.equal(!out.ok && out.why, "not-discount");
  });

  void test("a checkout's use waits for Stripe's word three days past its session's end before it is released", async () => {
    const { ada, api, buy } = discount();
    await buy("70");
    const useId = api.checkouts[0]!.discount!.useId;
    const ends = T0 + PromoOps.CHECKOUT_OPEN_MS;
    assert.equal(
      RedemptionOps.outcome(ada.access, useId, ends + 1000),
      "pending",
    );
    assert.equal(
      RedemptionOps.outcome(
        ada.access,
        useId,
        ends + RedemptionOps.WEBHOOK_WAIT_MS,
      ),
      "released",
    );
  });

  void test("a payment that arrives after its use was released is counted after all", async () => {
    const { code, ada, api, buy, apply } = discount();
    await buy("70");
    const useId = api.checkouts[0]!.discount!.useId;
    const ends = T0 + PromoOps.CHECKOUT_OPEN_MS;
    RedemptionOps.outcome(
      ada.access,
      useId,
      ends + RedemptionOps.WEBHOOK_WAIT_MS,
    );
    PromoOps.release(code.sql, useId, T0);
    apply(
      session("v1.checkout.session.completed", {
        personId: ada.personId,
        session: "cs_test_made",
        promo: useId,
        cents: 800,
      }),
    );
    assert.equal(ada.uses()[0]?.state, "committed");
    await RedemptionOps.tell(ada.access, code.port, useId);
    assert.deepEqual(code.counts(), { reserved: 0, committed: 1, released: 0 });
  });
});

void suite("guessing is slow", () => {
  void test("a person may try ten codes an hour; a try answered again is free", async () => {
    const code = codeObject(null);
    const ada = personObject();
    for (let i = 0; i < 10; i++) {
      const out = await ada.redeem(code.port, `GUESS-${i}`);
      assert.equal(!out.ok && out.why, "unknown");
    }
    const eleventh = await ada.redeem(code.port, "GUESS-X");
    assert.equal(!eleventh.ok && eleventh.why, "rate");
    assert.equal(
      !eleventh.ok && eleventh.reason,
      "You've tried a lot of codes in the last hour. Try again later.",
    );
    // An hour later, room again.
    const later = await ada.redeem(code.port, "GUESS-Y", T0 + 60 * 60 * 1000);
    assert.equal(!later.ok && later.why, "unknown");
  });

  void test("an address may miss twenty times an hour; a try that named a code gives its turn back", () => {
    const { sql } = memorySql();
    applyAspectMigrations(sql, GuardSql.migrations);
    const school = "a".repeat(64);
    for (let i = 0; i < 100; i++) {
      // A classroom redeeming its code: each try given back.
      assert.equal(GuardSql.takeAttempt(sql, school, T0), true);
      GuardSql.giveAttempt(sql, school, T0);
    }
    for (let i = 0; i < GUESSES.capacity; i++) {
      assert.equal(GuardSql.takeAttempt(sql, school, T0), true);
    }
    assert.equal(GuardSql.takeAttempt(sql, school, T0), false);
    assert.equal(GuardSql.takeAttempt(sql, "b".repeat(64), T0), true);
    // Refilled over the hour, and the full bucket forgotten after it.
    assert.equal(
      GuardSql.takeAttempt(sql, school, T0 + 3 * 60 * 1000 + 1),
      true,
    );
    GuardSql.takeAttempt(sql, "c".repeat(64), T0 + 2 * 60 * 60 * 1000);
    const left = sql.exec("SELECT COUNT(*) AS n FROM PromoAttempt").one() as {
      n: number;
    };
    assert.equal(left.n, 1);
  });
});
