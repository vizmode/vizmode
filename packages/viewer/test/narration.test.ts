/**
 * What the captions popover says of a story's narration (narration.ts):
 * for each who and state, the words and the one action, every figure
 * from the server's state.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { ViewerVoice, VoiceMinutes } from "@vizmode/core";
import type { NarrationState } from "../src/narration.ts";
import { captionsButtonName, narrationParts } from "../src/narration.ts";

const MINUTES: VoiceMinutes = {
  state: "ok",
  left: 38 * 860 + 100,
  free: 38 * 860 + 100,
  allowance: 15 * 860,
  perMinute: 860,
  refillsAt: "2027-01-01T00:00:00.000Z",
  buy: true,
  stories: 15,
  account: "https://vizmode.ai/account#minutes",
};

function voice(v: Partial<ViewerVoice> = {}): ViewerVoice {
  return {
    speaks: true,
    missing: 4,
    why: { out: 4 },
    characters: 1500,
    minutes: MINUTES,
    ...v,
  };
}

function owner(
  v: Partial<ViewerVoice> = {},
  n: Partial<NarrationState> = {},
): NarrationState {
  return {
    who: "owner",
    voice: voice(v),
    lines: 12,
    missing: 4,
    badge: true,
    site: null,
    ...n,
  };
}

void suite("the captions popover's narration", () => {
  void test("the owner, with minutes enough: Narrate this story, and what it costs of theirs", () => {
    assert.deepEqual(narrationParts(owner()), {
      state: "4 lines have no narration",
      reason: "Your voice minutes ran out when they were made.",
      action: { kind: "narrate", cost: "About 2 min of your 38" },
    });
  });

  void test("the owner, without: Get more minutes, and how many it needs", () => {
    assert.deepEqual(
      narrationParts(
        owner({ minutes: { ...MINUTES, state: "out", left: 0, free: 0 } }),
      ),
      {
        state: "4 lines have no narration",
        reason: "Your voice minutes ran out when they were made.",
        action: {
          kind: "minutes",
          href: "https://vizmode.ai/account#minutes",
          cost: "Needs about 2 min. You have none left.",
        },
      },
    );
    // One who can't buy is offered nothing.
    assert.equal(
      narrationParts(
        owner({
          minutes: { ...MINUTES, state: "out", left: 0, free: 0, buy: false },
        }),
      )?.action,
      null,
    );
  });

  void test("each reason, said of the lines or of the whole story", () => {
    const reason = (why: ViewerVoice["why"], missing = 4) =>
      narrationParts(owner({ why, missing }, { missing }))?.reason;
    assert.equal(reason({ off: 4 }), "Narration was off when they were made.");
    assert.equal(
      reason({ sandbox: 12 }, 12),
      "It was made with the captions-only version of VizMode.",
    );
    assert.equal(reason({ failed: 1 }, 1), "Its narration couldn’t be made.");
    assert.equal(
      reason({ none: 2, out: 1 }, 3),
      "They were made with no voice set up.",
    );
    // Lines from before reasons were kept: none said.
    assert.equal(reason({ unknown: 4 }), null);
    assert.equal(
      narrationParts(owner({ missing: 12, why: { out: 12 } }))?.state,
      "This story is captions-only",
    );
  });

  void test("lines in another voice, where none lacks narration: said so, and narrated by hand", () => {
    assert.deepEqual(
      narrationParts(
        owner({ missing: 0, why: {}, otherVoice: 2 }, { missing: 0 }),
      ),
      {
        state: "2 lines are in another voice",
        reason: null,
        action: { kind: "narrate", cost: "About 2 min of your 38" },
      },
    );
    // Where lines lack narration too, those are said.
    assert.equal(
      narrationParts(owner({ otherVoice: 2 }))?.state,
      "4 lines have no narration",
    );
  });

  void test("while it is narrated: its progress, and the badge stays", () => {
    assert.deepEqual(
      narrationParts(owner({ missing: 0, narrating: { done: 1, total: 4 } })),
      {
        state: "Narrating this story",
        reason: null,
        action: { kind: "progress", done: 1, total: 4, text: "1 of 4 lines" },
      },
    );
  });

  void test("no voice on this computer: said so, and nothing to press", () => {
    assert.deepEqual(
      narrationParts(
        owner({ speaks: false, why: { none: 4 } }, { missing: 4 }),
      ),
      {
        state: "4 lines have no narration",
        reason: "Narration is off on this computer.",
        action: null,
      },
    );
    // A voice and no minutes to count: the button, with no cost.
    const { minutes: _, ...local } = voice();
    assert.deepEqual(narrationParts({ ...owner(), voice: local })?.action, {
      kind: "narrate",
      cost: null,
    });
  });

  void test("the sandbox offers the story's page, never narration", () => {
    assert.deepEqual(
      narrationParts({
        who: "sandbox",
        voice: null,
        lines: 2,
        missing: 2,
        badge: true,
        site: "vizmode.ai",
      }),
      {
        state: "This story is captions-only",
        reason:
          "This version of VizMode makes no narration. Narrate this story on its page, or add the full VizMode as a custom connector.",
        action: { kind: "site", site: "vizmode.ai" },
      },
    );
  });

  void test("the sandbox speaks of narration made elsewhere only where some plays", () => {
    assert.equal(
      narrationParts({
        who: "sandbox",
        voice: null,
        lines: 4,
        missing: 1,
        badge: true,
        site: "vizmode.ai",
      })?.reason,
      "This version of VizMode makes no narration, though narration made with the full VizMode still plays. Narrate this story on its page, or add the full VizMode as a custom connector.",
    );
  });

  void test("a visitor and a narrated story have no narration section", () => {
    assert.equal(
      narrationParts({
        who: "visitor",
        voice: null,
        lines: 12,
        missing: 4,
        badge: false,
        site: null,
      }),
      null,
    );
    assert.equal(narrationParts(owner({ missing: 0, why: {} })), null);
  });

  void test("the button's name says what it holds, and why it wears the badge", () => {
    assert.equal(
      captionsButtonName(owner()),
      "Captions and narration: 4 lines have no narration",
    );
    assert.equal(
      captionsButtonName(owner({}, { badge: false })),
      "Captions and narration",
    );
    assert.equal(
      captionsButtonName({
        who: "visitor",
        voice: null,
        lines: 1,
        missing: 1,
        badge: false,
        site: null,
      }),
      "Captions",
    );
  });
});
