import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { FOCUS_DIM, evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { overlapArea, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle, group, rect } from "../src/std.ts";

const shaper = await testShaper();

/**
 * An organ drawn around its own 0,0, off-center the way session
 * components often are: a body, a keyed core inside it, a group of
 * keyed spots, and one anchor.
 */
const Organ = component({
  props: z.object({ r: z.number().default(1) }),
  render: (p) => [
    circle(p.r, { key: "body", fill: "#335", stroke: "#99f" }),
    circle(p.r * 0.3, {
      key: "core",
      at: [p.r * 0.4, -p.r * 0.3],
      fill: "#64c",
      stroke: null,
    }),
    group(
      { key: "spots" },
      [0, 1, 2].map((i) =>
        circle(0.05, {
          key: `s${i}`,
          at: [-p.r * 0.5 + i * 0.2, p.r * 0.4],
          fill: "#fff",
          stroke: null,
        }),
      ),
    ),
  ],
  anchors: (p) => ({ tip: [p.r, 0] }),
});

/** A long thin bar from 0,0 rightward: its origin is not its center. */
const Bar = component({
  props: z.object({}),
  render: () => rect(2, 0.4, { key: "bar", at: [1, 0] }),
  anchors: () => ({ end: [2, 0] }),
});

const LIBRARY = new Map<string, Component>([
  ...STANDARD_COMPONENTS,
  ["Organ", Organ],
  ["Bar", Bar],
]);

function scene(nodes: SceneNode[], extra: Partial<Scene> = {}): Scene {
  return { name: "test", nodes, params: {}, camera: {}, ...extra };
}

function run(s: Scene): Frame {
  return evaluateScene(s, LIBRARY, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function boxOf(marks: readonly Mark[]): Box {
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

function marksOf(f: Frame, prefix: string): Mark[] {
  return f.marks.filter(
    (m) => m.key === prefix || m.key.startsWith(`${prefix}/`),
  );
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

const organ: SceneNode = {
  id: "organ",
  use: "Organ",
  place: { origin: [-3, 1] },
};

void suite("relations against parts, anchors and keyed elements", () => {
  void test("places a node beside an anchor and against a keyed element", () => {
    const f = run(
      scene([
        organ,
        {
          id: "a",
          use: "Text",
          props: { text: "tip" },
          place: { beside: "organ.tip", side: "right", gap: 0.3 },
        },
        {
          id: "b",
          use: "Text",
          props: { text: "core" },
          place: { beside: "organ.core", side: "below", gap: 0.1 },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("a")!.box;
    near(a.x0, -3 + 1 + 0.3);
    near((a.y0 + a.y1) / 2, 1);
    // The core is drawn at 0.4, -0.3 from the origin with radius 0.3.
    const b = f.nodes.get("b")!.box;
    near((b.x0 + b.x1) / 2, -3 + 0.4, 1e-3);
    near(b.y1, 1 - 0.3 - 0.3 - 0.1, 1e-3);
    // A keyed element named by another node is listed among its parts.
    assert.ok(f.nodes.get("organ")!.parts.core !== undefined);
  });

  void test("a missing name lists the node's parts, anchors and keyed elements", () => {
    const f = run(
      scene([
        organ,
        {
          id: "a",
          use: "Text",
          props: { text: "x" },
          place: { beside: "organ.cor" },
        },
        {
          id: "k",
          use: "Connector",
          props: { from: "organ", to: "organ.nope" },
        },
        {
          id: "d",
          use: "Dot",
          props: { at: { $: "@organ.spot" } },
        },
      ]),
    );
    const out = errors(f);
    assert.ok(
      out.includes(
        'node "a": is placed relative to "organ.cor", but "organ" has no part, anchor or keyed element "cor" (did you mean "core"?); it has anchors tip; keyed elements body, core, spots, s0, s1, s2',
      ),
      out.join("\n"),
    );
    assert.ok(
      out.some((e) =>
        e.startsWith(
          'node "k": prop "to": names "organ.nope", but "organ" has no part, anchor or keyed element "nope"',
        ),
      ),
      out.join("\n"),
    );
    assert.ok(
      out.some((e) =>
        e.startsWith(
          'node "d": prop "at": reads @organ.spot, but "organ" has no part, anchor or keyed element "spot"',
        ),
      ),
      out.join("\n"),
    );
  });

  void test("expressions read a keyed element as a part", () => {
    const f = run(
      scene([
        organ,
        { id: "d", use: "Dot", props: { at: { $: "@organ.core.top" } } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const dot = boxOf(marksOf(f, "d"));
    near((dot.x0 + dot.x1) / 2, -3 + 0.4, 1e-3);
    near((dot.y0 + dot.y1) / 2, 1 - 0.3 + 0.3, 1e-3);
  });
});

void suite("anchors on an inline Shape", () => {
  // An ALU drawn inline, as the 6502 session drew one, moved right.
  const alu: SceneNode = {
    id: "alu",
    use: "Shape",
    props: {
      points: [
        [-1, 0.8],
        [-0.25, 0.8],
        [0, 0.5],
        [0.25, 0.8],
        [1, 0.8],
        [0.5, -0.8],
        [-0.5, -0.8],
      ],
      closed: true,
      anchors: { inA: [-0.6, 0.8], out: [0, -0.8] },
    },
    place: { origin: [2, 0] },
  };

  void test("expressions, Connectors and placement reach its named points", () => {
    const f = run(
      scene([
        alu,
        {
          id: "reg",
          use: "Box",
          props: { label: "A" },
          place: { center: [-4, 3] },
        },
        { id: "p", use: "Dot", props: { at: { $: "@alu.inA" } } },
        { id: "w", use: "Connector", props: { from: "reg", to: "alu.inA" } },
        {
          id: "res",
          use: "Text",
          props: { text: "result" },
          place: { beside: "alu.out", side: "below", gap: 0.2 },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const dot = boxOf(marksOf(f, "p"));
    near((dot.x0 + dot.x1) / 2, 2 - 0.6, 1e-3);
    near((dot.y0 + dot.y1) / 2, 0.8, 1e-3);
    // The wire ends at the input, short of it by the Connector's gap,
    // not at the shape's box.
    const wire = boxOf(marksOf(f, "w"));
    near(wire.x1, 2 - 0.6, 0.15);
    near(wire.y0, 0.8, 0.15);
    const res = f.nodes.get("res")!.box;
    near((res.x0 + res.x1) / 2, 2, 1e-3);
    near(res.y1, -0.8 - 0.2, 1e-3);
  });
});

void suite("an edge of the frame fixes one axis", () => {
  const box = (place: SceneNode["place"]): SceneNode => ({
    id: "b",
    use: "Box",
    props: { width: 2, height: 1 },
    ...(place === undefined ? {} : { place }),
  });
  const anchor: SceneNode = {
    id: "a",
    use: "Box",
    props: { width: 1, height: 1 },
    place: { center: [0, 2] },
  };

  void test('"right" keeps the node on the right edge while another relation sets its y', () => {
    for (const place of [
      [{ at: "right" }, { align: "top", with: "a" }],
      [{ align: "top", with: "a" }, { at: "right" }],
    ] as const) {
      const f = run(scene([anchor, box([...place])]));
      assert.deepEqual(errors(f), []);
      const b = f.nodes.get("b")!.box;
      near(b.x1, 8 - 0.5);
      near(b.y1, 2.5);
    }
  });

  void test('"top" and "left" together put it in the corner, each fixing its own axis', () => {
    const f = run(
      scene([
        box([
          { at: "top", margin: 0.2 },
          { at: "left", margin: 0.3 },
        ]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const b = f.nodes.get("b")!.box;
    near(b.x0, -8 + 0.3);
    near(b.y1, 4.5 - 0.2);
  });

  void test("alone, an edge still centers along it", () => {
    const f = run(scene([box({ at: "bottom" })]));
    const b = f.nodes.get("b")!.box;
    near((b.x0 + b.x1) / 2, 0);
    near(b.y0, -4.5 + 0.5);
  });

  void test("fixing the edge's own axis twice is still an error, and so is a corner with another relation", () => {
    const twice = run(scene([anchor, box([{ at: "right" }, { beside: "a" }])]));
    assert.match(
      errors(twice).join("\n"),
      /place \{"beside":"a"\} fixes x and y, but \{"at":"right"\} already fixes x; give each axis one relation\. "beside" fixes both axes: x by its side, and y by its "align"/,
    );
    const corner = run(
      scene([anchor, box([{ at: "topRight" }, { align: "top", with: "a" }])]),
    );
    assert.match(
      errors(corner).join("\n"),
      /place \{"align":"top","with":"a"\} fixes y, but \{"at":"topRight"\} already fixes y; give each axis one relation\. "at": "topRight" fixes both axes; its edge alone, \{"at":"right"\}, fixes only x/,
    );
  });

  void test('"centerX" centers across the frame and fixes only x; "centerY" only y', () => {
    const across = run(
      scene([anchor, box([{ at: "centerX" }, { align: "top", with: "a" }])]),
    );
    assert.deepEqual(errors(across), []);
    const b = across.nodes.get("b")!.box;
    near((b.x0 + b.x1) / 2, 0);
    near(b.y1, 2.5);
    const nudged = run(
      scene([
        anchor,
        box([
          { at: "centerY", offset: [0, 1] },
          { at: "left", margin: 1 },
        ]),
      ]),
    );
    assert.deepEqual(errors(nudged), []);
    const c = nudged.nodes.get("b")!.box;
    near((c.y0 + c.y1) / 2, 1);
    near(c.x0, -8 + 1);
    // Alone, a center line centers on both, as an edge does along it.
    const alone = run(scene([box({ at: "centerX" })])).nodes.get("b")!.box;
    near((alone.x0 + alone.x1) / 2, 0);
    near((alone.y0 + alone.y1) / 2, 0);
  });

  void test('"center" with a relation that sets one axis points at the center line, and at an edge\'s own offset', () => {
    const level = run(
      scene([anchor, box([{ at: "center" }, { align: "top", with: "a" }])]),
    );
    assert.match(
      errors(level).join("\n"),
      /fixes y, but \{"at":"center"\} already fixes y; give each axis one relation\. "at": "center" fixes both axes; \{"at":"centerX"\} fixes only x, and \{"align":"top","with":"a"\} sets y$/,
    );
    const edge = run(
      scene([
        box([
          { at: "top", margin: 0.3 },
          { at: "center", offset: [2, -1] },
        ]),
      ]),
    );
    assert.match(
      errors(edge).join("\n"),
      /"at": "center" fixes both axes; \{"at":"centerX","offset":\[2,-1\]\} fixes only x, and \{"at":"top","margin":0.3\} sets y\. Or keep the edge alone, which centers it along that edge, and put the offset on it: \{"at":"top","margin":0.3,"offset":\[2,0\]\}$/,
    );
    // The edge with the offset on it does what was meant.
    const fixed = run(
      scene([box({ at: "top", margin: 0.3, offset: [2, 0] })]),
    ).nodes.get("b")!.box;
    near((fixed.x0 + fixed.x1) / 2, 2);
    near(fixed.y1, 4.5 - 0.3);
  });
});

void suite("placing by origin", () => {
  void test("puts the component's own 0,0 at a point, not its box's center", () => {
    const f = run(
      scene([{ id: "bar", use: "Bar", place: { origin: [1, 2] } }]),
    );
    assert.deepEqual(errors(f), []);
    const b = f.nodes.get("bar")!.box;
    near(b.x0, 1);
    near(b.x1, 3);
    near((b.y0 + b.y1) / 2, 2);
  });

  void test("at another node's center, at an anchor, with an offset", () => {
    const f = run(
      scene([
        { id: "bar", use: "Bar", place: { origin: [1, 2] } },
        { id: "a", use: "Bar", place: { origin: "bar" } },
        {
          id: "b",
          use: "Bar",
          place: { origin: "bar.end", offset: [0, -1] },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    near(f.nodes.get("a")!.box.x0, 2);
    near(f.nodes.get("b")!.box.x0, 3);
    near((f.nodes.get("b")!.box.y0 + f.nodes.get("b")!.box.y1) / 2, 1);
  });

  void test("a scaled node keeps its origin at the point", () => {
    const f = run(
      scene([
        {
          id: "bar",
          use: "Bar",
          place: [{ origin: [1, 0] }, { scale: 2 }],
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    near(f.nodes.get("bar")!.box.x0, 1);
    near(f.nodes.get("bar")!.box.x1, 5);
  });

  void test("rejects an origin that is not a point or a name", () => {
    const f = run(
      scene([{ id: "bar", use: "Bar", place: { origin: [1] as never } }]),
    );
    assert.match(errors(f).join("\n"), /"origin" puts the component's own 0,0/);
  });

  void test("sets a node on another: its box's bottom on the other's top, following it, nudged by an offset", () => {
    const f = run(
      scene([
        { id: "a", use: "Bar", place: { center: [2, -1] } },
        { id: "b", use: "Bar", place: { on: "a", offset: [0.5, 0] } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("a")!.box;
    const b = f.nodes.get("b")!.box;
    near(b.y0, a.y1);
    near((b.x0 + b.x1) / 2, (a.x0 + a.x1) / 2 + 0.5);
    const bad = run(
      scene([
        { id: "a", use: "Bar" },
        { id: "b", use: "Bar", place: { on: 3 } as never },
      ]),
    );
    assert.match(errors(bad).join("\n"), /"on" names the node/);
  });
});

void suite("rotate", () => {
  void test("turns the drawing, its anchors and its layout box about its center", () => {
    const f = run(
      scene([
        { id: "bar", use: "Bar", rotate: 90, place: { center: [0, 0] } },
        {
          id: "label",
          use: "Text",
          props: { text: "beside" },
          place: { beside: "bar", side: "right", gap: 0.5 },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("bar")!;
    // A 2 by 0.4 bar turned upright: 0.4 wide, 2 tall.
    near(info.box.x1 - info.box.x0, 0.4);
    near(info.box.y1 - info.box.y0, 2);
    // Its end, at the right of the bar, is now at the top.
    near(info.anchors.end![0], 0);
    near(info.anchors.end![1], 1);
    const drawn = boxOf(marksOf(f, "bar"));
    near(drawn.x1 - drawn.x0, 0.4);
    // A neighbor is placed against the turned box.
    near(f.nodes.get("label")!.box.x0, 0.2 + 0.5);
  });

  void test("turns about the box's center, carrying the origin with it", () => {
    const f = run(
      scene([
        { id: "bar", use: "Bar", rotate: 180, place: { origin: [0, 0] } },
      ]),
    );
    // Turned about its middle, the bar's 0,0 end is now its right end,
    // and that end is the one pinned to the point: the bar runs left.
    const b = f.nodes.get("bar")!.box;
    near(b.x0, -2);
    near(b.x1, 0);
    near(f.nodes.get("bar")!.anchors.end![0], -2);
  });

  void test("a set of rotate swings the node round over the change", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: LIBRARY,
      beat: {
        script: [
          { add: { id: "bar", use: "Bar", place: { center: [0, 0] } } },
          { say: "It turns upright." },
          { set: "bar", rotate: 90, at: "turns", over: "line" },
        ],
      },
    });
    const change = p.schedule(0).changes.at(-1)!;
    const mid = p.frame(0, (change.start + change.end) / 2, "alone");
    const end = mid.nodes.get("bar")!.anchors.end!;
    // Half way, the end has swung to 45 degrees, on the circle it turns
    // on, rather than cutting straight across it.
    near(Math.hypot(end[0], end[1]), 1, 1e-6);
    near(Math.atan2(end[1], end[0]), Math.PI / 4, 1e-6);
  });
});

void suite("relations combined, as the diagrams guide teaches them", () => {
  const box = (id: string, place: unknown): SceneNode => ({
    id,
    use: "Box",
    props: { label: id, width: 1, height: 0.6 },
    place: place as NonNullable<SceneNode["place"]>,
  });
  const title = box("title", { at: "top", margin: 0.5 });

  void test("edges combine on one node, each with its own margin", () => {
    const f = run(
      scene([
        box("corner", [
          { at: "left", margin: 0.6 },
          { at: "top", margin: 0.4 },
        ]),
        title,
        box("level", [
          { at: "left", margin: 0.6 },
          { align: "top", with: "title" },
        ]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const corner = f.nodes.get("corner")!.box;
    near(corner.x0, -8 + 0.6, 1e-6);
    near(corner.y1, 4.5 - 0.4, 1e-6);
    near(f.nodes.get("level")!.box.y1, f.nodes.get("title")!.box.y1, 1e-6);
  });

  void test("beside with another relation is refused; align on each axis is not", () => {
    const f = run(
      scene([
        title,
        box("parse", { at: "center" }),
        box("side", [
          { beside: "parse", side: "right" },
          { align: "top", with: "title" },
        ]),
        box("both", [
          { align: "left", with: "parse" },
          { align: "top", with: "title" },
        ]),
      ]),
    );
    assert.deepEqual(errors(f), [
      'node "side": place {"align":"top","with":"title"} fixes y, but {"beside":"parse","side":"right"} already fixes y; give each axis one relation. "beside" fixes both axes: x by its side, and y by its "align" ("start", "center" or "end" of "parse"). To keep it right of "parse" and line it up with "title", give beside that align and with instead: {"beside":"parse","side":"right","align":"start","with":"title"}',
    ]);
    const both = f.nodes.get("both")!.box;
    near(both.x0, f.nodes.get("parse")!.box.x0, 1e-6);
    near(both.y1, f.nodes.get("title")!.box.y1, 1e-6);
  });
});

void suite("focus and pulse on parts", () => {
  void test("a focused part stays lit and the rest of its node dims", () => {
    const f = run(scene([organ], { focus: ["organ.core"] }));
    assert.deepEqual(errors(f), []);
    const core = marksOf(f, "organ/core");
    const body = marksOf(f, "organ/body");
    assert.ok(core.length > 0 && core.every((m) => m.opacity === 1));
    assert.ok(body.every((m) => Math.abs(m.opacity - FOCUS_DIM) < 1e-9));
  });

  void test("a part named by its path is focused within its node: lit, the rest of the node dimmed but drawn", () => {
    const other: SceneNode = {
      id: "other",
      use: "Box",
      props: { label: "beside" },
      place: { at: "right" },
    };
    const f = run(scene([organ, other], { focus: ["organ.spots.s1"] }));
    assert.deepEqual(errors(f), []);
    const lit = marksOf(f, "organ/spots/s1");
    assert.ok(lit.length > 0 && lit.every((m) => m.opacity === 1));
    for (const rest of [
      "organ/body",
      "organ/core",
      "organ/spots/s0",
      "organ/spots/s2",
    ]) {
      const ms = marksOf(f, rest);
      assert.ok(ms.length > 0, rest);
      assert.ok(
        ms.every((m) => Math.abs(m.opacity - FOCUS_DIM) < 1e-9),
        `${rest} is dimmed, not hidden`,
      );
    }
    assert.ok(
      marksOf(f, "other").every((m) => m.opacity < 1 && m.opacity > 0),
      "other nodes dim as well",
    );
  });

  void test("a focused hole keeps the shape it is cut from lit", () => {
    // Pores as dark as the background on an envelope, as the cell
    // session drew them: dimming the envelope would leave nothing for
    // the pores to show against.
    const Nucleus = component({
      props: z.object({}),
      render: () => [
        circle(1.2, { key: "envelope", fill: "#2b2452", stroke: null }),
        circle(0.6, { key: "inner", fill: "#30295e", stroke: null }),
        group(
          { key: "pores" },
          [0, 1].map((i) =>
            circle(0.07, {
              key: `p${i}`,
              at: [i === 0 ? 1 : -1, 0],
              fill: "#1d2e33",
              stroke: null,
            }),
          ),
        ),
        circle(0.2, { key: "nucleolus", fill: "#191919", stroke: null }),
        circle(0.1, { key: "bright", at: [0, 0.9], fill: "#fff" }),
      ],
    });
    const library = new Map([...LIBRARY, ["Nucleus", Nucleus]]);
    const lit = (focus: string) => {
      const f = evaluateScene(
        scene([{ id: "n", use: "Nucleus" }], { focus: [focus] }),
        library,
        shaper,
      );
      assert.deepEqual(errors(f), []);
      return new Set(
        f.marks.filter((m) => m.opacity === 1).map((m) => m.key.split("/")[1]),
      );
    };
    // The envelope under the pores stays lit; the inner disc, which
    // no pore lies on, dims with the rest.
    assert.deepEqual(lit("n.pores"), new Set(["envelope", "pores"]));
    // A dark nucleolus lies on both discs, the envelope and the inner.
    assert.deepEqual(
      lit("n.nucleolus"),
      new Set(["envelope", "inner", "nucleolus"]),
    );
    // A part that reads on its own keeps the focus to itself.
    assert.deepEqual(lit("n.bright"), new Set(["bright"]));
  });

  void test("a part declared as a box lights the marks drawn in it", () => {
    const f = run(
      scene(
        [
          {
            id: "code",
            use: "Code",
            props: { source: "let a = 1;\nlet b = 2;" },
          },
        ],
        { focus: ["code.b"] },
      ),
    );
    assert.deepEqual(errors(f), []);
    const lit = f.marks.filter((m) => m.opacity === 1);
    assert.ok(lit.length > 0);
    assert.ok(lit.every((m) => m.key.startsWith("code/l2/")));
  });

  void test("focus on an unknown part says what there is", () => {
    const f = run(scene([organ], { focus: ["organ.cor"] }));
    assert.deepEqual(errors(f), [
      'focus: "organ" has no part or keyed element "cor" (did you mean "core"?); it has anchors tip; keyed elements body, core, spots, s0, s1, s2',
    ]);
  });

  void test("focus on an anchor rings the point and keeps its node lit", () => {
    const f = run(
      scene([organ, { id: "other", use: "Box", place: { center: [4, 0] } }], {
        focus: ["organ.tip"],
      }),
    );
    assert.deepEqual(errors(f), []);
    const ring = f.marks.filter((m) => m.key === "organ/~ring/tip");
    assert.equal(ring.length, 1);
    assert.equal(ring[0]!.opacity, 1);
    const tip = f.nodes.get("organ")!.anchors.tip!;
    const box = markBox(ring[0]!);
    assert.ok(
      Math.abs((box.x0 + box.x1) / 2 - tip[0]) < 1e-9 &&
        Math.abs((box.y0 + box.y1) / 2 - tip[1]) < 1e-9,
      "centered on the anchor",
    );
    // The node the point is on stays lit; the rest of the scene dims.
    const own = f.marks.filter((m) => m.node === "organ" && m !== ring[0]);
    assert.ok(own.length > 0 && own.every((m) => m.opacity === 1));
    const rest = f.marks.filter((m) => m.node === "other");
    assert.ok(rest.length > 0 && rest.every((m) => m.opacity < 1));
    // The ring is drawn over the node, not a part of it to name.
    assert.equal(
      f.marks.filter((m) => m.node === "organ" && m.key.includes("~ring"))
        .length,
      1,
    );
  });

  void test("focus on a part and an anchor of one node lights the part and rings the point", () => {
    const f = run(scene([organ], { focus: ["organ.core", "organ.tip"] }));
    assert.deepEqual(errors(f), []);
    assert.equal(f.marks.filter((m) => m.key === "organ/~ring/tip").length, 1);
    const own = f.marks.filter(
      (m) => m.node === "organ" && !m.key.includes("~ring"),
    );
    assert.ok(own.some((m) => m.opacity === 1));
    assert.ok(
      own.some((m) => m.opacity < 1),
      "the rest of the node dims",
    );
  });

  void test("focus, pulse and flow steps name parts of nodes that exist", () => {
    const fold = (step: object) =>
      foldBeat({ ...EMPTY_SCENE, nodes: [organ] }, {
        script: [{ say: "Look." }, step],
      } as Beat).issues.map((i) => i.message);
    assert.deepEqual(fold({ focus: "organ.core" }), []);
    assert.deepEqual(fold({ pulse: ["organ.core", "organ"] }), []);
    assert.match(
      fold({ pulse: "organs.core" }).join(),
      /there is no node "organs" to pulse \(did you mean "organ"\?\)/,
    );
    // A flow passes through a part, as through a node with no shaft.
    assert.deepEqual(fold({ flow: ["organ.core", "organ.tip"] }), []);
    assert.match(
      fold({ flow: "organs.core" }).join(),
      /there is no node "organs" to send a flow along \(did you mean "organ"\?\)/,
    );
  });

  void test("a pulse on a part swells that part about its own center", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: LIBRARY,
      beat: {
        script: [
          { add: organ },
          { say: "This is the core." },
          { pulse: "organ.core", at: "core" },
        ],
      },
    });
    const pulse = p.schedule(0).changes.at(-1)!;
    const during = p.frame(0, (pulse.start + pulse.end) / 2, "alone");
    const after = p.end(0);
    const width = (f: { marks: readonly Mark[] }, key: string) => {
      const b = boxOf(f.marks.filter((m) => m.key.startsWith(key)));
      return b.x1 - b.x0;
    };
    assert.ok(width(during, "organ/core") > width(after, "organ/core") * 1.05);
    near(width(during, "organ/body"), width(after, "organ/body"));
    const center = (f: { marks: readonly Mark[] }) => {
      const b = boxOf(f.marks.filter((m) => m.key.startsWith("organ/core")));
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    };
    near(center(during)[0]!, center(after)[0]!);
    near(center(during)[1]!, center(after)[1]!);
  });

  void test("a pulse on an anchor rings the point while it runs", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: LIBRARY,
      beat: {
        script: [
          { add: organ },
          { say: "This is the tip." },
          { pulse: "organ.tip", at: "tip" },
        ],
      },
    });
    const pulse = p.schedule(0).changes.at(-1)!;
    const ring = (t: number) =>
      p.frame(0, t, "alone").marks.filter((m) => m.key === "organ/~ring/tip");
    const mid = ring((pulse.start + pulse.end) / 2);
    assert.equal(mid.length, 1);
    assert.equal(mid[0]!.opacity, 1);
    const tip = p.end(0).nodes.get("organ")!.anchors.tip!;
    const b = boxOf(mid);
    near((b.x0 + b.x1) / 2, tip[0]);
    near((b.y0 + b.y1) / 2, tip[1]);
    // Swollen at its height past the ring a focus draws.
    assert.ok(b.x1 - b.x0 > 2 * 0.26 * 1.2);
    assert.deepEqual(ring(pulse.end + 0.5), []);
    assert.deepEqual(ring(pulse.start - 0.01), []);
  });
});

void suite("Callouts", () => {
  const labels = (extra: object = {}): SceneNode => ({
    id: "labels",
    use: "Callouts",
    props: {
      labels: [
        { to: "organ.core", text: "core" },
        { to: "organ.tip", text: "tip" },
        { to: "organ.spots", text: "spots" },
        { to: "organ", text: "the organ" },
      ],
      ...extra,
    },
  });
  const textBox = (f: Frame, key: string) =>
    boxOf(marksOf(f, `labels/${key}/text`));

  void test("labels sit outside the drawing, apart, each with a leader to its part", () => {
    const f = run(scene([organ, labels()]));
    assert.deepEqual(errors(f), []);
    const body = f.nodes.get("organ")!.box;
    const keys = ["core", "tip", "spots", "organ"];
    const boxes = keys.map((k) => textBox(f, k));
    for (const b of boxes) {
      assert.equal(overlapArea(b, body), 0, "a label lies off the drawing");
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        assert.equal(overlapArea(boxes[i]!, boxes[j]!), 0, "labels overlap");
      }
    }
    // The leader to the tip, an anchor, starts on the anchor.
    const leader = marksOf(f, "labels/tip/leader")[0]!;
    const pts = leader.path[0]!.pts;
    near(pts[0]!, -2);
    near(pts[1]!, 1);
    // No overlap or crossing warnings among its own labels and leaders.
    assert.deepEqual(
      f.issues.filter((i) => i.node === "labels").map(formatIssue),
      [],
    );
  });

  void test("a leader's dot grows with the labels' size", () => {
    const dotWidth = (extra: object) => {
      const b = boxOf(
        marksOf(run(scene([organ, labels(extra)])), "labels/tip/dot"),
      );
      return b.x1 - b.x0;
    };
    near(dotWidth({}), 0.08, 1e-3);
    near(dotWidth({ size: 0.6 }), 0.16, 1e-3);
    // Small labels keep a dot wider than the leader.
    near(dotWidth({ size: 0.15 }), 0.08, 1e-3);
  });

  void test("labels on one side keep the order of their parts", () => {
    const f = run(
      scene([
        organ,
        {
          id: "labels",
          use: "Callouts",
          props: {
            labels: [
              { to: "organ.core", text: "core", side: "right" },
              { to: "organ.spots", text: "spots", side: "right" },
              { to: "organ.tip", text: "tip", side: "right" },
            ],
          },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const y = (k: string) => {
      const b = textBox(f, k);
      return (b.y0 + b.y1) / 2;
    };
    // Spots are highest, then the tip, then the core.
    assert.ok(y("spots") > y("tip") && y("tip") > y("core"));
  });

  void test("around a larger figure, labels clear it", () => {
    const f = run(
      scene([
        organ,
        {
          id: "cell",
          use: "Organ",
          props: { r: 2.5 },
          place: { origin: [-2.5, 0.5] },
          z: -1,
        },
        labels({ around: "cell" }),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const cell = f.nodes.get("cell")!.box;
    for (const k of ["core", "tip", "spots", "organ"]) {
      assert.equal(overlapArea(textBox(f, k), cell), 0, `${k} clears the cell`);
    }
  });

  void test("a label is keyed by its part, so it can be focused", () => {
    const f = run(scene([organ, labels()], { focus: ["labels.core"] }));
    assert.deepEqual(errors(f), []);
    assert.ok(marksOf(f, "labels/core").every((m) => m.opacity === 1));
    assert.ok(
      marksOf(f, "labels/tip").every(
        (m) => Math.abs(m.opacity - FOCUS_DIM) < 1e-9,
      ),
    );
  });

  void test("two labels with one key, or a missing part, are errors that say what to do", () => {
    const dup = run(
      scene([
        organ,
        {
          id: "labels",
          use: "Callouts",
          props: {
            labels: [
              { to: "organ.core", text: "a" },
              { to: "organ.core", text: "b" },
            ],
          },
        },
      ]),
    );
    assert.match(
      errors(dup).join("\n"),
      /prop "labels\[1\]": two labels are keyed "core"; give one of them a "key" of its own/,
    );
    const missing = run(
      scene([
        organ,
        {
          id: "labels",
          use: "Callouts",
          props: { labels: [{ to: "organ.nucleus", text: "a" }] },
        },
      ]),
    );
    assert.match(
      errors(missing).join("\n"),
      /prop "labels\[0\]\.to": names "organ.nucleus", but "organ" has no part, anchor or keyed element "nucleus"/,
    );
  });
});
