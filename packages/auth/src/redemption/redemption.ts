/**
 * A person's uses of promo codes, kept by their PersonDomain beside
 * their ledger (credits/), and what they are told of each. A use is
 * reserved in the code's own object (promo/) and decided here: the
 * person's object is where a use moves from pending to committed or
 * released, once, and the code's object learns which. The protocol is
 * in notebooks/costs.md, "Promo codes".
 *
 * Free minutes are granted the moment the code reserves a use for
 * them. A discount is reserved when its Checkout opens, committed when
 * Stripe's webhook says the pack was paid for, and released when the
 * session expires, its payment fails for good, or the person starts
 * another checkout with the same code.
 */

import type { Pack } from "../credits/credits.ts";
import type * as Promo from "../promo/promo.ts";

/** Where a use stands in the person's object. */
export type State = "pending" | "committed" | "released";

interface RedemptionRef {
  readonly personId: string;
  readonly useId: string;
}

interface RedemptionVal extends RedemptionRef {
  /** The code, normalized. */
  readonly code: string;
  readonly purpose: Promo.Purpose;
  readonly state: State;
  /** The page's own name for the attempt, if it gave one. */
  readonly attempt: string | null;
  /** Why it was released, or what it was (a discount code only checked). */
  readonly why: string | null;
  readonly startedAt: number;
  readonly decidedAt: number | null;
  /** A checkout's Stripe session, once it has one. */
  readonly session: string | null;
  /** When that session expires, in ms. */
  readonly sessionEndsAt: number | null;
  readonly pack: string | null;
  /** A checkout's price with the code, in cents. */
  readonly cents: number | null;
}

/**
 * Why a code did nothing, as the person's object says it: the code's
 * own reasons (promo.ts), and its own: `signin`, no one signed in;
 * `rate`, this person tried many codes lately; `guard`, many were tried
 * from their address; `busy`, the same code is being applied a moment
 * ago; `error`, the code's object couldn't be asked; `off`, a discount
 * while buying isn't open; `work-buy`, a discount for a work account,
 * which buys nothing; `finishing`, a checkout begun with the code is
 * being paid for; `no-pack`, a pack not offered.
 */
export type Why =
  | Promo.Why
  | "signin"
  | "rate"
  | "guard"
  | "busy"
  | "error"
  | "off"
  | "work-buy"
  | "finishing"
  | "no-pack";

/** What a pack costs with a discount code; null where it can't be used. */
export interface PackPrice {
  readonly pack: string;
  readonly cents: number | null;
}

/**
 * What came of a code typed in "Have a code?": free minutes granted,
 * with the minutes as they now stand; a discount to apply at the pack
 * choice, with each pack's price with it; or why nothing, in words for
 * the person, with `why` for this Worker alone (AuthRpc drops it).
 */
export type Redeemed<View> =
  | {
      readonly ok: true;
      readonly kind: "minutes";
      readonly code: string;
      readonly minutes: number;
      /** When the minutes expire (ISO), or null for never. */
      readonly expiresAt: string | null;
      readonly credits: View;
    }
  | {
      readonly ok: true;
      readonly kind: "discount";
      readonly code: string;
      /** A percent off, or null. */
      readonly percent: number | null;
      /** An amount off, in cents, or null. */
      readonly offCents: number | null;
      readonly prices: readonly PackPrice[];
    }
  | Refused;

export interface Refused {
  readonly ok: false;
  readonly reason: string;
  readonly why: Why;
}

/** "January 31, 2027", in UTC, as the Account page says dates. */
function dayOf(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** "$2", or "$2.50". */
export function money(cents: number): string {
  return cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`;
}

/** What a discount takes off: "20%", "$2". */
export function offWords(terms: Pick<Promo.Terms, "kind" | "amount">): string {
  return terms.kind === "percent" ? `${terms.amount}%` : money(terms.amount);
}

/**
 * Why a code did nothing, in a sentence for the person. A code that
 * doesn't exist and one paused say the same, and nothing says a code's
 * limits or how often it was used.
 */
export function refusal(
  why: Why,
  o: {
    readonly at?: number | null;
    readonly terms?: Pick<Promo.Terms, "kind" | "amount">;
    readonly pack?: Pack;
  } = {},
): Refused {
  const reason = ((): string => {
    switch (why) {
      case "unknown":
        return "That code isn't valid. Check how it's spelled and try again.";
      case "not-started":
        return o.at == null
          ? "That code isn't active yet."
          : `That code isn't active yet. It starts on ${dayOf(o.at)}.`;
      case "expired":
        // An end is exclusive: the last day it worked is the day before.
        return o.at == null
          ? "That code has expired."
          : `That code expired on ${dayOf(o.at - 1)}.`;
      case "used-up":
        return "That code has been used as many times as it can be.";
      case "already-used":
        return "You've already used this code.";
      case "work":
        return "That code isn't for work accounts.";
      case "minimum":
        return o.pack === undefined
          ? "With that code, the pack would cost less than Stripe's smallest charge, $0.50. Choose a larger pack."
          : `With that code, ${o.pack.minutes} minutes would cost less than Stripe's smallest charge, $0.50. Choose a larger pack.`;
      case "not-discount":
        return "That code gives free minutes rather than a discount. Redeem it under Have a code?";
      case "gone":
      case "error":
        return "That code couldn't be applied just now. Try again in a minute.";
      case "signin":
        return "Sign in again to use a code.";
      case "rate":
        return "You've tried a lot of codes in the last hour. Try again later.";
      case "guard":
        return "A lot of codes were tried from your network in the last hour. Try again later.";
      case "busy":
        return "That code is being applied. Give it a moment.";
      case "off":
        return o.terms === undefined
          ? "That code takes money off a pack of minutes, and buying minutes isn't open yet."
          : `That code takes ${offWords(o.terms)} off a pack of minutes, and buying minutes isn't open yet.`;
      case "work-buy":
        return "Work accounts can't buy minutes.";
      case "finishing":
        return "A checkout you began with that code is finishing. Try again in a minute.";
      case "no-pack":
        return "That pack isn't offered. Choose one of the packs shown.";
    }
  })();
  return { ok: false, reason, why };
}

export type { RedemptionRef as Ref, RedemptionVal as Val };
