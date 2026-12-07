/**
 * The words the Account page says of a plan and its usage (the
 * contract's PlanView), as plain functions the page's island and the
 * tests share, with nothing of the server in them.
 */

import type { PlanView } from "./contract/billing.ts";

/**
 * About how many characters of narration make a minute of it: the voice
 * speaks about 2.9 words a second (STATUS.md, "Narration"), and a word
 * of English is about five letters and a space.
 */
export const CHARS_PER_MINUTE = 1_000;

/** A whole number as people read it: "1,000,000". */
export function count(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/**
 * Characters as time spoken, in plain words, rounded as people round
 * it: "under a minute", "about 7 minutes", "about 16 hours".
 */
export function spoken(chars: number): string {
  const minutes = chars / CHARS_PER_MINUTE;
  if (chars <= 0) {
    return "none yet";
  }
  if (minutes < 1) {
    return "under a minute";
  }
  if (minutes < 90) {
    const m = Math.round(minutes);
    return `about ${m} ${m === 1 ? "minute" : "minutes"}`;
  }
  const h = Math.round(minutes / 60);
  return `about ${h} hours`;
}

/** A date as the Account page says it, in UTC: "January 1, 2027". */
export function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Where a plan stands, in a few words and a line beneath. */
export interface PlanWords {
  /** "Free", "Paid". */
  readonly name: string;
  /** What it means now, for the line beneath; null for nothing to add. */
  readonly line: string | null;
  /** Something the person should act on, in the attention tone. */
  readonly attention: string | null;
}

/**
 * Whether a subscription is waiting on a payment (past due, unpaid, or
 * its first payment incomplete): the person settles it in Stripe's
 * portal, rather than starting another.
 */
export function owing(plan: PlanView): boolean {
  return (
    plan.status === "past_due" ||
    plan.status === "unpaid" ||
    plan.status === "incomplete"
  );
}

/**
 * Whether there is anything to say of the plan: paying is open, or it is
 * paid, given or owed. Otherwise the account shows its usage alone, and
 * says nothing of paying.
 */
export function showsPlan(plan: PlanView): boolean {
  return (
    plan.billing ||
    plan.tier === "paid" ||
    plan.granted ||
    plan.paymentFailed ||
    owing(plan)
  );
}

/** Whether to offer paying: open, free, not given, and nothing owed. */
export function canUpgrade(plan: PlanView): boolean {
  return (
    plan.billing &&
    plan.tier === "free" &&
    !plan.granted &&
    !plan.paymentFailed &&
    !owing(plan)
  );
}

export function planWords(plan: PlanView): PlanWords {
  if (plan.granted) {
    return {
      name: "Paid",
      line: "Given by VizMode, with nothing to pay.",
      attention: null,
    };
  }
  if (plan.paymentFailed || owing(plan)) {
    return plan.tier === "paid"
      ? {
          name: "Paid",
          line: null,
          attention:
            "Your last payment didn't go through. Update your card in Manage billing to keep the paid plan.",
        }
      : {
          name: "Payment due",
          line: null,
          attention:
            "Your last payment didn't go through, so you're on the free plan until it does. Update your card in Manage billing.",
        };
  }
  if (plan.tier === "paid") {
    const end = plan.periodEnd === null ? null : day(plan.periodEnd);
    return {
      name: "Paid",
      line:
        end === null
          ? null
          : plan.cancelsAtPeriodEnd
            ? `Ends on ${end}, and won't renew.`
            : `Renews on ${end}.`,
      attention: null,
    };
  }
  return {
    name: "Free",
    line: "A month's voice for free. Past it, new lines play with captions.",
    attention: null,
  };
}
