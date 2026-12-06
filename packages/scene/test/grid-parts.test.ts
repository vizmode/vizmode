import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const cells = ["n1", "r1", "h1", "n2", "r2", "h2", "n3", "r3", "h3"];

function box(id: string): SceneNode {
  return { id, use: "Box", props: { label: id, width: 1.4, height: 0.7 } };
}

const nodes: SceneNode[] = [
  ...cells.map(box),
  {
    id: "t",
    use: "Grid",
    props: { items: cells, columns: 3 },
    place: { at: "center" },
  },
];

function run(extra: Partial<Scene> = {}, more: SceneNode[] = []): Frame {
  return evaluateScene(
    { name: "t", nodes: [...nodes, ...more], params: {}, camera: {}, ...extra },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function boxOf(f: Frame, id: string): Box {
  return f.nodes.get(id)!.box;
}

function drawn(marks: readonly Mark[], node: string): Box {
  const bs = marks
    .filter((m) => m.node === node)
    .map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

void suite("Grid rows and columns as parts", () => {
  void test("a row spans the grid at its items' height; a column its height at theirs", () => {
    const f = run();
    const t = f.nodes.get("t")!;
    const row = t.parts.row2!;
    const col = t.parts.col3!;
    const r2 = boxOf(f, "r2");
    const h3 = boxOf(f, "h3");
    assert.ok(
      Math.abs(row.x0 - t.box.x0) < 1e-6 && Math.abs(row.x1 - t.box.x1) < 1e-6,
    );
    assert.ok(
      Math.abs(row.y0 - r2.y0) < 1e-6 && Math.abs(row.y1 - r2.y1) < 1e-6,
    );
    assert.ok(
      Math.abs(col.y0 - t.box.y0) < 1e-6 && Math.abs(col.y1 - t.box.y1) < 1e-6,
    );
    assert.ok(
      Math.abs(col.x0 - h3.x0) < 1e-6 && Math.abs(col.x1 - h3.x1) < 1e-6,
    );
  });

  void test("a focus on a row lights its items and dims the rest", () => {
    const f = run({ focus: ["t.row2"] });
    assert.deepEqual(errors(f), []);
    const opacity = (id: string) =>
      Math.max(...f.marks.filter((m) => m.node === id).map((m) => m.opacity));
    for (const id of ["n2", "r2", "h2"]) {
      assert.equal(opacity(id), 1, `${id} is lit`);
    }
    for (const id of ["n1", "r3", "h1"]) {
      assert.ok(opacity(id) < 1, `${id} is dimmed`);
    }
  });

  void test("a row the grid lacks is an error naming its rows and columns", () => {
    const f = run({ focus: ["t.row9"] });
    const e = errors(f);
    assert.equal(e.length, 1);
    assert.match(e[0]!, /"t" has no part or keyed element "row9"/);
    assert.match(e[0]!, /row1/);
    assert.match(e[0]!, /col3/);
  });

  void test("a Connector reaches a column", () => {
    const f = run({}, [
      {
        id: "note",
        use: "Text",
        props: { text: "Hz" },
        place: { beside: "t", side: "right", gap: 1 },
      },
      { id: "c", use: "Connector", props: { from: "note", to: "t.col3" } },
    ]);
    assert.deepEqual(errors(f), []);
  });

  void test("a pulse on a column swells its items together, and nothing else", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: { script: [{ add: nodes }] },
    });
    p.push({
      id: "b2",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "This column holds the frequencies." },
          { pulse: "t.col3", at: "column", over: "line" },
        ],
      },
    });
    const change = p.schedule(1).changes.at(-1)!;
    const rest = p.frame(1, change.start - 0.01, "alone");
    const mid = p.frame(1, (change.start + change.end) / 2, "alone");
    const width = (f: Frame, id: string) => {
      const b = drawn(f.marks, id);
      return b.x1 - b.x0;
    };
    for (const id of ["h1", "h2", "h3"]) {
      assert.ok(width(mid, id) > width(rest, id) * 1.05, `${id} swells`);
    }
    for (const id of ["n1", "r2"]) {
      assert.ok(
        Math.abs(width(mid, id) - width(rest, id)) < 1e-6,
        `${id} stays`,
      );
    }
    // Together, about the column's middle: the top one moves up, the
    // bottom one down.
    assert.ok(drawn(mid.marks, "h1").y1 > drawn(rest.marks, "h1").y1);
    assert.ok(drawn(mid.marks, "h3").y0 < drawn(rest.marks, "h3").y0);
  });
});
