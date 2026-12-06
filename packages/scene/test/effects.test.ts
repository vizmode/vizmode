import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import { testShaper } from "./fixtures.ts";
import { parseColor } from "../src/color.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { LIGHT, effectToSvg } from "../src/effects.ts";
import type { Element } from "../src/element.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { apply, multiply } from "../src/geometry.ts";
import { cropAlong, parseStops } from "../src/gradient.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, hasEffects, stopColor } from "../src/mark.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, VIZMODE_MODULE as V } from "../src/std.ts";
import { frameToSvg, screenMatrix } from "../src/svg.ts";
import { MorphCache, enterMark, morphMark } from "../src/tween.ts";

const shaper = await testShaper();

function draw(render: () => Element | Element[]): Frame {
  const library = new Map<string, Component>([
    ...STANDARD_COMPONENTS,
    ["Drawing", component({ props: z.object({}), render })],
  ]);
  const node: SceneNode = { id: "d", use: "Drawing" };
  return evaluateScene(
    { name: "t", nodes: [node], params: {}, camera: {} },
    library,
    shaper,
  );
}

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join("\n");

const mark = (f: Frame, key: string): Mark => {
  const m = f.marks.find((k) => k.key === key);
  assert.ok(m, `no mark ${key} in ${f.marks.map((k) => k.key).join(", ")}`);
  return m;
};

/** A picture's pixel as [r, g, b], at x, y from its top left. */
function pixelAt(png: Uint8Array, width: number, x: number, y: number) {
  const i = (Math.round(y) * width + Math.round(x)) * 4;
  return [png[i]!, png[i + 1]!, png[i + 2]!];
}

void suite("blur, glow and blend", () => {
  void test("reach the marks they are given to, and children inherit them", () => {
    const f = draw(() => [
      V.circle(1, { key: "a", blur: 0.2 }),
      V.group({ key: "g", glow: 0.4, blend: "screen" }, [
        V.circle(1, { key: "b" }),
        V.circle(1, { key: "c", glow: 0, blend: "normal" }),
      ]),
    ]);
    assert.equal(errors(f), "");
    assert.equal(mark(f, "d/a").blur, 0.2);
    assert.equal(mark(f, "d/g/b").glow, 0.4);
    assert.equal(mark(f, "d/g/b").blend, "screen");
    // A child can turn its group's effects off again.
    assert.equal(hasEffects(mark(f, "d/g/c")), false);
  });

  void test("a mark without effects carries none of their fields", () => {
    const f = draw(() => [V.circle(1, { key: "a", fill: "blue" })]);
    const m = mark(f, "d/a");
    for (const k of [
      "blur",
      "glow",
      "blend",
      "fillGradient",
      "strokeGradient",
    ]) {
      assert.equal(k in m, false, k);
    }
    assert.equal(hasEffects(m), false);
  });

  void test("bad values are errors that say what the option means", () => {
    assert.match(
      errors(draw(() => V.circle(1, { blur: -1 }))),
      /blur softens the drawing's edges over about that many scene units, so it is a number from 0, such as 0\.15; got -1/,
    );
    assert.match(
      errors(draw(() => V.circle(1, { blend: "add" } as never))),
      /blend is how the drawing's light meets what is beneath it: "screen" adds its light.*got "add"; "add" is not offered, since not every renderer can draw it alike: "screen"/,
    );
  });

  void test("are written as a filter and a blend mode, never as element opacity", () => {
    const f = draw(() => [
      V.circle(1, {
        key: "a",
        fill: "orange",
        stroke: null,
        glow: 0.4,
        blur: 0.2,
        blend: "screen",
        opacity: 0.5,
      }),
    ]);
    const svg = frameToSvg(f, { width: 1600 });
    // 0.2 units at 100 px a unit, as a deviation of half the reach.
    assert.match(svg, /<feGaussianBlur in="SourceGraphic" stdDeviation="10"/);
    assert.match(svg, /<feGaussianBlur in="soft" stdDeviation="20"/);
    // The halo is the light less the drawing, and the two are summed.
    assert.match(
      svg,
      /<feComposite in="lit" in2="soft" operator="arithmetic" k2="1" k3="-1" result="halo"\/><feComposite in="halo" in2="soft" operator="arithmetic" k2="1" k3="1"\/>/,
    );
    assert.match(svg, /style="mix-blend-mode:screen"/);
    assert.match(svg, /fill-opacity="0\.5"/);
    assert.doesNotMatch(svg, / opacity="/);
  });

  void test("a light theme blends as ink, multiplying, where a dark one adds light", () => {
    const f = draw(() => [V.circle(1, { key: "a", blend: "screen" })]);
    const m = mark(f, "d/a");
    const screen = screenMatrix(f.view, 800, false);
    assert.match(effectToSvg(m, screen, 50, "x"), /mix-blend-mode:screen/);
    assert.match(
      effectToSvg(m, screen, 50, "x", LIGHT),
      /mix-blend-mode:multiply/,
    );
  });

  void test("a mark that keeps its true colors keeps them under effects in the light theme", () => {
    const f = draw(() => [
      V.circle(1, {
        key: "a",
        fill: "#e0ac80",
        stroke: null,
        glow: 0.2,
        trueColor: true,
      }),
      V.circle(1, { key: "b", fill: "#e0ac80", stroke: null, glow: 0.2 }),
    ]);
    const screen = screenMatrix(f.view, 800, false);
    assert.match(
      effectToSvg(mark(f, "d/a"), screen, 50, "x", LIGHT),
      /fill="#e0ac80"/,
    );
    assert.doesNotMatch(
      effectToSvg(mark(f, "d/b"), screen, 50, "x", LIGHT),
      /fill="#e0ac80"/,
    );
  });

  void test("overlapping screened shapes are brighter where they overlap", () => {
    const f = draw(() => [
      V.circle(1, { key: "a", at: [-0.5, 0], fill: "#804020", stroke: null }),
      V.circle(1, {
        key: "b",
        at: [0.5, 0],
        fill: "#804020",
        stroke: null,
        blend: "screen",
      }),
    ]);
    const png = new Resvg(frameToSvg(f, { width: 800 })).render().pixels;
    // 50 px a unit: the overlap is at the center, b alone 1.2 right of it.
    const both = pixelAt(png, 800, 400, 225);
    const one = pixelAt(png, 800, 460, 225);
    assert.ok(
      both[0]! > one[0]! + 40,
      `${both.join(", ")} against ${one.join(", ")}`,
    );
  });

  void test("a glow brightens the dark around a line, and fades with distance", () => {
    const plain = draw(() =>
      V.line([-2, 0], [2, 0], { key: "l", color: "white", width: 0.1 }),
    );
    const lit = draw(() =>
      V.line([-2, 0], [2, 0], {
        key: "l",
        color: "white",
        width: 0.1,
        glow: 0.4,
      }),
    );
    const at = (f: Frame, dy: number) =>
      pixelAt(
        new Resvg(frameToSvg(f, { width: 800 })).render().pixels,
        800,
        400,
        225 + dy,
      )[0]!;
    // 50 px a unit: 5 px is 0.1 from the line, 15 px 0.3.
    assert.equal(at(plain, 10), 25, "the background, unlit");
    assert.ok(at(lit, 5) > at(lit, 15), "brighter nearer the line");
    assert.ok(at(lit, 15) > 30, "still lit at 0.3");
    // Out from the line's middle the light only falls: no dark seam
    // where the line's edge half covers a pixel.
    const across = Array.from({ length: 16 }, (_, dy) => at(lit, dy));
    for (let i = 1; i < across.length; i++) {
      assert.ok(
        across[i]! <= across[i - 1]! + 1,
        `rises at ${i}: ${across.join(", ")}`,
      );
    }
  });

  void test("a glow leaves a faint area as faint, lighting only around it", () => {
    const faint = (glow: number) =>
      draw(() =>
        V.rect(4, 3, {
          key: "r",
          fill: "#ffffff33",
          stroke: null,
          ...(glow > 0 ? { glow } : {}),
        }),
      );
    const at = (f: Frame, x: number) =>
      pixelAt(
        new Resvg(frameToSvg(f, { width: 800 })).render().pixels,
        800,
        x,
        225,
      )[0]!;
    // 50 px a unit: the rect spans x 300..500; 340 is well inside it.
    assert.ok(
      Math.abs(at(faint(0.4), 340) - at(faint(0), 340)) <= 3,
      `${at(faint(0.4), 340)} against ${at(faint(0), 340)}`,
    );
    assert.ok(at(faint(0.4), 290) > at(faint(0), 290), "lit just outside");
  });
});

void suite("gradients", () => {
  void test("a linear gradient lies in the element's coordinates and moves with it", () => {
    const f = draw(() =>
      V.group({ key: "g", at: [2, 1], rotate: 90 }, [
        V.rect(2, 1, {
          key: "r",
          at: [0.5, 0],
          fill: V.linear([-1, 0], [1, 0], ["blue", "white"]),
          stroke: null,
        }),
      ]),
    );
    assert.equal(errors(f), "");
    const m = mark(f, "d/g/r");
    const g = m.fillGradient!;
    assert.equal(g.kind, "linear");
    if (g.kind !== "linear") {
      return;
    }
    // Its start sits where the rect's own [-1, 0] does in the scene.
    const toScene = multiply(m.matrix, g.matrix);
    const start = apply(toScene, g.from[0], g.from[1]);
    const expected = apply(m.matrix, -1, 0);
    assert.ok(
      Math.hypot(start[0] - expected[0], start[1] - expected[1]) < 1e-9,
    );
    // The mark's own fill is the gradient's mean, for what reads one color.
    const blue = parseColor("blue");
    assert.ok(m.fill![2] > Math.min(blue[2], 0.9));
  });

  void test("a gradient a group gives lies in the group's coordinates, not each child's", () => {
    const f = draw(() =>
      V.group({ key: "g", fill: V.linear([-2, 0], [2, 0], ["red", "blue"]) }, [
        V.circle(0.5, { key: "a", at: [-1.5, 0], stroke: null }),
        V.circle(0.5, { key: "b", at: [1.5, 0], stroke: null }),
      ]),
    );
    const colorAtCenter = (key: string) => {
      const m = mark(f, key);
      const g = m.fillGradient!;
      if (g.kind !== "linear") {
        throw new Error("not linear");
      }
      // Project the circle's center onto the gradient, in the gradient's
      // own coordinates.
      const toScene = multiply(m.matrix, g.matrix);
      const c = apply(m.matrix, 0, 0);
      const a = apply(toScene, ...g.from);
      const b = apply(toScene, ...g.to);
      const t =
        ((c[0] - a[0]) * (b[0] - a[0]) + (c[1] - a[1]) * (b[1] - a[1])) /
        ((b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2);
      return stopColor(g.stops, t);
    };
    assert.ok(colorAtCenter("d/g/a")[0] > colorAtCenter("d/g/b")[0]);
  });

  void test("stops fading to clear keep their neighbor's color, so white fades as white", () => {
    const stops = parseStops(["white", "transparent"]);
    const white = parseColor("white");
    assert.deepEqual(stops[1]!.color, [white[0], white[1], white[2], 0]);
    // Between two colors, a clear stop fades out of one and into the other.
    const split = parseStops(["red", "transparent", "blue"]);
    assert.equal(split.length, 4);
    assert.equal(split[1]!.offset, split[2]!.offset);
    assert.deepEqual(
      split[1]!.color.slice(0, 3),
      parseColor("red").slice(0, 3),
    );
    assert.deepEqual(
      split[2]!.color.slice(0, 3),
      parseColor("blue").slice(0, 3),
    );
  });

  void test("bad gradients are errors that say how to write one", () => {
    assert.match(
      errors(draw(() => V.circle(1, { fill: V.along(["white", "blue"]) }))),
      /fill: along\(\) follows a stroke along its length, and a fill has no length to follow; give the fill linear\(\) or radial\(\)/,
    );
    assert.match(
      errors(draw(() => V.circle(1, { fill: V.radial([0, 0], 0, ["white"]) }))),
      /radial\(\)'s radius is how far the gradient reaches from its center, a number above 0; got 0/,
    );
    assert.match(
      errors(
        draw(() =>
          V.circle(1, {
            fill: V.linear(
              [0, 0],
              [1, 0],
              [
                [0.5, "red"],
                [0.2, "blue"],
              ],
            ),
          }),
        ),
      ),
      /a gradient's stops go in order of offset, from 0 to 1, but 0\.2 comes after 0\.5/,
    );
    assert.match(
      errors(draw(() => V.circle(1, { fill: V.linear([0, 0], [1, 0], []) }))),
      /fill: a gradient's stops are a list of colors, such as \["white", "transparent"\]/,
    );
    assert.match(
      errors(draw(() => V.circle(1, { fill: { gradient: "conic" } as never }))),
      /fill: is \{"gradient":"conic"\}, which is neither a color nor a gradient/,
    );
  });

  void test("a gradient morphs: its colors blend, and a flat color becomes one", () => {
    const at = (stops: string[]) =>
      mark(
        draw(() =>
          V.rect(2, 1, {
            key: "r",
            fill: V.linear([-1, 0], [1, 0], stops),
            stroke: null,
          }),
        ),
        "d/r",
      );
    const flat = mark(
      draw(() => V.rect(2, 1, { key: "r", fill: "white", stroke: null })),
      "d/r",
    );
    const a = at(["red", "red"]);
    const b = at(["blue", "blue"]);
    const mid = morphMark(a, b, 0.5, new MorphCache());
    const c = mid.fillGradient!.stops[0]!.color;
    const red = parseColor("red");
    const blue = parseColor("blue");
    assert.ok(Math.abs(c[0] - (red[0] + blue[0]) / 2) < 1e-9);
    const half = morphMark(flat, b, 0.5, new MorphCache());
    assert.equal(half.fillGradient?.kind, "linear");
    assert.ok((half.fillGradient?.stops[0]?.color[0] ?? 0) > blue[0]);
  });
});

void suite("a gradient along a stroke", () => {
  /** A bent stroke from left to right, ink on the dark background. */
  const bent = (stroke: unknown, width = 0.6) =>
    draw(() =>
      V.curve(
        [
          [-4, -1],
          [-1, 1.5],
          [1, -1.5],
          [4, 1],
        ],
        { key: "s", width, stroke: stroke as never, cap: "butt" },
      ),
    );

  /** The red channel down the middle of the stroke, sampled along it. */
  const centerline = (f: Frame) => {
    const width = 800;
    const png = new Resvg(frameToSvg(f, { width })).render().pixels;
    const m = mark(f, "d/s");
    const screen = multiply(screenMatrix(f.view, width, false), m.matrix);
    const out: number[] = [];
    for (let i = 3; i <= 197; i++) {
      // Points on the curve by its own parameter; the curve is smooth,
      // so neighbors are about a pixel apart.
      const p = pointOn(m, i / 200);
      const [x, y] = apply(screen, p[0], p[1]);
      out.push(pixelAt(png, width, x, y)[0]!);
    }
    return out;
  };

  void test("changes color along its length, with no seam where its pieces meet", () => {
    const red = centerline(bent(V.along(["#202020", "#f0f0f0"])));
    // Rising all the way, a little at each step, never dipping.
    for (let i = 1; i < red.length; i++) {
      assert.ok(
        red[i]! >= red[i - 1]! - 2,
        `dips at ${i}: ${red.slice(i - 3, i + 3).join(", ")}`,
      );
    }
    assert.ok(red[red.length - 1]! - red[0]! > 150);
  });

  void test("fades to clear with no seam, though its pieces overlap", () => {
    // One color, clear at the start: the alpha alone varies.
    const red = centerline(bent(V.along(["transparent", "white"])));
    for (let i = 1; i < red.length; i++) {
      assert.ok(
        red[i]! >= red[i - 1]! - 2,
        `dips at ${i}: ${red.slice(i - 3, i + 3).join(", ")}`,
      );
    }
    // An even alpha all along shows no brighter band where pieces overlap.
    const even = centerline(bent(V.along(["#ffffff99", "#ffffff99"])));
    assert.ok(
      Math.max(...even) - Math.min(...even) <= 3,
      `${Math.min(...even)}..${Math.max(...even)}`,
    );
  });

  void test("while it draws on, the part drawn shows its own share of the colors", () => {
    const f = bent(V.along(["transparent", "white"]));
    const m = mark(f, "d/s");
    const half = enterMark(m, 0.35, "draw")!;
    // Drawn to its middle, the stroke ends half clear, not white.
    const end = stopColor(half.strokeGradient!.stops, 1);
    assert.ok(Math.abs(end[3] - 0.5) < 0.02, `${end[3]}`);
    // And its flat color keeps the gradient's own share of alpha.
    const cut = cropAlong(m, 0.5);
    assert.ok(Math.abs(cut.stroke![3] - 0.25) < 0.02, `${cut.stroke![3]}`);
  });
});

void suite("pictures set side by side", () => {
  void test("name their clips and effects apart", () => {
    const f = draw(() =>
      V.group({ key: "g", clip: [-1, -1, 1, 1] }, [
        V.circle(2, { key: "c", glow: 0.2 }),
      ]),
    );
    const a = frameToSvg(f, { width: 320, ids: "t0" });
    const b = frameToSvg(f, { width: 320, ids: "t1" });
    assert.match(a, /id="t0clip0"/);
    assert.match(a, /id="t0fx0-0"/);
    assert.match(b, /id="t1clip0"/);
    assert.doesNotMatch(b, /id="t0/);
  });
});

/** The point at parameter `t` of a one-subpath mark's cubic path. */
function pointOn(m: Mark, t: number): [number, number] {
  const p = m.path[0]!.pts;
  const n = (p.length - 2) / 6;
  const k = Math.min(n - 1, Math.floor(t * n));
  const u = t * n - k;
  const i = 2 + k * 6;
  const b = (a: number, c1: number, c2: number, d: number) =>
    (1 - u) ** 3 * a +
    3 * (1 - u) ** 2 * u * c1 +
    3 * (1 - u) * u * u * c2 +
    u ** 3 * d;
  return [
    b(p[i - 2]!, p[i]!, p[i + 2]!, p[i + 4]!),
    b(p[i - 1]!, p[i + 1]!, p[i + 3]!, p[i + 5]!),
  ];
}
