import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { applyChange } from "../src/beat.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { ParamDef, Scene, SceneNode, Version } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle, rect } from "../src/std.ts";

/**
 * Versions: one node drawn side by side under different params, as a
 * counterfactual, each version keyed under its own name.
 */

const shaper = await testShaper();

const PARAMS: Record<string, ParamDef> = {
  heat: { value: 0.5, min: 0, max: 1 },
  t: { value: 0, min: 0, max: 1 },
  doubled: { $: "2 * heat" },
};

/** A dot whose height reads heat and whose width reads t. */
function dot(versions: readonly Version[], props = {}): SceneNode {
  return {
    id: "pan",
    use: "Dot",
    props: { at: { $: "[t, heat]" }, ...props },
    versions,
  };
}

const LOW_HIGH: readonly Version[] = [
  { name: "low", label: "low heat", params: { heat: 0.1 } },
  { name: "high", label: "high heat", params: { heat: 0.9 } },
];

function run(
  nodes: SceneNode[],
  params: Record<string, number | boolean> = {},
): Frame {
  const scene: Scene = { name: "test", nodes, params: PARAMS, camera: {} };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper, { params });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

/** The dot's disc in a version: its center in scene space. */
function disc(f: Frame, version: string): [number, number] {
  const m = f.marks.find(
    (x: Mark) => x.key.startsWith(`pan/${version}/`) && x.glyph === undefined,
  );
  assert.ok(
    m !== undefined,
    `no disc in ${version}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  const b = markBox(m);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

void suite("versions", () => {
  void test("draws the node once per version, each under its own params and key", () => {
    const f = run([dot(LOW_HIGH)]);
    assert.deepEqual(errors(f), []);
    const [lx, ly] = disc(f, "low");
    const [hx, hy] = disc(f, "high");
    assert.ok(Math.abs(hy - ly - 0.8) < 1e-6, "heat 0.9 against 0.1");
    assert.ok(hx > lx + 0.5, "side by side, low on the left");
    // Each is a part of the node, for focus, pulse and connectors.
    const info = f.nodes.get("pan")!;
    assert.ok(info.parts.low !== undefined && info.parts.high !== undefined);
    assert.ok(info.parts.low.x1 < info.parts.high.x0);
    // And each carries its label, keyed under it.
    const labels = f.marks.filter((m) => m.key.includes("/versionLabel/"));
    assert.ok(labels.some((m) => m.key.startsWith("pan/low/")));
    assert.ok(labels.some((m) => m.key.startsWith("pan/high/")));
  });

  void test("stand at equal steps from the component's own origin, so their drawings line up", () => {
    const at = (heat: number) => {
      const f = run([dot(LOW_HIGH)], { heat });
      return [disc(f, "low")[0], disc(f, "high")[0]];
    };
    // The params a version does not set move both alike: t moves both
    // dots right by the same amount.
    const [l0, h0] = at(0.5);
    const f = run([dot(LOW_HIGH)], { t: 0.6 });
    assert.ok(Math.abs(disc(f, "low")[0] - l0! - 0.6) < 1e-6);
    assert.ok(Math.abs(disc(f, "high")[0] - h0! - 0.6) < 1e-6);
  });

  void test("a version that sets nothing follows the scene's param, so a slider moves that side only", () => {
    const versions: Version[] = [
      { name: "yours", label: "your heat" },
      { name: "low", label: "low heat", params: { heat: 0.1 } },
    ];
    const a = run([dot(versions)], { heat: 0.2 });
    const b = run([dot(versions)], { heat: 0.7 });
    assert.ok(Math.abs(disc(b, "yours")[1] - disc(a, "yours")[1] - 0.5) < 1e-6);
    assert.equal(disc(b, "low")[1], disc(a, "low")[1]);
    assert.ok(
      a.paramsRead.has("heat"),
      "the version that follows heat reads it",
    );
  });

  void test("a version's value may be an expression, and derived params follow it", () => {
    const versions: Version[] = [
      { name: "same", params: { heat: { $: "heat" } } },
      { name: "half", params: { heat: { $: "heat / 2" } } },
    ];
    const node: SceneNode = {
      id: "pan",
      use: "Dot",
      props: { at: { $: "[0, doubled]" } },
      versions,
    };
    const f = run([node], { heat: 0.8 });
    assert.deepEqual(errors(f), []);
    assert.ok(Math.abs(disc(f, "same")[1] - disc(f, "half")[1] - 0.8) < 1e-6);
  });

  void test("refuses versions it cannot draw, naming the version", () => {
    const refused = (node: SceneNode): string => errors(run([node])).join("\n");
    assert.match(
      refused(dot([{ name: "only", params: { heat: 0.1 } }])),
      /node "pan": prop "versions": versions draws a node two or more times/,
    );
    assert.match(
      refused(
        dot([
          { name: "low", params: { heet: 0.1 } },
          { name: "high", params: { heat: 0.9 } },
        ]),
      ),
      /versions\[0\]\.params: "heet" is not a param \(did you mean "heat"\?\)/,
    );
    assert.match(
      refused(
        dot([{ name: "low", params: { doubled: 0.1 } }, { name: "high" }]),
      ),
      /"doubled" is derived from other params, so a version sets those instead/,
    );
    assert.match(
      refused(dot([{ name: "low" }, { name: "low" }])),
      /versions\[1\]: "low" names two versions/,
    );
    assert.match(
      refused(dot(LOW_HIGH, { r: { $: "heat - 0.5" } })),
      /versions\[0\] \("low"\): Dot: prop "r"/,
    );
    const row: SceneNode = {
      id: "row",
      use: "Row",
      props: { items: ["a"] },
      versions: LOW_HIGH,
    };
    const a: SceneNode = { id: "a", use: "Box", props: { label: "a" } };
    assert.match(
      errors(run([a, row])).join("\n"),
      /a Row arranges other nodes/,
    );
  });

  void test("set gives a node versions, and null takes them away", () => {
    const scene: Scene = {
      name: "test",
      nodes: [dot(LOW_HIGH)],
      params: PARAMS,
      camera: {},
    };
    const once = applyChange(scene, { set: "pan", versions: null }).scene;
    assert.equal(once.nodes[0]!.versions, undefined);
    const again = applyChange(once, { set: "pan", versions: LOW_HIGH }).scene;
    assert.deepEqual(again.nodes[0]!.versions, LOW_HIGH);
  });
});

/**
 * A lever whose height reads heat, with an anchor at its end and a
 * declared handle; and a pin that names "tip" both an anchor and a
 * keyed element.
 */
const Lever = component({
  props: z.object({ heat: z.number().default(0) }),
  render: (p) => [
    rect(1, 0.2, { key: "arm", at: [0, p.heat], fill: "#335", stroke: null }),
  ],
  anchors: (p) => ({ end: [0.5, p.heat] }),
  parts: (p) => ({ handle: [-0.5, p.heat - 0.1, -0.2, p.heat + 0.1] }),
});

const Pin = component({
  props: z.object({}),
  render: () => [
    rect(0.2, 1, { key: "shaft", fill: "#335", stroke: null }),
    circle(0.1, { key: "tip", at: [0, 0.5], fill: "#a63", stroke: null }),
  ],
  anchors: () => ({ tip: [0, 0.6] }),
});

const NAMED = new Map<string, Component>([
  ...STANDARD_COMPONENTS,
  ["Lever", Lever],
  ["Pin", Pin],
]);

function runNamed(nodes: SceneNode[]): Frame {
  const scene: Scene = { name: "test", nodes, params: PARAMS, camera: {} };
  return evaluateScene(scene, NAMED, shaper);
}

const lever = (place?: SceneNode["place"]): SceneNode => ({
  id: "lever",
  use: "Lever",
  props: { heat: { $: "heat" } },
  versions: LOW_HIGH,
  ...(place === undefined ? {} : { place }),
});

void suite("names inside a version (#224)", () => {
  void test("each version's anchors and declared parts are named under it, where it stands", () => {
    const f = runNamed([
      lever(),
      {
        id: "labels",
        use: "Callouts",
        props: {
          labels: [
            { to: "lever.low.end", text: "low end" },
            { to: "lever.high.handle", text: "high handle" },
          ],
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("lever")!;
    const low = info.anchors["low.end"]!;
    const high = info.anchors["high.end"]!;
    // Each at its own version's height, heat 0.1 and 0.9, and its own
    // version's place along the row.
    assert.ok(Math.abs(high[1] - low[1] - 0.8) < 1e-6);
    const arm = (v: string) =>
      markBox(f.marks.find((m) => m.key.startsWith(`lever/${v}/arm`))!);
    assert.ok(Math.abs(low[0] - arm("low").x1) < 1e-6);
    assert.ok(Math.abs(high[0] - arm("high").x1) < 1e-6);
    const handle = info.parts["high.handle"]!;
    assert.ok(Math.abs(handle.x0 - arm("high").x0) < 1e-6);
    // The labels are keyed by their "to" without the node.
    const keys = new Set(
      f.marks
        .filter((m) => m.node === "labels")
        .map((m) => m.key.split("/")[1]),
    );
    assert.deepEqual(
      [...keys].sort((a, b) => (a ?? "").localeCompare(b ?? "")),
      ["high.handle", "low.end"],
    );
  });

  void test("a version's label keeps to the smallest text the check takes on a node scaled down", () => {
    const tallest = (f: Frame) =>
      Math.max(
        ...f.marks
          .filter((m) => m.key.includes("/versionLabel/"))
          .map((m) => m.textSize ?? 0),
      );
    // At full size, as before.
    assert.ok(Math.abs(tallest(runNamed([lever()])) - 0.3) < 1e-6);
    const small = runNamed([lever({ scale: 0.4 })]);
    assert.ok(tallest(small) >= 0.2 - 1e-6, `${tallest(small)}`);
    assert.deepEqual(
      small.issues.filter((i) => /tall on screen/.test(i.message)),
      [],
    );
  });

  void test("a component that names an anchor and a keyed element alike is told once which wins where", () => {
    const f = runNamed([
      { id: "a", use: "Pin", place: { origin: [-2, 0] } },
      { id: "b", use: "Pin", place: { origin: [2, 0] } },
    ]);
    const told = f.issues.filter((i) => /both an anchor/.test(i.message));
    assert.deepEqual(told.map(formatIssue), [
      'node "a": Pin names "tip" both an anchor and a keyed element of its drawing, so "a.tip" means two things: a place, @a.tip and a Bubble take the anchor, a point; a Callouts label, a Connector, focus, pulse and a remove take the element, a drawing. Rename one in Pin, the anchor "tipPoint" or the element "tipShape", so each name means one thing',
    ]);
    // Under a version, named as written there.
    const v = runNamed([{ id: "pin", use: "Pin", versions: LOW_HIGH }]);
    assert.match(
      v.issues.map((i) => i.message).join("\n"),
      /so "pin\.low\.tip" means two things/,
    );
    // A standard component's are its guide's to tell: a Person's head
    // is both, and no warning says so.
    const person = runNamed([{ id: "kid", use: "Person" }]);
    assert.deepEqual(
      person.issues.filter((i) => /both an anchor/.test(i.message)),
      [],
    );
  });
});
