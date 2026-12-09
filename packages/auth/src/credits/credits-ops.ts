/**
 * A person's ledger of voice minutes, in their PersonDomain: the
 * month's free minutes granted as the month is first touched; spends
 * taken from them first and then from bought minutes; purchases
 * credited once per payment, however many events or answers say it
 * was paid; refunds taking back what is left of what they paid for;
 * and auto top-up, which buys the person's pack again on the card they
 * saved when their minutes run low, never past their monthly ceiling.
 *
 * Every function here but the top-up's charge runs to its end without
 * waiting, in an object that answers one request at a time, so what it
 * reads is what it writes against. The charge waits on Stripe; while
 * it does, the account says a top-up is under way, so no other request
 * starts a second.
 */

import type { StripeApi } from "../billing/stripe.ts";
import { StripeError } from "../billing/stripe.ts";
import type { MonthUsage } from "../usage/usage.ts";
import { monthOf, nextMonthStart } from "../usage/usage.ts";
import * as UsageSql from "../usage/usage-sql.ts";
import type * as Credits from "./credits.ts";
import {
  CHARS_PER_MINUTE,
  MAX_CEILING_CENTS,
  charsOf,
  packOf,
} from "./credits.ts";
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

/**
 * How long a top-up's charge may go unanswered before another may be
 * tried: far past Stripe's answer, which takes a second or two, and
 * past an object evicted while it waited. The next one reuses the
 * charge's idempotency key, so it can never charge twice.
 */
export const TOPUP_PENDING_MS = 10 * 60 * 1000;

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
    auto: 0,
    note: null,
  });
}

/** What is left of each pot now, in characters, before holds. */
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

/** Characters voiced at a moment, as a report says them. */
export interface Spend {
  readonly chars: number;
  readonly at: number;
}

/**
 * Takes what was voiced out of the ledger, the month's free minutes
 * first and bought ones after, as one spend entry per pot and month.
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
  const byMonth = new Map<string, { free: number; bought: number }>();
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
    const free = freeLeft.get(month)!;
    const fromBought = Math.min(Math.max(0, s.chars - free), bought);
    const fromFree = s.chars - fromBought;
    freeLeft.set(month, Math.max(0, free - fromFree));
    bought -= fromBought;
    const m = byMonth.get(month) ?? { free: 0, bought: 0 };
    byMonth.set(month, {
      free: m.free + fromFree,
      bought: m.bought + fromBought,
    });
  }
  for (const [month, m] of byMonth) {
    for (const pot of ["free", "bought"] as const) {
      if (m[pot] > 0) {
        CreditsSql.insertEntry(sql, context, {
          at: now,
          kind: "spend",
          pot,
          month,
          chars: -m[pot],
          cents: null,
          paymentIntent: null,
          auto: 0,
          note: null,
        });
      }
    }
  }
}

/** A payment to credit, as an event or a top-up's own answer says it. */
export interface Purchase {
  readonly intent: string;
  readonly cents: number;
  readonly chars: number;
  readonly auto: boolean;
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
    auto: p.auto ? 1 : 0,
    note: null,
  });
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
): "applied" | "duplicate" | "unknown payment" {
  const { context } = access;
  const { sql } = context;
  const purchase = CreditsSql.selectPurchase(sql, context, r.intent);
  if (purchase === undefined || (purchase.cents ?? 0) <= 0) {
    return "unknown payment";
  }
  const paid = purchase.cents!;
  const before = CreditsSql.refundedOf(sql, context, r.intent);
  const newly = Math.min(r.refunded, paid) - before.cents;
  if (newly <= 0) {
    return "duplicate";
  }
  const owed = Math.round((purchase.chars * newly) / paid);
  const balance = Math.max(0, CreditsSql.boughtBalance(sql, context));
  const taken = Math.min(owed, balance);
  CreditsSql.insertEntry(sql, context, {
    at: now,
    kind: "refund",
    pot: "bought",
    month: monthOf(now),
    chars: -taken,
    cents: -newly,
    paymentIntent: r.intent,
    auto: purchase.auto,
    note:
      taken < owed
        ? `${owed - taken} characters of it were spent before the refund`
        : null,
  });
  return "applied";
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
    auto: 0,
    note: note === null ? null : note.slice(0, 200),
  });
}

/** Keeps the card a purchase saved with Stripe, for auto top-up. */
export function saveCard(
  access: CreditsContextAccess,
  method: string,
  now: number,
): void {
  const { context } = access;
  CreditsSql.updateAccount(
    context.sql,
    { personId: context.personId, paymentMethod: method },
    now,
  );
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
      { personId: context.personId, customerId: customer },
      now,
    );
  }
}

/** The pack auto top-up buys until the person picks: the middle one. */
export function defaultPack(
  pricing: Credits.Pricing,
): Credits.Pack | undefined {
  return pricing.packs[Math.floor((pricing.packs.length - 1) / 2)];
}

/** "$10". */
function dollars(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/**
 * Changes auto top-up as the person asked, or says why not. Turning
 * it on needs a card saved by a purchase; its ceiling is whole dollars,
 * at least the pack's price. Any change clears a notice, since the
 * person has seen it.
 */
export function setAutoTopUp(
  access: CreditsContextAccess,
  setting: Credits.TopUpSetting,
  now: number,
): string | null {
  const { context } = access;
  if (!context.billing) {
    return "Buying minutes isn't open yet.";
  }
  if (!context.canBuy) {
    return "Work accounts can't buy minutes.";
  }
  const pack = packOf(context.pricing, setting?.pack);
  if (pack === undefined) {
    return "Choose one of the packs on offer.";
  }
  const ceiling = setting.ceilingCents;
  if (
    typeof ceiling !== "number" ||
    !Number.isInteger(ceiling) ||
    ceiling % 100 !== 0 ||
    ceiling < pack.cents ||
    ceiling > MAX_CEILING_CENTS
  ) {
    return `Set a monthly limit in whole dollars, from ${dollars(pack.cents)} to ${dollars(MAX_CEILING_CENTS)}.`;
  }
  const account = CreditsSql.ensureAccount(context.sql, context, now);
  const on = setting.on;
  if (on && (account.paymentMethod === null || account.customerId === null)) {
    return "Buy minutes once first. Your card is saved with Stripe then, for auto top-up to use.";
  }
  CreditsSql.updateAccount(
    context.sql,
    {
      personId: context.personId,
      autoTopUp: on ? 1 : 0,
      autoPack: pack.id,
      autoCeilingCents: ceiling,
      notice: null,
      noticeAt: null,
      ...(on && account.autoTopUp === 0 ? { topUpStartedAt: null } : {}),
    },
    now,
  );
  return null;
}

/** Characters admitted and still being voiced, in any month. */
function heldNow(access: CreditsContextAccess, now: number): number {
  const { context } = access;
  UsageSql.deleteExpiredHolds(context.sql, context, now);
  return UsageSql.heldAll(context.sql, context);
}

/** A top-up to make now: its pack, the card, and its number. */
export interface TopUp {
  readonly pack: Credits.Pack;
  readonly customer: string;
  readonly paymentMethod: string;
  readonly attempt: number;
}

/**
 * The top-up to make now, if one is due: auto top-up is on with a
 * card, none is under way, fewer than the threshold's minutes are left
 * (free and bought, less what is being voiced), and the pack fits
 * under this month's ceiling. A pack no longer offered turns auto
 * top-up off; a ceiling reached says so, once a month, and waits for
 * the next.
 */
export function topUpDue(
  access: CreditsContextAccess,
  now: number,
  need = 0,
): TopUp | null {
  const { context } = access;
  if (!context.canBuy) {
    return null;
  }
  const account = CreditsSql.selectAccount(context.sql, context);
  if (
    account?.autoTopUp !== 1 ||
    account.customerId === null ||
    account.paymentMethod === null ||
    (account.topUpStartedAt !== null &&
      now - account.topUpStartedAt < TOPUP_PENDING_MS)
  ) {
    return null;
  }
  const { free, bought } = left(access, now);
  const available = free + bought - heldNow(access, now);
  const threshold = charsOf(context.pricing.topUpBelowMinutes);
  if (available >= Math.max(threshold, need)) {
    return null;
  }
  const pack = packOf(context.pricing, account.autoPack);
  if (pack === undefined) {
    CreditsSql.updateAccount(
      context.sql,
      {
        personId: context.personId,
        autoTopUp: 0,
        notice: "pack",
        noticeAt: now,
      },
      now,
    );
    return null;
  }
  const month = monthOf(now);
  const ceiling =
    account.autoCeilingCents ?? context.pricing.defaultCeilingCents;
  if (
    CreditsSql.autoSpentIn(context.sql, context, month) + pack.cents >
    ceiling
  ) {
    if (
      account.notice !== "ceiling" ||
      account.noticeAt === null ||
      monthOf(account.noticeAt) !== month
    ) {
      CreditsSql.updateAccount(
        context.sql,
        { personId: context.personId, notice: "ceiling", noticeAt: now },
        now,
      );
    }
    return null;
  }
  return {
    pack,
    customer: account.customerId,
    paymentMethod: account.paymentMethod,
    attempt: account.topUpAttempt + 1,
  };
}

/** What became of a top-up. */
export type TopUpResult =
  | "not due"
  | "bought"
  | "pending"
  | "declined"
  | "failed";

/**
 * Makes the top-up that is due, if one is: marks it under way, charges
 * the saved card off session, and credits the pack at once when Stripe
 * says it succeeded (its webhook, arriving too, is then a duplicate).
 * A card refused, or a bank asking for the person to confirm, turns
 * auto top-up off and says why on their account. Stripe unreachable
 * leaves it to be tried at the next spend, with the same idempotency
 * key, so a charge whose answer was lost is never made twice.
 */
export async function topUp(
  access: CreditsContextAccess,
  api: StripeApi,
  now: () => number,
  need = 0,
): Promise<TopUpResult> {
  const { context } = access;
  const due = topUpDue(access, now(), need);
  if (due === null) {
    return "not due";
  }
  const started = now();
  CreditsSql.updateAccount(
    context.sql,
    { personId: context.personId, topUpStartedAt: started },
    started,
  );
  const chars = charsOf(due.pack.minutes);
  try {
    const intent = await api.chargeSaved({
      personId: context.personId,
      customer: due.customer,
      paymentMethod: due.paymentMethod,
      pack: due.pack,
      chars,
      attempt: due.attempt,
    });
    const at = now();
    if (intent.status === "succeeded") {
      credit(
        access,
        { intent: intent.id, cents: due.pack.cents, chars, auto: true },
        at,
      );
      settle(access, due.attempt, null, at);
      return "bought";
    }
    if (intent.status === "processing") {
      // Its webhook credits it, or turns auto top-up off.
      CreditsSql.updateAccount(
        context.sql,
        { personId: context.personId, topUpAttempt: due.attempt },
        at,
      );
      return "pending";
    }
    // Anything else wants the person, who isn't there.
    settle(access, due.attempt, "authentication", at);
    return "declined";
  } catch (err) {
    const at = now();
    if (err instanceof StripeError && err.declined) {
      settle(
        access,
        due.attempt,
        err.code === "authentication_required" ? "authentication" : "declined",
        at,
      );
      return "declined";
    }
    console.error(
      `vizmode credits: a top-up for ${context.personId} was not answered`,
      err,
    );
    CreditsSql.updateAccount(
      context.sql,
      { personId: context.personId, topUpStartedAt: null },
      at,
    );
    return "failed";
  }
}

/**
 * A top-up decided: its number counted, nothing under way, and, for a
 * failure, auto top-up off with a notice. Told twice, by the charge's
 * answer and its webhook, it is the same.
 */
export function settle(
  access: CreditsContextAccess,
  attempt: number,
  failure: Credits.Notice | null,
  now: number,
): void {
  const { context } = access;
  const account = CreditsSql.ensureAccount(context.sql, context, now);
  if (attempt < account.topUpAttempt) {
    return;
  }
  CreditsSql.updateAccount(
    context.sql,
    {
      personId: context.personId,
      topUpAttempt: attempt,
      topUpStartedAt: null,
      ...(failure === null
        ? {}
        : { autoTopUp: 0, notice: failure, noticeAt: now }),
    },
    now,
  );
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
  const account = CreditsSql.selectAccount(sql, context);
  const pack =
    packOf(pricing, account?.autoPack) ?? defaultPack(pricing) ?? null;
  const notice =
    account?.notice === undefined ||
    account.notice === null ||
    (account.notice === "ceiling" &&
      (account.noticeAt === null || monthOf(account.noticeAt) !== month))
      ? null
      : account.notice;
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
    held: heldNow(access, now),
    billing: context.billing,
    canBuy: context.canBuy,
    packs: pricing.packs,
    autoTopUp: {
      on: account?.autoTopUp === 1,
      pack: pack?.id ?? null,
      ceilingCents: account?.autoCeilingCents ?? pricing.defaultCeilingCents,
      spentCents: CreditsSql.autoSpentIn(sql, context, month),
      cardSaved:
        (account?.paymentMethod ?? null) !== null &&
        (account?.customerId ?? null) !== null,
      belowMinutes: pricing.topUpBelowMinutes,
    },
    notice,
    history: CreditsSql.selectHistory(sql, context, HISTORY).map((e) => ({
      at: new Date(e.at).toISOString(),
      kind:
        e.kind === "purchase"
          ? e.auto === 1
            ? "auto"
            : "purchase"
          : e.kind === "refund"
            ? "refund"
            : "grant",
      minutes:
        e.chars < 0
          ? -Math.round(-e.chars / CHARS_PER_MINUTE)
          : Math.round(e.chars / CHARS_PER_MINUTE),
      cents: e.cents,
    })),
    usage: {
      stories: usage.stories,
      exports: usage.exports,
      publications: usage.publications,
    },
  };
}

export type { CreditsContextAccess as ContextAccess };
