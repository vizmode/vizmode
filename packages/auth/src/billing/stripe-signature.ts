/**
 * Stripe's webhook signatures, checked as its documentation describes
 * the scheme (docs.stripe.com/webhooks, "Verify webhook signatures
 * manually"), with no Stripe library:
 *
 * 1. The `Stripe-Signature` header is comma-separated `key=value`
 *    entries. `t` is when Stripe signed, in seconds; each `v1` is a
 *    signature. Every other entry (`v0`, debugging metadata, anything
 *    new) is ignored, which also refuses a downgrade to another scheme.
 * 2. The signed payload is the timestamp, a `.`, and the raw body,
 *    unchanged.
 * 3. The expected signature is HMAC-SHA256 of that, keyed by the
 *    endpoint's signing secret (`whsec_…`, as given).
 * 4. Any `v1` may match: while a secret is being rolled, Stripe signs
 *    with each. The comparison is WebCrypto's HMAC verify, which
 *    compares in constant time.
 * 5. A matching signature more than the tolerance away from now is
 *    refused, so a captured request cannot be replayed later.
 */

/** Stripe's libraries' default tolerance, in seconds. */
export const SIGNATURE_TOLERANCE_S = 300;

/** Why a signature was refused, for the log; never sent to the caller. */
export type SignatureCheck =
  | { readonly ok: true; readonly timestamp: number }
  | {
      readonly ok: false;
      readonly why: "malformed" | "mismatch" | "stale";
    };

const HEX_SIGNATURE = /^[0-9a-f]{64}$/;

export async function checkStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  nowSeconds: number,
  toleranceSeconds = SIGNATURE_TOLERANCE_S,
): Promise<SignatureCheck> {
  if (header === null || secret === "") {
    return { ok: false, why: "malformed" };
  }
  let timestamp: string | undefined;
  const signatures: Uint8Array[] = [];
  for (const entry of header.split(",")) {
    const at = entry.indexOf("=");
    if (at < 0) {
      continue;
    }
    const key = entry.slice(0, at).trim();
    const value = entry.slice(at + 1).trim();
    if (key === "t" && /^\d{1,12}$/.test(value)) {
      timestamp = value;
    } else if (key === "v1" && HEX_SIGNATURE.test(value)) {
      signatures.push(hexBytes(value));
    }
  }
  if (timestamp === undefined || signatures.length === 0) {
    return { ok: false, why: "malformed" };
  }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signed = encoder.encode(`${timestamp}.${payload}`);
  let matched = false;
  // Every signature is checked, matched or not, so how long this takes
  // does not say which one matched.
  for (const signature of signatures) {
    if (await crypto.subtle.verify("HMAC", key, signature, signed)) {
      matched = true;
    }
  }
  if (!matched) {
    return { ok: false, why: "mismatch" };
  }
  const t = Number(timestamp);
  if (Math.abs(nowSeconds - t) > toleranceSeconds) {
    return { ok: false, why: "stale" };
  }
  return { ok: true, timestamp: t };
}

function hexBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  }
  return out;
}
