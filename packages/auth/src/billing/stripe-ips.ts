/**
 * The addresses Stripe sends webhooks from, as docs.stripe.com/ips
 * lists them ("Webhook notifications", read 2026-12-12; also
 * stripe.com/files/ips/ips_webhooks.json). Stripe gives seven days'
 * notice of a change on its API announce list (README.md, "Billing"),
 * and the nightly lane checks this list against that file
 * (scripts/stripe-ips.ts). Kept apart, importing nothing, so that check
 * runs with nothing installed.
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
