/**
 * Billing through Stripe: its configuration, which leaves it off until
 * every key exists, and the events its webhooks send, read down to what
 * a person's plan needs.
 *
 * Stripe is the source of truth for billing: whether a subscription is
 * paid, past due or cancelled. The person's PersonDomain is the source
 * of truth for entitlement, and learns billing's state only from
 * webhooks whose signatures verify (billing-routes.ts), applied once
 * each (billing-ops.ts).
 */

/** Billing's configuration, when it is on. */
export interface BillingConfig {
  /** STRIPE_SECRET_KEY, a secret: a secret or restricted key. */
  readonly secretKey: string;
  /** STRIPE_WEBHOOK_SECRET, a secret: the endpoint's signing secret. */
  readonly webhookSecret: string;
  /** Stripe price ids, vars: the monthly price, and the yearly if any. */
  readonly prices: {
    readonly month: string;
    readonly year: string | null;
  };
}

interface BillingEnv {
  readonly STRIPE_SECRET_KEY?: string;
  readonly STRIPE_WEBHOOK_SECRET?: string;
  readonly STRIPE_PRICE_MONTHLY?: string;
  readonly STRIPE_PRICE_YEARLY?: string;
}

/**
 * Billing's configuration, or null while it is off: until the secret
 * key, the webhook's signing secret and the monthly price all exist,
 * nobody is offered paying, webhooks are not taken, and everyone is
 * on the free plan unless the maintainer granted otherwise.
 */
export function billingOf(env: BillingEnv): BillingConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY?.trim() ?? "";
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  const month = env.STRIPE_PRICE_MONTHLY?.trim() ?? "";
  const year = env.STRIPE_PRICE_YEARLY?.trim() ?? "";
  if (
    !/^(sk|rk)_(test|live)_\w+$/.test(secretKey) ||
    !/^whsec_\w+$/.test(webhookSecret) ||
    !/^price_\w+$/.test(month)
  ) {
    return null;
  }
  return {
    secretKey,
    webhookSecret,
    prices: { month, year: /^price_\w+$/.test(year) ? year : null },
  };
}

/** Whether billing is on, for a caller that needs no keys. */
export function billingOn(env: BillingEnv): boolean {
  return billingOf(env) !== null;
}

/** The events this service acts on; Stripe may send others, ignored. */
export const HANDLED_EVENTS: readonly string[] = [
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
];

/** A subscription as an event's snapshot of it says. */
export interface SubscriptionSnapshot {
  readonly id: string;
  readonly status: string;
  readonly priceId: string | null;
  /** When the period paid for ends, in seconds since the epoch. */
  readonly currentPeriodEnd: number | null;
  /** Whether it ends at the period's end (or at a date), as asked. */
  readonly cancelAtPeriodEnd: boolean;
}

/** A verified event, down to what a person's plan needs of it. */
export interface StripeEventSummary {
  readonly id: string;
  readonly type: string;
  /** When Stripe made the event, in seconds. */
  readonly created: number;
  /** The person it is about, from what this service set on the object. */
  readonly personId: string | null;
  readonly customer: string | null;
  /** The subscription a checkout or an invoice is about. */
  readonly subscriptionId: string | null;
  /** The subscription itself, for the subscription events. */
  readonly subscription: SubscriptionSnapshot | null;
}

type Obj = Record<string, unknown>;

function obj(value: unknown): Obj {
  return typeof value === "object" && value !== null ? (value as Obj) : {};
}

function str(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** An id, whether Stripe sent it bare or expanded into its object. */
function idOf(value: unknown): string | null {
  return str(value) ?? str(obj(value)["id"]);
}

/**
 * The event, read down to its summary, or null when it is not one this
 * service acts on or lacks what it needs. Only ever called on an event
 * whose signature verified.
 */
export function summarize(event: unknown): StripeEventSummary | null {
  const e = obj(event);
  const id = str(e["id"]);
  const type = str(e["type"]);
  const created = num(e["created"]);
  if (
    id === null ||
    type === null ||
    created === null ||
    !HANDLED_EVENTS.includes(type)
  ) {
    return null;
  }
  const o = obj(obj(e["data"])["object"]);
  const base = { id, type, created, customer: idOf(o["customer"]) };
  if (type === "checkout.session.completed") {
    if (o["mode"] !== "subscription") {
      return null;
    }
    return {
      ...base,
      personId:
        str(o["client_reference_id"]) ?? str(obj(o["metadata"])["personId"]),
      subscriptionId: idOf(o["subscription"]),
      subscription: null,
    };
  }
  if (type.startsWith("customer.subscription.")) {
    const subscriptionId = str(o["id"]);
    const status = str(o["status"]);
    if (subscriptionId === null || status === null) {
      return null;
    }
    const item = obj(
      (obj(o["items"])["data"] as readonly unknown[] | undefined)?.[0],
    );
    return {
      ...base,
      personId: str(obj(o["metadata"])["personId"]),
      subscriptionId,
      subscription: {
        id: subscriptionId,
        status,
        priceId: str(obj(item["price"])["id"]),
        // Kept on each item since the 2025 API versions, on the
        // subscription itself before them.
        currentPeriodEnd:
          num(item["current_period_end"]) ?? num(o["current_period_end"]),
        cancelAtPeriodEnd:
          o["cancel_at_period_end"] === true || num(o["cancel_at"]) !== null,
      },
    };
  }
  // invoice.paid, invoice.payment_failed: the subscription it bills is
  // under `parent` in the current API versions, and at the top before.
  const parent = obj(obj(o["parent"])["subscription_details"]);
  const older = obj(o["subscription_details"]);
  return {
    ...base,
    personId:
      str(obj(parent["metadata"])["personId"]) ??
      str(obj(older["metadata"])["personId"]),
    subscriptionId: idOf(parent["subscription"]) ?? idOf(o["subscription"]),
    subscription: null,
  };
}
