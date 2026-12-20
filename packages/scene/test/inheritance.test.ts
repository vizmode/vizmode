/**
 * Inheritance (inheritance.ts), against what people get wrong: the
 * square is each child's chance and not a family's share; a dominant
 * allele is one that shows, whatever its number; a carrier shows nothing;
 * a son has no second X; and a pair that doesn't part gives a child
 * three copies or one.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import {
  CROSS_STEPS,
  Inheritance,
  childrenOf,
  crossAnchors,
  crossBuild,
  drawCross,
  familyOf,
  gametesOf,
  genotypeOf,
  shownBy,
} from "../src/inheritance.ts";
import { PLAN_PARTS } from "../src/species.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = CROSS_STEPS.length - 1;
const steps = (to: number): number[] =>
  Array.from({ length: to * 20 + 1 }, (_, i) => i / 20);
const within = (els: readonly Element[], key: string): readonly Element[] =>
  els.flatMap((e) =>
    e.kind !== "group"
      ? []
      : e.key === key
        ? e.children
        : within(e.children, key),
  );
/** What a part is painted, shape by shape, from `at`: the same wherever it stands. */
const paint = (
  els: readonly Element[],
  at: readonly [number, number],
): string[] =>
  els.flatMap((e) =>
    e.kind === "group"
      ? paint(e.children, at)
      : e.kind === "path" && typeof e.d !== "string"
        ? [
            `${JSON.stringify(e.fill)} ${e.d
              .map((sub) =>
                sub.pts.map((v, i) => (v - at[i % 2]!).toFixed(6)).join(","),
              )
              .join(" ")}`,
          ]
        : [],
  );
const genotypes = (given: Record<string, unknown>): string[] => {
  const b = crossBuild(given);
  return childrenOf(b).map((c) => genotypeOf(b, c.copies));
};

void suite("inheritance", () => {
  void test("makes each child of one egg and one sperm, a copy from each parent", () => {
    const b = crossBuild({
      mother: ["A", "a"],
      father: ["B", "b"],
      dominant: ["A", "B"],
    });
    const eggs = gametesOf(b, "mother");
    const sperm = gametesOf(b, "father");
    assert.deepEqual(
      eggs.map((g) => g.map((c) => c.allele)),
      [["A"], ["a"]],
    );
    for (const c of childrenOf(b)) {
      assert.deepEqual(c.copies, [...eggs[c.row]!, ...sperm[c.col]!]);
      assert.deepEqual(
        c.copies.map((x) => x.from),
        [0, 1],
        "one from the mother, one from the father",
      );
    }
    assert.deepEqual(genotypes({}), ["A A", "A a", "a A", "a a"]);
  });

  void test("shows a dominant allele with one copy, and a recessive one only with no other", () => {
    const b = crossBuild({});
    const [AA, Aa, aA, aa] = childrenOf(b);
    assert.deepEqual(Aa!.shown, AA!.shown);
    assert.deepEqual(aA!.shown, AA!.shown);
    assert.deepEqual(aa!.shown, []);
    // Three of the four boxes show it: that is the 3 to 1.
    assert.equal(childrenOf(b).filter((c) => c.shown.length > 0).length, 3);
    // Dominant is what shows, not what most have: one parent with it,
    // and half the children show it.
    const rare = crossBuild({ mother: ["a", "a"], father: ["A", "a"] });
    assert.equal(childrenOf(rare).filter((c) => c.shown.length > 0).length, 2);
  });

  void test("draws a carrier just as a child without the allele, all but the allele itself", () => {
    const b = crossBuild({ cross: 3 });
    const els = drawCross(b);
    const box = (k: number) => within(within(els, "children"), `box${k}`);
    // Each box's middle: its child is drawn from there.
    const middle = (k: number): [number, number] => [
      1.5 * ((k % 2) + 0.5),
      -1.5 * (Math.floor(k / 2) + 0.5),
    ];
    const shown = (k: number) => paint(within(box(k), "shown"), middle(k));
    assert.ok(shown(0).length > 0);
    assert.deepEqual(shown(1), shown(0));
    assert.deepEqual(shown(2), shown(0));
    assert.deepEqual(shown(3), []);
    // The carriers are the two of the four, and the bands say why.
    assert.deepEqual(
      childrenOf(b).map((c) => c.carrier),
      [false, true, true, false],
    );
    assert.ok(drawnKeys(els).has("carriers"));
    assert.ok(drawnKeys(box(1)).has("recessive"));
    assert.ok(!drawnKeys(box(0)).has("recessive"));
  });

  void test("shows both of two that make different products, and half with incomplete dominance", () => {
    const abo = crossBuild({
      mother: ["A", "O"],
      father: ["B", "O"],
      dominant: ["A", "B"],
    });
    assert.deepEqual(
      childrenOf(abo).map((c) => c.shown.map((s) => s.allele).join("")),
      ["AB", "A", "B", ""],
    );
    const blend = crossBuild({ dominance: "incomplete" });
    assert.deepEqual(
      childrenOf(blend).map((c) => c.shown.map((s) => s.amount)),
      [[1], [0.5], [0.5], []],
    );
    assert.ok(childrenOf(blend).every((c) => !c.carrier));
  });

  void test("gives a son his father's Y and so no second copy, and a daughter his X", () => {
    const b = crossBuild({ on: "X", mother: ["A", "a"], father: ["A"] });
    const kids = childrenOf(b);
    for (const k of kids) {
      const fathers = k.copies.filter((c) => c.from === 1);
      assert.equal(fathers.length, 1);
      assert.equal(k.son, fathers[0]!.kind === "Y");
      // A son's one X is his mother's.
      const xs = k.copies.filter((c) => c.kind === "X");
      assert.equal(xs.length, k.son ? 1 : 2);
    }
    assert.deepEqual(
      kids.map((k) => [k.son, k.shown.length > 0, k.carrier]),
      [
        [false, true, false],
        [true, true, false],
        [false, true, true],
        [true, false, false],
      ],
    );
    assert.deepEqual(genotypeOf(b, kids[3]!.copies), "Xa Y");
    // On the X a father has one allele unless given another.
    assert.deepEqual(
      crossBuild({ on: "X" }).father.map((c) => c.allele ?? c.kind),
      ["A", "Y"],
    );
    const keys = drawnKeys(
      drawCross(crossBuild({ cross: 3, on: "X", father: ["A"] })),
    );
    assert.ok(
      keys.has("sons") && keys.has("daughters") && keys.has("carriers"),
    );
  });

  void test("gives one egg both copies and one none where the pair doesn't part", () => {
    const b = crossBuild({ nondisjunction: "mother", gene: false });
    assert.deepEqual(
      gametesOf(b, "mother").map((g) => g.length),
      [2, 0],
    );
    assert.deepEqual(
      childrenOf(b).map((c) => c.copies.length),
      [3, 3, 1, 1],
    );
    const f = crossBuild({ nondisjunction: "father", gene: false });
    assert.deepEqual(
      childrenOf(f).map((c) => c.copies.length),
      [3, 1, 3, 1],
    );
    // With the gene off, nothing is marked and nothing shows.
    assert.equal(
      within(drawCross(crossBuild({ cross: 3, gene: false })), "alleles")
        .length,
      0,
    );
    assert.deepEqual(shownBy(b, b.mother), []);
  });

  void test("draws a family's children each by chance, so a family is no share of the square", () => {
    // Over many families each box comes a quarter of the time.
    const count = [0, 0, 0, 0];
    for (let seed = 0; seed < 600; seed++) {
      for (const box of familyOf(crossBuild({ family: 6, seed }))) {
        count[box]! += 1;
      }
    }
    for (const n of count) {
      assert.ok(n / 3600 > 0.22 && n / 3600 < 0.28, `${n}`);
    }
    // The family drawn first is not one of each.
    const first = familyOf(crossBuild({}));
    assert.notDeepEqual(
      first.toSorted((x, y) => x - y),
      [0, 1, 2, 3],
    );
    assert.ok(first.filter((k) => k === 3).length !== 1);
  });

  void test("comes out of the cells in turn, each part when it is there", () => {
    const keys = (cross: number) => drawnKeys(drawCross(crossBuild({ cross })));
    const first: Readonly<Record<string, number>> = {
      eggs: 1,
      sperm: 1,
      square: 2,
      children: 2,
      family: 4,
    };
    for (const [k, at] of Object.entries(first)) {
      assert.ok(!keys(at - 1).has(k), `${k} before ${at}`);
      assert.ok(keys(at).has(k), `${k} at ${at}`);
    }
    for (const t of steps(LAST)) {
      const k = keys(t);
      assert.ok(k.has("mother") && k.has("father") && k.has("chromosomes"));
    }
    // The children show nothing until they have formed.
    const kidShown = (cross: number) =>
      within(within(drawCross(crossBuild({ cross })), "children"), "shown")
        .length;
    assert.equal(kidShown(2), 0);
    assert.ok(kidShown(3) > 0);
  });

  void test("points to every part drawn, and says when the rest are", () => {
    const parts = PLAN_PARTS["Inheritance"]!.map(([k]) => k);
    for (const set of [
      {},
      { on: "X", father: ["a"] },
      { mother: ["a", "a"], father: ["a", "a"] },
      { nondisjunction: "father", gene: false },
      { mother: ["A", "O"], father: ["B", "O"], dominant: ["A", "B"] },
    ]) {
      for (const t of steps(LAST)) {
        const p = { cross: t, ...set };
        const b = crossBuild(p);
        const here = drawnKeys(drawCross(b));
        const a = crossAnchors(b);
        const gone = Inheritance.absent!(Inheritance.props.parse(p), {
          theme: undefined,
        } as never);
        for (const k of parts) {
          const said = `${JSON.stringify(p)}: ${k}`;
          assert.equal(here.has(k), k in a, `${said} is drawn and anchored`);
          assert.equal(here.has(k), !(k in gone), `${said} is drawn or absent`);
        }
      }
    }
  });

  void test("refuses what it can't draw, in words", () => {
    assert.throws(() => crossBuild({ cross: 5 }), /from 0 to 4, not 5/);
    assert.throws(
      () => crossBuild({ mother: ["A"] }),
      /"mother" gives her two alleles/,
    );
    assert.throws(
      () => crossBuild({ on: "X", father: ["A", "a"] }),
      /his other is a Y/,
    );
    assert.throws(
      () => crossBuild({ mother: ["A", "O"], father: ["B", "O"] }),
      /"dominant" can name two alleles at most/,
    );
    assert.throws(
      () => crossBuild({ dominant: ["B"] }),
      /"dominant" names "B", which neither parent has/,
    );
    assert.throws(() => crossBuild({ family: 9 }), /from 1 to 6, not 9/);
    assert.throws(
      () => crossBuild({ father: ["Ab+", "a"] }),
      /one to three letters or digits/,
    );
  });
});
