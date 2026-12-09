import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { parseColor } from "../src/color.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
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
import { STANDARD_COMPONENTS, axes } from "../src/std.ts";
import { component, z } from "../src/component.ts";
import type { GroupElement } from "../src/element.ts";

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
    const dot = box(mark(f, "p/points/a/dot"));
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

/** An expression's value, with params and no anchors. */
function ev(src: string, params: Record<string, Value> = {}): Value {
  return evaluate(parse(src), {
    param: (n) => params[n],
    ref: () => {
      throw new ExprError("no refs");
    },
  });
}

/** The middle of a mark's box. */
function middle(m: Mark): Vec {
  const b = box(m);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

/** What a text element reads, from its glyph marks in order. */
function reads(f: Frame, key: string): string {
  return f.marks
    .filter((m) => m.key.startsWith(`${key}/`) && m.glyph !== undefined)
    .map((m) => m.glyph)
    .join("");
}

void suite("Plot readings, axes, asymptotes and bars", () => {
  void test("interp reads figures between them, in either form", () => {
    const figures = "[[0, 59], [7, 0], [365, -100]]";
    near(ev(`interp(${figures}, 3.5)`) as number, 29.5);
    // numpy's order, x then the xs then the ys, as a session wrote it.
    near(
      ev("interp(s, [0, 1, 2, 3, 4, 5], [0, 0.25, 3.25, 4.5, 24.5, 25])", {
        s: 2.5,
      }) as number,
      3.875,
    );
    // Unsorted points read the same; past either end, the end holds.
    near(ev("interp([[7, 0], [0, 59]], 3.5)") as number, 29.5);
    assert.equal(ev(`interp(${figures}, -1)`), 59);
    assert.equal(ev(`interp(${figures}, 400)`), -100);
    // Read as a log axis draws it: 10 is halfway from 1 to 100.
    near(ev("interp([[1, 0], [100, 10]], 10, {xLog: true})") as number, 5);
    near(ev("interp([[1, 0], [100, 10]], 10)") as number, 10 * (9 / 99));
    near(ev("interp([[0, 1], [2, 100]], 1, {yLog: true})") as number, 10);
    assert.throws(
      () => ev("interp(1, [0, 1, 2], [3, 4])"),
      /interp\(x, xs, ys\) has 3 xs and 2 ys; give one y for each x/,
    );
    assert.throws(
      () => ev("interp([[0, 1], [10, 2]], 5, {xLog: true})"),
      /on a log x axis every x must be above 0, and the series has x = 0/,
    );
    assert.throws(
      () => ev("interp([[0, 1], [10]], 5)"),
      /interp\(points, x\) takes a list of \[x, y\] points.*a point is \[10\]/,
    );
    assert.throws(
      () => ev("interp([[0, 1], [10, 2]], 5, 3)"),
      /the last may only be options such as \{xLog: true\}, not 3/,
    );
  });

  void test("converts units for a readout, Fahrenheit with Celsius beside it", () => {
    near(ev("convert(212, 'F', 'C')") as number, 100, 1e-9);
    near(ev("convert(-40, '°F', 'degC')") as number, -40, 1e-9);
    near(ev("convert(0, 'C', 'K')") as number, 273.15, 1e-9);
    near(ev("convert(1, 'mi', 'km')") as number, 1.609344, 1e-12);
    assert.equal(ev("dual(-160, 'F', 'C', 0)"), "-160 °F (-107 °C)");
    // A value that rounds to nothing is "0", never "-0".
    assert.equal(ev("dual(31.6, 'F', 'C', 0)"), "32 °F (0 °C)");
    // Without places, three significant figures.
    assert.equal(ev("dual(12.34, 'F', 'C')"), "12.3 °F (-10.9 °C)");
    assert.throws(
      () => ev("convert(1, 'F', 'km')"),
      /convert\(\): cannot convert "F", a temperature, to "km", a length/,
    );
    assert.throws(
      () => ev("convert(1, 'KG', 'lb')"),
      /no unit "KG"; did you mean "kg"\?/,
    );
  });

  void test("puts a point on a curve by its x, on the line as drawn", () => {
    const series = [
      [1, 0],
      [10, 40],
      [1000, 100],
    ];
    const f = run([
      {
        id: "p",
        use: "Plot",
        props: {
          x: [1, 1000],
          y: [0, 100],
          xLog: true,
          f: [{ name: "s", data: series }],
          points: { now: { x: 100, on: "s" } },
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    // 100 is halfway from 10 to 1000 on a log axis, so the line drawn
    // straight between them there is halfway from 40 to 100: 70.
    const where: Vec = [(2 / 3) * 7 - 3.5, 0.7 * 4.5 - 2.25];
    const dot = middle(mark(f, "p/points/now/dot"));
    near(dot[0], where[0], 1e-9);
    near(dot[1], where[1], 1e-9);
    const anchor = f.nodes.get("p")!.anchors.now!;
    near(anchor[0], where[0], 1e-9);
    near(anchor[1], where[1], 1e-9);
    // interp with the plot's axes reads what the point shows.
    near(
      ev("interp(s, 100, {xLog: true})", { s: series }) as number,
      70,
      1e-12,
    );
    // On a formula, its value.
    const g = plot({
      f: [{ name: "sq", f: "x^2 / 2" }],
      points: { a: { x: 1.5, on: "sq" } },
    });
    const a = middle(mark(g, "p/points/a/dot"));
    near(a[0], at(1.5, 1.125)[0], 1e-9);
    near(a[1], at(1.5, 1.125)[1], 1e-9);
  });

  void test("warns where one of its own curves runs through a point's label (#153)", () => {
    // As reported: a log-log Plot whose dashed curve ran through the
    // label of a point at x = 18, and nothing said so.
    const crossed = run([
      {
        id: "p",
        use: "Plot",
        props: {
          x: [1, 100],
          y: [1, 1000],
          xLog: true,
          yLog: true,
          width: 9,
          height: 5.5,
          f: [
            { f: "x^1.5", name: "fast" },
            { f: "3*x", dash: [0.12, 0.08] },
          ],
          lines: [{ from: [1, 70], to: [100, 70] }],
          points: { m: { x: 18, y: 40, label: "grows with m" } },
        },
      },
    ]);
    assert.deepEqual(errors(crossed), []);
    assert.deepEqual(
      warnings(crossed).filter((w) => w.includes("grows with m")),
      [
        'node "p": prop "points": point "m"\'s label "grows with m" is crossed by curve "fast", curve f[1] and lines[0]; give it "labelSide": "right", which is clear, or move the point',
      ],
    );
    // A label beside the end of the curve its point sits on, and a
    // curve's own label at its end, are clear by design.
    const clear = run([
      {
        id: "p",
        use: "Plot",
        props: {
          x: [0, 4],
          y: [0, 2],
          f: [
            { f: "x / 2", name: "up", to: 3, label: "climbs" },
            { f: "2 - x / 2", name: "down", from: 1 },
          ],
          points: {
            end: { x: 3, on: "up", label: "here", labelSide: "right" },
            top: { x: 1, on: "down", label: "starts", labelSide: "above" },
            low: { x: 0.3, y: 1.8, label: "quiet" },
          },
        },
      },
    ]);
    assert.deepEqual(errors(clear), []);
    assert.deepEqual(warnings(clear), []);
    // A curve through its own point passes the near end of the label
    // beside it, by design, as at a peak; running on through a letter
    // of it, as up a flank, it strikes it.
    const bell = (label: Record<string, unknown>) =>
      plot({
        f: [{ f: "1.6 * exp(-2 * (x - 2)^2)", name: "bell" }],
        points: { a: { on: "bell", ...label } },
      });
    assert.deepEqual(
      warnings(bell({ x: 2, label: "reading z", labelSide: "right" })),
      [],
    );
    assert.deepEqual(warnings(bell({ x: 2.5, label: "width: P" })), [
      'node "p": prop "points": point "a"\'s label "width: P" is crossed by curve "bell"; give it "labelSide": "right", which is clear, or move the point',
    ]);
    // Every crossed label is named, in the one warning the prop keeps.
    const two = plot({
      f: "x / 2",
      points: {
        a: { x: 1, y: 0.4, label: "first label" },
        b: { x: 3, y: 1.4, label: "second label" },
      },
    });
    const both = warnings(two).filter((w) => w.includes("is crossed by"));
    assert.equal(both.length, 1);
    assert.match(
      both[0]!,
      /point "a"'s label "first label" is crossed by curve f; .*; point "b"'s label "second label" is crossed by curve f; /,
    );
    // When no side is clear, it says to move the point.
    const boxed = plot({
      f: ["0.75", "1.05"],
      lines: [
        { from: [1.5, 0], to: [1.5, 2] },
        { from: [2.5, 0], to: [2.5, 2] },
      ],
      points: { mid: { x: 2, y: 0.9, label: "hemmed in on all sides" } },
    });
    assert.match(
      warnings(boxed).join("\n"),
      /point "mid"'s label "hemmed in on all sides" is crossed by curve f\[1\], lines\[0\] and lines\[1\]; no side of the point is clear, so move the point, or end the curves before it with "from" or "to"$/m,
    );
  });

  void test("says why a point cannot sit on a curve", () => {
    const curves = [
      {
        name: "s",
        data: [
          [0, 0],
          [2, 1],
        ],
      },
      { name: "loop", xy: "[cos(t), sin(t)]", t: [0, 6.283] },
    ];
    const at = (point: Record<string, unknown>) =>
      plot({ f: curves, points: { now: point } });
    assert.match(
      errors(at({ x: 1, on: "nope" })).join("\n"),
      /point "now": no curve is named "nope"; the curves named are "s", "loop"/,
    );
    assert.match(
      errors(at({ x: 1, on: "loop" })).join("\n"),
      /curve "loop" is a curve in t, which may pass one x many times/,
    );
    assert.match(
      errors(at({ x: 1 })).join("\n"),
      /point "now": give its "y", or "on": the name of a curve/,
    );
    const past = at({ x: 3, on: "s" });
    assert.deepEqual(errors(past), []);
    assert.match(
      warnings(past).join("\n"),
      /point "now" is at x = 3, where curve "s" is not drawn \(its data runs from x = 0 to 2\), so it is not drawn/,
    );
    assert.equal(
      past.marks.filter((m) => m.key.startsWith("p/points/now/")).length,
      0,
    );
    assert.match(
      warnings(at({ x: 1, y: 2, on: "s" })).join("\n"),
      /point "now" sits "on" curve "s", which gives its y, so its "y" is ignored/,
    );
  });

  void test("places an axis at the bottom, the top or a value", () => {
    const shaft = (f: Frame) => box(mark(f, "p/axes/xAxis/shaft"));
    const y = { y: [-2, 2] };
    near(shaft(plot({ ...y })).y0, 0, 0.05);
    const bottom = plot({ ...y, xAxisAt: "bottom" });
    near(shaft(bottom).y0, -2.25, 0.05);
    const origin = bottom.nodes.get("p")!.anchors.origin!;
    near(origin[1], -2.25, 1e-9);
    // At the top, the numbers go above the axis, outside the plot.
    const top = plot({ ...y, xAxisAt: "top", xStep: 1, numbers: true });
    near(shaft(top).y1, 2.25, 0.05);
    const number = box(mark(top, "p/axes/ticks/x1n/1"));
    assert.ok(number.y0 > 2.25, `the number sits at ${number.y0}`);
    const beyond = plot({ ...y, xAxisAt: 5, yAxisAt: "left" });
    assert.match(
      warnings(beyond).join("\n"),
      /xAxisAt is 5, outside the y range \[-2, 2\], so the axis is drawn at its high end/,
    );
    near(box(mark(beyond, "p/axes/yAxis/shaft")).x0, -3.5, 0.05);
  });

  void test("numbers its ticks unless told not to, in a Plot and in axes()", () => {
    const numbered = plot({ xStep: 1, yStep: 1 });
    assert.ok(
      numbered.marks.some((m) => m.key.startsWith("p/axes/ticks/x1n/")),
    );
    assert.ok(
      numbered.marks.some((m) => m.key.startsWith("p/axes/ticks/y1n/")),
    );
    const bare = plot({ xStep: 1, yStep: 1, numbers: false });
    assert.ok(bare.marks.some((m) => m.key === "p/axes/ticks/x1"));
    assert.equal(
      bare.marks.some((m) => /^p\/axes\/ticks\/[xy]\d+n\//.test(m.key)),
      false,
    );
    const ticks = (o: Parameters<typeof axes>[0]) =>
      (axes(o).el.children.find((c) => c.key === "ticks") as GroupElement)
        .children;
    const o = { x: [0, 4] as const, y: [0, 2] as const, width: 4, height: 2 };
    assert.ok(ticks({ ...o, xStep: 1 }).some((t) => t.key === "x1n"));
    assert.equal(
      ticks({ ...o, xStep: 1, numbers: false }).some((t) => t.kind === "text"),
      false,
    );
  });

  void test("keeps the x label clear of the number at the axis's end, and out of the data", () => {
    const Chart = component({
      props: z.object({ y: z.tuple([z.number(), z.number()]) }),
      render: (p) =>
        axes({
          x: [0, 10],
          y: p.y,
          width: 6,
          height: 4,
          xStep: 2,
          yStep: 2,
          xLabel: "time (s)",
          yLabel: "speed",
        }).el,
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Chart", Chart]]);
    const chart = (y: [number, number]) =>
      evaluateScene(
        {
          name: "test",
          nodes: [{ id: "c", use: "Chart", props: { y } }],
          params: {},
          camera: {},
        },
        library,
        shaper,
      );
    const boxOf = (f: Frame, prefix: string): Box =>
      f.marks
        .filter((m) => m.key.startsWith(prefix))
        .map(box)
        .reduce((a, b) => ({
          x0: Math.min(a.x0, b.x0),
          y0: Math.min(a.y0, b.y0),
          x1: Math.max(a.x1, b.x1),
          y1: Math.max(a.y1, b.y1),
        }));
    const apart = (a: Box, b: Box) =>
      a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;
    // Along the foot of the plot: under the row of numbers, ending at
    // the axis's tip.
    const foot = chart([0, 8]);
    const ten = boxOf(foot, "c/axes/ticks/x5n/");
    const label = boxOf(foot, "c/axes/xLabel/");
    assert.ok(label.y1 < ten.y0, "under the numbers");
    near(label.x1, boxOf(foot, "c/axes/xAxis/head").x1, 0.06);
    // Across the middle, where under the numbers is inside the data:
    // on past the number, an em clear of it, so the two read apart.
    const middle = chart([-4, 8]);
    const end = boxOf(middle, "c/axes/ticks/x5n/");
    const past = boxOf(middle, "c/axes/xLabel/");
    assert.ok(past.x0 - end.x1 > 0.25, `${past.x0 - end.x1} apart`);
    assert.ok(past.x0 > boxOf(middle, "c/axes/xAxis/head").x1);
    // The y label keeps clear of the ticks and numbers either way.
    for (const [f, top] of [
      [foot, "y4"],
      [middle, "y6"],
    ] as const) {
      const y = boxOf(f, "c/axes/yLabel/");
      for (const k of [`c/axes/ticks/${top}`, "c/axes/yAxis/head"]) {
        assert.ok(apart(y, boxOf(f, k)), k);
      }
      assert.ok(
        apart(boxOf(f, "c/axes/xLabel/"), boxOf(f, "c/axes/ticks/x5n/")),
      );
    }
  });

  void test("ticks at chosen values, labeled in words", () => {
    const f = run([
      {
        id: "p",
        use: "Plot",
        props: {
          x: [0.1, 3650],
          y: [0, 1],
          xLog: true,
          xLabel: "without sunlight",
          xTicks: [
            { value: 7, label: "1 week" },
            { value: 365, label: "1 year" },
            3650,
            5000,
          ],
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    assert.equal(reads(f, "p/axes/ticks/xt7n"), "1week");
    assert.equal(reads(f, "p/axes/ticks/xt365n"), "1year");
    // A tick given as a number is labeled with it.
    assert.equal(reads(f, "p/axes/ticks/xt3650n"), "3650");
    // Chosen ticks replace the powers of ten.
    assert.equal(
      f.marks.filter((m) => m.key.startsWith("p/axes/ticks/xL")).length,
      0,
    );
    assert.match(
      warnings(f).join("\n"),
      /xTicks at 5000 lies outside the x range \[0.1, 3650\], so it is not drawn/,
    );
    // The axis's label moves clear of the number at the axis's end: on
    // an axis along the plot's foot, under the numbers, ending at the
    // axis's tip, rather than on from the number as one phrase.
    const end = f.marks
      .filter((m) => m.key.startsWith("p/axes/ticks/xt3650n/"))
      .map(box);
    const label = f.marks
      .filter((m) => m.key.startsWith("p/axes/xLabel/"))
      .map(box);
    assert.ok(
      Math.max(...label.map((b) => b.y1)) < Math.min(...end.map((b) => b.y0)),
      "the x label sits under the last tick's number",
    );
    const tip = box(mark(f, "p/axes/xAxis/head"));
    near(Math.max(...label.map((b) => b.x1)), tip.x1, 0.06);
    const crowded = run([
      {
        id: "p",
        use: "Plot",
        props: {
          x: [1, 100],
          y: [0, 1],
          xLog: true,
          width: 3,
          xStep: 5,
          xTicks: [
            { value: 2, label: "two days" },
            { value: 3, label: "three days" },
          ],
        },
      },
    ]);
    const said = warnings(crowded).join("\n");
    assert.match(said, /xTicks "two days" and "three days" overlap/);
    assert.match(said, /xStep is ignored beside xTicks/);
  });

  void test("draws an asymptote across the plot, or past its edge across a break", () => {
    const inside = plot({ asymptotes: [{ y: 1.5, label: "cap" }] });
    assert.deepEqual(errors(inside), []);
    const level = vertices(mark(inside, "p/asymptotes/a0/line"));
    assert.deepEqual(
      level.map(([x, y]) => [+x.toFixed(9), +y.toFixed(9)]),
      [at(0, 1.5), at(4, 1.5)].map(([x, y]) => [+x.toFixed(9), +y.toFixed(9)]),
    );
    assert.equal(reads(inside, "p/asymptotes/a0/label"), "cap");
    // Below the range: past the bottom edge, the axis carried out to
    // it across a break, its number at a tick there.
    const floor = plot({
      numbers: true,
      asymptotes: [{ y: -400, label: "floor", name: "floor" }],
    });
    assert.deepEqual(errors(floor), []);
    const line = box(mark(floor, "p/asymptotes/floor/line"));
    near(line.y0, -2.25 - 0.8, 1e-9);
    for (const part of ["rest", "on", "break/s0", "break/s1", "tick"]) {
      mark(floor, `p/asymptotes/floor/axis/${part}`);
    }
    assert.equal(reads(floor, "p/asymptotes/floor/axis/number"), "-400");
    // A name makes it a part.
    const parts = partMarks("p", "floor", floor.nodes.get("p")!, floor.marks);
    assert.ok(Array.isArray(parts) && parts.length > 0);
    const log = run([
      {
        id: "p",
        use: "Plot",
        props: { x: [1, 10], y: [1, 10], yLog: true, asymptotes: [{ y: 0 }] },
      },
    ]);
    assert.match(
      warnings(log).join("\n"),
      /asymptotes\[0\] at y = 0 has no place on a log axis/,
    );
    assert.match(
      errors(plot({ asymptotes: [{ x: 1, y: 1 }] })).join("\n"),
      /asymptotes\[0\] gives both "x" and "y"/,
    );
  });

  void test("draws bars from the axis, from the low end of a log axis", () => {
    const f = run([
      {
        id: "p",
        use: "Plot",
        props: {
          x: [1, 1e4],
          y: [0, 3],
          xLog: true,
          bars: [{ y: 1, to: 100, label: "a hundred", name: "h" }],
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    // From the left end, 1, to 100, halfway along four decades.
    const bar = box(mark(f, "p/bars/h/bar"));
    near(bar.x0, -3.5, 1e-9);
    near(bar.x1, 0, 1e-9);
    near((bar.y0 + bar.y1) / 2, -0.75, 1e-9);
    near(bar.y1 - bar.y0, 0.4, 1e-9);
    assert.equal(reads(f, "p/bars/h/label"), "ahundred");
    const lit = partMarks("p", "h", f.nodes.get("p")!, f.marks);
    assert.ok(Array.isArray(lit) && lit.length > 1, "the bar and its label");
    // Up from y = 0 on a linear axis, cut at the edge past the range.
    const up = plot({
      bars: [
        { x: 2, to: 1.5 },
        { x: 3, to: 5 },
      ],
    });
    const rising = box(mark(up, "p/bars/b0/bar"));
    near(rising.y0, -2.25, 1e-9);
    near(rising.y1, at(2, 1.5)[1], 1e-9);
    near((rising.x0 + rising.x1) / 2, at(2, 0)[0], 1e-9);
    near(box(mark(up, "p/bars/b1/bar")).y1, 2.25, 1e-9);
    assert.match(
      warnings(up).join("\n"),
      /bars\[1\] runs to 5, past the plot's y range of 0 to 2, so it is cut at the edge/,
    );
    assert.match(
      errors(plot({ bars: [{ to: 1 }] })).join("\n"),
      /bars\[0\] gives neither "x" and "y"/,
    );
  });

  void test("a point's drawing is a part, so a line can pulse it", () => {
    const f = plot({ points: { now: { x: 1, y: 1, label: "now" } } });
    const lit = partMarks("p", "now", f.nodes.get("p")!, f.marks);
    assert.ok(Array.isArray(lit), typeof lit === "string" ? lit : "");
    assert.ok(lit.some((m) => m.key === "p/points/now/dot"));
    // Its anchor is still the point itself.
    assert.deepEqual(f.nodes.get("p")!.anchors.now, at(1, 1));
  });
});
