/**
 * Scale on a continuous value (#207): stages running either way, rows
 * of them (eras over periods), labels inside the bands or set clear,
 * and a marker whose label reads its value. And every Scale drawn
 * before them, drawn exactly as it was.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { drawingDigest } from "./drawing-digest.ts";
import { testShaper } from "./fixtures.ts";
import type { RGBA } from "../src/color.ts";
import { parseColor } from "../src/color.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import type { Vec } from "../src/geometry.ts";
import { apply, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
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

const EGGS = [
  { label: "runny", to: 3 },
  { label: "glossy", to: 5.5, color: "yellow" },
  { label: "just set", to: 7 },
  { label: "dry", to: 10, name: "dry" },
];

/**
 * Scales as they were drawn before #207, with the digest of each frame:
 * its marks, the node's box and its anchors. The one with "5.5°" was made
 * again when a number's point came clear of its digits (number-marks.ts):
 * its four letters moved, and nothing else did.
 */
const BEFORE: [Record<string, unknown>, string][] = [
  [{ stages: EGGS, width: 10 }, "94908cbcf4d192ab"],
  [{ stages: EGGS, width: 10, value: 6.4, label: "now" }, "c6680e8e1a02a519"],
  [{ stages: EGGS, width: 10, value: 4, lit: "reached" }, "21a4e0831d8d32cf"],
  [{ stages: EGGS, value: 5.5, numbers: true, unit: "°" }, "1d94379560ddcd7c"],
  [
    { stages: ["a", "b", "c", "d"], value: 2.5, width: 8, from: 0 },
    "9b670855eda331c5",
  ],
  [
    {
      stages: [
        { label: "germination", to: 1 },
        { label: "first roots", to: 2 },
        { label: "shoot", to: 12 },
      ],
      width: 6,
      value: 1.5,
    },
    "56acc7980c39beb6",
  ],
  [
    {
      stages: [
        { label: "", to: 0.25 },
        { label: "shell gland", to: 24.5 },
        { label: "", to: 25 },
      ],
      width: 6,
      color: "orange",
      marker: "red",
      thickness: 0.5,
      size: 0.26,
    },
    "5b6936a9a9ee1fc8",
  ],
  [{ stages: EGGS, from: -2, value: -1, label: "cold" }, "08a592415c21335f"],
];

function digest(props: Record<string, unknown>): string {
  const f = run({ id: "s", use: "Scale", props });
  const node = f.nodes.get("s")!;
  return drawingDigest({
    marks: f.marks,
    box: node.box,
    anchors: node.anchors,
    issues: f.issues,
  });
}

void suite("Scale before #207", () => {
  void test("every Scale drawn before spans and rows draws as it did", () => {
    for (const [props, hash] of BEFORE) {
      assert.equal(digest(props), hash, JSON.stringify(props));
    }
  });
});

const PERIODS: [string, number, string][] = [
  ["Cambrian", 485.4, "blue"],
  ["Ordovician", 443.8, "blue"],
  ["Silurian", 419.2, "blue"],
  ["Devonian", 358.9, "blue"],
  ["Carboniferous", 298.9, "blue"],
  ["Permian", 251.9, "blue"],
  ["Triassic", 201.4, "green"],
  ["Jurassic", 145, "green"],
  ["Cretaceous", 66, "green"],
  ["Paleogene", 23.03, "yellow"],
  ["Neogene", 2.58, "yellow"],
  ["Quaternary", 0, "yellow"],
];

/** The Phanerozoic: periods in row 0, the eras over them in row 1. */
function geo(props: Record<string, unknown> = {}): SceneNode {
  return {
    id: "geo",
    use: "Scale",
    props: {
      from: 541,
      stages: [
        ...PERIODS.map(([label, to, color]) => ({ label, to, color })),
        { label: "Paleozoic", to: 251.9, row: 1, name: "paleozoic" },
        { label: "Mesozoic", to: 66, row: 1, name: "mesozoic" },
        { label: "Cenozoic", to: 0, row: 1, name: "cenozoic" },
      ],
      value: 150,
      readout: true,
      unit: " Ma",
      width: 14,
      ...props,
    },
  };
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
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

/** Where the marks under a key path are drawn, in scene space. */
function drawn(f: Frame, prefix: string): Box {
  const marks = f.marks.filter(
    (m) => m.key === prefix || m.key.startsWith(`${prefix}/`),
  );
  assert.ok(marks.length > 0, `nothing drawn at ${prefix}`);
  return boxOf(marks);
}

/** The words a text says, from its glyphs. */
function words(f: Frame, prefix: string): string {
  return f.marks
    .filter((m) => m.key.startsWith(`${prefix}/`) && m.glyph !== undefined)
    .map((m) => m.glyph)
    .join("");
}

/** A band's fill, the measure of how lit its stage is. */
function fill(f: Frame, prefix: string): RGBA {
  const m = f.marks.find((x) => x.key === `${prefix}/band`);
  assert.ok(m?.fill !== undefined && m.fill !== null, `no band at ${prefix}`);
  return m.fill;
}

function sameColor(a: RGBA, b: string): boolean {
  const c = parseColor(b);
  return [0, 1, 2].every((i) => Math.abs(a[i]! - c[i]!) < 0.01);
}

function overlaps(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

void suite("Scale on a continuous value (#207)", () => {
  void test("runs the way its values do: 541 Ma at the left, today at the right", () => {
    const f = run(geo());
    assert.deepEqual(errors(f), []);
    const cambrian = drawn(f, "geo/s1/band");
    const quaternary = drawn(f, "geo/s12/band");
    near(cambrian.x0, -7);
    near(quaternary.x1, 7);
    // Each period as wide as it lasted: the Jurassic 56.4 of 541 Ma.
    const jurassic = drawn(f, "geo/s8/band");
    near(jurassic.x1 - jurassic.x0, (56.4 / 541) * 14, 0.05);
    // 150 Ma lies in the Jurassic, near its end at 145.
    const needle = drawn(f, "geo/marker/needle");
    near(center(needle), -7 + ((541 - 150) / 541) * 14, 1e-3);
    assert.ok(center(needle) > jurassic.x0 && center(needle) < jurassic.x1);
    near(f.nodes.get("geo")!.anchors.marker![0], center(needle), 1e-3);
    // Years run up; a stage's own "from" leaves a gap before it.
    const years = run({
      id: "y",
      use: "Scale",
      props: {
        stages: [
          { label: "Zhou", from: -1046, to: -256 },
          { label: "Qin", from: -221, to: -206 },
          { label: "Han", to: 220 },
        ],
        width: 10,
      },
    });
    assert.deepEqual(errors(years), []);
    const zhou = drawn(years, "y/s1/band");
    const qin = drawn(years, "y/s2/band");
    const han = drawn(years, "y/s3/band");
    near(zhou.x0, -5);
    near(han.x1, 5);
    near(qin.x0 - zhou.x1, (35 / 1266) * 10, 1e-3);
    // Qin and Han meet, with only the seam between them.
    assert.ok(han.x0 - qin.x1 < 0.06);
  });

  void test("sets eras over their periods, and lights the stage under the marker in every row", () => {
    const f = run(geo());
    const period = drawn(f, "geo/s8/band");
    const era = drawn(f, "geo/mesozoic/band");
    assert.ok(era.y0 > period.y1, "row 1 above row 0");
    near(era.x0, drawn(f, "geo/s7/band").x0, 0.03);
    // The Jurassic and the Mesozoic are lit; the others recede.
    assert.ok(sameColor(fill(f, "geo/s8"), "green"));
    assert.ok(sameColor(fill(f, "geo/mesozoic"), "teal"));
    assert.ok(!sameColor(fill(f, "geo/s7"), "green"));
    assert.ok(!sameColor(fill(f, "geo/paleozoic"), "teal"));
    assert.ok(!sameColor(fill(f, "geo/cenozoic"), "teal"));
  });

  void test("moves the highlight with a param, smoothly, handing it on at an edge", () => {
    const at = (t: number) =>
      evaluateScene(
        {
          name: "test",
          nodes: [geo({ value: { $: "t" } })],
          params: { t: { value: t, min: 0, max: 541 } },
          camera: {},
        },
        STANDARD_COMPONENTS,
        shaper,
      );
    const x = (f: Frame) => center(drawn(f, "geo/marker/needle"));
    // A small step of the param is a small step of the marker.
    near(x(at(150.5)) - x(at(150)), -(0.5 / 541) * 14, 1e-6);
    // On the edge between the Jurassic and the Cretaceous, both are half lit.
    const edge = at(145);
    near(fill(edge, "geo/s8")[1], fill(edge, "geo/s9")[1], 0.01);
    assert.ok(fill(at(170), "geo/s8")[1] > fill(edge, "geo/s8")[1]);
    assert.ok(sameColor(fill(at(100), "geo/s9"), "green"));
    // And its readout reads the param.
    assert.equal(words(at(150), "geo/marker/readout"), "150Ma");
    assert.equal(words(at(66.4), "geo/marker/readout"), "66Ma");
  });

  void test("reads the marker's value, to the digits the scale warrants, or as a year", () => {
    const eggs = run({
      id: "s",
      use: "Scale",
      props: { stages: EGGS, value: 6.4, readout: true, label: "now" },
    });
    assert.equal(words(eggs, "s/marker/readout"), "6.4");
    // The label stands over the readout, both over the pointer.
    const readout = drawn(eggs, "s/marker/readout");
    assert.ok(drawn(eggs, "s/marker/label").y0 > readout.y1);
    assert.ok(readout.y0 > drawn(eggs, "s/marker/pointer").y1 - 1e-6);
    const year = (v: number) =>
      words(
        run({
          id: "y",
          use: "Scale",
          props: {
            stages: [
              { label: "Shang", from: -1600, to: -1046 },
              { label: "Zhou", to: -256 },
              { label: "Han", to: 220 },
            ],
            value: v,
            readout: "year",
          },
        }),
        "y/marker/readout",
      );
    assert.equal(year(-1046), "1046BCE");
    assert.equal(year(105.4), "105CE");
  });

  void test("labels inside their bands when they fit; row 0's others set below, none overlapping, and nothing to warn of", () => {
    const f = run(geo());
    assert.deepEqual(warnings(f), []);
    const inBand = (k: string) => {
      const label = drawn(f, `geo/labels/${k}/label`);
      const band = drawn(f, `geo/${k}/band`);
      return (
        label.x0 >= band.x0 &&
        label.x1 <= band.x1 &&
        label.y0 >= band.y0 &&
        label.y1 <= band.y1
      );
    };
    for (const k of ["s1", "s4", "s8", "s9", "paleozoic", "mesozoic"]) {
      assert.ok(inBand(k), k);
    }
    // Too narrow for theirs: below the bar, each on a leader from its stage.
    const bar = drawn(f, "geo/s1/band");
    for (const k of ["s2", "s3", "s5", "s10", "s11", "s12"]) {
      assert.ok(!inBand(k), k);
      assert.ok(drawn(f, `geo/labels/${k}/label`).y1 < bar.y0, k);
      const leader = drawn(f, `geo/${k}/leader`);
      const band = drawn(f, `geo/${k}/band`);
      assert.ok(leader.y1 >= band.y0 - 0.06, k);
      assert.ok(leader.x0 <= band.x1 && leader.x1 >= band.x0, k);
    }
    // No two labels meet.
    const names = [
      ...PERIODS.map((_, i) => `s${i + 1}`),
      "paleozoic",
      "mesozoic",
      "cenozoic",
    ];
    const boxes = names.map(
      (k) => [k, drawn(f, `geo/labels/${k}/label`)] as const,
    );
    for (const [i, [a, ba]] of boxes.entries()) {
      for (const [b, bb] of boxes.slice(i + 1)) {
        assert.ok(!overlaps(ba, bb), `${a} and ${b}`);
      }
    }
  });

  void test("leaves out an edge's number that a leader would strike, in one row or in rows", () => {
    for (const rows of [false, true]) {
      const f = run(
        geo({
          numbers: true,
          ...(rows
            ? {}
            : {
                width: 12,
                stages: PERIODS.slice(0, 6).map(([label, to]) => ({
                  label,
                  to,
                })),
              }),
        }),
      );
      assert.deepEqual(errors(f), []);
      const numbers = f.marks
        .filter((m) => m.key.startsWith("geo/numbers/"))
        .reduce((all, m) => {
          const k = m.key.split("/")[2]!;
          all.set(k, [...(all.get(k) ?? []), m]);
          return all;
        }, new Map<string, Mark[]>());
      assert.ok(numbers.size > 2, `${rows}: some numbers stay`);
      const leaders = f.marks.filter((m) => m.key.endsWith("/leader"));
      assert.ok(leaders.length > 0);
      // Points along each leader, its straight runs sampled finely.
      const along = (m: Mark): Vec[] =>
        m.path.flatMap((sub) => {
          const ends: Vec[] = [apply(m.matrix, sub.pts[0]!, sub.pts[1]!)];
          for (let i = 6; i < sub.pts.length; i += 6) {
            ends.push(apply(m.matrix, sub.pts[i + 0]!, sub.pts[i + 1]!));
          }
          return ends.slice(1).flatMap((b, j) => {
            const a = ends[j]!;
            return Array.from({ length: 41 }, (_, t): Vec => [
              a[0] + ((b[0] - a[0]) * t) / 40,
              a[1] + ((b[1] - a[1]) * t) / 40,
            ]);
          });
        });
      for (const [k, marks] of numbers) {
        const b = boxOf(marks);
        for (const l of leaders) {
          assert.ok(
            !along(l).some(
              ([x, y]) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1,
            ),
            `${rows}: number ${k} and ${l.key}`,
          );
        }
      }
    }
  });

  void test("leaves out a label too long for its stage in a row above, and says so", () => {
    const f = run(
      geo({
        stages: [
          { label: "Paleozoic", to: 251.9 },
          { label: "Mesozoic", to: 66 },
          { label: "Cenozoic", to: 0 },
          { label: "the Phanerozoic eon", to: 0, row: 1 },
          { label: "the age of mammals and grasses", from: 66, to: 0, row: 2 },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    const hidden = f.marks.filter(
      (m) => m.key.startsWith("geo/labels/s5/label/") && m.glyph !== undefined,
    );
    assert.ok(hidden.length > 0 && hidden.every((m) => m.opacity === 0));
    assert.match(
      warnings(f).join("\n"),
      /the labels "the age of mammals and grasses" do not fit inside their stages in the rows above row 0.*put the finer stages in row 0/,
    );
  });

  void test("keys each stage and the marker, for focus, pulse, Connectors and Callouts", () => {
    const f = run(geo(), {
      id: "note",
      use: "Callouts",
      props: {
        around: "geo",
        labels: [
          { to: "geo.mesozoic", text: "dinosaurs" },
          { to: "geo.marker", text: "here" },
          { to: "geo.s12", text: "us" },
        ],
      },
    });
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("geo")!;
    for (const part of ["s1", "s12", "mesozoic", "marker"]) {
      const marks = partMarks("geo", part, info, f.marks);
      assert.ok(typeof marks !== "string" && marks.length > 0, part);
    }
    // A stage's part holds its band and its label.
    const meso = partMarks("geo", "mesozoic", info, f.marks) as Mark[];
    assert.ok(meso.some((m) => m.key === "geo/mesozoic/band"));
    assert.ok(meso.some((m) => m.key.startsWith("geo/labels/mesozoic/label")));
    // A path of keys names a stage's label alone, and its band alone.
    const label = partMarks("geo", "s8.label", info, f.marks);
    assert.ok(
      typeof label !== "string",
      typeof label === "string" ? label : "",
    );
    assert.ok(
      label.length > 0 &&
        label.every((m) => m.key.startsWith("geo/labels/s8/label/")),
    );
    const band = partMarks("geo", "s8.band", info, f.marks);
    assert.ok(typeof band !== "string" && band.length === 1);
    const pointed = run(geo(), {
      id: "note",
      use: "Callouts",
      props: {
        around: "geo",
        labels: [{ to: "geo.s8.label", text: "the Jurassic" }],
      },
    });
    assert.deepEqual(errors(pointed), []);
  });

  void test("refuses, by prop, stages that overlap in a row, run the wrong way, start before the scale, or skip a row", () => {
    const refusal = (stages: unknown[], extra: Record<string, unknown> = {}) =>
      errors(run({ id: "s", use: "Scale", props: { stages, ...extra } })).join(
        "\n",
      );
    assert.match(
      refusal([
        { label: "Song", from: 960, to: 1279 },
        { label: "Yuan", from: 1271, to: 1368 },
      ]),
      /stages\[1\]\.from.*stage "Yuan" starts at 1271, inside "Song", which runs to 1279 in the same row; start it where that one ends or later, or give it another "row"/,
    );
    assert.match(
      refusal(
        [
          { label: "Cambrian", to: 485 },
          { label: "Ordovician", to: 490 },
        ],
        { from: 541 },
      ),
      /stages\[1\]\.to.*stage "Ordovician" ends at 490, which is not past where "Cambrian" ends, 485; list the stages in order, each "to" smaller than the one before, since the scale runs down from 541/,
    );
    assert.match(
      refusal([{ label: "Han", from: -206, to: 220 }], { from: 0 }),
      /stages\[0\]\.from.*stage "Han" starts at -206, before the scale's start, "from": 0; give the scale "from": -206/,
    );
    assert.match(
      refusal([
        { label: "a", to: 1 },
        { label: "b", to: 1, row: 2 },
      ]),
      /stages\[1\]\.row.*stage "b" is in row 2, but no stage is in row 1/,
    );
    assert.match(
      refusal([
        { label: "a", to: 1 },
        { label: "x", to: 1, row: 1, name: "labels" },
      ]),
      /the name "labels" is taken/,
    );
  });
});

function center(b: Box): number {
  return (b.x0 + b.x1) / 2;
}
