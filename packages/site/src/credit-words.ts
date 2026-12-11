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
  CodeOutcome,
  CreditsView,
  HistoryItem,
  Pack,
  PackPrice,
} from "./contract/billing.ts";
import type { VisitorMinutes } from "./env.ts";

/** A whole number as people read it: "1,000". */
export function count(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** "1 minute", "12 minutes". */
export function minutesWord(n: number): string {
  return `${count(n)} ${Math.abs(n) === 1 ? "minute" : "minutes"}`;
}

/**
 * Every minute deleting the account loses, in whole minutes (0 with no
 * billing to ask): those bought, those the maintainer granted and the
 * never-expiring ones promo codes gave (the bought pot holds all three),
 * and the ones codes gave that expire, while they haven't. The month's
 * free minutes aren't the person's to lose.
 */
export function minutesLost(
  c: CreditsView | null,
  now: number = Date.now(),
): number {
  if (c === null) {
    return 0;
  }
  const expiring = c.expiring
    .filter((e) => Date.parse(e.expiresAt) > now)
    .reduce((sum, e) => sum + Math.max(0, e.chars), 0);
  return minutesIn(Math.max(0, c.bought) + expiring, c.charsPerMinute);
}

/** What deleting the account says of them, when there are any. */
export function lostWords(minutes: number): string {
  return `You have ${minutesWord(minutes)} you bought (or were given); deleting your account loses them, and they aren't refunded.`;
}

/** What the person ticks to say they understand. */
export const LOST_AGREED =
  "I understand these minutes are lost, and not refunded.";

/** The form's word that they did. */
export const LOST_FIELD = { name: "minutes", value: "lost" } as const;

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

/** Characters codes gave that expire, left now. */
export function expiringChars(c: CreditsView): number {
  return c.expiring.reduce((n, l) => n + Math.max(0, l.chars), 0);
}

/**
 * What is left now, in characters: free, from codes and bought, less
 * what is being voiced.
 */
export function charsLeft(c: CreditsView): number {
  return (
    Math.max(0, c.free.left) + expiringChars(c) + Math.max(0, c.bought) - c.held
  );
}

/**
 * The title over minutes that never expire: "Bought", or "Given" when
 * the history shows only minutes given (by a code or by VizMode), or
 * "Bought and given" when it shows both.
 */
export function keptTitle(c: CreditsView): string {
  const bought = c.history.some(
    (h) => h.kind === "purchase" || h.kind === "auto",
  );
  const given = c.history.some(
    (h) => (h.kind === "code" && h.expiresAt === null) || h.kind === "grant",
  );
  return given && !bought ? "Given" : given ? "Bought and given" : "Bought";
}

/**
 * Minutes codes gave that expire, as their stat says them: how many,
 * and when the soonest expire, and, beside bought minutes, that these
 * are used first; null when there are none.
 */
export function expiringWords(
  c: CreditsView,
  besideBought = true,
): { readonly minutes: number; readonly hint: string } | null {
  if (c.expiring.length === 0) {
    return null;
  }
  const first = c.expiring[0]!;
  const minutes = minutesIn(expiringChars(c), c.charsPerMinute);
  const soonest = minutesIn(first.chars, c.charsPerMinute);
  const when =
    c.expiring.length === 1
      ? `Expire on ${fullDay(first.expiresAt)}.`
      : `${minutesWord(soonest)} expire on ${fullDay(first.expiresAt)}.`;
  return {
    minutes,
    hint: besideBought ? `${when} Used before bought minutes.` : when,
  };
}

/**
 * Whether to show the minutes that never expire: where buying is
 * offered, where some are left, or where nothing else would say how
 * many minutes there are.
 */
export function showsKept(c: CreditsView, paying = true): boolean {
  return (
    offersBuying(c, paying) ||
    c.bought > 0 ||
    (c.free.allowance <= 0 && c.expiring.length === 0)
  );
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
  return (
    offersBuying(c, paying) ||
    c.bought > 0 ||
    c.expiring.length > 0 ||
    c.history.length > 0
  );
}

/** The section's title. */
export function sectionTitle(c: CreditsView, paying = true): string {
  return showsMinutes(c, paying) ? "Voice minutes" : "Usage";
}

/**
 * What happens when the minutes are out, said calmly beneath the stat
 * that already gives the refill date and an empty bar
 * (packages/site/design/upgrade/DECISIONS.md): new lines show captions
 * until the free minutes refill, or the person buys more, where they
 * can. Lines that showed captions are never voiced on their own: the
 * person narrates them when they choose, from their story's captions
 * button (notebooks/costs.md, narration on request).
 */
export function outWords(c: CreditsView, paying = true): string {
  const then = "You can narrate them later from their story’s captions button.";
  const free = c.free.allowance > 0;
  const buy = offersBuying(c, paying);
  if (free && buy) {
    return `Until your free minutes refill or you buy minutes, new lines show captions. ${then}`;
  }
  if (free) {
    return `Until your free minutes refill, new lines show captions. ${then}`;
  }
  return buy
    ? `Until you buy minutes, new lines show captions. ${then}`
    : "New lines show captions.";
}

/** "two", for a few; the figure past nine. */
function few(n: number): string {
  return (
    [
      "no",
      "one",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
      "eight",
      "nine",
    ][n] ?? count(n)
  );
}

/**
 * The free minutes stat's hint: when they refill, and while the
 * minutes are low, about how many typical stories are left first.
 */
export function freeHint(c: CreditsView): string {
  const refill = `Refills on ${day(c.refillsAt)}.`;
  if (c.state !== "low") {
    return refill;
  }
  const worth =
    c.stories <= 0
      ? "Less than a story’s worth."
      : c.stories === 1
        ? "About one story’s worth."
        : `About ${few(c.stories)} stories’ worth.`;
  return `${worth} ${refill}`;
}

/**
 * What the Account page says once minutes bought have arrived, back
 * from Checkout: that they are here, and how lines that showed captions
 * get their voice: by hand, from their story's captions button, never
 * on their own. New beats are narrated again, unless the person turned
 * "Narrate new beats" off.
 */
export function boughtWords(minutes: number | null, narrateNew = true): string {
  const here =
    minutes === null || minutes <= 0
      ? "Your minutes are here."
      : `Your ${minutesWord(minutes)} are here.`;
  return narrateNew
    ? `Thank you. ${here} New beats are narrated again, and lines that showed captions can be narrated from their story’s captions button.`
    : `Thank you. ${here} Lines that showed captions can be narrated from their story’s captions button.`;
}

/**
 * What "Narrate new beats" means as it stands, beneath it on the
 * Account page: on, new beats are narrated as they're made, from the
 * person's minutes; off, they show captions and spend nothing, and a
 * story is narrated by hand from its player.
 */
export function narrateNewHint(on: boolean): string {
  return on
    ? "New beats are narrated as they’re made, from your voice minutes."
    : "New beats show captions and use no minutes. Narrate a story from its captions button.";
}

/** The same, shorter, as the account menu's line says it. */
export function narrateNewMenuHint(on: boolean): string {
  return on ? "Uses voice minutes" : "New beats show captions";
}

/**
 * The account menu's reminder while minutes are low or out: the badge
 * on the avatar, and the Voice minutes row's line.
 */
export interface MenuMinutes {
  readonly state: "low" | "out";
  /** "5 minutes left", or "None left until January 1". */
  readonly hint: string;
}

/** Characters a minute, as vizmode-auth counts them (its credits.ts). */
const PER_MINUTE = 860;

/**
 * The account menu's reminder from where vizmode-auth says the minutes
 * stand; null while they are fine, or it didn't say.
 */
export function menuMinutes(
  m: VisitorMinutes | undefined,
  perMinute = PER_MINUTE,
): MenuMinutes | null {
  if (m === undefined || m.state === "ok") {
    return null;
  }
  if (m.state === "out") {
    return {
      state: "out",
      hint:
        m.allowance > 0
          ? `None left until ${day(new Date(m.refillsAt).toISOString())}`
          : "None left",
    };
  }
  const left = minutesIn(m.left, perMinute);
  return {
    state: "low",
    hint: left === 0 ? "Under a minute left" : `${minutesWord(left)} left`,
  };
}

/** The account menu's reminder from the Account page's minutes. */
export function creditsMenu(c: CreditsView): MenuMinutes | null {
  return menuMinutes(
    {
      state: c.state,
      left: Math.max(0, charsLeft(c)),
      free: c.free.left,
      allowance: c.free.allowance,
      refillsAt: Date.parse(c.refillsAt),
      buy: c.canBuy,
      stories: c.stories,
    },
    c.charsPerMinute,
  );
}

/** A history line: what it was, its minutes, and what was paid. */
export interface HistoryWords {
  readonly what: string;
  readonly when: string;
  readonly minutes: string;
  readonly amount: string | null;
}

export function historyWords(item: HistoryItem): HistoryWords {
  const what =
    item.kind === "code"
      ? `Code ${item.code ?? ""}`.trim()
      : item.kind === "purchase" && item.code !== null
        ? `Bought with ${item.code}`
        : {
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

/** A discount code applied at the pack choice: its name and terms. */
export type AppliedCode = Extract<CodeOutcome, { kind: "discount" }>;

/** What a discount takes off: "20%", or "$2.50". */
export function offWords(d: AppliedCode): string {
  return d.percent !== null ? `${d.percent}%` : money(d.offCents ?? 0);
}

/** The line a discount shows at the pack choice. */
export function appliedWords(d: AppliedCode): string {
  return `${d.code}: ${offWords(d)} off one pack.`;
}

/** A pack's price with the discount, if the code applies to it. */
export function priceWith(
  d: AppliedCode | null,
  pack: Pack,
): PackPrice["cents"] {
  if (d === null) {
    return null;
  }
  const cents = d.prices.find((p) => p.pack === pack.id)?.cents ?? null;
  return cents === null || cents >= pack.cents ? null : cents;
}

/** What a code typed in "Have a code?" did, said once it did it. */
export function redeemedWords(o: CodeOutcome): string {
  if (!o.ok) {
    return o.reason;
  }
  if (o.kind === "discount") {
    return `${offWords(o)} off one pack. Choose a pack to use it.`;
  }
  return o.expiresAt === null
    ? `Added ${minutesWord(o.minutes)}. They never expire.`
    : `Added ${minutesWord(o.minutes)}. They expire on ${fullDay(o.expiresAt)}.`;
}

/** Whole dollars typed for a limit, as cents; NaN for anything else. */
export function ceilingCents(dollars: string): number {
  const t = dollars.trim().replace(/^\$/, "");
  return /^\d{1,5}$/.test(t) ? Number(t) * 100 : Number.NaN;
}
