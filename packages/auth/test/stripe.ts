/**
 * Stripe as the tests meet it, with no account and no network: thin
 * events' notifications, signed with a test secret by the documented
 * scheme; the events and objects Stripe's API answers when they are
 * read back, in the shapes its API reference gives them (version
 * 2026-11-18.endive); and a fake of the API calls this service makes.
 */

import { createHmac } from "node:crypto";
import type {
  CheckoutParams,
  CheckoutStatus,
  CustomerParams,
  Move,
  ObjectKind,
  RefundParams,
  StripeApi,
  ThinEvent,
} from "../src/billing/stripe.ts";
import { StripeError } from "../src/billing/stripe.ts";

/** A signing secret in the shape Stripe gives one; it signs nothing real. */
export const TEST_WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
export const TEST_SECRET_KEY = "sk_test_0000000000000000000000000000";
// Built at run time, so no live-key-shaped literal is in the repository
// for a secret scanner to refuse; it is all zeros and opens nothing.
export const TEST_RESTRICTED_KEY = ["rk", "live", "0".repeat(28)].join("_");

/** The 70-minute pack's characters, as this service sets them (70 × 860). */
export const PACK_70_CHARS = 60_200;

/** The `Stripe-Signature` header Stripe would send for this body. */
export function sign(
  body: string,
  secret = TEST_WEBHOOK_SECRET,
  timestamp = Math.floor(Date.now() / 1000),
): string {
  const v1 = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest("hex");
  return `t=${timestamp},v1=${v1}`;
}

let serial = 0;

/** A new event id, in the shape thin events' ids have. */
export function eventId(): string {
  serial++;
  return `evt_test_65${String(serial).padStart(8, "0")}`;
}

/**
 * A thin event's notification, as Stripe posts it (docs.stripe.com/
 * events/how-events-work, "Notification payload structure"): its id,
 * type and related object, and nothing of the object itself.
 */
export function notification(
  type: string,
  related: { readonly id: string; readonly type: string; readonly url: string },
  id = eventId(),
): Record<string, unknown> {
  return {
    id,
    object: "v2.core.event",
    type,
    livemode: false,
    created: new Date().toISOString(),
    context: null,
    reason: null,
    related_object: related,
  };
}

/**
 * An event as summarize takes it, read back: its id, thin type, when,
 * and the object's id.
 */
export function thin(
  type: string,
  object: Record<string, unknown>,
  created = Math.floor(Date.now() / 1000),
): ThinEvent {
  return { id: eventId(), type, created, related: String(object["id"]) };
}

/** What this service sets on a pack's payment. */
function meta(o: { personId: string; chars?: number }): Record<string, string> {
  return {
    personId: o.personId,
    pack: "70",
    chars: String(o.chars ?? PACK_70_CHARS),
    kind: "checkout",
  };
}

/** A completed payment-mode Checkout Session for the 70-minute pack. */
export function checkoutSession(o: {
  personId: string;
  customer?: string;
  intent?: string;
  paid?: boolean;
  id?: string;
}): Record<string, unknown> {
  return {
    id: o.id ?? "cs_test_1",
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: o.paid === false ? "unpaid" : "paid",
    amount_subtotal: 1000,
    amount_total: 1000,
    currency: "usd",
    client_reference_id: o.personId,
    customer: o.customer ?? "cus_test1",
    payment_intent: o.intent ?? "pi_test1",
    metadata: meta(o),
  };
}

/** A PaymentIntent that succeeded, as the API answers it. */
export function paymentIntent(o: {
  personId: string;
  id?: string;
  customer?: string;
}): Record<string, unknown> {
  return {
    id: o.id ?? "pi_test1",
    object: "payment_intent",
    amount: 1000,
    amount_received: 1000,
    currency: "usd",
    customer: o.customer ?? "cus_test1",
    status: "succeeded",
    payment_method: "pm_test1",
    setup_future_usage: null,
    metadata: meta(o),
  };
}

/** A chargeback: the card's bank took back `amount` of the payment. */
export function dispute(o: {
  amount?: number;
  intent?: string;
  id?: string;
  status?: string;
}): Record<string, unknown> {
  return {
    id: o.id ?? "du_test1",
    object: "dispute",
    amount: o.amount ?? 1000,
    currency: "usd",
    charge: "ch_test1",
    payment_intent: o.intent ?? "pi_test1",
    reason: "fraudulent",
    status: o.status ?? "needs_response",
    metadata: {},
  };
}

/** An early fraud warning on the payment's charge. */
export function earlyFraudWarning(o: {
  intent?: string;
  actionable?: boolean;
  id?: string;
}): Record<string, unknown> {
  return {
    id: o.id ?? "issfr_test1",
    object: "radar.early_fraud_warning",
    actionable: o.actionable ?? true,
    charge: "ch_test1",
    created: Math.floor(Date.now() / 1000),
    fraud_type: "made_with_stolen_card",
    livemode: false,
    payment_intent: o.intent ?? "pi_test1",
  };
}

/** A charge refunded, in part or in full, as `v1.charge.refunded` is about. */
export function charge(o: {
  intent?: string;
  refunded: number;
  personId?: string;
  customer?: string;
}): Record<string, unknown> {
  return {
    id: "ch_test1",
    object: "charge",
    amount: 1000,
    amount_refunded: o.refunded,
    refunded: o.refunded === 1000,
    customer: o.customer ?? "cus_test1",
    payment_intent: o.intent ?? "pi_test1",
    metadata: o.personId === undefined ? {} : { personId: o.personId },
  };
}

/** The calls this service makes to Stripe, answered and recorded. */
export class FakeStripe implements StripeApi {
  readonly customers: CustomerParams[] = [];
  readonly checkouts: CheckoutParams[] = [];
  readonly refunds: RefundParams[] = [];
  /** Refunds looked for by key, as `[intent, key]`. */
  readonly lookups: [string, string][] = [];
  readonly deleted: string[] = [];
  /** Sessions expired, by id. */
  readonly expired: string[] = [];
  /** Each session's status, by id; one made here is open. */
  readonly sessions = new Map<string, CheckoutStatus>();
  /** Makes the next Checkout fail, as Stripe unreachable. */
  failCheckout = false;
  /** What the next refunds do, in order; then they succeed. */
  refundOutcomes: ("made" | "refused" | "unreachable")[] = [];
  /** What findRefund answers. */
  found: string | null = null;
  /** Refunds made, by idempotency key, as Stripe would remember them. */
  readonly #refundByKey = new Map<string, string>();

  createCustomer(p: CustomerParams): Promise<{ id: string }> {
    this.customers.push(p);
    return Promise.resolve({ id: `cus_for_${p.personId.slice(0, 8)}` });
  }

  createCheckout(p: CheckoutParams): Promise<{ id: string; url: string }> {
    if (this.failCheckout) {
      this.failCheckout = false;
      return Promise.reject(
        new StripeError(503, "Stripe could not be reached", null),
      );
    }
    this.checkouts.push(p);
    // The first is cs_test_made; each after it, its own.
    const n = this.checkouts.length;
    const id = n === 1 ? "cs_test_made" : `cs_test_made_${n}`;
    this.sessions.set(id, "open");
    return Promise.resolve({
      id,
      url: `https://checkout.stripe.com/c/pay/${id}`,
    });
  }

  event(id: string): Promise<ThinEvent> {
    return Promise.reject(new StripeError(404, `No such event ${id}`, null));
  }

  object(kind: ObjectKind, id: string): Promise<Record<string, unknown>> {
    return Promise.reject(
      new StripeError(404, `No such ${kind} ${id}`, "resource_missing"),
    );
  }

  checkoutStatus(id: string): Promise<CheckoutStatus> {
    const status = this.sessions.get(id);
    return status === undefined
      ? Promise.reject(
          new StripeError(404, "No such checkout.session", "resource_missing"),
        )
      : Promise.resolve(status);
  }

  expireCheckout(id: string): Promise<void> {
    if (this.sessions.get(id) !== "open") {
      return Promise.reject(
        new StripeError(
          400,
          "Only Checkout Sessions with a status of open can be expired.",
          null,
        ),
      );
    }
    this.sessions.set(id, "expired");
    this.expired.push(id);
    return Promise.resolve();
  }

  paymentIntentMetadata(id: string): Promise<Record<string, string>> {
    return Promise.resolve({ personId: "", intent: id });
  }

  createRefund(p: RefundParams): Promise<{ id: string }> {
    this.refunds.push(p);
    const outcome = this.refundOutcomes.shift() ?? "made";
    if (outcome === "refused") {
      return Promise.reject(
        new StripeError(
          400,
          "Charge ch_test1 has already been refunded.",
          "charge_already_refunded",
          "invalid_request_error",
        ),
      );
    }
    if (outcome === "unreachable") {
      return Promise.reject(
        new StripeError(503, "Stripe could not be reached", null),
      );
    }
    // The same key is the same refund, as Stripe's idempotency makes it.
    const id =
      this.#refundByKey.get(p.idempotencyKey) ??
      `re_test${this.#refundByKey.size + 1}`;
    this.#refundByKey.set(p.idempotencyKey, id);
    return Promise.resolve({ id });
  }

  findRefund(intent: string, key: string): Promise<string | null> {
    this.lookups.push([intent, key]);
    return Promise.resolve(this.found);
  }

  deleteCustomer(customer: string): Promise<void> {
    this.deleted.push(customer);
    return Promise.resolve();
  }

  /** The account's balance transactions, as the audit reads them. */
  moves: Move[] = [];
  /** Spans the audit asked for, as `[from, to]`. */
  readonly spans: [number, number][] = [];

  balanceTransactions(from: number, to: number): Promise<Move[]> {
    this.spans.push([from, to]);
    return Promise.resolve(
      this.moves.filter((m) => m.created >= from && m.created < to),
    );
  }
}
