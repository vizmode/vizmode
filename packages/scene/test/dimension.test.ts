import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { dimensionLine } from "../src/dimension.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[]): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function marksOf(f: Frame, part: string): Mark[] {
  return f.marks.filter(
    (m) => m.node === "d" && m.key.split("/").includes(part),
  );
}

function boxOf(marks: readonly Mark[]): Box {
  return marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

const dim = (props: Record<string, unknown>): SceneNode => ({
  id: "d",
  use: "Dimension",
  props: { label: "2 in", ...props },
});

/** Whether a segment crosses a box. */
function crosses(a: Vec, b: Vec, box: Box): boolean {
  for (let t = 0; t <= 1; t += 0.01) {
    const x = a[0] + (b[0] - a[0]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    if (x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1) {
      return true;
    }
  }
  return false;
}

void suite("Dimension", () => {
  void test("keeps its label upright and clear of the line at every angle", () => {
    for (let deg = 0; deg < 360; deg += 15) {
      const a = (deg * Math.PI) / 180;
      const to: Vec = [2 * Math.cos(a), 2 * Math.sin(a)];
      for (const offset of [0, 0.5, -0.5]) {
        const f = run([dim({ from: [0, 0], to, offset })]);
        assert.deepEqual(f.issues.map(formatIssue), []);
        const g = dimensionLine([0, 0], to, offset);
        const label = boxOf(marksOf(f, "label"));
        assert.ok(!crosses(g.from, g.to, label), `${deg}° offset ${offset}`);
        // Upright: its glyphs are not turned.
        for (const m of marksOf(f, "label")) {
          assert.ok(Math.abs(m.matrix[1]) < 1e-9 && m.matrix[0] > 0);
        }
      }
    }
  });

  void test("an offset moves the line off the points, with extension lines out to it", () => {
    const f = run([dim({ from: [0, 0], to: [2, 0], offset: 0.6 })]);
    const line = markBox(marksOf(f, "line")[0]!);
    assert.ok(Math.abs(line.y0 - 0.6) < 1e-9 && Math.abs(line.y1 - 0.6) < 1e-9);
    const ext = boxOf(marksOf(f, "extFrom"));
    assert.ok(
      ext.y0 > 0 && ext.y1 > 0.6,
      "runs from just above the point past the line",
    );
    // The label sits on the far side of the line from the points.
    assert.ok(boxOf(marksOf(f, "label")).y0 > 0.6);
    // Flipped, it sits between them.
    const flipped = run([
      dim({ from: [0, 0], to: [2, 0], offset: 0.6, flip: true }),
    ]);
    assert.ok(boxOf(marksOf(flipped, "label")).y1 < 0.6);
    // With no offset there are no extension lines.
    assert.equal(
      marksOf(run([dim({ from: [0, 0], to: [2, 0] })]), "extFrom").length,
      0,
    );
  });

  void test("measures between named points and follows them", () => {
    const at = (x: number) =>
      run([
        { id: "seed", use: "Dot", props: { at: [x, -1] } },
        dim({ from: [x, 0], to: "seed.dot", offset: 0.5 }),
      ]);
    const f = at(1);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error"),
      [],
    );
    const a = markBox(marksOf(f, "line")[0]!);
    const b = markBox(marksOf(at(2), "line")[0]!);
    assert.ok(Math.abs(b.x0 - a.x0 - 1) < 1e-9);
    assert.ok(Math.abs(a.y1 - a.y0 - 1) < 1e-9);
    assert.match(
      run([dim({ from: [0, 0], to: "sed.dot" })])
        .issues.map(formatIssue)
        .join("\n"),
      /prop "to": names node "sed", but there is no such node/,
    );
  });

  void test("ends in slashes or arrowheads at its very ends", () => {
    const ticks = run([dim({ from: [0, 0], to: [2, 0] })]);
    assert.equal(marksOf(ticks, "endTo")[0]!.fill, null);
    const arrows = run([dim({ from: [0, 0], to: [2, 0], ends: "arrows" })]);
    const head = boxOf(marksOf(arrows, "endTo"));
    assert.ok(Math.abs(head.x1 - 2) < 1e-9 && head.x0 < 2);
    const tail = boxOf(marksOf(arrows, "endFrom"));
    assert.ok(Math.abs(tail.x0) < 1e-9 && tail.x1 > 0);
  });
});
