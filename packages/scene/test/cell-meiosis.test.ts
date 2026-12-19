/**
 * Meiosis (cell-meiosis.ts): one cell to four, each with half its
 * chromosomes and no two alike, beside the mitosis of the same cell.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  MEIOSIS,
  cellAnchors,
  cellBounds,
  cellBuild,
  drawCell,
} from "../src/cell.ts";
import { exchanges, gametes } from "../src/cell-meiosis.ts";
import { IN_MEIOSIS } from "../src/cell-types.ts";
import { drawnKeys } from "../src/unseen.ts";
import { drawingDigest } from "./drawing-digest.ts";

const build = (props: Record<string, unknown> = {}) =>
  cellBuild({ form: "round", division: "meiosis", ...props });
const keys = (props: Record<string, unknown> = {}): ReadonlySet<string> =>
  drawnKeys(drawCell(build(props)));
const ends = (props: Record<string, unknown>): string[] =>
  Object.values(gametes(build(props))).map((g) =>
    JSON.stringify([...g].sort((a, b) => a.pair - b.pair)),
  );

void suite("meiosis", () => {
  void test("gives four cells one of each pair, and no two alike", () => {
    for (const lineup of ["mixed", "together"]) {
      for (const chromosomes of [2, 4, 6]) {
        const made = Object.values(
          gametes(build({ lineup, organelles: { chromosomes } })),
        );
        assert.equal(made.length, 4);
        for (const g of made) {
          assert.deepEqual(
            g.map((c) => c.pair).sort(),
            Array.from({ length: chromosomes / 2 }, (_, i) => i),
            "one of each pair",
          );
        }
        const four = ends({ lineup, organelles: { chromosomes } });
        assert.equal(new Set(four).size, 4, `${lineup} ${chromosomes}`);
      }
    }
  });

  void test("mixes what it was given and loses none of it", () => {
    for (const lineup of ["mixed", "together"]) {
      const all = Object.values(gametes(build({ lineup }))).flat();
      for (const pair of [0, 1]) {
        const of = all.filter((c) => c.pair === pair);
        // Two copies from each parent, along the body and at the end.
        assert.equal(of.filter((c) => c.body === 0).length, 2);
        assert.equal(of.filter((c) => c.end === 0).length, 2);
        // One crossover: two of the four exchanged, two did not.
        assert.equal(of.filter((c) => c.body !== c.end).length, 2);
      }
    }
    const b = build();
    const swapped = [0, 1].flatMap((parent) =>
      [-1, 1].filter((s) => exchanges(b, { pair: 0, parent, s })),
    );
    assert.equal(swapped.length, 2, "one chromatid of each parent's");
  });

  void test("which way round the pairs line up changes what the cells get", () => {
    const mixed = new Set(ends({ lineup: "mixed" }));
    const shared = ends({ lineup: "together" }).filter((e) => mixed.has(e));
    assert.deepEqual(shared, []);
  });

  void test("each rest shows its phase", () => {
    const at = (divide: number) => keys({ divide });
    assert.ok(at(0).has("nucleolus") && !at(0).has("chromosomes"));
    for (const d of [1, 2, 3, 4, 5, 6, 7]) {
      assert.ok(at(d).has("maternal") && at(d).has("paternal"), `${d}`);
    }
    assert.ok(at(1).has("nuclearEnvelope"), "crossing over is in the nucleus");
    for (const d of [2, 3, 5, 6]) {
      assert.ok(at(d).has("spindle") && !at(d).has("nuclearEnvelope"), `${d}`);
    }
    assert.ok(!at(4).has("spindle") && at(7).has("nuclearEnvelope"));
    assert.ok(at(3).has("contractileRing") && at(6).has("contractileRing"));
    assert.equal(MEIOSIS.steps.length, 8);
    assert.ok("crossover" in cellAnchors(build({ divide: 1 })));
    assert.deepEqual(
      ["one", "two", "three", "four"].filter(
        (k) => !(k in cellAnchors(build({ divide: 7 }))),
      ),
      [],
    );
  });

  void test("moves without a jump, its box with it", () => {
    let was = cellBounds(build({ divide: 0 }));
    const seen = new Set<string>();
    for (let i = 1; i <= 140; i++) {
      const b = build({ divide: i / 20 });
      const now = cellBounds(b);
      now.forEach((v, k) =>
        assert.ok(Math.abs(v - was[k]!) < 0.16, `${i / 20} ${k}`),
      );
      was = now;
      if (i % 10 === 0) {
        seen.add(drawingDigest(drawCell(b)));
      }
    }
    assert.equal(seen.size, 14);
  });

  void test("is the cell of mitosis until it divides, and mitosis is untouched by it", () => {
    const plain = { organelles: { chromosomes: 4 } };
    assert.equal(
      drawingDigest(drawCell(cellBuild({ ...plain, divide: 3 }))),
      drawingDigest(
        drawCell(cellBuild({ ...plain, divide: 3, division: "mitosis" })),
      ),
    );
    // A cell with no skeleton divides in two as well.
    const bare = cellBuild({ divide: 6, organelles: { cytoskeleton: 0 } });
    assert.ok(drawnKeys(drawCell(bare)).has("nucleus"));
  });

  void test("refuses what it can't draw, and says what to do", () => {
    assert.throws(
      () => build({ organelles: { chromosomes: 5 } }),
      /come in pairs.*even number, not 5/,
    );
    assert.throws(
      () => build({ organelles: { golgi: 1 } }),
      /a cell in meiosis is drawn with its chromosomes.*leave "golgi" out, or give "division": "mitosis"/,
    );
    assert.throws(
      () => cellBuild({ form: "rod", division: "meiosis" }),
      /a round cell's mitosis and its meiosis/,
    );
    assert.throws(
      () => cellBuild({ lineup: "together" }),
      /give "division": "meiosis"/,
    );
    assert.throws(
      () => build({ divide: 8 }),
      /"divide" runs from 0 to 7 through meiosis/,
    );
    for (const k of IN_MEIOSIS) {
      assert.ok(build().has[k] > 0, k);
    }
  });
});
