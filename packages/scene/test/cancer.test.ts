/**
 * Cancer, Chemotherapy and Immunotherapy (cancer.ts, chemotherapy.ts,
 * immunotherapy.ts), against what people get wrong: a cancer is of the
 * body's own cells and comes of several changes in one line of them; a
 * benign lump stays within its membrane; a cancer settled in the bone is
 * the one it came from; chemotherapy kills what divides, wherever it is,
 * and nothing else; immunotherapy frees the T cell and leaves the cancer
 * cell to it.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  CAME,
  Cancer,
  GROW_STEPS,
  brokenAt,
  cancerAnchors,
  cancerBuild,
  drawCancer,
  lumpCells,
  lumpSize,
  pushedAt,
  settledAt,
  throughAt,
  vesselAt,
} from "../src/cancer.ts";
import { BODY, CHANGES, boxed, colorOf, packed } from "../src/cell-pack.ts";
import {
  Chemotherapy,
  TREAT_STEPS,
  deadAt,
  drawTreat,
  drugAt,
  marrowSize,
  shedAt,
  treatAnchors,
  treatBuild,
  tumorSize,
} from "../src/chemotherapy.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import {
  FREE_STEPS,
  Immunotherapy,
  brakedAt,
  coveredAt,
  drawFree,
  freeAnchors,
  freeBuild,
  killsAt,
} from "../src/immunotherapy.ts";
import { PLAN_PARTS } from "../src/species.ts";
import { drawnKeys } from "../src/unseen.ts";

const steps = (to: number): number[] =>
  Array.from({ length: to * 10 + 1 }, (_, i) => i / 10);
const within = (els: readonly Element[], key: string): readonly Element[] =>
  els.flatMap((e) =>
    e.kind !== "group"
      ? []
      : e.key === key
        ? e.children
        : within(e.children, key),
  );
/** The fills drawn under a part, each once. */
const fills = (els: readonly Element[]): Set<string> =>
  new Set(
    els.flatMap((e) =>
      e.kind === "group"
        ? [...fills(e.children)]
        : "fill" in e && typeof e.fill === "string"
          ? [e.fill]
          : [],
    ),
  );

void suite("cells packed together", () => {
  void test("share a flat side where they touch, and are round where they don't", () => {
    const area = (l: readonly Vec[]): number =>
      Math.abs(
        l.reduce((s, [x, y], i) => {
          const [u, v] = l[(i + 1) % l.length]!;
          return s + (x * v - u * y) / 2;
        }, 0),
      );
    const alone = packed([{ at: [0, 0], r: 1 }])[0]!;
    const [a, b] = packed([
      { at: [0, 0], r: 1 },
      { at: [1.2, 0], r: 1 },
    ]);
    assert.ok(area(a!) < area(alone));
    assert.ok(Math.max(...a!.map((p) => p[0])) < 0.6 + 1e-9);
    assert.ok(Math.min(...b!.map((p) => p[0])) > 0.6 - 1e-9);
    const box = boxed(alone, [-0.5, -0.5, 0.5, 0.5]);
    assert.ok(
      box.every(([x, y]) => Math.max(Math.abs(x), Math.abs(y)) < 0.501),
    );
  });
});

void suite("how a cancer grows", () => {
  const LAST = GROW_STEPS.length - 1;
  const at = (grow: number, benign = false) => cancerBuild({ grow, benign });
  const keys = (grow: number, benign = false): ReadonlySet<string> =>
    drawnKeys(drawCancer(at(grow, benign)));

  void test("goes from a change to a lump, through the membrane, into the blood and the bone", () => {
    const first: Readonly<Record<string, number>> = {
      changes: 1,
      changedCells: 1,
      lump: 2,
      cancerCells: 4,
      signal: 4,
      newVessels: 5,
      travelingCell: 6,
      settled: 7,
    };
    for (const [key, from] of Object.entries(first)) {
      assert.ok(!keys(from - 1).has(key), `${key} before ${from}`);
      assert.ok(keys(from).has(key), `${key} at ${from}`);
    }
    assert.ok(!keys(0).has("changes"), "a healthy lining has no change");
  });

  void test("gains its changes one at a time, in one line, over the steps", () => {
    assert.equal(CAME.length, CHANGES.length);
    for (const [k, t] of CAME.entries()) {
      assert.ok(t > k && t < k + 1, `change ${k + 1} comes before ${k + 1}`);
    }
    // Each step's cells keep the marks of the ones before.
    for (let n = 1; n <= 4; n++) {
      const seen = fills(within(drawCancer(at(n)), "changes"));
      assert.deepEqual([...seen].toSorted(), CHANGES.slice(0, n).toSorted());
    }
  });

  void test("is of the body's own cells: none comes from outside, all are at first the lining's", () => {
    const cells = fills(within(drawCancer(at(0)), "epithelium"));
    assert.deepEqual([...cells], [BODY.cell]);
    assert.equal(colorOf(0), BODY.cell);
    for (const t of steps(3)) {
      assert.equal(throughAt(at(t)).length, 0, `${t}`);
      assert.equal(settledAt(at(t)).length, 0, `${t}`);
    }
  });

  void test("breaks the membrane only with the last change, and a benign lump never does", () => {
    for (const t of steps(LAST)) {
      assert.equal(brokenAt(at(t)) > 0, t > CAME[3], `${t}`);
      assert.equal(brokenAt(at(t, true)), 0, `${t}`);
      assert.equal(throughAt(at(t, true)).length, 0);
      assert.equal(settledAt(at(t, true)).length, 0);
      assert.equal(vesselAt(at(t, true)), 0);
    }
  });

  void test("lets a benign lump grow on, pushing the membrane down", () => {
    const sizes = [2, 3, 5, 7].map((t) => lumpSize(at(t, true)));
    assert.deepEqual(
      sizes,
      sizes.toSorted((a, b) => a - b),
    );
    assert.ok(sizes.at(-1)! > 1.5 * sizes[0]!);
    assert.ok(pushedAt(at(7, true)) > pushedAt(at(3, true)));
    assert.equal(pushedAt(at(7)), 0);
  });

  void test("settles in the bone as the cells it came from: their color and their marks", () => {
    const els = drawCancer(at(LAST));
    const here = fills(within(els, "cancerCells"));
    assert.deepEqual(fills(within(els, "settled")), here);
    assert.ok(here.has(BODY.cancer) && !here.has(BODY.bone));
    assert.deepEqual(
      new Set(settledAt(at(LAST)).map((c) => c.changes)),
      new Set([4]),
    );
    const a = cancerAnchors(at(LAST));
    assert.ok(a["settled"]![0] > a["cancerCells"]![0] + 3, "far from them");
  });

  void test("rests on whole counts, with no cell half parted from another", () => {
    for (const benign of [false, true]) {
      for (let t = 2; t < LAST; t++) {
        const cells = lumpCells(at(t, benign));
        for (const [i, a] of cells.entries()) {
          for (const b of cells.slice(i + 1)) {
            const d = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
            assert.ok(d > 0.28, `${t} ${benign}: ${a.k} and ${b.k}, ${d}`);
          }
        }
      }
    }
  });

  void test("has every cell in its place from one moment to the next", () => {
    const line = (t: number) => [...throughAt(at(t)), ...settledAt(at(t))];
    for (let t = 3; t < LAST - 0.02; t += 0.02) {
      const [a, b] = [line(t), line(t + 0.02)];
      for (const [i, c] of a.entries()) {
        const d = b[i]!;
        if (c.k === d.k && b.length === a.length) {
          assert.ok(
            Math.hypot(c.at[0] - d.at[0], c.at[1] - d.at[1]) < 0.2,
            `${t}: ${c.k}`,
          );
        }
      }
    }
  });
});

void suite("chemotherapy", () => {
  const LAST = TREAT_STEPS.length - 1;
  const at = (treat: number) => treatBuild({ treat });
  const keys = (treat: number): ReadonlySet<string> =>
    drawnKeys(drawTreat(at(treat)));

  void test("goes from the drug to the dividing cells dying, the hair shed, and what grows back", () => {
    assert.ok(!keys(0).has("drug") && keys(1).has("drug"));
    assert.ok(!keys(1).has("dyingCells") && keys(2).has("dyingCells"));
    assert.ok(keys(2).has("hair") && !keys(3).has("hair"));
    assert.ok(keys(LAST).has("hair") && keys(LAST).has("dividing"));
    assert.ok(!keys(LAST).has("drug"));
    assert.equal(shedAt(2), 0);
  });

  void test("brings the drug to the muscle as to the tumor, and only there does nothing die", () => {
    const drawn = (t: number, key: string) =>
      JSON.stringify(within(drawTreat(at(t)), key));
    const drug = within(drawTreat(at(1)), "drug");
    for (const place of ["tumor", "hair", "gut", "marrow", "muscle"]) {
      assert.ok(within(drug, `to_${place}`).length > 0, place);
    }
    for (const t of steps(LAST)) {
      assert.equal(drawn(t, "muscle"), drawn(0, "muscle"), `${t}`);
    }
    for (const key of ["tumor", "hairRoot", "gutLining", "marrow"]) {
      assert.notEqual(drawn(3, key), drawn(0, key), key);
    }
  });

  void test("leaves some of the tumor, and the marrow comes back where the tumor doesn't", () => {
    assert.ok(tumorSize(at(3)) < 0.75 * tumorSize(at(0)));
    assert.ok(tumorSize(at(3)) > 0);
    assert.equal(tumorSize(at(LAST)), tumorSize(at(3)));
    assert.ok(marrowSize(at(3)) < 0.5 * marrowSize(at(0)));
    assert.equal(marrowSize(at(LAST)), marrowSize(at(0)));
  });

  void test("kills no cell before the drug has come", () => {
    for (const t of steps(LAST)) {
      if (deadAt(t) > 0 && t < 2) {
        assert.equal(drugAt(t), 1, `${t}`);
      }
    }
  });
});

void suite("immunotherapy", () => {
  const LAST = FREE_STEPS.length - 1;
  const at = (free: number) => freeBuild({ free });
  const keys = (free: number): ReadonlySet<string> =>
    drawnKeys(drawFree(at(free)));

  void test("has the T cell there, knowing the cell, before any drug", () => {
    const here = keys(0);
    for (const k of ["killerTCell", "receptors", "changedPeptides", "pd1"]) {
      assert.ok(here.has(k), k);
    }
    assert.ok(!here.has("antibodies") && !here.has("pdl1"));
  });

  void test("doesn't kill while the brake is held, and does once it is covered", () => {
    assert.equal(brakedAt(1), 1);
    for (const t of steps(LAST)) {
      assert.ok(brakedAt(t) === 0 || killsAt(t) === 0, `${t}`);
      if (killsAt(t) > 0) {
        assert.equal(coveredAt(t), 1, `${t}`);
      }
    }
    assert.ok(!keys(1).has("granzymes") && !keys(2).has("granzymes"));
    assert.ok(keys(3).has("granzymes") && keys(3).has("perforin"));
    assert.ok(keys(LAST).has("pieces") && !keys(LAST).has("cancerCell"));
  });

  void test("leaves the cancer cell as it was with the drug alone", () => {
    const cell = (t: number) =>
      JSON.stringify(within(drawFree(at(t)), "cancerCell"));
    assert.equal(cell(2), cell(0));
    assert.ok(keys(LAST).has("killerTCell"), "the T cell is unharmed");
  });
});

void suite("the three of them", () => {
  const ALL = [
    [
      "Cancer",
      Cancer,
      "grow",
      GROW_STEPS.length - 1,
      cancerBuild,
      cancerAnchors,
      drawCancer,
      [{}, { benign: true }],
    ],
    [
      "Chemotherapy",
      Chemotherapy,
      "treat",
      TREAT_STEPS.length - 1,
      treatBuild,
      treatAnchors,
      drawTreat,
      [{}],
    ],
    [
      "Immunotherapy",
      Immunotherapy,
      "free",
      FREE_STEPS.length - 1,
      freeBuild,
      freeAnchors,
      drawFree,
      [{}],
    ],
  ] as const;

  void test("point to every part drawn, and say when the rest are", () => {
    for (const [name, comp, prop, last, build, anchors, draw, sets] of ALL) {
      const parts = PLAN_PARTS[name]!.map(([k]) => k);
      for (const set of sets) {
        for (const t of steps(last)) {
          const p = { [prop]: t, ...set };
          const b = build(p) as never;
          const here = drawnKeys(draw(b));
          const a = anchors(b);
          const gone = comp.absent!(
            comp.props.parse(p) as never,
            {
              theme: undefined,
            } as never,
          );
          for (const k of parts) {
            const said = `${name} ${JSON.stringify(p)}: ${k}`;
            assert.equal(here.has(k), k in a, `${said} is drawn and anchored`);
            assert.equal(
              here.has(k),
              !(k in gone),
              `${said} is drawn or absent`,
            );
          }
        }
      }
    }
  });

  void test("refuse a count past their ends, in words", () => {
    assert.throws(() => cancerBuild({ grow: 7.5 }), /from 0 to 7, not 7.5/);
    assert.throws(() => treatBuild({ treat: -1 }), /from 0 to 4, not -1/);
    assert.throws(() => freeBuild({ free: 5 }), /from 0 to 4, not 5/);
  });
});
