/**
 * The voice minutes and billing service the Account page uses (the
 * contract's billing.ts), by VIZMODE_STORIES as the story service is
 * (stories.ts): vizmode-mcp's SiteRpc in production, which passes it on
 * to the person's object in vizmode-auth; in development, a stand-in
 * with buying open, a purchase made and a little usage; and none where
 * the source is the viewer's alone. A call that fails becomes a
 * ServiceUnavailable. The words the page says of minutes are
 * credit-words.ts's.
 */

import type {
  BillingLink,
  BillingService,
  CreditsOutcome,
  CreditsView,
  TopUpSetting,
} from "./contract/billing.ts";
import type { Env } from "./env.ts";
import { guarded } from "./stories.ts";

const METHODS = [
  "credits",
  "buyMinutes",
  "setAutoTopUp",
  "forgetBilling",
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
 * pack's button says so), six of ten free minutes used, thirty bought
 * minutes left of a 35-minute pack, a card saved and auto top-up off,
 * which turns on and changes here for the session's life.
 */
class FixtureBilling implements BillingService {
  #auto = { on: false, pack: "75", ceilingCents: 2000 };

  credits(): Promise<CreditsView> {
    const now = new Date();
    const days = (n: number) =>
      new Date(now.getTime() - n * 86_400_000).toISOString();
    return Promise.resolve({
      charsPerMinute: PER_MINUTE,
      month: now.toISOString().slice(0, 7),
      refillsAt: nextMonth(now),
      free: { allowance: 8_600, used: 5_160, left: 3_440 },
      bought: 25_800,
      held: 0,
      billing: true,
      canBuy: true,
      packs: [
        { id: "35", minutes: 35, cents: 500 },
        { id: "75", minutes: 75, cents: 1000 },
        { id: "160", minutes: 160, cents: 2000 },
      ],
      autoTopUp: {
        ...this.#auto,
        spentCents: 0,
        cardSaved: true,
        belowMinutes: 5,
      },
      notice: null,
      history: [
        { at: days(3), kind: "purchase", minutes: 35, cents: 500 },
        { at: days(20), kind: "grant", minutes: 20, cents: null },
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

  forgetBilling(): Promise<{ readonly customer: boolean }> {
    return Promise.resolve({ customer: false });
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
