/**
 * Billing for one person, in their PersonDomain: Stripe's verified
 * events applied to their minutes, once each; what is left unspent of
 * a payment refunded when its card's issuer warns of fraud; a pack's
 * Checkout opened for them; and their billing forgotten when their
 * account is deleted.
 *
 * Events can arrive in any order and more than once (Stripe's
 * documentation says both). Each is applied once, by its id, and a
 * payment is credited once, by its PaymentIntent, whichever of its
 * events says first that it was paid.
 */

import { charsOf } from "../credits/credits.ts";
import * as CreditsOps from "../credits/credits-ops.ts";
import * as CreditsSql from "../credits/credits-sql.ts";
import type * as Person from "../person/person.ts";
import * as RedemptionOps from "../redemption/redemption-ops.ts";
import type { StripeEventSummary } from "./billing.ts";
import * as BillingSql from "./billing-sql.ts";
import type { CheckoutDiscount, StripeApi } from "./stripe.ts";
import { StripeError } from "./stripe.ts";

export interface BillingContext extends CreditsOps.CreditsContext {
  /** The person as they signed in, if they ever did. */
  readonly person: Person.Val | undefined;
}

interface BillingContextAccess {
  readonly context: BillingContext;
}

/** What became of an event. */
export type Applied =
  | "applied"
  | "duplicate"
  | "unknown person"
  | "another customer"
  | "pending"
  | "ignored";

/**
 * Applies a verified event to the person's minutes, once: an event
 * whose id was applied before changes nothing. An event for someone
 * who never signed in here, or whose account was deleted, is not kept,
 * so it cannot bring their object back. An event naming another
 * customer than the person's is kept, so it is not tried again, and
 * changes nothing. An early fraud warning is earlyFraudWarning's.
 */
export function applyEvent(
  access: BillingContextAccess,
  event: StripeEventSummary,
  now: number,
): Applied {
  const { context } = access;
  const { sql } = context;
  if (context.person === undefined) {
    return "unknown person";
  }
  if (BillingSql.hasEvent(sql, context, event.id)) {
    return "duplicate";
  }
  const account = CreditsSql.ensureAccount(sql, context, now);
  let applied: Applied;
  if (
    account.customerId !== null &&
    event.customer !== null &&
    event.customer !== account.customerId
  ) {
    applied = "another customer";
  } else {
    if (event.customer !== null) {
      CreditsOps.linkCustomer(access, event.customer, now);
    }
    applied = applyTo(access, event, now);
  }
  BillingSql.insertEvent(sql, context, event, now);
  return applied;
}

function applyTo(
  access: BillingContextAccess,
  event: StripeEventSummary,
  now: number,
): Applied {
  if (event.refund !== null) {
    const r = CreditsOps.refund(access, event.refund, now);
    return r === "duplicate" ? "applied" : r;
  }
  if (event.dispute !== null) {
    const d = event.dispute;
    if (event.type === "v1.charge.dispute.closed") {
      // Closed with the money the service's again: what it took is
      // given back. Lost: what it took stays taken.
      if (d.returned) {
        CreditsOps.restore(access, d, now);
      }
      return "applied";
    }
    // Opened. Read as it stands now, it may already have closed in the
    // service's favor (its events come in any order): then it takes
    // nothing.
    if (d.returned) {
      return "applied";
    }
    const r = CreditsOps.dispute(access, d, now);
    return r === "duplicate" ? "applied" : r;
  }
  if (event.ended !== null) {
    // A Checkout ended unpaid: the code's use it held is given back.
    if (event.ended.promo !== null) {
      RedemptionOps.ended(access, event.ended.promo, now);
    }
    return "applied";
  }
  const p = event.payment;
  if (p === null) {
    return "ignored";
  }
  if (!p.paid) {
    // A Checkout paid by a method that settles later: its
    // v1.payment_intent.succeeded credits it when the money is in.
    return "ignored";
  }
  // A discount code's use is counted when the pack is paid for.
  const promo =
    p.promo === null ? null : RedemptionOps.paid(access, p.promo, now);
  CreditsOps.credit(
    access,
    { intent: p.intent, cents: p.cents, chars: p.chars, promo },
    now,
  );
  return "applied";
}

/**
 * How old a refund's key may be before Stripe is asked whether it made
 * the refund, rather than trusted to remember the key: Stripe forgets
 * keys after 24 hours, and then makes a request afresh (its API
 * reference, "Idempotent requests"), which would be a second refund.
 */
export const FRAUD_REFUND_LOOKUP_MS = 20 * 60 * 60 * 1000;

/**
 * Acts on an early fraud warning, once: the share of the payment whose
 * minutes are left unspent is refunded, and those minutes are taken
 * back before Stripe is asked, so none can be spent meanwhile (the
 * ledger keeps the plan, credits-ops.ts's fraudRefund). A refund
 * Stripe's answer was lost for is asked again under the same random
 * key, and one older than Stripe remembers keys for is looked for
 * first. A charge already refunded or disputed is Stripe's refusal to
 * refund, and then the refund's own event or the dispute's settles
 * the minutes. A payment not yet credited is "pending", to be told
 * again. Throws if Stripe could not be asked, so the event is
 * delivered again.
 */
export async function earlyFraudWarning(
  access: BillingContextAccess,
  api: StripeApi,
  event: StripeEventSummary,
  newKey: () => string,
  now: () => number,
): Promise<Applied> {
  const { context } = access;
  const { sql } = context;
  const warning = event.warning;
  if (context.person === undefined) {
    return "unknown person";
  }
  if (warning === null) {
    return "ignored";
  }
  if (BillingSql.hasEvent(sql, context, event.id)) {
    return "duplicate";
  }
  const plan = CreditsOps.fraudRefund(access, warning.intent, newKey, now());
  if (plan === null) {
    return "pending";
  }
  if (plan.doneAt === null) {
    let refundId: string | null = null;
    try {
      if (now() - plan.createdAt >= FRAUD_REFUND_LOOKUP_MS) {
        refundId = await api.findRefund(warning.intent, plan.idempotencyKey);
      }
      refundId ??= (
        await api.createRefund({
          intent: warning.intent,
          cents: plan.cents,
          idempotencyKey: plan.idempotencyKey,
        })
      ).id;
    } catch (err) {
      if (!(err instanceof StripeError && err.refused)) {
        throw err;
      }
      // Refunded in full, or disputed, meanwhile: that event takes the
      // minutes, counting what this one took already.
      console.warn(
        `vizmode billing: an early fraud warning's refund was refused: ${err.message}`,
      );
    }
    // Another delivery of the same warning may have finished it while
    // Stripe was asked; finishing it twice is the same.
    CreditsOps.fraudRefunded(access, warning.intent, refundId, now());
  }
  if (!BillingSql.hasEvent(sql, context, event.id)) {
    BillingSql.insertEvent(sql, context, event, now());
  }
  return "applied";
}

/** Where Stripe's pages send the person back to, on the site. */
export interface BillingReturns {
  readonly success: string;
  readonly cancel: string;
}

/** The site's account page, and its billing outcomes. */
export function returnsOf(site: string): BillingReturns {
  const account = `${new URL(site).origin}/account`;
  return {
    success: `${account}?billing=done#minutes`,
    cancel: `${account}?billing=cancelled#minutes`,
  };
}

/** A Stripe page to send the person to, or why there is none, for them. */
export type BillingLink =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly reason: string };

/** A Checkout opened: its page, and its session, for a discount's use. */
export type Opened =
  | { readonly ok: true; readonly url: string; readonly session: string }
  | { readonly ok: false; readonly reason: string };

export const BILLING_OFF = "Buying minutes isn't open yet.";
export const WORK_ACCOUNT = "Work accounts can't buy minutes.";
const STRIPE_DOWN =
  "Stripe couldn't be reached just now. Try again in a minute.";
const NO_PACK = "That pack isn't offered. Choose one of the packs shown.";

/**
 * A Stripe Checkout page paying once for a pack, at a discount code's
 * price if one is given (redemption/). The person's Stripe customer is
 * made first if they have none, with their verified email and their id
 * in its metadata, under a random key kept in the ledger
 * (CreditsOps.customerKey), and kept here, so the link runs both ways
 * and a second purchase reuses it.
 */
export async function checkout(
  access: BillingContextAccess,
  api: StripeApi,
  packId: string,
  returns: BillingReturns,
  now: () => number,
  discount: CheckoutDiscount | null = null,
  newKey: () => string = () => crypto.randomUUID(),
): Promise<Opened> {
  const { context } = access;
  const person = context.person;
  if (person === undefined) {
    return { ok: false, reason: "Sign in to buy minutes." };
  }
  const pack = context.pricing.packs.find((p) => p.id === packId);
  if (pack === undefined) {
    return { ok: false, reason: NO_PACK };
  }
  const account = CreditsSql.ensureAccount(context.sql, context, now());
  try {
    let customer = account.customerId;
    if (customer === null) {
      let made: { readonly id: string };
      try {
        made = await api.createCustomer({
          personId: context.personId,
          email: person.email,
          name: person.name,
          idempotencyKey: CreditsOps.customerKey(access, newKey, now()),
        });
      } catch (err) {
        // A key Stripe refuses (its first request's parameters were
        // others: the person's email changed) is dropped, so the next
        // try makes a new one.
        if (err instanceof StripeError && err.type === "idempotency_error") {
          CreditsOps.dropCustomerKey(access, now());
        }
        throw err;
      }
      // Another request may have linked one meanwhile; the key makes it
      // the same customer either way.
      CreditsOps.linkCustomer(access, made.id, now());
      customer = CreditsSql.selectAccount(context.sql, context)!.customerId!;
    }
    const session = await api.createCheckout({
      personId: context.personId,
      customer,
      pack,
      chars: charsOf(pack.minutes),
      successUrl: returns.success,
      cancelUrl: returns.cancel,
      discount,
    });
    return { ok: true, url: session.url, session: session.id };
  } catch (err) {
    if (err instanceof StripeError) {
      console.error(
        `vizmode billing: checkout for ${context.personId}: ${err.message}`,
      );
      return { ok: false, reason: STRIPE_DOWN };
    }
    throw err;
  }
}

/**
 * Forgets the person's billing, as deleting their account must, before
 * their object's storage goes: their Stripe customer is deleted, and
 * then this side's link, its key and the events applied go. Throws,
 * changing nothing here, if there is a customer and Stripe cannot be
 * asked, so an account is never deleted with its customer still at
 * Stripe. Says whether there was a customer to delete.
 */
export async function forget(
  access: BillingContextAccess,
  api: StripeApi | null,
  now: () => number,
): Promise<{ readonly customer: boolean }> {
  const { context } = access;
  const customer =
    CreditsSql.selectAccount(context.sql, context)?.customerId ?? null;
  if (customer !== null) {
    if (api === null) {
      throw new Error(
        "the person has a Stripe customer, and billing is off, so it cannot be deleted: set STRIPE_SECRET_KEY first",
      );
    }
    await api.deleteCustomer(customer);
  }
  CreditsSql.clearBilling(context.sql, context, now());
  BillingSql.deleteEvents(context.sql, context);
  return { customer: customer !== null };
}

export type { BillingContextAccess as ContextAccess };
