/**
 * The voice minutes and billing service the Account page uses (the
 * contract's billing.ts), by VIZMODE_STORIES as the story service is
 * (stories.ts): vizmode-mcp's SiteRpc in production, which passes it on
 * to the person's object in vizmode-auth; in development, a stand-in
 * with buying open, a purchase made, a little usage and two fixture
 * promo codes (WELCOME, SPRING; never real ones); and none where
 * the source is the viewer's alone. A call that fails becomes a
 * ServiceUnavailable. The words the page says of minutes are
 * credit-words.ts's.
 */

import type {
  BillingLink,
  BillingService,
  CodeOutcome,
  CreditsOutcome,
  CreditsView,
  HistoryItem,
  TopUpSetting,
} from "./contract/billing.ts";
import type { Env } from "./env.ts";
import { guarded } from "./stories.ts";

const METHODS = [
  "credits",
  "buyMinutes",
  "setAutoTopUp",
  "setNarrateNew",
  "forgetBilling",
  "redeemCode",
] as const satisfies readonly (keyof BillingService)[];

/** Characters a minute, as vizmode-auth counts them (its credits.ts). */
const PER_MINUTE = 860;

/** The first moment of next month, in UTC, as an ISO time. */
function nextMonth(now: Date): string {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  ).toISOString();
}

/**
 * Minutes as the fixtures keep them: buying open (Stripe isn't, so a
 * pack's button says so), six of ten free minutes used, twenty-five bought
 * minutes left of a 30-minute pack, a card saved and auto top-up off,
 * which turns on and changes here for the session's life, as "Narrate
 * new beats" does. Two promo
 * codes, for development only: WELCOME gives 30 minutes once, and
 * SPRING takes 20% off a pack.
 */
class FixtureBilling implements BillingService {
  #auto = { on: false, pack: "70", ceilingCents: 2000 };
  #narrateNew = true;
  #welcomed: HistoryItem | null = null;

  credits(): Promise<CreditsView> {
    const now = new Date();
    const days = (n: number) =>
      new Date(now.getTime() - n * 86_400_000).toISOString();
    return Promise.resolve({
      charsPerMinute: PER_MINUTE,
      month: now.toISOString().slice(0, 7),
      refillsAt: nextMonth(now),
      free: { allowance: 8_600, used: 5_160, left: 3_440 },
      bought: 21_500 + (this.#welcomed === null ? 0 : 30 * PER_MINUTE),
      expiring: [],
      held: 0,
      state: "ok",
      stories: 12,
      narrateNew: this.#narrateNew,
      billing: true,
      canBuy: true,
      packs: [
        { id: "30", minutes: 30, cents: 500 },
        { id: "70", minutes: 70, cents: 1000 },
        { id: "150", minutes: 150, cents: 2000 },
      ],
      autoTopUp: {
        ...this.#auto,
        spentCents: 0,
        cardSaved: true,
        belowMinutes: 5,
      },
      notice: null,
      history: [
        ...(this.#welcomed === null ? [] : [this.#welcomed]),
        {
          at: days(3),
          kind: "purchase",
          minutes: 30,
          cents: 500,
          code: null,
          expiresAt: null,
        },
        {
          at: days(20),
          kind: "grant",
          minutes: 20,
          cents: null,
          code: null,
          expiresAt: null,
        },
      ],
      usage: { stories: 3, exports: 1, publications: 0 },
    });
  }

  buyMinutes(): Promise<BillingLink> {
    return Promise.resolve({
      ok: false,
      reason: "Stripe isn't connected in development.",
    });
  }

  async setAutoTopUp(
    _personId: string,
    setting: TopUpSetting,
  ): Promise<CreditsOutcome> {
    if (!Number.isInteger(setting.ceilingCents) || setting.ceilingCents < 100) {
      return { ok: false, reason: "Set a monthly limit in whole dollars." };
    }
    this.#auto = {
      on: setting.on,
      pack: setting.pack,
      ceilingCents: setting.ceilingCents,
    };
    return { ok: true, credits: await this.credits() };
  }

  setNarrateNew(_personId: string, on: boolean): Promise<CreditsView> {
    this.#narrateNew = on;
    return this.credits();
  }

  forgetBilling(): Promise<{ readonly customer: boolean }> {
    return Promise.resolve({ customer: false });
  }

  async redeemCode(_personId: string, code: string): Promise<CodeOutcome> {
    const key = code.trim().toUpperCase();
    if (key === "WELCOME") {
      if (this.#welcomed !== null) {
        return { ok: false, reason: "You've already used this code." };
      }
      this.#welcomed = {
        at: new Date().toISOString(),
        kind: "code",
        minutes: 30,
        cents: null,
        code: "WELCOME",
        expiresAt: null,
      };
      return {
        ok: true,
        kind: "minutes",
        code: "WELCOME",
        minutes: 30,
        expiresAt: null,
        credits: await this.credits(),
      };
    }
    if (key === "SPRING") {
      return {
        ok: true,
        kind: "discount",
        code: "SPRING",
        percent: 20,
        offCents: null,
        prices: [
          { pack: "30", cents: 400 },
          { pack: "70", cents: 800 },
          { pack: "150", cents: 1600 },
        ],
      };
    }
    return {
      ok: false,
      reason: "That code isn't valid. Check how it's spelled and try again.",
    };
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
