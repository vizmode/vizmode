/**
 * What the Account page says of voice minutes (credit-words.ts): minutes
 * rounded down so none is promised that isn't there, packs as minutes
 * for a price, when buying is offered and when it is never mentioned,
 * what low and out say, the account menu's reminder, a whole-dollar
 * limit, and the history's lines.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { CreditsView, HistoryItem } from "../src/contract/billing.ts";
import type { AppliedCode } from "../src/credit-words.ts";
import {
  appliedWords,
  boughtWords,
  creditsMenu,
  freeHint,
  menuMinutes,
  expiringWords,
  keptTitle,
  priceWith,
  showsKept,
  redeemedWords,
  ceilingCents,
  charsLeft,
  freeFraction,
  freeMinutes,
  historyWords,
  leftWords,
  lostWords,
  minutesIn,
  minutesLost,
  money,
  narrateNewHint,
  narrateNewMenuHint,
  offersBuying,
  outOfMinutes,
  outWords,
  packWords,
  sectionTitle,
  showsMinutes,
  usageWords,
} from "../src/credit-words.ts";

function credits(o: Partial<CreditsView> = {}): CreditsView {
  return {
    charsPerMinute: 860,
    month: "2026-12",
    refillsAt: "2027-01-01T00:00:00.000Z",
    free: { allowance: 8_600, used: 0, left: 8_600 },
    bought: 0,
    expiring: [],
    held: 0,
    state: "ok",
    stories: 4,
    narrateNew: true,
    billing: true,
    canBuy: true,
    packs: [
      { id: "35", minutes: 35, cents: 500 },
      { id: "75", minutes: 75, cents: 1000 },
      { id: "160", minutes: 160, cents: 2000 },
    ],
    autoTopUp: {
      on: false,
      pack: "75",
      ceilingCents: 2000,
      spentCents: 0,
      cardSaved: false,
      belowMinutes: 5,
    },
    notice: null,
    history: [],
    usage: { stories: 0, exports: 0, publications: 0 },
    ...o,
  };
}

void suite("minutes, said", () => {
  void test("rounded down, never promising a minute that isn't there", () => {
    assert.equal(minutesIn(859, 860), 0);
    assert.equal(minutesIn(860, 860), 1);
    assert.equal(minutesIn(64_499, 860), 74);
    assert.equal(minutesIn(-5, 860), 0);
    assert.equal(leftWords(0, 860), "none");
    assert.equal(leftWords(100, 860), "under a minute");
    assert.equal(leftWords(860, 860), "1 minute");
    assert.equal(leftWords(3_440, 860), "4 minutes");
  });

  void test("the month's free minutes, whole, and how much is used", () => {
    const c = credits({ free: { allowance: 8_600, used: 5_160, left: 3_440 } });
    assert.deepEqual(freeMinutes(c), { allowance: 10, left: 4 });
    assert.equal(freeFraction(c), 0.6);
    assert.equal(
      freeFraction(credits({ free: { allowance: 0, used: 0, left: 0 } })),
      0,
    );
  });

  void test("packs are minutes for a price, never a rate", () => {
    assert.equal(money(500), "$5");
    assert.equal(money(1000), "$10");
    assert.equal(money(250), "$2.50");
    assert.equal(money(-1000), "−$10");
    assert.equal(
      packWords({ id: "75", minutes: 75, cents: 1000 }),
      "75 minutes for $10",
    );
    for (const p of credits().packs) {
      assert.doesNotMatch(packWords(p), /per|markup|\/min/i);
    }
  });
});

void suite("when buying is offered", () => {
  void test("open, to a person: offered, titled Voice minutes", () => {
    const c = credits();
    assert.equal(offersBuying(c), true);
    assert.equal(sectionTitle(c), "Voice minutes");
  });

  void test("off: never a word of buying, titled Usage", () => {
    const off = credits({ billing: false, canBuy: false });
    assert.equal(offersBuying(off), false);
    assert.equal(showsMinutes(off), false);
    assert.equal(sectionTitle(off), "Usage");
    assert.doesNotMatch(outWords(off), /buy/i);
  });

  void test("a work account buys nothing, but minutes given still show", () => {
    assert.equal(offersBuying(credits(), false), false);
    assert.equal(sectionTitle(credits(), false), "Usage");
    const given = credits({
      canBuy: false,
      bought: 8_600,
      history: [
        {
          at: "2026-12-01T00:00:00.000Z",
          kind: "grant",
          minutes: 10,
          cents: null,
          code: null,
          expiresAt: null,
        },
      ],
    });
    assert.equal(sectionTitle(given, false), "Voice minutes");
  });
});

void suite("out of minutes", () => {
  void test("free and bought both spent, or held by what is being voiced", () => {
    assert.equal(
      outOfMinutes(
        credits({ free: { allowance: 8_600, used: 8_600, left: 0 } }),
      ),
      true,
    );
    assert.equal(
      outOfMinutes(
        credits({
          free: { allowance: 8_600, used: 8_600, left: 0 },
          bought: 860,
        }),
      ),
      false,
    );
    assert.equal(
      outOfMinutes(
        credits({
          free: { allowance: 8_600, used: 8_000, left: 600 },
          held: 600,
        }),
      ),
      true,
    );
    assert.equal(charsLeft(credits({ bought: 1_000 })), 9_600);
  });

  void test("says captions until the refill, calmly, and buying where it can", () => {
    const c = credits();
    assert.equal(
      outWords(c),
      "Until your free minutes refill or you buy minutes, new lines show captions. You can narrate them later from their story’s captions button.",
    );
    assert.equal(
      outWords(c, false),
      "Until your free minutes refill, new lines show captions. You can narrate them later from their story’s captions button.",
    );
    // No free minutes at all: no refill to wait for.
    assert.equal(
      outWords(credits({ free: { allowance: 0, used: 0, left: 0 } })),
      "Until you buy minutes, new lines show captions. You can narrate them later from their story’s captions button.",
    );
  });
});

void suite("low, bought, and the account menu", () => {
  void test("low: about how many stories, then the refill", () => {
    assert.equal(freeHint(credits()), "Refills on January 1.");
    const low = credits({
      state: "low",
      stories: 2,
      free: { allowance: 12_900, used: 8_600, left: 4_300 },
    });
    assert.equal(
      freeHint(low),
      "About two stories’ worth. Refills on January 1.",
    );
    assert.equal(
      freeHint({ ...low, stories: 1 }),
      "About one story’s worth. Refills on January 1.",
    );
    assert.equal(
      freeHint({ ...low, stories: 0 }),
      "Less than a story’s worth. Refills on January 1.",
    );
  });

  void test("bought minutes arrived: here, and how the captioned lines get their voice", () => {
    assert.equal(
      boughtWords(70),
      "Thank you. Your 70 minutes are here. New beats are narrated again, and lines that showed captions can be narrated from their story’s captions button.",
    );
    assert.match(boughtWords(null), /^Thank you\. Your minutes are here\. /);
    // With "Narrate new beats" off, nothing is said of new beats.
    assert.equal(
      boughtWords(70, false),
      "Thank you. Your 70 minutes are here. Lines that showed captions can be narrated from their story’s captions button.",
    );
  });

  void test('"Narrate new beats" says what it means as it stands', () => {
    assert.equal(
      narrateNewHint(true),
      "New beats are narrated as they’re made, from your voice minutes.",
    );
    assert.equal(
      narrateNewHint(false),
      "New beats show captions and use no minutes. Narrate a story from its captions button.",
    );
    assert.equal(narrateNewMenuHint(true), "Uses voice minutes");
    assert.equal(narrateNewMenuHint(false), "New beats show captions");
  });

  void test("the menu's reminder only while low or out", () => {
    const at = Date.UTC(2027, 0, 1);
    const m = {
      state: "ok" as const,
      left: 20_000,
      free: 20_000,
      allowance: 12_900,
      refillsAt: at,
      buy: true,
      stories: 9,
    };
    assert.equal(menuMinutes(undefined), null);
    assert.equal(menuMinutes(m), null);
    assert.deepEqual(menuMinutes({ ...m, state: "low", left: 4_300 }), {
      state: "low",
      hint: "5 minutes left",
    });
    assert.deepEqual(menuMinutes({ ...m, state: "low", left: 100 }), {
      state: "low",
      hint: "Under a minute left",
    });
    assert.deepEqual(menuMinutes({ ...m, state: "out", left: 0 }), {
      state: "out",
      hint: "None left until January 1",
    });
    assert.deepEqual(
      menuMinutes({ ...m, state: "out", left: 0, allowance: 0 }),
      { state: "out", hint: "None left" },
    );
    assert.deepEqual(
      creditsMenu(
        credits({
          state: "out",
          free: { allowance: 8_600, used: 8_600, left: 0 },
        }),
      ),
      { state: "out", hint: "None left until January 1" },
    );
    assert.equal(creditsMenu(credits()), null);
  });

  void test("a limit is whole dollars", () => {
    assert.equal(ceilingCents("20"), 2000);
    assert.equal(ceilingCents(" $35 "), 3500);
    assert.ok(Number.isNaN(ceilingCents("20.50")));
    assert.ok(Number.isNaN(ceilingCents("")));
    assert.ok(Number.isNaN(ceilingCents("lots")));
  });
});

void suite("the history and the month's work", () => {
  const at = "2026-12-08T15:00:00.000Z";
  /** A history line of a kind, with no code. */
  const h = (
    kind: HistoryItem["kind"],
    minutes: number,
    cents: number | null,
  ): HistoryItem => ({ at, kind, minutes, cents, code: null, expiresAt: null });

  void test("each kind of line", () => {
    assert.deepEqual(historyWords(h("purchase", 75, 1000)), {
      what: "Bought",
      when: "December 8, 2026",
      minutes: "75 minutes",
      amount: "$10",
    });
    assert.equal(historyWords(h("auto", 75, 1000)).what, "Auto top-up");
    assert.deepEqual(historyWords(h("refund", -75, -1000)), {
      what: "Refunded",
      when: "December 8, 2026",
      minutes: "−75 minutes",
      amount: "−$10",
    });
    assert.equal(historyWords(h("grant", 1, null)).amount, null);
    assert.equal(historyWords(h("grant", 1, null)).minutes, "1 minute");
  });

  void test("the month's other work, where there was any", () => {
    assert.equal(usageWords(credits()), null);
    assert.equal(
      usageWords(
        credits({ usage: { stories: 3, exports: 1, publications: 0 } }),
      ),
      "This month: 3 stories begun · 1 page exported.",
    );
  });

  void test("a code's line names it; a purchase with a discount names its code", () => {
    assert.deepEqual(
      historyWords({
        ...h("code", 180, null),
        code: "TEACHER",
        expiresAt: "2027-01-07T15:00:00.000Z",
      }),
      {
        what: "Code TEACHER",
        when: "December 8, 2026",
        minutes: "180 minutes",
        amount: null,
      },
    );
    assert.equal(
      historyWords({ ...h("purchase", 75, 800), code: "SPRING" }).what,
      "Bought with SPRING",
    );
  });
});

void suite("promo codes", () => {
  const at = "2026-12-08T15:00:00.000Z";
  const discount: AppliedCode = {
    ok: true,
    kind: "discount",
    code: "SPRING",
    percent: 20,
    offCents: null,
    prices: [
      { pack: "35", cents: 400 },
      { pack: "75", cents: 800 },
      { pack: "160", cents: null },
    ],
  };
  const pack = (id: string, cents: number) => ({
    id,
    minutes: Number(id),
    cents,
  });

  void test("a discount says what it takes off, and each pack's price with it, where it applies", () => {
    assert.equal(appliedWords(discount), "SPRING: 20% off one pack.");
    assert.equal(
      appliedWords({ ...discount, percent: null, offCents: 250 }),
      "SPRING: $2.50 off one pack.",
    );
    assert.equal(priceWith(discount, pack("75", 1000)), 800);
    assert.equal(priceWith(discount, pack("160", 2000)), null);
    assert.equal(priceWith(null, pack("75", 1000)), null);
  });

  void test("what a code did, said once it did it", () => {
    assert.equal(
      redeemedWords({
        ok: true,
        kind: "minutes",
        code: "TEACHER",
        minutes: 180,
        expiresAt: null,
        credits: credits(),
      }),
      "Added 180 minutes. They never expire.",
    );
    assert.equal(
      redeemedWords({
        ok: true,
        kind: "minutes",
        code: "TEACHER",
        minutes: 1,
        expiresAt: "2027-01-07T15:00:00.000Z",
        credits: credits(),
      }),
      "Added 1 minute. They expire on January 7, 2027.",
    );
    assert.equal(
      redeemedWords(discount),
      "20% off one pack. Choose a pack to use it.",
    );
    assert.equal(
      redeemedWords({ ok: false, reason: "That code isn't valid." }),
      "That code isn't valid.",
    );
  });

  void test("minutes a code gave that expire are counted, and their soonest expiry said", () => {
    const c = credits({
      free: { allowance: 8_600, used: 8_600, left: 0 },
      expiring: [
        { chars: 8_600, expiresAt: "2027-01-07T00:00:00.000Z" },
        { chars: 4_300, expiresAt: "2027-02-07T00:00:00.000Z" },
      ],
    });
    assert.equal(charsLeft(c), 12_900);
    assert.equal(outOfMinutes(c), false);
    assert.deepEqual(expiringWords(c), {
      minutes: 15,
      hint: "10 minutes expire on January 7, 2027. Used before bought minutes.",
    });
    assert.equal(
      expiringWords(c, false)?.hint,
      "10 minutes expire on January 7, 2027.",
    );
    assert.equal(expiringWords(credits()), null);
    assert.equal(showsMinutes(c, false), true);
    // Nothing bought, and none offered: no "0 minutes" bought beside them.
    assert.equal(showsKept(c, false), false);
    assert.equal(showsKept(c, true), true);
    assert.equal(showsKept(credits({ bought: 860 }), false), true);
  });

  void test("minutes that never expire are titled by where they came from", () => {
    const line = (
      kind: HistoryItem["kind"],
      code: string | null,
    ): HistoryItem => ({
      at,
      kind,
      minutes: 35,
      cents: kind === "purchase" ? 500 : null,
      code,
      expiresAt: null,
    });
    assert.equal(keptTitle(credits()), "Bought");
    assert.equal(
      keptTitle(credits({ history: [line("code", "TEACHER")] })),
      "Given",
    );
    assert.equal(
      keptTitle(
        credits({
          history: [line("code", "TEACHER"), line("purchase", null)],
        }),
      ),
      "Bought and given",
    );
  });
});

void suite("deleting an account with minutes left", () => {
  void test("says the minutes bought or given are lost and not refunded, only when there are any", () => {
    assert.equal(minutesLost(null), 0, "no billing to ask");
    assert.equal(minutesLost(credits()), 0);
    assert.equal(minutesLost(credits({ bought: 859 })), 0, "under a minute");
    assert.equal(minutesLost(credits({ bought: 70 * 860 + 100 })), 70);
    // Minutes codes gave that expire count while they haven't, beside
    // the bought pot, which holds purchases, grants and codes' lasting ones.
    const now = Date.parse("2026-12-10T12:00:00Z");
    assert.equal(
      minutesLost(
        credits({
          bought: 10 * 860,
          expiring: [
            { chars: 20 * 860, expiresAt: "2026-12-31T00:00:00.000Z" },
            { chars: 5 * 860 + 500, expiresAt: "2027-01-15T00:00:00.000Z" },
            { chars: 99 * 860, expiresAt: "2026-12-01T00:00:00.000Z" },
          ],
        }),
        now,
      ),
      35,
    );
    assert.equal(
      minutesLost(
        credits({
          expiring: [{ chars: 3 * 860, expiresAt: "2027-01-01T00:00:00.000Z" }],
        }),
        now,
      ),
      3,
      "code minutes alone",
    );
    // The month's free minutes are nobody's to lose.
    assert.equal(
      minutesLost(
        credits({ free: { allowance: 8_600, used: 0, left: 8_600 } }),
      ),
      0,
    );
    assert.equal(
      lostWords(70),
      "You have 70 minutes you bought (or were given); deleting your account loses them, and they aren't refunded.",
    );
    assert.equal(
      lostWords(1),
      "You have 1 minute you bought (or were given); deleting your account loses them, and they aren't refunded.",
    );
  });

  void test("the dialog and the page both ask for the person's word", () => {
    const island = fs.readFileSync(
      new URL("../src/islands/DeleteAccount.tsx", import.meta.url),
      "utf8",
    );
    assert.match(island, /\(minutes === 0 \|\| lost\)/);
    const page = fs.readFileSync(
      new URL("../src/pages/account.astro", import.meta.url),
      "utf8",
    );
    assert.match(
      page,
      /lost > 0 && text\(LOST_FIELD\.name\) !== LOST_FIELD\.value/,
    );
  });

  void test("the terms say bought minutes aren't refunded when an account is deleted, and are dated", () => {
    const terms = fs.readFileSync(
      new URL("../src/pages/terms.astro", import.meta.url),
      "utf8",
    );
    assert.match(
      terms.replace(/\s+/g, " "),
      /Voice minutes you bought, or were given, are lost when you delete your account, and aren't refunded\./,
    );
    const updated = /const UPDATED = "([^"]+)";/.exec(terms)?.[1] ?? "";
    assert.ok(Date.parse(updated) >= Date.parse("December 8, 2026"), updated);
  });
});
