/**
 * Billing through Stripe: its configuration, which leaves it off until
 * both keys exist, and the events its webhooks send, read down to what
 * a person's minutes need.
 *
 * Every payment is one-time: a pack bought through Checkout, or one an
 * auto top-up charged to the card saved then. Stripe is the source of
 * truth for whether a payment succeeded or was refunded; the person's
 * PersonDomain is the source of truth for their minutes, and learns of
 * payments only from webhooks whose signatures verify
 * (billing-routes.ts), applied once each (billing-ops.ts), and from
 * the answer to a top-up's own charge.
 */

/** Billing's configuration, when it is on. */
export interface BillingConfig {
  /** STRIPE_SECRET_KEY, a secret: a secret or restricted key. */
  readonly secretKey: string;
  /** STRIPE_WEBHOOK_SECRET, a secret: the endpoint's signing secret. */
  readonly webhookSecret: string;
}

interface BillingEnv {
  readonly STRIPE_SECRET_KEY?: string;
  readonly STRIPE_WEBHOOK_SECRET?: string;
}

/**
 * Billing's configuration, or null while it is off: until the secret
 * key and the webhook's signing secret both exist, nobody is offered
 * minutes to buy, webhooks are not taken, and everyone has the free
 * minutes and any the maintainer granted. Nothing in Stripe needs
 * making first: packs are priced per Checkout Session.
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
  return { secretKey, webhookSecret };
}

/** Whether billing is on, for a caller that needs no keys. */
export function billingOn(env: BillingEnv): boolean {
  return billingOf(env) !== null;
}

/** The events this service acts on; Stripe may send others, ignored. */
export const HANDLED_EVENTS: readonly string[] = [
  "checkout.session.completed",
  "checkout.session.expired",
  "checkout.session.async_payment_failed",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "charge.refunded",
  "charge.dispute.created",
];

/**
 * The events that end a Checkout unpaid for good: the session expired,
 * or a payment that settles later failed. A card refused on Checkout's
 * page is neither, since the person may try another there.
 */
export const CHECKOUT_ENDED: readonly string[] = [
  "checkout.session.expired",
  "checkout.session.async_payment_failed",
];

/** A pack's payment, as an event says it. */
export interface PaymentSummary {
  /** The PaymentIntent: what a purchase is credited once by. */
  readonly intent: string;
  /** What was paid, in cents. */
  readonly cents: number;
  /** The characters the pack adds, as this service set them. */
  readonly chars: number;
  readonly pack: string | null;
  /** A pack bought through Checkout, or charged by auto top-up. */
  readonly kind: "checkout" | "auto";
  /** For auto top-up, the top-up's number. */
  readonly attempt: number | null;
  /** Whether the money is in: a Checkout paid, a PaymentIntent succeeded. */
  readonly paid: boolean;
  /** The card it was paid with, when the event names it. */
  readonly method: string | null;
  /** Whether that card was saved for later charges. */
  readonly saved: boolean;
  /** Why it failed, as Stripe's error code says, for a failure. */
  readonly failure: string | null;
  /** The promo code's use it was discounted by, never the code. */
  readonly promo: string | null;
}

/**
 * A refund of a payment, as `charge.refunded` says it; or a chargeback,
 * as `charge.dispute.created` says it, which takes back the disputed
 * amount as a refund would, and stops charging the card it came from.
 */
export interface RefundSummary {
  readonly intent: string;
  /** What the charge was, in cents; for a chargeback, what is disputed. */
  readonly cents: number;
  /** What has been refunded of it so far, in all, in cents. */
  readonly refunded: number;
  /** A chargeback: the card's bank took the money back. */
  readonly dispute?: true;
}

/** A verified event, down to what a person's minutes need. */
export interface StripeEventSummary {
  readonly id: string;
  readonly type: string;
  /** When Stripe made the event, in seconds. */
  readonly created: number;
  /**
   * The person it is about, from what this service set on the object;
   * for a refund, null until the payment's own metadata is read.
   */
  readonly personId: string | null;
  readonly customer: string | null;
  readonly payment: PaymentSummary | null;
  readonly refund: RefundSummary | null;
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
  const base = {
    id,
    type,
    created,
    customer: idOf(o["customer"]),
    payment: null,
    refund: null,
    ended: null,
  };
  const meta = obj(o["metadata"]);
  if (type === "charge.dispute.created") {
    // A dispute carries none of the payment's metadata: whose it is
    // is asked of the PaymentIntent, as for a refund.
    const intent = idOf(o["payment_intent"]);
    const cents = num(o["amount"]);
    if (intent === null || cents === null || cents <= 0) {
      return null;
    }
    return {
      ...base,
      personId: null,
      refund: { intent, cents, refunded: cents, dispute: true },
    };
  }
  if (type === "charge.refunded") {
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
  const kind = meta["kind"];
  const chars = countOf(meta["chars"], MAX_CHARS);
  const personId = str(meta["personId"]) ?? str(o["client_reference_id"]);
  if ((kind !== "checkout" && kind !== "auto") || chars === null) {
    return null;
  }
  const attempt = countOf(meta["attempt"], Number.MAX_SAFE_INTEGER);
  const promo = useIdOf(meta["promo"]);
  if (CHECKOUT_ENDED.includes(type)) {
    const session = str(o["id"]);
    if (o["mode"] !== "payment" || session === null || kind !== "checkout") {
      return null;
    }
    return { ...base, personId, ended: { session, promo } };
  }
  if (type === "checkout.session.completed") {
    const intent = idOf(o["payment_intent"]);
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
        kind,
        attempt: null,
        paid: o["payment_status"] === "paid",
        method: null,
        saved: false,
        failure: null,
        promo,
      },
    };
  }
  // payment_intent.succeeded, payment_intent.payment_failed.
  const intent = str(o["id"]);
  const cents = num(o["amount_received"]) ?? num(o["amount"]);
  if (intent === null || cents === null) {
    return null;
  }
  const succeeded = type === "payment_intent.succeeded";
  const error = obj(o["last_payment_error"]);
  return {
    ...base,
    personId,
    payment: {
      intent,
      cents: succeeded ? cents : (num(o["amount"]) ?? cents),
      chars,
      pack: str(meta["pack"]),
      kind,
      attempt,
      paid: succeeded && o["status"] === "succeeded",
      method: idOf(o["payment_method"]),
      saved: o["setup_future_usage"] === "off_session",
      failure: succeeded ? null : (str(error["code"]) ?? "payment_failed"),
      promo,
    },
  };
}

/** A promo code's use as its metadata names it: a UUID, or nothing. */
function useIdOf(value: unknown): string | null {
  const s = str(value);
  return s !== null && /^[0-9a-f-]{36}$/.test(s) ? s : null;
}
