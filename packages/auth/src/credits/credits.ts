/**
 * A person's voice minutes, kept by their PersonDomain as a ledger:
 * minutes free each month, which refill and don't accumulate; minutes
 * bought in packs, which never expire and are spent after the free
 * ones. There is no subscription, and nothing is ever bought without
 * the person there: when the minutes run low, the surfaces that show
 * them say so, and the person buys a pack if they choose (PLAN.md,
 * "Paying for voices").
 *
 * Minutes are what a person reads ("42 minutes left"). Underneath they
 * are characters actually voiced, re-voicing included, exactly as
 * ElevenLabs bills them, at CHARS_PER_MINUTE characters a minute.
 *
 * Every change is an entry appended to the ledger, never one edited,
 * each linked to the one before by its hash (credits-chain.ts): a
 * month's free grant, a purchase, a spend, a refund, the maintainer's
 * grant of minutes, or minutes a promo code gave (redemption/), which
 * never expire unless the code says they do. What is left is the sum of the
 * entries, so it is exact by construction, and the object answers one
 * request at a time, so it is exact when it is read.
 */

import type { MinutesState } from "../usage/usage.ts";

/**
 * Characters of narration in a minute: the voice speaks about 14.35 a
 * second, measured on 34 sessions (notebooks/costs.md). The unit
 * minutes are counted in, on the account page and to the model.
 */
export const CHARS_PER_MINUTE = 860;

/** A pack of minutes, offered for a price in US cents. */
export interface Pack {
  /** Stable while the pack is offered: its minutes, as "70". */
  readonly id: string;
  readonly minutes: number;
  readonly cents: number;
}

/** What the service charges and gives, as the Worker's vars set it. */
export interface Pricing {
  /** Minutes free each calendar month (UTC), per account. */
  readonly freeMinutes: number;
  /** The packs on offer, smallest first. */
  readonly packs: readonly Pack[];
}

/**
 * The defaults, from the credits model (notebooks/costs.md,
 * 2026-12-08): ten minutes free a month, about three typical stories;
 * $5 for 30 minutes, $10 for 70 and $20 for 150: each above the
 * break-even of about one creator in twenty buying, with margin for
 * costs the model doesn't see, and a little less a minute the more
 * bought. Used only where a Worker var is missing or unreadable;
 * wrangler.jsonc sets them all.
 */
export const DEFAULT_PRICING: Pricing = {
  freeMinutes: 10,
  packs: [
    { id: "30", minutes: 30, cents: 500 },
    { id: "70", minutes: 70, cents: 1000 },
    { id: "150", minutes: 150, cents: 2000 },
  ],
};

/**
 * The least a pack may cost: below $5, Stripe's fixed 30 cents takes
 * more than a tenth of the price (notebooks/costs.md, C2). The deploy
 * checks refuse a cheaper pack.
 */
export const MIN_PACK_CENTS = 500;

interface PricingEnv {
  readonly VIZMODE_FREE_MINUTES?: string;
  readonly VIZMODE_PACKS?: string;
}

/** The pricing the Worker's vars configure, each var falling back alone. */
export function pricingOf(env: PricingEnv): Pricing {
  return {
    freeMinutes: whole(env.VIZMODE_FREE_MINUTES, DEFAULT_PRICING.freeMinutes),
    packs: packsOf(env.VIZMODE_PACKS) ?? DEFAULT_PRICING.packs,
  };
}

function whole(value: string | undefined, fallback: number): number {
  if (value === undefined || !/^\d{1,9}$/.test(value.trim())) {
    return fallback;
  }
  return Number(value.trim());
}

/**
 * Packs as the var writes them, `minutes:cents` separated by commas
 * ("30:500,70:1000,150:2000"), smallest first; null if any is not one,
 * or two offer the same minutes.
 */
export function packsOf(value: string | undefined): readonly Pack[] | null {
  if (value === undefined || value.trim() === "") {
    return null;
  }
  const packs: Pack[] = [];
  for (const part of value.split(",")) {
    const m = /^\s*(\d{1,6}):(\d{1,7})\s*$/.exec(part);
    if (m === null || Number(m[1]) === 0 || Number(m[2]) === 0) {
      return null;
    }
    packs.push({ id: m[1]!, minutes: Number(m[1]), cents: Number(m[2]) });
  }
  if (new Set(packs.map((p) => p.id)).size !== packs.length) {
    return null;
  }
  return packs.sort((a, b) => a.minutes - b.minutes);
}

/** The pack offered by this id, if one is. */
export function packOf(pricing: Pricing, id: unknown): Pack | undefined {
  return pricing.packs.find((p) => p.id === id);
}

/** A person's link to Stripe and their settings, as stored (credits-sql.ts). */
interface AccountVal {
  readonly personId: string;
  /** Their Stripe customer, once a first purchase made one. */
  readonly customerId: string | null;
  /**
   * The idempotency key making their customer is asked under, random,
   * until a customer is linked; and when it was made, in ms. A retry
   * within the hour reuses it, so a lost answer is one customer.
   */
  readonly customerKey: string | null;
  readonly customerKeyAt: number | null;
  /** 1 while new beats are narrated as committed ("Narrate new beats"); 0 off. */
  readonly narrateNew: number;
  readonly updatedAt: number;
}

/**
 * What an entry records; `promo`, minutes a promo code gave; `restore`,
 * minutes a chargeback took, given back when the money came back (a
 * dispute won).
 */
export type EntryKind =
  | "grant"
  | "purchase"
  | "spend"
  | "refund"
  | "restore"
  | "promo";

/**
 * Which minutes an entry is in: the month's free ones; bought ones,
 * with those given that never expire; or `promo`, those a code gave
 * that expire, in lots, one per use of a code.
 */
export type Pot = "free" | "bought" | "promo";

/** One change to the ledger, never edited once written. */
interface EntryVal {
  readonly seq: number;
  readonly at: number;
  readonly kind: EntryKind;
  readonly pot: Pot;
  /** The calendar month it counts in, as "2026-12". */
  readonly month: string;
  /** Characters added (positive) or taken (negative). */
  readonly chars: number;
  /** What was paid (positive) or given back (negative), in cents. */
  readonly cents: number | null;
  /** The Stripe PaymentIntent a purchase, refund or restoral is of. */
  readonly paymentIntent: string | null;
  readonly note: string | null;
  /** For promo minutes, and spends from them: the code's use they came by. */
  readonly lot: string | null;
  /** For promo minutes that expire: when, in ms. */
  readonly expiresAt: number | null;
  /**
   * The hash of the entry before it, and its own (credits-chain.ts);
   * null only on an entry from before the chain, until the migration
   * that seals them has run.
   */
  readonly prevHash: string | null;
  readonly hash: string | null;
}

/** Minutes a code gave that expire, as much as is left of them. */
export interface Lot {
  readonly lot: string;
  readonly chars: number;
  readonly expiresAt: number;
}

/** The person's minutes, as the account page shows them. */
interface CreditsView {
  readonly charsPerMinute: number;
  /** This month, as "2026-12", and when its free minutes refill (ISO). */
  readonly month: string;
  readonly refillsAt: string;
  /** This month's free characters: given, spent, and left. */
  readonly free: {
    readonly allowance: number;
    readonly used: number;
    readonly left: number;
  };
  /**
   * Bought characters left, never below none, with those given that
   * never expire.
   */
  readonly bought: number;
  /**
   * Characters a promo code gave that expire, left in each lot, the
   * soonest to expire first; spent after the free minutes, before the
   * bought ones.
   */
  readonly expiring: readonly {
    readonly chars: number;
    /** ISO. */
    readonly expiresAt: string;
  }[];
  /** Characters admitted and still being voiced, a moment from now. */
  readonly held: number;
  /** Where the minutes left stand, less what is being voiced (usage.ts). */
  readonly state: MinutesState;
  /** About how many typical stories they narrate. */
  readonly stories: number;
  /** Whether new beats are narrated as committed ("Narrate new beats"). */
  readonly narrateNew: boolean;
  /** Whether buying is open: Stripe is configured. */
  readonly billing: boolean;
  /** Whether this person may buy: billing is open and theirs isn't a work account. */
  readonly canBuy: boolean;
  readonly packs: readonly Pack[];
  /** Purchases, refunds, grants and codes, the newest first, up to ten. */
  readonly history: readonly HistoryItem[];
  /** This month's other costly work. */
  readonly usage: {
    readonly stories: number;
    readonly exports: number;
    readonly publications: number;
  };
}

/** A line of the account page's history. */
export interface HistoryItem {
  readonly at: string;
  /**
   * `code`, minutes a code gave; `restored`, minutes a chargeback took,
   * given back when it closed in VizMode's favor.
   */
  readonly kind: "purchase" | "refund" | "restored" | "grant" | "code";
  /** Minutes added, or taken back by a refund (negative). */
  readonly minutes: number;
  /** Paid, or given back (negative), in cents; null for a grant. */
  readonly cents: number | null;
  /** The code a line came by: free minutes, or a discounted purchase. */
  readonly code: string | null;
  /** When minutes a code gave expire (ISO), if they do. */
  readonly expiresAt: string | null;
}

/** Characters as whole minutes, rounded down, as minutes left are said. */
export function minutesOf(chars: number): number {
  return Math.floor(Math.max(0, chars) / CHARS_PER_MINUTE);
}

/** Minutes as characters. */
export function charsOf(minutes: number): number {
  return Math.round(minutes * CHARS_PER_MINUTE);
}

export type { AccountVal as Account, EntryVal as Entry, CreditsView as View };
