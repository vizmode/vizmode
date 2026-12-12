/**
 * A person's ledger of voice minutes, in their PersonDomain: the
 * month's free minutes granted as the month is first touched; spends
 * taken from them first and then from bought minutes; purchases
 * credited once per payment, however many events or answers say it
 * was paid; refunds and chargebacks taking back what is left of what
 * they paid for; and a chargeback won giving it back.
 *
 * Every function here runs to its end without waiting, in an object
 * that answers one request at a time, so what it reads is what it
 * writes against. Nothing here charges anyone: a person buys only on
 * Stripe's own Checkout page.
 */

import type { Minutes, MonthUsage } from "../usage/usage.ts";
import {
  minutesState,
  monthOf,
  nextMonthStart,
  storiesIn,
} from "../usage/usage.ts";
import * as UsageSql from "../usage/usage-sql.ts";
import type * as Credits from "./credits.ts";
import { CHARS_PER_MINUTE, charsOf } from "./credits.ts";
import * as CreditsSql from "./credits-sql.ts";

/** What the ledger needs: the person's own storage, and the pricing. */
export interface CreditsContext {
  readonly sql: SqlStorage;
  readonly personId: string;
  readonly pricing: Credits.Pricing;
  /** Whether buying is open: Stripe is configured. */
  readonly billing: boolean;
  /** Whether this person may buy: billing is open, and not a work account. */
  readonly canBuy: boolean;
}

interface CreditsContextAccess {
  readonly context: CreditsContext;
}

/** The month's free minutes, granted the first time the month is touched. */
function ensureFreeGrant(
  access: CreditsContextAccess,
  month: string,
  at: number,
): void {
  const { context } = access;
  if (CreditsSql.hasFreeGrant(context.sql, context, month)) {
    return;
  }
  CreditsSql.insertEntry(context.sql, context, {
    at,
    kind: "grant",
    pot: "free",
    month,
    chars: charsOf(context.pricing.freeMinutes),
    cents: null,
    paymentIntent: null,
    note: null,
    lot: null,
    expiresAt: null,
  });
}

/**
 * What is left of the month's free minutes and of bought ones (with
 * those given that never expire) now, in characters, before holds.
 */
export function left(
  access: CreditsContextAccess,
  now: number,
): { readonly free: number; readonly bought: number } {
  const { context } = access;
  const month = monthOf(now);
  ensureFreeGrant(access, month, now);
  return {
    free: Math.max(0, CreditsSql.freeIn(context.sql, context, month)),
    bought: Math.max(0, CreditsSql.boughtBalance(context.sql, context)),
  };
}

/** What is left now of minutes codes gave that expire, in characters. */
export function expiringLeft(
  access: CreditsContextAccess,
  now: number,
): number {
  const { context } = access;
  return CreditsSql.selectLots(context.sql, context, now).reduce(
    (sum, l) => sum + l.chars,
    0,
  );
}

/** All that is left now, of every pot, in characters, before holds. */
export function total(access: CreditsContextAccess, now: number): number {
  const { free, bought } = left(access, now);
  return free + expiringLeft(access, now) + bought;
}

/** Characters voiced at a moment, as a report says them. */
export interface Spend {
  readonly chars: number;
  readonly at: number;
}

/**
 * Takes what was voiced out of the ledger: the month's free minutes
 * first, then minutes codes gave that expire, the soonest to expire
 * first, then bought ones (with those given that never expire), as one
 * spend entry per pot, lot and month.
 * Voice a story spoke past what it was admitted (a report that came
 * after its hold expired) is taken from the free minutes, past
 * nothing, so bought minutes never go below none and nothing voiced
 * goes unrecorded.
 */
export function spend(
  access: CreditsContextAccess,
  spends: readonly Spend[],
  now: number,
): void {
  const { context } = access;
  const { sql } = context;
  let bought = Math.max(0, CreditsSql.boughtBalance(sql, context));
  // Every lot a code gave with anything left, expired or not: each
  // spend takes only from those not yet expired when it was voiced.
  const lots = CreditsSql.selectLots(sql, context, 0).map((l) => ({ ...l }));
  const byMonth = new Map<
    string,
    { free: number; lots: Map<string, number>; bought: number }
  >();
  const freeLeft = new Map<string, number>();
  for (const s of spends) {
    if (s.chars <= 0) {
      continue;
    }
    const month = monthOf(s.at);
    if (!freeLeft.has(month)) {
      ensureFreeGrant(access, month, s.at);
      freeLeft.set(month, Math.max(0, CreditsSql.freeIn(sql, context, month)));
    }
    const m = byMonth.get(month) ?? { free: 0, lots: new Map(), bought: 0 };
    byMonth.set(month, m);
    const free = freeLeft.get(month)!;
    const fromFree = Math.min(s.chars, free);
    freeLeft.set(month, free - fromFree);
    m.free += fromFree;
    let rest = s.chars - fromFree;
    for (const l of lots) {
      if (rest <= 0) {
        break;
      }
      if (l.expiresAt <= s.at || l.chars <= 0) {
        continue;
      }
      const take = Math.min(rest, l.chars);
      l.chars -= take;
      rest -= take;
      m.lots.set(l.lot, (m.lots.get(l.lot) ?? 0) + take);
    }
    const fromBought = Math.min(rest, bought);
    bought -= fromBought;
    m.bought += fromBought;
    // Past everything left: from the free minutes, below none.
    m.free += rest - fromBought;
  }
  const entry = (
    month: string,
    pot: Credits.Pot,
    chars: number,
    lot: string | null,
  ) =>
    CreditsSql.insertEntry(sql, context, {
      at: now,
      kind: "spend",
      pot,
      month,
      chars: -chars,
      cents: null,
      paymentIntent: null,
      note: null,
      lot,
      expiresAt: null,
    });
  for (const [month, m] of byMonth) {
    if (m.free > 0) {
      entry(month, "free", m.free, null);
    }
    for (const [lot, chars] of m.lots) {
      entry(month, "promo", chars, lot);
    }
    if (m.bought > 0) {
      entry(month, "bought", m.bought, null);
    }
  }
}

/** A payment to credit, as an event says it. */
export interface Purchase {
  readonly intent: string;
  /** What was charged, tax included. */
  readonly cents: number;
  readonly chars: number;
  /** A discount code's use it was paid with, and the code. */
  readonly promo?: { readonly useId: string; readonly code: string } | null;
}

/**
 * Credits a pack's payment, once: a payment already credited, by its
 * PaymentIntent, changes nothing. Bought minutes never expire.
 */
export function credit(
  access: CreditsContextAccess,
  p: Purchase,
  now: number,
): "applied" | "duplicate" {
  const { context } = access;
  if (CreditsSql.selectPurchase(context.sql, context, p.intent) !== undefined) {
    return "duplicate";
  }
  CreditsSql.insertEntry(context.sql, context, {
    at: now,
    kind: "purchase",
    pot: "bought",
    month: monthOf(now),
    chars: p.chars,
    cents: p.cents,
    paymentIntent: p.intent,
    // A code's use names it as the lot, and the code as the note.
    note: p.promo?.code ?? null,
    lot: p.promo?.useId ?? null,
    expiresAt: null,
  });
  // A refund or chargeback told before the payment was credited is
  // applied now, once, in the order told.
  for (const pending of CreditsSql.takePendingRefunds(
    context.sql,
    context,
    p.intent,
  )) {
    if (pending.kind === "dispute") {
      dispute(access, { intent: p.intent, cents: pending.cents }, now);
    } else {
      refund(access, { intent: p.intent, refunded: pending.cents }, now);
    }
  }
  return "applied";
}

/**
 * Takes back, for a refund, the share of a purchase's minutes the
 * refund is of, as far as they are left: what was refunded before is
 * taken once, and minutes already spent are not owed back. Stripe
 * says what was refunded in all, so a refund told twice takes nothing
 * the second time.
 */
export function refund(
  access: CreditsContextAccess,
  r: { readonly intent: string; readonly refunded: number },
  now: number,
): "applied" | "duplicate" | "pending" {
  const { context } = access;
  const { sql } = context;
  const purchase = CreditsSql.selectPurchase(sql, context, r.intent);
  if (purchase === undefined || (purchase.cents ?? 0) <= 0) {
    // Told before its payment was credited: kept for when it is.
    CreditsSql.insertPendingRefund(
      sql,
      context,
      r.intent,
      { kind: "refund", cents: r.refunded },
      now,
    );
    return "pending";
  }
  const paid = purchase.cents!;
  const before = CreditsSql.refundedOf(sql, context, r.intent);
  const newly = Math.min(r.refunded, paid) - before.cents;
  if (newly <= 0) {
    return "duplicate";
  }
  takeBack(access, purchase, newly, null, now);
  return "applied";
}

/**
 * Takes back, for a chargeback, the share of a purchase's minutes its
 * disputed amount is of, as far as they are left and as a refund would
 * (what was refunded or disputed before is never taken twice).
 */
export function dispute(
  access: CreditsContextAccess,
  d: { readonly intent: string; readonly cents: number },
  now: number,
): "applied" | "duplicate" | "pending" {
  const { context } = access;
  const { sql } = context;
  const purchase = CreditsSql.selectPurchase(sql, context, d.intent);
  if (purchase === undefined || (purchase.cents ?? 0) <= 0) {
    // Told before its payment was credited: kept for when it is.
    CreditsSql.insertPendingRefund(
      sql,
      context,
      d.intent,
      { kind: "dispute", cents: d.cents },
      now,
    );
    return "pending";
  }
  const before = CreditsSql.refundedOf(sql, context, d.intent);
  const newly = Math.min(d.cents, purchase.cents! - before.cents);
  if (newly <= 0) {
    return "duplicate";
  }
  takeBack(access, purchase, newly, "disputed", now);
  return "applied";
}

/**
 * Gives back, for a chargeback closed with the money the service's
 * again (won, an inquiry closed, or prevented), the minutes it took,
 * once. One that waited for its payment to be credited is dropped, so
 * it never takes anything.
 */
export function restore(
  access: CreditsContextAccess,
  d: { readonly intent: string },
  now: number,
): "applied" | "duplicate" {
  const { context } = access;
  const { sql } = context;
  CreditsSql.deletePendingDisputes(sql, context, d.intent);
  const take = CreditsSql.selectDisputeTake(sql, context, d.intent);
  if (take === undefined) {
    return "applied";
  }
  if (CreditsSql.hasRestore(sql, context, d.intent)) {
    return "duplicate";
  }
  CreditsSql.insertEntry(sql, context, {
    at: now,
    kind: "restore",
    pot: "bought",
    month: monthOf(now),
    chars: -take.chars,
    cents: take.cents === null ? null : -take.cents,
    paymentIntent: d.intent,
    note: "dispute won",
    lot: null,
    expiresAt: null,
  });
  return "applied";
}

/**
 * What an early fraud warning on a payment refunds: the share of it
 * whose minutes are left unspent, its minutes taken back now, before
 * Stripe is asked, so none of them can be spent meanwhile; planned
 * once, under a random idempotency key kept here, so a warning told
 * again asks for the same refund. Null if the payment isn't credited
 * yet, to be told again once it is.
 */
export function fraudRefund(
  access: CreditsContextAccess,
  intent: string,
  newKey: () => string,
  now: number,
): CreditsSql.FraudRefund | null {
  const { context } = access;
  const { sql } = context;
  const planned = CreditsSql.selectFraudRefund(sql, context, intent);
  if (planned !== undefined) {
    return planned;
  }
  const purchase = CreditsSql.selectPurchase(sql, context, intent);
  if (purchase === undefined || (purchase.cents ?? 0) <= 0) {
    return null;
  }
  const paid = purchase.cents!;
  const before = CreditsSql.refundedOf(sql, context, intent);
  const unrefunded = Math.max(0, paid - before.cents);
  // Of the purchase's minutes not yet taken back, those still left:
  // bought minutes are one pot, so what is left of this purchase is at
  // most what is left of all of them.
  const ofPurchase = Math.max(0, purchase.chars - before.chars);
  const unspent = Math.min(
    ofPurchase,
    Math.max(0, CreditsSql.boughtBalance(sql, context)),
  );
  const cents =
    ofPurchase === 0
      ? 0
      : Math.min(unrefunded, Math.floor((paid * unspent) / purchase.chars));
  const plan = {
    paymentIntent: intent,
    cents,
    idempotencyKey: newKey(),
    createdAt: now,
  };
  CreditsSql.insertFraudRefund(sql, context, plan);
  if (cents === 0) {
    // Nothing left unspent: nothing to refund, and nothing to ask.
    CreditsSql.finishFraudRefund(sql, context, intent, null, now);
    return { ...plan, refundId: null, doneAt: now };
  }
  takeBack(access, purchase, cents, "early fraud warning", now);
  return { ...plan, refundId: null, doneAt: null };
}

/** A fraud refund Stripe made, or one there was nothing to make of. */
export function fraudRefunded(
  access: CreditsContextAccess,
  intent: string,
  refundId: string | null,
  now: number,
): void {
  const { context } = access;
  CreditsSql.finishFraudRefund(context.sql, context, intent, refundId, now);
}

/** A refund entry for `newly` cents of a purchase, of what is left. */
function takeBack(
  access: CreditsContextAccess,
  purchase: Credits.Entry,
  newly: number,
  why: string | null,
  now: number,
): void {
  const { context } = access;
  const { sql } = context;
  const paid = purchase.cents!;
  const owed = Math.round((purchase.chars * newly) / paid);
  const balance = Math.max(0, CreditsSql.boughtBalance(sql, context));
  const taken = Math.min(owed, balance);
  const spent =
    taken < owed
      ? `${owed - taken} characters of it were spent before the refund`
      : null;
  CreditsSql.insertEntry(sql, context, {
    at: now,
    kind: "refund",
    pot: "bought",
    month: monthOf(now),
    chars: -taken,
    cents: -newly,
    paymentIntent: purchase.paymentIntent,
    note: why === null ? spent : spent === null ? why : `${why}: ${spent}`,
    lot: null,
    expiresAt: null,
  });
}

/** The most minutes the maintainer may grant at once. */
export const MAX_GRANT_MINUTES = 100_000;

/** Minutes the maintainer gives by hand: bought minutes, never expiring. */
export function grant(
  access: CreditsContextAccess,
  minutes: number,
  note: string | null,
  now: number,
): void {
  if (
    !Number.isInteger(minutes) ||
    minutes < 1 ||
    minutes > MAX_GRANT_MINUTES
  ) {
    throw new Error(
      `grant a whole number of minutes, 1 to ${MAX_GRANT_MINUTES}`,
    );
  }
  const { context } = access;
  CreditsSql.insertEntry(context.sql, context, {
    at: now,
    kind: "grant",
    pot: "bought",
    month: monthOf(now),
    chars: charsOf(minutes),
    cents: null,
    paymentIntent: null,
    note: note === null ? null : note.slice(0, 200),
    lot: null,
    expiresAt: null,
  });
}

/** Minutes a code's use gives, as redemption/ decides it. */
export interface PromoGrant {
  readonly useId: string;
  readonly code: string;
  readonly minutes: number;
  /** When they expire, in ms; null for never. */
  readonly expiresAt: number | null;
}

/**
 * Minutes a promo code gave, once per use: those that never expire
 * are bought minutes, as the maintainer's grants are; those that do
 * are a lot of their own, spent before bought ones.
 */
export function promoGrant(
  access: CreditsContextAccess,
  g: PromoGrant,
  now: number,
): "applied" | "duplicate" {
  const { context } = access;
  if (CreditsSql.hasPromo(context.sql, context, g.useId)) {
    return "duplicate";
  }
  CreditsSql.insertEntry(context.sql, context, {
    at: now,
    kind: "promo",
    pot: g.expiresAt === null ? "bought" : "promo",
    month: monthOf(now),
    chars: charsOf(g.minutes),
    cents: null,
    paymentIntent: null,
    note: g.code,
    lot: g.useId,
    expiresAt: g.expiresAt,
  });
  return "applied";
}

/** Links the person's Stripe customer, if none is linked yet. */
export function linkCustomer(
  access: CreditsContextAccess,
  customer: string,
  now: number,
): void {
  const { context } = access;
  const account = CreditsSql.ensureAccount(context.sql, context, now);
  if (account.customerId === null) {
    CreditsSql.updateAccount(
      context.sql,
      {
        personId: context.personId,
        customerId: customer,
        customerKey: null,
        customerKeyAt: null,
      },
      now,
    );
  }
}

/**
 * How long the key a customer is made under is used again: long enough
 * for every retry of one purchase, and well inside the 24 hours Stripe
 * keeps a key. After it, a new key; at worst, a customer made under the
 * old one whose answer was lost is left unused, with no card and no
 * payment.
 */
export const CUSTOMER_KEY_MS = 60 * 60 * 1000;

/**
 * The idempotency key to make the person's Stripe customer under: the
 * one kept, if it is recent, or a new one, random, kept until a
 * customer is linked. Never the person's id, so an account deleted and
 * made again never gets the customer deleted with it (Stripe would
 * answer a key it remembers with the customer it made then).
 */
export function customerKey(
  access: CreditsContextAccess,
  newKey: () => string,
  now: number,
): string {
  const { context } = access;
  const account = CreditsSql.ensureAccount(context.sql, context, now);
  if (
    account.customerKey !== null &&
    account.customerKeyAt !== null &&
    now - account.customerKeyAt < CUSTOMER_KEY_MS
  ) {
    return account.customerKey;
  }
  const key = newKey();
  CreditsSql.updateAccount(
    context.sql,
    { personId: context.personId, customerKey: key, customerKeyAt: now },
    now,
  );
  return key;
}

/** Drops the key, as one Stripe refused, so the next try makes a new one. */
export function dropCustomerKey(
  access: CreditsContextAccess,
  now: number,
): void {
  const { context } = access;
  CreditsSql.updateAccount(
    context.sql,
    { personId: context.personId, customerKey: null, customerKeyAt: null },
    now,
  );
}

/**
 * Where the person's minutes stand now, as the surfaces that remind
 * them say it: what is left of every pot less what is being voiced, and
 * of it the month's free minutes.
 */
export function minutes(access: CreditsContextAccess, now: number): Minutes {
  const { context } = access;
  const { free } = left(access, now);
  const all = Math.max(0, total(access, now) - heldNow(access, now));
  return {
    state: minutesState(all, CHARS_PER_MINUTE),
    left: all,
    free: Math.min(free, all),
    allowance: CreditsSql.freeGrantedIn(context.sql, context, monthOf(now)),
    refillsAt: nextMonthStart(now),
    buy: context.canBuy,
    stories: storiesIn(all, CHARS_PER_MINUTE),
    narrateNew: narratesNew(access),
  };
}

/**
 * Whether new beats are narrated as they are committed ("Narrate new
 * beats"): on for anyone who never turned it off.
 */
export function narratesNew(access: CreditsContextAccess): boolean {
  const { context } = access;
  return CreditsSql.selectAccount(context.sql, context)?.narrateNew !== 0;
}

/**
 * Turns "Narrate new beats" on or off, as the person asked. Off, voice
 * not asked for by hand is refused (UsageOps.admit), so new beats show
 * captions and spend nothing; narrating a story by hand still works.
 */
export function setNarrateNew(
  access: CreditsContextAccess,
  on: boolean,
  now: number,
): void {
  const { context } = access;
  CreditsSql.updateAccount(
    context.sql,
    { personId: context.personId, narrateNew: on ? 1 : 0 },
    now,
  );
}

/** Characters admitted and still being voiced, in any month. */
function heldNow(access: CreditsContextAccess, now: number): number {
  const { context } = access;
  UsageSql.deleteExpiredHolds(context.sql, context, now);
  return UsageSql.heldAll(context.sql, context);
}

/** How many history lines the account page shows. */
const HISTORY = 10;

/** The person's minutes, as their account page shows them. */
export function view(
  access: CreditsContextAccess,
  usage: MonthUsage,
  now: number,
): Credits.View {
  const { context } = access;
  const { sql, pricing } = context;
  const month = monthOf(now);
  const { free, bought } = left(access, now);
  const allowance = CreditsSql.freeGrantedIn(sql, context, month);
  const all = Math.max(0, total(access, now) - heldNow(access, now));
  const account = CreditsSql.selectAccount(sql, context);
  return {
    charsPerMinute: CHARS_PER_MINUTE,
    month,
    refillsAt: new Date(nextMonthStart(now)).toISOString(),
    free: {
      allowance,
      used: Math.min(allowance, Math.max(0, allowance - free)),
      left: free,
    },
    bought,
    expiring: CreditsSql.selectLots(sql, context, now).map((l) => ({
      chars: l.chars,
      expiresAt: new Date(l.expiresAt).toISOString(),
    })),
    held: heldNow(access, now),
    state: minutesState(all, CHARS_PER_MINUTE),
    stories: storiesIn(all, CHARS_PER_MINUTE),
    narrateNew: account?.narrateNew !== 0,
    billing: context.billing,
    canBuy: context.canBuy,
    packs: pricing.packs,
    history: CreditsSql.selectHistory(sql, context, HISTORY).map((e) => ({
      at: new Date(e.at).toISOString(),
      kind:
        e.kind === "purchase" || e.kind === "refund"
          ? e.kind
          : e.kind === "restore"
            ? "restored"
            : e.kind === "promo"
              ? "code"
              : "grant",
      minutes:
        e.chars < 0
          ? -Math.round(-e.chars / CHARS_PER_MINUTE)
          : Math.round(e.chars / CHARS_PER_MINUTE),
      cents: e.cents,
      code: e.kind === "promo" || e.lot !== null ? e.note : null,
      expiresAt:
        e.expiresAt === null ? null : new Date(e.expiresAt).toISOString(),
    })),
    usage: {
      stories: usage.stories,
      exports: usage.exports,
      publications: usage.publications,
    },
  };
}

export type { CreditsContextAccess as ContextAccess };
