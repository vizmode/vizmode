/**
 * Stripe's thin events as the hosted stack's tests and e2e suites meet
 * them: a pack's payment, as the fake API the network guard serves
 * answers it when the webhook reads it back (its event, then its
 * object), and its notification, signed as Stripe signs one.
 *
 * Fixtures are fixed when a stack starts, before anyone signs in; so
 * a payer is named by the email they sign in with through the stand-in,
 * whose person id is a digest of it (vizmode-auth's standin.ts and
 * person-ops.ts), and each payment by an id the test chooses.
 */

import { createHash, createHmac } from "node:crypto";
import { AUTH } from "./stack.ts";
import type { Stack } from "./stack.ts";

const API = "https://api.stripe.com";

/** The person the stand-in signs an email in as, as vizmode-auth names them. */
export function standinPerson(email: string): string {
  const sub = createHash("sha256")
    .update(`standin\u0000${email}`)
    .digest("base64url");
  return createHash("sha256")
    .update(`vizmode-person\u0000standin\u0000${sub}`)
    .digest("hex")
    .slice(0, 32);
}

/** A pack's payment the tests will deliver: whose, its id, and the pack. */
export interface Payment {
  readonly email: string;
  /** The PaymentIntent's id, `pi_…`; the events' ids are made from it. */
  readonly intent: string;
  readonly minutes: number;
  readonly cents: number;
  /** The payer's Stripe customer; `cus_fixture` unless said. */
  readonly customer?: string;
}

/** The thin events a payment is told by, Checkout's then its own. */
export function paymentEvents(intent: string): readonly [string, string] {
  return [`evt_${intent}_completed`, `evt_${intent}_succeeded`];
}

/**
 * The fake API's answers for these payments, by URL, as the network
 * guard's fixtures name a GET's: each event, read back, and the
 * Checkout Session and PaymentIntent it is about.
 */
export function paymentFixtures(
  payments: readonly Payment[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of payments) {
    const personId = standinPerson(p.email);
    const meta = {
      personId,
      pack: String(p.minutes),
      chars: String(p.minutes * 860),
      kind: "checkout",
    };
    const session = `cs_${p.intent}`;
    out[`${API}/v1/checkout/sessions/${session}`] = JSON.stringify({
      id: session,
      object: "checkout.session",
      mode: "payment",
      status: "complete",
      payment_status: "paid",
      amount_subtotal: p.cents,
      amount_total: p.cents,
      currency: "usd",
      customer: p.customer ?? "cus_fixture",
      client_reference_id: personId,
      payment_intent: p.intent,
      metadata: meta,
    });
    out[`${API}/v1/payment_intents/${p.intent}`] = JSON.stringify({
      id: p.intent,
      object: "payment_intent",
      amount: p.cents,
      amount_received: p.cents,
      currency: "usd",
      status: "succeeded",
      customer: p.customer ?? "cus_fixture",
      metadata: meta,
    });
    const [completed, succeeded] = paymentEvents(p.intent);
    for (const [id, type, related, kind] of [
      [completed, "v1.checkout.session.completed", session, "checkout.session"],
      [succeeded, "v1.payment_intent.succeeded", p.intent, "payment_intent"],
    ] as const) {
      out[`${API}/v2/core/events/${id}`] = JSON.stringify({
        id,
        object: "v2.core.event",
        type,
        created: new Date().toISOString(),
        livemode: false,
        related_object: { id: related, type: kind, url: "" },
      });
    }
  }
  return out;
}

/** A thin event's notification, signed as Stripe signs it. */
export function signedNotification(
  id: string,
  type: string,
  secret: string,
  t = Math.floor(Date.now() / 1000),
): { readonly body: string; readonly signature: string } {
  const body = JSON.stringify({
    id,
    object: "v2.core.event",
    type,
    livemode: false,
    created: new Date(t * 1000).toISOString(),
    related_object: null,
  });
  const v1 = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  return { body, signature: `t=${t},v1=${v1}` };
}

/** Where each object a thin event is about is read, by the event's type. */
const OBJECT_PATHS: Readonly<Record<string, string>> = {
  "v1.checkout.session.completed": "/v1/checkout/sessions/",
  "v1.checkout.session.expired": "/v1/checkout/sessions/",
  "v1.checkout.session.async_payment_failed": "/v1/checkout/sessions/",
  "v1.payment_intent.succeeded": "/v1/payment_intents/",
  "v1.charge.refunded": "/v1/charges/",
  "v1.charge.dispute.created": "/v1/disputes/",
  "v1.charge.dispute.closed": "/v1/disputes/",
  "v1.radar.early_fraud_warning.created": "/v1/radar/early_fraud_warnings/",
};

let serial = 0;

/**
 * An event about an object only known once the stack runs (a promo
 * code's use, made at random, in a session's metadata): the event and
 * the object, added to the fake API's fixtures through vizmode-auth's
 * test-only path, then its notification posted, signed, as Stripe
 * posts one. Answers the webhook's answer.
 */
export async function deliverThin(
  s: Stack,
  type: string,
  object: Record<string, unknown>,
  secret: string,
): Promise<Record<string, unknown>> {
  const id = `evt_test_${++serial}_${Date.now()}`;
  const path = `${OBJECT_PATHS[type]!}${String(object["id"])}`;
  const added = await s.fetch(`${AUTH}/test/fixtures`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      [`${API}${path}`]: JSON.stringify(object),
      [`${API}/v2/core/events/${id}`]: JSON.stringify({
        id,
        object: "v2.core.event",
        type,
        created: new Date().toISOString(),
        livemode: false,
        related_object: {
          id: object["id"],
          type: object["object"],
          url: path,
        },
      }),
    }),
  });
  if (added.status !== 204) {
    throw new Error(`fixtures not added: ${added.status}`);
  }
  const n = signedNotification(id, type, secret);
  const r = await s.fetch(`${AUTH}/stripe/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "stripe-signature": n.signature,
    },
    body: n.body,
  });
  if (r.status !== 200) {
    throw new Error(`the webhook answered ${r.status}: ${await r.text()}`);
  }
  return (await r.json()) as Record<string, unknown>;
}

/**
 * A payment's two notifications, posted to the webhook as Stripe posts
 * them; answers what each was applied as.
 */
export async function deliverPayment(
  s: Stack,
  intent: string,
  secret: string,
): Promise<string[]> {
  const out: string[] = [];
  const [completed, succeeded] = paymentEvents(intent);
  for (const [id, type] of [
    [completed, "v1.checkout.session.completed"],
    [succeeded, "v1.payment_intent.succeeded"],
  ] as const) {
    const n = signedNotification(id, type, secret);
    const r = await s.fetch(`${AUTH}/stripe/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "stripe-signature": n.signature,
      },
      body: n.body,
    });
    const answer = (await r.json()) as {
      readonly applied?: string;
      readonly ignored?: string;
    };
    out.push(answer.applied ?? answer.ignored ?? String(r.status));
  }
  return out;
}
