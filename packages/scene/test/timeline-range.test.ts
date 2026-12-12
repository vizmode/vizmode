/**
 * Timeline over a range (#207): dates laid on its whole width between
 * two given values, either way, so it lines up with a Scale of eras
 * above it. And every Timeline drawn before, drawn exactly as it was.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { drawingDigest } from "./drawing-digest.ts";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "test", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

const CLOCKS = [
  { date: -1500, label: "water clocks" },
  { date: 1283, label: "tower clocks" },
  { date: 1656, label: "pendulum" },
  { date: 1761, label: "chronometer" },
  { date: 1927, label: "quartz" },
];

/**
 * Timelines as they were drawn before "range", with the digest of each
 * frame: its marks, the node's box, its anchors and its issues.
 */
const BEFORE: [Record<string, unknown>, string][] = [
  [{ events: CLOCKS, breaks: [[-1400, 1200]] }, "2a2f95a4dcd744cf"],
  [{ events: CLOCKS, breaks: [[-1400, 1200]], current: 3 }, "280af9b40aaf8557"],
  [
    { events: CLOCKS, breaks: [[-1400, 1200]], current: 2.5, upcoming: "show" },
    "3e9f4b783a9591ac",
  ],
  [
    { events: CLOCKS, spacing: "even", color: "teal", width: 11 },
    "3ff356f760e6d93b",
  ],
  [{ events: CLOCKS }, "40084d3fb18e634a"],
  [
    {
      events: [
        { date: 1900, label: "one", side: "above" },
        { date: 1901, label: "two", side: "above", name: "two" },
        { date: 2000, label: "three", when: "the year 2000" },
      ],
      width: 10,
      size: 0.26,
      labelWidth: 2,
    },
    "52a070c208658e4f",
  ],
];

function digest(props: Record<string, unknown>): string {
  const f = run({ id: "t", use: "Timeline", props });
  const node = f.nodes.get("t")!;
  return drawingDigest({
    marks: f.marks,
    box: node.box,
    anchors: node.anchors,
    issues: f.issues,
  });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

/** Where the marks under a key path are drawn, in scene space. */
function drawn(f: Frame, prefix: string): Box {
  const marks = f.marks.filter(
    (m) => m.key === prefix || m.key.startsWith(`${prefix}/`),
  );
  assert.ok(marks.length > 0, `nothing drawn at ${prefix}`);
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

/** Where an event's dot stands along the axis. */
function dot(f: Frame, node: string, k: number): number {
  const b = drawn(f, `${node}/e${k}/dot`);
  return (b.x0 + b.x1) / 2;
}

const DYNASTIES = [
  { label: "Shang", from: -1600, to: -1046 },
  { label: "Zhou", to: -256 },
  { label: "Qin", from: -221, to: -206 },
  { label: "Han", to: 220 },
  { label: "Tang", from: 618, to: 907 },
  { label: "Song", from: 960, to: 1279 },
  { label: "Qing", from: 1644, to: 1912 },
  { label: "Bronze Age kingdoms", from: -1600, to: -221, row: 1 },
  { label: "Imperial China", to: 1912, row: 1 },
];

const EVENTS = [
  { date: -1600, label: "Shang" },
  { date: -221, label: "China unified" },
  { date: 618, label: "Tang" },
  { date: 1912, label: "Republic" },
];

void suite("Timeline over a range", () => {
  void test("lays the dates across its whole width, with no inset", () => {
    const f = run({
      id: "t",
      use: "Timeline",
      props: { events: EVENTS, range: [-1600, 1912], width: 14 },
    });
    assert.deepEqual(errors(f), []);
    near(dot(f, "t", 1), -7);
    near(dot(f, "t", 2), -7 + (1379 / 3512) * 14);
    near(dot(f, "t", 4), 7);
    // A range wider than the events leaves the axis's ends empty.
    const wide = run({
      id: "t",
      use: "Timeline",
      props: { events: EVENTS.slice(1, 3), range: [-2000, 2000], width: 8 },
    });
    near(dot(wide, "t", 1), -4 + (1779 / 4000) * 8);
    near(drawn(wide, "t/axis/a1").x0, -4);
    // The arrowhead reaches past the right end, off the last event.
    assert.ok(drawn(f, "t/axis/head").x1 > 7.2);
    near(f.nodes.get("t")!.box.x0, -7, 1e-9);
  });

  void test("runs the way its range does: 541 Ma at the left, today at the right", () => {
    const f = run({
      id: "t",
      use: "Timeline",
      props: {
        events: [
          { date: 541, label: "Cambrian explosion", when: "541 Ma" },
          { date: 252, label: "the Great Dying", when: "252 Ma" },
          { date: 66, label: "asteroid", when: "66 Ma" },
          { date: 0, label: "today", when: "now" },
        ],
        range: [541, 0],
        width: 12,
      },
    });
    assert.deepEqual(errors(f), []);
    near(dot(f, "t", 1), -6);
    near(dot(f, "t", 2), -6 + (289 / 541) * 12);
    near(dot(f, "t", 4), 6);
    assert.ok(!f.issues.some((i) => /out of date order/.test(i.message)));
  });

  void test("refuses, by prop, events outside the range, breaks, even spacing and an empty range", () => {
    const refusal = (props: Record<string, unknown>) =>
      errors(
        run({
          id: "t",
          use: "Timeline",
          props: { events: EVENTS, range: [-1600, 1912], ...props },
        }),
      ).join("\n");
    assert.match(
      refusal({ range: [-1000, 1912] }),
      /events\[0\]\.date.*the event "Shang" at -1600 lies outside the range \[-1000, 1912\]; widen the range, or leave the event out/,
    );
    assert.match(
      refusal({ breaks: [[0, 500]] }),
      /"breaks".*a "range" lays the dates to one scale across the whole axis, so it cuts nothing out/,
    );
    assert.match(
      refusal({ spacing: "even" }),
      /"spacing".*"spacing": "even" spaces them evenly; leave out one of them/,
    );
    assert.match(
      refusal({ range: [5, 5] }),
      /"range".*the range \[5, 5\] has no length/,
    );
  });

  void test("beneath a Scale as wide, with the Scale's ends as its range, each date stands under its value", () => {
    const pair = (
      scale: Record<string, unknown>,
      timeline: Record<string, unknown>,
    ) =>
      run(
        {
          id: "dyn",
          use: "Scale",
          props: {
            width: 14,
            value: 0,
            readout: "year",
            numbers: true,
            ...scale,
          },
          place: { at: "top", margin: 1 },
        },
        {
          id: "ev",
          use: "Timeline",
          props: { width: 14, ...timeline },
          place: {
            beside: "dyn",
            side: "below",
            align: "start",
            with: "dyn.start",
          },
        },
      );
    const f = pair(
      { stages: DYNASTIES },
      { events: EVENTS, range: [-1600, 1912] },
    );
    assert.deepEqual(errors(f), []);
    // Qin begins after a gap, so its band's edge is the year itself.
    near(dot(f, "ev", 2), drawn(f, "dyn/s3/band").x0);
    near(dot(f, "ev", 1), drawn(f, "dyn/s1/band").x0);
    near(dot(f, "ev", 4), drawn(f, "dyn/s7/band").x1);
    assert.ok(drawn(f, "ev/axis").y1 < drawn(f, "dyn/s1/band").y0);
    // Running down, the same.
    const g = pair(
      {
        from: 541,
        stages: [
          { label: "Paleozoic", to: 251.9 },
          { label: "Mesozoic", from: 251.9, to: 66 },
          { label: "Cenozoic", from: 66, to: 0 },
        ],
        unit: " Ma",
        readout: true,
      },
      {
        events: [
          { date: 541, label: "explosion" },
          { date: 251.9, label: "Great Dying" },
          { date: 66, label: "asteroid" },
        ],
        range: [541, 0],
      },
    );
    assert.deepEqual(errors(g), []);
    near(dot(g, "ev", 1), drawn(g, "dyn/s1/band").x0);
    near(
      dot(g, "ev", 3),
      (drawn(g, "dyn/s2/band").x1 + drawn(g, "dyn/s3/band").x0) / 2,
    );
  });
});

void suite("Timeline before range", () => {
  void test("every Timeline drawn before a range draws as it did", () => {
    for (const [props, hash] of BEFORE) {
      assert.equal(digest(props), hash, JSON.stringify(props));
    }
  });
});
