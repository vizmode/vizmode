/**
 * A promo code: words a person types on their Account page for free
 * voice minutes, or for a discount on one pack of minutes. The
 * maintainer makes each in production (`review promo create`); the
 * repository holds only the capability, never a code.
 *
 * Each code is one PromoDomain, named by its normalized form (codeKey),
 * which keeps its definition and every use of it: reserved, committed,
 * or released. It answers one request at a time, so its count of uses
 * is exact, and concurrent redemptions can't pass its limit. A person's
 * own uses are also recorded in their PersonDomain (redemption/), whose
 * ledger shows the minutes a code gave. notebooks/costs.md, "Promo
 * codes", has the protocol between the two objects.
 *
 * What a person is told never says a code's limits or counts, and a
 * code that doesn't exist reads exactly as one the maintainer paused,
 * so codes can't be probed for.
 */

/**
 * What a code gives: free minutes (`minutes`, its amount in minutes),
 * or a discount on one pack, as a percent off (`percent`, 1 to 99) or
 * a fixed amount off (`amount`, in cents).
 */
export type Kind = "minutes" | "percent" | "amount";

export const KINDS: readonly Kind[] = ["minutes", "percent", "amount"];

/** Whether a kind is a discount on a pack. */
export function isDiscount(kind: Kind): boolean {
  return kind === "percent" || kind === "amount";
}

interface PromoRef {
  /** The code, normalized (codeKey): its object's name. */
  readonly code: string;
}

interface PromoDef extends PromoRef {
  readonly kind: Kind;
  /** Minutes, a percent, or cents, as `kind` says. */
  readonly amount: number;
  /** How many times it may be used, by anyone, in all. */
  readonly maxUses: number;
  /** How many times one account may use it. */
  readonly maxPerAccount: number;
  /** When it may first be used, in ms; null for at once. */
  readonly startsAt: number | null;
  /** When it stops, in ms, exclusive; null for never. */
  readonly endsAt: number | null;
  /** Whether work accounts may use it. */
  readonly work: boolean;
  /** The maintainer's own note, never shown to anyone else. */
  readonly note: string | null;
  /**
   * For free minutes: how many days after redeeming them they expire;
   * null for never, as bought minutes never do.
   */
  readonly minutesExpireDays: number | null;
}

interface PromoVal extends PromoDef {
  readonly paused: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
}

/** A code's uses, counted, for the maintainer. */
export interface Counts {
  /** Held for a redemption or a checkout not yet decided. */
  readonly reserved: number;
  /** Given: minutes granted, or a discounted pack paid for. */
  readonly committed: number;
  /** Given back: a redemption that failed, a checkout that expired. */
  readonly released: number;
}

/** A code as the maintainer lists it. */
export interface Summary extends PromoVal {
  readonly uses: Counts;
}

/**
 * Why a use is asked for: `redeem`, typed in "Have a code?", which
 * grants free minutes at once, or says what a discount code takes off;
 * `checkout`, a pack's Checkout priced with a discount code.
 */
export type Purpose = "redeem" | "checkout";

export type UseState = "reserved" | "committed" | "released";

/** One use of a code, as its object keeps it. */
export interface Use {
  /** The person's object names it; unique to the use. */
  readonly useId: string;
  readonly personId: string;
  readonly purpose: Purpose;
  readonly state: UseState;
  readonly reservedAt: number;
  /** When the object asks the person's whether an undecided use was given. */
  readonly holdUntil: number;
  readonly decidedAt: number | null;
}

/** What a person's object asks of a code. */
export interface Ask extends PromoRef {
  readonly useId: string;
  readonly personId: string;
  readonly purpose: Purpose;
  /** Whether theirs is a work account. */
  readonly work: boolean;
  /** Their own uses of the code so far, as their ledger counts them. */
  readonly prior: number;
  /** For a checkout, the pack's price in cents. */
  readonly packCents: number | null;
}

/** What a code gives, as its object answers a person's. */
export interface Terms {
  readonly code: string;
  readonly kind: Kind;
  readonly amount: number;
  readonly minutesExpireDays: number | null;
}

/**
 * Why a code wasn't used: `unknown`, no such code, or one the
 * maintainer paused, which read the same; `not-started`, before its
 * start; `expired`, past its end; `used-up`, used as often as it may
 * be; `already-used`, by this account as often as one may; `work`, not
 * for work accounts; `minimum`, a discount that would take the pack
 * below Stripe's smallest charge; `not-discount`, a minutes code given
 * at checkout; `gone`, the use was given back before it was decided.
 */
export type Why =
  | "unknown"
  | "not-started"
  | "expired"
  | "used-up"
  | "already-used"
  | "work"
  | "minimum"
  | "not-discount"
  | "gone";

/**
 * A code's answer: what it gives, and whether a use was reserved for
 * it (free minutes and checkouts are; a discount code typed in "Have a
 * code?" is only checked, since nothing is bought yet), with a
 * checkout's price after the discount; or why not, with the date a
 * start or an end refers to.
 */
export type Answer =
  | {
      readonly ok: true;
      readonly reserved: boolean;
      readonly terms: Terms;
      /** For a checkout, what the pack costs with the code. */
      readonly cents: number | null;
    }
  | {
      readonly ok: false;
      readonly why: Why;
      readonly at: number | null;
    };

/** The shortest and longest code. */
export const MIN_CODE = 3;
export const MAX_CODE = 32;

/**
 * A code as its object is named: trimmed and upper-cased, of letters,
 * digits and hyphens, 3 to 32 of them; null for anything else, which
 * reads as an unknown code. Case is ignored, so `teacher` is TEACHER.
 */
export function codeKey(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const t = raw.trim();
  if (
    t.length < MIN_CODE ||
    t.length > MAX_CODE ||
    !/^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(t)
  ) {
    return null;
  }
  return t.toUpperCase();
}

/**
 * Stripe's smallest charge in US dollars, 50 cents: a discount that
 * would take a pack below it is refused, rather than charged as more.
 */
export const MIN_CHARGE_CENTS = 50;

/** What a pack costs with a discount, in whole cents, rounded up. */
export function discounted(
  terms: Pick<Terms, "kind" | "amount">,
  packCents: number,
): number {
  switch (terms.kind) {
    case "percent":
      return Math.ceil((packCents * (100 - terms.amount)) / 100);
    case "amount":
      return Math.max(0, packCents - terms.amount);
    case "minutes":
      return packCents;
  }
}

/** The most of each a code may be made with. */
export const MAX_MINUTES = 100_000;
export const MAX_AMOUNT_CENTS = 100_000;
export const MAX_USES = 1_000_000;
export const MAX_PER_ACCOUNT = 1_000;
export const MAX_EXPIRE_DAYS = 3_650;
export const MAX_NOTE = 500;

/** What the maintainer may make a code with, unchecked. */
export interface Making {
  readonly code: unknown;
  readonly kind: unknown;
  readonly amount: unknown;
  readonly maxUses: unknown;
  readonly maxPerAccount?: unknown;
  readonly startsAt?: unknown;
  readonly endsAt?: unknown;
  readonly work?: unknown;
  readonly note?: unknown;
  readonly minutesExpireDays?: unknown;
}

function whole(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value >= min &&
    value <= max
    ? value
    : null;
}

function moment(value: unknown): number | null | undefined {
  if (value === undefined || value === null) {
    return null;
  }
  return whole(value, 0, 8.64e15) ?? undefined;
}

/** A code's definition from what the maintainer sent, or what is wrong. */
export function defOf(m: Making): PromoDef | string {
  const code = codeKey(m.code);
  if (code === null) {
    return `a code is ${MIN_CODE} to ${MAX_CODE} letters, digits and single hyphens`;
  }
  if (!KINDS.includes(m.kind as Kind)) {
    return "kind: minutes, percent or amount";
  }
  const kind = m.kind as Kind;
  const max =
    kind === "minutes"
      ? MAX_MINUTES
      : kind === "percent"
        ? 99
        : MAX_AMOUNT_CENTS;
  const amount = whole(m.amount, 1, max);
  if (amount === null) {
    return kind === "minutes"
      ? `minutes: a whole number, 1 to ${MAX_MINUTES}`
      : kind === "percent"
        ? "percent: a whole number, 1 to 99 (a code for a whole pack is a minutes code)"
        : `amount off: whole cents, 1 to ${MAX_AMOUNT_CENTS}`;
  }
  const maxUses = whole(m.maxUses, 1, MAX_USES);
  if (maxUses === null) {
    return `uses: a whole number, 1 to ${MAX_USES}`;
  }
  const maxPerAccount =
    m.maxPerAccount === undefined
      ? 1
      : whole(m.maxPerAccount, 1, MAX_PER_ACCOUNT);
  if (maxPerAccount === null || maxPerAccount > maxUses) {
    return `per account: a whole number, 1 to ${MAX_PER_ACCOUNT}, and no more than its uses`;
  }
  const startsAt = moment(m.startsAt);
  const endsAt = moment(m.endsAt);
  if (startsAt === undefined || endsAt === undefined) {
    return "starts and ends: times in ms";
  }
  if (startsAt !== null && endsAt !== null && endsAt <= startsAt) {
    return "it must end after it starts";
  }
  if (m.work !== undefined && typeof m.work !== "boolean") {
    return "work: true or false";
  }
  if (m.note !== undefined && m.note !== null && typeof m.note !== "string") {
    return "note: text";
  }
  const note =
    typeof m.note === "string" && m.note.trim() !== ""
      ? m.note.trim().slice(0, MAX_NOTE)
      : null;
  let minutesExpireDays: number | null = null;
  if (m.minutesExpireDays !== undefined && m.minutesExpireDays !== null) {
    if (kind !== "minutes") {
      return "only free minutes expire";
    }
    minutesExpireDays = whole(m.minutesExpireDays, 1, MAX_EXPIRE_DAYS);
    if (minutesExpireDays === null) {
      return `minutes expire after a whole number of days, 1 to ${MAX_EXPIRE_DAYS}`;
    }
  }
  return {
    code,
    kind,
    amount,
    maxUses,
    maxPerAccount,
    startsAt,
    endsAt,
    work: m.work === true,
    note,
    minutesExpireDays,
  };
}

/** What the maintainer may change of a code once made. */
export interface Change extends PromoRef {
  readonly paused?: boolean;
  /** A new end, in ms, or null for never. */
  readonly endsAt?: number | null;
  readonly maxUses?: number;
}

export type { PromoRef as Ref, PromoDef as Def, PromoVal as Val };
