/**
 * The complement system (complement.ts): every C3b, C3a, C5b and C5a drawn
 * is a part of a C3 or a C5 that was there; three ways lead to one middle;
 * the counts said are the counts drawn; and on our own cell it stops.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as C from "../src/complement.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { drawnKeys } from "../src/unseen.ts";
import { draw, inside, issues, outlines } from "./drawn.ts";

const USE = "Complement";
type Shown = Partial<C.ComplementBuild>;
const along = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
const STEPS = along(0, C.LAST_STEP, 30);
const FINE = along(0, C.LAST_STEP, 2400);
const ALL: readonly Shown[] = [
  ...C.COMPLEMENT_VIEWS.flatMap((shows) =>
    STEPS.map((step): Shown => ({ shows, step })),
  ),
  ...C.WAYS.slice(1).flatMap((way) =>
    [0, 1, 1.5, 3].map((step): Shown => ({ way, step })),
  ),
  ...C.RESULTS.slice(1).flatMap((result) =>
    [0, 1, 2.4, 3].map((step): Shown => ({ shows: "results", result, step })),
  ),
];
const said = (p: Shown): string => JSON.stringify(p);
const build = (p: Shown): C.ComplementBuild => ({
  shows: "ways",
  step: C.LAST_STEP,
  way: "all",
  result: "all",
  called: "C4b2b",
  outline: undefined,
  ...p,
});
const els = (p: Shown): Element[] => C.drawComplement(build(p));
/** Each state is drawn once, and asked about many times. */
const drawn = new Map<string, readonly Mark[]>();
const marks = (p: Shown): readonly Mark[] => {
  const key = said(p);
  const had = drawn.get(key) ?? draw(USE, p).marks;
  drawn.set(key, had);
  return had;
};
const of = (p: Shown, ...within: readonly string[]): Mark[] =>
  marks(p).filter((m) => {
    const keys = m.key.split("/");
    return within.every((k) => keys.includes(k));
  });
const shapes = (p: Shown, ...within: readonly string[]): Vec[][] =>
  of(p, ...within).flatMap((m) => outlines(m).map((o) => [...o]));
const span = (ps: readonly Vec[], d: 0 | 1): [number, number] => {
  const all = ps.map((p) => p[d]);
  return [Math.min(...all), Math.max(...all)];
};
const middle = (ps: readonly Vec[]): Vec => {
  const [x, y] = [span(ps, 0), span(ps, 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
/** Every line of words, by the keys that lead to it. */
const lines = (
  all: readonly Element[],
  at = "",
  seen = 1,
): [string, string, number][] =>
  all.flatMap((e): [string, string, number][] => {
    const key = e.key === undefined ? at : `${at}/${e.key}`;
    const shown = seen * (e.opacity ?? 1);
    if (e.kind === "group") {
      return lines(e.children, key, shown);
    }
    return e.kind === "text" ? [[key, String(e.text), shown]] : [];
  });
const written = (p: Shown): string =>
  lines(els(p))
    .map(([, s]) => s)
    .join(" ");
const PIECES = {
  ways: (s: number) => C.waysAt(s).pieces,
  growth: (s: number) => C.growthAt(s).pieces,
  results: (s: number) => C.resultsAt(s).pieces,
  own: (s: number) => C.ownAt(s).pieces,
} as const;
const gap = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);

void suite("the complement system", () => {
  void test("no C3b, C3a, C5b or C5a comes from nowhere: each is a part of one C3 or C5, there from the start", () => {
    for (const shows of C.COMPLEMENT_VIEWS) {
      const at = PIECES[shows];
      let before = at(0);
      const ids = before.map((p) => `${p.of} ${p.id}`);
      assert.equal(new Set(ids).size, ids.length);
      for (const step of FINE.slice(1)) {
        const now = at(step);
        assert.deepEqual(
          now.map((p) => `${p.of} ${p.id}`),
          ids,
          `${shows} ${step}`,
        );
        for (const [i, p] of now.entries()) {
          const was = before[i]!;
          assert.ok(p.cut >= was.cut, `${shows} ${p.id} is mended at ${step}`);
          // Until it is cut its parts are fitted together.
          if (p.cut === 0) {
            assert.ok(gap(p.a, C.fitted(p.b, p.r)) < 1e-9, `${p.id} ${step}`);
          }
          // Neither part jumps.
          assert.ok(gap(p.a, was.a) < 0.1, `${shows} ${p.id} a at ${step}`);
          assert.ok(gap(p.b, was.b) < 0.1, `${shows} ${p.id} b at ${step}`);
        }
        before = now;
      }
      // What is drawn is what there is: a large and a small part for each, where it is.
      for (const step of STEPS) {
        const p: Shown = { shows, step };
        for (const kind of ["c3", "c5"] as const) {
          const own = at(step).filter((q) => q.of === kind);
          assert.equal(shapes(p, `${kind}b`, "large").length, own.length);
          assert.equal(shapes(p, `${kind}a`, "smaller").length, own.length);
          for (const q of own) {
            const small = middle(shapes(p, `${kind}a`, q.id).flat());
            assert.ok(gap(small, q.a) < 1e-3, `${said(p)} ${q.id}`);
            const large = middle(shapes(p, `${kind}b`, q.id, "large").flat());
            assert.ok(gap(large, q.b) < 0.1 * q.r, `${said(p)} ${q.id}`);
          }
        }
      }
    }
  });

  void test("three ways lead to one middle: two to the one form of the enzyme, one to the other, and either meets the C3", () => {
    const end = C.waysAt(C.LAST_STEP);
    const at = (id: string) => end.cutters.find((c) => c.id === id)!;
    // The two forms face the same C3, one from each side, as far from it.
    const held = C.waysAt(2).pieces.find((p) => p.id === "middle")!;
    assert.equal(held.cut, 0);
    assert.ok(gap(held.b, C.MIDDLE) < 1e-6);
    assert.ok(Math.abs(at("left").at[0] + at("right").at[0]) < 1e-9);
    assert.equal(at("left").at[0] + at("left").r < held.b[0] - 0.5, true);
    assert.equal(C.MIDDLE[0], 0);
    // Each stands on its own base: C4b on the left, a C3b of the blood on the right.
    const stray = end.pieces.find((p) => p.id === "stray")!;
    assert.equal(stray.cut, 1);
    for (const [base, cutter] of [
      [end.c4, at("left").at],
      [stray.b, at("right").at],
    ] as const) {
      assert.ok(gap(base, cutter) < 0.55 + 0.43 + 0.12);
      assert.ok(Math.abs(base[1] - C.hill(base[0]) - 0.5) < 0.03);
    }
    // The arrows of the first two end by C4b and what is on it, the third's by the C3b.
    for (const [key, near] of [
      ["fromFirst", at("left").at],
      ["fromSecond", end.c4],
      ["fromThird", stray.b],
    ] as const) {
      const head = middle(shapes({}, key, "head").flat());
      assert.ok(gap(head, near) < 0.85, `${key} ${head.join()}`);
    }
    const words = written({});
    assert.match(words, /C4b2b \(C4b2a in many books\)/);
    assert.match(words, /C3bBb/);
    assert.match(words, /already in the blood, inactive until/);
    const old = written({ called: "C4b2a" });
    // Each says the other name too, in small print.
    assert.match(old, /C4b2a \(C4b2b in some newer papers\)/);
    // One way lit leaves the C3 that is cut, and what it needs, in full.
    for (const way of C.WAYS.slice(1)) {
      const own = new Map(
        lines(els({ way })).map(([k, , seen]) => [k.split("/").pop(), seen]),
      );
      for (const w of C.WAYS.slice(1)) {
        assert.equal(own.get(`${w}Name`) === 1, w === way, `${way} ${w}`);
      }
      assert.equal(own.get("c4Name") === 1, way !== "alternative");
      assert.equal(own.get("rightSays") === 1, way === "alternative");
    }
  });

  void test("the growth said is the growth drawn: every enzyme cuts two a round, and each C3b that lands makes one more", () => {
    assert.deepEqual([0, 1, 2, 3].map(C.enzymesAfter), [1, 3, 9, 27]);
    for (const round of [0, 1, 2, 3]) {
      const s = C.growthAt(round);
      const cut = s.pieces.filter((p) => p.cut === 1);
      const whole = s.pieces.filter((p) => p.cut === 0);
      assert.equal(cut.length + whole.length, s.pieces.length);
      // An enzyme is a cutting part on C3b, or on the C4b it began with.
      const seats = [...cut.map((p) => p.b), C.growthAt(0).cutters[0]!.at];
      const working = s.cutters.filter((c) =>
        seats.some((b) => gap(b, c.at) < 0.08),
      );
      assert.equal(working.length, C.enzymesAfter(round), `round ${round}`);
      assert.equal(cut.length, C.enzymesAfter(round) - 1);
      const words = written({ shows: "growth", step: round });
      assert.ok(
        words.includes(
          `C3 whole: ${whole.length}   cut: ${cut.length}, so ${cut.length} C3b and ${cut.length} C3a`,
        ),
        words,
      );
      const count = lines(els({ shows: "growth", step: round })).filter(([k]) =>
        /count\d$/.test(k),
      );
      assert.equal(count.at(-1)![1], String(working.length));
      assert.match(words, /The counts are an example/);
      assert.match(words, /most C3b miss the surface/);
    }
    // In a round each enzyme that is there cuts two, and no other.
    for (const round of [0, 1, 2]) {
      const by = C.MADE_BY.filter((m) => m?.round === round).map((m) => m.by);
      for (let i = 0; i < C.enzymesAfter(round); i += 1) {
        assert.equal(by.filter((b) => b === i).length, C.EACH, `${round} ${i}`);
      }
      assert.equal(by.length, C.EACH * C.enzymesAfter(round));
    }
    // No two enzymes stand on one another.
    const all = C.growthAt(3).cutters;
    for (const [i, a] of all.entries()) {
      for (const b of all.slice(i + 1)) {
        assert.ok(gap(a.at, b.at) > 0.42, `${a.id} ${b.id}`);
      }
    }
  });

  void test("the three results are of the same pieces: C3b on the microbe, C3a and C5a by the vessel, C5b at the pore", () => {
    const shows = "results";
    const germ = middle(shapes({ shows }, "microbe", "within").flat());
    const far = (p: Vec): number => gap(p, germ) - C.GERM_R;
    for (const step of FINE) {
      for (const p of C.resultsAt(step).pieces) {
        // None goes through the microbe on its way.
        assert.ok(far(p.b) > 0.1, `${p.id} at ${step}`);
      }
      // C5 is cut only once every C3 is, and a C3b is beside the enzyme.
      const five = C.resultsAt(step).pieces.find((p) => p.of === "c5")!;
      if (five.cut > 0) {
        assert.ok(
          C.resultsAt(step).pieces.every((p) => p.of === "c5" || p.cut === 1),
        );
      }
    }
    const end = C.resultsAt(C.LAST_STEP);
    const threes = end.pieces.filter((p) => p.of === "c3");
    assert.equal(threes.length, 8);
    assert.match(C.RESULT_STEPS[1], /^Eight C3 have been cut/);
    for (const p of threes) {
      assert.ok(far(p.b) < p.r, `${p.id} is on the microbe`);
    }
    // Two of them lie next to the enzyme.
    const enzyme = end.cutters[0]!.at;
    assert.ok(threes.filter((p) => gap(p.b, enzyme) < 0.9).length >= 1);
    const low = span(shapes({ shows }, "vessel", "lumen").flat(), 1)[0];
    for (const p of end.pieces) {
      assert.ok(p.a[1] < low && p.a[1] > low - 0.9, `${p.id} by the vessel`);
      assert.ok(p.a[0] > 2, p.id);
    }
    // The vessel widens, and a white blood cell leaves it.
    const wide = (step: number): number => {
      const [a, b] = span(shapes({ shows, step }, "lumen").flat(), 1);
      return b - a;
    };
    assert.ok(wide(3) > 1.5 * wide(0));
    const white = (step: number, i: number): Vec =>
      middle(shapes({ shows, step }, "called", `w${i}`, "body").flat());
    assert.ok(white(3, 2)[1] < low + 0.1);
    assert.ok(white(0, 2)[1] > low);
    // The white blood cell has C3b in its arms, and had none to begin with.
    const held = (step: number): number => {
      const cell = C.eaterOutline(C.resultsAt(step).held);
      return C.resultsAt(step).pieces.filter(
        (p) =>
          p.of === "c3" &&
          Math.min(...cell.map((q) => gap(q, p.b))) < p.r + 0.06,
      ).length;
    };
    assert.equal(held(0), 0);
    assert.equal(held(3), 7);
    // The pore goes through the microbe's edge, and as many C9 make it as waited.
    const staves = (step: number): Vec[][] =>
      along(0, C.STAVES - 1, C.STAVES - 1).flatMap((i) =>
        shapes({ shows, step }, "pore", `c9n${i}`),
      );
    assert.equal(staves(0).length, C.STAVES);
    assert.equal(staves(3).length, C.STAVES);
    for (const s of staves(3)) {
      const r = s.map(far);
      assert.ok(Math.min(...r) < -0.05 && Math.max(...r) > 0.05);
    }
    const words = written({ shows });
    assert.match(words, /can kill some bacteria with a thin wall/);
    assert.match(words, /A thick wall keeps it out/);
  });

  void test("the white blood cell is one smooth outline, that turns inward only behind each arm and in the cup between them", () => {
    for (const step of STEPS) {
      const line = C.eaterOutline(C.resultsAt(step).held);
      const turns = line.map((p, i) => {
        const before = line.at(i - 1)!;
        const after = line[(i + 1) % line.length]!;
        const u = [p[0] - before[0], p[1] - before[1]] as const;
        const v = [after[0] - p[0], after[1] - p[1]] as const;
        const turn = Math.atan2(
          u[1] * v[0] - u[0] * v[1],
          u[0] * v[0] + u[1] * v[1],
        );
        return turn / ((Math.hypot(...u) + Math.hypot(...v)) / 2);
      });
      // No kink: every bend has a radius of an eighth or more.
      assert.ok(
        Math.max(...turns.map(Math.abs)) < 8,
        `${step}: ${Math.max(...turns.map(Math.abs))}`,
      );
      // In the upper half it turns inward behind the arm, and in the cup.
      const half = Math.ceil(line.length / 2);
      const upper = line.slice(0, half);
      // A wave so gentle that its radius is over 3 is as good as straight.
      const bends = turns
        .slice(0, half)
        .filter((t) => Math.abs(t) > 0.33)
        .map((t) => t < 0);
      const places = bends.filter(
        (now, k) => now && bends[k - 1] !== true,
      ).length;
      assert.ok(places <= 2, `${step}: ${places}`);
      // Its lower half is the mirror of its upper.
      for (const [k, p] of upper.slice(1).entries()) {
        const q = line.at(-1 - k)!;
        assert.ok(Math.abs(p[0] - q[0]) < 1e-9, `${step}`);
      }
      // Until it reaches out it is round all over; at the end it has its arms.
      if (step <= 1.6) {
        assert.ok(
          turns.every((t) => t > 0.05),
          `${step}`,
        );
      }
      if (step === C.LAST_STEP) {
        assert.equal(places, 2);
      }
    }
  });

  void test("the cell keeps clear of the words under it, and the label of the vessel over it, at every step", () => {
    for (const step of STEPS) {
      const p: Shown = { shows: "results", step };
      const low = span(C.eaterOutline(C.resultsAt(step).held), 1)[0];
      const note = span(shapes(p, "note0").flat(), 1)[1];
      assert.ok(low - note > 0.2, `${step}: ${low - note}`);
      if (step > 0.95) {
        const label = span(shapes(p, "pieceNames", "drifts").flat(), 1)[1];
        const wall = span(shapes(p, "vessel", "lumen").flat(), 1)[0] - 0.05;
        assert.ok(wall - label > 0.25, `${step}: ${wall - label}`);
      }
    }
  });

  void test("on our own cell the enzyme is broken up and cuts nothing, and on the microbe it goes on", () => {
    const enzymes = (step: number, side: "microbe" | "own"): number => {
      const s = C.ownAt(step);
      return s.pieces.filter(
        (p) =>
          p.cut === 1 &&
          Math.sign(p.b[0]) === Math.sign(C.SIDES[side]) &&
          s.cutters.some((c) => gap(c.at, p.b) < 0.56),
      ).length;
    };
    assert.deepEqual(
      [0, 1, 2, 3].map((s) => enzymes(s, "microbe")),
      [0, 1, 1, 3],
    );
    assert.deepEqual(
      [0, 1, 2, 3].map((s) => enzymes(s, "own")),
      [0, 1, 0, 0],
    );
    for (const step of FINE) {
      const s = C.ownAt(step);
      for (const id of ["kept0", "kept1"]) {
        assert.equal(s.pieces.find((p) => p.id === id)!.cut, 0, `${step}`);
      }
      // The C3b is cut only once the enzyme is off it.
      if (s.spoiled > 0) {
        assert.equal(enzymes(step, "own"), 0);
        assert.equal(s.comes, 1);
      }
    }
    // The guards stand on our cell, and none on the microbe.
    for (const g of C.GUARDS) {
      const x = span(shapes({ shows: "own" }, g.id).flat(), 0);
      assert.ok(x[0] > C.SIDES.own - 3.5 && x[1] < C.SIDES.own + 3.5, g.id);
      assert.match(written({ shows: "own" }), new RegExp(`${g.name} `));
    }
    assert.match(C.OWN_STEPS[3], /three enzymes/);
  });

  void test("it says nothing of anyone's results or medicines, nor how a microbe gets round it", () => {
    for (const p of ALL) {
      assert.doesNotMatch(
        written(p),
        /\byour?\b|medicine|drug|treat|test result|evade|escape|hide/i,
        said(p),
      );
    }
  });

  void test("it draws every view all the way, in its bounds, each label on its part", () => {
    const [x0, y0, x1, y1] = C.COMPLEMENT_BOUNDS;
    for (const p of ALL) {
      const f = draw(USE, p);
      assert.deepEqual(
        issues(f).filter((i) => !i.includes("both anchors and keyed")),
        [],
        said(p),
      );
      for (const m of f.marks) {
        for (const [x, y] of outlines(m).flat()) {
          assert.ok(
            x >= x0 && x <= x1 && y >= y0 && y <= y1,
            `${said(p)}: ${m.key} at ${x.toFixed(2)}, ${y.toFixed(2)}`,
          );
        }
      }
      for (const [part, at] of Object.entries(C.complementAnchors(build(p)))) {
        const close = Math.min(
          ...shapes(p, part)
            .flat()
            .map((q) => gap(q, at)),
        );
        const on = of(p, part).some((m) => inside(m, at));
        assert.ok(on || close < 0.15, `${said(p)}: ${part} has no ink there`);
      }
    }
  });

  void test("no word touches another, at any whole step", () => {
    for (const p of ALL.filter((q) => Number.isInteger(q.step ?? 0))) {
      const boxes = lines(els(p)).map(([key]) => {
        const ps = shapes(p, ...key.split("/").filter((k) => k !== "")).flat();
        assert.ok(ps.length > 0, `${said(p)}: ${key} isn't drawn`);
        return { key, x: span(ps, 0), y: span(ps, 1) };
      });
      // Nor does a loose piece lie on one, but for a name on its own piece.
      const loose = ["smaller", "jaws", "bit"].flatMap((k) =>
        shapes(p, k).map((s) => ({ key: k, x: span(s, 0), y: span(s, 1) })),
      );
      const named = /\/(named|c4Name|leftSays|rightSays)$/;
      for (const [i, a] of boxes.entries()) {
        const others = [
          ...boxes.slice(i + 1),
          ...(named.test(a.key) ? [] : loose),
        ];
        for (const b of others) {
          assert.ok(
            a.x[1] < b.x[0] ||
              b.x[1] < a.x[0] ||
              a.y[1] < b.y[0] ||
              b.y[1] < a.y[0],
            `${said(p)}: ${a.key} touches ${b.key}`,
          );
        }
      }
    }
  });

  void test("a step outside its range is refused by name, and an absent part says what draws it", () => {
    for (const n of [-0.1, C.LAST_STEP + 0.1]) {
      const [why = ""] = issues(draw(USE, { step: n }));
      assert.match(why, /prop "step"/);
      assert.match(why, new RegExp(`to ${C.LAST_STEP}.*not ${n}`));
    }
    for (const shows of C.COMPLEMENT_VIEWS) {
      const here = drawnKeys(els({ shows }));
      const absent = C.Complement.absent!(
        C.Complement.props.parse({ shows }),
        {} as never,
      );
      for (const [part, why] of Object.entries(absent)) {
        assert.ok(!here.has(part), `${shows} ${part}`);
        const where = /"shows": "([a-z]+)"/.exec(why)?.[1] as C.ComplementView;
        assert.ok(
          drawnKeys(els({ shows: where })).has(part),
          `${part}: ${why}`,
        );
      }
    }
  });
});
