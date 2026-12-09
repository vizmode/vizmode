/**
 * Stripe's webhook, on the issuer's origin:
 *
 *   POST /stripe/webhook     a Stripe event, signed (stripe-signature.ts)
 *
 * It exists only while billing is on (billing.ts); otherwise it answers
 * 404 like any path that is not one. An event whose signature fails,
 * or is stale, is refused with 400 and touches nothing. A verified
 * event is read down to its summary, routed to the person it names
 * (by the ids this service set on Stripe's objects when it made the
 * payment: never anything a client sent; for a refund, read from the
 * refunded payment), and applied there once.
 * Events this service does not act on are acknowledged and dropped.
 * A failure answers 500, so Stripe delivers the event again; since an
 * event is recorded only as it is applied, a retry applies it then.
 */

import type { Env } from "../cloudflare.ts";
import { person } from "../person/person-client.ts";
import { isPersonId } from "../usage/usage.ts";
import { addressOf } from "../util/limits.ts";
import { billingOf, summarize } from "./billing.ts";
import { stripeApi } from "./stripe.ts";
import { checkStripeSignature } from "./stripe-signature.ts";

export const WEBHOOK_PATH = "/stripe/webhook";

/** Stripe's events are small; anything far larger is not one. */
const MAX_BODY_BYTES = 512 * 1024;

function answer(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

export async function handleStripeWebhook(
  request: Request,
  env: Env,
): Promise<Response> {
  const config = billingOf(env);
  if (config === null) {
    return answer({ error: "not found" }, 404);
  }
  if (request.method !== "POST") {
    return answer({ error: "post events here" }, 405);
  }
  const { success } = await env.WEBHOOK_LIMIT.limit({
    key: addressOf(request),
  });
  if (!success) {
    return answer({ error: "too many requests" }, 429);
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
  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return answer({ error: "not JSON" }, 400);
  }
  let summary = summarize(event);
  if (summary === null) {
    return answer({ received: true, ignored: "not an event acted on" });
  }
  if (summary.refund !== null && summary.personId === null) {
    // A charge carries none of its PaymentIntent's metadata: whose
    // payment it was is asked of the PaymentIntent, which this
    // service made and named its person on.
    try {
      const meta = await stripeApi(config.secretKey).paymentIntentMetadata(
        summary.refund.intent,
      );
      summary = { ...summary, personId: meta["personId"] ?? null };
    } catch (err) {
      console.error(
        `vizmode billing: ${summary.id}'s payment was not read`,
        err,
      );
      return answer({ error: "not applied; deliver it again" }, 500);
    }
  }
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
    return answer({ received: true, applied });
  } catch (err) {
    console.error(`vizmode billing: ${summary.type} ${summary.id} failed`, err);
    return answer({ error: "not applied; deliver it again" }, 500);
  }
}
