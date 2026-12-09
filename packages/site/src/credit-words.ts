/**
 * The words the Account page says of a person's voice minutes (the
 * contract's CreditsView), as plain functions the page's island and the
 * tests share, with nothing of the server in them.
 *
 * Minutes are said whole and rounded down, so the page never promises a
 * minute that isn't there; a pack is said as minutes for a price, never
 * as a rate.
 */

import type {
  CreditsNotice,
  CreditsView,
  HistoryItem,
  Pack,
} from "./contract/billing.ts";

/** A whole number as people read it: "1,000". */
export function count(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** "1 minute", "12 minutes". */
export function minutesWord(n: number): string {
  return `${count(n)} ${Math.abs(n) === 1 ? "minute" : "minutes"}`;
}

/** Characters as whole minutes, rounded down; never below none. */
export function minutesIn(chars: number, perMinute: number): number {
  return perMinute > 0 ? Math.floor(Math.max(0, chars) / perMinute) : 0;
}

/**
 * Minutes left, in words: "12 minutes", "under a minute" for a little
 * left, and "none" for nothing.
 */
export function leftWords(chars: number, perMinute: number): string {
  if (chars <= 0) {
    return "none";
  }
  const m = minutesIn(chars, perMinute);
  return m === 0 ? "under a minute" : minutesWord(m);
}

/** Cents as dollars: "$10", or "$2.50" where there are cents. */
export function money(cents: number): string {
  const sign = cents < 0 ? "−" : "";
  const a = Math.abs(cents);
  return a % 100 === 0
    ? `${sign}$${count(a / 100)}`
    : `${sign}$${(a / 100).toFixed(2)}`;
}

/** A pack as it is offered: "75 minutes for $10". */
export function packWords(pack: Pack): string {
  return `${minutesWord(pack.minutes)} for ${money(pack.cents)}`;
}

/** A date as the Account page says it, in UTC: "January 1". */
export function day(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** A date with its year, for the history: "December 8, 2026". */
export function fullDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** What is left now, in characters: free and bought, less what is being voiced. */
export function charsLeft(c: CreditsView): number {
  return Math.max(0, c.free.left) + Math.max(0, c.bought) - c.held;
}

/** Whether new lines go unvoiced: nothing left of either. */
export function outOfMinutes(c: CreditsView): boolean {
  return charsLeft(c) <= 0;
}

/** The month's free minutes, whole: given, and left. */
export function freeMinutes(c: CreditsView): {
  readonly allowance: number;
  readonly left: number;
} {
  return {
    allowance: Math.round(c.free.allowance / c.charsPerMinute),
    left: minutesIn(c.free.left, c.charsPerMinute),
  };
}

/** How much of the month's free minutes is used, from 0 to 1. */
export function freeFraction(c: CreditsView): number {
  return c.free.allowance > 0
    ? Math.min(
        1,
        Math.max(0, c.free.allowance - c.free.left) / c.free.allowance,
      )
    : 0;
}

/**
 * Whether the person is offered buying: it is open to them, and the
 * page may offer it (not for a work account).
 */
export function offersBuying(c: CreditsView, paying = true): boolean {
  return paying && c.billing && c.canBuy;
}

/**
 * Whether there is anything of buying to say: it is offered, or minutes
 * were bought or given. Otherwise the section shows usage alone, titled
 * Usage, and says nothing of paying.
 */
export function showsMinutes(c: CreditsView, paying = true): boolean {
  return offersBuying(c, paying) || c.bought > 0 || c.history.length > 0;
}

/** The section's title. */
export function sectionTitle(c: CreditsView, paying = true): string {
  return showsMinutes(c, paying) ? "Voice minutes" : "Usage";
}

/**
 * What happens when the minutes are out, said where it matters: new
 * lines play with captions until the free minutes refill, or until the
 * person buys more, where they can.
 */
export function outWords(c: CreditsView, paying = true): string {
  const until = day(c.refillsAt);
  if (c.free.allowance <= 0) {
    return offersBuying(c, paying)
      ? "You're out of minutes. New lines play with captions until you buy more."
      : "You're out of minutes. New lines play with captions.";
  }
  return offersBuying(c, paying)
    ? `You're out of minutes. New lines play with captions until ${until}, when your free minutes refill, or until you buy more.`
    : `You're out of minutes. New lines play with captions until ${until}, when your free minutes refill.`;
}

/** The pack auto top-up buys, if it is offered. */
export function topUpPack(c: CreditsView): Pack | undefined {
  return c.packs.find((p) => p.id === c.autoTopUp.pack) ?? c.packs[0];
}

/** What auto top-up does, as its switch's line says it. */
export function topUpWords(c: CreditsView): string {
  const a = c.autoTopUp;
  if (!a.cardSaved) {
    return "Available after your first purchase, which saves your card with Stripe.";
  }
  const pack = topUpPack(c);
  const what =
    pack === undefined
      ? "a pack"
      : `${minutesWord(pack.minutes)} for ${money(pack.cents)}`;
  return `Buys ${what} when fewer than ${minutesWord(a.belowMinutes)} are left, up to ${money(a.ceilingCents)} a month.`;
}

/** What auto top-up charged this month, said once it charged anything. */
export function topUpSpent(c: CreditsView): string | null {
  const a = c.autoTopUp;
  return a.spentCents > 0
    ? `${money(a.spentCents)} of ${money(a.ceilingCents)} used this month.`
    : null;
}

/** What the person should know of auto top-up, in the attention tone. */
export function noticeWords(
  notice: CreditsNotice | null,
  c: CreditsView,
): string | null {
  switch (notice) {
    case null:
      return null;
    case "declined":
      return "Your card was declined, so auto top-up was turned off. Buy a pack to use another card, then turn it on again.";
    case "authentication":
      return "Your bank asked to confirm a charge while you were away, so auto top-up was turned off. Buy a pack to confirm your card, then turn it on again.";
    case "ceiling":
      return `Auto top-up reached this month's ${money(c.autoTopUp.ceilingCents)} limit. It buys again on ${day(c.refillsAt)}, or raise the limit.`;
    case "pack":
      return "The pack auto top-up bought isn't offered anymore, so it was turned off. Choose a pack and turn it on again.";
  }
}

/** A history line: what it was, its minutes, and what was paid. */
export interface HistoryWords {
  readonly what: string;
  readonly when: string;
  readonly minutes: string;
  readonly amount: string | null;
}

export function historyWords(item: HistoryItem): HistoryWords {
  const what = {
    purchase: "Bought",
    auto: "Auto top-up",
    refund: "Refunded",
    grant: "From VizMode",
  }[item.kind];
  return {
    what,
    when: fullDay(item.at),
    minutes:
      item.minutes < 0
        ? `−${minutesWord(-item.minutes)}`
        : minutesWord(item.minutes),
    amount: item.cents === null ? null : money(item.cents),
  };
}

/** The month's other work, said where there was any. */
export function usageWords(c: CreditsView): string | null {
  const u = c.usage;
  const parts = [
    u.stories > 0
      ? `${count(u.stories)} ${u.stories === 1 ? "story" : "stories"} begun`
      : null,
    u.exports > 0
      ? `${count(u.exports)} ${u.exports === 1 ? "page" : "pages"} exported`
      : null,
    u.publications > 0 ? `${count(u.publications)} sent to the gallery` : null,
  ].filter((p) => p !== null);
  return parts.length === 0 ? null : `This month: ${parts.join(" · ")}.`;
}

/** Whole dollars typed for a limit, as cents; NaN for anything else. */
export function ceilingCents(dollars: string): number {
  const t = dollars.trim().replace(/^\$/, "");
  return /^\d{1,5}$/.test(t) ? Number(t) * 100 : Number.NaN;
}
