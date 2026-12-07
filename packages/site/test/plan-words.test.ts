/**
 * What the Account page says of a plan (plan-words.ts): each state's
 * words, when paying is offered and when it is never mentioned, and
 * voice in characters said as time, sensibly at tiny fractions of a
 * large allowance.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { PlanView } from "../src/contract/billing.ts";
import {
  canUpgrade,
  count,
  owing,
  planWords,
  showsPlan,
  spoken,
} from "../src/plan-words.ts";

function plan(o: Partial<PlanView> = {}): PlanView {
  return {
    tier: "free",
    status: null,
    periodEnd: null,
    cancelsAtPeriodEnd: false,
    paymentFailed: false,
    granted: false,
    billing: true,
    yearly: false,
    manageable: false,
    usage: {
      month: "2026-12",
      resetsAt: "2027-01-01T00:00:00.000Z",
      voice: { used: 0, held: 0, allowance: 1_000_000 },
      stories: 0,
      exports: 0,
      publications: 0,
    },
    ...o,
  };
}

void suite("a plan's words", () => {
  void test("free, with billing off, says nothing of paying", () => {
    const off = plan({ billing: false });
    assert.equal(showsPlan(off), false);
    assert.equal(canUpgrade(off), false);
  });

  void test("free, with billing open, offers paying", () => {
    const free = plan();
    assert.equal(showsPlan(free), true);
    assert.equal(canUpgrade(free), true);
    assert.equal(planWords(free).name, "Free");
  });

  void test("paid renews, or ends without renewing, on a date", () => {
    const end = "2027-01-07T00:00:00.000Z";
    assert.equal(
      planWords(plan({ tier: "paid", periodEnd: end, status: "active" })).line,
      "Renews on January 7, 2027.",
    );
    assert.equal(
      planWords(
        plan({ tier: "paid", periodEnd: end, cancelsAtPeriodEnd: true }),
      ).line,
      "Ends on January 7, 2027, and won't renew.",
    );
    assert.equal(canUpgrade(plan({ tier: "paid" })), false);
  });

  void test("a payment owed or failed is settled in the portal, never by paying again", () => {
    for (const p of [
      plan({ status: "past_due" }),
      plan({ status: "unpaid" }),
      plan({ status: "incomplete" }),
      plan({ paymentFailed: true }),
    ]) {
      assert.equal(canUpgrade(p), false, JSON.stringify(p.status));
      assert.equal(showsPlan(p), true);
      assert.match(planWords(p).attention ?? "", /didn't go through/);
    }
    assert.equal(owing(plan({ status: "active" })), false);
  });

  void test("given by VizMode, with nothing to pay", () => {
    const given = plan({ granted: true, tier: "paid", billing: false });
    assert.equal(showsPlan(given), true);
    assert.equal(canUpgrade(given), false);
    assert.match(planWords(given).line ?? "", /Given by VizMode/);
  });
});

void suite("voice, as time spoken", () => {
  void test("reads sensibly from none to a large allowance", () => {
    assert.equal(spoken(0), "none yet");
    assert.equal(spoken(12), "under a minute");
    assert.equal(spoken(999), "under a minute");
    assert.equal(spoken(1_000), "about 1 minute");
    assert.equal(spoken(4_812), "about 5 minutes");
    assert.equal(spoken(1_000_000), "about 17 hours");
    assert.equal(count(1_000_000), "1,000,000");
  });
});
