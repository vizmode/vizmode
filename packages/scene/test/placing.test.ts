import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

// A pan drawn as a formula with two keyed terms: a short body, then a
// long handle, so the whole is centered well right of the body.
const pan: SceneNode = {
  id: "pan",
  use: "Math",
  props: {
    tex: "\\cssId{body}{\\bigcirc}\\cssId{handle}{=\\!=\\!=\\!=\\!=\\!=}",
  },
  place: { center: [0, 1] },
};

function run(nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

const mid = (b: Box): number => (b.x0 + b.x1) / 2;

void suite("beside, lined up with a part", () => {
  void test("below the whole node, centered under the part named by with", () => {
    const f = run([
      pan,
      {
        id: "egg",
        use: "Text",
        props: { text: "egg" },
        place: { beside: "pan", side: "below", with: "pan.body" },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const p = f.nodes.get("pan")!;
    const body = p.parts.body!;
    const egg = f.nodes.get("egg")!.box;
    assert.ok(Math.abs(mid(egg) - mid(body)) < 1e-6, "under the body");
    assert.ok(Math.abs(mid(egg) - mid(p.box)) > 0.3, "not under the whole");
    assert.ok(egg.y1 <= p.box.y0, "below all of it");
  });

  void test("with another node, along with align", () => {
    const f = run([
      pan,
      {
        id: "title",
        use: "Text",
        props: { text: "Title" },
        place: { center: [-5, 3] },
      },
      {
        id: "note",
        use: "Text",
        props: { text: "note" },
        place: { beside: "pan", side: "below", align: "start", with: "title" },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const note = f.nodes.get("note")!.box;
    const title = f.nodes.get("title")!.box;
    assert.ok(Math.abs(note.x0 - title.x0) < 1e-6, "left edges level");
  });

  void test("a part it lacks is named, with the parts it has", () => {
    const f = run([
      pan,
      {
        id: "egg",
        use: "Text",
        props: { text: "egg" },
        place: { beside: "pan", side: "below", with: "pan.bowl" },
      },
    ]);
    const e = errors(f);
    assert.equal(e.length, 1);
    assert.match(e[0]!, /"pan" has no part, anchor or keyed element "bowl"/);
    assert.match(e[0]!, /body/);
  });
});

void suite("fit to the frame", () => {
  const steps = ["s1", "s2", "s3", "s4", "s5"];
  const column = (place: unknown): SceneNode[] => [
    {
      id: "title",
      use: "Text",
      props: { text: "Five steps", size: 0.6 },
      place: { at: "top", margin: 0.4 },
    },
    ...steps.map((id): SceneNode => ({
      id,
      use: "Box",
      props: { label: id, caption: "with a caption", width: 3 },
    })),
    {
      id: "col",
      use: "Column",
      props: { items: steps, gap: 0.4 },
      place: place as SceneNode["place"] & object,
    },
  ];

  void test("a Column too tall for the room under its title shrinks into it, clear of the captions", () => {
    const loose = run(column({ beside: "title", side: "below" }));
    const tall = loose.nodes.get("col")!.box;
    assert.ok(tall.y0 < -4.5 + 1.1, "without fit it runs under the captions");
    const f = run(column([{ beside: "title", side: "below" }, { fit: true }]));
    assert.deepEqual(errors(f), []);
    const col = f.nodes.get("col")!;
    const title = f.nodes.get("title")!.box;
    assert.ok(col.scale < 1);
    assert.ok(
      Math.abs(col.box.y0 - (-4.5 + 1.1)) < 1e-6,
      "down to the captions",
    );
    assert.ok(
      Math.abs(col.box.y1 - (title.y0 - 0.4)) < 1e-6,
      "under the title",
    );
    // Its items shrink with it.
    const s1 = f.nodes.get("s1")!;
    assert.ok(Math.abs(s1.scale - col.scale) < 1e-9);
    assert.deepEqual(
      f.issues.filter((i) => /captions|edge/.test(i.message)).map(formatIssue),
      [],
    );
  });

  void test("fit never grows what already fits", () => {
    const f = run([
      {
        id: "a",
        use: "Box",
        props: { label: "a" },
        place: [{ at: "center" }, { fit: true }],
      },
    ]);
    assert.equal(f.nodes.get("a")!.scale, 1);
  });

  void test("fit with a size of its own is one size too many", () => {
    const f = run(column([{ at: "center" }, { fit: true }, { height: 5 }]));
    assert.match(
      errors(f).join("\n"),
      /fixes the scale|already gives it a size/,
    );
  });
});
