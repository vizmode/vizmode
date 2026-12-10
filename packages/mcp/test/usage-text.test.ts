/**
 * What the model and the person read when costly work is refused:
 * short, within a tool description's budget, saying why, until when and
 * what the user can do, and naming no subject a story could be about.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Refusal } from "@vizmode/auth/usage";
import { DESCRIPTION_BUDGET } from "@vizmode/core";
import { CATEGORY_IDS } from "@vizmode/core/categories";
import {
  exportRefused,
  publishRefused,
  publishUnvoiced,
  hourLeft,
  storyRefused,
  voiceLeft,
  voiceNote,
  voicePaused,
} from "../src/usage/usage-text.ts";

const NOW = Date.UTC(2026, 11, 10, 12);
const SITE = "https://vizmode.ai";

const refusal = (r: Partial<Refusal>): Refusal => ({
  reason: "minutes",
  kind: "voice",
  limit: 8_600,
  until: Date.UTC(2027, 0, 1),
  buy: true,
  ...r,
});

/** Every text, for each refusal it is written for. */
function all(): [string, string][] {
  const out: [string, string][] = [];
  for (const r of [
    refusal({}),
    refusal({ buy: false }),
    refusal({ limit: 1_032_000 }),
    refusal({
      reason: "rate",
      limit: 60_000,
      until: NOW + 12 * 60_000,
      buy: false,
    }),
  ]) {
    out.push([`voice ${r.reason} ${r.buy}`, voicePaused(r, SITE, NOW)]);
    out.push([
      `voice ${r.reason} ${r.buy} with the month's`,
      voicePaused(r, SITE, NOW, 123_456),
    ]);
    out.push([`unvoiced ${r.reason}`, publishUnvoiced("3 lines have", r)]);
  }
  const rate = refusal({
    reason: "rate",
    kind: "story",
    limit: 30,
    until: NOW + 120_000,
  });
  for (const budget of [
    { month: 1_000, hour: 20_000 },
    { month: 50_000, hour: 900 },
  ]) {
    out.push([`low ${budget.month}`, voiceLeft(budget) ?? ""]);
  }
  out.push(["story beat", storyRefused(rate, NOW, "scene_beat")]);
  out.push(["story copy", storyRefused(rate, NOW, "scene_new")]);
  out.push(["export", exportRefused({ ...rate, kind: "export" }, NOW)]);
  out.push([
    "publish",
    publishRefused({ ...rate, kind: "publish", limit: 10 }, NOW),
  ]);
  return out;
}

void suite("refusals, as the model and the person read them", () => {
  void test("out of minutes, the line says why, until when, and where to buy more", () => {
    assert.equal(
      voicePaused(refusal({}), SITE, NOW),
      "paused: the user is out of voice minutes (this month's free 10 minutes are used, and none bought are left), so new lines play with captions, and are voiced on their own once the free minutes refill on January 1 or more are bought at https://vizmode.ai/account#minutes. Said once while it lasts; keep building.",
    );
    assert.equal(
      voicePaused(refusal({ buy: false }), SITE, NOW),
      "paused: the user is out of voice minutes (this month's free 10 minutes are used, and none bought are left), so new lines play with captions, and are voiced on their own once the free minutes refill on January 1 or more are bought. Said once while it lasts; keep building.",
    );
    assert.equal(
      publishUnvoiced("3 lines have", refusal({})),
      "Gallery stories are always voiced, and 3 lines have no voice. You're out of voice minutes: buy minutes on your account to voice it now, or publish it after the free minutes refill on January 1.",
    );
  });

  void test("the hourly limit says its own", () => {
    assert.equal(
      voicePaused(
        refusal({ reason: "rate", until: NOW + 12 * 60_000 }),
        SITE,
        NOW,
      ),
      "paused for about 12 minutes: narration was asked for faster than VizMode's hourly limit, so new lines play with captions meanwhile, and are then voiced on their own as the story is opened or played; nothing needs sending again. Lines voiced already keep their voice. Said once while it lasts; keep building.",
    );
    assert.equal(
      storyRefused(
        refusal({
          reason: "rate",
          kind: "story",
          limit: 30,
          until: NOW + 30_000,
        }),
        NOW,
        "scene_beat",
      ),
      "scene_beat: this first beat would start a new story, and 30 were started in the last hour, VizMode's limit. Try again in about a minute, or continue an earlier story with scene_open.",
    );
  });

  void test("with little voice left, one line gives the minutes, this month's or this hour's, whichever is fewer", () => {
    assert.equal(voiceLeft({ month: 100_000, hour: 20_000 }), undefined);
    assert.equal(
      voiceLeft({ month: 2_600, hour: 20_000 }),
      "low: about 3 minutes of voice left this month; lines past it play with captions, and are voiced on their own once minutes refill or are bought. Said once; keep building.",
    );
    assert.equal(
      voiceLeft({ month: 100_000, hour: 500 }),
      "low: less than a minute of voice left under VizMode's hourly limit, which refills as the hour goes on; lines past it play with captions meanwhile, and are then voiced on their own. Said once; keep building.",
    );
    // Paused by the hour, the month's minutes are said in place of
    // the reassurance about lines voiced already.
    assert.match(
      voicePaused(
        refusal({ reason: "rate", until: NOW + 12 * 60_000 }),
        SITE,
        NOW,
        43_000,
      ),
      /nothing needs sending again\. About 50 minutes of voice left this month\. Said once while it lasts/,
    );
    // The hourly limit refills over its hour: half an hour on, half.
    assert.equal(hourLeft(0, 30 * 60_000), 30_000);
    assert.equal(hourLeft(20_000, 60 * 60_000), 60_000);
  });

  void test("the voice line is said once a pause, and once a stretch of little left", () => {
    const pause = refusal({ reason: "rate", until: NOW + 10 * 60_000 });
    const left = { month: 50_000, hour: 0, at: NOW };
    const first = voiceNote(undefined, pause, left, SITE, NOW);
    assert.match(first.text ?? "", /^paused for about 10 minutes: /);
    const again = voiceNote(first.told, pause, left, SITE, NOW + 1000);
    assert.equal(again.text, undefined, "not repeated while it lasts");
    const next = { ...pause, until: NOW + 20 * 60_000 };
    assert.match(
      voiceNote(again.told, next, left, SITE, NOW).text ?? "",
      /^paused for /,
      "a new pause is said",
    );
    const low = { month: 2_000, hour: 20_000, at: NOW };
    const l1 = voiceNote(undefined, undefined, low, SITE, NOW);
    assert.match(
      l1.text ?? "",
      /^low: about 2 minutes of voice left this month/,
    );
    const l2 = voiceNote(l1.told, undefined, low, SITE, NOW);
    assert.equal(l2.text, undefined);
    const plenty = { month: 100_000, hour: 20_000, at: NOW };
    const l3 = voiceNote(l2.told, undefined, plenty, SITE, NOW);
    assert.deepEqual(l3, { text: undefined, told: undefined });
    assert.match(
      voiceNote(l3.told, undefined, low, SITE, NOW).text ?? "",
      /^low: /,
      "low again is said again",
    );
  });

  void test("every text is short, within a description's budget, and names no subject", () => {
    for (const [what, text] of all()) {
      assert.ok(text.length <= DESCRIPTION_BUDGET, `${what}: ${text.length}`);
      assert.ok(text.length <= 320, `${what} is ${text.length} characters`);
      for (const id of CATEGORY_IDS) {
        assert.doesNotMatch(
          text,
          new RegExp(`\\b${id}\\b`, "i"),
          `${what} names ${id}`,
        );
      }
    }
  });
});
