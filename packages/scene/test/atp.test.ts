/**
 * What ATP is (atp.ts): the molecule is adenine on ribose on three
 * phosphates, no atom or charge is lost when water splits it, the two
 * falls in energy are to scale, one step of the kinesin is 8 nanometers
 * and one ATP, and a day's heap weighs what the person does.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  counts,
  draw,
  issues,
  labelsAstray,
  outlines,
  words,
} from "./drawn.ts";
import * as A from "../src/atp.ts";
import { parseColor } from "../src/color.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { HUES } from "../src/photosynthesis.ts";

const USE = "Atp";
const of = (
  props: Record<string, unknown>,
  ...within: readonly string[]
): Mark[] =>
  draw(USE, props).marks.filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
interface Box {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
}
const boxOf = (pts: readonly Vec[]): Box => ({
  x0: Math.min(...pts.map((p) => p[0])),
  x1: Math.max(...pts.map((p) => p[0])),
  y0: Math.min(...pts.map((p) => p[1])),
  y1: Math.max(...pts.map((p) => p[1])),
});
const ofBox = (ms: readonly Mark[]): Box => boxOf(ms.flatMap(outlines).flat());
const meet = (a: Box, b: Box, by: number): boolean =>
  a.x0 < b.x1 + by && a.x1 > b.x0 - by && a.y0 < b.y1 + by && a.y1 > b.y0 - by;
const near = (a: number, b: number, by: number, what: string): void =>
  assert.ok(Math.abs(a - b) < by, `${what}: ${a}, not ${b}`);
const plain = (f: ReturnType<typeof draw>): string[] =>
  issues(f).filter((i) => !i.includes("both anchors and keyed"));
const DAYS = [0, 0.25, 0.5, 0.75, 1].map((day) => ({ view: "day", day }));

/** What each atom is bound to at a count, a double bond twice. */
const boundTo = (course: number): Map<string, string[]> => {
  const { atoms, bonds } = A.atomsAt(course);
  const out = new Map(atoms.map((a) => [a.id, [] as string[]]));
  for (const b of bonds.filter((x) => x.made > 0.5)) {
    for (let i = 0; i < b.order; i++) {
      out.get(b.a)!.push(b.b);
      out.get(b.b)!.push(b.a);
    }
  }
  return out;
};
/** The atoms bound together, in groups. */
const pieces = (course: number): string[][] => {
  const to = boundTo(course);
  const seen = new Set<string>();
  const out: string[][] = [];
  for (const id of to.keys()) {
    if (seen.has(id)) {
      continue;
    }
    const piece = [id];
    seen.add(id);
    for (const at of piece) {
      for (const next of to.get(at)!) {
        if (!seen.has(next)) {
          seen.add(next);
          piece.push(next);
        }
      }
    }
    out.push(piece);
  }
  return out;
};
/** A piece's formula, by element: its hydrogens on carbon aren't drawn. */
const formula = (course: number, piece: readonly string[]): string => {
  const { atoms } = A.atomsAt(course);
  const symbols = piece.map((id) => atoms.find((a) => a.id === id)!.symbol);
  return ["C", "H", "N", "O", "P"]
    .map((s) => [s, symbols.filter((x) => x === s).length] as const)
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${s}${n}`)
    .join(" ");
};
const chargeOf = (course: number, piece: readonly string[]): number =>
  A.atomsAt(course)
    .charges.filter((q) => q.made > 0.5 && piece.includes(q.on))
    .reduce((sum, q) => sum + q.sign, 0);

void suite("what ATP is", () => {
  void test("it draws at every count and through the day, in its bounds and readable, each label on its part", () => {
    for (const course of counts(A.LAST, 8)) {
      assert.deepEqual(plain(draw(USE, { course })), [], `${course}`);
      assert.deepEqual(labelsAstray(USE, course), []);
    }
    for (const at of DAYS) {
      assert.deepEqual(plain(draw(USE, at)), [], `${at.day}`);
      assert.deepEqual(labelsAstray(USE, 0, at), []);
    }
  });

  void test("what isn't drawn or can't be is refused by name", () => {
    const said = (props: Record<string, unknown>): string =>
      issues(draw(USE, props))[0] ?? "";
    assert.match(said({ course: -0.1 }), /"course" counts from 0.*not -0.1/);
    assert.match(said({ course: 3.1 }), /"course" counts from 0.*not 3.1/);
    assert.match(said({ view: "day", course: 1 }), /count "day" there/);
    assert.match(said({ day: 0.5 }), /only "view": "day" draws/);
    assert.match(said({ view: "day", day: 2 }), /0 to 1, not 2/);
    const absent = (props: Record<string, unknown>): Record<string, string> =>
      A.Atp.absent!(A.Atp.props.parse(props), {} as never);
    assert.equal(absent({})["maker"], 'is drawn with "view": "day"');
    assert.equal(
      absent({ view: "day" })["kinesin"],
      'is drawn with "view": "molecule"',
    );
    assert.equal(of({}, "maker").length, 0);
    assert.ok(of({ view: "day" }, "maker").length > 0);
  });

  void test("the molecule is ATP: each atom has its bonds, and the parts hang as they do in life", () => {
    for (const course of counts(A.LAST)) {
      const { atoms, charges } = A.atomsAt(course);
      const to = boundTo(course);
      const charged = new Set(
        charges.filter((q) => q.made > 0.5 && q.sign < 0).map((q) => q.on),
      );
      for (const { id, symbol } of atoms) {
        const n = to.get(id)!.length;
        const what = `${course}: ${id} has ${n} bonds`;
        if (symbol === "C") {
          // The rest are to hydrogens, which aren't drawn on carbon.
          assert.ok(n >= 2 && n <= 4, what);
        } else if (symbol === "H") {
          assert.equal(n, course === 2 && id === "Hw2" ? 0 : 1, what);
        } else {
          const full = { N: 3, O: charged.has(id) ? 1 : 2, P: 5 }[symbol];
          assert.equal(n, full, what);
        }
      }
      assert.ok(to.get("N9")!.includes("C1'"));
      assert.ok(
        to.get("C5'")!.includes("O5'") && to.get("O5'")!.includes("Pa"),
      );
    }
    const [atp, water] = pieces(0);
    assert.equal(pieces(0).length, 2);
    // C10 H12 N5 O13 P3, of whose hydrogens 8 are on carbon.
    assert.equal(formula(0, atp!), "C10 H4 N5 O13 P3");
    assert.equal(formula(0, water!), "H2 O1");
    assert.equal(chargeOf(0, atp!), -4);
  });

  void test("water splits it with no atom and no charge lost, and it is charged back to what it was", () => {
    const split = pieces(2);
    const by = Object.fromEntries(
      split.map((p) => [formula(2, p), chargeOf(2, p)]),
    );
    assert.deepEqual(by, {
      "C10 H4 N5 O10 P2": -3,
      "H1 O4 P1": -2,
      H1: 1,
    });
    // The oxygen that came as water is on the phosphate, and stays blue.
    assert.ok(boundTo(2).get("Pg")!.includes("Ow"));
    assert.equal(
      of({ course: 2 }, "water", "WAtoms")[0]!.fill,
      parseColor(HUES.waters),
    );
    const ids = (course: number): string[] =>
      A.atomsAt(course)
        .atoms.map((a) => a.id)
        .toSorted();
    for (const course of counts(A.LAST, 8)) {
      assert.deepEqual(ids(course), ids(0));
      const all = A.atomsAt(course).atoms.map((a) => a.id);
      if (Number.isInteger(course)) {
        assert.equal(chargeOf(course, all), -4, `${course}`);
      }
    }
    assert.deepEqual(A.atomsAt(3).atoms, A.atomsAt(0).atoms);
  });

  void test("every charge is drawn beside the atom it is on, and they push only while they are close", () => {
    for (const course of counts(A.LAST)) {
      const here = A.atomsAt(course);
      const made = here.charges.filter((q) => q.made > 0.5);
      assert.equal(
        of({ course }, "charges").filter((m) => m.key.endsWith("/disk")).length,
        made.length,
        `${course}`,
      );
      assert.equal(of({ course }, "push").length > 0, course !== 2);
    }
    const apart = (course: number): number => {
      const at = A.atomsAt(course).atoms;
      const [g, b] = ["Pg", "Pb"].map((id) => at.find((a) => a.id === id)!.at);
      return Math.hypot(g![0] - b![0], g![1] - b![1]);
    };
    assert.ok(apart(2) > 2 * apart(0));
  });

  void test("the two falls are to scale, the cell's the longer, and the disk is where the molecule is", () => {
    const y = (course: number): number =>
      draw(USE, { course }).nodes.get("n")!.anchors["smallAtp"]![1];
    near((y(0) - y(2)) / A.KJ, A.FALL.muscle, 1, "the fall in a muscle");
    near(y(3), y(0), 0.01, "charged again");
    const standard = ofBox(of({}, "energy", "standard"));
    const top = ofBox(of({}, "smallAtp", "energy")).y0;
    near(
      (top - (standard.y0 + standard.y1) / 2) / A.KJ,
      A.FALL.standard,
      2,
      "the standard fall",
    );
    // Each number is by its own line, and far from the other's.
    const mid = (b: Box): number => (b.y0 + b.y1) / 2;
    const low = ofBox(of({}, "energy", "line")).y0;
    const byLine = [
      { word: "standardSaid", own: mid(standard), other: low },
      { word: "muscleSaid", own: low, other: mid(standard) },
    ];
    for (const { word, own, other } of byLine) {
      const at = mid(ofBox(of({}, word)));
      assert.ok(3 * Math.abs(at - own) < Math.abs(at - other), word);
    }
    // The low level's is on the ground under it, clear of the line.
    const ground = ofBox(of({}, "energy", "ground"));
    const muscle = ofBox(of({}, "muscleSaid"));
    assert.ok(muscle.y1 < low && muscle.y0 > ground.y0, "in the ground");
    // Over a hump before it falls: what comes first costs.
    const between = counts(1, 40).map((t) => y(1 + t));
    assert.ok(Math.max(...between) > y(1) + 0.1);
    const fill = (course: number): unknown =>
      of({ course }, "smallAtp", "energy")[0]!.fill;
    const [full, spent] = [parseColor(HUES.atp), parseColor(HUES.spent)];
    assert.deepEqual(counts(A.LAST).map(fill), [full, full, spent, full]);
    for (const course of counts(A.LAST, 8)) {
      const whole = boundTo(course).get("Pg")!.includes("O3b");
      if (Math.abs(A.splitAt(course) - 1.5) > 0.2) {
        assert.deepEqual(fill(course), whole ? full : spent, `${course}`);
      }
    }
  });

  void test("one ATP is one step: the load goes 8 nanometers and the back head 16, past the other", () => {
    const [was, is] = [A.walkAt(1), A.walkAt(2)];
    near((is.load - was.load) / A.NM, 8, 1e-9, "the load's step");
    near((is.back[0] - was.back[0]) / A.NM, 16, 1e-9, "the head's step");
    assert.deepEqual(is.front, was.front);
    assert.ok(was.back[0] < was.front[0] && is.back[0] > is.front[0]);
    assert.deepEqual(A.walkAt(0), A.walkAt(1));
    assert.deepEqual(A.walkAt(3), A.walkAt(2));
    // Each head rests on the track, and at one place in a tubulin pair.
    const track = ofBox(of({}, "microtubule", "body")).y1;
    for (const course of counts(A.LAST)) {
      for (const which of ["farHead", "nearHead"]) {
        const b = ofBox(of({ course }, "kinesin", which));
        near(b.y0, track, 0.09, `${course} ${which}`);
      }
    }
  });

  void test("a day's heap weighs what the person does, and grows with the day", () => {
    assert.equal(A.HEAP.length, A.TIMES);
    assert.equal(A.HEAP.length * A.BODY.atOnce, A.BODY.person);
    assert.deepEqual([0, 0.5, 1].map(A.madeBy), [1, 140, 280]);
    const plank = (day: number): Box =>
      ofBox(of({ view: "day", day }, "seesaw", "plank"));
    const tall = (b: Box): number => b.y1 - b.y0;
    // It comes level when they weigh the same.
    near(tall(plank(1)), 0.18, 0.01, "the level plank");
    assert.ok(tall(plank(0)) > tall(plank(0.5)));
    assert.ok(tall(plank(0.5)) > tall(plank(1)));
  });

  void test("the person stands on the plank with both soles, however it tips", () => {
    for (const { day } of DAYS) {
      const plank = of({ view: "day", day }, "seesaw", "plank")
        .flatMap(outlines)
        .flat();
      const xs = plank.map((p) => p[0]);
      const end = (x: number): Vec =>
        plank
          .filter((p) => Math.abs(p[0] - x) < 0.1)
          .reduce((a, b) => (a[1] > b[1] ? a : b));
      const [a, b] = [end(Math.min(...xs)), end(Math.max(...xs))];
      const top = (x: number): number =>
        a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]);
      // How far each filled shape of the figure is over it: two shoes first.
      const over = of({ view: "day", day }, "maker")
        .filter((m) => m.fill !== null)
        .map((m) =>
          Math.min(
            ...outlines(m)
              .flat()
              .map(([x, y]) => y - top(x)),
          ),
        )
        .toSorted((p, q) => p - q);
      near(over[0]!, 0, 0.012, `${day}: one sole`);
      near(over[1]!, 0, 0.012, `${day}: the other`);
      assert.ok(over[2]! > 0.5, `${day}: only the shoes`);
    }
  });

  void test("no line of words touches another or a shape", () => {
    for (const props of [
      ...counts(A.LAST).map((course) => ({ course })),
      ...DAYS,
    ]) {
      const what = JSON.stringify(props);
      const said = [...words(A.drawAtp(A.atpBuild(props))).keys()].filter(
        (k) => !/^[A-Z].*Said$/.test(k),
      );
      const boxes = said.map((key) => ({ key, ...ofBox(of(props, key)) }));
      const shapes = [
        ...["adenine", "ribose", "phosphates", "lastPhosphate", "water"],
        ...["charges", "push", "smallAtp", "recharging", "vesicle"],
        ...["kinesin", "microtubule", "maker", "madeInADay", "atOnce"],
      ]
        .flatMap((k) => of(props, k))
        .filter((m) => m.fill !== null && !/Said/.test(m.key))
        .flatMap(outlines)
        .map(boxOf);
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          assert.ok(!meet(a, b, 0.02), `${what}: ${a.key} on ${b.key}`);
        }
        for (const s of shapes) {
          assert.ok(!meet(a, s, 0.01), `${what}: ${a.key} on a shape`);
        }
      }
    }
  });
});
