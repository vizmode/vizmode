import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame } from "../src/mark.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "test", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function boxOf(f: Frame, node: string, key: string): Box {
  const ms = f.marks.filter(
    (x) => x.node === node && x.key.split("/").includes(key),
  );
  assert.ok(ms.length > 0, `${node} has no ${key}`);
  return ms.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

void suite("a Box drawn as a cylinder", () => {
  void test("is a drum with a lid, taller than the box by its lid and bottom, its text on the front", () => {
    const at: SceneNode["place"] = { center: [0, 0] };

    const at = { center: [0, 0] as Vec };
    const plain = run([
      { id: "b", use: "Box", props: { label: "orders", width: 2 }, place: at },
    ]);
    const drum = run([
      {
        id: "b",
        use: "Box",
        props: { label: "orders", width: 2, shape: "cylinder" },
        place: at,
      },
    ]);
    assert.deepEqual(errors(drum), []);
    const ry = 0.2; // a tenth of its width
    const body = boxOf(drum, "b", "box");
    const lid = boxOf(drum, "b", "lid");
    const h = boxOf(plain, "b", "box");
    assert.ok(Math.abs(body.y1 - body.y0 - (h.y1 - h.y0 + 2 * ry)) < 1e-6);
    assert.ok(
      Math.abs(lid.y1 - body.y1) < 1e-6 &&
        Math.abs(lid.y1 - lid.y0 - 2 * ry) < 1e-6,
    );
    const label = boxOf(drum, "b", "label");
    const plainLabel = boxOf(plain, "b", "label");
    const mid = (b: Box) => (b.y0 + b.y1) / 2;
    assert.ok(
      Math.abs(mid(label) - mid(body) - (mid(plainLabel) - mid(h)) + ry) < 1e-6,
    );
    // Its anchors sit on the front's middle too.
    const a = drum.nodes.get("b")!.anchors;
    assert.ok(
      Math.abs(a["in"]![1] - (mid(body) - ry)) < 1e-6,
      JSON.stringify(a),
    );
  });

  void test("a height given is the whole drum's", () => {
    const f = run([
      {
        id: "b",
        use: "Box",
        props: { label: "db", width: 2, height: 1.6, shape: "cylinder" },
        place: { center: [0, 0] },
      },
    ]);
    const body = boxOf(f, "b", "box");
    assert.ok(Math.abs(body.y1 - body.y0 - 1.6) < 1e-6);
  });
});

void suite("a Brace over several parts", () => {
  void test("spans them all together", () => {
    const f = run([
      {
        id: "a",
        use: "Box",
        props: { label: "a" },
        place: { center: [-3, 0] },
      },
      {
        id: "b",
        use: "Box",
        props: { label: "b" },
        place: { center: [0, 0.5] },
      },
      { id: "c", use: "Box", props: { label: "c" }, place: { center: [3, 0] } },
      { id: "brace", use: "Brace", props: { to: ["a", "c"], label: "both" } },
    ]);
    assert.deepEqual(errors(f), []);
    const brace = boxOf(f, "brace", "brace");
    const a = f.nodes.get("a")!.box;
    const c = f.nodes.get("c")!.box;
    assert.ok(
      Math.abs(brace.x0 - a.x0) < 0.02 && Math.abs(brace.x1 - c.x1) < 0.02,
      JSON.stringify(brace),
    );
    assert.ok(brace.y1 < Math.min(a.y0, c.y0), "below both");
  });

  void test("names the one that is not there", () => {
    const f = run([
      { id: "a", use: "Box", props: { label: "a" }, place: { center: [0, 0] } },
      { id: "brace", use: "Brace", props: { to: ["a", "nope"] } },
    ]);
    assert.ok(
      errors(f).some((e) => e.includes('names node "nope"')),
      errors(f).join("; "),
    );
  });
});
