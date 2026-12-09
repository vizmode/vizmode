import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import type { Element } from "../src/element.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Path } from "../src/path.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { frameToSvg } from "../src/svg.ts";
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
  void test('"none" is no fill or no stroke, as null is', () => {
    const f = draw(() => [
      circle(0.5, { key: "ring", fill: "none", stroke: "teal" }),
      rect(1, 1, { key: "solid", at: [2, 0], fill: "gold", stroke: "none" }),
    ]);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const ring = f.marks.find((m) => m.key === "d/ring")!;
    const solid = f.marks.find((m) => m.key === "d/solid")!;
    assert.equal(ring.fill, null);
    assert.notEqual(ring.stroke, null);
    assert.equal(solid.stroke, null);
    assert.notEqual(solid.fill, null);
  });

  void test("color: null inherits the color, as an unset one does, and any non-color says so in words", () => {
    const f = draw(() => [
      rect(1, 1, { key: "box", color: null, fill: null, dash: [0.1, 0.1] }),
      text("hi", { key: "t", color: null, halo: null } as never),
      circle(0.5, { key: "c", color: "none" }),
    ]);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const box = f.marks.find((m) => m.key === "d/box")!;
    assert.notEqual(box.stroke, null, "drawn in the inherited ink");
    assert.ok(!f.marks.some((m) => m.halo === true), "halo: null is none");
    const bad = draw(() => [rect(1, 1, { key: "x", color: 3 } as never)]);
    assert.match(
      bad.issues.map(formatIssue).join("\n"),
      /color: 3 is not a color; give a palette name such as "teal", "#rrggbb", or leave it out/,
    );
    assert.doesNotMatch(bad.issues.map(formatIssue).join("\n"), /reading/);
  });

  void test('text with "backing" knocks out what lies under its whole box, between its letters too', () => {
    const f = draw(() => [
      rect(3, 1, { key: "box", fill: null, dash: [0.1, 0.1] }),
      text("Shards", {
        key: "t",
        align: "center",
        valign: "middle",
        backing: true,
      }),
    ]);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const at = (key: string) => f.marks.findIndex((m) => m.key === key);
    const backing = f.marks[at("d/t/backing~halo")]!;
    assert.ok(backing !== undefined, f.marks.map((m) => m.key).join(" "));
    assert.equal(backing.halo, true);
    assert.equal(backing.stroke, null);
    assert.ok(at("d/box") < at("d/t/backing~halo"), "over what came before");
    const glyphs = f.marks.filter((m) => m.glyph !== undefined);
    assert.ok(
      glyphs.every((g) => f.marks.indexOf(g) > f.marks.indexOf(backing)),
    );
    // It covers every letter, and the gaps between them.
    const box = markBox(backing);
    for (const g of glyphs) {
      const b = markBox(g);
      assert.ok(b.x0 >= box.x0 && b.x1 <= box.x1, g.glyph);
    }
    assert.match(frameToSvg(f, { width: 400 }), /<path/);
    // A color matches what the text sits on; a bad value says so.
    const tinted = draw(() => text("x", { key: "t", backing: "gold" }));
    assert.ok(tinted.marks.some((m) => m.key === "d/t/backing~halo"));
    const bad = draw(() => text("x", { key: "t", backing: 7 } as never));
    assert.match(
      bad.issues.map(formatIssue).join("\n"),
      /backing is true, for the background's color, or a color such as "green-dark"/,
    );
  });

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
          'node "d": polygon() has no option "smooth", so it is ignored; for a smooth line through points, use curve(points), with {closed: true} for an outline; its options are color, fill, stroke, width, dash, opacity, cap, join, trueColor, scaleWidth, pen, blur, glow, blend, key, at, rotate, scale, pivot, depth',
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

  void test("pivot turns and sizes an element about a point of its own", () => {
    const hip: [number, number] = [-1.4, -1.9];
    const leg = (opts: object) =>
      draw(() =>
        VIZMODE_MODULE.group({ key: "leg", ...opts }, [
          VIZMODE_MODULE.line(hip, [-1.4, -3.9], { key: "bone" }),
        ]),
      );
    const ends = (f: Frame) => {
      const m = f.marks.find((k) => k.key === "d/leg/bone")!;
      const p = m.path[0]!.pts;
      const at = (x: number, y: number) => [
        m.matrix[0] * x + m.matrix[2] * y + m.matrix[4],
        m.matrix[1] * x + m.matrix[3] * y + m.matrix[5],
      ];
      return [at(p[0]!, p[1]!), at(p.at(-2)!, p.at(-1)!)];
    };
    // Turned a quarter about the hip, the hip stays and the foot swings
    // out to the right: what the nested-group idiom did by hand.
    const [top, foot] = ends(leg({ pivot: hip, rotate: 90, at: [0.5, 0] })).map(
      (v) => v.map((n) => Math.round(n * 1e6) / 1e6),
    );
    assert.deepEqual(top, [-0.9, -1.9]);
    assert.deepEqual(foot, [1.1, -1.9]);
    // Halved about the hip, the leg shortens toward it.
    const [, half] = ends(leg({ pivot: hip, scale: 0.5 }));
    assert.ok(
      Math.abs(half![1]! - -2.9) < 1e-9,
      `foot at ${JSON.stringify(half)}`,
    );
    const bad = draw(() =>
      VIZMODE_MODULE.group({ key: "leg", pivot: 3 } as never, []),
    );
    assert.match(
      bad.issues.map(formatIssue).join("\n"),
      /pivot must be \[x, y\], the point in the element's own coordinates that rotate and scale turn it about; got 3/,
    );
  });

  void test("at moves a turned group, pivot and all, as place moves a turned node", () => {
    // An egg's cap, cut at x = 0.85, lifted off and tipped about the
    // middle of its cut (#97).
    const cut: [number, number] = [0.85, 0];
    const shell: [number, number][] = [
      [0.85, 0.8],
      [1.2, 0.5],
      [1.32, 0],
      [1.2, -0.5],
      [0.85, -0.8],
    ];
    const lift: [number, number] = [0.7, 0.45];
    const drawn = (f: Frame, key: string) => {
      const m = f.marks.find((k) => k.key === key)!;
      const p = m.path[0]!.pts;
      const out: [number, number][] = [];
      for (let i = 0; i < p.length; i += 6) {
        out.push([
          m.matrix[0] * p[i]! + m.matrix[2] * p[i + 1]! + m.matrix[4],
          m.matrix[1] * p[i]! + m.matrix[3] * p[i + 1]! + m.matrix[5],
        ]);
      }
      return out;
    };
    const library = new Map<string, Component>([
      ...STANDARD_COMPONENTS,
      [
        "Lifted",
        component({
          props: z.object({}),
          render: () =>
            VIZMODE_MODULE.group(
              { key: "cap", at: lift, rotate: -35, pivot: cut },
              [VIZMODE_MODULE.polyline(shell, { key: "shell" })],
            ),
          bounds: () => [-5, -5, 5, 5],
        }),
      ],
      [
        "Cap",
        component({
          props: z.object({}),
          render: () => VIZMODE_MODULE.polyline(shell, { key: "shell" }),
          // Centered on the cut, which a node's rotate turns about.
          bounds: () => [0.35, -1, 1.35, 1],
        }),
      ],
    ]);
    const f = evaluateScene(
      {
        name: "t",
        nodes: [
          { id: "g", use: "Lifted", place: { center: [0, 0] } },
          {
            id: "n",
            use: "Cap",
            rotate: -35,
            place: { center: [cut[0] + lift[0], cut[1] + lift[1]] },
          },
        ],
        params: {},
        camera: {},
      },
      library,
      shaper,
    );
    const a = (-35 * Math.PI) / 180;
    // Turned about the cut in the group's own coordinates, then moved
    // by at: the cut lands at cut + at, and the rest swings about it.
    const expected = shell.map(([x, y]) => {
      const dx = x - cut[0];
      const dy = y - cut[1];
      return [
        cut[0] + lift[0] + Math.cos(a) * dx - Math.sin(a) * dy,
        cut[1] + lift[1] + Math.sin(a) * dx + Math.cos(a) * dy,
      ];
    });
    const near = (got: [number, number][], what: string) =>
      got.forEach((p, i) =>
        assert.ok(
          Math.hypot(p[0] - expected[i]![0]!, p[1] - expected[i]![1]!) < 1e-9,
          `${what}: point ${i} at ${JSON.stringify(p)}, not ${JSON.stringify(expected[i])}`,
        ),
      );
    near(drawn(f, "g/cap/shell"), "the group");
    near(drawn(f, "n/shell"), "the node");
  });

  void test("cap and join reach the mark, and a misspelled one is an error", () => {
    const f = draw(() =>
      VIZMODE_MODULE.line([0, 0], [1, 0], {
        key: "l",
        width: 0.3,
        cap: "butt",
        join: "bevel",
      }),
    );
    const m = f.marks.find((k) => k.key === "d/l")!;
    assert.equal(m.cap, "butt");
    assert.equal(m.join, "bevel");
    assert.match(frameToSvg(f, { width: 320 }), /stroke-linecap="butt"/);
    const bad = draw(() =>
      VIZMODE_MODULE.line([0, 0], [1, 0], { cap: "flat" } as never),
    );
    assert.match(
      bad.issues.map(formatIssue).join("\n"),
      /cap is how a stroke's open ends are drawn: "round", "butt", "square"; got "flat"/,
    );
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
    // Nothing about lines; the Arrow's label, which stays, still sits
    // close over the text, and the crowding lint says so.
    assert.deepEqual(
      warnings(hidden).filter((w) => !w.includes("comes within")),
      [],
    );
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

void suite("a pen's width", () => {
  void test("is added to a stroke's, no scale widens it, and a smaller node thins it", () => {
    const library = new Map<string, Component>([
      ...STANDARD_COMPONENTS,
      [
        "Drawing",
        component({
          props: z.object({}),
          render: () => ({
            kind: "group",
            scaleWidth: true,
            scale: 2,
            children: [
              circle(1, { key: "drawn", width: 0.1, stroke: "#ffffff" }),
              circle(1, {
                key: "penned",
                width: 0.1,
                pen: 0.05,
                stroke: "#ffffff",
              }),
              circle(1, {
                key: "pen",
                width: 0,
                pen: 0.05,
                stroke: "#ffffff",
              }),
            ],
          }),
        }),
      ],
    ]);
    const widths = (scale: number) => {
      const f = evaluateScene(
        {
          name: "t",
          nodes: [
            { id: "d", use: "Drawing", place: [{ center: [0, 0] }, { scale }] },
          ],
          params: {},
          camera: {},
        },
        library,
        shaper,
      );
      return Object.fromEntries(
        f.marks.map((m): [string, number] => [
          m.key.split("/").at(-1) ?? "",
          Math.round(m.width * 1e9) / 1e9,
        ]),
      );
    };
    // The drawing's own scale of 2 and the node's widen the width; the
    // pen keeps its 0.05 at every size.
    assert.deepEqual(widths(1), { drawn: 0.2, penned: 0.25, pen: 0.05 });
    assert.deepEqual(widths(3), { drawn: 0.6, penned: 0.65, pen: 0.05 });
    // Drawn at half its size, the pen thins with it.
    assert.deepEqual(widths(0.5), { drawn: 0.1, penned: 0.125, pen: 0.025 });
  });
});
