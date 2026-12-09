/**
 * Stripe as the tests meet it, with no account and no network: events
 * in the shapes Stripe's API reference gives them (version
 * 2026-11-18.endive), signed with a test secret by the documented
 * scheme, and a fake of the few API calls this service makes.
 */

import { createHmac } from "node:crypto";
import type {
  CheckoutParams,
  CheckoutStatus,
  CustomerParams,
  PaymentIntent,
  StripeApi,
  TopUpParams,
} from "../src/billing/stripe.ts";
import { StripeError } from "../src/billing/stripe.ts";

/** A signing secret in the shape Stripe gives one; it signs nothing real. */
export const TEST_WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
export const TEST_SECRET_KEY = "sk_test_0000000000000000000000000000";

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

/** An event, as Stripe wraps an object it sends. */
export function event(
  type: string,
  object: Record<string, unknown>,
  created = Math.floor(Date.now() / 1000),
): Record<string, unknown> {
  serial++;
  return {
    id: `evt_test${String(serial).padStart(8, "0")}`,
    object: "event",
    api_version: "2026-11-18.endive",
    created,
    livemode: false,
    pending_webhooks: 1,
    type,
    data: { object },
  };
}

/** What this service sets on a pack's payment. */
function meta(o: {
  personId: string;
  kind?: "checkout" | "auto";
  chars?: number;
  attempt?: number;
}): Record<string, string> {
  return {
    personId: o.personId,
    pack: "70",
    chars: String(o.chars ?? PACK_70_CHARS),
    kind: o.kind ?? "checkout",
    ...(o.attempt === undefined ? {} : { attempt: String(o.attempt) }),
  };
}

/** A completed payment-mode Checkout Session for the 70-minute pack. */
export function checkoutSession(o: {
  personId: string;
  customer?: string;
  intent?: string;
  paid?: boolean;
}): Record<string, unknown> {
  return {
    id: "cs_test_1",
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: o.paid === false ? "unpaid" : "paid",
    amount_total: 1000,
    currency: "usd",
    client_reference_id: o.personId,
    customer: o.customer ?? "cus_test1",
    payment_intent: o.intent ?? "pi_test1",
    metadata: meta(o),
  };
}

/** A PaymentIntent, as `payment_intent.*` events carry it. */
export function paymentIntent(o: {
  personId: string;
  id?: string;
  customer?: string;
  kind?: "checkout" | "auto";
  attempt?: number;
  failure?: string;
}): Record<string, unknown> {
  const failed = o.failure !== undefined;
  return {
    id: o.id ?? "pi_test1",
    object: "payment_intent",
    amount: 1000,
    amount_received: failed ? 0 : 1000,
    currency: "usd",
    customer: o.customer ?? "cus_test1",
    status: failed ? "requires_payment_method" : "succeeded",
    payment_method: "pm_test1",
    setup_future_usage: o.kind === "auto" ? null : "off_session",
    last_payment_error: failed
      ? { code: o.failure, type: "card_error", message: "declined" }
      : null,
    metadata: meta(o),
  };
}

/** A charge refunded, in part or in full, as `charge.refunded` carries it. */
/** A chargeback: the card's bank took back `amount` of the payment. */
export function dispute(o: {
  amount?: number;
  intent?: string;
  id?: string;
}): Record<string, unknown> {
  return {
    id: o.id ?? "dp_test1",
    object: "dispute",
    amount: o.amount ?? 1000,
    currency: "usd",
    charge: "ch_test1",
    payment_intent: o.intent ?? "pi_test1",
    reason: "fraudulent",
    status: "needs_response",
    metadata: {},
  };
}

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

/** What the fake's charge of a saved card does. */
export type ChargeOutcome =
  | "succeeded"
  | "processing"
  | "declined"
  | "authentication"
  | "unreachable";

/** The calls this service makes to Stripe, answered and recorded. */
export class FakeStripe implements StripeApi {
  readonly customers: CustomerParams[] = [];
  readonly checkouts: CheckoutParams[] = [];
  readonly charges: TopUpParams[] = [];
  readonly deleted: string[] = [];
  /** Sessions expired, by id. */
  readonly expired: string[] = [];
  /** Each session's status, by id; one made here is open. */
  readonly sessions = new Map<string, CheckoutStatus>();
  /** Makes the next Checkout fail, as Stripe unreachable. */
  failCheckout = false;
  /** What the next charges do, in order; then they succeed. */
  outcomes: ChargeOutcome[] = [];
  /** Called while a charge waits, as other requests could run then. */
  during: (() => void) | undefined;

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

  async chargeSaved(p: TopUpParams): Promise<PaymentIntent> {
    this.charges.push(p);
    this.during?.();
    await Promise.resolve();
    const outcome = this.outcomes.shift() ?? "succeeded";
    switch (outcome) {
      case "succeeded":
      case "processing":
        // The same attempt is the same charge, as Stripe's idempotency
        // key makes it.
        return { id: `pi_auto_${p.attempt}`, status: outcome };
      case "declined":
        throw new StripeError(
          402,
          "Your card was declined.",
          "card_declined",
          "card_error",
        );
      case "authentication":
        throw new StripeError(
          402,
          "This payment requires authentication.",
          "authentication_required",
          "card_error",
        );
      case "unreachable":
        throw new StripeError(503, "Stripe could not be reached", null);
    }
  }

  paymentIntentMetadata(id: string): Promise<Record<string, string>> {
    return Promise.resolve({ personId: "", intent: id });
  }

  deleteCustomer(customer: string): Promise<void> {
    this.deleted.push(customer);
    return Promise.resolve();
  }
}
