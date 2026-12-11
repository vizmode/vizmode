/**
 * A Plot's curve labels (#196): inside the axes, in the order of their
 * curves' ends, with leaders where they must stand off, the overrides
 * and the legend, and no jump while an animate moves the curves.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { apply, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import { Player } from "../src/player.ts";
import { samplePath, stack } from "../src/plot-labels.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const WIDTH = 9;
const HEIGHT = 4.6;
/** The axes of every plot here, unplaced: centered on 0,0. */
const AXES: Box = {
  x0: -WIDTH / 2,
  y0: -HEIGHT / 2,
  x1: WIDTH / 2,
  y1: HEIGHT / 2,
};

/** The axes and the room beside them where labels may stand. */
const BESIDE: Box = { ...AXES, x1: AXES.x1 + 3 };

function plot(props: Record<string, unknown>, params = {}): Scene {
  return {
    name: "plot",
    nodes: [
      {
        id: "p",
        use: "Plot",
        props: { width: WIDTH, height: HEIGHT, ...props },
      },
    ],
    params,
    camera: {},
  };
}

/**
 * The compound-interest story's plot (0ef5b0ad): a balance at r a year,
 * prices at three percent, and the balance's real value. As r falls to
 * 0, the balance's end falls below the prices' and the three ends close
 * in near the axis.
 */
const COMPOUND = plot(
  {
    x: [0, 30],
    y: [0, 11],
    xStep: 5,
    yStep: 2,
    xLabel: "years",
    f: [
      { f: "(1 + r)^x", label: "balance", color: "green" },
      { f: "1.03^x", label: "prices", color: "red" },
      {
        f: "((1 + r) / 1.03)^x",
        label: "real value",
        color: "blue",
        dash: [0.15, 0.1],
      },
    ],
  },
  { r: { value: 0.08, min: 0, max: 0.12 } },
);

/** Three rays from one point whose ends close in, never crossing. */
const FAN = plot(
  {
    x: [0, 10],
    y: [0, 12],
    f: [
      { f: "1 + a * x", label: "steep" },
      { f: "1 + a * x / 2", label: "middling" },
      { f: "1 + a * x / 4", label: "shallow" },
    ],
  },
  { a: { value: 1, min: 0, max: 1 } },
);

function draw(
  s: Scene,
  params: Record<string, number> = {},
  travel: Record<string, [number, number]> = {},
): Frame {
  return evaluateScene(s, STANDARD_COMPONENTS, shaper, { params, travel });
}

function union(boxes: readonly Box[]): Box {
  return boxes.reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

function boxOf(m: Mark): Box {
  return transformBox(m.matrix, pathBounds(m.path));
}

/** Curve i's label's words as drawn: their box and how much they show. */
function words(
  f: Pick<Frame, "marks">,
  i: number,
): { box: Box; opacity: number } | undefined {
  const glyphs = f.marks.filter(
    (m) => m.key.startsWith(`p/f${i}-label/text/`) && m.halo !== true,
  );
  return glyphs.length === 0
    ? undefined
    : { box: union(glyphs.map(boxOf)), opacity: glyphs[0]!.opacity };
}

/** Where curve i's drawn line ends. */
function endOf(f: Pick<Frame, "marks">, i: number): Vec {
  const m = f.marks.find((k) => k.key === `p/f${i}`)!;
  const pts = m.path.at(-1)!.pts;
  return apply(m.matrix, pts.at(-2)!, pts.at(-1)!);
}

const middle = (b: Box) => (b.y0 + b.y1) / 2;

function apart(a: Box, b: Box): boolean {
  return a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;
}

/** Whether the segment from a to b meets a box. */
function meets(a: Vec, b: Vec, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [
    [-dx, a[0] - box.x0],
    [dx, box.x1 - a[0]],
    [-dy, a[1] - box.y0],
    [dy, box.y1 - a[1]],
  ] as const) {
    if (p === 0) {
      if (q < 0) {
        return false;
      }
    } else if (p < 0) {
      t0 = Math.max(t0, q / p);
    } else {
      t1 = Math.min(t1, q / p);
    }
  }
  return t0 < t1;
}

function inside(b: Box, outer: Box): boolean {
  const e = 1e-6;
  return (
    b.x0 >= outer.x0 - e &&
    b.y0 >= outer.y0 - e &&
    b.x1 <= outer.x1 + e &&
    b.y1 <= outer.y1 + e
  );
}

function warnings(f: Frame): string[] {
  return f.issues.map(formatIssue);
}

void suite("curve labels keep the order of their curves' ends", () => {
  void test("at rest, each label stands in its end's place in the order, and past no other curve's end", () => {
    for (const r of [0.08, 0.05, 0.02, 0]) {
      const f = draw(COMPOUND, { r });
      const ends = [0, 1, 2].map((i) => endOf(f, i)[1]);
      const at = [0, 1, 2].map((i) => middle(words(f, i)!.box));
      const byEnd = [0, 1, 2].sort((a, b) => ends[a]! - ends[b]!);
      const byLabel = [0, 1, 2].sort((a, b) => at[a]! - at[b]!);
      assert.deepEqual(byLabel, byEnd, `at r = ${r}`);
      // Each label lies between the ends of the curves next to its own.
      byEnd.forEach((i, j) => {
        if (j > 0) {
          assert.ok(at[i]! > ends[byEnd[j - 1]!]!, `r = ${r}: f${i} above`);
        }
        if (j < 2) {
          assert.ok(at[i]! < ends[byEnd[j + 1]!]!, `r = ${r}: f${i} below`);
        }
      });
    }
  });

  void test("as r animates to 0 and the ends close in, the labels never overlap, and fade where the order changes", () => {
    const travel: Record<string, [number, number]> = { r: [0.08, 0] };
    for (let k = 0; k <= 40; k++) {
      const r = 0.08 * (1 - k / 40);
      const f = draw(COMPOUND, { r }, travel);
      const shown = [0, 1, 2].flatMap((i) => {
        const w = words(f, i);
        return w !== undefined && w.opacity > 0.05 ? [w.box] : [];
      });
      for (let a = 0; a < shown.length; a++) {
        for (let b = a + 1; b < shown.length; b++) {
          assert.ok(apart(shown[a]!, shown[b]!), `r = ${r}: labels overlap`);
        }
      }
    }
  });

  void test("ends that close in all the way never bring two shown labels together", () => {
    // Near a = 0 the ends lie within a hair of each other, and the
    // labels are stacked another way there, so they fade on the way.
    const travel: Record<string, [number, number]> = { a: [1, 0.02] };
    for (let k = 0; k <= 40; k++) {
      const a = 1 - (0.98 * k) / 40;
      const f = draw(FAN, { a }, travel);
      const shown = [0, 1, 2].flatMap((i) => {
        const w = words(f, i)!;
        assert.ok(inside(w.box, BESIDE), `a = ${a}: inside`);
        return w.opacity > 0.05 ? [w.box] : [];
      });
      for (let i = 0; i < shown.length; i++) {
        for (let j = i + 1; j < shown.length; j++) {
          assert.ok(apart(shown[i]!, shown[j]!), `a = ${a}`);
        }
      }
    }
  });

  void test("ends that close in, with the labels stacked the same way at both ends, keep them in order all the way, none fading", () => {
    const travel: Record<string, [number, number]> = { a: [0.7, 0.4] };
    for (let k = 0; k <= 40; k++) {
      const a = 0.7 - (0.3 * k) / 40;
      const f = draw(FAN, { a }, travel);
      const boxes = [0, 1, 2].map((i) => words(f, i)!);
      for (const w of boxes) {
        assert.equal(w.opacity, 1, `a = ${a}`);
        assert.ok(inside(w.box, BESIDE), `a = ${a}: inside`);
      }
      // Steep over middling over shallow, apart.
      assert.ok(boxes[0]!.box.y0 >= boxes[1]!.box.y1 - 1e-6, `a = ${a}`);
      assert.ok(boxes[1]!.box.y0 >= boxes[2]!.box.y1 - 1e-6, `a = ${a}`);
    }
  });

  void test("the stack keeps its order and its gaps, and moves continuously with its targets", () => {
    const seps = [0.4, 0.4];
    const lo = [-2, -2, -2];
    const hi = [2, 2, 2];
    const at = stack([0, 0.1, 0.05], seps, lo, hi)!;
    assert.ok(at[1]! - at[0]! >= 0.4 - 1e-9 && at[2]! - at[1]! >= 0.4 - 1e-9);
    // Moved as little as keeps them apart: about their mean.
    assert.ok(Math.abs((at[0]! + at[1]! + at[2]!) / 3 - 0.05) < 1e-9);
    // Held inside, in order, at the bottom.
    const low = stack([-3, -3, -3], seps, lo, hi)!;
    assert.deepEqual(
      low.map((v) => Math.round(v * 1e6) / 1e6),
      [-2, -1.6, -1.2],
    );
    // A small step in a target is a small step in the stack.
    const a = stack([0, 0.3, 0.6], seps, lo, hi)!;
    const b = stack([0, 0.3001, 0.6], seps, lo, hi)!;
    assert.ok(a.every((v, j) => Math.abs(v - b[j]!) < 1e-3));
    // No room is said, not hidden.
    assert.equal(stack([0, 0, 0], [3, 3], lo, hi), null);
  });
});

void suite(
  "curve labels never move the plot's box, and sit on no stroke",
  () => {
    const cases: [string, Scene, Record<string, number>[]][] = [
      ["compound interest", COMPOUND, [{ r: 0.08 }, { r: 0.04 }, { r: 0 }]],
      [
        "a curve leaving through the top, one falling to the axis",
        plot({
          x: [0, 5],
          y: [0, 10],
          xLabel: "x",
          f: [
            { f: "exp(x)", label: "grows" },
            { f: "10 * exp(-x)", label: "decays" },
            { f: "2 * x", label: "linear" },
          ],
        }),
        [{}],
      ],
      [
        "five powers fanning out at the right edge",
        plot({
          x: [0, 1.2],
          y: [0, 2],
          f: [1, 2, 3, 4, 5].map((k) => ({ f: `x^${k}`, label: `x^${k}` })),
        }),
        [{}],
      ],
    ];
    for (const [name, s, states] of cases) {
      void test(`${name}: the box is the same in every state, holds every label within the axes' height, and no stroke runs through a letter`, () => {
        const frames = states.map((params) => draw(s, params));
        const box = frames[0]!.nodes.get("p")!.box;
        for (const [k, f] of frames.entries()) {
          assert.deepEqual(f.nodes.get("p")!.box, box, `state ${k}`);
          const marks = f.marks.filter((m) => /^p\/f\d+-label\//.test(m.key));
          assert.ok(marks.length > 0);
          const room: Box = { ...box, y0: AXES.y0, y1: AXES.y1 };
          for (const m of marks) {
            assert.ok(
              inside(boxOf(m), room),
              `${m.key} at ${JSON.stringify(boxOf(m))}`,
            );
          }
          // Every letter, shrunk by a hair, clear of every curve's stroke.
          const letters = marks
            .filter((m) => m.key.includes("-label/text/") && m.halo !== true)
            .map((m) => {
              const b = boxOf(m);
              return {
                key: m.key,
                b: {
                  x0: b.x0 + 0.01,
                  y0: b.y0 + 0.01,
                  x1: b.x1 - 0.01,
                  y1: b.y1 - 0.01,
                },
              };
            });
          for (const curve of f.marks.filter((m) => /^p\/f\d+$/.test(m.key))) {
            const half = curve.width / 2;
            for (const [x, y] of samplePath(curve.path).map(([x, y]) =>
              apply(curve.matrix, x, y),
            )) {
              for (const { key, b } of letters) {
                assert.ok(
                  x + half < b.x0 ||
                    x - half > b.x1 ||
                    y + half < b.y0 ||
                    y - half > b.y1,
                  `state ${k}: ${curve.key} runs through ${key}`,
                );
              }
            }
          }
        }
        // The labels' room is held whether or not labels are drawn there:
        // the box differs from the bare plot's only by reaching further
        // right.
        const bare: Scene = {
          ...s,
          nodes: s.nodes.map((n) => ({
            ...n,
            props: {
              ...n.props,
              f: (n.props!.f as Record<string, unknown>[]).map(
                ({ label: _, ...rest }) => rest,
              ),
            },
          })),
        };
        const plain = draw(bare, states[0]).nodes.get("p")!.box;
        assert.deepEqual(
          [box.x0, box.y0, box.y1],
          [plain.x0, plain.y0, plain.y1],
        );
        assert.ok(box.x1 > plain.x1);
      });
    }

    void test("the box is the same in every frame of the animate, whatever stands beside the axes", () => {
      for (let k = 0; k <= 20; k++) {
        const r = 0.08 * (1 - k / 20);
        const f = draw(COMPOUND, { r }, { r: [0.08, 0] });
        assert.deepEqual(
          f.nodes.get("p")!.box,
          draw(COMPOUND, { r: 0.08 }).nodes.get("p")!.box,
          `r = ${r}`,
        );
      }
    });

    void test("labels of curves ending at the right edge stand beside the axes, level with their ends where they can; one ending inside is labeled inside", () => {
      const f = draw(
        plot({
          x: [0, 10],
          y: [0, 10],
          f: [
            { f: "x / 2", label: "edge" },
            { f: "8", to: 4, label: "inside" },
          ],
        }),
      );
      const edge = words(f, 0)!.box;
      assert.ok(edge.x0 > AXES.x1, "beside the axes");
      assert.ok(Math.abs(middle(edge) - endOf(f, 0)[1]) < 0.05, "level");
      const within = words(f, 1)!.box;
      assert.ok(inside(within, AXES), "inside");
      assert.ok(within.x0 > endOf(f, 1)[0], "right of its end");
    });

    void test("a plot with no curve labels draws as it did, holding no room", () => {
      const bare = plot({ x: [0, 10], y: [0, 10], f: ["x / 2", { f: "8" }] });
      const f = draw(bare);
      assert.equal(f.marks.filter((m) => m.key.includes("label")).length, 0);
      assert.ok(f.nodes.get("p")!.box.x1 < AXES.x1 + 0.5);
    });

    void test("a label moved off its end is joined to it by a leader in its color, which keeps off the other label", () => {
      // Two curves that end at one point: one label must stand off it.
      const f = draw(
        plot({
          x: [0, 4],
          y: [0, 2],
          f: [
            { f: "2 - x / 2", label: "first", color: "teal" },
            { f: "(4 - x) / 2", label: "second", color: "orange" },
          ],
        }),
      );
      const leaders = f.marks.filter((m) => m.key.endsWith("-label/leader"));
      assert.ok(leaders.length > 0);
      for (const leader of leaders) {
        const i = Number(/f(\d)-label/.exec(leader.key)![1]);
        const curve = f.marks.find((m) => m.key === `p/f${i}`)!;
        assert.deepEqual(leader.stroke, curve.stroke);
        // It runs beside the other label, not through it.
        const other = words(f, 1 - i)!.box;
        const route = leader.path[0]!.pts;
        for (let k = 0; k + 7 < route.length; k += 6) {
          const a = apply(leader.matrix, route[k]!, route[k + 1]!);
          const b = apply(leader.matrix, route[k + 6]!, route[k + 7]!);
          assert.ok(
            !meets(a, b, other),
            `${leader.key} crosses the other label`,
          );
        }
      }
      assert.deepEqual(warnings(f), []);
    });
  },
);

void suite("labelSide, labelAt and the legend", () => {
  const sides = (labelSide: string) =>
    draw(
      plot({
        x: [0, 10],
        y: [0, 10],
        f: [{ f: "5 + 0 * x", to: 6, label: "level", labelSide }],
      }),
    );

  void test("labelSide puts the label on that side of its end", () => {
    const right = sides("right");
    const end = endOf(right, 0);
    assert.ok(words(right, 0)!.box.x0 > end[0]);
    assert.ok(words(sides("left"), 0)!.box.x1 < end[0]);
    assert.ok(words(sides("above"), 0)!.box.y0 > end[1]);
    assert.ok(words(sides("below"), 0)!.box.y1 < end[1]);
  });

  void test("labelAt sets the label's middle at a point of the plot, kept inside the axes", () => {
    const s = plot({
      x: [0, 10],
      y: [0, 10],
      f: [{ f: "x", label: "here", labelAt: [3, 7] }],
    });
    const f = draw(s);
    const b = words(f, 0)!.box;
    const at = [-WIDTH / 2 + 0.3 * WIDTH, -HEIGHT / 2 + 0.7 * HEIGHT];
    assert.ok(Math.abs((b.x0 + b.x1) / 2 - at[0]!) < 0.05);
    assert.ok(Math.abs(middle(b) - at[1]!) < 0.05);
    const out = plot({
      x: [0, 10],
      y: [0, 10],
      f: [{ f: "x", label: "here", labelAt: [30, 7] }],
    });
    const g = draw(out);
    assert.ok(inside(words(g, 0)!.box, AXES));
    assert.match(warnings(g).join("\n"), /"labelAt" \[30, 7\] lies outside/);
  });

  const legend = (value: unknown, f?: unknown) =>
    draw(
      plot({
        x: [0, 10],
        y: [0, 10],
        legend: value,
        f: f ?? [
          { f: "x", label: "rises", color: "green" },
          { f: "10 - x", label: "falls", color: "red", dash: [0.1, 0.1] },
          { f: "5" },
        ],
      }),
    );

  void test("a legend lists the labeled curves in order, each beside a swatch of its line, in the top left", () => {
    const f = legend(true);
    assert.equal(
      f.marks.filter((m) => /^p\/f\d+-label\//.test(m.key)).length,
      0,
      "no labels at the ends",
    );
    const swatch = (i: number) =>
      f.marks.find((m) => m.key === `p/legend/f${i}/swatch`);
    assert.equal(swatch(2), undefined, "an unlabeled curve is not listed");
    const curve = (i: number) => f.marks.find((m) => m.key === `p/f${i}`)!;
    assert.deepEqual(swatch(0)!.stroke, curve(0).stroke);
    assert.deepEqual(swatch(1)!.dash, curve(1).dash);
    const row = (i: number) =>
      union(
        f.marks.filter((m) => m.key.startsWith(`p/legend/f${i}/`)).map(boxOf),
      );
    assert.ok(row(0).y0 > row(1).y1 - 1e-6, "in the order written");
    const all = union([row(0), row(1)]);
    assert.ok(inside(all, AXES));
    assert.ok(all.x0 < 0 && all.y1 > 0, "top left");
    assert.ok(
      all.x1 < -WIDTH / 2 + 2.5 && all.y1 > HEIGHT / 2 - 0.5,
      JSON.stringify(all),
    );
  });

  void test("a legend keeps clear of the curves: a curve through the top left sends it to the next clear corner", () => {
    const f = legend(true, [
      { f: "10 - x / 4", label: "high", color: "green" },
      { f: "1", label: "low", color: "red" },
    ]);
    const all = union(
      f.marks.filter((m) => m.key.startsWith("p/legend/")).map(boxOf),
    );
    // The top left and right hold the falling line; the bottom right is
    // clear, but the bottom left is tried first and the low line is
    // there too, at y = 1.
    for (const i of [0, 1]) {
      const curve = f.marks.find((m) => m.key === `p/f${i}`)!;
      const pts = curve.path.flatMap((sub) => {
        const out: Vec[] = [];
        for (let k = 0; k + 1 < sub.pts.length; k += 2) {
          out.push(apply(curve.matrix, sub.pts[k]!, sub.pts[k + 1]!));
        }
        return out;
      });
      assert.ok(
        pts.every(
          ([x, y]) => x < all.x0 || x > all.x1 || y < all.y0 || y > all.y1,
        ),
        `curve f${i} runs through the legend at ${JSON.stringify(all)}`,
      );
    }
  });

  void test("a legend may name its corner, and says what it overrides", () => {
    const f = legend("bottom right", [
      { f: "x", label: "rises", labelSide: "left" },
    ]);
    const all = union(
      f.marks.filter((m) => m.key.startsWith("p/legend/")).map(boxOf),
    );
    assert.ok(all.x0 > 0 && all.y1 < 0, "bottom right");
    assert.match(
      warnings(f).join("\n"),
      /"legend" lists the curves' labels in a key, so f\[0\]'s "labelSide" is ignored/,
    );
  });
});

void suite("curve labels follow an animate without jumping", () => {
  void test("in the viewer, each label moves a little from frame to frame while it shows, and stands where the check draws it", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { r: { value: 0.08, min: 0, max: 0.12 } },
        script: [
          { add: COMPOUND.nodes[0]! },
          { say: "Now let the rate fall to nothing." },
          { animate: "r", to: 0, over: "line" },
        ],
      },
    });
    const line = p.schedule(0).lines[0]!;
    const frames = Array.from({ length: 121 }, (_, k) =>
      p.frame(0, line.start + (k / 120) * (line.end - line.start), "alone"),
    );
    for (const i of [0, 1, 2]) {
      let last: { box: Box; opacity: number } | undefined;
      for (const [k, f] of frames.entries()) {
        const now = words(f, i);
        if (
          now !== undefined &&
          last !== undefined &&
          now.opacity > 0.05 &&
          last.opacity > 0.05
        ) {
          const step = Math.hypot(
            now.box.x0 - last.box.x0,
            now.box.y0 - last.box.y0,
          );
          assert.ok(step < 0.15, `f${i} jumps ${step} at frame ${k}`);
        }
        last = now;
      }
    }
    // Every frame is the check's picture of the same r on the same way.
    // Not halfway, where a label changing order turns from where it set
    // out to where it lands, unseen, so a hair's difference in r reads
    // either.
    for (const k of [20, 45, 75, 100]) {
      const f = frames[k]!;
      const balance = f.marks.find((m) => m.key === "p/f0")!;
      // The balance's end, (1 + r)^30, read back from the drawing.
      const end = endOf(f, 0)[1];
      const value = ((end + HEIGHT / 2) / HEIGHT) * 11;
      const r = value ** (1 / 30) - 1;
      const check = draw(COMPOUND, { r }, { r: [0.08, 0] });
      for (const i of [0, 1, 2]) {
        const a = words(f, i);
        const b = words(check, i);
        assert.equal(a === undefined, b === undefined);
        if (a !== undefined && b !== undefined) {
          assert.ok(
            Math.abs(a.box.y0 - b.box.y0) < 1e-3 &&
              Math.abs(a.opacity - b.opacity) < 1e-3,
            `frame ${k}, f${i}: ${a.box.y0} vs ${b.box.y0}`,
          );
        }
      }
      assert.ok(balance !== undefined);
    }
  });
});
