/**
 * Billing through Stripe: its configuration, which leaves it off until
 * both keys exist, and the events its webhook is sent, read down to
 * what a person's minutes need.
 *
 * Every payment is one-time: a pack bought through Checkout, sold under
 * Managed Payments, with Stripe, through Link, as merchant of record.
 * Nothing is ever charged without the person there. Stripe is the
 * source of truth for whether a payment succeeded, was refunded or
 * disputed; the person's PersonDomain is the source of truth for their
 * minutes, and learns of payments only from thin events whose
 * signatures verify and which Stripe's API then confirms
 * (billing-routes.ts), applied once each (billing-ops.ts).
 */

import type { ObjectKind } from "./stripe.ts";

/** Billing's configuration, when it is on. */
export interface BillingConfig {
  /** STRIPE_SECRET_KEY, a secret: a restricted key (`rk_`) in production. */
  readonly secretKey: string;
  /** STRIPE_WEBHOOK_SECRET, a secret: the event destination's signing secret. */
  readonly webhookSecret: string;
}

interface BillingEnv {
  readonly STRIPE_SECRET_KEY?: string;
  readonly STRIPE_WEBHOOK_SECRET?: string;
  /** The issuer: https in production, a loopback http address locally. */
  readonly VIZMODE_ISSUER?: string;
}

let warnedSecretKey = false;

/**
 * Billing's configuration, or null while it is off: until the secret
 * key and the webhook's signing secret both exist, nobody is offered
 * minutes to buy, webhooks are not taken, and everyone has the free
 * minutes and any the maintainer granted. Nothing in Stripe needs
 * making first: packs are priced per Checkout Session.
 *
 * Production (an https issuer) takes only a restricted key (`rk_`),
 * which can do no more than this service needs (Stripe's "Best
 * practices for managing secret API keys"); a full secret key there
 * leaves billing off, and says so in the log once. Locally, a test
 * mode secret key is enough.
 */
export function billingOf(env: BillingEnv): BillingConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY?.trim() ?? "";
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim() ?? "";
  if (
    !/^(sk|rk)_(test|live)_\w+$/.test(secretKey) ||
    !/^whsec_\w+$/.test(webhookSecret)
  ) {
    return null;
  }
  if (
    secretKey.startsWith("sk_") &&
    (env.VIZMODE_ISSUER ?? "").startsWith("https:")
  ) {
    if (!warnedSecretKey) {
      warnedSecretKey = true;
      console.error(
        "vizmode billing: off, since STRIPE_SECRET_KEY is a full secret key; production takes a restricted key (rk_), as README.md's Billing says",
      );
    }
    return null;
  }
  return { secretKey, webhookSecret };
}

/** Whether billing is on, for a caller that needs no keys. */
export function billingOn(env: BillingEnv): boolean {
  return billingOf(env) !== null;
}

/**
 * The thin events this service acts on, as the event destination is
 * to send them (README.md, "Billing"); Stripe may send others, which
 * are acknowledged and dropped unread.
 */
export const HANDLED_EVENTS: readonly string[] = [
  "v1.checkout.session.completed",
  "v1.checkout.session.expired",
  "v1.checkout.session.async_payment_failed",
  "v1.payment_intent.succeeded",
  "v1.charge.refunded",
  "v1.charge.dispute.created",
  "v1.charge.dispute.closed",
  "v1.radar.early_fraud_warning.created",
];

/**
 * The object a handled event is about, read from its type: its `v1.`
 * and its last word dropped (`v1.charge.dispute.closed` is about a
 * `charge.dispute`); null for any other type.
 */
export function objectOf(type: string): ObjectKind | null {
  if (!HANDLED_EVENTS.includes(type)) {
    return null;
  }
  return type.slice("v1.".length, type.lastIndexOf(".")) as ObjectKind;
}

/**
 * The events that end a Checkout unpaid for good: the session expired,
 * or a payment that settles later failed. A card refused on Checkout's
 * page is neither, since the person may try another there.
 */
export const CHECKOUT_ENDED: readonly string[] = [
  "v1.checkout.session.expired",
  "v1.checkout.session.async_payment_failed",
];

/**
 * A dispute's statuses in which the money is the service's again, or
 * never left it: won, an inquiry closed without becoming a chargeback,
 * or a chargeback prevented (Stripe's API reference, "The Dispute
 * object").
 */
export const DISPUTE_RETURNED: readonly string[] = [
  "won",
  "warning_closed",
  "prevented",
];

/** A pack's payment, as an event's object says it. */
export interface PaymentSummary {
  /** The PaymentIntent: what a purchase is credited once by. */
  readonly intent: string;
  /** What was charged, in US cents, tax included. */
  readonly cents: number;
  /** The characters the pack adds, as this service set them. */
  readonly chars: number;
  readonly pack: string | null;
  /** Whether the money is in: a Checkout paid, a PaymentIntent succeeded. */
  readonly paid: boolean;
  /** The promo code's use it was discounted by, never the code. */
  readonly promo: string | null;
}

/** A refund of a payment, as `v1.charge.refunded`'s charge says it. */
export interface RefundSummary {
  readonly intent: string;
  /** What the charge was, in cents. */
  readonly cents: number;
  /** What has been refunded of it so far, in all, in cents. */
  readonly refunded: number;
}

/**
 * A chargeback, opened (`v1.charge.dispute.created`), which takes back
 * the disputed amount's minutes as a refund would, or closed
 * (`v1.charge.dispute.closed`), which gives them back if the money is
 * the service's again.
 */
export interface DisputeSummary {
  readonly intent: string;
  /** What is disputed, in cents. */
  readonly cents: number;
  /** The dispute as it stands now: its money returned (DISPUTE_RETURNED). */
  readonly returned: boolean;
}

/**
 * An early fraud warning on a payment (`v1.radar.early_fraud_warning.
 * created`): the card's issuer reported it as likely fraud. What is
 * left unspent of it is refunded before it can become a chargeback.
 */
export interface WarningSummary {
  readonly intent: string;
  /**
   * Whether it can still be acted on: not yet disputed, nor refunded in
   * full (Stripe's API reference, "The Early Fraud Warning object").
   */
  readonly actionable: boolean;
}

/** A verified event, down to what a person's minutes need. */
export interface StripeEventSummary {
  readonly id: string;
  /** Its thin type: `v1.checkout.session.completed`, …. */
  readonly type: string;
  /** When Stripe made the event, in seconds. */
  readonly created: number;
  /**
   * The person it is about, from what this service set on the object;
   * for a charge, a dispute or a warning, null until the payment's own
   * metadata is read.
   */
  readonly personId: string | null;
  readonly customer: string | null;
  readonly payment: PaymentSummary | null;
  readonly refund: RefundSummary | null;
  readonly dispute: DisputeSummary | null;
  readonly warning: WarningSummary | null;
  /**
   * A Checkout that ended unpaid (CHECKOUT_ENDED): its session, and the
   * promo code's use it held, if any, to give back.
   */
  readonly ended: {
    readonly session: string;
    readonly promo: string | null;
  } | null;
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

/** The most characters one payment may add: far past any pack. */
const MAX_CHARS = 100_000_000;

/** A whole count from metadata, which Stripe keeps as strings. */
function countOf(value: unknown, max: number): number | null {
  const s = str(value);
  if (s === null || !/^\d{1,12}$/.test(s)) {
    return null;
  }
  const n = Number(s);
  return n > 0 && n <= max ? n : null;
}

/**
 * The id and type a thin event's notification posts, or null if the
 * body is not one. Nothing else in it is trusted: the event is read
 * back from Stripe's API by this id (billing-routes.ts).
 */
export function notificationOf(
  body: unknown,
): { readonly id: string; readonly type: string } | null {
  const n = obj(body);
  const id = str(n["id"]);
  const type = str(n["type"]);
  if (n["object"] !== "v2.core.event" || id === null || type === null) {
    return null;
  }
  return { id, type };
}

/**
 * The event, read down to its summary from the object it is about, as
 * Stripe's API answered it now, or null when it is not one this service
 * acts on or the object lacks what it needs. Only ever called on an
 * event whose signature verified and which the API confirmed.
 */
export function summarize(
  event: {
    readonly id: string;
    readonly type: string;
    readonly created: number;
  },
  object: unknown,
): StripeEventSummary | null {
  const { id, type, created } = event;
  if (!HANDLED_EVENTS.includes(type)) {
    return null;
  }
  const o = obj(object);
  const base = {
    id,
    type,
    created,
    customer: idOf(o["customer"]),
    payment: null,
    refund: null,
    dispute: null,
    warning: null,
    ended: null,
  };
  const meta = obj(o["metadata"]);
  if (type === "v1.radar.early_fraud_warning.created") {
    // A warning names its payment, and whose it is is asked of that.
    const intent = idOf(o["payment_intent"]);
    if (intent === null) {
      return null;
    }
    return {
      ...base,
      personId: null,
      warning: { intent, actionable: o["actionable"] === true },
    };
  }
  if (
    type === "v1.charge.dispute.created" ||
    type === "v1.charge.dispute.closed"
  ) {
    // A dispute carries none of the payment's metadata: whose it is
    // is asked of the PaymentIntent, as for a refund.
    const intent = idOf(o["payment_intent"]);
    const cents = num(o["amount"]);
    const status = str(o["status"]);
    if (intent === null || cents === null || cents <= 0 || status === null) {
      return null;
    }
    return {
      ...base,
      personId: null,
      dispute: { intent, cents, returned: DISPUTE_RETURNED.includes(status) },
    };
  }
  if (type === "v1.charge.refunded") {
    const intent = idOf(o["payment_intent"]);
    const cents = num(o["amount"]);
    const refunded = num(o["amount_refunded"]);
    if (intent === null || cents === null || refunded === null) {
      return null;
    }
    return {
      ...base,
      personId: str(meta["personId"]),
      refund: { intent, cents, refunded },
    };
  }
  // Ours only: every payment this service starts names its kind, its
  // characters and its person; anything else Stripe sends is not ours.
  const chars = countOf(meta["chars"], MAX_CHARS);
  const personId = str(meta["personId"]) ?? str(o["client_reference_id"]);
  if (meta["kind"] !== "checkout" || chars === null) {
    return null;
  }
  const promo = useIdOf(meta["promo"]);
  if (CHECKOUT_ENDED.includes(type)) {
    const session = str(o["id"]);
    if (o["mode"] !== "payment" || session === null) {
      return null;
    }
    return { ...base, personId, ended: { session, promo } };
  }
  if (type === "v1.checkout.session.completed") {
    const intent = idOf(o["payment_intent"]);
    // What was charged, tax included, in US dollars even when the
    // person paid in their own currency (Adaptive Pricing): refunds
    // and chargebacks are of that, tax included, so a share of it is
    // a share of the pack.
    const cents = num(o["amount_total"]);
    if (o["mode"] !== "payment" || intent === null || cents === null) {
      return null;
    }
    return {
      ...base,
      personId,
      payment: {
        intent,
        cents,
        chars,
        pack: str(meta["pack"]),
        paid: o["payment_status"] === "paid",
        promo,
      },
    };
  }
  // v1.payment_intent.succeeded: how a Checkout paid by a method that
  // settles later is credited, once the money is in.
  const intent = str(o["id"]);
  const cents = num(o["amount_received"]) ?? num(o["amount"]);
  if (intent === null || cents === null) {
    return null;
  }
  return {
    ...base,
    personId,
    payment: {
      intent,
      cents,
      chars,
      pack: str(meta["pack"]),
      paid: o["status"] === "succeeded",
      promo,
    },
  };
}

/** A promo code's use as its metadata names it: a UUID, or nothing. */
function useIdOf(value: unknown): string | null {
  const s = str(value);
  return s !== null && /^[0-9a-f-]{36}$/.test(s) ? s : null;
}
