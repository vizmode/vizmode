/**
 * A promo code's decisions, in its own object: whether a person may use
 * it now, a use reserved for them, and that use committed or released
 * as their object decides it. Each runs to its end without waiting, in
 * an object that answers one request at a time, so the count it checks
 * is the count it writes against: two redemptions at once of a code
 * with one use left reserve it once.
 *
 * Every call naming a use is idempotent: reserving it again answers as
 * the first time did, and committing or releasing it again changes
 * nothing. A committed use is never released.
 */

import type * as Promo from "./promo.ts";
import { MIN_CHARGE_CENTS, discounted, isDiscount } from "./promo.ts";
import * as PromoSql from "./promo-sql.ts";

/**
 * How long a redemption's reservation waits for the person's object to
 * decide it before this object asks it: far past the moment a
 * redemption takes, and short enough that a use whose person's object
 * failed between the two is given back within minutes.
 */
export const REDEEM_HOLD_MS = 2 * 60 * 1000;

/**
 * How long a discounted Checkout stays open: Stripe's shortest,
 * 30 minutes, and a minute's margin for the clocks.
 */
export const CHECKOUT_OPEN_MS = 31 * 60 * 1000;

/**
 * A checkout's reservation waits for the session to end, and then for
 * its webhook a little longer, before this object asks the person's.
 */
export const CHECKOUT_HOLD_MS = CHECKOUT_OPEN_MS + 5 * 60 * 1000;

/** How long to wait before asking again of a use still undecided. */
export const ASK_AGAIN_MS = 60 * 60 * 1000;

/** Makes the code, once: one already made here is refused. */
export function define(
  sql: SqlStorage,
  def: Promo.Def,
  now: number,
): Promo.Val | "exists" {
  if (PromoSql.selectCode(sql) !== undefined) {
    return "exists";
  }
  return PromoSql.insertCode(sql, def, now);
}

/** The code with its uses counted, for the maintainer; null if none. */
export function summary(sql: SqlStorage): Promo.Summary | null {
  const code = PromoSql.selectCode(sql);
  return code === undefined ? null : { ...code, uses: PromoSql.counts(sql) };
}

function termsOf(code: Promo.Val): Promo.Terms {
  return {
    code: code.code,
    kind: code.kind,
    amount: code.amount,
    minutesExpireDays: code.minutesExpireDays,
  };
}

function refused(why: Promo.Why, at: number | null = null): Promo.Answer {
  return { ok: false, why, at };
}

/**
 * Whether the person may use the code now, read from what it is and
 * how often it was used: refusals in the order that tells the person
 * most truly what stands in the way, a code paused reading as one that
 * doesn't exist. A checkout's answer has the pack's price with the
 * discount, refused below Stripe's smallest charge.
 */
export function eligible(
  code: Promo.Val | undefined,
  ask: Promo.Ask,
  used: { readonly all: number; readonly theirs: number },
  now: number,
): Promo.Answer {
  if (code === undefined || code.paused || code.code !== ask.code) {
    return refused("unknown");
  }
  if (ask.work && !code.work) {
    return refused("work");
  }
  if (code.startsAt !== null && now < code.startsAt) {
    return refused("not-started", code.startsAt);
  }
  if (code.endsAt !== null && now >= code.endsAt) {
    return refused("expired", code.endsAt);
  }
  const discount = isDiscount(code.kind);
  let cents: number | null = null;
  if (ask.purpose === "checkout") {
    if (!discount) {
      return refused("not-discount");
    }
    const pack = ask.packCents;
    if (pack === null || !Number.isInteger(pack) || pack <= 0) {
      throw new Error("a checkout names its pack's price");
    }
    cents = discounted(code, pack);
    if (cents < MIN_CHARGE_CENTS) {
      return refused("minimum");
    }
  }
  if (Math.max(used.theirs, ask.prior) >= code.maxPerAccount) {
    return refused("already-used");
  }
  if (used.all >= code.maxUses) {
    return refused("used-up");
  }
  return {
    ok: true,
    reserved: ask.purpose === "checkout" || !discount,
    terms: termsOf(code),
    cents,
  };
}

/**
 * Answers the person's ask: a use reserved for free minutes or a
 * checkout, counted against both limits until it is decided; for a
 * discount code typed in "Have a code?", only whether it may be used
 * and what it takes off, with nothing reserved. Asked again for the
 * same use, it answers as it did, without counting it twice.
 */
export function reserve(
  sql: SqlStorage,
  ask: Promo.Ask,
  now: number,
): Promo.Answer {
  const code = PromoSql.selectCode(sql);
  const had =
    code === undefined ? undefined : PromoSql.selectUse(sql, ask.useId);
  if (had !== undefined) {
    if (had.personId !== ask.personId) {
      throw new Error("a use named for someone else");
    }
    if (had.state === "released") {
      return refused("gone");
    }
    return {
      ok: true,
      reserved: true,
      terms: termsOf(code!),
      cents:
        ask.purpose === "checkout" && ask.packCents !== null
          ? discounted(code!, ask.packCents)
          : null,
    };
  }
  const answer = eligible(
    code,
    ask,
    code === undefined
      ? { all: 0, theirs: 0 }
      : {
          all: PromoSql.countActive(sql),
          theirs: PromoSql.countActiveOf(sql, ask.personId),
        },
    now,
  );
  if (answer.ok && answer.reserved) {
    PromoSql.insertUse(sql, {
      useId: ask.useId,
      personId: ask.personId,
      purpose: ask.purpose,
      state: "reserved",
      reservedAt: now,
      holdUntil:
        now + (ask.purpose === "checkout" ? CHECKOUT_HOLD_MS : REDEEM_HOLD_MS),
      decidedAt: null,
    });
  }
  return answer;
}

/**
 * The use given: minutes granted, or a discounted pack paid for. A use
 * released already is committed too, since a payment that arrives that
 * late was made, and the code then counts it past its limit rather than
 * refuse money taken. Answers its state, or null for no such use.
 */
export function commit(
  sql: SqlStorage,
  useId: string,
  now: number,
): Promo.UseState | null {
  const use =
    PromoSql.selectCode(sql) === undefined
      ? undefined
      : PromoSql.selectUse(sql, useId);
  if (use === undefined) {
    return null;
  }
  if (use.state !== "committed") {
    if (use.state === "released") {
      console.warn(
        "vizmode promo: a use given back was committed after all, by a late payment",
      );
    }
    PromoSql.decideUse(sql, useId, "committed", now);
  }
  return "committed";
}

/**
 * The use given back, no longer counted: a redemption that failed, a
 * checkout that expired. A committed use stays committed. Answers its
 * state, or null for no such use.
 */
export function release(
  sql: SqlStorage,
  useId: string,
  now: number,
): Promo.UseState | null {
  const use =
    PromoSql.selectCode(sql) === undefined
      ? undefined
      : PromoSql.selectUse(sql, useId);
  if (use === undefined) {
    return null;
  }
  if (use.state === "reserved") {
    PromoSql.decideUse(sql, useId, "released", now);
    return "released";
  }
  return use.state;
}

/**
 * Forgets who used the code, for a person deleting their account: a
 * use of theirs still held is released, and every use of theirs loses
 * its person, so nothing here says it was theirs. Their committed uses
 * still count against the code's total; only one account's own limit
 * forgets them, so an account made again may use the code again, as
 * the total allows. Answers how many uses were theirs.
 */
export function forget(sql: SqlStorage, personId: string, now: number): number {
  if (PromoSql.selectCode(sql) === undefined) {
    return 0;
  }
  return PromoSql.forgetPerson(sql, personId, now);
}

/**
 * Pauses or resumes the code, or changes its end or its uses; the uses
 * may not go below those already counted, nor below one account's.
 */
export function change(
  sql: SqlStorage,
  c: Promo.Change,
  now: number,
): Promo.Summary | string {
  const code = PromoSql.selectCode(sql);
  if (code === undefined || code.code !== c.code) {
    return "no such code";
  }
  if (c.maxUses !== undefined) {
    const active = PromoSql.countActive(sql);
    if (
      !Number.isInteger(c.maxUses) ||
      c.maxUses < Math.max(1, active, code.maxPerAccount) ||
      c.maxUses > 1_000_000
    ) {
      return `uses: a whole number, at least ${Math.max(1, active, code.maxPerAccount)} (used or held so far, and one account's limit), at most 1000000`;
    }
  }
  if (c.endsAt !== undefined && c.endsAt !== null) {
    if (!Number.isInteger(c.endsAt)) {
      return "ends: a time in ms";
    }
    if (code.startsAt !== null && c.endsAt <= code.startsAt) {
      return "it must end after it starts";
    }
  }
  PromoSql.updateCode(
    sql,
    {
      ...(c.paused === undefined ? {} : { paused: c.paused }),
      ...(c.endsAt === undefined ? {} : { endsAt: c.endsAt }),
      ...(c.maxUses === undefined ? {} : { maxUses: c.maxUses }),
    },
    now,
  );
  return summary(sql)!;
}
