import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import {
  fadeNode,
  groupChain,
  layerGroups,
  opacityWithin,
} from "../src/composite.ts";
import { FOCUS_DIM, evaluateScene } from "../src/evaluate.ts";
import { formatIssue } from "../src/mark.ts";
import type { Frame, Layer, Mark } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  circle,
  group,
  line,
  rect,
  use,
} from "../src/std.ts";
import { frameToSvg } from "../src/svg.ts";
import { MorphCache, morphMark } from "../src/tween.ts";

const shaper = await testShaper();

/** Two discs, one over the other: where they overlap, only the top shows. */
const Pair = component({
  props: z.object({}),
  render: () => [
    circle(1, { key: "under", fill: "blue", stroke: null }),
    circle(0.6, { key: "over", fill: "gold", stroke: null, at: [0.5, 0] }),
  ],
});

/** A disc on a pole that runs far up out of any picture. */
const Pole = component({
  props: z.object({}),
  render: () => [
    line([0, 0], [0, 60], { key: "pole", width: 0.3 }),
    circle(0.5, { key: "knob", fill: "red", stroke: null }),
  ],
});

/**
 * Two solids drawn as one, an outline pass under a fill pass, in a group
 * at the opacity `fade` (#222).
 */
const Solid = component({
  props: z.object({ fade: z.number().default(1) }),
  render: (p) => {
    const shapes = (o: Record<string, unknown>) => [
      circle(1, { at: [-0.6, 0], ...o }),
      rect(2, 1.4, { at: [0.8, 0], ...o }),
    ];
    return [
      group({ key: "solid", opacity: p.fade }, [
        group(
          { key: "outline" },
          shapes({ fill: null, stroke: "red", width: 0.3 }),
        ),
        group({ key: "body" }, shapes({ fill: "blue", stroke: null })),
      ]),
    ];
  },
});

/** A Pair used inside another component at half opacity. */
const Nested = component({
  props: z.object({}),
  render: () => [use("Pair", {}, { key: "inner", opacity: 0.5 })],
});

const library = new Map([
  ...STANDARD_COMPONENTS,
  ["Pair", Pair],
  ["Pole", Pole],
  ["Solid", Solid],
  ["Nested", Nested],
]);

function run(nodes: SceneNode[], extra: Partial<Scene> = {}): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {}, ...extra };
  const f = evaluateScene(s, library, shaper);
  assert.deepEqual(
    f.issues.filter((i) => i.severity === "error").map(formatIssue),
    [],
  );
  return f;
}

const of = (f: Frame, node: string): Mark[] =>
  f.marks.filter((m) => m.node === node);

const groupsIn = (svg: string): string[] =>
  [...svg.matchAll(/<g opacity="([\d.]+)">/g)].map((m) => m[1]!);

/** A mark with only what grouping reads. */
function mark(key: string, opacity: number, layers: Layer[]): Mark {
  return { key, node: key, opacity, layers } as unknown as Mark;
}

void suite("translucent nodes", () => {
  void test("a faded node is one layer, its parts drawn whole inside it", () => {
    const f = run([{ id: "p", use: "Pair", props: {}, opacity: 0.3 }]);
    for (const m of of(f, "p")) {
      assert.deepEqual(m.layers, [{ id: "p", opacity: 0.3 }]);
      assert.equal(m.opacity, 0.3);
    }
    const svg = frameToSvg(f);
    assert.deepEqual(groupsIn(svg), ["0.3"]);
    // Inside the group, each disc is solid, so the lower one is hidden
    // where the upper one covers it, as in the solid pair.
    assert.doesNotMatch(svg, /fill-opacity/);
    // resvg agrees: the overlap shows the gold disc alone, made fainter.
    const png = new Resvg(svg, {
      fitTo: { mode: "width", value: 160 },
    }).render().pixels;
    const solid = new Resvg(frameToSvg(run([{ id: "p", use: "Pair" }])), {
      fitTo: { mode: "width", value: 160 },
    }).render().pixels;
    const back = new Resvg(frameToSvg(run([])), {
      fitTo: { mode: "width", value: 160 },
    }).render().pixels;
    // The middle of the overlap, at scene (0.5, 0): 160 by 90, 10 px a unit.
    const i = (45 * 160 + 85) * 4;
    for (let c = 0; c < 3; c++) {
      const want = back[i + c]! + 0.3 * (solid[i + c]! - back[i + c]!);
      assert.ok(
        Math.abs(png[i + c]! - want) <= 2,
        `channel ${c}: ${png[i + c]} against ${want}`,
      );
    }
  });

  void test("a solid node, and a faded node of one shape, make no group", () => {
    assert.deepEqual(groupsIn(frameToSvg(run([{ id: "p", use: "Pair" }]))), []);
    const dot = frameToSvg(
      run([{ id: "d", use: "Dot", props: { r: 0.5 }, opacity: 0.3 }]),
    );
    assert.deepEqual(groupsIn(dot), []);
    assert.match(dot, /fill-opacity="0\.3"/);
  });

  void test("a layout's opacity reaches what it holds, drawn as one picture", () => {
    const f = run([
      { id: "a", use: "Pair" },
      { id: "b", use: "Pair", opacity: 0.5 },
      {
        id: "row",
        use: "Row",
        props: { items: ["a", "b"] },
        opacity: 0.4,
      },
    ]);
    for (const m of of(f, "a")) {
      assert.deepEqual(m.layers, [
        { id: "row", opacity: 0.4 },
        { id: "a", opacity: 1 },
      ]);
      assert.equal(m.opacity, 0.4);
    }
    for (const m of of(f, "b")) {
      assert.ok(Math.abs(m.opacity - 0.2) < 1e-9);
    }
    // The row's group holds a solid pair and a group for the faded one.
    const svg = frameToSvg(f);
    assert.deepEqual(groupsIn(svg), ["0.4", "0.5"]);
    assert.match(
      svg,
      /^(?:(?!<\/g>).)*<g opacity="0\.4">(?:(?!<\/g>).)*<g opacity="0\.5">/,
    );
  });

  void test("a node within another fades with it", () => {
    const f = run([
      { id: "card", use: "Box", props: { width: 3, height: 3 }, opacity: 0.3 },
      { id: "icon", use: "Pair", within: "card" },
    ]);
    for (const m of of(f, "icon")) {
      assert.deepEqual(m.layers, [
        { id: "card", opacity: 0.3 },
        { id: "icon", opacity: 1 },
      ]);
    }
    assert.deepEqual(groupsIn(frameToSvg(f)), ["0.3"]);
  });

  void test("a focus dims a layout left wholly unlit as one, and each unlit node in a lit one", () => {
    const nodes: SceneNode[] = [
      { id: "a", use: "Pair" },
      { id: "b", use: "Pair" },
      { id: "row", use: "Row", props: { items: ["a", "b"] } },
      { id: "c", use: "Pair", place: { at: "bottom" } },
    ];
    const away = run(nodes, { focus: ["c"] });
    for (const m of of(away, "a")) {
      assert.deepEqual(m.layers, [
        { id: "row", opacity: FOCUS_DIM },
        { id: "a", opacity: 1 },
      ]);
      assert.equal(m.opacity, FOCUS_DIM);
    }
    assert.deepEqual(of(away, "c")[0]!.layers, [{ id: "c", opacity: 1 }]);
    const inside = run(nodes, { focus: ["a"] });
    assert.deepEqual(of(inside, "b")[0]!.layers, [
      { id: "row", opacity: 1 },
      { id: "b", opacity: FOCUS_DIM },
    ]);
    assert.deepEqual(of(inside, "a")[0]!.layers, [
      { id: "row", opacity: 1 },
      { id: "a", opacity: 1 },
    ]);
  });

  void test("a translucent layout draws what it holds together, so it is one picture", () => {
    const nodes = (opacity: number): SceneNode[] => [
      { id: "a", use: "Pair" },
      { id: "x", use: "Pair", place: { at: "bottom" } },
      { id: "b", use: "Pair" },
      { id: "row", use: "Row", props: { items: ["a", "b"] }, opacity },
    ];
    const order = (f: Frame) => [...new Set(f.marks.map((m) => m.node))];
    assert.deepEqual(order(run(nodes(1))), ["a", "x", "b"]);
    assert.deepEqual(order(run(nodes(0.5))), ["a", "b", "x"]);
    assert.deepEqual(groupsIn(frameToSvg(run(nodes(0.5)))), ["0.5"]);
  });
});

void suite("layer groups", () => {
  void test("consecutive marks of a layer share a group; a layer drawn apart makes one per run", () => {
    const a = { id: "a", opacity: 0.3 };
    const b = { id: "b", opacity: 0.3 };
    const marks = [
      mark("a1", 0.3, [a]),
      mark("a2", 0.3, [a]),
      mark("b1", 0.3, [b]),
      mark("b2", 0.3, [b]),
      mark("a3", 0.3, [a]),
      mark("a4", 0.3, [a]),
      mark("c", 1, [{ id: "c", opacity: 1 }]),
    ];
    const groups = layerGroups(marks);
    assert.deepEqual(
      groups.map((g) => g?.key ?? null),
      [">a", ">a", ">b", ">b", ">a#1", ">a#1", null],
    );
    assert.equal(groups[0], groups[1]);
  });

  void test("a group of one mark is left out, the mark at its whole opacity", () => {
    const outer = { id: "row", opacity: 0.5 };
    const marks = [
      mark("a", 0.15, [outer, { id: "a", opacity: 0.3 }]),
      mark("b1", 0.5, [outer, { id: "b", opacity: 1 }]),
    ];
    const groups = layerGroups(marks);
    assert.equal(groups[0]!.key, ">row");
    assert.equal(groups[1], groups[0]);
    assert.equal(opacityWithin(marks[0]!, groupChain(groups[0]!)), 0.3);
    assert.equal(opacityWithin(marks[1]!, groupChain(groups[1]!)), 1);
  });

  void test("the same layer at another opacity is another group, as a part a focus leaves unlit", () => {
    const groups = layerGroups([
      mark("lit1", 1, [{ id: "n", opacity: 1 }]),
      mark("dim1", 0.22, [{ id: "n", opacity: 0.22 }]),
      mark("dim2", 0.22, [{ id: "n", opacity: 0.22 }]),
    ]);
    assert.equal(groups[0], null);
    assert.equal(groups[1]!.opacity, 0.22);
    assert.equal(groups[2], groups[1]);
  });
});

void suite("translucent elements (#222)", () => {
  const pixels = (f: Frame) =>
    new Resvg(frameToSvg(f), { fitTo: { mode: "width", value: 160 } }).render()
      .pixels;

  void test("a group's opacity fades what it holds as one picture", () => {
    const f = run([{ id: "s", use: "Solid", props: { fade: 0.5 } }]);
    const marks = of(f, "s");
    assert.equal(marks.length, 4);
    for (const m of marks) {
      assert.deepEqual(m.layers, [
        { id: "s", opacity: 1 },
        { id: "s/solid", opacity: 0.5 },
      ]);
      assert.equal(m.opacity, 0.5);
    }
    const svg = frameToSvg(f);
    assert.deepEqual(groupsIn(svg), ["0.5"]);
    assert.doesNotMatch(svg, /fill-opacity|stroke-opacity/);
    // Where the rectangle's outline crosses the circle's body, at scene
    // (-0.2, 0), the fill covers it: only the fill shows, made fainter,
    // and no red shows through.
    const png = pixels(f);
    const solid = pixels(run([{ id: "s", use: "Solid" }]));
    const back = pixels(run([]));
    const i = (45 * 160 + 78) * 4;
    for (let c = 0; c < 3; c++) {
      const want = back[i + c]! + 0.5 * (solid[i + c]! - back[i + c]!);
      assert.ok(
        Math.abs(png[i + c]! - want) <= 2,
        `channel ${c}: ${png[i + c]} against ${want}`,
      );
    }
  });

  void test("a group at full opacity makes no layer", () => {
    const f = run([{ id: "s", use: "Solid" }]);
    for (const m of of(f, "s")) {
      assert.deepEqual(m.layers, [{ id: "s", opacity: 1 }]);
    }
    assert.deepEqual(groupsIn(frameToSvg(f)), []);
  });

  void test("a group inside a faded node is a layer inside the node's", () => {
    const f = run([
      { id: "s", use: "Solid", props: { fade: 0.5 }, opacity: 0.4 },
    ]);
    const marks = of(f, "s");
    const groups = layerGroups(marks);
    marks.forEach((m, i) => {
      assert.deepEqual(m.layers, [
        { id: "s", opacity: 0.4 },
        { id: "s/solid", opacity: 0.5 },
      ]);
      assert.ok(Math.abs(m.opacity - 0.2) < 1e-9);
      // Inside both groups, each part is solid.
      assert.ok(Math.abs(opacityWithin(m, groupChain(groups[i]!)) - 1) < 1e-9);
    });
    const svg = frameToSvg(f);
    assert.deepEqual(groupsIn(svg), ["0.4", "0.5"]);
  });

  void test("a component used at an opacity is one picture inside its user", () => {
    const f = run([{ id: "n", use: "Nested" }]);
    for (const m of of(f, "n")) {
      assert.deepEqual(m.layers, [
        { id: "n", opacity: 1 },
        { id: "n/inner", opacity: 0.5 },
      ]);
    }
    assert.deepEqual(groupsIn(frameToSvg(f)), ["0.5"]);
  });

  void test("a node fading out keeps its groups inside its own layer", () => {
    const f = run([{ id: "s", use: "Solid", props: { fade: 0.5 } }]);
    const m = fadeNode(of(f, "s")[0]!, 0.4);
    assert.deepEqual(m.layers, [
      { id: "s", opacity: 0.4 },
      { id: "s/solid", opacity: 0.5 },
    ]);
  });

  void test("a group turning translucent blends its layer from opaque", () => {
    const a = run([{ id: "s", use: "Solid" }]);
    const b = run([{ id: "s", use: "Solid", props: { fade: 0.2 } }]);
    const m = morphMark(of(a, "s")[0]!, of(b, "s")[0]!, 0.5, new MorphCache());
    assert.deepEqual(m.layers, [
      { id: "s", opacity: 1 },
      { id: "s/solid", opacity: 0.6 },
    ]);
    assert.ok(Math.abs(m.opacity - 0.6) < 1e-9);
    // Back the other way, too.
    const r = morphMark(of(b, "s")[0]!, of(a, "s")[0]!, 0.25, new MorphCache());
    assert.ok(Math.abs(r.layers![1]!.opacity - 0.4) < 1e-9);
  });
});

void suite("translucency over time", () => {
  void test("a node fading to an opacity blends its layer, so it fades as one picture", () => {
    const a = run([{ id: "p", use: "Pair" }]);
    const b = run([{ id: "p", use: "Pair", opacity: 0.2 }]);
    const m = morphMark(of(a, "p")[0]!, of(b, "p")[0]!, 0.5, new MorphCache());
    assert.ok(Math.abs(m.layers![0]!.opacity - 0.6) < 1e-9);
    assert.ok(Math.abs(m.opacity - 0.6) < 1e-9);
  });

  void test("a node fading in or out as a whole fades its own layer", () => {
    const f = run([
      { id: "a", use: "Pair" },
      { id: "row", use: "Row", props: { items: ["a"] }, opacity: 0.5 },
    ]);
    const m = fadeNode(of(f, "a")[0]!, 0.4);
    assert.deepEqual(m.layers, [
      { id: "row", opacity: 0.5 },
      { id: "a", opacity: 0.4 },
    ]);
    assert.ok(Math.abs(m.opacity - 0.2) < 1e-9);
  });
});

void suite("translucent layers in resvg", () => {
  // resvg panics on a layer inside another that starts more than twice
  // the canvas's size from the outer one's corner (svg.ts, safeGroups).
  const nodes: SceneNode[] = [
    { id: "pole", use: "Pole", place: { center: [0, -4] }, opacity: 0.5 },
    { id: "pair", use: "Pair", place: { center: [5, -3.5] }, opacity: 0.5 },
  ];

  void test("a node that reaches far off the picture is drawn without its group", () => {
    const svg = frameToSvg(run(nodes), { width: 320 });
    assert.deepEqual(groupsIn(svg), ["0.5"], "the pair's group alone");
    new Resvg(svg).render();
  });

  void test("in a picture nested in another, as a film's tile, the groups are those of a picture alone", () => {
    // The tile is no picture of its own, which resvg would size by all
    // it holds, but a group placed in the sheet (#214).
    const tile = frameToSvg(run(nodes), {
      width: 320,
      nested: { x: 330, y: 0 },
    });
    assert.match(tile, /^<g transform="matrix\(1 0 0 1 330 0\)">/);
    assert.deepEqual(groupsIn(tile), ["0.5"], "the pair's group alone");
    // Laid out as a film lays out its tiles, it draws.
    new Resvg(
      `<svg xmlns="http://www.w3.org/2000/svg" width="660" height="200">${tile}</svg>`,
    ).render();
    const near = frameToSvg(run([nodes[1]!]), {
      width: 320,
      nested: { x: 0, y: 0 },
    });
    assert.deepEqual(groupsIn(near), ["0.5"]);
  });
});
