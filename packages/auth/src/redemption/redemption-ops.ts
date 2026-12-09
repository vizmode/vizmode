/**
 * A person's uses of promo codes, decided in their own object
 * (redemption.ts). Two objects take part in each use: the code's,
 * which counts every use against the code's limit, and the person's,
 * which records the use in their ledger. So that neither limit is ever
 * passed, and no use is lost or given twice:
 *
 * 1. The person's object writes the use, pending, before asking the
 *    code anything. Its own count of the code's pending and committed
 *    uses is the per-account limit, and a second redemption of the
 *    same code a moment later sees the first.
 * 2. The code's object reserves the use, counted at once, or refuses.
 * 3. The person's object decides the use, once: free minutes granted
 *    with it in one step that nothing can interleave, or, for a
 *    discount, when Stripe's webhook says the pack was paid for.
 * 4. The code's object is told: committed, or released.
 *
 * If step 4 is lost, or the person's object fails between 2 and 3, the
 * code's object asks this one once the use's hold runs out
 * (outcome()), and this one answers what it decided, deciding
 * "released" for a redemption still pending by then, so the use is
 * never held forever and never released once given. Every step is
 * idempotent by the use's id, so any of them may be repeated.
 */

import type { BillingContext } from "../billing/billing-ops.ts";
import type { CheckoutDiscount, StripeApi } from "../billing/stripe.ts";
import { StripeError } from "../billing/stripe.ts";
import type * as Credits from "../credits/credits.ts";
import { CHARS_PER_MINUTE, packOf } from "../credits/credits.ts";
import * as CreditsOps from "../credits/credits-ops.ts";
import * as CreditsSql from "../credits/credits-sql.ts";
import { isWork } from "../person/person.ts";
import type * as Promo from "../promo/promo.ts";
import { MIN_CHARGE_CENTS, codeKey, discounted } from "../promo/promo.ts";
import type { PromoPort } from "../promo/promo-client.ts";
import {
  CHECKOUT_HOLD_MS,
  CHECKOUT_OPEN_MS,
  REDEEM_HOLD_MS,
} from "../promo/promo-ops.ts";
import * as UsageOps from "../usage/usage-ops.ts";
import type * as Redemption from "./redemption.ts";
import { offWords, refusal } from "./redemption.ts";
import * as RedemptionSql from "./redemption-sql.ts";

/** What a redemption needs: the person's ledger, and who they are. */
export type RedemptionContext = BillingContext;

interface RedemptionContextAccess {
  readonly context: RedemptionContext;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long past its session's end a discounted checkout's use waits
 * for Stripe's word before it is given back: the three days Stripe
 * retries a webhook for.
 */
export const WEBHOOK_WAIT_MS = 3 * DAY_MS;

/** The page's name for an attempt: a UUID, or nothing. */
function attemptOf(value: unknown): string | null {
  return typeof value === "string" && /^[0-9a-f-]{36}$/.test(value)
    ? value
    : null;
}

/** One more try of a code, if this person's limit has room. */
function tried(access: RedemptionContextAccess, now: number): boolean {
  return (
    UsageOps.admit(access, { kind: "promo", amount: 1 }, now).refusal === null
  );
}

/** Gives a use back to its code, without waiting on or minding failure. */
function giveBack(port: PromoPort, code: string, useId: string): Promise<void> {
  return port.release(code, useId).then(
    () => undefined,
    (err: unknown) => {
      // Its hold runs out, and the code's object asks then.
      console.error("vizmode promo: a use wasn't given back yet", err);
    },
  );
}

/** Tells the code a use was given, without minding failure. */
function tellCommitted(
  port: PromoPort,
  code: string,
  useId: string,
): Promise<void> {
  return port.commit(code, useId).then(
    () => undefined,
    (err: unknown) => {
      console.error("vizmode promo: a use wasn't confirmed yet", err);
    },
  );
}

/** The minutes a committed use gave, from the ledger. */
function grantedBy(
  access: RedemptionContextAccess,
  useId: string,
): { readonly minutes: number; readonly expiresAt: string | null } {
  const { context } = access;
  const entry = CreditsSql.selectEntries(context.sql, context).find(
    (e) => e.kind === "promo" && e.lot === useId,
  );
  return {
    minutes: Math.round((entry?.chars ?? 0) / CHARS_PER_MINUTE),
    expiresAt:
      entry?.expiresAt == null ? null : new Date(entry.expiresAt).toISOString(),
  };
}

/**
 * What a discount code takes off each pack, for a person who may buy;
 * a pack it would take below Stripe's smallest charge is null.
 */
export function pricesWith(
  pricing: Credits.Pricing,
  terms: Pick<Promo.Terms, "kind" | "amount">,
): Redemption.PackPrice[] {
  return pricing.packs.map((p) => {
    const cents = discounted(terms, p.cents);
    return { pack: p.id, cents: cents < MIN_CHARGE_CENTS ? null : cents };
  });
}

/**
 * A code typed in "Have a code?": free minutes granted at once, or a
 * discount code's terms and each pack's price with it, to apply at the
 * pack choice; or why not. `attempt` is the page's own name for the
 * try, so one sent again after its answer was lost answers again
 * rather than redeeming twice. Every try counts against the person's
 * limit, unless it was answered before.
 */
export async function redeem(
  access: RedemptionContextAccess,
  port: PromoPort,
  input: { readonly code: unknown; readonly attempt: unknown },
  now: () => number,
): Promise<Redemption.Redeemed<Credits.View>> {
  const { context } = access;
  const { sql } = context;
  const person = context.person;
  if (person === undefined) {
    return refusal("signin");
  }
  const attempt = attemptOf(input.attempt);
  if (attempt !== null) {
    const had = RedemptionSql.selectByAttempt(sql, context, attempt);
    if (had?.state === "committed") {
      return {
        ok: true,
        kind: "minutes",
        code: had.code,
        ...grantedBy(access, had.useId),
        credits: view(access, now()),
      };
    }
    if (
      had?.state === "pending" &&
      outcome(access, had.useId, now()) === "pending"
    ) {
      return refusal("busy");
    }
  }
  const started = now();
  if (!tried(access, started)) {
    return refusal("rate");
  }
  const code = codeKey(input.code);
  if (code === null) {
    return refusal("unknown");
  }
  // A redemption left pending past its hold, as by this object failing
  // before it asked the code, is released now, so it doesn't count
  // against the person; the code's object, if it reserved one, learns
  // so when it asks. One pending a moment ago is being applied.
  for (const r of RedemptionSql.selectPending(sql, context, code, "redeem")) {
    if (outcome(access, r.useId, started) === "pending") {
      return refusal("busy");
    }
  }
  const useId = crypto.randomUUID();
  const ref = { personId: context.personId, useId };
  const prior = RedemptionSql.countActive(sql, context, code);
  RedemptionSql.insert(sql, {
    ...ref,
    code,
    purpose: "redeem",
    attempt,
    pack: null,
    startedAt: started,
  });
  let answer: Promo.Answer;
  try {
    answer = await port.reserve({
      code,
      useId,
      personId: context.personId,
      purpose: "redeem",
      work: isWork(person),
      prior,
      packCents: null,
    });
  } catch (err) {
    console.error("vizmode promo: a code's object wasn't reached", err);
    RedemptionSql.decide(sql, ref, "released", "error", now());
    await giveBack(port, code, useId);
    return refusal("error");
  }
  if (!answer.ok) {
    RedemptionSql.decide(sql, ref, "released", answer.why, now());
    return refusal(answer.why, { at: answer.at });
  }
  const terms = answer.terms;
  if (!answer.reserved) {
    // A discount code: only checked, since nothing is bought yet.
    RedemptionSql.decide(sql, ref, "released", "discount", now());
    if (!context.canBuy) {
      return refusal(context.billing ? "work-buy" : "off", { terms });
    }
    return {
      ok: true,
      kind: "discount",
      code,
      percent: terms.kind === "percent" ? terms.amount : null,
      offCents: terms.kind === "amount" ? terms.amount : null,
      prices: pricesWith(context.pricing, terms),
    };
  }
  // Decided here, in one step: the use is still pending (its hold may
  // have run out, and the code's object been told it was released), and
  // the minutes and the decision are written together.
  const at = now();
  const row = RedemptionSql.select(sql, ref);
  if (row?.state !== "pending") {
    return refusal("gone");
  }
  const expiresAt =
    terms.minutesExpireDays === null
      ? null
      : at + terms.minutesExpireDays * DAY_MS;
  CreditsOps.promoGrant(
    access,
    { useId, code, minutes: terms.amount, expiresAt },
    at,
  );
  RedemptionSql.decide(sql, ref, "committed", null, at);
  await tellCommitted(port, code, useId);
  return {
    ok: true,
    kind: "minutes",
    code,
    minutes: terms.amount,
    expiresAt: expiresAt === null ? null : new Date(expiresAt).toISOString(),
    credits: view(access, now()),
  };
}

function view(access: RedemptionContextAccess, now: number): Credits.View {
  return CreditsOps.view(access, UsageOps.monthUsage(access, now), now);
}

/**
 * What the person's object decided of a use, for the code's object
 * whose hold on it ran out: committed, released, or still pending. A
 * redemption still pending this long never will be, so it is released
 * here, now, and can no longer be committed. A checkout waits for its
 * session to end and for Stripe's webhook, three days past it, before
 * it is released. A use this object never had, as for a person since
 * deleted, is released.
 */
export function outcome(
  access: RedemptionContextAccess,
  useId: string,
  now: number,
): Redemption.State {
  const { context } = access;
  const ref = { personId: context.personId, useId };
  const row = RedemptionSql.select(context.sql, ref);
  if (row === undefined) {
    return "released";
  }
  if (row.state !== "pending") {
    return row.state;
  }
  const due =
    row.purpose === "redeem"
      ? row.startedAt + REDEEM_HOLD_MS
      : row.session === null
        ? row.startedAt + CHECKOUT_HOLD_MS
        : (row.sessionEndsAt ?? row.startedAt + CHECKOUT_OPEN_MS) +
          WEBHOOK_WAIT_MS;
  if (now < due) {
    return "pending";
  }
  RedemptionSql.decide(context.sql, ref, "released", "abandoned", now);
  return "released";
}

/** A Checkout to open, as the caller opens it (billing-ops.ts's checkout). */
export type Open = (
  discount: CheckoutDiscount,
) => Promise<
  | { readonly ok: true; readonly url: string; readonly session: string }
  | { readonly ok: false; readonly reason: string }
>;

/** A Checkout page, or why there is none. */
export type Opened =
  | { readonly ok: true; readonly url: string }
  | {
      readonly ok: false;
      readonly reason: string;
      readonly why?: Redemption.Why;
    };

/**
 * A pack's Checkout priced with a discount code: a use reserved for
 * the session, which holds it until Stripe says the pack was paid for
 * (committed) or the session ended unpaid (released). A checkout begun
 * before with the same code, as when the person went back and chose
 * another pack, is expired first and its use given back, unless it was
 * paid for already. The session is open 31 minutes, Stripe's least.
 */
export async function checkoutWith(
  access: RedemptionContextAccess,
  port: PromoPort,
  api: StripeApi,
  input: { readonly pack: string; readonly code: unknown },
  open: Open,
  now: () => number,
): Promise<Opened> {
  const { context } = access;
  const { sql } = context;
  const person = context.person;
  if (person === undefined) {
    return refusal("signin");
  }
  const pack = packOf(context.pricing, input.pack);
  if (pack === undefined) {
    return refusal("no-pack");
  }
  if (!tried(access, now())) {
    return refusal("rate");
  }
  const code = codeKey(input.code);
  if (code === null) {
    return refusal("unknown");
  }
  // An earlier checkout with this code: expired, and its use given
  // back, unless it was paid for or is being.
  for (const earlier of RedemptionSql.selectPending(
    sql,
    context,
    code,
    "checkout",
  )) {
    const ref = { personId: context.personId, useId: earlier.useId };
    if (earlier.session === null) {
      if (now() - earlier.startedAt < 60_000) {
        return refusal("busy");
      }
    } else {
      try {
        let status = await api.checkoutStatus(earlier.session);
        if (status === "open") {
          await api.expireCheckout(earlier.session);
          status = "expired";
        }
        if (status === "complete") {
          return refusal("finishing");
        }
      } catch (err) {
        if (err instanceof StripeError && err.status < 500) {
          // Not open to expire any more: paid for a moment ago.
          return refusal("finishing");
        }
        console.error(
          `vizmode promo: an earlier checkout wasn't read: ${err instanceof Error ? err.message : String(err)}`,
        );
        return refusal("error");
      }
    }
    if (RedemptionSql.decide(sql, ref, "released", "replaced", now())) {
      await giveBack(port, code, earlier.useId);
    }
  }
  const useId = crypto.randomUUID();
  const ref = { personId: context.personId, useId };
  const prior = RedemptionSql.countActive(sql, context, code);
  const started = now();
  RedemptionSql.insert(sql, {
    ...ref,
    code,
    purpose: "checkout",
    attempt: null,
    pack: pack.id,
    startedAt: started,
  });
  let answer: Promo.Answer;
  try {
    answer = await port.reserve({
      code,
      useId,
      personId: context.personId,
      purpose: "checkout",
      work: isWork(person),
      prior,
      packCents: pack.cents,
    });
  } catch (err) {
    console.error("vizmode promo: a code's object wasn't reached", err);
    RedemptionSql.decide(sql, ref, "released", "error", now());
    await giveBack(port, code, useId);
    return refusal("error");
  }
  if (!answer.ok) {
    RedemptionSql.decide(sql, ref, "released", answer.why, now());
    return refusal(answer.why, { at: answer.at, pack });
  }
  const cents = answer.cents ?? pack.cents;
  const endsAt = now() + CHECKOUT_OPEN_MS;
  const opened = await open({
    cents,
    useId,
    off: offWords(answer.terms),
    expiresAt: endsAt,
  });
  if (!opened.ok) {
    RedemptionSql.decide(sql, ref, "released", "error", now());
    await giveBack(port, code, useId);
    return { ok: false, reason: opened.reason };
  }
  RedemptionSql.setSession(sql, ref, {
    session: opened.session,
    endsAt,
    cents,
  });
  return { ok: true, url: opened.url };
}

/**
 * A discounted pack paid for, as Stripe's webhook says: its use
 * committed, even if it was released for coming so late, since the
 * money was taken. Answers the code, for the purchase's ledger entry;
 * null for a use this person never began.
 */
export function paid(
  access: RedemptionContextAccess,
  useId: string,
  now: number,
): { readonly useId: string; readonly code: string } | null {
  const { context } = access;
  const ref = { personId: context.personId, useId };
  const row = RedemptionSql.select(context.sql, ref);
  if (row?.purpose !== "checkout") {
    return null;
  }
  if (!RedemptionSql.decide(context.sql, ref, "committed", null, now)) {
    RedemptionSql.commitLate(context.sql, ref, now);
  }
  return { useId, code: row.code };
}

/** A discounted Checkout ended unpaid: its use released, if still pending. */
export function ended(
  access: RedemptionContextAccess,
  useId: string,
  now: number,
): void {
  const { context } = access;
  RedemptionSql.decide(
    context.sql,
    { personId: context.personId, useId },
    "released",
    "expired",
    now,
  );
}

/**
 * Tells a code's object what this one decided of a use, after a
 * webhook decided it: committed or released, each idempotent there.
 */
export async function tell(
  access: RedemptionContextAccess,
  port: PromoPort,
  useId: string,
): Promise<void> {
  const { context } = access;
  const row = RedemptionSql.select(context.sql, {
    personId: context.personId,
    useId,
  });
  if (row === undefined || row.state === "pending") {
    return;
  }
  await (row.state === "committed"
    ? tellCommitted(port, row.code, useId)
    : giveBack(port, row.code, useId));
}

/**
 * For deleting the person's account, before their object is emptied:
 * every code they used forgets them (promo-ops.ts's forget), so no
 * code's object says who used it. Their uses still count in each
 * code's total. Throws if a code's object can't be reached, so the
 * account isn't deleted with a code still naming the person; asked
 * again, each forgets what is left. Answers how many codes there were.
 */
export async function forget(
  access: RedemptionContextAccess,
  port: PromoPort,
): Promise<number> {
  const { context } = access;
  const codes = RedemptionSql.selectCodes(context.sql, context);
  for (const code of codes) {
    await port.forget(code, context.personId);
  }
  return codes.length;
}

export type { RedemptionContextAccess as ContextAccess };
