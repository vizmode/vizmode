import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { parseColor } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Value } from "../src/expr.ts";
import { ExprError, evaluate, parse } from "../src/expr.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { apply, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import {
  PRIME_LIMIT,
  chebyshevPsi,
  isPrime,
  logIntegral,
  mangoldt,
  primePi,
  zeta,
} from "../src/numbers.ts";
import { pathBounds } from "../src/path.ts";
import { logLabel, logTicks } from "../src/plotting.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], params: Scene["params"] = {}): Frame {
  return evaluateScene(
    { name: "test", nodes, params, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

/** A plot at the origin, x [0, 4] and y [0, 2] on 7 by 4.5. */
function plot(props: Record<string, unknown>, params: Scene["params"] = {}) {
  return run(
    [{ id: "p", use: "Plot", props: { x: [0, 4], y: [0, 2], ...props } }],
    params,
  );
}

/** Where (x, y) of that plot lands in the scene. */
const at = (x: number, y: number): Vec => [1.75 * x - 3.5, 2.25 * y - 2.25];

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(
    m !== undefined,
    `no mark ${key}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  return m;
}

function box(m: Mark): Box {
  return transformBox(m.matrix, pathBounds(m.path));
}

/** Every point a mark's path passes through, ends of segments only. */
function vertices(m: Mark): Vec[] {
  return m.path.flatMap((sub) => {
    const out: Vec[] = [];
    for (let i = 0; i < sub.pts.length; i += i === 0 ? 2 : 6) {
      const j = i === 0 ? 0 : i + 4;
      if (j + 1 < sub.pts.length) {
        out.push(apply(m.matrix, sub.pts[j]!, sub.pts[j + 1]!));
      }
    }
    return out;
  });
}

void suite("special functions", () => {
  void test("zeta matches known values, on and off the critical line", () => {
    const cases: [Vec, Vec][] = [
      [
        [2, 0],
        [Math.PI ** 2 / 6, 0],
      ],
      [
        [0.5, 0],
        [-1.4603545088095868, 0],
      ],
      [
        [-1, 0],
        [-1 / 12, 0],
      ],
      [
        [0.5, 10],
        [1.544895220296753, -0.1153364652712734],
      ],
      [
        [0.5, 40],
        [0.793044952561929, -1.041274614651065],
      ],
      [
        [2, 3],
        [0.798021985146276, -0.1137443080529385],
      ],
      [
        [-3.5, 2],
        [-0.003560979964919072, 0.04262253731477641],
      ],
    ];
    for (const [s, want] of cases) {
      const got = zeta(s);
      near(got[0], want[0], 1e-11);
      near(got[1], want[1], 1e-11);
    }
    // The first zero, and the trivial zero at -2.
    const z1 = zeta([0.5, 14.134725141734693]);
    assert.ok(Math.hypot(...z1) < 1e-12);
    assert.ok(Math.abs(zeta([-2, 0])[0]) < 1e-12);
    // Far up the line it stays accurate.
    const far = zeta([0.5, 1000]);
    near(far[0], 0.3563343671943961, 1e-8);
    near(far[1], 0.9319978312329937, 1e-8);
    assert.ok(zeta([1, 0]).every(Number.isNaN), "the pole");
  });

  void test("count the primes, weigh them and find them", () => {
    assert.equal(primePi(1), 0);
    assert.equal(primePi(2), 1);
    assert.equal(primePi(100), 25);
    assert.equal(primePi(1e6), 78498);
    near(chebyshevPsi(100), 94.0453112293574, 1e-9);
    assert.equal(chebyshevPsi(1.5), 0);
    near(mangoldt(8), Math.log(2));
    assert.equal(mangoldt(12), 0);
    assert.equal(mangoldt(7.5), 0);
    assert.equal(isPrime(97), 1);
    assert.equal(isPrime(91), 0);
    near(logIntegral(2), 1.045163780117493, 1e-12);
    near(logIntegral(1e6), 78627.54915946217, 1e-6);
    near(logIntegral(0.5), -0.3786710430610879, 1e-12);
    assert.ok(Number.isNaN(logIntegral(1)));
  });

  void test("are in expressions, a complex number as a point", () => {
    const ev = (src: string, params: Record<string, Value> = {}) =>
      evaluate(parse(src), {
        param: (n) => params[n],
        ref: () => {
          throw new ExprError("no refs");
        },
      });
    const z = ev("zeta([0.5, t])", { t: 10 }) as number[];
    near(z[0]!, 1.544895220296753, 1e-11);
    near(ev("zeta(2)") as number, Math.PI ** 2 / 6, 1e-12);
    near(
      ev("zeta([0.5, t]).y", { t: 10 }) as number,
      -0.1153364652712734,
      1e-11,
    );
    assert.equal(ev("primepi(30)"), 10);
    near(ev("psi(100) - 100") as number, -5.9546887706426, 1e-9);
    assert.throws(
      () => ev("primepi(1e9)"),
      (e: unknown) =>
        e instanceof ExprError &&
        e.message.includes(`reaches ${PRIME_LIMIT.toLocaleString("en-US")}`) &&
        e.message.includes("pass the values as data"),
    );
    assert.throws(
      () => ev("zeta([1, 2, 3])"),
      /zeta\(\) takes a number, or a complex number as a point \[re, im\]/,
    );
  });
});

void suite("Plot beyond y = f(x)", () => {
  void test("draws a curve in t, clipped to the plot, revealed by t", () => {
    // A circle of radius 1 about (2, 1), half of it outside the top.
    const f = plot(
      {
        f: [
          { x: "2 + cos(t)", y: "1.5 + sin(t)", t: [0, 6.2832] },
          { xy: "[2 + cos(t), 1 + sin(t)]", t: [0, 6.2832], to: { $: "T" } },
        ],
      },
      { T: { value: Math.PI / 2 } },
    );
    assert.deepEqual(errors(f), []);
    const whole = mark(f, "p/f0");
    // Clipped at y = 2: nothing above the top edge, and the arc is cut.
    near(box(whole).y1, at(0, 2)[1], 1e-9);
    assert.ok(whole.path.length >= 1);
    for (const [x, y] of vertices(whole)) {
      const dx = (x - at(2, 0)[0]) / 1.75;
      const dy = (y - at(0, 1.5)[1]) / 2.25;
      assert.ok(
        Math.abs(Math.hypot(dx, dy) - 1) < 1e-3 || y >= at(0, 2)[1] - 1e-9,
      );
    }
    // Revealed up to t = pi/2: from (3, 1) round to (2, 2).
    const quarter = vertices(mark(f, "p/f1"));
    near(quarter[0]![0], at(3, 1)[0], 1e-9);
    near(quarter.at(-1)![0], at(2, 2)[0], 1e-6);
    near(quarter.at(-1)![1], at(2, 2)[1], 1e-6);
  });

  void test("says what a curve in t is missing, or gives wrong", () => {
    const err = (entry: Record<string, unknown>) =>
      errors(plot({ f: [entry] })).join("\n");
    assert.match(
      err({ xy: "[t, t]" }),
      /f\[0\] is a curve in t: give "t": \[from, to\]/,
    );
    assert.match(
      err({ xy: "t", t: [0, 1] }),
      /f\[0\] gives 0 at t = 0, not a point \[x, y\]/,
    );
    assert.match(err({ x: "t", t: [0, 1] }), /f\[0\] gives "x" alone/);
    assert.match(err({ t: [0, 1] }), /f\[0\] draws nothing; give one of "f"/);
    assert.match(
      err({ f: "x", data: [[0, 0]] }),
      /f\[0\] mixes formula and data/,
    );
    assert.match(err({ xy: "[t, ", t: [0, 1] }), /f\[0\]\.xy "\[t, "/);
  });

  void test("draws a series of points as given, revealed by x", () => {
    const data = [
      [0, 0],
      [1, 1],
      [2, 0.5],
      [3, 1.5],
      [4, 1],
    ];
    const f = plot(
      { f: [{ data, to: { $: "X" }, dots: true }] },
      { X: { value: 2.5 } },
    );
    assert.deepEqual(errors(f), []);
    const pts = vertices(mark(f, "p/f0"));
    // Straight between the points, cut at x = 2.5 halfway up to 1.5.
    assert.deepEqual(
      pts.map(([x, y]) => [+x.toFixed(9), +y.toFixed(9)]),
      [at(0, 0), at(1, 1), at(2, 0.5), at(2.5, 1)].map(([x, y]) => [
        +x.toFixed(9),
        +y.toFixed(9),
      ]),
    );
    // A dot at each point shown, in the curve's color.
    const dots = f.marks.filter((m) => m.key.startsWith("p/f0-dots/"));
    assert.equal(dots.length, 3);
    assert.deepEqual(dots[0]!.fill, parseColor("blue"));
    // Dots alone, with no line.
    const bare = plot({ f: [{ data, dots: 0.1, line: false }] });
    assert.equal(mark(bare, "p/f0").path.length, 0);
    assert.equal(
      bare.marks.filter((m) => m.key.startsWith("p/f0-dots/")).length,
      5,
    );
  });

  void test("draws a series or a formula as steps, its jumps exact", () => {
    const series = plot({
      f: [
        {
          data: [
            [0, 0],
            [1, 1],
            [3, 2],
          ],
          steps: true,
        },
      ],
    });
    assert.deepEqual(
      vertices(mark(series, "p/f0")).map(([x, y]) => [
        +x.toFixed(9),
        +y.toFixed(9),
      ]),
      [at(0, 0), at(1, 0), at(1, 1), at(3, 1), at(3, 2)].map(([x, y]) => [
        +x.toFixed(9),
        +y.toFixed(9),
      ]),
    );
    // pi(x) on [0, 20]: it rises at each prime, straight up.
    const f = run([
      {
        id: "p",
        use: "Plot",
        props: {
          x: [0, 20],
          y: [0, 10],
          f: [{ f: "primepi(x)", steps: true }],
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const pts = vertices(mark(f, "p/f0"));
    const toX = (sx: number) => ((sx + 3.5) / 7) * 20;
    const risers: number[] = [];
    for (let i = 1; i < pts.length; i++) {
      if (
        Math.abs(pts[i]![0] - pts[i - 1]![0]) < 1e-12 &&
        pts[i]![1] > pts[i - 1]![1]
      ) {
        risers.push(toX(pts[i]![0]));
      }
    }
    assert.deepEqual(
      risers.map((x) => Math.round(x * 1e6) / 1e6),
      [2, 3, 5, 7, 11, 13, 17, 19],
    );
  });

  void test("shades a strip, a band, a side of a curve, and between two", () => {
    const f = plot({
      regions: {
        strip: { x: [1, 2], color: "teal", label: "strip" },
        band: { y: [0.5, 1] },
        under: { below: "x / 2", x: [0, 2] },
        lens: { between: ["x / 2", "2 - x / 2"] },
      },
    });
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const strip = mark(f, "p/regions/strip/p0");
    const sb = box(strip);
    near(sb.x0, at(1, 0)[0]);
    near(sb.x1, at(2, 0)[0]);
    near(sb.y0, at(0, 0)[1]);
    near(sb.y1, at(0, 2)[1]);
    assert.equal(strip.opacity, 0.25);
    assert.equal(strip.stroke, null);
    assert.deepEqual(strip.fill, parseColor("teal"));
    const label = f.marks.filter((m) =>
      m.key.startsWith("p/regions/strip/label/"),
    );
    assert.ok(label.length > 0);
    near(box(mark(f, "p/regions/band/p0")).y0, at(0, 0.5)[1]);
    // Under x / 2 from 0 to 2: a triangle reaching up to 1 at x = 2.
    const under = box(mark(f, "p/regions/under/p0"));
    near(under.y1, at(0, 1)[1], 1e-9);
    near(under.x1, at(2, 0)[0], 1e-9);
    // Between two lines that cross at x = 2: one piece each side.
    assert.ok(f.marks.some((m) => m.key === "p/regions/lens/p1"));
    near(box(mark(f, "p/regions/lens/p0")).x1, at(2, 0)[0], 1e-9);
    near(box(mark(f, "p/regions/lens/p1")).x0, at(2, 0)[0], 1e-9);
    // Regions go under the axes and the curves.
    const order = f.marks.map((m) => m.key);
    assert.ok(
      order.indexOf("p/regions/strip/p0") < order.indexOf("p/axes/xAxis/shaft"),
    );
  });

  void test("warns of a region with no limits, which shades everything", () => {
    const f = plot({ regions: { all: { color: "red" } } });
    assert.match(
      warnings(f).join("\n"),
      /regions\.all gives no limits, so it shades the whole plot/,
    );
  });

  void test("lets labels and numbers lie across a region's edge", () => {
    // The tick number "1" sits on the strip's edge, and the label runs
    // past its sides: a wash is not a box they overflow.
    const f = plot({
      xStep: 1,
      numbers: true,
      regions: { s: { x: [1, 1.2], label: "a long label" } },
    });
    assert.deepEqual(
      warnings(f).filter((w) => w.includes("past the edge")),
      [],
    );
  });

  void test("makes either axis logarithmic, ticked at powers of ten", () => {
    const f = run([
      {
        id: "p",
        use: "Plot",
        props: {
          x: [1, 10000],
          y: [1, 100],
          xLog: true,
          yLog: true,
          numbers: true,
          f: "x",
          points: { a: { x: 100, y: 10 } },
          regions: { lo: { below: 10 } },
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    // 100 is halfway along 1..10^4 and 10 halfway up 1..100.
    const dot = box(mark(f, "p/points/point-a/dot"));
    near((dot.x0 + dot.x1) / 2, 0, 1e-9);
    near((dot.y0 + dot.y1) / 2, 0, 1e-9);
    // y = x is a straight line on log-log axes, ending where it leaves.
    const line = box(mark(f, "p/f0"));
    near(line.x0, -3.5, 1e-6);
    near(line.y1, 2.25, 1e-6);
    near(line.x1, 0, 1e-6);
    near(box(mark(f, "p/regions/lo/p0")).y1, 0, 1e-9);
    const numbers = f.marks
      .filter((m) => /^p\/axes\/ticks\/xL\d+n\//.test(m.key))
      .map((m) => m.key.split("/")[3]);
    assert.deepEqual(
      [...new Set(numbers)],
      ["xL0n", "xL1000n", "xL2000n", "xL3000n", "xL4000n"],
    );
    assert.equal(logLabel(1e4), "10⁴");
    assert.equal(logLabel(1000), "1000");
    assert.equal(logLabel(2e-5), "2×10⁻⁵");
    // Few decades: the 2s to 9s between; under one: 1, 2, 5 labeled.
    assert.equal(logTicks(1, 100).length, 19);
    assert.deepEqual(
      logTicks(150, 900).map((t) => t.value),
      [200, 500],
    );
  });

  void test("refuses a log axis that reaches zero, and ignores its step", () => {
    const bad = run([
      { id: "p", use: "Plot", props: { x: [0, 10], xLog: true } },
    ]);
    assert.match(
      errors(bad).join("\n"),
      /a log x axis needs its range above 0, such as \[1, 1000\]; x is \[0, 10\]/,
    );
    const stepped = run([
      {
        id: "p",
        use: "Plot",
        props: { x: [1, 10], y: [1, 10], yLog: true, yStep: 2 },
      },
    ]);
    assert.match(
      warnings(stepped).join("\n"),
      /yStep is ignored on a log axis/,
    );
  });
});
