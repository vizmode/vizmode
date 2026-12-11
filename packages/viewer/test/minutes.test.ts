/**
 * What the owner's player says of their voice minutes (minutes.ts): the
 * pill only while it matters, and the sheet's words as the design has
 * them (packages/site/design/upgrade/DECISIONS.md), from the server's
 * state alone.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { ViewerVoice } from "@vizmode/core";
import {
  barParts,
  hasCaptionedLine,
  leftWords,
  monthOf,
  pillLabel,
  pillName,
  pillOf,
  sheetOf,
  storiesWords,
} from "../src/minutes.ts";

const MINUTE = 860;

function voice(o: Partial<ViewerVoice> = {}): ViewerVoice {
  return {
    state: "ok",
    left: 12 * MINUTE,
    free: 12 * MINUTE,
    allowance: 15 * MINUTE,
    perMinute: MINUTE,
    refillsAt: "2027-01-01T00:00:00.000Z",
    buy: true,
    stories: 5,
    account: "https://vizmode.ai/account#minutes",
    held: 0,
    voicing: 0,
    ...o,
  };
}

void suite("the minutes pill", () => {
  void test("nothing while healthy, and nothing for a visitor's player", () => {
    assert.equal(pillOf(voice()), null);
    assert.equal(pillOf(null), null);
    assert.equal(pillOf(undefined), null);
  });

  void test("low says the whole minutes left, rounded down", () => {
    const low = voice({
      state: "low",
      left: 5 * MINUTE + 400,
      free: 5 * MINUTE + 400,
    });
    assert.equal(pillOf(low), "low");
    assert.equal(pillLabel("low", low), "5 minutes left");
    assert.equal(pillName("low", low), "Voice minutes: 5 minutes left");
    assert.equal(leftWords(voice({ left: MINUTE })), "1 minute left");
    assert.equal(leftWords(voice({ left: 100 })), "Under a minute left");
  });

  void test("out shows only while this story has lines with captions for it", () => {
    const out = voice({ state: "out", left: 0, free: 0 });
    assert.equal(pillOf(out), null);
    assert.equal(pillOf({ ...out, held: 3 }), "out");
    assert.equal(pillLabel("out", out), "Captions only");
    assert.equal(pillName("out", out), "Captions only: out of voice minutes");
  });

  void test("being voiced comes first, until the lines are voiced", () => {
    assert.equal(pillOf(voice({ voicing: 2, held: 1 })), "voicing");
    assert.equal(
      pillOf(voice({ state: "out", left: 0, voicing: 1, held: 2 })),
      "voicing",
    );
    assert.equal(pillLabel("voicing", voice()), "Voicing this story");
    assert.equal(sheetOf("voicing", voice()), null, "a status, not a button");
  });
});

void suite("the minutes sheet", () => {
  void test("out: titled for now, the month and the refill, one primary button to Account", () => {
    const s = sheetOf(
      "out",
      voice({ state: "out", left: 0, free: 0, held: 2 }),
    );
    assert.deepEqual(s, {
      title: "Captions only, for now",
      text: "Your voice minutes for December are used up, so new lines show captions. Once your free minutes refill on January 1, or once you get more, they’re voiced the next time you open or play this story.",
      primary: true,
      button: "Get more minutes",
      href: "https://vizmode.ai/account#minutes",
    });
  });

  void test("low: its own title, the figures in the text, and a secondary button", () => {
    const s = sheetOf(
      "low",
      voice({
        state: "low",
        left: 5 * MINUTE + 200,
        free: 5 * MINUTE + 200,
        stories: 2,
      }),
    );
    assert.equal(s?.title, "Your voice minutes");
    assert.equal(
      s?.text,
      "5 of your 15 free minutes are left for December, about two stories. When they run out, new lines show captions until they refill on January 1.",
    );
    assert.equal(s?.primary, false);
  });

  void test("low with bought minutes among them says the minutes as a whole", () => {
    const s = sheetOf(
      "low",
      voice({ state: "low", left: 4 * MINUTE, free: 0, stories: 2 }),
    );
    assert.equal(
      s?.text,
      "4 minutes are left, about two stories. When they run out, new lines show captions until your free minutes refill on January 1.",
    );
  });

  void test("months and stories, said", () => {
    assert.equal(monthOf("2027-01-01T00:00:00.000Z"), "December");
    assert.equal(monthOf("2027-03-01T00:00:00.000Z"), "February");
    assert.equal(storiesWords(0), "less than a story");
    assert.equal(storiesWords(1), "about one story");
    assert.equal(storiesWords(12), "about 12 stories");
  });

  void test("the sandbox's pill is for a story with a line without narration, never for one whose every line has it", () => {
    assert.equal(hasCaptionedLine([]), false);
    assert.equal(
      hasCaptionedLine([
        { lines: [{ audio: "audio/a" }, { audio: "audio/b" }] },
      ]),
      false,
    );
    assert.equal(
      hasCaptionedLine([
        { lines: [{ audio: "audio/a" }] },
        { lines: [{ audio: "audio/b" }, {}] },
      ]),
      true,
    );
  });

  void test("captions only, in a view the sandbox sent: its words, and one button to the site's section on narration", () => {
    const href = "https://vizmode.ai/mcp#narration";
    const parts = barParts({ pill: "sandbox", href });
    assert.equal(parts.label, "Captions only");
    // A name holds what the pill shows.
    assert.ok(parts.name.startsWith(parts.label));
    assert.deepEqual(parts.sheet, {
      title: "Captions only",
      text: "This version of VizMode makes no narration, so new lines play with captions. Narration recorded with the full VizMode still plays. To hear new lines narrated, add the full VizMode as a custom connector: it takes a minute.",
      primary: true,
      button: "Add narration",
      href,
    });
    // The minutes' own pill is as it was.
    const out = voice({ state: "out", left: 0, free: 0, held: 3 });
    assert.deepEqual(barParts({ pill: "out", voice: out }), {
      label: pillLabel("out", out),
      name: pillName("out", out),
      sheet: sheetOf("out", out),
    });
  });
});
