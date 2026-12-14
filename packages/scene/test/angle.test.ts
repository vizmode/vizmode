import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { angleGeometry, arcRadius, formatDegrees } from "../src/angle.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { MIN_TEXT_SIZE } from "../src/lint.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], params: Scene["params"] = {}): Frame {
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function marksOf(f: Frame, part: string): Mark[] {
  return f.marks.filter(
    (m) => m.node === "a" && m.key.split("/").includes(part),
  );
}

function boxOf(marks: readonly Mark[]): Box {
  assert.ok(marks.length > 0, "nothing drawn");
  return marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

const angle = (props: Record<string, unknown>): SceneNode => ({
  id: "a",
  use: "Angle",
  props,
});

/** The point at `deg` degrees counterclockwise from +x, `r` from `c`. */
function polar(deg: number, r = 3, c: Vec = [0, 0]): Vec {
  const t = (deg * Math.PI) / 180;
  return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
}

/** The text a label's glyph marks spell, in order. */
function spelled(f: Frame): string {
  return marksOf(f, "label")
    .filter((m) => m.glyph !== undefined)
    .map((m) => m.glyph)
    .join("");
}

/** Whether a box lies wholly on the inside of the angle from a0 to a1 about v. */
function insideWedge(b: Box, v: Vec, a0: number, a1: number): boolean {
  const corners: Vec[] = [
    [b.x0, b.y0],
    [b.x1, b.y0],
    [b.x0, b.y1],
    [b.x1, b.y1],
  ];
  const lo = Math.min(a0, a1);
  const hi = Math.max(a0, a1);
  return corners.every(([x, y]) => {
    const deg = (Math.atan2(y - v[1], x - v[0]) * 180) / Math.PI;
    return deg > lo && deg < hi;
  });
}

void suite("Angle", () => {
  void test("reads out the angle the points make, in whole degrees, or tenths below 10", () => {
    assert.equal(formatDegrees(90), "90°");
    assert.equal(formatDegrees(42.4), "42°");
    assert.equal(formatDegrees(9.96), "10°");
    assert.equal(formatDegrees(6.44), "6.4°");
    assert.equal(formatDegrees(2.999999), "3°");
    assert.equal(formatDegrees(0.25), "0.3°");
    for (const [deg, said] of [
      [57, "57°"],
      [135, "135°"],
      [3, "3°"],
      [6.5, "6.5°"],
    ] as const) {
      const f = run([
        angle({
          from: polar(10),
          vertex: [0, 0],
          to: polar(10 + deg),
          readout: true,
        }),
      ]);
      assert.deepEqual(f.issues.map(formatIssue), []);
      assert.equal(spelled(f), said);
    }
    // After a label, and the same whichever way round the points go.
    const f = run([
      angle({
        from: polar(80),
        vertex: [0, 0],
        to: polar(20),
        label: "θ =",
        readout: true,
      }),
    ]);
    assert.equal(spelled(f), "θ=60°");
  });

  void test("draws its arc about the vertex between the sides, the shorter way round", () => {
    const f = run([angle({ from: polar(30), vertex: [0, 0], to: polar(120) })]);
    const arc = boxOf(marksOf(f, "arc"));
    const g = angleGeometry(polar(30), [0, 0], polar(120))!;
    const r = arcRadius(g);
    assert.ok(Math.abs(r - 0.6) < 1e-9, `${r}`);
    // From 30° to 120°: up to the top of the circle, left to -cos(60°)·r.
    assert.ok(Math.abs(arc.y1 - r) < 0.03, `${arc.y1}`);
    assert.ok(Math.abs(arc.x0 - r * Math.cos((120 * Math.PI) / 180)) < 0.03);
    assert.ok(Math.abs(arc.x1 - r * Math.cos((30 * Math.PI) / 180)) < 0.03);
    // Reflex the other way: 300° to 30° goes through 0°, not round the back.
    const across = run([
      angle({ from: polar(300), vertex: [0, 0], to: polar(30) }),
    ]);
    const b = boxOf(marksOf(across, "arc"));
    assert.ok(b.x0 > 0, "stays right of the vertex");
  });

  void test("a large angle's label sits inside the angle, clear of the arc", () => {
    const v: Vec = [0, 0];
    const f = run([
      angle({ from: polar(15), vertex: v, to: polar(150), readout: true }),
    ]);
    const label = boxOf(marksOf(f, "label"));
    assert.ok(insideWedge(label, v, 15, 150));
    const r = arcRadius(angleGeometry(polar(15), v, polar(150))!);
    // Every corner of its box is beyond the arc.
    for (const [x, y] of [
      [label.x0, label.y0],
      [label.x1, label.y0],
    ] as const) {
      assert.ok(Math.hypot(x, y) > r, "clear of the arc");
    }
  });

  void test("a small angle stays true: its arc grows long instead, and its label goes outside", () => {
    const v: Vec = [0, 0];
    const from = polar(20, 4);
    const to = polar(23, 4);
    const f = run([angle({ from, vertex: v, to, readout: true })]);
    assert.deepEqual(f.issues.map(formatIssue), []);
    const arc = marksOf(f, "arc")[0]!;
    const b = markBox(arc);
    // The arc's ends lie on the sides, so it spans exactly 3°.
    const ends = [
      [b.x0, b.y1],
      [b.x1, b.y0],
    ];
    const degs = ends.map(([x, y]) => (Math.atan2(y!, x!) * 180) / Math.PI);
    assert.ok(Math.abs(Math.max(...degs) - 23) < 0.2, degs.join(", "));
    assert.ok(Math.abs(Math.min(...degs) - 20) < 0.2, degs.join(", "));
    // Far longer than a 0.6 radius would make it, and within the sides.
    const r = Math.hypot(b.x1, b.y0);
    assert.ok(r > 3 && r <= 0.9 * 4 + 1e-6, `${r}`);
    assert.ok(r * ((3 * Math.PI) / 180) >= 0.18);
    // The label is too wide for the 3° wedge, so it sits outside it,
    // above the upper side, never shrunk.
    const label = boxOf(marksOf(f, "label"));
    assert.ok(!insideWedge(label, v, 20, 23));
    const t = (23 * Math.PI) / 180;
    // Clear of the upper side's line, on its far side.
    for (const [x, y] of [
      [label.x0, label.y0],
      [label.x1, label.y0],
    ] as const) {
      assert.ok(-Math.sin(t) * x + Math.cos(t) * y > 0, "beyond the side");
    }
    assert.ok(
      marksOf(f, "label").every(
        (m) => m.glyph === undefined || m.textSize! >= MIN_TEXT_SIZE,
      ),
    );
  });

  void test('"right" draws a square in the corner, and warns where the points make no right angle', () => {
    const f = run([
      angle({ from: [2, 0], vertex: [0, 0], to: [0, 2], right: true }),
    ]);
    assert.deepEqual(f.issues.map(formatIssue), []);
    assert.equal(marksOf(f, "arc").length, 0);
    const sq = boxOf(marksOf(f, "square"));
    assert.ok(Math.abs(sq.x0) < 0.03 && Math.abs(sq.y0) < 0.03);
    assert.ok(Math.abs(sq.x1 - 0.28) < 0.03 && Math.abs(sq.y1 - 0.28) < 0.03);
    const off = run([
      angle({ from: [2, 0], vertex: [0, 0], to: polar(84, 2), right: true }),
    ]);
    assert.match(
      off.issues.map(formatIssue).join("\n"),
      /prop "right": "right" marks a right angle, but the points make 84°/,
    );
  });

  void test("follows named points as they move, and its readout with them", () => {
    const at = (y: number) =>
      run([
        { id: "hip", use: "Dot", props: { at: [0, 2] } },
        { id: "knee", use: "Dot", props: { at: [0, 0] } },
        { id: "foot", use: "Dot", props: { at: [2, y] } },
        angle({
          from: "hip.dot",
          vertex: "knee.dot",
          to: "foot.dot",
          readout: true,
        }),
      ]);
    const level = at(0);
    assert.deepEqual(
      level.issues.filter((i) => i.severity === "error"),
      [],
    );
    assert.equal(spelled(level), "90°");
    const raised = at(2);
    assert.equal(spelled(raised), "45°");
    assert.notDeepEqual(
      boxOf(marksOf(level, "arc")),
      boxOf(marksOf(raised, "arc")),
    );
    assert.match(
      run([angle({ from: [1, 0], vertex: "kne.dot", to: [0, 1] })])
        .issues.map(formatIssue)
        .join("\n"),
      /prop "vertex": names node "kne", but there is no such node/,
    );
  });

  void test("follows a param, keeping its keys, as a moving point animates", () => {
    const at = (t: number) =>
      run(
        [
          angle({
            from: [2, 0],
            vertex: [0, 0],
            to: {
              $: "[2 * cos(t), 2 * sin(t)]",
            },
            readout: true,
            sides: true,
          }),
        ],
        { t: { value: t } },
      );
    const a = at(0.5);
    const b = at(1.2);
    assert.deepEqual(a.issues.map(formatIssue), []);
    const keys = (f: Frame) =>
      [...new Set(f.marks.map((m) => m.key.split("/")[1]!))].sort((x, y) =>
        x.localeCompare(y),
      );
    assert.deepEqual(keys(a), keys(b));
    assert.deepEqual(keys(a), ["arc", "label", "sideFrom", "sideTo"]);
    assert.equal(spelled(a), "29°");
    assert.equal(spelled(b), "69°");
  });

  void test("a side with no length warns and draws nothing, rather than failing the beat", () => {
    const f = run([angle({ from: [0, 0], vertex: [0, 0], to: [1, 1] })]);
    assert.equal(f.issues.filter((i) => i.severity === "error").length, 0);
    assert.match(
      f.issues.map(formatIssue).join("\n"),
      /prop "from": "from" is at the vertex/,
    );
    assert.equal(marksOf(f, "arc").length, 0);
  });
});
