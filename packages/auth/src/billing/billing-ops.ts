/**
 * Billing for one person, in their PersonDomain: Stripe's verified
 * events applied to their minutes, once each; a pack's Checkout opened
 * for them; and their billing forgotten when their account is deleted.
 *
 * Events can arrive in any order and more than once (Stripe's
 * documentation says both). Each is applied once, by its id, and a
 * payment is credited once, by its PaymentIntent, whichever of its
 * events (or a top-up's own answer) says first that it was paid.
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
 * changes nothing.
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
    const r =
      event.refund.dispute === true
        ? CreditsOps.dispute(access, event.refund, now)
        : CreditsOps.refund(access, event.refund, now);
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
  if (event.type === "payment_intent.payment_failed") {
    // A card refused on Checkout's page is the person's to retry
    // there; a top-up's failure turns auto top-up off and says so.
    if (p.kind === "auto" && p.attempt !== null) {
      CreditsOps.settle(
        access,
        p.attempt,
        p.failure === "authentication_required" ? "authentication" : "declined",
        now,
      );
    }
    return "applied";
  }
  // A chargeback of this payment, told before it, forgets its card:
  // the payment saves none.
  const disputed = CreditsSql.hasPendingDispute(
    access.context.sql,
    access.context,
    p.intent,
  );
  if (!p.paid) {
    // A Checkout paid by a method that settles later: its
    // payment_intent.succeeded credits it when the money is in.
    return "ignored";
  }
  // A discount code's use is counted when the pack is paid for.
  const promo =
    p.promo === null || p.kind !== "checkout"
      ? null
      : RedemptionOps.paid(access, p.promo, now);
  CreditsOps.credit(
    access,
    {
      intent: p.intent,
      cents: p.cents,
      chars: p.chars,
      auto: p.kind === "auto",
      promo,
    },
    now,
  );
  if (p.saved && p.method !== null && !disputed) {
    CreditsOps.saveCard(access, p.method, now);
  }
  if (p.kind === "auto" && p.attempt !== null) {
    CreditsOps.settle(access, p.attempt, null, now);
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
 * in its metadata, and kept here, so the link runs both ways and a
 * second purchase reuses it, and its saved card.
 */
export async function checkout(
  access: BillingContextAccess,
  api: StripeApi,
  packId: string,
  returns: BillingReturns,
  now: () => number,
  discount: CheckoutDiscount | null = null,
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
      const made = await api.createCustomer({
        personId: context.personId,
        email: person.email,
        name: person.name,
      });
      // Another request may have linked one meanwhile; Stripe's
      // idempotency key makes it the same customer either way.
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
 * their object's storage goes: their Stripe customer is deleted, which
 * detaches any saved card, so nothing can be charged again, and then
 * this side's link and the events applied go. Throws, changing nothing
 * here, if there is a customer and Stripe cannot be asked, so an
 * account is never deleted with a card still chargeable. Says whether
 * there was a customer to delete.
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
