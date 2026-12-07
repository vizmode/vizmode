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
  storyRefused,
  voicePaused,
} from "../src/usage/usage-text.ts";

const NOW = Date.UTC(2026, 11, 10, 12);
const SITE = "https://vizmode.ai";

const refusal = (r: Partial<Refusal>): Refusal => ({
  reason: "allowance",
  kind: "voice",
  plan: "free",
  limit: 8_600,
  until: Date.UTC(2027, 0, 1),
  upgrade: true,
  ...r,
});

/** Every text, for each refusal it is written for. */
function all(): [string, string][] {
  const out: [string, string][] = [];
  for (const r of [
    refusal({}),
    refusal({ upgrade: false }),
    refusal({
      reason: "ceiling",
      plan: "paid",
      limit: 150_000,
      upgrade: false,
    }),
    refusal({
      reason: "rate",
      limit: 24_000,
      until: NOW + 12 * 60_000,
      upgrade: false,
    }),
  ]) {
    out.push([`voice ${r.reason} ${r.upgrade}`, voicePaused(r, SITE, NOW)]);
    out.push([`unvoiced ${r.reason}`, publishUnvoiced("3 lines have", r)]);
  }
  const rate = refusal({
    reason: "rate",
    kind: "story",
    limit: 30,
    until: NOW + 120_000,
  });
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
  void test("the free allowance's line says why, until when, and where to upgrade", () => {
    assert.equal(
      voicePaused(refusal({}), SITE, NOW),
      "paused: this month's free voice (8,600 characters) is used, so new lines play with captions until January 1. Lines voiced already keep their voice. Tell the user once; they can upgrade at https://vizmode.ai/account for more voice.",
    );
    assert.equal(
      voicePaused(refusal({ upgrade: false }), SITE, NOW),
      "paused: this month's free voice (8,600 characters) is used, so new lines play with captions until January 1. Lines voiced already keep their voice. Tell the user once, and keep building.",
    );
  });

  void test("the ceiling and the hourly limit say theirs", () => {
    assert.equal(
      voicePaused(
        refusal({
          reason: "ceiling",
          plan: "paid",
          limit: 150_000,
          upgrade: false,
        }),
        SITE,
        NOW,
      ),
      "paused: this month's fair-use voice (150,000 characters) is used, so new lines play with captions until January 1. Lines voiced already keep their voice. Tell the user once; they can write to vizmodeai@gmail.com if they need more.",
    );
    assert.equal(
      voicePaused(
        refusal({ reason: "rate", until: NOW + 12 * 60_000 }),
        SITE,
        NOW,
      ),
      "paused for about 12 minutes: narration was asked for faster than VizMode's hourly limit, so new lines play with captions meanwhile. Lines voiced already keep their voice. Tell the user once, and keep building.",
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
