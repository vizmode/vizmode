/**
 * The manual and guides as a host that voices nothing says them
 * (unvoiced.ts): every passage it swaps is one the manual or a guide
 * says, word for word, so a passage reworded there fails here rather
 * than going unswapped, and what is left promises no voice.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { STANDARD_COMPONENTS } from "@vizmode/scene";
import { GUIDE_PAGES, TOPICS, guidePage } from "../src/guides.ts";
import { manual } from "../src/primer.ts";
import { UNVOICED_PASSAGES, unvoicedText } from "../src/unvoiced.ts";

const texts = [
  manual(STANDARD_COMPONENTS, "computer"),
  manual(STANDARD_COMPONENTS, "developers"),
  manual(STANDARD_COMPONENTS, "developers", true),
  ...TOPICS.map((t) => guidePage(t, STANDARD_COMPONENTS)),
  ...GUIDE_PAGES.map((p) => guidePage(p, STANDARD_COMPONENTS)),
];

/** Words that promise a voice; the sound guide's notes and Tones may sound. */
const PROMISES =
  /narrated|spoken|aloud|ElevenLabs|voice minutes|\bvoiced\b|\bthe voice\b|said as|be said/i;

void suite("the unvoiced manual and guides", () => {
  void test("every passage swapped is one the manual or a guide says", () => {
    for (const [voiced] of UNVOICED_PASSAGES) {
      assert.ok(
        texts.some((t) => t.includes(voiced)),
        `not in the manual or any guide: ${voiced.slice(0, 80)}`,
      );
    }
  });

  void test("what is left promises no voice, and the voiced texts do", () => {
    assert.ok(texts.some((t) => PROMISES.test(t)));
    for (const text of texts) {
      const unvoiced = unvoicedText(text);
      const found = PROMISES.exec(unvoiced);
      assert.equal(
        found,
        null,
        `${text.slice(0, 40)}: …${unvoiced.slice(Math.max(0, (found?.index ?? 0) - 80), (found?.index ?? 0) + 40)}…`,
      );
    }
  });

  void test("the manual still opens on the scene, and keeps its captions", () => {
    const text = unvoicedText(manual(STANDARD_COMPONENTS, "developers"));
    assert.match(
      text,
      /^VizMode: explain with a live, animated scene instead of text, its narration shown as captions\./,
    );
    assert.match(text, /"one or two sentences, shown as a caption"/);
    assert.doesNotMatch(text, /voice line that says paused/);
  });
});
