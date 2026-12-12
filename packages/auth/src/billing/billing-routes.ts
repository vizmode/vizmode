/**
 * Stripe's webhook, on the issuer's origin:
 *
 *   POST /stripe/webhook     a thin event's notification, signed
 *
 * It exists only while billing is on (billing.ts); otherwise it answers
 * 404 like any path that is not one. In production it takes requests
 * only from the addresses Stripe sends webhooks from (STRIPE_WEBHOOK_IPS),
 * and from them only notifications whose signatures verify
 * (stripe-signature.ts); Stripe asks for both ("Receive Stripe events
 * in your webhook endpoint"). Anything else is refused and touches
 * nothing.
 *
 * A notification is thin: an event's id and type, and nothing else to
 * trust. A type this service acts on is read back from Stripe's API,
 * `GET /v2/core/events/:id`, and then the object it is about, in its
 * latest state, as Stripe's guide to thin events reads them. That is
 * summarized (billing.ts), routed to the person it names (by the ids
 * this service set on Stripe's objects when it made the payment: never
 * anything a client sent; for a charge, a dispute or a warning, read
 * from the payment), and applied there once. Types not acted on are
 * acknowledged unread. A failure answers 500, so Stripe delivers the
 * event again; since an event is recorded only as it is applied, a
 * retry applies it then.
 */

import type { Env } from "../cloudflare.ts";
import { person } from "../person/person-client.ts";
import { isPersonId } from "../usage/usage.ts";
import { addressOf } from "../util/limits.ts";
import type { StripeEventSummary } from "./billing.ts";
import { billingOf, notificationOf, objectOf, summarize } from "./billing.ts";
import type { StripeApi } from "./stripe.ts";
import { stripeApi } from "./stripe.ts";
import { checkStripeSignature } from "./stripe-signature.ts";

export const WEBHOOK_PATH = "/stripe/webhook";

/** Stripe's events are small, and thin ones smaller; anything far larger is not one. */
const MAX_BODY_BYTES = 64 * 1024;

/**
 * The addresses Stripe sends webhooks from, as docs.stripe.com/ips
 * lists them ("Webhook notifications", read 2026-12-12; also
 * stripe.com/files/ips/ips_webhooks.json). Stripe gives seven days'
 * notice of a change on its API announce list (README.md, "Billing").
 */
export const STRIPE_WEBHOOK_IPS: readonly string[] = [
  "3.18.12.63",
  "3.130.192.231",
  "13.235.14.237",
  "13.235.122.149",
  "18.211.135.69",
  "35.154.171.200",
  "52.15.183.38",
  "54.88.130.119",
  "54.88.130.237",
  "54.187.174.169",
  "54.187.205.235",
  "54.187.216.72",
  "35.157.207.129",
  "3.69.109.8",
  "3.120.168.93",
];

/**
 * Whether a request may be Stripe's: from one of its webhook addresses,
 * where the issuer is a real one. On this computer (an http loopback
 * issuer, as `pnpm dev` and the tests run it) `stripe listen` forwards
 * from here, so any address is taken, and the signature still decides.
 */
export function fromStripe(request: Request, issuer: string): boolean {
  let local = false;
  try {
    const url = new URL(issuer);
    local =
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch {
    local = false;
  }
  return local || STRIPE_WEBHOOK_IPS.includes(addressOf(request));
}

function answer(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

/** Why an event read back is not applied, or what to apply. */
type Read =
  | { readonly ignored: string }
  | { readonly summary: StripeEventSummary };

/**
 * The event, read back from Stripe's API, then its object, read down to
 * its summary with the person it is about; or why it is not applied.
 * Throws if Stripe could not be read, so the event comes again.
 */
async function readBack(
  api: StripeApi,
  notified: { readonly id: string; readonly type: string },
): Promise<Read> {
  const event = await api.event(notified.id);
  const kind = objectOf(event.type);
  if (event.type !== notified.type || kind === null) {
    return { ignored: "not the event notified" };
  }
  const object = await api.object(kind, event.related);
  let summary = summarize(event, object);
  if (summary === null) {
    return { ignored: "not this service's" };
  }
  if (summary.warning?.actionable === false) {
    return { ignored: "disputed or refunded already" };
  }
  if (summary.personId === null) {
    // A charge, a dispute or a warning carries none of its payment's
    // metadata: whose payment it was is asked of the PaymentIntent,
    // which this service made and named its person on.
    const intent =
      summary.refund?.intent ??
      summary.dispute?.intent ??
      summary.warning?.intent;
    if (intent !== undefined) {
      const meta = await api.paymentIntentMetadata(intent);
      summary = { ...summary, personId: meta["personId"] ?? null };
    }
  }
  return { summary };
}

export async function handleStripeWebhook(
  request: Request,
  env: Env,
): Promise<Response> {
  const config = billingOf(env);
  if (config === null) {
    return answer({ error: "not found" }, 404);
  }
  if (!fromStripe(request, env.VIZMODE_ISSUER)) {
    console.warn("vizmode billing: a webhook from an address not Stripe's");
    return answer({ error: "not from Stripe" }, 403);
  }
  if (request.method !== "POST") {
    return answer({ error: "post events here" }, 405);
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (!Number.isFinite(declared) || declared > MAX_BODY_BYTES) {
    return answer({ error: "too large" }, 413);
  }
  const body = await request.text();
  if (body.length > MAX_BODY_BYTES) {
    return answer({ error: "too large" }, 413);
  }
  const check = await checkStripeSignature(
    body,
    request.headers.get("stripe-signature"),
    config.webhookSecret,
    Math.floor(Date.now() / 1000),
  );
  if (!check.ok) {
    console.warn(`vizmode billing: a webhook was refused: ${check.why}`);
    return answer({ error: "the signature does not verify" }, 400);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return answer({ error: "not JSON" }, 400);
  }
  const notified = notificationOf(parsed);
  if (notified === null) {
    return answer({ error: "not a thin event" }, 400);
  }
  if (objectOf(notified.type) === null) {
    return answer({ received: true, ignored: "not an event acted on" });
  }
  const api = stripeApi(config.secretKey);
  let read: Read;
  try {
    read = await readBack(api, notified);
  } catch (err) {
    console.error(`vizmode billing: ${notified.id} was not read back`, err);
    return answer({ error: "not applied; deliver it again" }, 500);
  }
  if ("ignored" in read) {
    return answer({ received: true, ignored: read.ignored });
  }
  const { summary } = read;
  if (!isPersonId(summary.personId)) {
    console.warn(
      `vizmode billing: ${summary.type} ${summary.id} names no person`,
    );
    return answer({ received: true, ignored: "names no person" });
  }
  try {
    const applied = await person(env, {
      personId: summary.personId,
    }).applyStripeEvent(summary.personId, summary);
    console.log(
      `vizmode billing: ${summary.type} ${summary.id} for ${summary.personId}: ${applied}`,
    );
    if (applied === "pending" && summary.warning !== null) {
      // A warning on a payment not yet credited: told again later.
      return answer({ error: "not applied yet; deliver it again" }, 500);
    }
    return answer({ received: true, applied });
  } catch (err) {
    console.error(`vizmode billing: ${summary.type} ${summary.id} failed`, err);
    return answer({ error: "not applied; deliver it again" }, 500);
  }
}
