import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { suite, test } from "node:test";
import { ANSWERS, measure, wanted } from "./species-coverage.ts";
import type { Measured } from "./species-coverage.ts";
import { UNSEEN_HELD_OUT } from "./unseen-held-out.ts";
import type { UnseenQuestion } from "./unseen-questions.ts";
import { UNSEEN } from "./unseen-questions.ts";

/**
 * Looked at as examples of a wrong answer before any were held out, so
 * they couldn't be.
 */
const LOOKED_AT = [
  "Where does my food go after I eat it?",
  "How does a baby grow in mommy's tummy?",
  "How does a cell make a protein from DNA?",
  "How does the HPA axis respond to stress?",
  "How does nondisjunction cause Down syndrome?",
  "Why do divers get the bends?",
];

const ASKERS = ["child", "school", "student", "patient", "outdoors", "curious"];

void suite("what people ask who haven't seen the library", () => {
  // How many have each answer, and the sum of how often they are asked.
  const counts = (measured: readonly Measured<UnseenQuestion>[]) =>
    ANSWERS.map((a) => {
      const of = measured.filter((m) => m.answer === a);
      return [of.length, of.reduce((sum, m) => sum + m.question.common, 0)];
    });

  // As they stand, in ANSWERS's order, so a change that moves one says so
  // here and in the notebook's table (assets.md, "What people ask, by
  // someone who hadn't seen the library").
  void test("answers them as the notebook's table says", async () => {
    const measured = await measure(UNSEEN);
    assert.deepEqual(counts(measured), [
      [49, 128],
      [7, 20],
      [7, 17],
      [30, 70],
      [87, 211],
    ]);
    assert.deepEqual(
      ASKERS.map((by) => [
        by,
        ...counts(measured.filter((m) => m.question.by === by)).map(([n]) => n),
      ]),
      [
        ["child", 11, 2, 2, 8, 7],
        ["school", 15, 2, 2, 0, 11],
        ["student", 6, 1, 0, 3, 20],
        ["patient", 6, 0, 0, 1, 23],
        ["outdoors", 6, 0, 2, 13, 9],
        ["curious", 5, 2, 1, 5, 17],
      ],
    );
    // What two kinds of asker want, which heads the list of what to draw.
    assert.deepEqual(
      wanted(measured)
        .filter((w) => new Set(w.questions.map((q) => q.by)).size > 1)
        .map((w) => w.name),
      [
        "honeybee_colony",
        "pollination",
        "sleep_stages",
        "mri_scanner",
        "receptor_blocker",
        "common_earthworm +castings +burrow",
        "common_sunflower +auxin",
      ],
    );
    // Only the counts, so that the set stays unread by whoever works here.
    assert.deepEqual(counts(await measure(UNSEEN_HELD_OUT)), [
      [16, 39],
      [4, 10],
      [2, 4],
      [9, 24],
      [29, 76],
    ]);
  });

  void test("asks each once, thirty of each asker's forty in the open", () => {
    const all = [...UNSEEN, ...UNSEEN_HELD_OUT];
    assert.equal(new Set(all.map((x) => x.ask)).size, 240);
    for (const by of ASKERS) {
      assert.equal(UNSEEN.filter((x) => x.by === by).length, 30, by);
      assert.equal(UNSEEN_HELD_OUT.filter((x) => x.by === by).length, 10, by);
    }
    for (const x of UNSEEN) {
      assert.ok(x.species.length > 0, x.ask);
      for (const k of [...x.parts, ...x.shows]) {
        assert.match(k, /^[A-Za-z0-9_|=]+$/, x.ask);
      }
    }
  });

  void test("holds out by rule, not by choice", () => {
    const hash = (x: UnseenQuestion) =>
      createHash("sha256").update(x.ask).digest("hex");
    for (const by of ASKERS) {
      const of = [...UNSEEN, ...UNSEEN_HELD_OUT]
        .filter((x) => x.by === by && !LOOKED_AT.includes(x.ask))
        .sort((a, b) => (hash(a) < hash(b) ? -1 : 1));
      assert.ok(
        of.slice(0, 10).every((x) => UNSEEN_HELD_OUT.includes(x)),
        by,
      );
    }
  });
});
