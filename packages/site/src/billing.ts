/**
 * The plan and billing service the Account page uses (the contract's
 * billing.ts), by VIZMODE_STORIES as the story service is (stories.ts):
 * vizmode-mcp's SiteRpc in production, which passes it on to the
 * person's object in vizmode-auth; in development, a stand-in with
 * billing off and a little usage; and none where the source is the
 * viewer's alone. A call that fails becomes a ServiceUnavailable.
 * The words the page says of a plan are plan-words.ts's.
 */

import type {
  BillingLink,
  BillingService,
  PlanView,
} from "./contract/billing.ts";
import type { Env } from "./env.ts";
import { guarded } from "./stories.ts";

const METHODS = [
  "plan",
  "startCheckout",
  "openPortal",
  "forgetBilling",
] as const satisfies readonly (keyof BillingService)[];

/** The first moment of next month, in UTC, as an ISO time. */
function nextMonth(now: Date): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  ).toISOString();
}

/** Billing as the fixtures keep it: off, free, a few lines voiced. */
class FixtureBilling implements BillingService {
  plan(): Promise<PlanView> {
    const now = new Date();
    return Promise.resolve({
      tier: "free",
      status: null,
      periodEnd: null,
      cancelsAtPeriodEnd: false,
      paymentFailed: false,
      granted: false,
      billing: false,
      yearly: false,
      manageable: false,
      usage: {
        month: now.toISOString().slice(0, 7),
        resetsAt: nextMonth(now),
        voice: { used: 4_812, held: 0, allowance: 8_600 },
        stories: 3,
        exports: 1,
        publications: 0,
      },
    });
  }

  startCheckout(): Promise<BillingLink> {
    return Promise.resolve({
      ok: false,
      reason: "Paying isn't open yet.",
    });
  }

  openPortal(): Promise<BillingLink> {
    return Promise.resolve({
      ok: false,
      reason: "There's no billing to manage.",
    });
  }

  forgetBilling(): Promise<{ readonly customer: boolean }> {
    return Promise.resolve({ customer: false });
  }
}

let fixtures: FixtureBilling | undefined;

/** The billing service for this source; null where there is none. */
export function billingOf(env: Env): BillingService | null {
  switch (env.VIZMODE_STORIES) {
    case "fixtures":
      fixtures ??= new FixtureBilling();
      return fixtures;
    case "viewer":
      return null;
    case "service":
      if (env.STORIES === undefined) {
        throw new Error(
          "VIZMODE_STORIES is service, but the STORIES binding is missing",
        );
      }
      return guarded<BillingService>(env.STORIES, METHODS);
  }
}
