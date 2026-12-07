/**
 * Stripe as the tests meet it, with no account and no network: events
 * in the shapes Stripe's API reference gives them (version
 * 2026-11-18.endive), signed with a test secret by the documented
 * scheme, and a fake of the few API calls this service makes.
 */

import { createHmac } from "node:crypto";
import type {
  CheckoutParams,
  CustomerParams,
  StripeApi,
} from "../src/billing/stripe.ts";

/** A signing secret in the shape Stripe gives one; it signs nothing real. */
export const TEST_WEBHOOK_SECRET = "whsec_test0000000000000000000000000000";
export const TEST_SECRET_KEY = "sk_test_0000000000000000000000000000";
export const TEST_PRICE = "price_test0000monthly";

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

/** A subscription, as `customer.subscription.*` events carry it. */
export function subscription(o: {
  id?: string;
  personId: string;
  customer?: string;
  status: string;
  periodEnd?: number;
  cancelAtPeriodEnd?: boolean;
}): Record<string, unknown> {
  return {
    id: o.id ?? "sub_test1",
    object: "subscription",
    customer: o.customer ?? "cus_test1",
    status: o.status,
    cancel_at: null,
    cancel_at_period_end: o.cancelAtPeriodEnd ?? false,
    canceled_at: null,
    metadata: { personId: o.personId },
    items: {
      object: "list",
      data: [
        {
          id: "si_test1",
          object: "subscription_item",
          current_period_end: o.periodEnd ?? 1_800_000_000,
          current_period_start: 1_797_400_000,
          price: { id: TEST_PRICE, object: "price" },
          quantity: 1,
          subscription: o.id ?? "sub_test1",
        },
      ],
    },
  };
}

/** A completed subscription Checkout Session. */
export function checkoutSession(o: {
  personId: string;
  customer?: string;
  subscription?: string;
}): Record<string, unknown> {
  return {
    id: "cs_test_1",
    object: "checkout.session",
    mode: "subscription",
    status: "complete",
    payment_status: "paid",
    client_reference_id: o.personId,
    customer: o.customer ?? "cus_test1",
    subscription: o.subscription ?? "sub_test1",
    metadata: { personId: o.personId },
  };
}

/** An invoice of the subscription, as `invoice.*` events carry it. */
export function invoice(o: {
  personId: string;
  customer?: string;
  subscription?: string;
}): Record<string, unknown> {
  return {
    id: "in_test1",
    object: "invoice",
    customer: o.customer ?? "cus_test1",
    status: "paid",
    parent: {
      type: "subscription_details",
      quote_details: null,
      subscription_details: {
        metadata: { personId: o.personId },
        subscription: o.subscription ?? "sub_test1",
      },
    },
  };
}

/** The calls this service makes to Stripe, answered and recorded. */
export class FakeStripe implements StripeApi {
  readonly customers: CustomerParams[] = [];
  readonly checkouts: CheckoutParams[] = [];
  readonly portals: { customer: string; returnUrl: string }[] = [];
  readonly deleted: string[] = [];

  createCustomer(p: CustomerParams): Promise<{ id: string }> {
    this.customers.push(p);
    return Promise.resolve({ id: `cus_for_${p.personId.slice(0, 8)}` });
  }

  createCheckout(p: CheckoutParams): Promise<{ id: string; url: string }> {
    this.checkouts.push(p);
    return Promise.resolve({
      id: "cs_test_made",
      url: "https://checkout.stripe.com/c/pay/cs_test_made",
    });
  }

  createPortal(customer: string, returnUrl: string): Promise<{ url: string }> {
    this.portals.push({ customer, returnUrl });
    return Promise.resolve({
      url: "https://billing.stripe.com/p/session/test_made",
    });
  }

  deleteCustomer(customer: string): Promise<void> {
    this.deleted.push(customer);
    return Promise.resolve();
  }
}
