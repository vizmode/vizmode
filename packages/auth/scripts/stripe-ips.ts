/**
 * Whether STRIPE_WEBHOOK_IPS (src/billing/stripe-ips.ts) is still
 * the list Stripe publishes of the addresses it sends webhooks from.
 * The webhook route refuses every other address, so a new Stripe
 * address missing from ours would refuse real payment events. Stripe
 * gives seven days' notice of a change; the nightly lane runs this, so
 * a change fails a job well inside that week. It reads one public file
 * and sends nothing.
 */

import { STRIPE_WEBHOOK_IPS } from "../src/billing/stripe-ips.ts";

const URL_ = "https://stripe.com/files/ips/ips_webhooks.json";

const res = await fetch(URL_);
if (!res.ok) {
  console.error(`${URL_} answered ${res.status}`);
  process.exit(1);
}
const listed = new Set(
  ((await res.json()) as { WEBHOOKS?: string[] }).WEBHOOKS ?? [],
);
if (listed.size === 0) {
  console.error(
    `${URL_} lists no addresses under "WEBHOOKS"; its format may have changed`,
  );
  process.exit(1);
}
const ours = new Set(STRIPE_WEBHOOK_IPS);
const missing = [...listed].filter((ip) => !ours.has(ip));
const gone = [...ours].filter((ip) => !listed.has(ip));
if (missing.length > 0 || gone.length > 0) {
  console.error(
    `Stripe's webhook addresses changed: add ${missing.join(", ") || "none"}; remove ${gone.join(", ") || "none"} (STRIPE_WEBHOOK_IPS in packages/auth/src/billing/stripe-ips.ts)`,
  );
  process.exit(1);
}
console.log(
  `Stripe's ${listed.size} webhook addresses are the ones the route allows`,
);
