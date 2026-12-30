import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { versionOf } from "../scripts/figure-asset.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { CAPTION_ROOM, viewBox } from "../src/lint.ts";
import type { Component } from "../src/component.ts";
import type { RGBA } from "../src/color.ts";
import { INK, contrast, onLight, parseColor } from "../src/color.ts";
import type { Element } from "../src/element.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { overlapArea, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { asInk } from "../src/lint.ts";
import { LEAST_DOT, ROUND, hidesAt } from "../src/outline.ts";
import { pathBounds } from "../src/path.ts";
import { markLines } from "../src/region.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  circle,
  group,
  line,
  polygon,
  rect,
  text,
} from "../src/std.ts";
import type { Numbering } from "../src/callouts.ts";
import {
  Callouts,
  hearCosts,
  hearNumbering,
  labelSides,
} from "../src/callouts.ts";

void suite("Callouts described", () => {
  void test("a label to several parts or a point is told it needs a key where it is described (notebooks/authoring.md, 2026-12-12)", () => {
    const describe = STANDARD_COMPONENTS.get("Callouts")!.describe ?? "";
    const key = describe.indexOf(
      'a label to several parts or to a point needs a "key" of its own',
    );
    assert.ok(key > 0, describe);
    assert.ok(key < describe.indexOf('["wall.a", "wall.b"]'));
  });
});
import { Player } from "../src/player.ts";

const shaper = await testShaper();

/** A body with a keyed core right of its middle and a tip anchor. */
const Organ = component({
  props: z.object({}),
  render: () => [
    circle(1, { key: "body", fill: "#335", stroke: "#99f" }),
    circle(0.3, { key: "core", at: [0.4, 0], fill: "#64c", stroke: null }),
  ],
  anchors: () => ({ tip: [1, 0] }),
});

/**
 * A drawing that declares bounds far wider than what it draws, as the
 * origami report's component did: a disc of radius 0.5 in a box 8 wide.
 */
const Wide = component({
  props: z.object({}),
  render: () => [circle(0.5, { key: "disc", fill: "#335", stroke: null })],
  bounds: () => [-4, -0.6, 4, 0.6],
});

/** A disc with two anchors placed so that leaders to them can cross. */
const Pair = component({
  props: z.object({}),
  render: () => [circle(1.2, { key: "disc", fill: "#335", stroke: null })],
  anchors: () => ({ p: [0, 0.5], q: [1, -0.5] }),
});

/**
 * A leader another component draws, as a Scale draws one to a stage too
 * narrow for its name: an upright line keyed "leader".
 */
const Stub = component({
  props: z.object({}),
  render: () => [
    {
      kind: "group",
      key: "s1",
      children: [
        {
          kind: "path",
          key: "leader",
          d: "M -1.9 -1 L -1.9 1",
          color: "gray",
          width: 0.02,
          fill: null,
        },
      ],
    },
  ],
});

/**
 * A bone with a cut line across it that ends past its left side, as the
 * cut lines of #224's report did.
 */
const Cut = component({
  props: z.object({}),
  render: () => [
    rect(0.6, 3, { key: "bone", fill: "#335", stroke: null }),
    line([-1.2, 0.3], [0.3, 0.3], { key: "cutT", width: 0.08, color: "#fff" }),
  ],
});

/** A slab with a heavy rod under it, to be drawn as versions. */
const Rod = component({
  props: z.object({}),
  render: () => [
    rect(2, 0.5, { key: "slab", fill: "#335", stroke: null }),
    line([-1, -1], [1, -1], { key: "rod", width: 0.12, color: "#fff" }),
  ],
});

/**
 * A body with a mouth near its right edge, drawn keyed "mouth" and an
 * anchor of the same name, as a fish's mouth is.
 */
const Mouthed = component({
  props: z.object({}),
  render: () => [
    circle(1.5, { key: "body", fill: "#335", stroke: "#99f" }),
    circle(0.12, { key: "mouth", at: [1.3, 0], fill: "#c64", stroke: null }),
  ],
  anchors: () => ({ mouth: [1.3, 0] }),
});

/**
 * A long body with a head at its right end, the line of its lips drawn
 * on the head, and an anchor "mouth" on the lips that keys no element,
 * as the alligator's is (#242).
 */
const Snouted = component({
  props: z.object({}),
  render: () => [
    rect(5, 0.6, { key: "body", at: [-1.5, 0], fill: "#335", stroke: null }),
    circle(0.5, { key: "head", at: [1.3, 0], fill: "#446", stroke: null }),
    line([1.1, 0], [1.75, 0], { key: "lips", stroke: "#99f", width: 0.03 }),
  ],
  anchors: () => ({ mouth: [1.45, 0] }),
});

/**
 * A small bone the muscle drawn over it leaves bare only at an arc of
 * its right edge, where a leader to the right puts its dot, as a
 * vertebra shows between the back's muscles.
 */
const Covered = component({
  props: z.object({}),
  render: () => [
    circle(0.15, { key: "bone", fill: "#eda", stroke: null }),
    rect(1.2, 1, {
      key: "muscle",
      at: [0.147 - 0.6, 0],
      fill: "#c44",
      stroke: null,
    }),
  ],
});

/** A foot: a long bone, and a toe bone narrower than a leader's dot. */
const Foot = component({
  props: z.object({}),
  render: () => [
    rect(1, 0.3, { key: "bone", fill: "#eda", stroke: null }),
    circle(0.03, { key: "toe", at: [0.6, 0], fill: "#eda", stroke: null }),
  ],
});

/**
 * A bit under a lid: a small shape, its outline closed back on its
 * first corner, wholly covered by an opaque one drawn after it.
 */
const Lidded = component({
  props: z.object({}),
  render: () => [
    polygon(
      [
        [0, 0],
        [0.02, 0],
        [0.02, 0.03],
        [0, 0.03],
        [0, 0],
      ],
      { key: "bit", fill: "#eda", stroke: null },
    ),
    rect(0.4, 0.4, {
      key: "lid",
      at: [0.01, 0.015],
      fill: "#c44",
      stroke: null,
    }),
  ],
});

/**
 * A band seen through a window: a group clips a band six wide to a
 * window one wide, as a lens clips its soil to its frame, beside a
 * stone that is not clipped.
 */
const Windowed = component({
  props: z.object({}),
  render: () => [
    group({ key: "view", clip: [-0.5, -0.5, 0.5, 0.5] }, [
      rect(6, 0.4, { key: "band", at: [0, -0.2], fill: "#a63", stroke: null }),
    ]),
    rect(0.3, 0.3, { key: "stone", at: [2, 1.5], fill: "#888", stroke: null }),
  ],
});

const LIBRARY = new Map<string, Component>([
  ...STANDARD_COMPONENTS,
  ["Windowed", Windowed],
  ["Covered", Covered],
  ["Lidded", Lidded],
  ["Foot", Foot],
  ["Mouthed", Mouthed],
  ["Snouted", Snouted],
  ["Organ", Organ],
  ["Wide", Wide],
  ["Pair", Pair],
  ["Stub", Stub],
  ["Cut", Cut],
  ["Rod", Rod],
]);

function scene(nodes: SceneNode[]): Scene {
  return { name: "test", nodes, params: {}, camera: {} };
}

function run(s: Scene): Frame {
  return evaluateScene(s, LIBRARY, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame, node: string): string[] {
  return f.issues
    .filter((i) => i.severity === "warning" && i.node === node)
    .map((i) => i.message);
}

function marksOf(f: Frame, prefix: string): Mark[] {
  return f.marks.filter(
    (m) => m.key === prefix || m.key.startsWith(`${prefix}/`),
  );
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

/** A leader's corners in scene space. */
function leader(f: Frame, key: string): Vec[] {
  const m = marksOf(f, `labels/${key}/leader`)[0]!;
  const pts = m.path[0]!.pts;
  const out: Vec[] = [[pts[0]!, pts[1]!]];
  for (let i = 2; i + 5 < pts.length; i += 6) {
    out.push([pts[i + 4]!, pts[i + 5]!]);
  }
  return out;
}

/** Whether a polyline passes through a box's inside. */
function through(points: readonly Vec[], b: Box): boolean {
  for (let i = 1; i < points.length; i++) {
    const [a, c] = [points[i - 1]!, points[i]!];
    for (let k = 0; k <= 100; k++) {
      const x = a[0] + ((c[0] - a[0]) * k) / 100;
      const y = a[1] + ((c[1] - a[1]) * k) / 100;
      if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) {
        return true;
      }
    }
  }
  return false;
}

const organ: SceneNode = {
  id: "organ",
  use: "Organ",
  place: { origin: [-3, 0] },
};

const callouts = (
  labels: object[],
  extra: Record<string, unknown> = {},
  id = "labels",
): SceneNode => ({
  id,
  use: "Callouts",
  props: { labels, ...extra },
});

/** A filled block, drawn by a Shape so it has no text of its own. */
const block = (id: string, x0: number, y0: number, x1: number, y1: number) =>
  ({
    id,
    use: "Shape",
    props: {
      points: [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      closed: true,
      fill: "#553",
      color: "#aa6",
    },
  }) satisfies SceneNode;

void suite("Callouts stand off what is drawn", () => {
  void test("a leader ends on what shows of its part, never on a line its clip cuts away", () => {
    for (const label of [
      { at: "edge", side: "left" },
      { at: "edge", side: "below" },
      { side: "inside" },
      { side: "left" },
    ]) {
      const f = run(
        scene([
          { id: "w", use: "Windowed" },
          callouts([{ to: "w.view.band", text: "band", ...label }], {
            around: "w",
          }),
        ]),
      );
      assert.deepEqual(errors(f), [], JSON.stringify(label));
      const [x, y] = leader(f, "view.band")[0]!;
      const where = `${JSON.stringify(label)}: the leader ends at ${x}, ${y}`;
      assert.ok(Math.abs(x) <= 0.5 + 1e-6, where);
      assert.ok(y >= -0.4 - 1e-6 && y <= 1e-6, where);
    }
  });

  void test("a label clears the drawing, not a wider declared box", () => {
    const f = run(
      scene([
        { id: "wide", use: "Wide", place: { origin: [0, 0] } },
        callouts([{ to: "wide.disc", text: "disc", side: "right" }], {
          around: "wide",
          gap: 0.4,
        }),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const text = boxOf(marksOf(f, "labels/disc/text"));
    // The disc reaches x = 0.5; its bounds reach x = 4.
    assert.ok(text.x0 > 0.5 && text.x0 < 1.2, `label at x = ${text.x0}`);
  });

  void test("a label keeps off a node beside the figure", () => {
    // A box sits where the tip's label would go, right of the organ.
    const f = run(
      scene([
        organ,
        {
          id: "slider",
          use: "Box",
          props: { label: "dial", width: 1.4, height: 0.5 },
          place: { center: [-0.6, 0] },
        },
        callouts([{ to: "organ.tip", text: "tip", side: "right" }]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const text = boxOf(marksOf(f, "labels/tip/text"));
    const box = f.nodes.get("slider")!.box;
    assert.equal(overlapArea(text, box), 0, "the label clears the box");
    assert.deepEqual(warnings(f, "labels"), []);
  });

  void test("a label keeps off another node's words and leaders, not the whole span of them", () => {
    // A Scale moves the names of its two narrow stages down a row at its
    // left end, so its box reaches that row's depth all along the bar.
    // A pin right of the bar, level with that row, keeps its label level
    // with it, in the open under the bar's right end, not pushed below
    // the whole box.
    const scale: SceneNode = {
      id: "scale",
      use: "Scale",
      props: {
        stages: [
          { label: "germination", to: 1 },
          { label: "first roots", to: 2 },
          { label: "shoot", to: 12 },
        ],
        width: 6,
      },
      place: { origin: [0, 0] },
    };
    const f = run(
      scene([
        scale,
        { id: "pin", use: "Dot", props: { at: [3.6, -1], r: 0.05 } },
        callouts([{ to: "pin", text: "pin", side: "left" }]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.ok(
      f.nodes.get("scale")!.box.y0 < -1.2,
      "the box reaches below the pin",
    );
    const label = boxOf(marksOf(f, "labels/pin/text"));
    assert.ok(
      Math.abs((label.y0 + label.y1) / 2 + 1) < 0.05,
      "level with its pin",
    );
    assert.deepEqual(warnings(f, "labels"), []);
  });

  void test("two sets of Callouts in one scene both draw", () => {
    const f = run(
      scene([
        organ,
        callouts([{ to: "organ.tip", text: "tip" }]),
        callouts([{ to: "organ.core", text: "core" }], {}, "more"),
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.ok(marksOf(f, "labels/tip/text").length > 0);
    assert.ok(marksOf(f, "more/core/text").length > 0);
  });
});

void suite("Callouts' leaders find a clear way out", () => {
  // A wall right of the core, inside the organ's drawing: a leader from
  // the core to a label on the right runs through it.
  const wall = block("wall", -2.3, -0.8, -2.15, 0.8);

  void test("an auto label takes a side from which its leader runs clear", () => {
    const f = run(
      scene([organ, wall, callouts([{ to: "organ.core", text: "core" }])]),
    );
    assert.deepEqual(errors(f), []);
    const text = boxOf(marksOf(f, "labels/core/text"));
    const organBox = f.nodes.get("organ")!.box;
    // The core lies right of the middle, so the label would go right.
    assert.ok(
      text.x1 <= organBox.x1 + 1e-6,
      `label at ${JSON.stringify(text)}`,
    );
    assert.ok(!through(leader(f, "core"), f.nodes.get("wall")!.box));
    assert.deepEqual(warnings(f, "labels"), []);
  });

  void test("a leader leaves its part at another point to pass a pebble", () => {
    // A pebble level with the core, just past its edge, between it and
    // its label: leaving the core higher up clears it.
    const pebble = block("pebble", -2.27, -0.07, -2.13, 0.07);
    const f = run(
      scene([
        organ,
        pebble,
        callouts([{ to: "organ.core", text: "core", side: "right" }]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const points = leader(f, "core");
    assert.ok(
      !through(points, f.nodes.get("pebble")!.box),
      JSON.stringify(points),
    );
    // It still starts on the core: inside it, near its edge.
    const d = Math.hypot(points[0]![0] + 2.6, points[0]![1]);
    assert.ok(d > 0.15 && d < 0.3, `start ${d} from the core's middle`);
    assert.deepEqual(warnings(f, "labels"), []);
  });

  void test("a side given whose leader runs through a part gives way to a place that runs clear", () => {
    const f = run(
      scene([
        organ,
        wall,
        callouts([{ to: "organ.core", text: "core", side: "right" }]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    assert.ok(!through(leader(f, "core"), f.nodes.get("wall")!.box));
  });

  void test("a side given whose leader runs clear keeps it, though another would be nearer", () => {
    // The core lies right of the organ's middle; on the left, its leader
    // crosses only the organ that holds it, so the label stays there.
    const f = run(
      scene([
        organ,
        callouts([{ to: "organ.core", text: "core", side: "left" }]),
      ]),
    );
    assert.deepEqual(warnings(f, "labels"), []);
    const text = boxOf(marksOf(f, "labels/core/text"));
    assert.ok(text.x1 <= f.nodes.get("organ")!.box.x0 + 1e-6);
  });

  void test("a leader no place runs clear of is warned of, naming the part and what to do", () => {
    // The core boxed in: every way out runs through one of the walls,
    // and there is no room inside for its label.
    const f = run(
      scene([
        organ,
        block("north", -3.1, 0.38, -2.1, 0.48),
        block("south", -3.1, -0.48, -2.1, -0.38),
        block("west", -3.1, -0.48, -3.0, 0.48),
        block("east", -2.2, -0.48, -2.1, 0.48),
        callouts([{ to: "organ.core", text: "core" }]),
      ]),
    );
    const w = warnings(f, "labels");
    assert.equal(w.length, 1, w.join("\n"));
    assert.match(
      w[0]!,
      /^the leader of its label "core" runs through "(north|south|west|east)\.shape", another part of the drawing, so it reads as pointing there too; no side of the figure, no place inside it beside its part and no spot near its part runs clear, so give the Callouts "numbered": "auto" to badge the parts no leader suits, where there are several, the label "numbered": true to badge its part alone, or the Callouts "numbered": true to badge every part, each listed beside the drawing, or point the label at a part of "organ" that lies in the open; or, where crossing it is meant, .* add "(north|south|west|east)\.shape" to the Callouts' "open"$/,
    );
  });

  void test("a side given whose leader runs along another part's edge gives way", () => {
    // A heavy rule from inside the organ, just under the level leader
    // from the tip.
    const f = run(
      scene([
        organ,
        {
          id: "rule",
          use: "Line",
          props: { from: [-2.5, -0.07], to: [-0.6, -0.07], width: 0.06 },
        },
        callouts([{ to: "organ.tip", text: "tip", side: "right" }], {
          gap: 1.6,
        }),
      ]),
    );
    assert.deepEqual(warnings(f, "labels"), []);
  });

  void test("a leader may cross the shape that holds its part", () => {
    const f = run(
      scene([organ, callouts([{ to: "organ.core", text: "core" }])]),
    );
    assert.deepEqual(warnings(f, "labels"), []);
  });

  void test("a leader crossing another component's leader is warned of", () => {
    // The core's label goes right, level with it, and its leader crosses
    // the upright leader the stub draws between the organ and the label.
    const f = run(
      scene([
        organ,
        { id: "stub", use: "Stub" },
        callouts([{ to: "organ.core", text: "core", side: "right" }]),
      ]),
    );
    assert.deepEqual(warnings(f, "labels"), [
      'the leader of its label "core" crosses the leader of "s1" of "stub", so the eye can follow either to the wrong text; give the label another "side", or move "stub" clear of it',
    ]);
  });

  void test("sides given whose leaders cross give way, so they do not", () => {
    // From p, level with it, out to the right; from q, straight up past
    // the level leader to a label above: one of them moves.
    const f = run(
      scene([
        { id: "pair", use: "Pair", place: { origin: [0, 0] } },
        callouts([
          { to: "pair.p", text: "p", side: "right" },
          { to: "pair.q", text: "q", side: "above" },
        ]),
      ]),
    );
    assert.deepEqual(warnings(f, "labels"), []);
  });
});

void suite("Callouts that follow a param", () => {
  // The core and the tip lie level, so their labels on the right must
  // stack apart when both show.
  const both = (show: unknown) =>
    callouts([
      { to: "organ.core", text: "core", side: "right" },
      { to: "organ.tip", text: "tip", side: "right", show },
    ]);
  const middleY = (f: Frame, key: string) => {
    const b = boxOf(marksOf(f, `labels/${key}/text`));
    return (b.y0 + b.y1) / 2;
  };

  void test("a hidden label is drawn clear, keyed, and takes no room", () => {
    const alone = run(
      scene([
        organ,
        callouts([{ to: "organ.core", text: "core", side: "right" }]),
      ]),
    );
    const shown = run(scene([organ, both(true)]));
    const hidden = run(scene([organ, both(false)]));
    assert.deepEqual(errors(hidden), []);
    // Both showing, the core's label moves off its place to make room.
    const level = middleY(alone, "core");
    assert.ok(Math.abs(middleY(shown, "core") - level) > 0.1);
    // The tip hidden, the core's label stands where it would alone.
    assert.ok(Math.abs(middleY(hidden, "core") - level) < 1e-9);
    const tip = marksOf(hidden, "labels/tip");
    assert.ok(tip.length >= 2, "the hidden label keeps its marks");
    assert.ok(tip.every((m) => m.opacity === 0));
    assert.deepEqual(warnings(hidden, "labels"), []);
  });

  void test("show computed from a param brings a label in, laid out with the rest", () => {
    const s: Scene = {
      ...scene([organ, both({ $: "k >= 1" })]),
      params: { k: { value: 0, min: 0, max: 2 } },
    };
    const before = evaluateScene(s, LIBRARY, shaper, { params: { k: 0 } });
    const after = evaluateScene(s, LIBRARY, shaper, { params: { k: 2 } });
    assert.deepEqual(errors(before), []);
    assert.ok(marksOf(before, "labels/tip").every((m) => m.opacity === 0));
    assert.ok(marksOf(after, "labels/tip").every((m) => m.opacity === 1));
    const a = boxOf(marksOf(after, "labels/core/text"));
    const b = boxOf(marksOf(after, "labels/tip/text"));
    assert.equal(overlapArea(a, b), 0, "the two labels showing do not overlap");
  });

  void test("a number shows a label partly", () => {
    const f = run(scene([organ, both(0.4)]));
    assert.ok(marksOf(f, "labels/tip/text").every((m) => m.opacity === 0.4));
  });

  void test("an empty list of labels draws nothing and is no error", () => {
    const f = run(scene([organ, callouts([])]));
    assert.deepEqual(errors(f), []);
    assert.deepEqual(marksOf(f, "labels"), []);
  });

  void test("labels computed whole are refused, naming the prop and what to do", () => {
    const f = run(
      scene([
        organ,
        {
          id: "labels",
          use: "Callouts",
          props: { labels: { $: "[{to: 'organ.core', text: 'core'}]" } },
        },
      ]),
    );
    assert.deepEqual(errors(f), [
      'node "labels": prop "labels": is computed, but it holds names of nodes (its items\' "to"), which Callouts reads before anything is computed, to place those nodes first and measure their parts, so the names in a computed one would draw nothing. Write it out as a list; what in it names no node may still be computed, and an item given "show": {"$": "…"} appears only while that holds, laid out with the rest',
    ]);
  });
});

/** Thin lines: a level bar, and a wavy cord below it. */
const Rods = component({
  props: z.object({}),
  render: () => [
    {
      kind: "path",
      key: "bar",
      d: "M -1 0 L 1 0",
      color: "teal",
      width: 0.06,
      fill: null,
    },
    {
      kind: "path",
      key: "cord",
      d: "M -1 -1.5 C -0.5 -0.5 0.5 -2.5 1 -1.5",
      color: "gold",
      width: 0.06,
      fill: null,
    },
  ],
});

void suite("Callouts approach", () => {
  const lib = new Map<string, Component>([...LIBRARY, ["Rods", Rods]]);
  const runRods = (labels: unknown[]): Frame =>
    evaluateScene(
      scene([
        { id: "rods", use: "Rods", place: { center: [0, 0] } },
        { id: "labels", use: "Callouts", props: { labels } },
      ]),
      lib,
      shaper,
    );
  /** The angle in degrees between a leader's first stretch and the level. */
  const slant = (f: Frame, key: string): number => {
    const [a, b] = leader(f, key);
    return Math.abs((Math.atan2(b![1] - a![1], b![0] - a![0]) * 180) / Math.PI);
  };

  void test("a leader that would run along the line it points at comes in at 45 degrees instead, to its middle", () => {
    const f = runRods([{ to: "rods.bar", text: "the bar", side: "right" }]);
    assert.deepEqual(errors(f), []);
    const bar = boxOf(marksOf(f, "rods/bar"));
    const [start] = leader(f, "bar");
    assert.ok(
      Math.abs(start![0] - (bar.x0 + bar.x1) / 2) < 0.05 &&
        Math.abs(start![1] - (bar.y0 + bar.y1) / 2) < 0.05,
      `from the bar's middle, not ${JSON.stringify(start)}`,
    );
    const angle = slant(f, "bar");
    assert.ok(Math.abs(angle - 45) < 1, `at ${angle} degrees`);
  });

  void test("approach sets the angle; square on to a line running out toward its label, it steps aside first", () => {
    const f = runRods([
      { to: "rods.bar", text: "the bar", side: "right", approach: 90 },
    ]);
    const [a, b, c] = leader(f, "bar");
    assert.ok(Math.abs(a![0] - b![0]) < 1e-6, "leaves the bar square on");
    assert.ok(Math.abs(b![1] - c![1]) < 1e-6, "then runs straight out");
  });

  void test("a curve, which a leader can meet end on without seeming to continue it, keeps the plain leader", () => {
    const f = runRods([{ to: "rods.cord", text: "the cord", side: "right" }]);
    assert.ok(slant(f, "cord") < 1, "level, as before");
  });
});

void suite("Callouts' side while a clock runs", () => {
  /**
   * A tub with a filter right of its middle, and water dots that a
   * clock carries round past the filter, as the hot tub report drew.
   * `still` adds a block right of the filter that stays put, which the
   * leader should keep off; `x` slides the filter, as a slider would.
   */
  const Tub = component({
    props: z.object({
      t: z.number().default(0),
      x: z.number().default(1.9),
      still: z.boolean().default(false),
    }),
    render: (p) => [
      rect(6, 3, { key: "body", fill: "#1d3344", color: "blue", width: 0.06 }),
      rect(0.5, 0.9, { key: "filter", at: [p.x, 0], fill: "#556070" }),
      ...(p.still
        ? [rect(0.3, 0.6, { key: "block", at: [p.x + 0.6, 0], fill: "#a33" })]
        : []),
      ...Array.from({ length: 8 }, (_, i) => {
        const a = p.t * 0.8 + (i * Math.PI * 2) / 8;
        return circle(0.13, {
          key: `dot${i}`,
          at: [2.2 * Math.cos(a), Math.sin(a)],
          fill: "teal",
          stroke: null,
        });
      }),
    ],
    bounds: () => [-3, -1.5, 3, 1.5],
  });
  const lib = new Map<string, Component>([...LIBRARY, ["Tub", Tub]]);
  const tub = (props: Record<string, unknown> = {}): Scene => ({
    name: "tub",
    nodes: [
      {
        id: "tub",
        use: "Tub",
        props: { t: { $: "t" }, x: { $: "x" }, ...props },
      },
      {
        id: "labels",
        use: "Callouts",
        props: { labels: [{ to: "tub.filter", text: "filter" }] },
      },
    ],
    params: {
      t: { value: 0, clock: true },
      x: { value: 1.9, min: -2.5, max: 2.5 },
    },
    camera: {},
  });
  const sideAt = (s: Scene, params: Record<string, number>): string =>
    labelSides(evaluateScene(s, lib, shaper, { params })).get(
      "labels.filter",
    ) ?? "none";
  const readings = Array.from({ length: 64 }, (_, i) => i * 0.125);

  void test("keeps one side as the clock carries the dots past the label", () => {
    const sides = new Set(readings.map((t) => sideAt(tub(), { t })));
    assert.deepEqual([...sides], ["right"]);
  });

  void test("chooses it from what holds still, leaving out what the clock moves", () => {
    // At 2.8 a dot sits where a leader to the right would run; it moves
    // on, so the label keeps the side its part lies toward.
    assert.equal(sideAt(tub(), { t: 2.8 }), "right");
    // A block that stays is kept off, at every reading of the clock.
    const blocked = new Set(
      readings.map((t) => sideAt(tub({ still: true }), { t })),
    );
    assert.equal(blocked.size, 1, [...blocked].join(", "));
    assert.notEqual([...blocked][0], "right");
  });

  void test("still follows what is not a clock, a slider moving the part across", () => {
    assert.equal(sideAt(tub(), { t: 2, x: 1.9 }), "right");
    assert.equal(sideAt(tub(), { t: 2, x: -1.9 }), "left");
  });

  void test("labelSides reads each label's side from its leader", () => {
    const f = run(
      scene([
        organ,
        {
          id: "labels",
          use: "Callouts",
          props: {
            labels: [
              { to: "organ.core", text: "core", side: "right" },
              { to: "organ.body", text: "body", side: "above" },
            ],
          },
        },
      ]),
    );
    assert.deepEqual(Object.fromEntries(labelSides(f)), {
      "labels.body": "above",
      "labels.core": "right",
    });
  });
});

void suite("Callouts set inside the figure", () => {
  const chart: SceneNode = {
    id: "plot",
    use: "Plot",
    props: {
      f: ["0.5*x + 1", "2*sin(x) + 4", "0.15*x^2 + 6"],
      x: [0, 10],
      y: [0, 22],
      xStep: 2,
      yStep: 5,
      width: 9,
      height: 5.5,
    },
  };
  const names = ["linear", "periodic", "quadratic"];
  const inside = (hide?: number) =>
    run(
      scene([
        chart,
        callouts(
          names.map((text, i) => ({
            to: `plot.f${i}`,
            text,
            side: "inside",
            ...(i === hide ? { show: 0 } : {}),
          })),
        ),
      ]),
    );

  void test("labels a line chart's curves where they run, clear of every line", () => {
    const f = inside();
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    const plot = boxOf(marksOf(f, "plot"));
    const lines = f.marks.filter(
      (m) => m.node === "plot" && m.glyph === undefined,
    );
    const words = names.map((_, i) => boxOf(marksOf(f, `labels/f${i}/text`)));
    names.forEach((name, i) => {
      const b = words[i]!;
      // Within the figure.
      assert.ok(
        b.x0 >= plot.x0 &&
          b.x1 <= plot.x1 &&
          b.y0 >= plot.y0 &&
          b.y1 <= plot.y1,
        `${name} at ${JSON.stringify(b)}`,
      );
      // No curve, axis or tick runs through its words.
      for (const m of lines) {
        assert.ok(!through(pointsOf(m), b), `${m.key} runs through ${name}`);
      }
      // Near its own curve: a short leader that starts on it.
      const l = leader(f, `f${i}`);
      const length = Math.hypot(l[1]![0] - l[0]![0], l[1]![1] - l[0]![1]);
      assert.ok(length < 1.2, `${name}'s leader is ${length} long`);
      const curve = marksOf(f, `plot/f${i}`)[0]!;
      const near = Math.min(
        ...pointsOf(curve).map((p) =>
          Math.hypot(p[0] - l[0]![0], p[1] - l[0]![1]),
        ),
      );
      assert.ok(near < 0.1, `${name}'s leader starts ${near} off its curve`);
      // And clear of the other labels.
      words.forEach((other, j) => {
        assert.ok(j === i || overlapArea(b, other) === 0, `${name} and ${j}`);
      });
    });
  });

  void test("a label with no clear place near its part goes outside, as auto does", () => {
    const f = run(
      scene([
        { id: "dot", use: "Dot", props: { r: 0.3 } },
        callouts([{ to: "dot", text: "a small dot", side: "inside" }]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const dot = boxOf(marksOf(f, "dot"));
    const words = boxOf(marksOf(f, "labels/dot/text"));
    assert.equal(overlapArea(dot, words), 0);
  });

  void test("a hidden inside label keeps its place to fade in at", () => {
    const shownAt = boxOf(marksOf(inside(), "labels/f1/text"));
    const hidden = marksOf(inside(1), "labels/f1/text");
    assert.ok(hidden.length > 0);
    assert.deepEqual(boxOf(hidden), shownAt);
  });
});

/**
 * A wide board of cells in rows, each keyed c0, c1, … and with a code
 * written in it: parts so deep in the drawing that a leader from any
 * side crosses others to reach them.
 */
const Board = component({
  props: z.object({
    cols: z.number().default(5),
    rows: z.number().default(3),
  }),
  render: (p) => {
    const out: Element[] = [
      rect(p.cols * 1.6 + 0.4, p.rows * 1.1 + 0.4, {
        key: "frame",
        fill: "#20262e",
      }),
    ];
    for (let r = 0; r < p.rows; r++) {
      for (let c = 0; c < p.cols; c++) {
        out.push(
          group(
            {
              key: `c${r * p.cols + c}`,
              at: [(c - (p.cols - 1) / 2) * 1.6, ((p.rows - 1) / 2 - r) * 1.1],
            },
            [
              rect(1.45, 0.95, { fill: "#1d3a3a", color: "teal" }),
              text(`U${r * p.cols + c + 1}`, { size: 0.24 }),
            ],
          ),
        );
      }
    }
    return out;
  },
});

void suite("Callouts numbered, and leaders ended where asked", () => {
  const library = new Map<string, Component>([...LIBRARY, ["Board", Board]]);
  const board = (props: Record<string, unknown> = {}): SceneNode => ({
    id: "b",
    use: "Board",
    props,
  });
  const parts = [6, 7, 8, 2, 12];
  const names = ["controller", "cache", "bridge", "clock", "power"];
  const labels = () => parts.map((c, i) => ({ to: `b.c${c}`, text: names[i] }));
  const draw = (nodes: SceneNode[]) =>
    evaluateScene(scene(nodes), library, shaper);

  void test("numbered: a badge on each part, the labels in a legend beside the drawing, and nothing crossed", () => {
    const f = draw([board(), callouts(labels(), { numbered: true })]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    const figure = boxOf(marksOf(f, "b"));
    const letters = f.marks.filter(
      (m) => m.node === "b" && m.glyph !== undefined,
    );
    assert.ok(letters.length >= 15, "every cell's code is drawn");
    const badges: Box[] = [];
    parts.forEach((c, i) => {
      const key = `labels/c${c}`;
      assert.equal(marksOf(f, `${key}/leader`).length, 0, "no leader");
      // On its own part, covering none of the drawing's letters.
      const disc = boxOf(marksOf(f, `${key}/badge`));
      const cell = boxOf(marksOf(f, `b/c${c}`));
      assert.ok(
        disc.x0 >= cell.x0 &&
          disc.x1 <= cell.x1 &&
          disc.y0 >= cell.y0 &&
          disc.y1 <= cell.y1,
        `badge ${i + 1} at ${JSON.stringify(disc)}, its part at ${JSON.stringify(cell)}`,
      );
      for (const t of letters) {
        assert.equal(
          overlapArea(disc, boxOf([t])),
          0,
          `badge ${i + 1} covers ${t.key}`,
        );
      }
      assert.ok(marksOf(f, `${key}/badgeNumber`).length > 0, "numbered");
      badges.push(disc);
      // Its line of the legend: beside the drawing, in the list's order.
      const words = boxOf(marksOf(f, `${key}/text`));
      assert.ok(words.x0 > figure.x1, `${names[i]} lies beside the drawing`);
      if (i > 0) {
        const before = boxOf(marksOf(f, `labels/c${parts[i - 1]}/text`));
        assert.ok(
          words.y1 <= before.y0 + 1e-6,
          `${names[i]} under ${names[i - 1]}`,
        );
      }
    });
    badges.forEach((a, i) =>
      badges.forEach((b, j) => assert.ok(i === j || overlapArea(a, b) === 0)),
    );
  });

  void test("numbered: a drawing as wide as the frame takes its legend below, in rows", () => {
    const f = draw([
      board({ cols: 8, rows: 2 }),
      callouts(
        labels().map((l, i) => (i === 4 ? { ...l, to: "b.c13" } : l)),
        { numbered: true },
      ),
    ]);
    assert.deepEqual(errors(f), []);
    const figure = boxOf(marksOf(f, "b"));
    const legend = boxOf(
      parts.flatMap((c) => marksOf(f, `labels/c${c === 12 ? 13 : c}/text`)),
    );
    assert.ok(legend.y1 < figure.y0, "below the drawing");
    assert.ok(legend.x0 >= -8 && legend.x1 <= 8, "within the frame");
    assert.ok(legend.y1 - legend.y0 < 0.5, "in one row");
  });

  void test("numbered: a hidden label keeps its badge and its line, so the legend holds still", () => {
    const all = draw([board(), callouts(labels(), { numbered: true })]);
    const some = draw([
      board(),
      callouts(
        labels().map((l, i) => (i === 1 ? { ...l, show: 0 } : l)),
        { numbered: true },
      ),
    ]);
    for (const c of parts) {
      assert.deepEqual(
        boxOf(marksOf(some, `labels/c${c}/text`)),
        boxOf(marksOf(all, `labels/c${c}/text`)),
      );
    }
  });

  void test('at: "edge" ends a leader on the outline nearest its label, a point of the box pins it there', () => {
    const f = draw([
      board(),
      callouts([{ to: "b.c9", text: "cache", side: "right", at: "edge" }]),
    ]);
    const cell = boxOf(marksOf(f, "b/c9"));
    const start = leader(f, "c9")[0]!;
    // On the side of the cell's outline that faces the label.
    assert.ok(
      Math.abs(start[0] - cell.x1) < 0.05,
      `starts at ${start[0]}, the edge at ${cell.x1}`,
    );
    const top = draw([
      board(),
      callouts([{ to: "b.c2", text: "clock", side: "above", at: "topLeft" }]),
    ]);
    const corner = boxOf(marksOf(top, "b/c2"));
    const from = leader(top, "c2")[0]!;
    assert.ok(
      Math.hypot(from[0] - corner.x0, from[1] - corner.y1) < 0.05,
      `starts at ${from.join(", ")}`,
    );
    assert.deepEqual(errors(top), []);
  });

  void test("the warning of a leader no side runs clear of names inside, numbered and open", () => {
    const f = draw([board(), callouts([{ to: "b.c7", text: "cache" }])]);
    const said = warnings(f, "labels").find((w) => w.includes("runs through"));
    assert.ok(said !== undefined);
    assert.match(said, /no side of the figure, no place inside it/);
    assert.match(said, /"numbered": true/);
    assert.match(said, /"open"/);
  });
});

void suite("Callouts numbered by the layout", () => {
  const AUTO = { numbered: "auto" };
  const library = new Map<string, Component>([...LIBRARY, ["Board", Board]]);
  const board = (props: Record<string, unknown> = {}): SceneNode => ({
    id: "b",
    use: "Board",
    props,
  });
  const draw = (nodes: SceneNode[]) =>
    evaluateScene(scene(nodes), library, shaper);
  const named = (c: number, more: object = {}) => ({
    to: `b.c${c}`,
    text: `unit ${c}`,
    ...more,
  });
  const badged = (f: Frame, c: number) =>
    marksOf(f, `labels/c${c}/badge`).length > 0;
  const led = (f: Frame, c: number) =>
    marksOf(f, `labels/c${c}/leader`).length > 0;

  void test("labels no place clears even alone are numbered, and the rest keep their leaders", () => {
    // The middle cells are reached from no side without crossing others;
    // the cells on the board's edge each have a clear way out.
    const edge = [0, 2, 4, 12];
    const f = draw([
      board(),
      callouts([named(7), named(8), ...edge.map((c) => named(c))], AUTO),
    ]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    for (const c of [7, 8]) {
      assert.ok(
        badged(f, c) && !led(f, c),
        `c${c}, in the middle, is numbered`,
      );
    }
    for (const c of edge) {
      assert.ok(led(f, c) && !badged(f, c), `c${c} keeps its leader`);
    }
    // Its badge on its part, numbered 1.
    const disc = boxOf(marksOf(f, "labels/c7/badge"));
    const cell = boxOf(marksOf(f, "b/c7"));
    assert.ok(
      disc.x0 >= cell.x0 &&
        disc.x1 <= cell.x1 &&
        disc.y0 >= cell.y0 &&
        disc.y1 <= cell.y1,
      `the badge at ${JSON.stringify(disc)}, its part at ${JSON.stringify(cell)}`,
    );
    assert.equal(
      marksOf(f, "labels/c7/badgeNumber")
        .map((m) => m.glyph ?? "")
        .join(""),
      "1",
    );
    // Its line of the legend in the view, clear of the captions' band,
    // of every label's words and of every leader.
    const line = boxOf([
      ...marksOf(f, "labels/c7/entry"),
      ...marksOf(f, "labels/c7/text"),
    ]);
    const view = viewBox(f.view);
    assert.ok(
      line.x0 >= view.x0 &&
        line.x1 <= view.x1 &&
        line.y0 >= view.y0 + CAPTION_ROOM / f.view.zoom &&
        line.y1 <= view.y1,
      `the legend at ${JSON.stringify(line)}, the view ${JSON.stringify(view)}`,
    );
    for (const c of edge) {
      const words = boxOf(marksOf(f, `labels/c${c}/text`));
      assert.equal(overlapArea(words, line), 0, `c${c}'s words`);
      assert.ok(!through(leader(f, `c${c}`), line), `c${c}'s leader`);
    }
    // Its words as large as a leader's label's.
    const size = (c: number) =>
      marksOf(f, `labels/c${c}/text`).find((m) => m.glyph !== undefined)
        ?.textSize;
    assert.equal(size(7), size(0));
  });

  void test("each label is numbered on its own account, however many of the figure's are", () => {
    // Three of five no leader reaches clear: the two that one does
    // reach keep theirs.
    const f = draw([
      board(),
      callouts([named(6), named(7), named(8), named(2), named(12)], AUTO),
    ]);
    for (const c of [6, 7, 8]) {
      assert.ok(badged(f, c) && !led(f, c), `c${c} is numbered`);
    }
    for (const c of [2, 12]) {
      assert.ok(led(f, c) && !badged(f, c), `c${c} keeps its leader`);
    }
    assert.deepEqual(warnings(f, "labels"), []);
    // Numbered in the order written, as the legend lists them.
    assert.deepEqual(
      [6, 7, 8].map((c) =>
        marksOf(f, `labels/c${c}/badgeNumber`)
          .map((m) => m.glyph)
          .join(""),
      ),
      ["1", "2", "3"],
    );
    // And a figure none of whose parts a leader reaches is numbered whole.
    const whole = draw([
      board(),
      callouts([named(6), named(7), named(8)], AUTO),
    ]);
    for (const c of [6, 7, 8]) {
      assert.ok(badged(whole, c) && !led(whole, c), `c${c} is numbered`);
    }
  });

  void test("a legend is worth more than the one warning it clears, unless there is one already", () => {
    // A lone "1" in a legend sends the reader looking twice.
    const lone = draw([
      board(),
      callouts([named(7), named(2), named(12)], AUTO),
    ]);
    for (const c of [7, 2, 12]) {
      assert.ok(led(lone, c) && !badged(lone, c), `c${c} keeps its leader`);
    }
    // Told of, and how to number it all the same.
    const [said, ...more] = warnings(lone, "labels");
    assert.deepEqual(more, []);
    assert.match(said!, /give the label "numbered": true to badge its part/);
    // With one written numbered, the legend is there to read.
    const joined = draw([
      board(),
      callouts([named(7), named(2, { numbered: true }), named(12)], AUTO),
    ]);
    assert.ok(badged(joined, 7) && badged(joined, 2) && led(joined, 12));
    assert.deepEqual(warnings(joined, "labels"), []);
  });

  void test("labels keep their leaders where nothing says to number them, as stories were drawn", () => {
    const f = draw([board(), callouts([named(7), named(2)])]);
    assert.ok(led(f, 7) && !badged(f, 7));
    assert.ok(
      warnings(f, "labels").some((w) => w.includes('"numbered": "auto"')),
      "told what would number it",
    );
  });

  void test("a label's own \"numbered\" comes before the Callouts'", () => {
    const f = draw([
      board(),
      callouts(
        [
          named(7, { numbered: false }),
          named(2, { numbered: true }),
          named(12),
        ],
        AUTO,
      ),
    ]);
    assert.ok(led(f, 7) && !badged(f, 7), "kept to its leader");
    assert.ok(badged(f, 2) && !led(f, 2), "numbered though it runs clear");
    assert.ok(led(f, 12), "laid out as ever");
    const most = draw([
      board(),
      callouts([named(7), named(2, { numbered: false })], { numbered: true }),
    ]);
    assert.ok(badged(most, 7) && led(most, 2), "all numbered but the one");
    const one = draw([
      board(),
      callouts([named(7), named(2, { numbered: true })]),
    ]);
    assert.ok(led(one, 7) && badged(one, 2), "none numbered but the one");
  });

  /** A dot walled in on all sides: no leader clears it, and a badge on it hides it. */
  const Walled = component({
    props: z.object({
      dot: z.number().default(0.1),
      x: z.number().default(0),
    }),
    render: (p) => [
      ...(["west", "east"] as const).map((key, i) =>
        rect(1.2, 3, {
          key,
          at: [p.x + (i === 0 ? -0.9 : 0.9), 0],
          fill: "#335",
          stroke: null,
        }),
      ),
      ...(["south", "north"] as const).map((key, i) =>
        rect(3, 1.2, {
          key,
          at: [p.x, i === 0 ? -0.9 : 0.9],
          fill: "#353",
          stroke: null,
        }),
      ),
      circle(p.dot, { key: "dot", at: [p.x, 0], fill: "#c84", stroke: null }),
    ],
  });

  void test("where a badge would mislead as much as the best leader, the leader stands", () => {
    const lib = new Map<string, Component>([...LIBRARY, ["Walled", Walled]]);
    const at = (dot: number) =>
      evaluateScene(
        scene([
          { id: "w", use: "Walled", props: { dot, x: -1.6 } },
          { id: "v", use: "Walled", props: { dot, x: 1.6 } },
          callouts(
            [
              { to: "w.dot", text: "left dot", key: "left" },
              { to: "v.dot", text: "right dot", key: "right" },
            ],
            AUTO,
          ),
        ]),
        lib,
        shaper,
      );
    // Too small to hold a badge, and no open ground beside it.
    const small = at(0.1);
    // Large enough for one, each is numbered, and nothing misleads.
    const large = at(0.29);
    for (const k of ["left", "right"]) {
      assert.ok(marksOf(small, `labels/${k}/leader`).length > 0);
      assert.equal(marksOf(small, `labels/${k}/badge`).length, 0);
      assert.ok(marksOf(large, `labels/${k}/badge`).length > 0);
    }
    assert.equal(warnings(small, "labels").length, 2);
    assert.deepEqual(warnings(large, "labels"), []);
  });

  /**
   * A board of three by three with a chip on it: `x` sets where the chip
   * lies, and a clock `t` carries it from left of the board, where its
   * label runs clear, onto the middle cell, which no leader reaches
   * clear, and back. The middle cell is named too, so with the chip on it
   * there are two for a legend to clear.
   */
  const Bench = component({
    props: z.object({
      x: z.number().default(-3.8),
      t: z.number().default(0),
    }),
    render: (p) => [
      ...(Board.render({ cols: 3, rows: 3 }, undefined as never) as Element[]),
      rect(0.6, 0.6, {
        key: "chip",
        at: [p.x + 3.8 * Math.sin(p.t) ** 2, 0],
        fill: "#c84",
        stroke: null,
      }),
    ],
  });
  const benches = new Map<string, Component>([...LIBRARY, ["Bench", Bench]]);
  const bench = (props: Record<string, unknown>, params = {}): Scene => ({
    name: "bench",
    nodes: [
      { id: "b", use: "Bench", props },
      callouts(
        [{ to: "b.chip", text: "chip" }, named(4), named(0), named(8)],
        AUTO,
      ),
    ],
    params,
    camera: {},
  });
  const chip = (f: Frame) => ({
    badge: marksOf(f, "labels/chip/badge").length > 0,
    leader: marksOf(f, "labels/chip/leader").length > 0,
  });

  void test("a label keeps one form while a clock carries its part where the other would be chosen", () => {
    const still = (x: number) =>
      chip(evaluateScene(bench({ x }), benches, shaper));
    // Laid out afresh with the chip on the middle cell, it is numbered.
    assert.deepEqual(still(0), { badge: true, leader: false });
    assert.deepEqual(still(-3.8), { badge: false, leader: true });
    const s = bench({ t: { $: "t" } }, { t: { value: 0, clock: true } });
    for (let k = 0; k <= 12; k++) {
      const t = (k * Math.PI) / 12;
      const f = evaluateScene(s, benches, shaper, { params: { t } });
      assert.deepEqual(chip(f), { badge: false, leader: true }, `at ${t}`);
    }
  });

  void test("a label keeps one form across a beat whose animate carries its part where the other would be chosen", () => {
    // The chip slides from left of the board across its middle cell to
    // right of it: clear at both ends, numbered were it laid out afresh
    // halfway.
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: benches,
      beat: {
        params: { x: { value: -3.8 } },
        script: [
          { add: bench({ x: { $: "x" } }).nodes[0]! },
          { add: bench({}).nodes[1]! },
          { say: "The chip slides across the board." },
          { animate: "x", to: 3.8, over: "line" },
        ],
      },
    });
    const line = p.schedule(0).lines[0]!;
    for (let k = 0; k <= 10; k++) {
      const frame = p.frame(
        0,
        line.start + (k / 10) * (line.end - line.start),
        "alone",
      );
      const f = frame as unknown as Frame;
      assert.deepEqual(chip(f), { badge: false, leader: true }, `at ${k / 10}`);
    }
    assert.deepEqual(chip(evaluateScene(bench({ x: 0 }), benches, shaper)), {
      badge: true,
      leader: false,
    });
  });

  void test("a label numbered at one end of an animate and not at the other fades from one form to the other, keyed alike", () => {
    // The chip slides from left of the board onto its middle cell.
    const s = bench({ x: { $: "x" } }, { x: { value: 0, min: -3.8, max: 0 } });
    const at = (x: number) =>
      evaluateScene(s, benches, shaper, {
        params: { x },
        travel: { x: [-3.8, 0] },
      });
    for (const [x, form, shown] of [
      [-3.8, "leader", 1],
      [-2.85, "leader", 0.5],
      [-0.95, "badge", 0.5],
      [0, "badge", 1],
    ] as const) {
      const f = at(x);
      const c = chip(f);
      assert.ok(
        form === "leader" ? c.leader && !c.badge : c.badge && !c.leader,
        `${form} at ${x}`,
      );
      const marks = marksOf(f, "labels/chip");
      assert.ok(
        marks.length > 0 &&
          marks.every((m) => Math.abs(m.opacity - shown) < 1e-6),
        `shown ${shown} at ${x}: ${marks.map((m) => m.opacity).join(" ")}`,
      );
      assert.ok(
        marksOf(f, "labels/chip/text").length > 0,
        "its words keep their key",
      );
    }
    assert.ok(
      marksOf(at(-1.9), "labels/chip").every((m) => m.opacity < 0.05),
      "faded out halfway",
    );
  });
});

void suite("A numbered label's badge, as the check reads it", () => {
  /** A plate with a crescent cut in it, a bead beside it, and a mast in the open. */
  const Plate = component({
    props: z.object({}),
    render: () => [
      rect(3, 2, { key: "plate", fill: "#335", stroke: null }),
      // Drawn over most of the disc, so only a crescent of it shows.
      circle(0.6, { key: "disc", at: [-0.6, 0], fill: "#64c", stroke: null }),
      circle(0.6, { key: "lid", at: [-0.3, 0], fill: "#385", stroke: null }),
      circle(0.07, { key: "bead", at: [2.4, 0.5], fill: "#c84", stroke: null }),
      line([-3, -0.9], [-2, 0.9], { key: "mast", width: 0.03, color: "#fff" }),
    ],
    anchors: () => ({ tip: [1.5, 1] }),
  });
  /** Draws each label's badge where its "badge" says, and a tick to it from "from". */
  const Badges = component({
    props: z.object({
      labels: z.array(
        z.object({
          to: z.string(),
          badge: z.tuple([z.number(), z.number()]).optional(),
          from: z.tuple([z.number(), z.number()]).optional(),
          leader: z.tuple([z.number(), z.number()]).optional(),
          end: z.tuple([z.number(), z.number()]).optional(),
        }),
      ),
    }),
    render: (p) =>
      p.labels.map((l) =>
        group({ key: l.to.split(".")[1]! }, [
          ...(l.leader === undefined
            ? []
            : [line(l.leader, l.end!, { key: "leader", width: 0.025 })]),
          ...(l.from === undefined
            ? []
            : [line(l.from, l.badge!, { key: "tick", width: 0.025 })]),
          ...(l.badge === undefined
            ? [text("name", { at: [0, 3], size: 0.3 })]
            : [
                circle(0.2, {
                  key: "badge",
                  at: l.badge,
                  fill: "ink",
                  stroke: null,
                }),
              ]),
        ]),
      ),
  });
  const library = new Map<string, Component>([
    ...LIBRARY,
    ["Plate", Plate],
    ["Callouts", Badges],
  ]);
  const said = (...labels: object[]) =>
    warnings(
      evaluateScene(
        scene([
          { id: "p", use: "Plate" },
          { id: "labels", use: "Callouts", props: { labels } },
        ]),
        library,
        shaper,
      ),
      "labels",
    ).filter((w) => w.includes("badge"));

  void test("a badge on its part, where it shows, is passed", () => {
    assert.deepEqual(said({ to: "p.plate", badge: [0.9, 0.4] }), []);
    assert.deepEqual(said({ to: "p.disc", badge: [-1.05, 0] }), []);
    // A thin line under its middle is under most of no line.
    assert.deepEqual(said({ to: "p.mast", badge: [-2.5, 0] }), []);
    assert.deepEqual(said({ to: "p.tip", badge: [1.5, 1] }), []);
  });

  void test("a badge whose middle is off its part as it shows is named with what it sits on, and what to do", () => {
    const [under, ...rest] = said({ to: "p.disc", badge: [-0.5, 0] });
    assert.deepEqual(rest, []);
    assert.match(
      under!,
      /the badge of its label "disc" has its middle off "p\.disc" as it shows, on "p\.lid", so it reads as naming that part; give the label "numbered": false to name it with a leader, or point it at a part with room for a badge/,
    );
    const [open] = said({ to: "p.disc", badge: [0, 2] });
    assert.match(open!, /off "p\.disc" as it shows, over nothing it names/);
    const [off] = said({ to: "p.tip", badge: [0.5, 0] });
    assert.match(off!, /off "p\.tip" as it shows, on "p\.plate"/);
  });

  void test("a badge that covers most of its part says how much", () => {
    const got = said({ to: "p.bead", badge: [2.4, 0.5] });
    assert.equal(got.length, 1);
    assert.match(
      got[0]!,
      /covers 100% of what shows of "p\.bead", the part it names, so it is hard to see; draw the figure larger, or give the label/,
    );
  });

  void test("a badge that covers a part another label names is told whose", () => {
    const got = said({ to: "p.plate", badge: [2.4, 0.5] }, { to: "p.bead" });
    assert.ok(
      got.some((w) =>
        w.includes(
          'covers 100% of what shows of "p.bead", which its label "bead" names',
        ),
      ),
      got.join("\n"),
    );
  });

  void test("a badge beside its part passes on open ground, not on another part, nor with its tick through one", () => {
    const beside = { to: "p.bead", badge: [2.4, 0.95], from: [2.4, 0.55] };
    assert.deepEqual(said(beside), []);
    const [on] = said({ to: "p.bead", badge: [1.2, 0.5], from: [2.35, 0.5] });
    assert.match(
      on!,
      /stands beside "p\.bead" on "p\.plate", so it reads as naming that part/,
    );
    const through = said({
      to: "p.disc",
      badge: [-0.9, 1.3],
      from: [-0.9, 0.5],
    });
    const lid = said({ to: "p.disc", badge: [0.5, 1.5], from: [-1.1, -0.1] });
    assert.deepEqual(through, []);
    assert.ok(
      lid.some((w) =>
        w.includes('the tick of the badge of its label "disc" runs through'),
      ),
      lid.join("\n"),
    );
  });

  void test("a leader under another label's badge reads as ending there", () => {
    const under = (y: number) =>
      said(
        { to: "p.plate", badge: [0.9, 0.4] },
        { to: "p.bead", leader: [2.4, 0.5], end: [0.2, y] },
      ).filter((w) => w.includes("under the badge"));
    assert.equal(under(0.3).length, 1);
    assert.match(
      under(0.3)[0]!,
      /the leader of its label "bead" runs under the badge of its label "plate", so it reads as naming that part; give "bead" "numbered": true as well/,
    );
    assert.deepEqual(under(3), []);
  });

  /** Two vessels that cross, alike but for their keys, on bare ground. */
  const Vessels = component({
    props: z.object({}),
    render: () => [
      line([-2, 0], [2, 0], { key: "level", width: 0.08, color: "#c66" }),
      line([0, -1.5], [0, 1.5], { key: "upright", width: 0.08, color: "#c66" }),
    ],
  });
  const vessels = new Map<string, Component>([
    ...LIBRARY,
    ["Vessels", Vessels],
  ]);

  void test("a badge where its part crosses another could mean either, and one where it runs alone could not", () => {
    const at = (badge: readonly [number, number]) =>
      warnings(
        evaluateScene(
          scene([
            { id: "v", use: "Vessels" },
            {
              id: "labels",
              use: "Callouts",
              props: { labels: [{ to: "v.upright", badge }] },
            },
          ]),
          new Map([...vessels, ["Callouts", Badges]]),
          shaper,
        ),
        "labels",
      );
    const [both] = at([0, 0]);
    assert.match(
      both!,
      /the badge of its label "upright" lies among other parts, "v\.level" the most, and covers about as much of their outlines as of that of "v\.upright", so it could mean either; draw the figure larger, or give the label/,
    );
    assert.deepEqual(at([0, 1]), []);
  });

  void test("of the places the check passes, Callouts take the one that covers least of other parts, then the nearest the part's middle", () => {
    // The nerves between the ribs were once numbered on the spinal cord
    // they all meet, which the check passed. A thin cord under the middle
    // of a wide nerve, walled in so that no leader reaches it clear.
    const Walled = component({
      props: z.object({}),
      render: () => [
        ...[-1, 1].flatMap((k) => [
          rect(6, 0.4, { key: `row${k}`, at: [0, 1.9 * k], fill: "#335" }),
          rect(0.4, 3.4, { key: `post${k}`, at: [2.8 * k, 0], fill: "#335" }),
        ]),
        line([0, -1.5], [0, 1.5], { key: "cord", width: 0.06, color: "#66c" }),
        line([-2.4, 0], [2.4, 0], { key: "nerve", width: 0.2, color: "#c66" }),
      ],
    });
    const draw = (name: string, use: Component, labels: SceneNode) => {
      const f = evaluateScene(
        { ...scene([{ id: "v", use: "Walled" }, labels]), name },
        new Map([...LIBRARY, ["Walled", Walled], ["Callouts", use]]),
        shaper,
      );
      assert.deepEqual(warnings(f, "labels"), [], name);
      return boxOf(marksOf(f, "labels/nerve/badge"));
    };
    // The check has nothing against the middle.
    draw("middle", Badges, {
      id: "labels",
      use: "Callouts",
      props: { labels: [{ to: "v.nerve", badge: [0, 0] }] },
    });
    const b = draw(
      "placed",
      Callouts,
      callouts(
        // Two no leader reaches clear, as a legend of one isn't worth it.
        [
          { to: "v.nerve", text: "the nerve that crosses the cord" },
          { to: "v.cord", text: "the cord that runs beneath the nerve" },
        ],
        { numbered: "auto", around: "v" },
      ),
    );
    const [x, y] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const r = (b.x1 - b.x0) / 2;
    assert.ok(Math.abs(y) <= 0.1, `on the nerve, ${y} from its line`);
    assert.ok(Math.abs(x) >= 0.8 * r, `clear of the cord, ${x} from it`);
    assert.ok(Math.abs(x) <= 4 * r, `near its middle, ${x} from it`);
  });

  void test("a leader that takes the long way over the figure is warned of, and one from the near side is not", () => {
    const long = (from: Vec, end: Vec) =>
      warnings(
        evaluateScene(
          scene([
            { id: "p", use: "Plate" },
            {
              id: "labels",
              use: "Callouts",
              props: { labels: [{ to: "p.bead", leader: from, end }] },
            },
          ]),
          library,
          shaper,
        ),
        "labels",
      ).filter((w) => w.includes("of other parts of the drawing")).length;
    // The bead is at the figure's right edge.
    assert.equal(long([2.4, 0.5], [3.4, 0.5]), 0);
    assert.equal(long([2.4, 0.5], [-4, 0.5]), 1);
  });

  void test("Callouts sit each badge where the check passes it: on what shows of a part, or beside a small one", () => {
    const real = new Map<string, Component>([...LIBRARY, ["Plate", Plate]]);
    const f = evaluateScene(
      scene([
        { id: "p", use: "Plate" },
        callouts(
          ["disc", "bead", "mast", "plate", "tip"].map((k) => ({
            to: `p.${k}`,
            text: k,
          })),
          { numbered: true, around: "p" },
        ),
      ]),
      real,
      shaper,
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    const at = (k: string) => {
      const b = boxOf(marksOf(f, `labels/${k}/badge`));
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const;
    };
    // The crescent's middle, not that of the disc it is cut from.
    const [x, y] = at("disc");
    assert.ok(Math.hypot(x + 0.6, y) <= 0.6 && Math.hypot(x + 0.3, y) >= 0.6);
    // The bead's stands clear of it, a short tick between them.
    const [u, v] = at("bead");
    const tick = marksOf(f, "labels/bead/tick");
    assert.equal(tick.length, 1);
    const l = markLines(tick[0]!)[0]!;
    assert.ok(Math.hypot(l[0]! - 2.4, l[1]! - 0.5) <= 0.07 + 1e-6, "from it");
    assert.ok(Math.hypot(u - 2.4, v - 0.5) > 0.2, "off it");
    assert.ok(Math.hypot(l[2]! - l[0]!, l[3]! - l[1]!) < 0.4, "short");
    for (const k of ["disc", "mast", "plate", "tip"]) {
      assert.equal(marksOf(f, `labels/${k}/tick`).length, 0, `${k} has none`);
    }
  });
});

void suite("Callouts laid out once, from the drawing at rest", () => {
  /**
   * A row of beads a clock jitters up and down about a rod that holds
   * still, as the double slit's field did: `bead` is the one labeled,
   * and `x` slides the row along, as an animate would, raising the
   * bead by `lift` times its square.
   */
  const Field = component({
    props: z.object({
      t: z.number().default(0),
      x: z.number().default(0),
      lift: z.number().default(0),
    }),
    render: (p) => [
      rect(8, 0.04, { key: "rod", at: [p.x, 0], fill: "gray" }),
      ...Array.from({ length: 24 }, (_, i) =>
        circle(0.08, {
          key: i === 12 ? "bead" : `b${i}`,
          at: [
            p.x - 4 + i / 3,
            0.45 * Math.sin(p.t * 3.1 + i * 1.7) * Math.cos(p.t * 1.3 + i) +
              (i === 12 ? p.lift * p.x * p.x : 0),
          ],
          fill: "teal",
          stroke: null,
        }),
      ),
    ],
    bounds: (p) => [p.x - 4.2, -0.6, p.x + 4.2, 0.6],
  });
  const lib = new Map<string, Component>([...LIBRARY, ["Field", Field]]);
  const field = (labels: object[]): Scene => ({
    name: "field",
    nodes: [
      {
        id: "f",
        use: "Field",
        props: { t: { $: "t" }, x: { $: "x" } },
        place: { origin: [0, 0] },
      },
      callouts(labels),
    ],
    params: {
      t: { value: 0, clock: true },
      x: { value: 0, min: -2, max: 2 },
    },
    camera: {},
  });
  const at = (s: Scene, params: Record<string, number>, travel = {}) =>
    evaluateScene(s, lib, shaper, { params, travel });
  const readings = Array.from({ length: 24 }, (_, i) => i * 0.29);

  void test("a label holds still while the clock jitters the drawing, and its leader follows its part", () => {
    const s = field([
      { to: "f.bead", text: "a bead", side: "above" },
      { to: "f.rod", text: "the rod", side: "below" },
    ]);
    const words = new Set<string>();
    const rod = new Set<string>();
    const starts = new Set<string>();
    for (const t of readings) {
      const f = at(s, { t });
      words.add(JSON.stringify(boxOf(marksOf(f, "labels/bead/text"))));
      rod.add(JSON.stringify(boxOf(marksOf(f, "labels/rod/text"))));
      starts.add(JSON.stringify(leader(f, "bead")[0]));
    }
    assert.equal(words.size, 1, "the bead's label holds still");
    assert.equal(rod.size, 1, "the rod's label holds still");
    assert.ok(starts.size > 1, "the leader's end follows the bead");
  });

  void test("a label stands off the room the clock moves the drawing through", () => {
    const s = field([{ to: "f.rod", text: "the rod", side: "below" }]);
    for (const t of readings) {
      const f = at(s, { t });
      const words = boxOf(marksOf(f, "labels/rod/text"));
      const beads = boxOf(marksOf(f, "f").filter((m) => m.key !== "f/rod"));
      assert.ok(words.y1 < beads.y0, `at ${t} the words reach ${words.y1}`);
    }
  });

  void test("while an animate carries a param on, a label travels from where it stood to where it lands", () => {
    const s = field([{ to: "f.bead", text: "a bead", side: "above" }]);
    const x = (f: Frame) => {
      const b = boxOf(marksOf(f, "labels/bead/text"));
      return (b.x0 + b.x1) / 2;
    };
    const from = x(at(s, { x: -1 }));
    const to = x(at(s, { x: 1 }));
    const between = x(at(s, { x: 0 }, { x: [-1, 1] }));
    assert.ok(Math.abs(between - (from + to) / 2) < 1e-6, `${between}`);
    // A clock running as it travels leaves it where the travel puts it.
    const ticking = x(at(s, { x: 0, t: 1.7 }, { x: [-1, 1] }));
    assert.ok(Math.abs(ticking - between) < 1e-6, `${ticking}`);
  });

  void test("the viewer carries a label along an animate as the check reads it", () => {
    // The bead rises at both ends of the slide and dips between, so a
    // label laid out afresh at each value would dip with it.
    const plain = field([{ to: "f.bead", text: "a bead", side: "above" }]);
    const lifted: Scene = {
      ...plain,
      nodes: [
        {
          ...plain.nodes[0]!,
          props: { ...plain.nodes[0]!.props, lift: 1.5 },
        },
        plain.nodes[1]!,
      ],
    };
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: lib,
      beat: {
        params: { t: { value: 0, clock: true }, x: { value: -1 } },
        script: [
          { add: lifted.nodes[0]! },
          { add: lifted.nodes[1]! },
          { say: "It slides across the frame." },
          { animate: "x", to: 1, over: "line" },
        ],
      },
    });
    const line = p.schedule(0).lines[0]!;
    const words = (f: Pick<Frame, "marks">) =>
      boxOf(marksOf(f as Frame, "labels/bead/text"));
    // Every frame of the slide: the label stands where a picture of the
    // same value, travelling the same way, puts it, as the check draws
    // it, and not where one laid out afresh would.
    for (const share of [0.2, 0.5, 0.8]) {
      const frame = p.frame(
        0,
        line.start + share * (line.end - line.start),
        "alone",
      );
      const rod = boxOf(frame.marks.filter((m) => m.key === "f/rod"));
      const now = (rod.x0 + rod.x1) / 2;
      const a = words(frame);
      const b = words(at(lifted, { x: now }, { x: [-1, 1] }));
      assert.ok(
        Math.abs(a.x0 - b.x0) < 1e-6 && Math.abs(a.y0 - b.y0) < 1e-6,
        `${share}: at ${a.x0}, ${a.y0}, not ${b.x0}, ${b.y0}`,
      );
      if (share === 0.5) {
        const afresh = words(at(lifted, { x: now }));
        assert.ok(afresh.y0 < a.y0 - 0.2, `${afresh.y0} and ${a.y0}`);
      }
    }
  });

  void test("a label whose side changes on the way fades out and in, rather than crossing the drawing", () => {
    // A core slid across its body, from left of its middle to right:
    // its label takes the side it lies toward at each end.
    const Body = component({
      props: z.object({ x: z.number().default(0) }),
      render: (p) => [
        circle(1.2, { key: "body", fill: "#335", stroke: "#99f" }),
        circle(0.25, { key: "core", at: [p.x, 0], fill: "#64c", stroke: null }),
      ],
    });
    const s: Scene = {
      name: "body",
      nodes: [
        { id: "b", use: "Body", props: { x: { $: "x" } } },
        callouts([{ to: "b.core", text: "core" }]),
      ],
      params: { x: { value: 0, min: -0.8, max: 0.8 } },
      camera: {},
    };
    const bodies = new Map<string, Component>([...LIBRARY, ["Body", Body]]);
    const draw = (x: number, travel = {}) =>
      evaluateScene(s, bodies, shaper, { params: { x }, travel });
    const side = (x: number) =>
      labelSides(draw(x)).get("labels.core") ?? "none";
    assert.equal(side(-0.8), "left");
    assert.equal(side(0.8), "right");
    const half = marksOf(draw(0, { x: [-0.8, 0.8] }), "labels/core/text");
    assert.ok(
      half.every((m) => m.opacity < 0.05),
      "faded out halfway",
    );
    const quarter = marksOf(draw(-0.4, { x: [-0.8, 0.8] }), "labels/core");
    assert.ok(
      quarter.every((m) => m.opacity > 0.4 && m.opacity < 0.6),
      "half shown a quarter of the way",
    );
    assert.equal(
      labelSides(draw(-0.4, { x: [-0.8, 0.8] })).get("labels.core"),
      "left",
      "still where it stood",
    );
  });

  void test("the viewer makes a choice once for a scene held still, and once for each end of a change of props, not in every frame", () => {
    // A dot whose size is a steady choice, counted each time it is made,
    // and travelling between two sizes as a layout does.
    let made = 0;
    const Dot = component({
      props: z.object({ r: z.number().default(0.5) }),
      steady: true,
      render: (p, ctx) => {
        const r = ctx.steady(
          "r",
          () => {
            made++;
            return p.r;
          },
          (a: number, b: number, t: number) => a + (b - a) * t,
        );
        return [circle(r, { key: "dot", fill: "teal", stroke: null })];
      },
    });
    const dots = new Map<string, Component>([...LIBRARY, ["Dot", Dot]]);
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: dots,
      beat: {
        script: [
          { add: { id: "d", use: "Dot", place: { origin: [0, 0] } } },
          { say: "A dot, held still while this is said." },
        ],
      },
    });
    p.push({
      id: "b2",
      library: dots,
      beat: {
        script: [
          { say: "Now it grows to twice its size." },
          { set: "d", props: { r: 1 }, over: "line" },
        ],
      },
    });
    const width = (f: Pick<Frame, "marks">) => {
      const b = boxOf(f.marks.filter((m) => m.key === "d/dot"));
      return b.x1 - b.x0;
    };
    const still = p.schedule(0);
    for (const share of [0.6, 0.7, 0.8, 0.9, 1]) {
      p.frame(0, share * still.duration, "alone");
    }
    assert.equal(made, 1, "made once for the scene held still");
    const line = p.schedule(1).lines[0]!;
    made = 0;
    for (const share of [0.2, 0.5, 0.8]) {
      const f = p.frame(
        1,
        line.start + share * (line.end - line.start),
        "alone",
      );
      // Mid-change it travels between the sizes made at the change's
      // ends, as the blended props do.
      const r = width(f) / 2;
      assert.ok(r > 0.5 + 1e-3 && r < 1 - 1e-3, `${share}: ${r}`);
    }
    assert.ok(made <= 1, `made ${made} times for the change`);
  });

  void test("labels keep with a figure carried to a new place, laid out before it sets out and where it lands", () => {
    const Body = component({
      props: z.object({}),
      render: () => [
        circle(1.2, { key: "body", fill: "#335", stroke: "#99f" }),
        circle(0.25, { key: "core", at: [0.6, 0], fill: "#64c" }),
      ],
    });
    const bodies = new Map<string, Component>([...LIBRARY, ["Body", Body]]);
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: bodies,
      beat: {
        script: [
          { add: { id: "b", use: "Body", place: { origin: [-2, 0] } } },
          { add: { id: "far", use: "Body", place: { origin: [-2, -2.5] } } },
          {
            add: {
              id: "labels",
              use: "Callouts",
              props: { around: "b", labels: [{ to: "b.core", text: "core" }] },
            },
          },
          { say: "It sets out across the frame, with its label." },
          { set: "b", place: { origin: [2, 0] }, over: "line" },
          // Another change under way, less far along, is not its own.
          {
            set: "far",
            place: { origin: [2, -2.5] },
            at: "across",
            over: "line",
          },
        ],
      },
    });
    const line = p.schedule(0).lines[0]!;
    const offset = (share: number) => {
      const f = p.frame(
        0,
        line.start + share * (line.end - line.start),
        "alone",
      ) as Frame;
      const words = boxOf(marksOf(f, "labels/core/text"));
      const body = boxOf(f.marks.filter((m) => m.key === "b/body"));
      return [words.x0 - body.x0, body.x0] as const;
    };
    const [held] = offset(0);
    const places = [0.2, 0.4, 0.6, 0.8].map(offset);
    for (const [apart] of places) {
      assert.ok(Math.abs(apart - held) < 0.02, `${apart}, not ${held}`);
    }
    assert.ok(places[3]![1] - places[0]![1] > 1, "the figure travels");
  });

  void test("a label that an item new to a column pushes aside changes sides halfway through the change, not late", () => {
    const Body = component({
      props: z.object({}),
      render: () => [
        circle(0.6, { key: "body", fill: "#335", stroke: "#99f" }),
        circle(0.15, { key: "core", at: [0.3, 0], fill: "#64c" }),
      ],
    });
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: new Map<string, Component>([
        ...STANDARD_COMPONENTS,
        ["Body", Body],
      ]),
      beat: {
        script: [
          {
            add: [
              { id: "a", use: "Body" },
              {
                id: "col",
                use: "Column",
                props: { items: ["a"] },
                place: { at: "top", margin: 0.5 },
              },
              { id: "fig", use: "Body", place: { origin: [-1.6, 1.9] } },
              {
                id: "labels",
                use: "Callouts",
                props: {
                  around: "fig",
                  labels: [{ to: "fig.core", text: "core" }],
                },
              },
            ],
          },
          { say: "A second one joins the column, where the label stood." },
          { add: { id: "b", use: "Body" }, into: "col", over: "line" },
        ],
      },
    });
    const line = p.schedule(0).lines[0]!;
    const at = (time: number): Vec => {
      const b = boxOf(marksOf(p.frame(0, time, "alone"), "labels/core/text"));
      return [b.x0, b.y0];
    };
    const apart = (a: Vec, b: Vec) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const before = at(line.start - 0.01);
    const after = at(line.end + 0.01);
    assert.ok(apart(before, after) > 0.3, "the item moves the label");
    // The item is held where it ends, at no progress of its own, which
    // counted as progress would hold the label back beyond halfway.
    const share = (k: number) => at(line.start + k * (line.end - line.start));
    assert.ok(apart(share(0.4), before) < 0.05, "where it was, before half");
    assert.ok(apart(share(0.6), after) < 0.05, "where it ends, after half");
  });
});

void suite("Callouts clear what shows, and meet what is meant", () => {
  const wall = (opacity: number) => ({
    ...block("wall", -2.3, -0.8, -2.15, 0.8),
    opacity,
  });

  void test("a part too faint to see is no obstacle", () => {
    const f = run(
      scene([
        organ,
        wall(0.03),
        callouts([{ to: "organ.core", text: "core", side: "right" }]),
      ]),
    );
    assert.deepEqual(warnings(f, "labels"), []);
    // It stays on the right, its leader across the faint wall.
    assert.ok(through(leader(f, "core"), f.nodes.get("wall")!.box));
  });

  void test("open names a whole node, given alone", () => {
    const f = run(
      scene([
        organ,
        wall(1),
        callouts([{ to: "organ.core", text: "core", side: "right" }], {
          open: "wall",
        }),
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    assert.ok(through(leader(f, "core"), f.nodes.get("wall")!.box));
  });

  /**
   * A beam bowed under a load, its bands keyed "top" and "bottom", as
   * the truss report's was.
   */
  const Beam = component({
    props: z.object({}),
    render: () => {
      const xs = Array.from({ length: 21 }, (_, i) => -3 + (6 * i) / 20);
      const sag = (x: number) => -0.4 * (1 - (x / 3) ** 2);
      const band = (key: string, d0: number, d1: number): Element => ({
        kind: "path",
        key,
        d: `M ${[
          ...xs.map((x) => `${x} ${sag(x) + d1}`),
          ...[...xs].reverse().map((x) => `${x} ${sag(x) + d0}`),
        ].join(" L ")} Z`,
        fill: "#c66",
        stroke: null,
      });
      return [band("top", 0.1, 0.25), band("bottom", -0.25, -0.1)];
    },
  });
  const lib = new Map<string, Component>([...LIBRARY, ["Beam", Beam]]);
  const beam = (labels: object[]) =>
    evaluateScene(
      scene([{ id: "beam", use: "Beam" }, callouts(labels)]),
      lib,
      shaper,
    );

  void test("a part keyed by the name of a point of the box is the part labeled, its dot on the part though its middle lies off it", () => {
    const f = beam([{ to: "beam.top", text: "squeezed", side: "left" }]);
    assert.deepEqual(errors(f), []);
    const start = leader(f, "top")[0]!;
    // On the band, 0.15 thick, within half that of its outline: not in
    // the empty middle of its box above the sag, nor at the middle of
    // the box's top edge.
    const band = pointsOf(marksOf(f, "beam/top")[0]!);
    let nearest = Infinity;
    for (let k = 1; k < band.length; k++) {
      const [a, b] = [band[k - 1]!, band[k]!];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(
        0,
        Math.min(
          1,
          ((start[0] - a[0]) * dx + (start[1] - a[1]) * dy) /
            (dx * dx + dy * dy || 1),
        ),
      );
      nearest = Math.min(
        nearest,
        Math.hypot(a[0] + t * dx - start[0], a[1] + t * dy - start[1]),
      );
    }
    assert.ok(nearest < 0.08, `${nearest} from the band`);
  });

  /**
   * A fork, its two thin tines one shape whose box's middle lies between
   * them, and a bar drawn across it there, as one lobe's vessels cross
   * another's in a figure of the lungs.
   */
  const Fork = component({
    props: z.object({}),
    render: () => [
      {
        kind: "path",
        key: "fork",
        d: "M -1 1 L -0.95 1 L -0.95 -0.95 L 0.95 -0.95 L 0.95 1 L 1 1 L 1 -1 L -1 -1 Z",
        fill: "#66c",
        stroke: null,
      },
      rect(1.8, 0.3, { key: "bar", fill: "#c66", stroke: null }),
    ],
  });

  void test("a leader's dot sits on its own part, not on another drawn across the way in to its middle", () => {
    const f = evaluateScene(
      scene([
        { id: "f", use: "Fork" },
        callouts([{ to: "f.fork", text: "fork", side: "right" }]),
      ]),
      new Map<string, Component>([...LIBRARY, ["Fork", Fork]]),
      shaper,
    );
    assert.deepEqual(errors(f), []);
    const [x, y] = leader(f, "fork")[0]!;
    // On the right tine, 0.05 wide, not 0.15 in from its edge on the bar.
    assert.ok(x >= 0.95 && x <= 1 && y > -1 && y < 1, `${x}, ${y}`);
  });
});

/** The points a mark's path passes through, in scene space. */
function pointsOf(m: Mark): Vec[] {
  return m.path.flatMap((sub) => {
    const out: Vec[] = [];
    for (let i = 0; i + 1 < sub.pts.length; i += 2) {
      const [x, y] = [sub.pts[i]!, sub.pts[i + 1]!];
      out.push([
        m.matrix[0] * x + m.matrix[2] * y + m.matrix[4],
        m.matrix[1] * x + m.matrix[3] * y + m.matrix[5],
      ]);
    }
    return out;
  });
}

/** Each line a path draws, as the points it passes through, in scene space. */
function linesOf(m: Mark): Vec[][] {
  const at = (x: number, y: number): Vec => [
    m.matrix[0] * x + m.matrix[2] * y + m.matrix[4],
    m.matrix[1] * x + m.matrix[3] * y + m.matrix[5],
  ];
  return m.path.map((sub) => {
    const out: Vec[] = [at(sub.pts[0]!, sub.pts[1]!)];
    for (let i = 2; i + 5 < sub.pts.length; i += 6) {
      out.push(at(sub.pts[i + 4]!, sub.pts[i + 5]!));
    }
    return out;
  });
}

/** How far a point lies from a polyline. */
function offLine(p: Vec, points: readonly Vec[]): number {
  let best = Infinity;
  for (let k = 1; k < points.length; k++) {
    const [a, b] = [points[k - 1]!, points[k]!];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
    best = Math.min(
      best,
      Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]),
    );
  }
  return best;
}

function within(p: Vec, b: Box, pad = 0.05): boolean {
  return (
    p[0] >= b.x0 - pad &&
    p[0] <= b.x1 + pad &&
    p[1] >= b.y0 - pad &&
    p[1] <= b.y1 + pad
  );
}

function middleOf(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

void suite("Callouts to several parts, and to a point (#191)", () => {
  /** A wall with two slits and a bar between them, and a source off to the left. */
  const Slits = component({
    props: z.object({ hide: z.boolean().default(false) }),
    render: (p) => [
      circle(0.25, { key: "source", at: [-3, 0], fill: "#fd6", stroke: null }),
      rect(0.2, 1.6, { key: "top", at: [0, 1.6], fill: "#889", stroke: null }),
      rect(0.2, 0.7, { key: "bar", at: [0, 0], fill: "#889", stroke: null }),
      rect(0.2, 1.6, {
        key: "bottom",
        at: [0, -1.6],
        fill: "#889",
        stroke: null,
      }),
      rect(0.2, 0.3, {
        key: "a",
        at: [0, 0.6],
        fill: null,
        color: "#ccd",
        width: 0.015,
      }),
      rect(0.2, 0.3, {
        key: "b",
        at: [0, -0.6],
        fill: null,
        color: "#ccd",
        width: 0.015,
        ...(p.hide ? { opacity: 0 } : {}),
      }),
    ],
  });
  /** Three posts in a row, as a truss's diagonals lie along it. */
  const Posts = component({
    props: z.object({}),
    render: () =>
      [-2, 0, 2].map((x, i) =>
        rect(0.1, 0.6, {
          key: `p${i}`,
          at: [x, 0],
          fill: "#889",
          stroke: null,
        }),
      ),
  });
  /** Two beads a clock jitters, a rod between them that holds still. */
  const Beads = component({
    props: z.object({ t: z.number().default(0) }),
    render: (p) => [
      rect(4, 0.04, { key: "rod", at: [0, 0], fill: "gray" }),
      circle(0.1, {
        key: "a",
        at: [-1, 0.4 * Math.sin(p.t * 3.1)],
        fill: "teal",
        stroke: null,
      }),
      circle(0.1, {
        key: "b",
        at: [1, 0.4 * Math.cos(p.t * 2.3)],
        fill: "teal",
        stroke: null,
      }),
    ],
    bounds: () => [-2, -0.6, 2, 0.6],
  });
  const lib = new Map<string, Component>([
    ...LIBRARY,
    ["Slits", Slits],
    ["Posts", Posts],
    ["Beads", Beads],
  ]);
  const draw = (
    nodes: SceneNode[],
    params: Scene["params"] = {},
    at: Record<string, number> = {},
  ) => evaluateScene({ ...scene(nodes), params }, lib, shaper, { params: at });
  const wall: SceneNode = { id: "w", use: "Slits", place: { origin: [0, 0] } };
  const slits = { to: ["w.a", "w.b"], text: "two slits", key: "slits" };

  void test("a label to several parts draws a leader to each, meeting on the way to it, clear of them all", () => {
    const f = draw([wall, callouts([slits], { around: "w" })]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    // A leader from each slit, fanned or combed: either way each line
    // meets another, so they read as one leader, split.
    const lines = linesOf(marksOf(f, "labels/slits/leader")[0]!);
    const parts = [boxOf(marksOf(f, "w/a")), boxOf(marksOf(f, "w/b"))];
    parts.forEach((part, k) => {
      const from = lines[k]![0]!;
      assert.ok(within(from, part), `leader ${k} starts at ${from.join(", ")}`);
    });
    lines.forEach((l, k) => {
      assert.ok(
        lines.some(
          (o, j) =>
            j !== k &&
            (offLine(l[0]!, o) < 1e-6 || offLine(l.at(-1)!, o) < 1e-6),
        ),
        `line ${k} meets another`,
      );
    });
    // A dot on each part.
    assert.equal(marksOf(f, "labels/slits/dot").length, 1);
    assert.equal(marksOf(f, "labels/slits/dot1").length, 1);
    // The words clear the wall.
    const words = boxOf(marksOf(f, "labels/slits/text"));
    for (const part of ["top", "bar", "bottom", "a", "b"]) {
      assert.equal(overlapArea(words, boxOf(marksOf(f, `w/${part}`))), 0, part);
    }
  });

  void test("a label to several parts, or to a point, needs a key, and the error writes one", () => {
    const f = draw([
      wall,
      callouts([{ to: ["w.a", "w.b"], text: "two slits" }], { around: "w" }),
    ]);
    assert.deepEqual(errors(f), [
      'node "labels": prop "labels[0]": a label to several parts has no one part to be keyed by, so give it a "key" of its own, for focus, pulse and a set to name it: {"to": ["w.a","w.b"], "text": "two slits", "key": "both"}',
    ]);
    const g = draw([wall, callouts([{ to: [1, 1], text: "here" }])]);
    assert.match(
      errors(g)[0]!,
      /a label to a point has no one part to be keyed by/,
    );
  });

  void test("parts in a row along its side are met by a comb, a tooth square to each", () => {
    const f = draw([
      { id: "r", use: "Posts", place: { origin: [0, 0] } },
      callouts(
        [
          {
            to: ["r.p0", "r.p1", "r.p2"],
            text: "posts",
            key: "posts",
            side: "above",
          },
        ],
        { around: "r" },
      ),
    ]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    const lines = linesOf(marksOf(f, "labels/posts/leader")[0]!);
    // Three teeth, the spine and the tail.
    assert.equal(lines.length, 5);
    [-2, 0, 2].forEach((x, k) => {
      const [from, to] = lines[k]!;
      assert.ok(
        Math.abs(from![0] - x) < 1e-6 && Math.abs(to![0] - x) < 1e-6,
        `tooth ${k}: ${JSON.stringify(lines[k])}`,
      );
      assert.ok(
        Math.abs(from![1] - 0.3) < 0.05,
        `tooth ${k} meets its post's top`,
      );
    });
    const words = boxOf(marksOf(f, "labels/posts/text"));
    assert.ok(words.y0 > lines[3]![0]![1], "the words stand above the spine");
  });

  void test("a label to a point ends its leader there, with no node to name, crossing the shape it lies in", () => {
    const f = draw([
      organ,
      callouts([{ to: [-3.5, 0.3], text: "here", key: "here" }]),
    ]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
    const [line] = linesOf(marksOf(f, "labels/here/leader")[0]!);
    assert.deepEqual(line![0], [-3.5, 0.3]);
    const dot = boxOf(marksOf(f, "labels/here/dot"));
    assert.ok(within([-3.5, 0.3], dot, 0), "its dot is on the point");
    // It stands off the drawing the point lies in, the organ.
    const words = boxOf(marksOf(f, "labels/here/text"));
    assert.equal(overlapArea(words, boxOf(marksOf(f, "organ"))), 0);
  });

  void test("an anchor names a point to label, as a Connector reads it", () => {
    const f = draw([organ, callouts([{ to: "organ.tip", text: "tip" }])]);
    assert.deepEqual(errors(f), []);
    const [line] = linesOf(marksOf(f, "labels/tip/leader")[0]!);
    assert.deepEqual(line![0], [-2, 0]);
  });

  const clock: Scene["params"] = { t: { value: 0, clock: true } };
  const readings = Array.from({ length: 12 }, (_, i) => i * 0.37);

  void test("a label to a point a clock moves holds still, and its leader follows the point", () => {
    const words = new Set<string>();
    const starts = new Set<string>();
    for (const t of readings) {
      const f = draw(
        [
          organ,
          callouts([
            {
              to: { $: "[-3.4 + 0.3 * cos(t * 2), 0.3 * sin(t * 2)]" },
              text: "here",
              key: "here",
            },
          ]),
        ],
        clock,
        { t },
      );
      assert.deepEqual(errors(f), []);
      words.add(JSON.stringify(boxOf(marksOf(f, "labels/here/text"))));
      starts.add(
        JSON.stringify(linesOf(marksOf(f, "labels/here/leader")[0]!)[0]![0]),
      );
    }
    assert.equal(words.size, 1, "the label holds still");
    assert.ok(starts.size > 1, "its leader follows the point");
  });

  void test("a label to several parts a clock moves holds still, and only its leaders follow them", () => {
    const words = new Set<string>();
    const starts = new Set<string>();
    for (const t of readings) {
      const f = draw(
        [
          {
            id: "f",
            use: "Beads",
            props: { t: { $: "t" } },
            place: { origin: [0, 0] },
          },
          callouts([
            {
              to: ["f.a", "f.b"],
              text: "the beads",
              key: "beads",
              side: "above",
            },
          ]),
        ],
        clock,
        { t },
      );
      assert.deepEqual(errors(f), []);
      words.add(JSON.stringify(boxOf(marksOf(f, "labels/beads/text"))));
      starts.add(
        JSON.stringify(
          linesOf(marksOf(f, "labels/beads/leader")[0]!).map((l) => l[0]),
        ),
      );
    }
    assert.equal(words.size, 1, "the label holds still");
    assert.ok(starts.size > 1, "its leaders follow the beads");
  });

  void test("a set merged into one label at a word fades it in there, a label on its side sliding along to make room", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: lib,
      beat: {
        script: [
          { add: organ },
          {
            add: callouts([
              { to: "organ.core", text: "core", show: 0 },
              { to: "organ.tip", text: "tip", side: "right" },
            ]),
          },
          { say: "Inside it sits the core, which does the work." },
          {
            set: "labels",
            props: { labels: { core: { show: 1 } } },
            at: "core",
          },
        ],
      },
    });
    const line = p.schedule(0).lines[0]!;
    const shown = (t: number) => {
      const f = p.frame(0, t, "alone");
      const words = f.marks.filter(
        (m) => m.key.startsWith("labels/core/") && m.glyph !== undefined,
      );
      return {
        opacity: Math.max(0, ...words.map((m) => m.opacity)),
        tip: boxOf(marksOf(f, "labels/tip/text")),
      };
    };
    const before = shown(line.start + 0.05);
    const after = shown(line.end + 1);
    assert.ok(before.opacity < 0.05, `${before.opacity} before its word`);
    assert.ok(after.opacity > 0.95, `${after.opacity} once said`);
    const between = [0.3, 0.4, 0.5, 0.6, 0.7].map(
      (share) => shown(line.start + share * (line.end - line.start)).opacity,
    );
    assert.ok(
      between.some((o) => o > 0.05 && o < 0.95),
      `it fades in: ${between.join(", ")}`,
    );
    // The other label, on the same side, slides along it to make room,
    // as for an "add", and no further.
    const [was, now] = [before.tip, after.tip];
    assert.equal(was.x0, now.x0, "the other label keeps to its side");
    assert.ok(Math.abs(was.y0 - now.y0) < 0.5, `${was.y0} to ${now.y0}`);
  });

  void test("a set merged into a label on another side leaves the others where they stood", () => {
    const f = (show: number) =>
      draw([
        organ,
        callouts([
          { to: "organ.core", text: "core", show, side: "right" },
          { to: "organ.tip", text: "tip", side: "above" },
        ]),
      ]);
    assert.deepEqual(
      boxOf(marksOf(f(0), "labels/tip/text")),
      boxOf(marksOf(f(1), "labels/tip/text")),
    );
  });

  void test("the check reads each part of a label to several: one unseen is named", () => {
    const f = draw([
      { ...wall, props: { hide: true } },
      callouts([slits], { around: "w" }),
    ]);
    const unseen = warnings(f, "labels").filter((w) =>
      w.includes("cannot be seen"),
    );
    assert.equal(unseen.length, 1, unseen.join("\n"));
    assert.match(unseen[0]!, /its label "slits" points at "w\.b"/);
  });

  void test("numbered: a label to several parts puts its badge on each, listed once", () => {
    const f = draw([wall, callouts([slits], { around: "w", numbered: true })]);
    assert.deepEqual(errors(f), []);
    const a = boxOf(marksOf(f, "labels/slits/badge"));
    const b = boxOf(marksOf(f, "labels/slits/badge1"));
    assert.ok(
      within(middleOf(a), boxOf(marksOf(f, "w/a")), 0.2),
      "a badge on the upper slit",
    );
    assert.ok(
      within(middleOf(b), boxOf(marksOf(f, "w/b")), 0.2),
      "a badge on the lower slit",
    );
    assert.equal(
      marksOf(f, "labels/slits/entry").length,
      1,
      "one line in the legend",
    );
  });
});

void suite("Callouts say why a side given was refused (#224)", () => {
  /** The warnings on the labels that a side was refused, by their prop. */
  const refused = (f: Frame) =>
    f.issues
      .filter((i) => i.node === "labels" && i.prop?.endsWith(".side") === true)
      .map((i) => `${i.prop}: ${i.message}`);

  void test("a label sent elsewhere names the part its leader would cross there, and how to let it", () => {
    const knee: SceneNode = { id: "knee", use: "Cut" };
    // Pinned to the cut line's left end, a leader to the right runs
    // through the bone.
    const label = { to: "knee.cutT", text: "cut", side: "right", at: "left" };
    const f = run(scene([knee, callouts([label])]));
    assert.deepEqual(errors(f), []);
    assert.notEqual(labelSides(f).get("labels.cutT"), "right");
    assert.deepEqual(refused(f), [
      'labels[0].side: its label "cutT" stands beside its part, not on the right as its "side" asks: on the right its leader would run through "knee.bone"; where crossing it is meant, add "knee.bone" to the Callouts\' "open", or leave out its "side" to let it stand where it reads clear',
    ]);
    // Done as it says, the label stands where it was asked to, unwarned.
    const opened = run(
      scene([knee, callouts([label], { open: ["knee.bone"] })]),
    );
    assert.equal(labelSides(opened).get("labels.cutT"), "right");
    assert.deepEqual(refused(opened), []);
    assert.deepEqual(warnings(opened, "labels"), []);
  });

  void test("a side that would run out of the camera's view says so", () => {
    const f = run(
      scene([
        { ...organ, place: { origin: [-6.6, 0] } },
        callouts([{ to: "organ.tip", text: "tip", side: "left" }]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(refused(f), [
      `labels[0].side: its label "tip" stands beside its part, not on the left as its "side" asks: on the left it would run out of the camera's view; give the figure room on the left, frame the shot wider, or leave out its "side" to let it stand where it reads clear`,
    ]);
  });

  void test("a side kept, and auto, say nothing", () => {
    const f = run(
      scene([
        organ,
        callouts([
          { to: "organ.core", text: "core", side: "left" },
          { to: "organ.tip", text: "tip" },
        ]),
      ]),
    );
    assert.deepEqual(refused(f), []);
  });

  void test("a leader to a part inside a version is its own part's, as it is outside one", () => {
    // Pinned to the rod's left end, the leader to the right runs along
    // the rod itself. It had been taken for another part in a version,
    // its path "a.rod" never matched, so the label was sent elsewhere
    // "to clear" its own part.
    const rod = (versions: boolean): SceneNode => ({
      id: "v",
      use: "Rod",
      ...(versions
        ? { versions: [{ name: "a" }, { name: "b" }] }
        : { place: { origin: [0, 0] } }),
    });
    for (const versions of [false, true]) {
      const to = versions ? "v.a.rod" : "v.rod";
      const key = versions ? "a.rod" : "rod";
      const f = run(
        scene([
          rod(versions),
          callouts([{ to, text: "rod", side: "right", at: "left" }], {
            around: versions ? "v.a" : "v",
          }),
        ]),
      );
      assert.deepEqual(errors(f), []);
      assert.equal(labelSides(f).get(`labels.${key}`), "right", to);
      assert.deepEqual(warnings(f, "labels"), [], to);
    }
  });
});

void suite(
  "two sets of Callouts beside each other keep apart (#228's frames)",
  () => {
    // Two organs a little apart, each labeled by its own set, the left
    // one's label to the right of it and the right one's to the left, so
    // both would stand in the gap between them, level with each other.
    const pair = (side: string) =>
      scene([
        { id: "a", use: "Organ", place: { origin: [-3, 0] } },
        { id: "b", use: "Organ", place: { origin: [3, 0] } },
        callouts([{ to: "a.tip", text: "the left organ's tip" }], {}, "la"),
        callouts([{ to: "b.body", text: "the right body", side }], {}, "lb"),
      ]);
    const words = (f: Frame, id: string, key: string) =>
      boxOf(
        marksOf(f, `${id}/${key}/text`).filter((m) => m.glyph !== undefined),
      );

    void test("the later set gives way to the earlier one's labels, and no text overlaps", () => {
      const f = run(pair("left"));
      assert.deepEqual(errors(f), []);
      assert.equal(
        overlapArea(words(f, "la", "tip"), words(f, "lb", "body")),
        0,
        "the two labels clear each other",
      );
      // Nor do they crowd, as the check holds texts of two nodes apart.
      assert.deepEqual(
        f.issues.filter((i) =>
          /overlaps the label|read as one/.test(i.message),
        ),
        [],
      );
      // The earlier set stands where it would alone.
      const alone = run(
        scene([
          { id: "a", use: "Organ", place: { origin: [-3, 0] } },
          { id: "b", use: "Organ", place: { origin: [3, 0] } },
          callouts([{ to: "a.tip", text: "the left organ's tip" }], {}, "la"),
        ]),
      );
      assert.deepEqual(words(f, "la", "tip"), words(alone, "la", "tip"));
    });

    void test("a label given a side keeps it, slid along it clear of the other set's label, with no word", () => {
      const f = run(pair("left"));
      assert.equal(labelSides(f).get("lb.body"), "left");
      assert.deepEqual(warnings(f, "la"), []);
      assert.deepEqual(warnings(f, "lb"), []);
    });

    void test("the layout is the same however often it is drawn", () => {
      const a = run(pair("auto"));
      const b = run(pair("auto"));
      assert.deepEqual(words(a, "lb", "body"), words(b, "lb", "body"));
      assert.equal(
        overlapArea(words(a, "la", "tip"), words(a, "lb", "body")),
        0,
      );
    });
  },
);

void suite("Callouts to parts scattered in many pieces", () => {
  /** The squares of one part: 0.12 wide, every 0.6 up a strip, offset by `dy`. */
  const squares = (dy: number): [number, number][] =>
    Array.from({ length: 10 }, (_, k) => [0.35, -2.8 + dy + k * 0.6]);
  const loops = (at: readonly [number, number][]) =>
    at
      .map(
        ([x, y]) =>
          `M ${x - 0.06} ${y - 0.06} L ${x + 0.06} ${y - 0.06} L ${x + 0.06} ${y + 0.06} L ${x - 0.06} ${y + 0.06} Z`,
      )
      .join(" ");
  /** A strip of tissue, as a villus is: three kinds of cell, interleaved up its length. */
  const Tissue = component({
    props: z.object({}),
    render: () => [
      rect(1, 6, { key: "body", fill: "#355", stroke: null }),
      ...(["a", "b", "c"] as const).map((key, i): Element => ({
        kind: "path",
        key,
        d: loops(squares(i * 0.2)),
        fill: "#cc6",
        stroke: "#000",
      })),
    ],
  });

  void test("their leaders end on pieces of their own parts, spread along the figure, never at one spot", () => {
    const f = evaluateScene(
      scene([
        { id: "t", use: "Tissue" },
        callouts(
          ["a", "b", "c"].map((k) => ({ to: `t.${k}`, text: `cell ${k}` })),
          { open: ["t"] },
        ),
      ]),
      new Map<string, Component>([...LIBRARY, ["Tissue", Tissue]]),
      shaper,
    );
    assert.deepEqual(errors(f), []);
    const starts = ["a", "b", "c"].map((k) => leader(f, k)[0]!);
    for (const [i, k] of ["a", "b", "c"].entries()) {
      const [x, y] = starts[i]!;
      assert.ok(
        squares(i * 0.2).some(
          ([sx, sy]) => Math.abs(x - sx) <= 0.06 && Math.abs(y - sy) <= 0.06,
        ),
        `${k}'s leader ends on one of its own cells: ${x}, ${y}`,
      );
    }
    for (let i = 0; i < 3; i++) {
      for (let j = i + 1; j < 3; j++) {
        const d = Math.hypot(
          starts[i]![0] - starts[j]![0],
          starts[i]![1] - starts[j]![1],
        );
        assert.ok(d > 1, `leaders ${i} and ${j} end ${d} apart`);
      }
    }
  });
});

void suite(
  "Callouts leave the body a part is drawn on by the short way",
  () => {
    /**
     * A long body, as a fish's is: an outline 6 long and 1.6 deep, its
     * back toned darker and a speck on it, all the body's own part; and
     * a gill cover drawn on its flank, right of its middle.
     */
    const Long = component({
      props: z.object({}),
      render: () => [
        group({ key: "body" }, [
          rect(6, 1.6, { key: "shape", fill: "#664", stroke: null }),
          rect(6, 0.5, {
            key: "back",
            at: [0, 0.55],
            fill: "#553",
            stroke: null,
          }),
          circle(0.06, {
            key: "spot",
            at: [-1, -0.2],
            fill: "#a63",
            stroke: null,
          }),
        ]),
        circle(0.25, {
          key: "gill",
          at: [0.8, -0.25],
          fill: "#a88",
          stroke: null,
        }),
      ],
    });
    const library = new Map<string, Component>([...LIBRARY, ["Long", Long]]);
    const draw = (label: Record<string, unknown>) =>
      evaluateScene(
        scene([{ id: "fish", use: "Long" }, callouts([label])]),
        library,
        shaper,
      );
    /** How far a leader runs inside the body's outline, |x| < 3 and |y| < 0.8. */
    const insideBody = (points: readonly Vec[]): number => {
      let n = 0;
      for (let i = 1; i < points.length; i++) {
        const [a, c] = [points[i - 1]!, points[i]!];
        const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        for (let k = 0; k < 200; k++) {
          const x = a[0] + ((c[0] - a[0]) * (k + 0.5)) / 200;
          const y = a[1] + ((c[1] - a[1]) * (k + 0.5)) / 200;
          if (Math.abs(x) < 3 && Math.abs(y) < 0.8) {
            n += len / 200;
          }
        }
      }
      return n;
    };

    void test("a leader from a part on the body crosses the body's own tones on its way out, unwarned", () => {
      // Above, the leader leaves through the toned back, which is the body.
      const f = draw({ to: "fish.gill", text: "gill cover", side: "above" });
      assert.deepEqual(errors(f), []);
      assert.deepEqual(warnings(f, "labels"), []);
      const at = boxOf(marksOf(f, "labels/gill/text"));
      assert.ok(at.y0 > 0.8, `label above the body: ${JSON.stringify(at)}`);
    });

    void test("a side given across the body's length gives way, saying the leader would run through the body", () => {
      // Before, the body held the gill's leader, so it ran the body's
      // whole length to the left unwarned.
      const f = draw({ to: "fish.gill", text: "gill cover", side: "left" });
      const points = leader(f, "gill");
      assert.ok(
        insideBody(points) < 1.2,
        `leader inside the body for ${insideBody(points)}: ${JSON.stringify(points)}`,
      );
      const [w] = warnings(f, "labels");
      assert.match(w ?? "", /not on the left as its "side" asks/);
      assert.match(w ?? "", /run through "fish\.body"/);
    });

    void test("an auto label goes to the side its part is nearest the body's edge, not along the body", () => {
      // The gill lies right of the middle, but 2.2 from the body's front
      // end and 0.55 from its belly: before, its label stood on the right
      // with a leader run along the body.
      const f = draw({ to: "fish.gill", text: "gill cover" });
      assert.deepEqual(warnings(f, "labels"), []);
      const at = boxOf(marksOf(f, "labels/gill/text"));
      assert.ok(
        at.y1 < -0.8 || at.y0 > 0.8,
        `label below or above the body: ${JSON.stringify(at)}`,
      );
      assert.ok(insideBody(leader(f, "gill")) < 1.2);
    });
  },
);

/** Whether a box lies in another. */
function inBox(b: Box, room: Box): boolean {
  return (
    b.x0 >= room.x0 - 1e-6 &&
    b.x1 <= room.x1 + 1e-6 &&
    b.y0 >= room.y0 - 1e-6 &&
    b.y1 <= room.y1 + 1e-6
  );
}

/** The warnings that a label stands off the camera, or under the captions. */
function offCamera(f: Frame): string[] {
  return f.issues
    .map((i) => i.message)
    .filter((m) => /camera's view|captions cover/.test(m));
}

void suite(
  "Callouts keep their labels where the camera shows them (#240)",
  () => {
    const LONG = "the core of the organ, named at some length";

    void test("a camera set closer leaves less room, and the labels stay in it", () => {
      const camera = { center: [0, 0] as Vec, zoom: 2 };
      const f = run({
        ...scene([
          { ...organ, place: { origin: [0, 0] } },
          callouts([{ to: "organ.core", text: LONG }], { around: "organ" }),
        ]),
        camera,
      });
      assert.deepEqual(errors(f), []);
      assert.deepEqual(offCamera(f), []);
      const text = boxOf(marksOf(f, "labels/core/text"));
      const view = viewBox({ ...camera, rotate: 0 });
      assert.ok(
        inBox(text, view),
        `${JSON.stringify(text)} in ${JSON.stringify(view)}`,
      );
    });

    void test("a camera that frames the figure is measured first, and the labels stay in what it shows", () => {
      const f = run({
        ...scene([
          { ...organ, place: { origin: [0, 0] } },
          callouts([{ to: "organ.core", text: LONG }], { around: "organ" }),
        ]),
        camera: { focus: "organ", pad: 2 },
      });
      assert.deepEqual(errors(f), []);
      assert.deepEqual(offCamera(f), []);
      const text = boxOf(marksOf(f, "labels/core/text"));
      assert.ok(
        inBox(text, viewBox(f.view)),
        `${JSON.stringify(text)} in ${JSON.stringify(viewBox(f.view))}`,
      );
    });

    void test("words wider than the room beside the figure wrap to it, on the side given", () => {
      // The organ stands right of the middle: right of it, 3.75 across.
      const at = (text: string) =>
        run(
          scene([
            { ...organ, place: { origin: [3, 0] } },
            callouts([{ to: "organ.tip", text, side: "right" }], {
              around: "organ",
            }),
          ]),
        );
      const one = boxOf(marksOf(at("tip"), "labels/tip/text"));
      const f = at(`${LONG}, and longer still`);
      assert.deepEqual(errors(f), []);
      assert.deepEqual(offCamera(f), []);
      assert.deepEqual(warnings(f, "labels"), []);
      const text = boxOf(marksOf(f, "labels/tip/text"));
      assert.ok(
        text.x0 > 4,
        `the label stands right of the organ, at ${text.x0}`,
      );
      assert.ok(text.x1 < 7.75, `the label ends in the frame, at ${text.x1}`);
      assert.ok(
        text.y1 - text.y0 > 1.5 * (one.y1 - one.y0),
        "the words wrap over lines",
      );
    });
  },
);

void suite(
  "Callouts search past a layout one label's move cannot better (#240)",
  () => {
    const DIR = new URL("../anatomy/figures/", import.meta.url);
    const textOf = (name: string) =>
      fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
    const figure = "uterus_inside";
    const assets: AssetTable = {
      [figure]: {
        version: versionOf(textOf(figure)),
        sources: (
          JSON.parse(textOf(figure)) as { sources: { id: string }[] }
        ).sources.map((s) => s.id),
      },
    };
    const parts = (
      JSON.parse(textOf(figure)) as { parts: { key: string; name: string }[] }
    ).parts;
    const draw = (sides: Record<string, string>) =>
      evaluateScene(
        scene([
          {
            id: "f",
            use: "Anatomy",
            props: { figure, size: 6, at: [0, 0.4] },
          },
          callouts(
            parts.map((p) => ({
              to: `f.${p.key}`,
              text: p.name,
              ...(sides[p.key] === undefined ? {} : { side: sides[p.key] }),
            })),
            { around: "f" },
          ),
        ]),
        LIBRARY,
        shaper,
        { assets },
      );
    const length = (f: Frame) =>
      parts.reduce((sum, p) => {
        const l = leader(f, p.key);
        return (
          sum +
          l
            .slice(1)
            .reduce(
              (s, b, k) => s + Math.hypot(b[0] - l[k]![0], b[1] - l[k]![1]),
              0,
            )
        );
      }, 0);

    void test("the labels of the womb, laid out alone, lead no farther than a hand's sides", () => {
      setAssetLoader((name, version) =>
        name === figure && version === assets[figure]!.version
          ? (JSON.parse(textOf(figure)) as Asset)
          : undefined,
      );
      // The sides each label took before #240; one leader now warns.
      const hand = draw({
        fundus: "left",
        body_of_uterus: "left",
        lower_uterine_segment: "left",
        cervix: "right",
        internal_os: "above",
        external_os: "below",
      });
      // Set one at a time from each label's first clear place, the search
      // held at leaders a third longer than these, every one clear.
      const auto = draw({});
      assert.deepEqual(errors(auto), []);
      assert.deepEqual(warnings(auto, "labels"), []);
      assert.ok(
        length(auto) <= length(hand) + 1e-6,
        `${length(auto).toFixed(2)} long, where a hand's sides run ${length(hand).toFixed(2)}`,
      );
    });
  },
);

void suite(
  "Callouts search past a layout that one label's move or two labels' trade cannot better (#240)",
  () => {
    const DIR = new URL("../anatomy/figures/", import.meta.url);
    const textOf = (name: string) =>
      fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
    const figure = "liver_vessels";
    const assets: AssetTable = {
      [figure]: {
        version: versionOf(textOf(figure)),
        sources: (
          JSON.parse(textOf(figure)) as { sources: { id: string }[] }
        ).sources.map((s) => s.id),
      },
    };
    const parts = (
      JSON.parse(textOf(figure)) as { parts: { key: string; name: string }[] }
    ).parts;

    void test("a label whose leader is warned of wherever it stands takes the way through the fewest parts", () => {
      // A core walled in on every side: three walls deep on its left, the
      // side it lies toward, above it and below, and one on its right.
      const wall = (key: string, w: number, h: number, at: Vec) =>
        rect(w, h, { key, at, fill: "teal", stroke: null });
      const Keep = component({
        props: z.object({}),
        render: () => [
          circle(0.2, { key: "core", at: [-0.2, 0], fill: "#64c" }),
          ...[0.7, 1, 1.3].flatMap((d, i) => [
            wall(`left${i}`, 0.15, 8, [-0.2 - d, 0]),
            wall(`above${i}`, 4, 0.15, [1.3, d]),
            wall(`below${i}`, 4, 0.15, [1.3, -d]),
          ]),
          wall("right", 0.15, 1, [2.6, 0]),
        ],
      });
      const f = evaluateScene(
        {
          name: "keep",
          nodes: [
            { id: "k", use: "Keep" },
            callouts([{ to: "k.core", text: "the core of the keep" }]),
          ],
          params: {},
          camera: {},
        },
        new Map<string, Component>([...LIBRARY, ["Keep", Keep]]),
        shaper,
      );
      assert.equal(labelSides(f).get("labels.core"), "right");
    });

    void test("a label warned of wherever it stands does not go to the far side of a long figure", () => {
      // A body 10 long with the eye near its right end. Toward the tail
      // the leader runs along the body alone; every other way out, it
      // runs through two fins.
      const fin = (key: string, w: number, h: number, at: Vec) =>
        rect(w, h, { key, at, fill: "teal", stroke: null });
      const Fish = component({
        props: z.object({}),
        render: () => [
          rect(10, 0.3, { key: "body", at: [0, 0], fill: "#567" }),
          ...[0.35, 0.65].flatMap((d, i) => [
            fin(`above${i}`, 7, 0.2, [3.5, d]),
            fin(`below${i}`, 7, 0.2, [3.5, -d]),
            fin(`nose${i}`, 0.2, 1.5, [6.8 + d, 0]),
          ]),
          circle(0.1, { key: "eye", at: [4, 0], fill: "#fff" }),
        ],
      });
      const f = evaluateScene(
        {
          name: "fish",
          nodes: [
            { id: "k", use: "Fish" },
            callouts([{ to: "k.eye", text: "the eye of the fish, named" }]),
          ],
          params: {},
          camera: {},
        },
        new Map<string, Component>([...LIBRARY, ["Fish", Fish]]),
        shaper,
      );
      assert.notEqual(labelSides(f).get("labels.eye"), "left");
    });

    void test("the labels of the liver's vessels, laid out alone, mislead nowhere", () => {
      setAssetLoader((name, version) =>
        name === figure && version === assets[figure]!.version
          ? (JSON.parse(textOf(figure)) as Asset)
          : undefined,
      );
      // At story size, as the corpus draws it (notebooks/callouts.md).
      const f = evaluateScene(
        scene([
          {
            id: "f",
            use: "Anatomy",
            props: { figure, size: 6, at: [0, 0.4] },
          },
          callouts(
            parts.map((p) => ({ to: `f.${p.key}`, text: p.name })),
            { around: "f" },
          ),
        ]),
        LIBRARY,
        shaper,
        { assets },
      );
      // Before #240's kicks, the search stopped at a layout three of
      // whose leaders ran through other vessels and one along a vein:
      // no label could move alone, nor two trade sides, to a layout
      // that misled less.
      assert.deepEqual(errors(f), []);
      assert.deepEqual(warnings(f, "labels"), []);
    });
  },
);

void suite(
  "Callouts read an anchor that names a drawn element as that part (#240)",
  () => {
    void test("a label to the mouth keeps its leader off the body the mouth is drawn on", () => {
      const f = run(
        scene([
          { id: "fish", use: "Mouthed", place: { origin: [0, 0] } },
          callouts([{ to: "fish.mouth", text: "mouth", side: "left" }], {
            around: "fish",
          }),
        ]),
      );
      assert.deepEqual(errors(f), []);
      // On the left its leader would run the length of the body, which
      // the check warns of; the label is refused there and says why.
      const text = boxOf(marksOf(f, "labels/mouth/text"));
      assert.ok(text.x0 > 0, `the label stands at x = ${text.x0}`);
      assert.deepEqual(
        warnings(f, "labels").filter((w) => /runs through/.test(w)),
        [],
      );
      assert.match(
        warnings(f, "labels").join("\n"),
        /not on the left as its "side" asks: on the left its leader would run through "fish\.body"/,
      );
    });
  },
);

void suite(
  "Callouts read an anchor that keys no element as the part drawn at it (#242)",
  () => {
    void test("a label to the mouth does not run the length of the body", () => {
      const f = run(
        scene([
          { id: "gator", use: "Snouted", place: { origin: [0, 0] } },
          callouts([{ to: "gator.mouth", text: "mouth", side: "left" }], {
            around: "gator",
          }),
        ]),
      );
      assert.deepEqual(errors(f), []);
      // On the left its leader would run through the body, the head and
      // the lips' own part aside; the label is refused there.
      const text = boxOf(marksOf(f, "labels/mouth/text"));
      assert.ok(text.x0 > 1.5, `the label stands at x = ${text.x0}`);
      assert.match(
        warnings(f, "labels").join("\n"),
        /not on the left as its "side" asks: on the left its leader would run through "gator\.body"/,
      );
    });
  },
);

void suite(
  "Callouts keep a leader's dot off all that shows of its part (#240)",
  () => {
    void test("a bone bare at an arc of its edge keeps the arc in sight", () => {
      const f = run(
        scene([
          { id: "back", use: "Covered", place: { origin: [0, 0] } },
          callouts([{ to: "back.bone", text: "vertebra", side: "right" }], {
            around: "back",
          }),
        ]),
      );
      assert.deepEqual(errors(f), []);
      assert.deepEqual(
        warnings(f, "labels").filter((w) => /cannot be seen/.test(w)),
        [],
      );
      // The dot stands on the bone, clear of the arc that shows.
      const dot = boxOf(marksOf(f, "labels/bone/dot"));
      const [x, y] = [(dot.x0 + dot.x1) / 2, (dot.y0 + dot.y1) / 2];
      assert.ok(
        Math.hypot(x - 0.15, y) > 0.07,
        `the dot stands at ${x.toFixed(3)}, ${y.toFixed(3)}`,
      );
    });

    void test("a part wholly under another is found unseen, its outline closed on its first corner", () => {
      // The outline's last corner doubles its first. Sampled, the way
      // from one to the other has no length, and a sample there had no
      // position, which no cover covers, so the part counted as seen.
      const f = run(
        scene([
          { id: "box", use: "Lidded", place: { origin: [0, 0] } },
          callouts([{ to: "box.bit", text: "bit", side: "right" }], {
            around: "box",
          }),
        ]),
      );
      assert.match(
        warnings(f, "labels").join("\n"),
        /"bit" points at "box\.bit", which cannot be seen: it is hidden under "box"/,
      );
    });

    void test("a part narrower than a dot takes a dot it shows round", () => {
      const f = run(
        scene([
          { id: "foot", use: "Foot", place: { origin: [0, 0] } },
          callouts(
            [
              { to: "foot.toe", text: "toe bone" },
              { to: "foot.bone", text: "foot bone" },
            ],
            { around: "foot" },
          ),
        ]),
      );
      assert.deepEqual(errors(f), []);
      assert.deepEqual(
        warnings(f, "labels").filter((w) => /cannot be seen/.test(w)),
        [],
      );
      // The toe is 0.06 across: its dot's radius is a third of that, or
      // the leader's width where that is more, so it still reads as a dot.
      const r = (key: string) => {
        const b = boxOf(marksOf(f, `labels/${key}/dot`));
        return (b.x1 - b.x0) / 2;
      };
      assert.ok(
        r("toe") <= 0.025 + 1e-3 && r("toe") >= 0.025 - 1e-3,
        `the toe's dot's radius is ${r("toe").toFixed(3)}`,
      );
      // A part wider than the dot keeps it whole.
      assert.ok(
        Math.abs(r("bone") - 0.04) < 1e-3,
        `the bone's dot's radius is ${r("bone").toFixed(3)}`,
      );
    });
  },
);

void suite(
  "Callouts lay out once under a camera that frames them, where the labels fit (#240)",
  () => {
    /** The library with Callouts counting its renders. */
    const counted = () => {
      const n = { renders: 0 };
      const library = new Map(LIBRARY);
      const counting: typeof Callouts = {
        ...Callouts,
        render: (p, ctx) => {
          n.renders++;
          return Callouts.render(p, ctx);
        },
      };
      library.set("Callouts", counting);
      return { n, library };
    };
    const nodes = (text: string): SceneNode[] => [
      { ...organ, place: { origin: [0, 0] } },
      callouts([{ to: "organ.core", text }], { around: "organ" }),
    ];

    void test("a layout that meets the room the camera frames is drawn once", () => {
      const { n, library } = counted();
      const f = evaluateScene(
        { ...scene(nodes("core")), camera: { focus: ["organ", "labels"] } },
        library,
        shaper,
      );
      assert.deepEqual(errors(f), []);
      assert.deepEqual(offCamera(f), []);
      assert.equal(n.renders, 1);
    });

    void test("one the framed view leaves out is laid out again in it", () => {
      const { n, library } = counted();
      const f = evaluateScene(
        {
          ...scene(nodes("the core of the organ, named at some length")),
          camera: { focus: "organ", pad: 2 },
        },
        library,
        shaper,
      );
      assert.deepEqual(errors(f), []);
      assert.deepEqual(offCamera(f), []);
      assert.equal(n.renders, 2);
    });
  },
);

void suite(
  "Callouts' words read on what lies beneath them, in both themes (#240)",
  () => {
    /** A body in its true colors, with a part in its middle to name. */
    const body = (fill: string | readonly string[], trueColor = true) =>
      component({
        props: z.object({}),
        render: () =>
          group({ key: "g", trueColor }, [
            ...(typeof fill === "string" ? [fill] : fill).map((c, i, all) =>
              rect(8 / all.length, 5, {
                key: `body${i}`,
                at: [-4 + (8 / all.length) * (i + 0.5), 0],
                fill: c,
                stroke: null,
              }),
            ),
            circle(0.3, { key: "part", at: [0, 0], fill: "#4a7" }),
          ]),
      });
    const drawn = (
      Body: Component,
      label: Record<string, unknown> = {},
      props: Record<string, unknown> = {},
    ) => {
      const f = evaluateScene(
        {
          name: "body",
          nodes: [
            { id: "b", use: "Body" },
            callouts(
              [{ to: "b.part", text: "part", side: "inside", ...label }],
              props,
            ),
          ],
          params: {},
          camera: {},
        },
        new Map<string, Component>([...LIBRARY, ["Body", Body]]),
        shaper,
      );
      assert.deepEqual(errors(f), []);
      const letters = f.marks.filter(
        (m) => m.node === "labels" && m.glyph !== undefined,
      );
      assert.ok(letters.length > 0);
      return {
        halo: f.marks.some((m) => m.node === "labels" && m.halo === true),
        letter: letters.find((m) => m.halo !== true)!,
      };
    };
    /** The contrast of a letter with a body in its true color, in each theme. */
    const reads = (m: Mark, fill: string) =>
      [(c: RGBA) => c, m.trueColor === true ? (c: RGBA) => c : onLight].map(
        (look) => contrast(look(m.fill!), parseColor(fill)),
      );

    for (const [name, fill] of [
      ["a pale body, as a nautilus's shell, in the dark theme", "#efe4cf"],
      ["a dark body, as a black spider's, in the light theme", "#2b2624"],
    ] as const) {
      void test(`on ${name}`, () => {
        const { letter, halo } = drawn(body(fill));
        assert.equal(halo, false);
        for (const ratio of reads(letter, fill)) {
          assert.ok(ratio >= 4.5, `the contrast is ${ratio.toFixed(1)}`);
        }
      });
    }

    void test("over a striped wall behind the figure, where no one ink reads, ringed with a halo", () => {
      const stripes = Array.from({ length: 40 }, (_, i) =>
        i % 2 === 0 ? "#efe4cf" : "#2b2624",
      );
      const f = evaluateScene(
        {
          name: "wall",
          nodes: [
            { id: "wall", use: "Body" },
            { ...organ, place: { origin: [0, 0] } },
            callouts([{ to: "organ.core", text: "the core", side: "left" }], {
              around: "organ",
            }),
          ],
          params: {},
          camera: {},
        },
        new Map<string, Component>([...LIBRARY, ["Body", body(stripes)]]),
        shaper,
      );
      assert.deepEqual(errors(f), []);
      assert.ok(f.marks.some((m) => m.node === "labels" && m.halo === true));
    });

    void test("a color the author chose is kept, with a halo where it would not read", () => {
      const pale = drawn(body("#efe4cf"), { color: "white" });
      assert.deepEqual(pale.letter.fill, parseColor("white"));
      assert.equal(pale.halo, true);
      assert.equal(
        drawn(body("#2b2624", false), { color: "white" }).halo,
        false,
      );
    });

    void test("the theme's own ink is kept where it reads", () => {
      const { letter, halo } = drawn(body("#2b2624", false));
      assert.deepEqual(letter.fill, INK);
      assert.notEqual(letter.trueColor, true);
      assert.equal(halo, false);
    });
  },
);

void suite(
  "Callouts end a leader where its part shows, not on a part drawn over it (#242)",
  () => {
    /**
     * A limb with an arm drawn over its middle, as a crab's claw lies
     * over its first walking leg in profile: the limb shows only at
     * either end, its left end the longer.
     */
    const Crossed = component({
      props: z.object({ x: z.number().default(0.25) }),
      render: (p) => [
        rect(3, 0.2, { key: "leg", fill: "#58a", stroke: null }),
        rect(1.5, 0.8, {
          key: "arm",
          at: [p.x, 0],
          fill: "#36c",
          stroke: null,
        }),
      ],
    });
    const lib = new Map<string, Component>([...LIBRARY, ["Crossed", Crossed]]);
    const limb: SceneNode = {
      id: "limb",
      use: "Crossed",
      props: { x: { $: "x" } },
      place: { origin: [0, 0] },
    };
    const draw = (
      label: Record<string, unknown>,
      params: Record<string, number> = {},
    ) =>
      evaluateScene(
        {
          ...scene([
            limb,
            callouts([{ to: "limb.leg", text: "leg", ...label }], {
              around: "limb",
            }),
          ]),
          params: { x: { value: 0.25, min: -2, max: 3 } },
        },
        lib,
        shaper,
        { params },
      );

    /** The key of the topmost fill of a node drawn at a point, if any. */
    const drawnAt = (f: Frame, node: string, [x, y]: Vec) =>
      f.marks.findLast(
        (m) =>
          m.node === node &&
          m.fill !== null &&
          markLines(m).reduce((odd, r) => {
            for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
              const [xi, yi, xj, yj] = [r[i]!, r[i + 1]!, r[j]!, r[j + 1]!];
              if (
                yi > y !== yj > y &&
                x < ((xj - xi) * (y - yi)) / (yj - yi) + xi
              ) {
                odd = !odd;
              }
            }
            return odd;
          }, false),
      )?.key;

    void test("a leader whose way out lies under another part ends where its part shows", () => {
      // Above, the way out of the leg from its middle meets the leg's
      // edge under the arm. Before, the dot stood there, on the arm,
      // and nothing warned: the arm held the leader's start, and was
      // forgiven as the body the leg is drawn on.
      const f = draw({ side: "above" });
      assert.deepEqual(errors(f), []);
      const start = leader(f, "leg")[0]!;
      assert.equal(drawnAt(f, "limb", start), "limb/leg", start.join(", "));
      assert.deepEqual(
        warnings(f, "labels").filter((w) => /ends on/.test(w)),
        [],
      );
    });

    void test("a label whose way out shows keeps it", () => {
      // On the right the way out meets the leg's right end, which shows:
      // the dot stands where it always has, 0.15 in from the end.
      const f = draw({ side: "right" });
      const [x, y] = leader(f, "leg")[0]!;
      assert.ok(Math.abs(x - 1.275) < 1e-9 && Math.abs(y) < 1e-9, `${x}, ${y}`);
    });

    void test('an end set by "at" under another part is kept, and warned of, naming the part over it and the prop', () => {
      const f = draw({ side: "above", at: "center" });
      const [x, y] = leader(f, "leg")[0]!;
      assert.ok(Math.hypot(x, y) < 1e-9, `${x}, ${y}`);
      const on = f.issues.filter(
        (i) => i.node === "labels" && /ends on/.test(i.message),
      );
      assert.equal(on.length, 1, formatIssue(on[0]!));
      assert.equal(on[0]!.prop, "labels[0].at");
      assert.match(
        on[0]!.message,
        /the leader of its label "leg" ends on "limb\.arm", which is drawn over "limb\.leg" there, so it names that part instead; set its "at" to a point of "limb\.leg" that shows/,
      );
    });

    void test("an anchor under another part is kept as named, and not warned of", () => {
      // An anchor is the point its node names for itself, as an eye's
      // middle lies under its pupil; a mark keyed by the same name, the
      // eye's white, does not make it a part to move off.
      const Eye = component({
        props: z.object({}),
        render: () => [
          circle(0.5, { key: "eye", fill: "#eee", stroke: null }),
          circle(0.3, { key: "pupil", fill: "#222", stroke: null }),
        ],
        anchors: () => ({ eye: [0, 0] }),
      });
      const f = evaluateScene(
        scene([
          { id: "head", use: "Eye", place: { origin: [0, 0] } },
          callouts([{ to: "head.eye", text: "eye" }], { around: "head" }),
        ]),
        new Map<string, Component>([...LIBRARY, ["Eye", Eye]]),
        shaper,
      );
      assert.deepEqual(errors(f), []);
      const [x, y] = leader(f, "eye")[0]!;
      assert.ok(Math.hypot(x, y) < 1e-9, `${x}, ${y}`);
      assert.deepEqual(
        warnings(f, "labels").filter((w) => /ends on/.test(w)),
        [],
      );
    });

    void test("a part wholly under another is warned of as unseen, as before, and not as ended on", () => {
      const f = draw({ side: "above" }, { x: 0 });
      // The arm, 1.5 wide, no longer covers the leg, 3 wide: move the
      // arm over all of it by drawing a wider one.
      assert.ok(f.issues.every((i) => !/ends on/.test(i.message)));
      const Covered = component({
        props: z.object({}),
        render: () => [
          rect(1, 0.2, { key: "leg", fill: "#58a", stroke: null }),
          rect(1.5, 0.8, { key: "arm", fill: "#36c", stroke: null }),
        ],
      });
      const g = evaluateScene(
        scene([
          { id: "limb", use: "Covered", place: { origin: [0, 0] } },
          callouts([{ to: "limb.leg", text: "leg" }], { around: "limb" }),
        ]),
        new Map<string, Component>([...LIBRARY, ["Covered", Covered]]),
        shaper,
      );
      const said = warnings(g, "labels").join("\n");
      assert.match(said, /"leg" points at "limb\.leg", which cannot be seen/);
      assert.doesNotMatch(said, /ends on/);
    });

    void test("the end is found with the layout at rest, and holds as what lies over the part moves", () => {
      // An animate slides the arm off the leg. Where it sets out, the
      // arm lies over the leg's middle and the leader ends on the leg's
      // left end; where it lands, the leg shows whole and the leader
      // leaves it from its middle as ever. On the way the end is one of
      // those two, never chosen afresh as the arm uncovers the middle.
      const travel = { x: [0.25, 2.5] as [number, number] };
      const from = leader(draw({ side: "above" }, { x: 0.25 }), "leg")[0]!;
      const to = leader(draw({ side: "above" }, { x: 2.5 }), "leg")[0]!;
      assert.ok(from[0] < -0.5, from.join(", "));
      assert.ok(Math.abs(to[0]) < 1e-9, to.join(", "));
      for (const x of [0.5, 0.9, 1.2, 1.6, 2, 2.3]) {
        const f = evaluateScene(
          {
            ...scene([
              limb,
              callouts([{ to: "limb.leg", text: "leg", side: "above" }], {
                around: "limb",
              }),
            ]),
            params: { x: { value: 0.25, min: -2, max: 3 } },
          },
          lib,
          shaper,
          { params: { x }, travel },
        );
        const start = leader(f, "leg")[0]!;
        if ((x - 0.25) / 2.25 < 0.5) {
          assert.deepEqual(start, from, `at ${x}`);
        } else {
          // Out of the middle toward the label, which travels on.
          assert.ok(
            Math.abs(start[1] - to[1]) < 1e-9 && Math.abs(start[0]) < 0.1,
            `at ${x}: ${start.join(", ")}`,
          );
        }
      }
    });

    void test("the blue crab's first walking leg, in profile, is named where it shows", () => {
      const DIR = new URL("../rigs/species/", import.meta.url);
      const name = "blue_crab";
      const text = fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
      const assets: AssetTable = {
        [name]: {
          version: versionOf(text),
          sources: (
            JSON.parse(text) as { sources: { id: string }[] }
          ).sources.map((s) => s.id),
        },
      };
      setAssetLoader((n, version) =>
        n === name && version === assets[name]!.version
          ? (JSON.parse(text) as Asset)
          : undefined,
      );
      for (const side of ["auto", "right", "above"]) {
        const f = evaluateScene(
          scene([
            {
              id: "f",
              use: "Crustacean",
              props: { asset: name, facing: "right" },
              place: [{ center: [0, 0.4] }, { width: 6 }],
            },
            callouts([{ to: "f.leg1", text: "first walking leg", side }], {
              around: "f",
            }),
          ]),
          LIBRARY,
          shaper,
          { assets },
        );
        assert.deepEqual(errors(f), []);
        const start = leader(f, "leg1")[0]!;
        // Before, auto and right ended on the claw's palm, above it.
        assert.match(drawnAt(f, "f", start) ?? "", /\/leg1\//, side);
        assert.deepEqual(
          warnings(f, "labels").filter((w) => /ends on/.test(w)),
          [],
          side,
        );
      }
    });

    void test("a part drawn as a line, its end under another part, is named where the line shows", () => {
      // Only a part's fills were asked about, so a line was never known
      // to be covered: a cell's filaments were named on a mitochondrion.
      const Thread = component({
        props: z.object({}),
        render: () => [
          line([-1, 0], [1, 0], { key: "thread", color: "#e84", width: 0.03 }),
          rect(0.8, 0.8, {
            key: "plate",
            at: [0.8, 0],
            fill: "#48c",
            stroke: null,
          }),
        ],
      });
      const f = evaluateScene(
        scene([
          { id: "f", use: "Thread", place: { origin: [0, 0] } },
          callouts([{ to: "f.thread", text: "thread", side: "right" }], {
            around: "f",
          }),
        ]),
        new Map<string, Component>([...LIBRARY, ["Thread", Thread]]),
        shaper,
      );
      assert.deepEqual(errors(f), []);
      const [x, y] = leader(f, "thread")[0]!;
      assert.ok(x < 0.4 && Math.abs(y) < 0.02, `${x}, ${y}`);
    });

    void test("a dot stands on its part, off a tip that would hang it over another, and where it stood is kept", () => {
      // A star of lines on a body: at a ray's tip most of the dot lies on
      // the body, and reads as on that. Over open ground the tip is kept,
      // and so is an edge with a neighbor's fine outline along it.
      const Star = component({
        props: z.object({ bare: z.boolean().default(false) }),
        render: (p) => [
          ...(p.bare
            ? []
            : [rect(4, 2, { key: "body", fill: "#335", stroke: null })]),
          group({ key: "star" }, [
            line([0, -0.4], [0, 0.4], { color: "#e84", width: 0.02 }),
            // Its way out to the right crosses this just short of its tip.
            line([0, -0.4], [0.49, 0.012], { color: "#e84", width: 0.02 }),
          ]),
        ],
      });
      const Edged = component({
        props: z.object({ lined: z.boolean().default(true) }),
        render: (p) => [
          rect(1, 1, { key: "leaf", fill: "#4a6", stroke: null }),
          ...(p.lined
            ? [
                line([0.5, -0.5], [0.5, 0.5], {
                  key: "rim",
                  color: "#132",
                  width: 0.015,
                }),
              ]
            : []),
        ],
      });
      const start = (
        use: string,
        part: string,
        props: Record<string, unknown>,
      ): Vec => {
        const f = evaluateScene(
          scene([
            { id: "f", use, props, place: { origin: [0, 0] } },
            callouts([{ to: `f.${part}`, text: part, side: "right" }], {
              around: "f",
            }),
          ]),
          new Map<string, Component>([
            ...LIBRARY,
            ["Star", Star],
            ["Edged", Edged],
          ]),
          shaper,
        );
        assert.deepEqual(errors(f), []);
        return leader(f, part)[0]!;
      };
      const tip = (at: Vec): number => Math.hypot(at[0] - 0.49, at[1] - 0.012);
      const on = start("Star", "star", {});
      assert.ok(tip(on) > 0.05, `the dot hangs off the tip: ${on.join(", ")}`);
      const bare = start("Star", "star", { bare: true });
      assert.ok(tip(bare) < 0.03, `the tip is kept: ${bare.join(", ")}`);
      assert.deepEqual(
        start("Edged", "leaf", {}),
        start("Edged", "leaf", { lined: false }),
      );
    });

    void test("the search ends no worse than the layout it found before seeing what lies over each part", () => {
      // The red swamp crayfish with every part it draws at rest labeled.
      // Searched afresh with the legs' ends moved off the carapace, the
      // search ended at a layout the check warned of 10 times, where
      // before #242 it drew 5 and hid a leader ending on another part. It
      // starts from that layout now, which reaches 6 and hides none. A
      // part drawn only in a state, the old shell of a molt, is left out:
      // naming it at rest is an author's mistake, and is refused.
      const DIR = new URL("../rigs/species/", import.meta.url);
      const name = "red_swamp_crayfish";
      const text = fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");
      const asset = JSON.parse(text) as Asset & {
        parts: { key: string; name: string }[];
      };
      const assets: AssetTable = {
        [name]: {
          version: versionOf(text),
          sources: (
            JSON.parse(text) as { sources: { id: string }[] }
          ).sources.map((s) => s.id),
        },
      };
      setAssetLoader((n, version) =>
        n === name && version === assets[name]!.version ? asset : undefined,
      );
      const crayfish: SceneNode = {
        id: "f",
        use: "Crustacean",
        props: { asset: name },
        place: [{ center: [0, 0.4] }, { width: 6 }],
      };
      const atRest = new Set(
        evaluateScene(scene([crayfish]), LIBRARY, shaper, {
          assets,
        }).marks.flatMap((m) => m.key.split("/").slice(1)),
      );
      const shown = asset.parts.filter((p) => atRest.has(p.key));
      assert.deepEqual(
        asset.parts.filter((p) => !atRest.has(p.key)).map((p) => p.key),
        ["oldShell"],
      );
      const f = evaluateScene(
        scene([
          crayfish,
          callouts(
            shown.map((p) => ({ to: `f.${p.key}`, text: p.name })),
            { around: "f" },
          ),
        ]),
        LIBRARY,
        shaper,
        { assets },
      );
      assert.deepEqual(errors(f), []);
      const said = warnings(f, "labels");
      assert.ok(said.length <= 6, said.join("\n"));
      assert.deepEqual(
        said.filter((w) => /ends on/.test(w)),
        [],
      );
    });

    void test("a dot over a speck of its part, the rest of it on another, moves to where the part is seen", () => {
      // The elephant's far foot, a toenail's corner of it showing past the
      // near one: its label ended there, and read as the near foot's.
      const name = "african_bush_elephant";
      const text = fs.readFileSync(
        new URL(`../rigs/species/${name}.json`, import.meta.url),
        "utf8",
      );
      const asset = JSON.parse(text) as Asset;
      const version = versionOf(text);
      setAssetLoader((n, v) =>
        n === name && v === version ? asset : undefined,
      );
      const f = evaluateScene(
        scene([
          {
            id: "f",
            use: "Quadruped",
            props: { asset: name },
            place: [{ center: [0, 0.4] }, { width: 6 }],
          },
          callouts(
            asset.parts
              // The tongue shows only in an open mouth.
              .filter((p) => p.offered !== false && p.key !== "tongue")
              .map((p) => ({ to: `f.${p.key}`, text: p.name })),
            { around: "f" },
          ),
        ]),
        LIBRARY,
        shaper,
        {
          assets: {
            [name]: { version, sources: asset.sources.map((s) => s.id) },
          },
        },
      );
      assert.deepEqual(errors(f), []);
      const far = f.marks.find((m) => m.key.endsWith("legFrontFar/leader"))!;
      const [x, y] = [markLines(far)[0]![0]!, markLines(far)[0]![1]!];
      const drawn = f.marks.filter((m) => m.node === "f");
      const inks = drawn.map((m) => asInk(m, markBox(m)));
      const r = far.width * LEAST_DOT;
      const round = ROUND.map(
        ([dx, dy]) =>
          drawn[inks.findLastIndex((m) => hidesAt(m, x + r * dx, y + r * dy))]
            ?.key ?? "",
      );
      assert.ok(
        round.some((k) => k.includes("legFrontFar")),
        round.join(", "),
      );
    });

    void test("a leader runs through no other label's words, though the search spends its work first", () => {
      // The throat cut open, "Larynx's membranes and ligaments" drawn
      // through "Hard palate and upper jaw"; and the plant cell's 30
      // labels, "chromatin" through "nucleolus".
      for (const [dir, name, use] of [
        ["../anatomy/figures", "throat_inside", "Anatomy"],
        ["../rigs/species", "plant_cell", "Cell"],
      ] as const) {
        const text = fs.readFileSync(
          new URL(`${dir}/${name}.json`, import.meta.url),
          "utf8",
        );
        const asset = JSON.parse(text) as Asset;
        const version = versionOf(text);
        setAssetLoader((n, v) =>
          n === name && v === version ? asset : undefined,
        );
        const assets = {
          [name]: { version, sources: asset.sources.map((s) => s.id) },
        };
        const figure: SceneNode =
          use === "Anatomy"
            ? { id: "f", use, props: { figure: name, size: 6, at: [0, 0.4] } }
            : {
                id: "f",
                use,
                props: { asset: name },
                place: [{ center: [0, 0.4] }, { width: 6 }],
              };
        // At rest, where a cell full of water has no gap inside its wall.
        const parts = asset.parts.filter(
          (p) =>
            p.offered !== false &&
            !(use === "Cell" && ["gap", "threads"].includes(p.key)),
        );
        if (use === "Cell") {
          assert.equal(parts.length, 30);
        }
        const f = evaluateScene(
          scene([
            figure,
            callouts(
              parts.map((p) => ({ to: `f.${p.key}`, text: p.name })),
              { around: "f" },
            ),
          ]),
          LIBRARY,
          shaper,
          { assets },
        );
        assert.deepEqual(errors(f), [], name);
        assert.deepEqual(
          warnings(f, "labels").filter((w) =>
            /runs through its own text/.test(w),
          ),
          [],
          name,
        );
      }
    });
  },
);

void suite(
  "Callouts weigh a layout by what the check says of it (#240)",
  () => {
    const DIR = new URL("../rigs/species/", import.meta.url);
    const FIGURES = new URL("../anatomy/figures/", import.meta.url);

    /**
     * A species with every part it draws labeled, or an anatomy figure
     * (`use` "Anatomy") with 16 of its parts spread evenly over the list,
     * at story size as the corpus draws it (6 wide, or 7 tall), and what
     * the search held its layout to cost.
     */
    const weighed = (
      name: string,
      use: string,
      props: Record<string, unknown> = {},
      labels: Record<string, unknown> = {},
    ) => {
      const anatomy = use === "Anatomy";
      const text = fs.readFileSync(
        new URL(`${name}.json`, anatomy ? FIGURES : DIR),
        "utf8",
      );
      const asset = JSON.parse(text) as Asset;
      const version = versionOf(text);
      setAssetLoader((n, v) =>
        n === name && v === version ? asset : undefined,
      );
      const assets = {
        [name]: { version, sources: asset.sources.map((s) => s.id) },
      };
      const figure = (width: number): SceneNode =>
        anatomy
          ? { id: "f", use, props: { figure: name, size: width, at: [0, 0.4] } }
          : {
              id: "f",
              use,
              props: { asset: name, ...props },
              place: [{ center: [0, 0.4] }, { width }],
            };
      const b = evaluateScene(scene([figure(6)]), LIBRARY, shaper, {
        assets,
      }).nodes.get("f")!.box;
      const width = b.y1 - b.y0 > 7 ? (6 * 7) / (b.y1 - b.y0) : 6;
      const draw = (
        parts: readonly { key: string; name: string }[],
        as: string,
      ) =>
        evaluateScene(
          {
            ...scene([
              figure(width),
              callouts(
                parts.map((p) => ({ to: `f.${p.key}`, text: p.name })),
                { around: "f", ...labels },
              ),
            ]),
            name: as,
          },
          LIBRARY,
          shaper,
          { assets },
        );
      // As the corpus does, the parts not drawn in this pose left out,
      // each drawn under a scene of its own, as a scene drawn again under
      // its name keeps the layout found before.
      const all = asset.parts.filter((p) => p.offered !== false);
      const offered =
        anatomy && all.length > 16
          ? Array.from(
              { length: 16 },
              (_, i) => all[Math.round((i * (all.length - 1)) / 15)]!,
            )
          : all;
      let parts = offered;
      for (let k = 0; k < offered.length; k++) {
        const missing = errors(draw(parts, `${name} parts ${k}`)).flatMap(
          (e) =>
            /names "f\.([^"]+)", but "f(?:" has no part|\.[^"]+" is not drawn now)/.exec(
              e,
            )?.[1] ?? [],
        );
        if (missing.length === 0) {
          break;
        }
        parts = parts.filter((p) => !missing.includes(p.key));
      }
      const costs: number[] = [];
      const starts: [readonly number[], number][] = [];
      hearCosts(
        (cost) => costs.push(cost),
        (each, returned) => starts.push([each, returned]),
      );
      const took: Numbering[] = [];
      hearNumbering((n) => took.push(n));
      try {
        const f = draw(parts, name);
        assert.deepEqual(errors(f), [], name);
        return {
          f,
          costs,
          starts,
          took,
          warned: warnings(f, "labels"),
          numbered: f.marks.filter((m) => m.key.endsWith("/badge")).length,
          led: f.marks.filter((m) => m.key.endsWith("/leader")).length,
          leaders: new Set(
            f.marks
              .filter((m) => m.key.endsWith("/leader"))
              .map((m) => m.key.split("/")[1]!),
          ),
          /** How many warnings each label's leader draws, two that cross being of both. */
          by: warnings(f, "labels")
            .flatMap(
              (w) =>
                /the leaders? of its labels? "([^"]+)"(?: and "([^"]+)" cross)?/
                  .exec(w)
                  ?.slice(1) ?? [],
            )
            .filter((k) => k !== undefined)
            .reduce(
              (m, k) => m.set(k, (m.get(k) ?? 0) + 1),
              new Map<string, number>(),
            ),
        };
      } finally {
        hearCosts(undefined);
        hearNumbering(undefined);
      }
    };

    void test("what the search holds a layout to cost is how many warnings the check gives it", () => {
      // The bull kelp's "sori" ran through the water and along the
      // blades, both parts of its "plant": counted by that group, the
      // search held it to one warning where the check gives two, and
      // took a place no better than the one it left, at a warning more.
      // The rabies virus's "nucleoprotein" ran through the spikes and the
      // matrix and along the RNA, all parts of its "virion": the search
      // held its layout to three warnings where the check gave four.
      for (const [name, use, warned] of [
        ["bull_kelp", "Plant", 2],
        ["rabies_virus", "Virus", 3],
      ] as const) {
        const got = weighed(name, use);
        // A part none of which shows is warned of whatever the layout,
        // and counted so, though no layout is searched for to escape it.
        const counted = got.warned.filter((w) => !/cannot be seen/.test(w));
        assert.equal(counted.length, warned, `${name}: ${counted.join("\n")}`);
        assert.deepEqual(got.costs, [got.warned.length], name);
      }
    });

    void test("the search's cost is the check's count where they once differed", () => {
      // Each of these differed in the sample of the corpus: in how a part
      // is named (the germ cell, the bay scallop, the pearl oyster, the
      // plant cell, the common wheat), whether a shape holds a leader's
      // start (the shoulder, the striped skunk), what the labels' dots
      // hide (the lugworm, the medicinal leech), or a leader through a
      // scale bar's words (the blood clot, the skin's layers). The
      // crocodile's in a leader the length of its body, from an anchor.
      for (const [name, use, props] of [
        ["germ_cell", "Cell", {}],
        ["bay_scallop", "Bivalve", {}],
        ["pearl_oyster", "Bivalve", {}],
        ["plant_cell", "Cell", {}],
        ["common_wheat", "Plant", {}],
        ["shoulder_muscles", "Anatomy", {}],
        ["striped_skunk", "Quadruped", { mood: "afraid" }],
        ["lugworm", "Annelid", {}],
        ["medicinal_leech", "Annelid", {}],
        ["blood_clot", "Clot", {}],
        ["skin_layers", "Skin", {}],
        ["saltwater_crocodile", "Reptile", {}],
      ] as const) {
        const got = weighed(name, use, props);
        assert.deepEqual(
          got.costs,
          [got.warned.length],
          `${name}: ${got.warned.join("\n")}`,
        );
      }
    });

    void test("a search ends at no more cost than any of its starts, searched", () => {
      // The frightened beaver and hedgehog, searched only from the sides
      // chosen one label at a time, ended at 3 warnings and 1, with
      // "muzzle" named from beyond the beaver's tail and the hedgehog's
      // legs' leaders crossed under its belly.
      for (const [name, most] of [
        ["north_american_beaver", 1],
        ["european_hedgehog", 0],
      ] as const) {
        const got = weighed(name, "Quadruped", { mood: "afraid" });
        assert.ok(got.starts.length > 0, name);
        for (const [each, returned] of got.starts) {
          assert.ok(
            each.every((c) => returned <= c),
            `${name}: ${returned} from starts ${each.join(", ")}`,
          );
        }
        const counted = got.warned.filter((w) => !/cannot be seen/.test(w));
        assert.ok(counted.length <= most, `${name}: ${counted.join("\n")}`);
        assert.deepEqual(got.costs, [got.warned.length], name);
      }
    });

    void test("labels numbered cost as the check counts them, and only where the figure misleads less for it", () => {
      // Figures the layout numbers some of: ligaments and organs behind
      // bones, muscles behind the shoulder, a lone number on a jaguar that
      // clears two warnings. In the back's muscles one number is given up
      // for a leader it would worsen.
      for (const [name, use] of [
        ["ankle_ligaments", "Anatomy"],
        ["female_reproductive", "Anatomy"],
        ["shoulder_muscles_back", "Anatomy"],
        ["jaguar", "Quadruped"],
        ["thorax", "Anatomy"],
        ["back_muscles", "Anatomy"],
      ] as const) {
        const led = weighed(name, use);
        const got = weighed(name, use, {}, { numbered: "auto" });
        assert.equal(led.numbered, 0, name);
        // Numbers are tried within half the work the leaders took, which
        // is counted, so every computer reaches the same layout.
        assert.deepEqual(led.took, [], name);
        assert.equal(got.took.length, 1, name);
        for (const { leaders, numbers } of got.took) {
          assert.ok(
            numbers > 0 && numbers <= leaders / 2,
            `${name}: ${numbers} for numbers, ${leaders} for leaders`,
          );
        }
        assert.ok(got.numbered > 0 && got.led > 0, `${name} is mixed`);
        assert.deepEqual(got.costs, [got.warned.length], name);
        assert.ok(
          got.warned.length + 1 < led.warned.length,
          `${name}: ${got.warned.length} from ${led.warned.length}`,
        );
        // Not at the cost of a label left its leader: the thorax once
        // sent its left third rib's across the breastbone, to make room
        // for the legend.
        for (const [key, n] of got.by) {
          assert.ok(
            !got.leaders.has(key) || n <= (led.by.get(key) ?? 0),
            `${name}: ${key} draws ${n} from ${led.by.get(key) ?? 0}`,
          );
        }
      }
    });

    void test("a badge stands clear of the cord its part's nerves meet at", () => {
      // The nerves of the arm and those between the ribs were numbered on
      // the spinal cord, where all of them meet, though the check passed
      // them there.
      const { f } = weighed(
        "nervous_system",
        "Anatomy",
        {},
        { numbered: "auto" },
      );
      const badges = ["brachial_plexus", "intercostal_nerves"].map((k) => ({
        k,
        marks: f.marks.filter((m) => m.key.endsWith(`${k}/badge`)),
      }));
      assert.ok(badges.some(({ marks }) => marks.length > 0));
      const cord = boxOf(marksOf(f, "f/spinal_cord"));
      for (const { k, marks } of badges) {
        const b = boxOf(marks);
        assert.ok(
          marks.length === 0 || b.x0 > cord.x1 || b.x1 < cord.x0,
          `${k}'s at ${JSON.stringify(b)}, the cord ${JSON.stringify(cord)}`,
        );
      }
    });

    void test("a figure its leaders name without a warning, or with one, is left to them", () => {
      // Alone, one of these nerves has no place that runs clear; among
      // the others it finds one, so there is nothing to number it for.
      const got = weighed(
        "intercostal_nerves",
        "Anatomy",
        {},
        { numbered: "auto" },
      );
      assert.deepEqual(got.warned, []);
      assert.equal(got.numbered, 0);
      // One warning isn't worth a legend: a number on the bear's neck
      // would clear it, and isn't tried.
      const bear = weighed("brown_bear", "Quadruped", {}, { numbered: "auto" });
      assert.equal(bear.warned.length, 1);
      assert.equal(bear.numbered, 0);
      assert.deepEqual(bear.took, []);
    });

    void test("two labels move at once where one move at a time is stuck", () => {
      // Moving one label at a time left the fiddler crab at 4 warnings
      // and the pearl oyster at 7: each misleading label's clear places
      // were taken by a label that had to move with it (`unblock`).
      // A leader that takes the long way is warned of apart, and the
      // search does not weigh it: the oyster's left valve has one.
      for (const [name, use, most, far] of [
        ["atlantic_sand_fiddler_crab", "Crustacean", 3, 0],
        ["pearl_oyster", "Bivalve", 6, 1],
      ] as const) {
        const got = weighed(name, use);
        const long = got.warned.filter((w) =>
          w.includes("of other parts of the drawing to"),
        );
        assert.equal(long.length, far, `${name}: ${long.join("\n")}`);
        assert.ok(
          got.warned.length - long.length <= most,
          `${name}: ${got.warned.join("\n")}`,
        );
        assert.deepEqual(got.costs, [got.warned.length], name);
      }
    });
  },
);
