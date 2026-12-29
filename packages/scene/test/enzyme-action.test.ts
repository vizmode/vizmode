/**
 * How enzymes work (src/enzyme-action.ts): the curve, the busy enzymes and
 * the count of what they make are one equation, with and without an
 * inhibitor; the points measured in 1913 lie on it; the hills are the
 * measured speeds; the halves turn by what was measured and nothing is
 * drawn inside what is shut; warmth and pH from numbers; and what is an
 * example is said to be one.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import * as E from "../src/enzyme-action.ts";
import type { Vec } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { insidePolygon } from "../src/tube.ts";

const USE = "EnzymeAction";
type At = readonly [E.EnzymeView, number, number?];
const propsOf = ([shows, step, substrate]: At): Record<string, unknown> => ({
  shows,
  step,
  ...(substrate === undefined ? {} : { substrate }),
});
const AMOUNTS = [0, 3, 10, 40, 77, 100];
const every = (per: number): At[] =>
  E.ENZYME_VIEWS.flatMap((shows) =>
    counts(E.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const EIGHTHS: At[] = [
  ...every(8),
  ...AMOUNTS.flatMap((s) => [
    ...counts(2).map((step): At => ["speed", step, s]),
    ...counts(3, 2).map((step): At => ["inhibitors", step, s]),
  ]),
];
const frameAt = (at: At): ReturnType<typeof draw> => draw(USE, propsOf(at));
const elsAt = ([shows, step, substrate]: At): Element[] =>
  E.drawEnzymeAction({ shows, step, substrate: substrate ?? E.KM });
const wordsAt = (at: At): Map<string, string> => words(elsAt(at));
const of = (at: At, ...within: readonly string[]): Mark[] =>
  frameAt(at).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (at: At, ...within: readonly string[]): Vec[][] =>
  of(at, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  const on = ls.flat().map((p) => p[d]);
  return [Math.min(...on), Math.max(...on)];
};
const middle = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;

const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text" || e.kind === "math"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );
interface Box {
  readonly k: string;
  readonly x: [number, number];
  readonly y: [number, number];
}
const boxes = (at: At): Box[] =>
  textKeys(elsAt(at)).flatMap((k) => {
    const l = frameAt(at)
      .marks.filter((m) => m.opacity > 0.05 && `/${m.key}/`.includes(`${k}/`))
      .flatMap(outlines);
    return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
  });
/** The speed the drawn curve has at an amount, read off its line. */
const readOff = (at: At, s: number): number => {
  const [zero, one] = [E.plotted(0, 0), E.plotted(E.MOST, 1)];
  const line = loops(at, "curveLine")[0]!;
  const x = E.plotted(s, 0)[0];
  const i = line.findIndex((p, k) => k > 0 && p[0] >= x - 1e-9);
  const [a, b] = [line[i - 1]!, line[i]!];
  const y = a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  return (y - zero[1]) / (one[1] - zero[1]);
};

void suite("how enzymes work", () => {
  void test("draws with no issues and every part it says is there, at every eighth of a step", () => {
    for (const at of EIGHTHS) {
      assert.deepEqual(issues(frameAt(at)), [], at.join(" "));
    }
    const c = STANDARD_COMPONENTS.get(USE)!;
    const drawn = new Map<string, Set<string>>();
    for (const at of STEPS) {
      const set = drawn.get(at[0]) ?? new Set<string>();
      frameAt(at).marks.forEach((m) =>
        m.key.split("/").forEach((k) => set.add(k)),
      );
      drawn.set(at[0], set);
    }
    for (const at of STEPS) {
      const absent = c.absent!(c.props.parse(propsOf(at)), {} as never);
      for (const [part, why] of Object.entries(absent)) {
        const view = /"shows": "(\w+)"/.exec(why)![1]!;
        assert.ok(drawn.get(view)!.has(part), `${part}: ${why}`);
      }
      const anchors = c.anchors!(c.props.parse(propsOf(at)), {} as never);
      for (const part of Object.keys(anchors)) {
        assert.ok(drawn.get(at[0])!.has(part), `${at.join(" ")}: ${part}`);
      }
    }
  });

  void test("the curve, the busy enzymes and the count are one equation", () => {
    for (const s of [0, 3, 10, E.KM, 40, 77, 100]) {
      for (const step of [0, 1, 2, 3]) {
        const at: At = ["inhibitors", step, s];
        const { a, b } = E.pushAt(step);
        const v = s / (a * E.KM + b * s);
        const label = at.join(" ");
        assert.ok(near(readOff(at, s), v, 0.004), `${label}: the curve`);
        const working = loops(at, "workingBody").length;
        assert.equal(working, Math.round(v * E.ENZYMES), `${label}: busy`);
        assert.equal(
          working + loops(at, "waitingBody").length,
          E.ENZYMES,
          label,
        );
        const said = wordsAt(at);
        assert.equal(said.get("busySaid"), `${working} of 20 enzymes busy`);
        const made = Number(
          /^([\d,]+) sucrose split a second$/
            .exec(said.get("madeSaid")!)![1]!
            .replace(",", ""),
        );
        assert.ok(
          near(made, v * E.ENZYMES * E.TURNS, 501),
          `${label}: ${made} made`,
        );
        // What the busy ones let go, one still growing being less than
        // half a one, and the point on the curve.
        for (const bead of ["glucoseMade", "fructoseMade"]) {
          const whole = loops(at, bead).filter((l) => {
            const [x0, x1] = span([l], 0);
            return x1 - x0 > 0.085;
          });
          assert.equal(whole.length, working, `${label}: ${bead}`);
        }
        const [x, y] = middle(loops(at, "hereDot")[0]!);
        const [px, py] = E.plotted(s, v);
        assert.ok(near(x, px, 0.01) && near(y, py, 0.01), `${label}: here`);
      }
    }
    // With none, it is the same picture in either view.
    assert.equal(
      wordsAt(["speed", 0, 40]).get("madeSaid"),
      wordsAt(["inhibitors", 0, 40]).get("madeSaid"),
    );
    // All of the enzymes are somewhere, whatever binds them.
    for (const [a, b] of [
      [1, 1],
      [2, 1],
      [2, 2],
      [1, 2],
      [1.4, 1.7],
    ]) {
      const q = E.shares(33, a, b);
      assert.ok(near(q.empty + q.busy + q.stopped + q.stoppedLoaded, 1));
    }
  });

  void test("Vmax and Km are where they are drawn, and each inhibitor moves the ones it should", () => {
    const rows = [
      { top: 1, km: 1 },
      { top: 1, km: 2 },
      { top: 0.5, km: 1 },
      { top: 0.5, km: 0.5 },
    ];
    const zero = E.plotted(0, 0);
    const one = E.plotted(E.MOST, 1);
    for (const [step, { top, km }] of rows.entries()) {
      const at: At = ["inhibitors", step];
      const [, y] = middle(loops(at, "topLine")[0]!);
      assert.ok(near((y - zero[1]) / (one[1] - zero[1]), top, 0.005));
      const [x] = middle(loops(at, "halfLine")[0]!);
      const amount = ((x - zero[0]) / (one[0] - zero[0])) * E.MOST;
      assert.ok(near(amount, km * E.KM, 0.3), `${step}: ${amount}`);
      assert.ok(near(readOff(at, km * E.KM), top / 2, 0.004), `${step}`);
      const said = wordsAt(at);
      const word = (k: number): RegExp =>
        k === 1 ? /the same|100%|16\.7/ : k === 2 ? /twice/ : /half/;
      assert.match(said.get("topIs")!, word(top));
      assert.match(said.get("kmIs")!, word(km));
      // Where each binds: in the pocket, anywhere, or only when loaded.
      const [rivals, stoppers] = [
        loops(at, "rivalDots").length,
        loops(at, "stopperShapes").length,
      ];
      const q = E.shares(E.KM, E.pushAt(step).a, E.pushAt(step).b);
      const held =
        Math.round(q.stopped * 20) + Math.round(q.stoppedLoaded * 20);
      assert.ok(near(rivals + stoppers, held, 1.01), `${step}`);
      assert.equal(rivals > 0, step === 1);
      assert.equal(stoppers > 0, step >= 2);
      assert.equal(q.stopped > 0, step === 1 || step === 2);
      assert.equal(q.stoppedLoaded > 0, step >= 2);
    }
    // Fructose at its own constant doubles Km, as was measured; the others are an example.
    assert.ok(near(1 + 58 / E.K_FRUCTOSE, E.TWICE));
    assert.equal(wordsAt(["inhibitors", 1]).get("which"), "58 mM of fructose");
    for (const step of [2, 3]) {
      assert.match(wordsAt(["inhibitors", step]).get("whence")!, /^Made up/);
    }
  });

  void test("the points measured in 1913 lie on the curve, and are the table's", () => {
    assert.deepEqual(
      E.MEASURED.map(([s, v]) => [s, v]),
      [
        [5.2, 0.866],
        [10.4, 1.466],
        [20.8, 2.114],
        [41.6, 2.666],
        [83.3, 3.236],
        [167, 3.636],
        [333, 3.636],
      ],
    );
    for (const [s, v] of E.MEASURED) {
      assert.ok(near(v / E.TOP_1913, E.speedAt(s), 0.035), `${s} mM`);
    }
    const drawn = loops(["speed", 0], "measuredDots").map(middle);
    const shown = E.MEASURED.filter(([s]) => s <= E.MOST);
    assert.equal(drawn.length, shown.length);
    for (const [i, [s, v]] of shown.entries()) {
      const [x, y] = E.plotted(s, v / E.TOP_1913);
      assert.ok(near(drawn[i]![0], x, 0.01) && near(drawn[i]![1], y, 0.01));
    }
    assert.equal(E.MEASURED.length - shown.length, 2);
    assert.match(wordsAt(["speed", 0]).get("dotsThree")!, /two more/);
    // The equation comes last, once the picture has made it clear.
    assert.deepEqual(
      [0, 1, 2].map((s) => of(["speed", s], "michaelisMenten").length > 0),
      [false, false, true],
    );
  });

  void test("the hills are the measured speeds, and the start and the end don't move", () => {
    // The hill alone, as given, is the one its own speed makes.
    assert.ok(near(E.hillOf(5e-11), E.ENERGY.alone, 1));
    assert.ok(near(E.ENERGY.alone, 131.4, 0.1));
    assert.ok(near(E.ENERGY.hill, 50.2, 0.1));
    assert.ok(near(Math.log(2) / 5e-11 / 3.156e7, 440, 2));
    // The end is the equilibrium's: 44,400 at 25 °C.
    assert.ok(near(8.314e-3 * 298.15 * Math.log(4.44e4), -E.ENERGY.end, 0.1));
    for (const u of [0, 0.1, 0.85, 1]) {
      assert.equal(E.helpedAt(u), E.aloneAt(u));
    }
    const level = (at: At, key: string): [number, number] =>
      span(loops(at, key), 1);
    const at: At = ["energy", 2];
    const zero = middle(loops(at, "levelLines")[0]!)[1];
    const [low, high] = level(at, "aloneLine");
    const perKJ = (high - zero) / E.ENERGY.alone;
    assert.ok(near((low - zero) / perKJ, E.ENERGY.end, 0.5));
    const [a, b] = level(at, "enzymeHill");
    assert.ok(near((b - a) / perKJ, E.ENERGY.hill, 0.5));
    const [c, d] = level(at, "aloneHill");
    assert.ok(near((d - c) / perKJ, E.ENERGY.alone, 0.5));
    const said = wordsAt(at);
    assert.equal(said.get("hillAlone"), "131");
    assert.equal(said.get("hillHelped"), "50");
    assert.equal(of(["energy", 0], "enzymeLine").length, 0);
  });

  void test("the enzyme closes by 12° around its glucose, passes one phosphate, and is as it was", () => {
    const tip = (step: number): Vec => {
      const l = loops(["cycle", step], "enzyme", "smallHalf")[0]!;
      return l.reduce((p, q) =>
        q[0] + q[1] * 0.2 > p[0] + p[1] * 0.2 ? q : p,
      );
    };
    assert.deepEqual([0, 1, 2, 3, 4].map(E.openAt), [1, 0, 0, 1, 1]);
    assert.equal(E.TURNS_BY, 12);
    assert.ok(tip(0)[1] - tip(1)[1] > 0.5);
    assert.deepEqual(
      loops(["cycle", 0], "enzyme"),
      loops(["cycle", 4], "enzyme"),
    );
    const red = (step: number): number =>
      loops(["cycle", step], "substrates", "phosphates").length +
      loops(["cycle", step], "substrates", "passed").length;
    assert.deepEqual([0, 1, 2, 3].map(red), [3, 3, 3, 3]);
    assert.deepEqual(
      [0, 1, 2, 3].map((s) => loops(["cycle", s], "adp", "phosphates").length),
      [0, 0, 2, 2],
    );
    // Nothing goes through the enzyme, on the way in or out.
    for (const step of counts(4, 24)) {
      const at: At = ["cycle", step];
      const body = loops(at, "enzyme");
      const moving = ["ring", "phosphates", "passed", "bodyFill"].flatMap((k) =>
        loops(at, "substrates", k),
      );
      for (const p of moving.flat()) {
        assert.ok(
          !body.some((l) => insidePolygon(l, p)),
          `${step}: ${p.join(" ")}`,
        );
      }
    }
  });

  void test("warmth and pH are drawn from the numbers, and the enzymes fold and unfold with them", () => {
    assert.ok(near(E.foldedAt(E.PIG.melts), 0.5));
    // Each comes from its source's own number.
    assert.ok(E.BEST > 60 && E.BEST < E.PIG.melts);
    const folded = (step: number): number =>
      loops(["conditions", step], "foldedBody").length;
    for (const step of counts(4, 8)) {
      const f = Math.round(E.foldedAt(E.warmthAt(step)) * 10);
      assert.equal(folded(step), f, `${step}`);
      assert.equal(loops(["conditions", step], "looseChain").length, 10 - f);
      assert.equal(
        wordsAt(["conditions", step]).get("foldedSaid"),
        `${f} of 10 folded`,
      );
    }
    assert.deepEqual([0, 1, 3].map(folded), [10, 10, 0]);
    const speeds = [0, 1, 2, 3].map((s) => E.warmSpeed(E.warmthAt(s)));
    assert.ok(speeds[0]! * 5 < speeds[1]! && speeds[1]! < speeds[2]!);
    assert.ok(speeds[2] === 1 && speeds[3]! < 0.01);
    assert.equal(
      wordsAt(["conditions", 0]).get("pigSaid"),
      `a pig's: best near ${Math.round(E.BEST)} °C`,
    );
    const tall = loops(["conditions", 0], "pepsinBars").map((l) => {
      const [a, b] = span([l], 1);
      return b - a;
    });
    assert.deepEqual(
      tall.map((t) => Math.round((100 * t) / tall[0]!)),
      [100, 80, 46],
    );
  });

  void test("the end product slows the first enzyme by what was measured, and lets it go", () => {
    assert.ok(near(E.firstSpeed(0), 0.5));
    assert.ok(E.firstSpeed(2) < 0.001 && near(E.firstSpeed(3), 0.5));
    assert.deepEqual(
      [0, 1, 2, 3].map((s) => loops(["control", s], "boundDots").length),
      [0, 0, 4, 0],
    );
    const pile = [0, 1, 2, 3].map(
      (s) => loops(["control", s], "isoleucineDots").length,
    );
    assert.ok(pile[0]! < pile[1]! && pile[1] === pile[2] && pile[3]! < 5);
    // It piles up before it binds, and is used up before it lets go.
    for (const step of counts(3, 40)) {
      if (E.filledAt(step) > 0 && step < 2) {
        assert.ok(near(E.pileAt(step), 1), `${step}`);
      }
      if (E.filledAt(step) < 1 && step > 2) {
        assert.ok(E.pileAt(step) < 0.7, `${step}`);
      }
    }
  });

  void test("says what is measured, what is worked out and what is an example, in the picture", () => {
    const said = (at: At): string => [...wordsAt(at).values()].join(" ");
    assert.match(said(["cycle", 0]), /The turn is as measured.*simplified/);
    assert.match(said(["energy", 1]), /shapes between them are drawn/);
    assert.match(
      said(["speed", 2]),
      /at the start.*far more sucrose than enzyme/,
    );
    assert.match(said(["conditions", 2]), /worked out from measured numbers/);
    assert.match(said(["control", 2]), /is a sketch/);
    assert.match(said(["control", 0]), /S-shaped.*doesn't fit it/);
    const all = STEPS.map(said).join(" ");
    assert.doesNotMatch(all, /\b(medicines?|drugs?|lactose|lactase|alive)\b/i);
  });

  void test("no word touches another, and no shape lies on one, at every eighth of a step", () => {
    const LINES = ["title", "said", "saidToo"];
    for (const at of EIGHTHS) {
      const all = boxes(at);
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          const both = [a, b].every(({ k }) =>
            LINES.includes(k.split("/").at(-1)!),
          );
          const gap = both ? 0 : 0.03;
          assert.ok(
            a.x[0] > b.x[1] + gap ||
              b.x[0] > a.x[1] + gap ||
              a.y[0] > b.y[1] + gap ||
              b.y[0] > a.y[1] + gap,
            `${at.join(" ")}: ${a.k} close to ${b.k}`,
          );
        }
      }
      const texts = textKeys(elsAt(at));
      const shapes = frameAt(at).marks.filter(
        (m) =>
          m.opacity > 0.05 &&
          !texts.some((k) => `/${m.key}/`.includes(`${k}/`)),
      );
      for (const m of shapes) {
        const l = outlines(m);
        const [mx, my] = [span(l, 0), span(l, 1)];
        const by = m.width / 2;
        for (const b of all) {
          if (
            mx[0] - by > b.x[1] ||
            mx[1] + by < b.x[0] ||
            my[0] - by > b.y[1] ||
            my[1] + by < b.y[0]
          ) {
            continue;
          }
          for (const u of counts(1, 8)) {
            for (const v of counts(1, 2)) {
              const p: Vec = [
                b.x[0] + (b.x[1] - b.x[0]) * u,
                b.y[0] + (b.y[1] - b.y[0]) * v,
              ];
              assert.ok(!covers(m, p), `${at.join(" ")}: ${m.key} on ${b.k}`);
            }
          }
        }
      }
    }
  });

  void test("no word is drawn smaller than 0.24, and all of it is inside its bounds", () => {
    const sizes = (els: readonly Element[]): number[] =>
      els.flatMap((e) =>
        e.kind === "text" || e.kind === "math"
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    const [x0, y0, x1, y1] = E.ENZYME_BOUNDS;
    for (const at of EIGHTHS) {
      assert.ok(Math.min(...sizes(elsAt(at))) >= 0.24);
      const drawn = frameAt(at).marks.flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${at.join(" ")}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });

  void test("refuses a step or an amount that isn't there, in words for its author", () => {
    const parse = (p: Record<string, unknown>): string =>
      issues(draw(USE, p)).join(" ");
    assert.match(parse({ shows: "energy", step: 3 }), /goes from 0 to 2/);
    assert.match(
      parse({ shows: "cycle", substrate: 20 }),
      /goes with "shows": "speed" or "inhibitors"/,
    );
  });
});
