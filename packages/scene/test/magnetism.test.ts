/**
 * Magnetism (src/magnetism.ts, src/magnet-model.ts): the field is worked
 * out again from the current around a magnet, piece by piece, lines and
 * filings lie along it, no piece has one pole, currents turn needles the
 * right way, a motor turns one way only with its current swapped, a
 * generator and a coil give what the changing flux says, and nothing
 * flashes.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { counts, covers, draw, issues, outlines, words } from "./drawn.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import * as M from "../src/magnet-model.ts";
import * as E from "../src/magnetism.ts";
import type { Mark } from "../src/mark.ts";

const USE = "Magnetism";
type At = readonly [E.MagnetView, number, number?];
const every = (per: number): At[] =>
  E.MAGNET_VIEWS.flatMap((shows) =>
    counts(E.LAST[shows], per).map((step): At => [shows, step]),
  );
const STEPS = every(1);
const ALL: readonly At[] = [
  ...every(8),
  ...STEPS.map(([v, s]): At => [v, s, 37]),
  ...STEPS.map(([v, s]): At => [v, s, 100]),
];
const frameAt = ([shows, step, time = 0]: At): ReturnType<typeof draw> =>
  draw(USE, { shows, step, time });
const elsAt = ([shows, step, time = 0]: At): Element[] =>
  E.drawMagnetism({ shows, step, time });
const wordsAt = (at: At): Map<string, string> => words(elsAt(at));
const said = (at: At): string => [...wordsAt(at).values()].join(" ");
const of = (at: At, ...within: readonly string[]): Mark[] =>
  frameAt(at).marks.filter((m) => {
    const keys = m.key.split("/");
    return m.opacity > 0.05 && within.every((k) => keys.includes(k));
  });
const loops = (at: At, ...within: readonly string[]): Vec[][] =>
  of(at, ...within).flatMap(outlines);
const span = (ls: readonly (readonly Vec[])[], d: 0 | 1): [number, number] => {
  let [low, high] = [Infinity, -Infinity];
  for (const l of ls) {
    for (const p of l) {
      low = Math.min(low, p[d]);
      high = Math.max(high, p[d]);
    }
  }
  return [low, high];
};
const middle = (l: readonly Vec[]): Vec => {
  const [x, y] = [span([l], 0), span([l], 1)];
  return [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2];
};
const near = (a: number, b: number, by = 1e-6): boolean => Math.abs(a - b) < by;
const textKeys = (els: readonly Element[], at = ""): string[] =>
  els.flatMap((e) =>
    e.kind === "text"
      ? [`${at}/${e.key ?? ""}`]
      : e.kind === "group"
        ? textKeys(e.children, `${at}/${e.key ?? ""}`)
        : [],
  );

/** A bar's field by Biot and Savart's law: the current around its sides, in small straight pieces. */
function byPieces(b: M.Bar, [x, y]: Vec, rings = 160, pieces = 160): Vec {
  let [bx, by] = [0, 0];
  for (let i = 0; i < rings; i++) {
    const dx = x - b.x - b.long * ((i + 0.5) / rings - 0.5);
    for (let j = 0; j < pieces; j++) {
      const t = (2 * Math.PI * (j + 0.5)) / pieces;
      const [c, s] = [Math.cos(t), Math.sin(t)];
      const [dy, dz] = [y - b.half * c, -b.half * s];
      const far = Math.hypot(dx, dy, dz) ** 3;
      const k =
        (b.way * b.half * (b.long / rings) * ((2 * Math.PI) / pieces)) /
        (4 * Math.PI * far);
      // The piece runs along (0, -s, c).
      bx += k * (-s * dz - c * dy);
      by += k * c * dx;
    }
  }
  return [bx, by];
}
/** The flux of bars through a circle around the axis. */
const flux = (bars: readonly M.Bar[], x: number, r: number, n = 400): number =>
  counts(n - 1).reduce((sum, i) => {
    const at = (r * (i + 0.5)) / n;
    return sum + (2 * Math.PI * at * r * M.fieldAt(bars, [x, at])[0]) / n;
  }, 0);
const unit = ([x, y]: Vec): Vec => [x / Math.hypot(x, y), y / Math.hypot(x, y)];

void suite("magnetism", () => {
  void test("a magnet's field is that of a current around its sides, added up piece by piece", () => {
    const b: M.Bar = { x: 0.3, long: 3, half: 0.5, way: -1 };
    for (const at of [
      [0.3, 0.1],
      [2.3, 0.2],
      [0, 1.1],
      [-2.2, -0.8],
      [3, 2],
    ] as const) {
      const [a, c] = [M.barField(b, at), byPieces(b, at)];
      assert.ok(Math.hypot(a[0] - c[0], a[1] - c[1]) < 2e-3, at.join(" "));
    }
    // Deep inside a long one it is 1, and straight.
    const long = M.barField({ x: 0, long: 60, half: 0.5, way: 1 }, [0, 0.3]);
    assert.ok(near(long[0], 1, 1e-3) && near(long[1], 0, 1e-9));
  });

  void test("lines lie along the field, share its flux evenly, and close or leave the page", () => {
    for (const [bars, lines, [x0, y0, x1, y1]] of [
      [[E.ONE], E.oneField(), E.PAGE],
      [E.UNLIKE, M.linesOf(E.UNLIKE, 7, E.PAIR), E.PAIR],
      [E.LIKE, M.linesOf(E.LIKE, 7, E.PAIR), E.PAIR],
    ] as const) {
      const whole = flux(bars, bars[0].x, 0.999 * bars[0].half);
      for (const [i, l] of lines.entries()) {
        for (let k = 1; k < l.length; k++) {
          const [p, q] = [l[k - 1]!, l[k]!];
          const way = unit([q[0] - p[0], q[1] - p[1]]);
          const mid: Vec = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          const f = unit(M.fieldAt(bars, mid));
          const nearWall = bars.some(
            (b) =>
              Math.abs(mid[0] - b.x) < b.long / 2 + 0.05 &&
              Math.abs(Math.abs(mid[1]) - b.half) < 0.05,
          );
          assert.ok(
            nearWall || way[0] * f[0] + way[1] * f[1] > 0.995,
            `line ${i} at ${mid.join(" ")}`,
          );
        }
        const [a, z] = [l[0]!, l.at(-1)!];
        const out = ([x, y]: Vec): boolean =>
          x <= x0 || x >= x1 || y <= y0 || y >= y1;
        assert.ok(
          (out(a) && out(z)) || Math.hypot(a[0] - z[0], a[1] - z[1]) < 1e-9,
          `line ${i} ends at ${a.join(" ")} and ${z.join(" ")}`,
        );
      }
      // Seven lines: a fourteenth of the flux within the first, then a seventh between.
      for (const j of counts(6)) {
        const at = lines[j]!.reduce((best, p) =>
          Math.abs(p[0] - bars[0].x) < 1e-9 && Math.abs(p[1]) < bars[0].half
            ? p
            : best,
        );
        const share = flux(bars, bars[0].x, at[1]) / whole;
        assert.ok(near(share, (j + 0.5) / 7, 0.006), `${j}: ${share}`);
      }
    }
  });

  void test("no piece of a magnet has one pole: as much field goes in as comes out", () => {
    const pieces = of(["magnet", 1], "cutUp").map((m) => m.key);
    for (const n of [1, 2, 4]) {
      for (const i of counts(n - 1)) {
        for (const half of ["leftHalf", "rightHalf"]) {
          assert.ok(
            pieces.some((k) => k.includes(`piece${n}n${i}/${half}`)),
            `piece ${i} of ${n}`,
          );
        }
      }
    }
    // A closed can around the north half alone: what leaves its sides and end came in by its middle.
    const b: M.Bar = { x: 0, long: 2, half: 0.4, way: 1 };
    const [r, end] = [0.7, 1.6];
    const side = counts(799).reduce((sum, i) => {
      const x = (end * (i + 0.5)) / 800;
      return sum + 2 * Math.PI * r * M.barField(b, [x, r])[1] * (end / 800);
    }, 0);
    const inn = flux([b], 0, r, 2000);
    assert.ok(near(side + flux([b], end, r, 2000), inn, 4e-3));
    assert.ok(inn > 0.2);
  });

  void test("filings turn to the field the shorter way, and small compasses follow it", () => {
    for (const f of E.oneFilings()) {
      const [bx, by] = unit(M.fieldAt([E.ONE], f.at));
      const along = Math.cos(f.turned) * bx + Math.sin(f.turned) * by;
      assert.ok(near(Math.abs(along), 1, 1e-9));
      assert.ok(Math.abs(f.turned - f.lay) <= Math.PI / 2 + 1e-9);
    }
    assert.ok(E.oneFilings().length > 500);
    for (const c of E.COMPASSES) {
      const [bx, by] = unit(M.fieldAt([E.ONE], c));
      const a = ((E.needleOn([E.ONE], c) + 90) * Math.PI) / 180;
      assert.ok(near(Math.cos(a), bx, 1e-6) && near(Math.sin(a), by, 1e-6));
    }
    // To the right of the north end, a red end points away from it.
    const [north] = loops(["magnet", 3], "compass0", "northEnd").map(middle);
    const [pin] = loops(["magnet", 3], "compass0", "pin").map(middle);
    assert.ok(north![0] > pin![0] + 0.03);
  });

  void test("opposite poles share lines, and like poles leave nothing at the middle", () => {
    const crosses = (bars: readonly M.Bar[]): number =>
      M.linesOf(bars, 7, E.PAIR).filter((l) =>
        l.some((p, i) => i > 0 && p[0] * l[i - 1]![0] < 0),
      ).length;
    assert.ok(crosses(E.UNLIKE) >= 3);
    assert.equal(crosses(E.LIKE), 0);
    assert.ok(M.fieldAt(E.UNLIKE, [0, 0])[0] > 0.1);
    assert.ok(near(M.fieldAt(E.LIKE, [0, 0])[0], 0, 1e-9));
    const way = (k: string): number => {
      const l = loops(["magnet", 0], k)[0]!;
      const [x] = [span([l], 0)];
      // An arrow's tip is its one point at an end of its length.
      const at = (e: number): number =>
        l.filter((p) => near(p[0], e, 1e-4)).length;
      return at(x[1]) < at(x[0]) ? 1 : -1;
    };
    assert.deepEqual(
      ["pull1", "pull2", "push1", "push2"].map(way),
      [1, -1, -1, 1],
    );
  });

  void test("iron's patches cancel until a magnet grows those that point its way", () => {
    assert.ok(near(M.linedUp(0), 0, 1e-9));
    let was = 0;
    for (const g of counts(10, 10)) {
      const now = M.linedUp(g);
      assert.ok(now >= was && now < 1);
      was = now;
      for (const row of M.PATCHES) {
        const sum = M.widthsAt(row, g).reduce((a, b) => a + b, 0);
        assert.ok(near(sum, 1, 1e-12));
      }
    }
    assert.ok(was > 0.8);
    assert.ok(near(1043 - 273, M.TOO_HOT, 0.5));
    assert.match(said(["iron", 2]), /770 °C \(1,418 °F\)/);
    assert.match(said(["iron", 2]), /354 °C \(669 °F\)/);
    assert.match(said(["iron", 4]), /no little ball is turning/);
  });

  void test("the Earth's lines are a dipole's, its northern pole is a south pole, and it wandered as NOAA has it", () => {
    for (const l of [30, 50, 70]) {
      const line = M.dipoleLine(l, 400);
      assert.ok(near(Math.hypot(...line[0]!), 1, 1e-9));
      for (let i = 1; i < line.length; i++) {
        const [p, q] = [line[i - 1]!, line[i]!];
        const [x, y] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        const r = Math.hypot(x, y);
        // North end down: the field out at the equator runs north.
        const f = unit([
          (-3 * x * y) / r ** 5,
          1 / r ** 3 - (3 * y * y) / r ** 5,
        ]);
        const way = unit([q[0] - p[0], q[1] - p[1]]);
        assert.ok(way[0] * f[0] + way[1] * f[1] > 0.9999, `${l} ${i}`);
      }
    }
    const y = (k: string): number =>
      middle(loops(["earth", 1], "itsEnds", k).flat())[1];
    assert.ok(y("southUp") > y("northDown"));
    assert.equal(wordsAt(["earth", 1]).get("southUp"), "S");
    // The axis leans 9.21 degrees.
    const [a, b] = ["leftHalf", "rightHalf"].map((k) =>
      middle(loops(["earth", 1], "barInside", k).flat()),
    );
    const lean = Math.atan2(Math.abs(b![0] - a![0]), Math.abs(b![1] - a![1]));
    assert.ok(near((lean * 180) / Math.PI, 9.21, 0.05));
    // By the law of cosines on a sphere.
    const r = Math.PI / 180;
    for (const [i, p] of M.WANDERED.slice(1).entries()) {
      const q = M.WANDERED[i]!;
      const c =
        Math.sin(p[2] * r) * Math.sin(q[2] * r) +
        Math.cos(p[2] * r) * Math.cos(q[2] * r) * Math.cos((p[1] - q[1]) * r);
      assert.ok(near(M.kmBetween(q, p), 6371 * Math.acos(c), 0.01));
    }
    // About 55 km a year early in this century, as the 2007 survey found.
    const speed = E.SPEEDS.find(([f]) => f === 2000)![2];
    assert.ok(near(speed, 55, 2), `${speed}`);
    assert.match(said(["earth", 3]), /780,000 years ago.*183 times/);
  });

  void test("the current over the compass runs from plus, and turns the needle the way the law says", () => {
    const at: At = ["current", 1];
    const plus = span(loops(at, "cell"), 0)[1];
    const wire = span(loops(at, "overIt", "under"), 0);
    // Plus leads to the far side and so down over the compass: south.
    assert.ok(plus < wire[1] && plus > 0);
    const l = loops(at, "flowIs", "flowHeads")[0]!;
    const [low, high] = span([l], 1);
    const many = (e: number): number =>
      l.filter((p) => near(p[1], e, 1e-4)).length;
    assert.ok(many(low) < many(high), "the head points down the page");
    // The field at the needle: the current's way across its place, which is below.
    type Three = readonly [number, number, number];
    const across = (a: Three, b: Three): Three => [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
    const south: Three = [0, -1, 0];
    assert.ok(across(south, [0, 0, -1])[0] > 0, "east");
    const [north] = loops(at, "needle", "northEnd").map(middle);
    const [pin] = loops(at, "needle", "pin").map(middle);
    assert.ok(north![0] > pin![0] + 0.2 && north![1] > pin![1] + 0.2);
    // 5 amps at 5 cm make 20 microteslas, as much as the Earth's level part.
    assert.ok(near((2e-7 * 5) / 0.05, 20e-6, 1e-12));
    assert.ok(near(M.needleAt(1), 45, 1e-3));
    assert.equal(M.needleAt(0), 0);
  });

  void test("the coil's strength is that of its turns added up, and the bolt's ends limit what iron adds", () => {
    const { turns, long, radius, amperes } = M.COIL;
    let sum = 0;
    for (const i of counts(turns - 1)) {
      const x = long * ((i + 0.5) / turns - 0.5);
      sum +=
        (4e-7 * Math.PI * amperes * radius ** 2) /
        (2 * (radius ** 2 + x ** 2) ** 1.5);
    }
    assert.ok(near(sum / E.BARE, 1, 1e-3));
    // A ball multiplies by 3 at most, a long needle by nearly all there is.
    assert.ok(near(M.timesIron(1.0001), 3, 0.01));
    assert.ok(M.timesIron(3000) > 4900);
    assert.ok(near(M.timesIron(10), 49, 0.5));
    assert.ok(E.CORED < M.FULL_IRON / 10);
    assert.match(said(["current", 2]), /about 49 times as strong as the Earth/);
    assert.match(said(["current", 3]), /about 49 times as much/);
    // Each bar is as long as its power of ten.
    const wide = (k: string): number => {
      const [a, b] = span(loops(["current", 3], k, "strongBar"), 0);
      return b - a;
    };
    const tenfold =
      (wide("fullStrength") - wide("groundStrength")) / Math.log10(2.1 / 50e-6);
    assert.ok(
      near(
        wide("coredStrength") - wide("bareStrength"),
        tenfold * Math.log10(E.CORED / E.BARE),
        1e-3,
      ),
    );
  });

  void test("without the swap a loop is turned back as much as on, and with it always on", () => {
    let [plain, swapped] = [0, 0];
    for (const i of counts(719)) {
      const a = (2 * Math.PI * (i + 0.5)) / 720;
      plain += M.torqueAt(a, false) / 720;
      const t = M.torqueAt(a, true);
      swapped += t / 720;
      assert.ok(t >= 0, `${i}`);
      // Each side's push is up or down; its arm is how far out it is, level.
      const now = M.fed(a, true);
      const arms = [1, -1].map((s) => s * now * s * Math.cos(a));
      assert.ok(near((arms[0]! + arms[1]!) / 2, t, 1e-9));
    }
    assert.ok(near(plain, 0, 1e-9));
    assert.ok(near(swapped, 2 / Math.PI, 0.01));
    assert.ok(near(M.torqueAt(Math.PI / 2, false), 0, 1e-9));
    assert.ok(M.fed(1.2, true) > 0 && M.fed(1.9, true) < 0);
    // As drawn: whichever side is at the right, its push is up.
    for (const t of counts(50).map((i) => 2 * i)) {
      const arrows = loops(["motor", 3, t], "pushArrows");
      if (arrows.length < 2) {
        continue;
      }
      const tipUp = (l: readonly Vec[]): boolean => {
        const [a, b] = span([l], 1);
        const at = (e: number): number =>
          l.filter((p) => near(p[1], e, 1e-4)).length;
        return at(b) < at(a);
      };
      const [l, r] = arrows.toSorted((p, q) => middle(p)[0] - middle(q)[0]);
      if (middle(r!)[0] - middle(l!)[0] > 0.3) {
        assert.ok(tipUp(r!) && !tipUp(l!), `at ${t}`);
      }
    }
  });

  void test("the motor turns smoothly through its steps, and the ring swaps as the loop stands upright", () => {
    assert.ok(near(E.motorTurn(1, 0), 0.25, 1e-9));
    assert.equal(E.motorCurrent(1, 0.25), 1);
    assert.ok(E.motorCurrent(2, E.motorTurn(2, 0)) < -0.9);
    for (const i of counts(3, 100)) {
      assert.ok(E.motorTurn(i + 0.01, 0) - E.motorTurn(i, 0) < 0.012);
    }
    assert.ok(near(E.motorTurn(3, 100) - E.motorTurn(3, 0), 1, 1e-9));
  });

  void test("a generator's volts are its flux's change, and its current works against the turning", () => {
    const { turns, area, tesla } = M.LOOP;
    const through = (t: number, rate: number): number =>
      turns * area * tesla * Math.sin(2 * Math.PI * rate * t);
    for (const rate of [1, 60]) {
      for (const i of counts(9)) {
        const t = i / (10 * rate);
        const d = 1e-7 / rate;
        const volts = (through(t + d, rate) - through(t - d, rate)) / (2 * d);
        assert.ok(
          near(
            volts / M.mostVolts(rate),
            M.voltsAt(2 * Math.PI * rate * t, false),
            1e-6,
          ),
        );
      }
    }
    assert.match(
      said(["generator", 2]),
      /up to 0\.6 volts.*goes back and forth, 38\./,
    );
    // Turned the motor's way, its current runs against the motor's: the heads point the other way.
    const heads = (at: At): number => {
      const l = loops(at, "currentHeads")[0]!;
      return Math.sign(l[0]![1] - middle(l)[1]);
    };
    assert.equal(heads(["motor", 0]), -heads(["generator", 0, 0]));
  });

  void test("a magnet through a coil gives what the change of its flux does, and nothing at rest", () => {
    const all = (x: number): number =>
      counts(M.AROUND.turns - 1).reduce(
        (sum, i) =>
          sum +
          flux(
            [{ ...M.PASSING, x }],
            M.AROUND.long * ((i + 0.5) / M.AROUND.turns - 0.5),
            M.AROUND.radius,
            600,
          ),
        0,
      );
    for (const x of [-3, -2.05, -1.2, -0.4, 0.7, 1.6]) {
      // Over a tenth of a unit, by steps of a hundredth.
      const sum = counts(9).reduce(
        (s, i) => s + 0.01 * M.changeAt(x - 0.045 + 0.01 * i),
        0,
      );
      assert.ok(near(sum, all(x + 0.05) - all(x - 0.05), 6e-3), `${x}`);
    }
    assert.ok(near(M.changeAt(0), 0, 1e-9));
    assert.ok(M.changeAt(-1) > 0 && M.changeAt(1) < 0);
    const needle = (at: At): string =>
      JSON.stringify(loops(at, "meter", "needle"));
    assert.equal(needle(["induction", 0, 0]), needle(["induction", 0, 80]));
    const lean = (at: At): number => {
      const [n, p] = [
        loops(at, "meter", "needle").flat(),
        loops(at, "meter", "pin").flat(),
      ];
      return middle(n)[0] - middle(p)[0];
    };
    assert.ok(near(lean(["induction", 0]), 0, 1e-6));
    assert.ok(
      lean(["induction", 1, 36]) > 0.03 && lean(["induction", 1, 64]) < -0.03,
    );
    assert.ok(lean(["induction", 2, 36]) > 1.6 * lean(["induction", 1, 36]));
    // The dot is right below the magnet's middle, on the curve.
    for (const t of [20, 36, 70]) {
      const [dot] = loops(["induction", 1, t], "here").map(middle);
      const [x0, x1] = span(loops(["induction", 1, t], "moved"), 0);
      assert.ok(near(dot![0], (x0 + x1) / 2, 0.02));
    }
  });

  void test("nothing flashes or jumps: light, color and place change little by little", () => {
    const walk = (at: readonly At[]): void => {
      let before = new Map<string, Mark>();
      for (const [i, a] of at.entries()) {
        const now = new Map(frameAt(a).marks.map((m) => [m.key, m]));
        for (const [key, m] of now) {
          const was = before.get(key);
          const what = `${a.join(" ")} ${key}`;
          if (was === undefined) {
            if (i > 0 && m.glyph === undefined) {
              const light = Math.max(
                0,
                ...(m.fillGradient?.stops.map((s) => s.color[3]) ?? [1]),
              );
              const size = span(outlines(m), 0);
              assert.ok(
                m.opacity * light < 0.25 || size[1] - size[0] < 0.3,
                `${what} comes at once`,
              );
            }
            continue;
          }
          assert.ok(Math.abs(m.opacity - was.opacity) < 0.17, what);
          for (const c of [0, 1, 2]) {
            const by = Math.abs((m.fill?.[c] ?? 0) - (was.fill?.[c] ?? 0));
            assert.ok(by < 0.06, `${what}: its color moves by ${by}`);
          }
          const [g, h] = [m.fillGradient, was.fillGradient];
          for (const [k, s] of (g?.stops ?? []).entries()) {
            for (const c of [0, 1, 2, 3]) {
              const by = Math.abs(s.color[c]! - h!.stops[k]!.color[c]!);
              assert.ok(by < 0.11, `${what}: its light moves by ${by}`);
            }
          }
        }
        before = now;
      }
    };
    for (const shows of E.MAGNET_VIEWS) {
      walk(counts(E.LAST[shows], 60).map((s): At => [shows, s, 20]));
    }
    for (const at of [
      ["motor", 3],
      ["generator", 1],
      ["generator", 2],
      ["induction", 1],
      ["induction", 2],
    ] as const) {
      walk(counts(100).map((t): At => [at[0], at[1], t]));
    }
  });

  void test("what to do is in a red bar, whole, with where it is from", () => {
    const [bar] = of(["safety", 0], "rightNow", "bar");
    const [red, green, blue] = bar!.fill!;
    assert.ok(red > 2 * green && red > 2 * blue);
    assert.match(
      E.FIRST,
      /Go to an emergency room now\. Trouble breathing: call 911\./,
    );
    const cards = E.CARDS.map((c) => c.says.join(" ")).join(" ");
    assert.match(cards, /only belly ache, fever or vomiting/);
    assert.match(cards, /6 inches \(15 cm\)/);
    assert.match(said(["safety", 0]), /go by your own country's advice/);
    const all = `${STEPS.map(said).join(" ")} ${cards}`;
    assert.doesNotMatch(
      all,
      /\b(deadly|deaths?|die[sd]?|kill\w*|round|In truth|likelier)\b/i,
    );
  });

  void test("no word touches another, and no shape lies on one", () => {
    const LINES = /^(title|said|saidToo|urgent|first|note|name|line\d)$/;
    const under =
      /\/(bar|paper|page\d?|leftHalf|rightHalf|blockFace|card|case|ocean|sea|landMap|iceMap|globe\d?\/\w+|patches\d|page\d?Rim)$/;
    for (const at of ALL) {
      const frame = frameAt(at).marks.filter((m) => m.opacity > 0.05);
      const keys = textKeys(elsAt(at));
      const isText = (m: Mark): boolean =>
        keys.some((k) => `/${m.key}/`.includes(`${k}/`));
      const boxes = keys.flatMap((k) => {
        const l = frame
          .filter((m) => `/${m.key}/`.includes(`${k}/`))
          .flatMap(outlines);
        return l.length === 0 ? [] : [{ k, x: span(l, 0), y: span(l, 1) }];
      });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const both = [a, b].every(({ k }) =>
            LINES.test(k.split("/").at(-1)!),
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
      for (const m of frame) {
        if (under.test(`/${m.key}`) || isText(m)) {
          continue;
        }
        const l = outlines(m);
        const by = m.width / 2;
        const [mx, my] = [span(l, 0), span(l, 1)];
        for (const b of boxes) {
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
        e.kind === "text"
          ? [e.size ?? 0]
          : e.kind === "group"
            ? sizes(e.children)
            : [],
      );
    const [x0, y0, x1, y1] = E.MAGNET_BOUNDS;
    for (const at of ALL) {
      assert.deepEqual(issues(frameAt(at)), [], at.join(" "));
      assert.ok(Math.min(...sizes(elsAt(at))) >= 0.24);
      // The map's land runs on past the circle it is cut to.
      const drawn = frameAt(at)
        .marks.filter((m) => !/Map$/.test(m.key))
        .flatMap(outlines);
      const [x, y] = [span(drawn, 0), span(drawn, 1)];
      assert.ok(
        x[0] >= x0 && x[1] <= x1 && y[0] >= y0 && y[1] <= y1,
        `${at.join(" ")}: ${x.join(" ")} ${y.join(" ")}`,
      );
    }
  });

  void test("refuses a step that isn't there, in words for its author", () => {
    const why = (props: Record<string, unknown>): string =>
      JSON.stringify(draw(USE, props).issues[0] ?? "");
    assert.match(why({ step: 9 }), /goes from 0 to 4/);
    assert.match(why({ shows: "safety", step: 1 }), /is only 0/);
  });
});
