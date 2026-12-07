/**
 * A person's plan, kept by their PersonDomain: free, or paid. Stripe is
 * the source of truth for billing, and this row keeps what its verified
 * webhooks last said of the person's subscription; the person's object
 * is the source of truth for what they may use, and reads it from this
 * row alone. The maintainer may grant the paid plan by hand. Nothing a
 * client sends ever changes it.
 *
 * A subscription that is active or trialing is the paid plan. Every
 * other state (past due, unpaid, cancelled, incomplete, paused) falls
 * back to the free plan's allowance: nothing already made stops
 * playing, and new voice waits on the free allowance until billing
 * says the subscription is active again.
 */

import type { MonthUsage } from "../usage/usage.ts";

interface PlanRef {
  readonly personId: string;
}

/** The plan as stored (migrations/plan/0001-initial.sql). */
interface PlanVal extends PlanRef {
  /** The Stripe customer this person is, once one is made. */
  readonly customerId: string | null;
  readonly subscriptionId: string | null;
  /** The subscription's status as Stripe last said it. */
  readonly status: string | null;
  readonly priceId: string | null;
  /** When the paid period ends, in seconds since the epoch, as Stripe dates it. */
  readonly currentPeriodEnd: number | null;
  readonly cancelAtPeriodEnd: number;
  /** The `created` of the subscription event last applied, in seconds. */
  readonly subscriptionEventAt: number | null;
  /** When a payment last failed and none has succeeded since, in ms. */
  readonly paymentFailedAt: number | null;
  /** "paid" when the maintainer granted the paid plan by hand. */
  readonly grantedPlan: string | null;
  readonly grantNote: string | null;
  readonly updatedAt: number;
}

export type Tier = "free" | "paid";

/** Statuses that are the paid plan. */
const PAID_STATUSES: ReadonlySet<string> = new Set(["active", "trialing"]);

/**
 * Statuses a subscription never leaves: a subscription cancelled or
 * expired is never active again, so no event, however it is ordered,
 * may bring it back.
 */
export const TERMINAL_STATUSES: ReadonlySet<string> = new Set([
  "canceled",
  "incomplete_expired",
]);

/** The plan a stored row entitles the person to. */
export function tierOf(plan: PlanVal | undefined): Tier {
  if (plan === undefined) {
    return "free";
  }
  if (plan.grantedPlan === "paid") {
    return "paid";
  }
  return plan.status !== null && PAID_STATUSES.has(plan.status)
    ? "paid"
    : "free";
}

/** The month's voice, in characters, each plan includes. */
export interface Allowances {
  readonly free: number;
  /** The paid plan's fair-use ceiling: unlimited in spirit, bounded in fact. */
  readonly paid: number;
}

/**
 * The cost model's numbers (notebooks/costs.md): ten minutes of
 * narration a month free, about three typical stories, and a ceiling of
 * about three hours paid. Used only when a Worker var is missing or
 * unreadable; wrangler.jsonc sets both.
 */
export const DEFAULT_ALLOWANCES: Allowances = { free: 8_600, paid: 150_000 };

/** The allowances the Worker's vars configure. */
export function allowancesOf(env: {
  readonly VIZMODE_FREE_VOICE_CHARS?: string;
  readonly VIZMODE_PAID_VOICE_CHARS?: string;
}): Allowances {
  return {
    free: count(env.VIZMODE_FREE_VOICE_CHARS, DEFAULT_ALLOWANCES.free),
    paid: count(env.VIZMODE_PAID_VOICE_CHARS, DEFAULT_ALLOWANCES.paid),
  };
}

function count(value: string | undefined, fallback: number): number {
  if (value === undefined || !/^\d+$/.test(value.trim())) {
    return fallback;
  }
  return Number(value.trim());
}

/**
 * The person's plan and this month's usage, as their account shows it
 * (the site's contract, packages/site/src/contract/billing.ts).
 */
interface PlanView {
  readonly tier: Tier;
  /** The subscription's status as billing last said it; null if never one. */
  readonly status: string | null;
  /** When the paid period ends or renews, as an ISO time. */
  readonly periodEnd: string | null;
  /** Whether the subscription ends at the period's end, as asked. */
  readonly cancelsAtPeriodEnd: boolean;
  /** Whether the last payment failed and none has succeeded since. */
  readonly paymentFailed: boolean;
  /** Whether the maintainer granted the paid plan by hand. */
  readonly granted: boolean;
  /** Whether paying is open now: Stripe is configured. */
  readonly billing: boolean;
  /** Whether paying by the year is offered too, besides by the month. */
  readonly yearly: boolean;
  /** Whether there is a billing account to manage in Stripe's portal. */
  readonly manageable: boolean;
  readonly usage: MonthUsage;
}

/** What the maintainer may grant: the paid plan, or nothing. */
export type Grant = "paid" | null;

export type { PlanRef as Ref, PlanVal as Val, PlanView as View };
