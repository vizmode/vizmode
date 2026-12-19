import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { ANSWERS, measure } from "./species-coverage.ts";
import { HELD_OUT } from "./species-held-out.ts";
import { QUESTIONS } from "./species-questions.ts";

void suite("what people ask of the species", () => {
  // The counts as they stand, so a change that moves one says so here and
  // in the notebook's table (assets.md, "Measured by what people ask").
  const counts = async (asked: typeof QUESTIONS) => {
    const measured = await measure(asked);
    return ANSWERS.map((a) => [
      a,
      measured.filter((m) => m.answer === a).length,
    ]);
  };

  void test("answers them as the notebook's table says", async () => {
    assert.deepEqual(await counts(QUESTIONS), [
      ["found first", 491],
      ["found, not first", 38],
      ["drawn, not found", 22],
      ["drawn without the part or the motion", 16],
      ["not drawn", 18],
    ]);
    // Only the counts, so that the set stays unread by whoever works here.
    assert.deepEqual(await counts(HELD_OUT), [
      ["found first", 35],
      ["found, not first", 6],
      ["drawn, not found", 6],
      ["drawn without the part or the motion", 7],
      ["not drawn", 6],
    ]);
  });

  void test("asks each once, over every asker and group", () => {
    assert.equal(new Set(QUESTIONS.map((x) => x.ask)).size, QUESTIONS.length);
    assert.deepEqual([...new Set(QUESTIONS.map((x) => x.by))].sort(), [
      "biology",
      "child",
      "farmer",
      "owner",
      "school",
    ]);
    for (const x of QUESTIONS) {
      assert.ok(x.species.length > 0, x.ask);
      for (const k of [...x.parts, ...x.shows]) {
        assert.match(k, /^[A-Za-z0-9|=]+$/, x.ask);
      }
    }
    assert.ok(new Set(QUESTIONS.map((x) => x.group)).size >= 12);
  });

  void test("keeps every key an older version had", () => {
    const dir = new URL("../../scene/rigs/", import.meta.url);
    const keys = (file: string) =>
      (
        JSON.parse(fs.readFileSync(new URL(file, dir), "utf8")) as {
          parts: { key: string }[];
        }
      ).parts.map((p) => p.key);
    for (const name of fs.readdirSync(new URL("kept/", dir))) {
      const now = new Set(keys(`species/${name}.json`));
      for (const v of fs.readdirSync(new URL(`kept/${name}/`, dir))) {
        assert.deepEqual(
          keys(`kept/${name}/${v}`).filter((k) => !now.has(k)),
          [],
          `${name} ${v}`,
        );
      }
    }
  });
});
