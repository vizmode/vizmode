/**
 * The voice minutes and billing service vizmode.ai's account page
 * uses, beside the story service (contract.ts), over the same STORIES
 * binding: vizmode-mcp's SiteRpc implements both, and passes these
 * calls on to the person's object in vizmode-auth, which keeps their
 * minutes and alone holds Stripe's keys.
 *
 * There is no subscription. A person has minutes of narration free
 * each month, which refill and don't accumulate, and may buy packs of
 * minutes, which never expire and are spent after the free ones,
 * through Stripe's own Checkout page; no card detail ever reaches
 * VizMode. Auto top-up, off until the person turns it on, buys their
 * pack again on the card saved then when their minutes run low, never
 * past the monthly limit they set. Every method takes the signed-in
 * person, as the site names them, and nothing a client sends adds a
 * minute: only Stripe's verified payments, the maintainer, and promo
 * codes the maintainer made do.
 *
 * A promo code gives free minutes, or takes money off one pack. The
 * person types it in "Have a code?"; free minutes are theirs at once,
 * and a discount shows at the pack choice, applied when they buy. What
 * they are told never says a code's limits or how often it was used.
 */

/** A pack of minutes for a price. */
export interface Pack {
  /** Stable while the pack is offered: its minutes, as "75". */
  readonly id: string;
  readonly minutes: number;
  /** Its price in US cents. */
  readonly cents: number;
}

/**
 * Why auto top-up stopped or held back: `declined`, a charge failed,
 * so it was turned off; `authentication`, the bank wanted the person
 * to confirm a charge they weren't there for, so it was turned off;
 * `ceiling`, this month's limit was reached, and it buys again next
 * month; `pack`, the pack it bought is no longer offered, so it was
 * turned off.
 */
export type CreditsNotice = "declined" | "authentication" | "ceiling" | "pack";

/** A line of the history: a purchase, a refund, or minutes given. */
export interface HistoryItem {
  /** When, as an ISO time. */
  readonly at: string;
  /**
   * `auto` is a purchase auto top-up made; `grant`, minutes VizMode
   * gave; `code`, minutes a promo code gave.
   */
  readonly kind: "purchase" | "auto" | "refund" | "grant" | "code";
  /** Minutes added, or taken back by a refund (negative). */
  readonly minutes: number;
  /** Paid, or given back (negative), in cents; null for minutes given. */
  readonly cents: number | null;
  /** The code it came by: free minutes, or a discounted purchase. */
  readonly code: string | null;
  /** When minutes a code gave expire, as an ISO time, if they do. */
  readonly expiresAt: string | null;
}

/** The person's voice minutes, as their account shows them. */
export interface CreditsView {
  /** Characters of narration a minute, as minutes are counted. */
  readonly charsPerMinute: number;
  /** "2026-12": calendar months, in UTC. */
  readonly month: string;
  /** When the free minutes refill, as an ISO time. */
  readonly refillsAt: string;
  /** This month's free minutes, in characters: given, used and left. */
  readonly free: {
    readonly allowance: number;
    readonly used: number;
    readonly left: number;
  };
  /**
   * Bought minutes left, in characters, with minutes given that never
   * expire.
   */
  readonly bought: number;
  /**
   * Minutes promo codes gave that expire, left of each, in characters,
   * the soonest to expire first. Spent after the free minutes, before
   * bought ones.
   */
  readonly expiring: readonly {
    readonly chars: number;
    /** As an ISO time. */
    readonly expiresAt: string;
  }[];
  /** Characters admitted and still being voiced, a moment from now. */
  readonly held: number;
  /**
   * Where the minutes left stand, less what is being voiced: `low` at
   * a few stories' worth or fewer, `out` at none (vizmode-auth's
   * usage.ts).
   */
  readonly state: "ok" | "low" | "out";
  /** About how many typical stories they narrate. */
  readonly stories: number;
  /**
   * "Narrate new beats": whether new beats are narrated as they are
   * committed. Off, they show captions and spend no minutes, until the
   * person narrates a story by hand from its player.
   */
  readonly narrateNew: boolean;
  /** Whether buying is open: false until Stripe is configured. */
  readonly billing: boolean;
  /** Whether this person may buy: billing is open, and not a work account. */
  readonly canBuy: boolean;
  /** The packs on offer, smallest first. */
  readonly packs: readonly Pack[];
  readonly autoTopUp: {
    readonly on: boolean;
    /** The pack it buys, by id; the middle one until the person picks. */
    readonly pack: string | null;
    /** The most it may charge in a calendar month, in cents. */
    readonly ceilingCents: number;
    /** What it charged this month, in cents. */
    readonly spentCents: number;
    /** Whether a card is saved for it, from a purchase. */
    readonly cardSaved: boolean;
    /** It buys when fewer than this many minutes are left. */
    readonly belowMinutes: number;
  };
  readonly notice: CreditsNotice | null;
  /** Purchases, refunds and minutes given, the newest first, up to ten. */
  readonly history: readonly HistoryItem[];
  /** This month's other costly work. */
  readonly usage: {
    /** Stories started (a first beat, or a copy). */
    readonly stories: number;
    /** Pages exported afresh. */
    readonly exports: number;
    /** Stories submitted to the gallery. */
    readonly publications: number;
  };
}

/** What the person may set of auto top-up. */
export interface TopUpSetting {
  readonly on: boolean;
  /** A pack's id. */
  readonly pack: string;
  /** Whole dollars, in cents, at least the pack's price. */
  readonly ceilingCents: number;
}

/** A change of settings: the minutes after it, or why it wasn't made. */
export type CreditsOutcome =
  | { readonly ok: true; readonly credits: CreditsView }
  | { readonly ok: false; readonly reason: string };

/** A Stripe page to send the person to, or why there is none, for them. */
export type BillingLink =
  | { readonly ok: true; readonly url: string }
  | { readonly ok: false; readonly reason: string };

/** What a pack costs with a discount code; null where it can't be used. */
export interface PackPrice {
  readonly pack: string;
  readonly cents: number | null;
}

/**
 * What came of a promo code typed in "Have a code?": free minutes
 * granted, with the minutes as they now stand; a discount to apply at
 * the pack choice, with each pack's price with it; or why not, in a
 * sentence for the person.
 */
export type CodeOutcome =
  | {
      readonly ok: true;
      readonly kind: "minutes";
      /** The code, as it is named: upper case. */
      readonly code: string;
      readonly minutes: number;
      /** When they expire, as an ISO time; null for never. */
      readonly expiresAt: string | null;
      readonly credits: CreditsView;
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
  | { readonly ok: false; readonly reason: string };

export interface BillingService {
  /** The person's voice minutes, auto top-up and purchases. */
  credits(personId: string): Promise<CreditsView>;
  /**
   * A Stripe Checkout page paying once for a pack. It returns to the
   * account page with `?billing=done` or `?billing=cancelled`; the
   * minutes arrive only when Stripe's webhook says the payment
   * succeeded, a moment later, so the page should read `credits` again
   * rather than trust the query. With a discount `code`, the pack is
   * priced with it, and one of the code's uses is held for the session
   * until it is paid for or ends.
   */
  buyMinutes(
    personId: string,
    pack: string,
    code?: string | null,
    address?: string,
  ): Promise<BillingLink>;
  /**
   * A promo code the person typed: free minutes granted, or a discount
   * code's prices, or why not (CodeOutcome). `attempt` is the page's
   * own name for the try (a UUID), so one sent again after its answer
   * was lost is answered again rather than redeemed twice. `address`
   * is the request's, as the site saw it: tries that name no code are
   * limited per address, beside the person's own limit. A code with
   * buyMinutes is guarded the same way, and priced there.
   */
  redeemCode(
    personId: string,
    code: string,
    attempt: string | null,
    address: string,
  ): Promise<CodeOutcome>;
  /**
   * "Narrate new beats" on or off, for the person signed in; answers
   * their minutes as they then stand.
   */
  setNarrateNew(personId: string, on: boolean): Promise<CreditsView>;
  /** Auto top-up on or off, its pack and its monthly limit. */
  setAutoTopUp(
    personId: string,
    setting: TopUpSetting,
  ): Promise<CreditsOutcome>;
  /**
   * For deleting the account, before anything else of the person goes:
   * deletes their Stripe customer, which detaches any saved card, and
   * forgets the link. Throws if they have a customer and Stripe cannot
   * be asked, so no account is deleted with a card still chargeable.
   * Says whether there was a customer.
   */
  forgetBilling(personId: string): Promise<{ readonly customer: boolean }>;
}
