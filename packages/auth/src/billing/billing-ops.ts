/**
 * Billing for one person, in their PersonDomain: Stripe's verified
 * events applied to their plan, once each; Checkout and the customer
 * portal opened for them; and their billing forgotten when their
 * account is deleted.
 *
 * Events can arrive in any order and more than once (Stripe's
 * documentation says both). Each is applied once, by its id. A
 * subscription's snapshot is applied unless an event already applied
 * was newer, and a subscription that ended never comes back, so an
 * `updated` delivered after its `deleted` changes nothing. Invoices
 * only mark whether the last payment failed: the plan's status comes
 * from the subscription's own events.
 */

import type * as Person from "../person/person.ts";
import type * as Plan from "../plan/plan.ts";
import { TERMINAL_STATUSES, tierOf } from "../plan/plan.ts";
import * as PlanSql from "../plan/plan-sql.ts";
import type { MonthUsage } from "../usage/usage.ts";
import type { BillingConfig, StripeEventSummary } from "./billing.ts";
import * as BillingSql from "./billing-sql.ts";
import type { StripeApi } from "./stripe.ts";
import { StripeError } from "./stripe.ts";

export interface BillingContext {
  readonly sql: SqlStorage;
  readonly personId: string;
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
  | "stale";

/**
 * Applies a verified event to the person's plan, once: an event whose
 * id was applied before changes nothing. An event for someone who
 * never signed in here, or whose account was deleted, is not kept, so
 * it cannot bring their object back. An event naming another customer
 * than the person's is kept, so it is not tried again, and changes
 * nothing.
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
  const plan = PlanSql.ensure(sql, context, now);
  let applied: Applied = "applied";
  if (
    plan.customerId !== null &&
    event.customer !== null &&
    event.customer !== plan.customerId
  ) {
    applied = "another customer";
  } else {
    applied = applyTo(access, plan, event, now);
  }
  BillingSql.insertEvent(sql, context, event, now);
  return applied;
}

function applyTo(
  access: BillingContextAccess,
  plan: Plan.Val,
  event: StripeEventSummary,
  now: number,
): Applied {
  const { context } = access;
  const link =
    plan.customerId === null && event.customer !== null
      ? { customerId: event.customer }
      : {};
  switch (event.type) {
    case "checkout.session.completed": {
      // The subscription's own events carry its status; the checkout
      // links the customer, and the subscription if none is live.
      const live = plan.status !== null && !TERMINAL_STATUSES.has(plan.status);
      PlanSql.update(
        context.sql,
        {
          personId: context.personId,
          ...link,
          ...(event.subscriptionId !== null &&
          (plan.subscriptionId === null || !live)
            ? { subscriptionId: event.subscriptionId }
            : {}),
        },
        now,
      );
      return "applied";
    }
    case "invoice.paid":
    case "invoice.payment_failed": {
      if (
        event.subscriptionId === null ||
        event.subscriptionId !== plan.subscriptionId
      ) {
        PlanSql.update(
          context.sql,
          { personId: context.personId, ...link },
          now,
        );
        return "applied";
      }
      PlanSql.update(
        context.sql,
        {
          personId: context.personId,
          ...link,
          paymentFailedAt: event.type === "invoice.paid" ? null : now,
        },
        now,
      );
      return "applied";
    }
    default:
      return applySubscription(access, plan, event, link, now);
  }
}

function applySubscription(
  access: BillingContextAccess,
  plan: Plan.Val,
  event: StripeEventSummary,
  link: { readonly customerId?: string },
  now: number,
): Applied {
  const { context } = access;
  const s = event.subscription;
  if (s === null) {
    return "stale";
  }
  const ended = TERMINAL_STATUSES.has(s.status);
  if (plan.subscriptionId !== null && plan.subscriptionId !== s.id) {
    // Another subscription than the one kept: an old one ending changes
    // nothing while the kept one lives; a live one takes its place.
    const keptLive =
      plan.status !== null && !TERMINAL_STATUSES.has(plan.status);
    if (keptLive && ended) {
      return "stale";
    }
  } else if (plan.subscriptionId === s.id) {
    if (plan.status !== null && TERMINAL_STATUSES.has(plan.status) && !ended) {
      return "stale";
    }
    if (
      !ended &&
      plan.subscriptionEventAt !== null &&
      event.created < plan.subscriptionEventAt
    ) {
      return "stale";
    }
  }
  PlanSql.update(
    context.sql,
    {
      personId: context.personId,
      // An ended subscription links no customer: after a person's
      // billing is forgotten, its last events must not link it again.
      ...(ended ? {} : link),
      subscriptionId: s.id,
      status: s.status,
      priceId: s.priceId,
      currentPeriodEnd: s.currentPeriodEnd,
      cancelAtPeriodEnd: s.cancelAtPeriodEnd ? 1 : 0,
      subscriptionEventAt: Math.max(
        event.created,
        plan.subscriptionId === s.id ? (plan.subscriptionEventAt ?? 0) : 0,
      ),
      ...(ended ? { paymentFailedAt: null } : {}),
    },
    now,
  );
  return "applied";
}

/** Where Stripe's pages send the person back to, on the site. */
export interface BillingReturns {
  readonly success: string;
  readonly cancel: string;
  readonly portal: string;
}

/** The site's account page, and its billing outcomes. */
export function returnsOf(site: string): BillingReturns {
  const account = `${new URL(site).origin}/account`;
  return {
    success: `${account}?billing=done`,
    cancel: `${account}?billing=cancelled`,
    portal: account,
  };
}

/** A Stripe page to send the person to, or why there is none, for them. */
export type BillingLink =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly reason: string };

export const BILLING_OFF = "Paying for VizMode isn't open yet.";
const ALREADY_PAID =
  "You're on the paid plan already. Manage it from your account's billing.";
const NOTHING_TO_MANAGE = "There's no billing to manage yet.";
const STRIPE_DOWN =
  "Stripe couldn't be reached just now. Try again in a minute.";
const NO_YEARLY = "Yearly billing isn't offered yet.";

/**
 * A Stripe Checkout page for the paid plan, billed by the month or the
 * year. The person's Stripe customer is made first if they have none,
 * with their verified email and their id in its metadata, and kept
 * here, so the link runs both ways and a second checkout reuses it.
 */
export async function checkout(
  access: BillingContextAccess,
  api: StripeApi,
  config: BillingConfig,
  interval: "month" | "year",
  returns: BillingReturns,
  now: () => number,
): Promise<BillingLink> {
  const { context } = access;
  const person = context.person;
  if (person === undefined) {
    return { ok: false, reason: "Sign in to choose a plan." };
  }
  const price = interval === "year" ? config.prices.year : config.prices.month;
  if (price === null) {
    return { ok: false, reason: NO_YEARLY };
  }
  const plan = PlanSql.ensure(context.sql, context, now());
  if (
    plan.status !== null &&
    tierOf({ ...plan, grantedPlan: null }) === "paid"
  ) {
    return { ok: false, reason: ALREADY_PAID };
  }
  try {
    let customer = plan.customerId;
    if (customer === null) {
      const made = await api.createCustomer({
        personId: context.personId,
        email: person.email,
        name: person.name,
      });
      // Another request may have linked one meanwhile; Stripe's
      // idempotency key makes it the same customer either way.
      customer = PlanSql.select(context.sql, context)?.customerId ?? made.id;
      PlanSql.update(
        context.sql,
        { personId: context.personId, customerId: customer },
        now(),
      );
    }
    const session = await api.createCheckout({
      personId: context.personId,
      customer,
      price,
      successUrl: returns.success,
      cancelUrl: returns.cancel,
    });
    return { ok: true, url: session.url };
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

/** Stripe's customer portal, where the person manages or cancels. */
export async function portal(
  access: BillingContextAccess,
  api: StripeApi,
  returns: BillingReturns,
): Promise<BillingLink> {
  const { context } = access;
  const customer = PlanSql.select(context.sql, context)?.customerId ?? null;
  if (customer === null || context.person === undefined) {
    return { ok: false, reason: NOTHING_TO_MANAGE };
  }
  try {
    return {
      ok: true,
      url: (await api.createPortal(customer, returns.portal)).url,
    };
  } catch (err) {
    if (err instanceof StripeError) {
      console.error(
        `vizmode billing: portal for ${context.personId}: ${err.message}`,
      );
      return { ok: false, reason: STRIPE_DOWN };
    }
    throw err;
  }
}

/**
 * Forgets the person's billing, as deleting their account must, before
 * their object's storage goes: their Stripe customer is deleted, which
 * cancels any subscription at once, and then this side's link and the
 * events applied go. Throws, changing nothing here, if there is a
 * customer and Stripe cannot be asked, so that an account is never
 * deleted with a subscription still charging. Says whether there was a
 * customer to delete.
 */
export async function forget(
  access: BillingContextAccess,
  api: StripeApi | null,
  now: () => number,
): Promise<{ readonly customer: boolean }> {
  const { context } = access;
  const customer = PlanSql.select(context.sql, context)?.customerId ?? null;
  if (customer !== null) {
    if (api === null) {
      throw new Error(
        "the person has a Stripe customer, and billing is off, so it cannot be deleted: set STRIPE_SECRET_KEY first",
      );
    }
    await api.deleteCustomer(customer);
  }
  PlanSql.clearBilling(context.sql, context, now());
  BillingSql.deleteEvents(context.sql, context);
  return { customer: customer !== null };
}

/** The plan and this month's usage, as the person's account shows them. */
export function view(
  access: BillingContextAccess,
  usage: MonthUsage,
  billing: boolean,
  yearly = false,
): Plan.View {
  const { context } = access;
  const plan = PlanSql.select(context.sql, context);
  return {
    tier: tierOf(plan),
    status: plan?.status ?? null,
    periodEnd:
      plan?.currentPeriodEnd === null || plan?.currentPeriodEnd === undefined
        ? null
        : new Date(plan.currentPeriodEnd * 1000).toISOString(),
    cancelsAtPeriodEnd: (plan?.cancelAtPeriodEnd ?? 0) !== 0,
    paymentFailed: (plan?.paymentFailedAt ?? null) !== null,
    granted: plan?.grantedPlan === "paid",
    billing,
    yearly: billing && yearly,
    manageable: billing && (plan?.customerId ?? null) !== null,
    usage,
  };
}

/** The maintainer's grant of the paid plan, or its end. */
export function grant(
  access: BillingContextAccess,
  given: Plan.Grant,
  note: string | null,
  now: number,
): void {
  const { context } = access;
  PlanSql.update(
    context.sql,
    {
      personId: context.personId,
      grantedPlan: given,
      grantNote: given === null ? null : (note ?? "").slice(0, 200),
    },
    now,
  );
}

export type { BillingContextAccess as ContextAccess };
