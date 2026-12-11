/**
 * A person's voice minutes, kept by their PersonDomain as a ledger:
 * minutes free each month, which refill and don't accumulate; minutes
 * bought in packs, which never expire and are spent after the free
 * ones; and an opt-in auto top-up that buys the same pack again when
 * the minutes left run low, never past a monthly ceiling the person
 * sets. There is no subscription (PLAN.md, "Paying for voices").
 *
 * Minutes are what a person reads ("42 minutes left"). Underneath they
 * are characters actually voiced, re-voicing included, exactly as
 * ElevenLabs bills them, at CHARS_PER_MINUTE characters a minute.
 *
 * Every change is an entry appended to the ledger, never one edited: a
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
  /** Auto top-up buys when fewer minutes than this are left. */
  readonly topUpBelowMinutes: number;
  /** The monthly ceiling on auto top-ups until the person sets one. */
  readonly defaultCeilingCents: number;
}

/**
 * The defaults, from the credits model (notebooks/costs.md,
 * 2026-12-08): ten minutes free a month, about three typical stories;
 * $5 for 30 minutes, $10 for 70 and $20 for 150: each above the
 * break-even of about one creator in twenty buying, with margin for
 * costs the model doesn't see, and a little less a minute the more
 * bought; auto top-up below five minutes, up
 * to $20 a month unless the person sets otherwise. Used only where a
 * Worker var is missing or unreadable; wrangler.jsonc sets them all.
 */
export const DEFAULT_PRICING: Pricing = {
  freeMinutes: 10,
  packs: [
    { id: "30", minutes: 30, cents: 500 },
    { id: "70", minutes: 70, cents: 1000 },
    { id: "150", minutes: 150, cents: 2000 },
  ],
  topUpBelowMinutes: 5,
  defaultCeilingCents: 2000,
};

/**
 * The least a pack may cost: below $5, Stripe's fixed 30 cents takes
 * more than a tenth of the price (notebooks/costs.md, C2). The deploy
 * checks refuse a cheaper pack.
 */
export const MIN_PACK_CENTS = 500;

/** The most a person may set their monthly auto top-up ceiling to. */
export const MAX_CEILING_CENTS = 50_000;

interface PricingEnv {
  readonly VIZMODE_FREE_MINUTES?: string;
  readonly VIZMODE_PACKS?: string;
  readonly VIZMODE_TOPUP_BELOW_MINUTES?: string;
  readonly VIZMODE_TOPUP_CEILING_CENTS?: string;
}

/** The pricing the Worker's vars configure, each var falling back alone. */
export function pricingOf(env: PricingEnv): Pricing {
  return {
    freeMinutes: whole(env.VIZMODE_FREE_MINUTES, DEFAULT_PRICING.freeMinutes),
    packs: packsOf(env.VIZMODE_PACKS) ?? DEFAULT_PRICING.packs,
    topUpBelowMinutes: whole(
      env.VIZMODE_TOPUP_BELOW_MINUTES,
      DEFAULT_PRICING.topUpBelowMinutes,
    ),
    defaultCeilingCents: whole(
      env.VIZMODE_TOPUP_CEILING_CENTS,
      DEFAULT_PRICING.defaultCeilingCents,
    ),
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

/** A person's billing and auto top-up, as stored (credits-sql.ts). */
interface AccountVal {
  readonly personId: string;
  /** Their Stripe customer, once a first purchase made one. */
  readonly customerId: string | null;
  /** The card saved at a purchase, for auto top-up to charge. */
  readonly paymentMethod: string | null;
  readonly autoTopUp: number;
  /** The pack auto top-up buys, by its id. */
  readonly autoPack: string | null;
  /** The most auto top-up may charge in a calendar month, in cents. */
  readonly autoCeilingCents: number | null;
  /**
   * Counts auto top-ups decided, success or failure: the charge's
   * idempotency key, so one retried after a lost answer is one charge.
   */
  readonly topUpAttempt: number;
  /** When a top-up's charge was sent and not yet answered, in ms. */
  readonly topUpStartedAt: number | null;
  /**
   * 1 while a top-up's charge Stripe answered as processing waits for
   * its webhook: no other top-up starts meanwhile, however long.
   */
  readonly topUpProcessing: number;
  /** What the person should be told of auto top-up, if anything. */
  readonly notice: Notice | null;
  readonly noticeAt: number | null;
  /** 1 while new beats are narrated as committed ("Narrate new beats"); 0 off. */
  readonly narrateNew: number;
  readonly updatedAt: number;
}

/**
 * Why auto top-up stopped or held back, for the account page:
 * `declined`, a charge failed and auto top-up was turned off;
 * `authentication`, the bank asked the person to confirm a charge they
 * weren't there for, so it was turned off; `ceiling`, this month's
 * ceiling was reached, and it buys again next month; `pack`, the pack
 * it bought is no longer offered, so it was turned off.
 */
export type Notice = "declined" | "authentication" | "ceiling" | "pack";

/** What an entry records; `promo`, minutes a promo code gave. */
export type EntryKind = "grant" | "purchase" | "spend" | "refund" | "promo";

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
  /** The Stripe PaymentIntent a purchase or refund is of. */
  readonly paymentIntent: string | null;
  /** Whether auto top-up made the purchase. */
  readonly auto: number;
  readonly note: string | null;
  /** For promo minutes, and spends from them: the code's use they came by. */
  readonly lot: string | null;
  /** For promo minutes that expire: when, in ms. */
  readonly expiresAt: number | null;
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
  readonly autoTopUp: {
    readonly on: boolean;
    /** The pack it buys; the middle one until the person picks. */
    readonly pack: string | null;
    readonly ceilingCents: number;
    /** What it charged this month, in cents. */
    readonly spentCents: number;
    /** Whether a card is saved for it, from a purchase. */
    readonly cardSaved: boolean;
    readonly belowMinutes: number;
  };
  readonly notice: Notice | null;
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
  /** `auto` is a purchase auto top-up made; `code`, minutes a code gave. */
  readonly kind: "purchase" | "auto" | "refund" | "grant" | "code";
  /** Minutes added, or taken back by a refund (negative). */
  readonly minutes: number;
  /** Paid, or given back (negative), in cents; null for a grant. */
  readonly cents: number | null;
  /** The code a line came by: free minutes, or a discounted purchase. */
  readonly code: string | null;
  /** When minutes a code gave expire (ISO), if they do. */
  readonly expiresAt: string | null;
}

/** What the person may set of auto top-up. */
export interface TopUpSetting {
  readonly on: boolean;
  readonly pack: string;
  readonly ceilingCents: number;
}

/** A change of settings: the view after it, or why it wasn't made. */
export type CreditsOutcome =
  | { readonly ok: true; readonly credits: CreditsView }
  | { readonly ok: false; readonly reason: string };

/** Characters as whole minutes, rounded down, as minutes left are said. */
export function minutesOf(chars: number): number {
  return Math.floor(Math.max(0, chars) / CHARS_PER_MINUTE);
}

/** Minutes as characters. */
export function charsOf(minutes: number): number {
  return Math.round(minutes * CHARS_PER_MINUTE);
}

export type { AccountVal as Account, EntryVal as Entry, CreditsView as View };
