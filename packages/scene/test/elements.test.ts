import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import type { Element } from "../src/element.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { Path } from "../src/path.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  VIZMODE_MODULE,
  circle,
  ellipse,
  polygon,
  rect,
  text,
} from "../src/std.ts";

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

const warnings = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "warning").map(formatIssue);

const TRIANGLE: [number, number][] = [
  [0, 0],
  [1, 0],
  [0, 1],
];

void suite("element options", () => {
  void test("an option no element reads is warned of, naming the element and what was meant", () => {
    const f = draw(() => [
      polygon(TRIANGLE, { key: "a", smooth: true } as never),
      circle(0.5, { key: "b", radius: 0.2 } as never),
      text("hi", { key: "c", szie: 0.4 } as never),
    ]);
    const out = warnings(f);
    assert.ok(
      out.some((w) =>
        w.startsWith(
          'node "d": polygon() has no option "smooth", so it is ignored; for a smooth line through points, use curve(points), with {closed: true} for an outline; its options are color, fill, stroke, width, dash, opacity, cap, join, key, at, rotate, scale, depth',
        ),
      ),
      out.join("\n"),
    );
    assert.ok(
      out.some((w) =>
        w.startsWith(
          'node "d": circle() has no option "radius", so it is ignored; rect() takes "radius"',
        ),
      ),
      out.join("\n"),
    );
    assert.ok(
      out.some((w) =>
        w.startsWith(
          'node "d": text() has no option "szie" (did you mean "size"?), so it is ignored',
        ),
      ),
      out.join("\n"),
    );
  });

  void test("options a constructor uses up, and a drawing's own keys, are not warned of", () => {
    const f = draw(() => [
      rect(1, 1, { key: "a", radius: 0.1, fill: "blue" }),
      VIZMODE_MODULE.curve(TRIANGLE, { key: "b", closed: true }),
      VIZMODE_MODULE.arrow([0, 0], [1, 1], { bend: 0.2, head: 0.1 }),
      VIZMODE_MODULE.blob(1, 0.5, { key: "c", seed: 2 }),
      VIZMODE_MODULE.group({ key: "g", clip: [0, 0, 1, 1] }, [circle(1)]),
      VIZMODE_MODULE.use("Dot", { r: 0.1 }, { at: [1, 0], opacity: 0.5 }),
    ]);
    assert.deepEqual(warnings(f), []);
  });

  void test("an option on a raw element is named by its kind", () => {
    const f = draw(
      () =>
        ({
          kind: "path",
          d: "M0 0 L1 1",
          thickness: 0.1,
        }) as never,
    );
    assert.ok(
      warnings(f).some((w) =>
        w.startsWith('node "d": a path element has no option "thickness"'),
      ),
      warnings(f).join("\n"),
    );
  });
});

void suite("ellipse", () => {
  void test("draws rx across and ry up, around the origin, and is in the module", () => {
    const e = ellipse(2, 0.5, { key: "e" });
    const b = pathBounds(typeof e.d === "string" ? [] : e.d);
    assert.deepEqual(
      [b.x0, b.y0, b.x1, b.y1].map((v) => Math.round(v * 1e6) / 1e6),
      [-2, -0.5, 2, 0.5],
    );
    assert.equal(VIZMODE_MODULE.ellipse, ellipse);
    // A circle is an ellipse with equal radii, so the two morph point
    // for point.
    const c = circle(1);
    assert.equal((c.d as Path)[0]!.pts.length, (e.d as Path)[0]!.pts.length);
    assert.deepEqual(warnings(draw(() => e)), []);
  });
});

void suite("characters a face lacks", () => {
  void test("come from another bundled face, or are named and left out", () => {
    // Inter has neither ⋯ nor ∀; JetBrains Mono draws both.
    const f = draw(() => text("a ⋯ b ∀x", { key: "t" }));
    assert.deepEqual(warnings(f), []);
    const drawn = f.marks.map((m) => m.glyph);
    assert.ok(drawn.includes("⋯") && drawn.includes("∀"), drawn.join(" "));
    // Drawn at the text's own size, beside its neighbors.
    const box = (g: string) => {
      const m = f.marks.find((x) => x.glyph === g)!;
      return pathBounds(m.path);
    };
    assert.ok(box("⋯").x0 > box("a").x1 && box("b").x0 > box("⋯").x1);
    assert.ok(box("⋯").x1 - box("⋯").x0 < 0.4);
    // No bundled face has this one: it is named, and no box is drawn.
    const none = draw(() => text("ok 🙂", { key: "t" }));
    assert.deepEqual(warnings(none), [
      'node "d": text "ok 🙂" has a character no bundled font draws, "🙂" (U+1F642), so it is left out; write it another way, or as TeX in a Math node',
    ]);
    assert.deepEqual(
      none.marks.map((m) => m.glyph),
      ["o", "k"],
    );
  });
});

void suite("a stroke of width 0", () => {
  void test("draws nothing, is not linted, and keeps its place", () => {
    const nodes = (width: number): SceneNode[] => [
      { id: "label", use: "Text", props: { text: "through here" } },
      { id: "l", use: "Line", props: { from: [-2, 0], to: [2, 0], width } },
      {
        id: "a",
        use: "Arrow",
        props: { from: [-2, 0.1], to: [2, 0.1], width, label: "on" },
      },
      {
        id: "c",
        use: "Connector",
        props: { from: "label", to: "far", width },
      },
      { id: "far", use: "Dot", props: { at: [5, 2] } },
    ];
    const run = (width: number) =>
      evaluateScene(
        { name: "t", nodes: nodes(width), params: {}, camera: {} },
        STANDARD_COMPONENTS,
        shaper,
      );
    const shown = run(0.04);
    assert.ok(
      warnings(shown).some((w) => w.includes("runs through the text")),
      warnings(shown).join("\n"),
    );
    const hidden = run(0);
    assert.deepEqual(
      hidden.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    assert.deepEqual(warnings(hidden), []);
    assert.deepEqual(
      hidden.marks.filter((m) => ["l", "c"].includes(m.node)),
      [],
    );
    // The Arrow keeps its label, which is a prop of its own.
    assert.ok(
      hidden.marks
        .filter((m) => m.node === "a")
        .every((m) => m.key.startsWith("a/label/")),
    );
    // A hidden line still holds the room it would take.
    assert.deepEqual(hidden.nodes.get("l")!.box, shown.nodes.get("l")!.box);
    // A filled shape with a stroke of no width keeps its fill.
    const filled = draw(() => circle(1, { key: "c", fill: "blue", width: 0 }));
    assert.equal(filled.marks.length, 1);
    assert.equal(filled.marks[0]!.stroke, null);
  });
});
