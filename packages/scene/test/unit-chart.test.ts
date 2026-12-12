import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat, Step } from "../src/beat.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  parseColor,
} from "../src/color.ts";
import { FAINT_CONTRAST } from "../src/contrast.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
import { listParts } from "../src/parts.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { apply, intersects, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { MAX_UNITS } from "../src/unit-chart.ts";

const shaper = await testShaper();

/** A chamber of 435 seats, 290 for and 145 against, with a threshold at 290. */
function chamber(over: Record<string, unknown> = {}) {
  return {
    arrangement: "hemicycle",
    total: 435,
    groups: [
      { count: 290, color: "green", name: "yea", label: "Yea" },
      { count: 145, color: "red", name: "nay", label: "Nay" },
    ],
    threshold: { value: 290, label: "two-thirds" },
    ...over,
  };
}

const SLITS = {
  arrangement: "sampled",
  total: 2000,
  distribution: "cos(4 * x)^2 * exp(-x^2 / 2)",
  width: 10,
  height: 4,
  seed: 7,
};

function scene(nodes: SceneNode[]): Scene {
  return { name: "t", nodes, params: {}, camera: {} };
}

function draw(props: Record<string, unknown>, extra: SceneNode[] = []): Frame {
  return evaluateScene(
    scene([{ id: "c", use: "UnitChart", props }, ...extra]),
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function keyed(f: Frame, path: string): Mark[] {
  return f.marks.filter(
    (m) => m.key === `c/${path}` || m.key.startsWith(`c/${path}/`),
  );
}

function boxOf(marks: readonly Mark[]): Box {
  assert.ok(marks.length > 0, "nothing drawn");
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

/**
 * The units a group's "fill" draws, in order, in scene units: each a
 * short stroke whose middle is the unit's center.
 */
function units(f: Frame, group: string): Vec[] {
  const m = keyed(f, `${group}/fill`)[0];
  if (m === undefined) {
    return [];
  }
  return m.path.map((sub) => {
    const n = sub.pts.length;
    const mid: Vec = [
      (sub.pts[0]! + sub.pts[n - 2]!) / 2,
      (sub.pts[1]! + sub.pts[n - 1]!) / 2,
    ];
    return apply(m.matrix, mid[0], mid[1]);
  });
}

function near(a: number, b: number, eps = 1e-6): void {
  assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
}

function samePoint(a: Vec, b: Vec, what: string): void {
  assert.ok(
    Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9,
    `${what}: ${a.join(",")} moved to ${b.join(",")}`,
  );
}

void suite("UnitChart", () => {
  void test("draws n units, the groups' counts filled in order, and no more", () => {
    const whole = draw(chamber());
    assert.deepEqual(errors(whole), []);
    assert.equal(units(whole, "yea").length, 290);
    assert.equal(units(whole, "nay").length, 145);
    const part = draw(chamber({ n: 300 }));
    assert.equal(units(part, "yea").length, 290);
    assert.equal(units(part, "nay").length, 10);
    const few = draw(chamber({ n: 12 }));
    assert.equal(units(few, "yea").length, 12);
    assert.equal(units(few, "nay").length, 0);
    // Places not yet filled show faint, every one of them.
    const empty = keyed(few, "empty")[0]!;
    assert.equal(empty.path.length, 435 - 12);
    assert.ok(empty.opacity < 0.5);
    // Units past every group take the chart's color; with no groups, all do.
    const extra = draw({
      arrangement: "grid",
      n: 30,
      total: 40,
      groups: [{ count: 25 }],
      color: "teal",
    });
    assert.equal(units(extra, "g1").length, 25);
    assert.equal(units(extra, "rest").length, 5);
    const plain = draw({ n: 7 });
    assert.deepEqual(errors(plain), []);
    assert.equal(units(plain, "units").length, 7);
    // A unit is a stroke of 8 numbers, not a filled outline of 26.
    assert.ok(
      keyed(whole, "yea/fill")[0]!.path.every((s) => s.pts.length === 8),
    );
  });

  void test("identity: as n grows, no unit drawn moves or changes group", () => {
    const cases: [string, Record<string, unknown>, string[]][] = [
      ["hemicycle", chamber(), ["yea", "nay"]],
      [
        "grid",
        {
          arrangement: "grid",
          total: 100,
          groups: [
            { count: 57, name: "yes" },
            { count: 43, name: "no" },
          ],
          threshold: 50,
        },
        ["yes", "no"],
      ],
      [
        "sampled",
        {
          ...SLITS,
          groups: [
            { count: 300, name: "early" },
            { count: 1700, name: "late" },
          ],
        },
        ["early", "late"],
      ],
    ];
    for (const [name, props, groups] of cases) {
      const counts = [1, 13, 50, 99.5, 260, 300, 434, 2000].filter(
        (n) => n <= (props.total as number),
      );
      const frames = counts.map((n) => draw({ ...props, n }));
      for (const f of frames) {
        assert.deepEqual(errors(f), [], name);
      }
      // Each unit at a smaller count stands where it stands at every
      // larger one, in the same group.
      for (let i = 0; i + 1 < frames.length; i++) {
        for (const g of groups) {
          const a = units(frames[i]!, g);
          const b = units(frames[i + 1]!, g);
          assert.ok(a.length <= b.length, `${name} ${g}`);
          a.forEach((p, k) =>
            samePoint(p, b[k]!, `${name} ${g} unit ${k + 1}`),
          );
        }
      }
      // The node's box holds still, whatever the count.
      const boxes = frames.map((f) => f.nodes.get("c")!.box);
      for (const b of boxes) {
        near(b.x0, boxes[0]!.x0);
        near(b.y1, boxes[0]!.y1);
      }
      // And the anchors say where every unit goes, drawn or not.
      const first = frames[0]!.nodes.get("c")!.anchors;
      const last = frames.at(-1)!;
      const all = groups.flatMap((g) => units(last, g));
      all.forEach((p, k) =>
        samePoint(first[`unit${k + 1}`]!, p, `${name} anchor ${k + 1}`),
      );
    }
  });

  void test("identity in stacks and piles: discs and columns only grow", () => {
    const stack = (n: number) =>
      draw({ arrangement: "stack", n, total: 30, per: 10, color: "gold" });
    const edges = (f: Frame) => keyed(f, "units/fill/edge")[0]?.path ?? [];
    const a = edges(stack(7));
    const b = edges(stack(23));
    assert.equal(a.length, 7);
    assert.equal(b.length, 23);
    a.forEach((sub, k) =>
      assert.deepEqual(sub.pts, b[k]!.pts, `disc ${k + 1}`),
    );
    // Each stack's top disc shows its face; the rest are covered.
    assert.equal(keyed(stack(23), "units/fill/face")[0]!.path.length, 3);
    const pile = (n: number) =>
      draw({ ...SLITS, total: 600, bins: 30, width: 8, height: 3, n });
    const runs = (f: Frame) =>
      new Map(
        keyed(f, "units/fill")[0]!.path.map((s) => [
          s.pts[0]!.toFixed(6),
          [s.pts[1]!, s.pts[5]!] as const,
        ]),
      );
    const early = runs(pile(80));
    const later = runs(pile(600));
    // A column, once begun, starts where it did and only rises.
    for (const [x, [lo, hi]] of early) {
      const now = later.get(x);
      assert.ok(now !== undefined, `column at ${x}`);
      near(now[0], lo);
      assert.ok(now[1] >= hi - 1e-9);
    }
    assert.deepEqual(warnings(pile(600)), []);
  });

  void test("a fraction of a unit eases the next one in, and only it", () => {
    const at = (n: number) => draw({ arrangement: "grid", n, total: 20 });
    assert.equal(keyed(at(10), "units/next").length, 0);
    const half = keyed(at(10.5), "units/next")[0]!;
    const most = keyed(at(10.9), "units/next")[0]!;
    const whole = keyed(at(10), "units/fill")[0]!;
    assert.ok(half.width < most.width && most.width < whole.width);
    assert.ok(half.opacity < 1);
    assert.equal(units(at(10.5), "units").length, 10);
    // A disc drops onto its stack rather than growing.
    const disc = (n: number) =>
      boxOf(keyed(draw({ arrangement: "stack", n, total: 10 }), "units/next"));
    assert.ok(disc(5.2).y0 > disc(5.8).y0);
  });

  void test("hemicycle: rows on concentric arcs, filled by angle into wedges", () => {
    const f = draw(chamber());
    const seats = [...units(f, "yea"), ...units(f, "nay")];
    const r = keyed(f, "yea/fill")[0]!.width / 2;
    // The arcs' middle: level with the lowest seats, halfway across.
    const box = boxOf(keyed(f, "yea/fill").concat(keyed(f, "nay/fill")));
    const cx = (box.x0 + box.x1) / 2;
    const cy = box.y0;
    const radii = [
      ...new Set(seats.map(([x, y]) => Math.hypot(x - cx, y - cy).toFixed(3))),
    ].map(Number);
    assert.ok(radii.length >= 10 && radii.length <= 14, `${radii.length} rows`);
    const inner = Math.min(...radii);
    const outer = Math.max(...radii);
    near(inner / outer, 0.4, 0.01);
    // Every seat on or above the floor, and none touching another.
    for (const [, y] of seats) {
      assert.ok(y >= cy - 1e-6);
    }
    let closest = Infinity;
    for (let i = 0; i < seats.length; i++) {
      for (let j = i + 1; j < seats.length; j++) {
        closest = Math.min(
          closest,
          Math.hypot(seats[i]![0] - seats[j]![0], seats[i]![1] - seats[j]![1]),
        );
      }
    }
    assert.ok(closest > 2 * r, `seats ${closest} apart, ${2 * r} across`);
    // Seats are taken left to right by angle: every yea seat is left of,
    // or level in angle with, every nay seat.
    const angle = ([x, y]: Vec) => Math.atan2(y - cy, x - cx);
    const leastYea = Math.min(...units(f, "yea").map(angle));
    const mostNay = Math.max(...units(f, "nay").map(angle));
    assert.ok(leastYea >= mostNay - 1e-9);
    // Outer rows hold more seats than inner ones.
    const perRow = radii
      .sort((a, b) => a - b)
      .map(
        (rad) =>
          seats.filter(
            ([x, y]) => Math.abs(Math.hypot(x - cx, y - cy) - rad) < 1e-3,
          ).length,
      );
    for (let i = 1; i < perRow.length; i++) {
      assert.ok(perRow[i]! >= perRow[i - 1]!, perRow.join(" "));
    }
    // Group labels stand clear of the seats, and of each other.
    const labels = ["yea", "nay"].map((g) => boxOf(keyed(f, `${g}/label`)));
    for (const label of labels) {
      for (const [x, y] of seats) {
        assert.ok(
          !intersects(label, { x0: x - r, y0: y - r, x1: x + r, y1: y + r }),
          `a label on the seat at ${x},${y}`,
        );
      }
    }
    assert.ok(!intersects(labels[0]!, labels[1]!));
  });

  void test("thresholds: between the seats on a hemicycle, across a grid and a stack, labels clear of their lines", () => {
    // Hemicycle: the mark runs in the gaps, crossing no seat.
    const f = draw(chamber());
    const line = keyed(f, "threshold/line")[0]!;
    const r = keyed(f, "yea/fill")[0]!.width / 2;
    const pts: Vec[] = [];
    for (const sub of line.path) {
      for (let i = 0; i < sub.pts.length; i += 2) {
        pts.push(apply(line.matrix, sub.pts[i]!, sub.pts[i + 1]!));
      }
    }
    const seats = [...units(f, "yea"), ...units(f, "nay")];
    const dist = (p: Vec, a: Vec, b: Vec) => {
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const t = Math.max(
        0,
        Math.min(
          1,
          ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
        ),
      );
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    };
    for (const s of seats) {
      for (let i = 0; i + 1 < pts.length; i++) {
        assert.ok(dist(s, pts[i]!, pts[i + 1]!) > r, "the mark crosses a seat");
      }
    }
    // It stands between seat 290, the last yea, and 291, the first nay.
    const anchors = f.nodes.get("c")!.anchors;
    const out = pts.at(-1)!;
    const cross = (a: Vec, b: Vec) => a[0] * b[1] - a[1] * b[0];
    const box = boxOf(keyed(f, "yea/fill"));
    const mid: Vec = [0, box.y0 + r];
    const rel = (p: Vec): Vec => [p[0] - mid[0], p[1] - mid[1]];
    assert.ok(
      cross(rel(out), rel(anchors.unit290!)) > 0,
      "290 is left of the mark",
    );
    assert.ok(cross(rel(out), rel(anchors.unit291!)) < 0, "291 is right of it");
    const label = boxOf(keyed(f, "threshold/label"));
    assert.ok(
      !pts.some(
        (p) =>
          p[0] > label.x0 &&
          p[0] < label.x1 &&
          p[1] > label.y0 &&
          p[1] < label.y1,
      ),
    );

    // Grid: a count on a row's end is a line straight across; one partway
    // along a row steps round it.
    const grid = (value: number) =>
      draw({
        arrangement: "grid",
        total: 100,
        per: 10,
        threshold: { value, label: "half" },
      });
    const flat = keyed(grid(50), "threshold/line")[0]!;
    assert.equal(flat.path[0]!.pts.length, 8);
    const g50 = grid(50);
    const rows = units(g50, "units");
    const ty = flat.path[0]!.pts[1]!;
    const lineY = apply(flat.matrix, 0, ty)[1];
    assert.ok(lineY > rows[49]![1] && lineY < rows[50]![1]);
    const step = keyed(grid(57), "threshold/line")[0]!;
    assert.equal(step.path[0]!.pts.length, 2 + 3 * 6);
    // Its label stands beside the grid, level with the line, off it.
    const lab = boxOf(keyed(g50, "threshold/label"));
    assert.ok(lab.x0 > boxOf([flat]).x1);
    near((lab.y0 + lab.y1) / 2, lineY, 0.05);

    // Stack: a line across at the level the count reaches.
    const s = draw({
      arrangement: "stack",
      total: 30,
      threshold: { value: 24, label: "enough" },
    });
    const edges = keyed(s, "units/fill/edge")[0]!;
    const coin = (k: number) => {
      const b = pathBounds([edges.path[k]!]);
      return transformBox(edges.matrix, b);
    };
    const sl = boxOf(keyed(s, "threshold/line"));
    // Above the 24th disc's bottom and at or below the 25th's.
    assert.ok(sl.y0 > coin(23).y0 && sl.y0 <= coin(24).y1);
    // A clear band runs beneath it, so it reads across the discs.
    assert.equal(keyed(s, "threshold/backing").length, 1);
    // Several thresholds, keyed in turn, in Bar's shape.
    const two = draw({
      arrangement: "grid",
      total: 100,
      threshold: [
        { value: 25 },
        { value: 75, label: "three quarters", color: "purple" },
      ],
    });
    assert.deepEqual(errors(two), []);
    assert.equal(keyed(two, "threshold1/line").length, 1);
    assert.ok(keyed(two, "threshold2/label").length > 0);
  });

  void test("sampled: unit k is the k-th of a seeded stream, the same at any count and total", () => {
    const at = (over: Record<string, unknown>) =>
      units(draw({ ...SLITS, ...over }), "units");
    const a = at({ n: 400 });
    const b = at({ n: 400 });
    a.forEach((p, k) => samePoint(p, b[k]!, `unit ${k + 1}`));
    const fewer = at({ n: 400, total: 500 });
    fewer.forEach((p, k) =>
      samePoint(p, a[k]!, `unit ${k + 1} with fewer laid out`),
    );
    const other = at({ n: 400, seed: 8 });
    assert.ok(other.some((p, k) => Math.abs(p[0] - a[k]![0]) > 1e-6));
    // The samples follow the density: none where it is 0, most near its peaks.
    const zero = units(
      draw({ ...SLITS, n: 500, distribution: "x > 0 ? 1 : 0" }),
      "units",
    );
    const box = draw({ ...SLITS, n: 500 }).nodes.get("c")!.box;
    const middle = (box.x0 + box.x1) / 2;
    assert.ok(zero.every(([x]) => x >= middle - 1e-6));
    // A density may read a param, and moves with it.
    const f = evaluateScene(
      {
        name: "t",
        params: { w: { value: 2 } },
        camera: {},
        nodes: [
          {
            id: "c",
            use: "UnitChart",
            props: { ...SLITS, n: 50, distribution: "exp(-x^2 * w)" },
          },
        ],
      },
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.deepEqual(errors(f), []);
  });

  void test("refuses what it cannot draw, naming the prop and the fix", () => {
    const refused = (props: Record<string, unknown>, ...want: RegExp[]) => {
      const e = errors(draw(props));
      assert.ok(e.length > 0, `refused: ${JSON.stringify(props)}`);
      for (const w of want) {
        assert.match(e.join("\n"), w);
      }
    };
    refused({ arrangement: "grid" }, /"n"/, /give "n", how many units to draw/);
    refused(
      { n: MAX_UNITS + 1 },
      /at most 5000 units/,
      /let a unit stand for several/,
    );
    refused(
      { total: 100, groups: [{ count: 80 }, { count: 30 }] },
      /"groups"/,
      /add up to 110, more than "total", 100/,
    );
    refused(
      {
        groups: [
          { count: 3, name: "a" },
          { count: 4, name: "a" },
        ],
      },
      /groups\[1\]\.name/,
      /two groups are named "a"/,
    );
    refused(
      { groups: [{ count: 3, name: "threshold" }] },
      /taken by a piece the chart draws/,
    );
    refused(
      { groups: [{ count: 3, name: "unit4" }] },
      /taken by a piece the chart draws/,
    );
    refused(
      { groups: [{ count: 3, name: "Not voting" }] },
      /"label": "Not voting"/,
    );
    refused({ groups: [{ count: 3, colour: "red" }] }, /colour/);
    refused(
      { arrangement: "sampled", n: 10 },
      /"distribution"/,
      /a density in x/,
    );
    refused(
      { n: 10, distribution: "x" },
      /only when "arrangement" is "sampled"/,
    );
    refused({ ...SLITS, threshold: 100 }, /"threshold"/, /places units by x/);
    refused({ ...SLITS, distribution: "0" }, /0 everywhere/);
    refused({ ...SLITS, distribution: "y" }, /"distribution"/);
    refused({ arrangement: "pie", n: 3 }, /arrangement/);
  });

  void test("warns of what it draws otherwise than asked", () => {
    const warned = (props: Record<string, unknown>, want: RegExp) => {
      const f = draw(props);
      assert.deepEqual(errors(f), []);
      assert.match(warnings(f).join("\n"), want);
    };
    warned(
      { n: 120, total: 100 },
      /"n" is 120, more than the 100 places.*"total": 120/,
    );
    warned({ n: -2, total: 10 }, /never below 0/);
    warned(
      { arrangement: "hemicycle", n: 9, per: 3 },
      /"per" is for a grid or stack/,
    );
    warned({ n: 9, bins: 3 }, /"bins" is for a sampled/);
    warned({ ...SLITS, n: 50, distribution: "x" }, /below 0 at x = /);
    warned(
      { ...SLITS, n: 2000, bins: 40, width: 8, height: 2.4 },
      /too close to read as dots; give "height": \d/,
    );
    warned({ arrangement: "stack", n: 5, empty: true }, /"empty"/);
  });

  void test("groups are parts and units anchors: focus, pulse, expressions, Connectors", () => {
    const f = draw(chamber(), [
      { id: "d", use: "Dot", props: { at: { $: "@c.unit12" } } },
      { id: "e", use: "Dot", props: { at: { $: "@c.unit(290)" } } },
      {
        id: "note",
        use: "Box",
        props: { label: "this one" },
        place: { at: "topRight", margin: 0.5 },
      },
      { id: "k", use: "Connector", props: { from: "note", to: "c.unit290" } },
    ]);
    assert.deepEqual(errors(f), []);
    const anchors = f.nodes.get("c")!.anchors;
    const centerOf = (id: string): Vec => {
      const b = f.nodes.get(id)!.box;
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    };
    samePoint(
      centerOf("d").map((v) => Math.round(v * 1e6) / 1e6) as unknown as Vec,
      anchors.unit12!.map((v) => Math.round(v * 1e6) / 1e6) as unknown as Vec,
      "unit12",
    );
    near(centerOf("e")[0], anchors.unit290![0]);
    near(centerOf("e")[1], anchors.unit290![1]);
    const k = boxOf(f.marks.filter((m) => m.node === "k"));
    assert.ok(
      Math.abs(k.x0 - anchors.unit290![0]) < 0.3 ||
        Math.abs(k.y0 - anchors.unit290![1]) < 0.3,
    );
    for (const name of ["yea", "nay", "threshold"]) {
      const lit = partMarks("c", name, f.nodes.get("c")!, f.marks);
      assert.ok(
        typeof lit !== "string",
        `${name}: ${typeof lit === "string" ? lit : ""}`,
      );
      assert.ok(lit.every((m) => m.key.startsWith(`c/${name}/`)));
    }
    // Listing its parts says the run of units as its ends, not 435 points.
    const listed = listParts(f, ["c"]);
    assert.match(
      listed,
      /anchors: unit1 -?[\d.]+,-?[\d.]+ … unit435 -?[\d.]+,-?[\d.]+ \(435\)/,
    );
    assert.ok(listed.length < 2000, `${listed.length} characters`);
    // A focus on a group, a pulse on a group and a focus on one unit play.
    const start: Beat["script"] = [
      {
        add: {
          id: "c",
          use: "UnitChart",
          props: chamber(),
          place: { at: "center" },
        },
      },
    ];
    const play = (steps: Step[]) => {
      const p = new Player(shaper);
      p.push({
        id: "b1",
        library: STANDARD_COMPONENTS,
        beat: { script: start },
      });
      p.push({
        id: "b2",
        library: STANDARD_COMPONENTS,
        beat: { script: steps },
      });
      return p;
    };
    for (const step of [
      { focus: "c.nay", at: "these" },
      { pulse: "c.yea", at: "these" },
      { focus: "c.unit290", at: "these" },
    ] as Step[]) {
      const p = play([{ say: "Look at these seats." }, step]);
      const end = p.frame(1, p.schedule(1).duration, "alone");
      assert.deepEqual(
        end.issues.filter((i) => i.severity === "error"),
        [],
      );
    }
    const focused = play([
      { say: "Look at these seats." },
      { focus: "c.nay", at: "these" },
    ]);
    const end = focused.frame(1, focused.schedule(1).duration, "alone");
    const yea = keyed(end, "yea/fill")[0]!;
    const nay = keyed(end, "nay/fill")[0]!;
    assert.ok(
      yea.opacity < nay.opacity,
      `${yea.opacity} dimmed, ${nay.opacity} lit`,
    );
  });

  void test("reads in both themes: units, faint places, thresholds and labels", () => {
    const f = draw({
      arrangement: "grid",
      n: 60,
      total: 100,
      groups: ["a", "b", "c", "d", "e", "f"].map((name) => ({
        count: 10,
        name,
        label: name,
      })),
      threshold: { value: 30, label: "line" },
    });
    assert.deepEqual(errors(f), []);
    const page = {
      dark: parseColor(BACKGROUND),
      light: parseColor(LIGHT_BACKGROUND),
    };
    for (const [look, bg] of [
      [DARK, page.dark],
      [LIGHT, page.light],
    ] as const) {
      const theme = look.light ? "light" : "dark";
      for (const g of ["a", "b", "c", "d", "e", "f"]) {
        const m = keyed(f, `${g}/fill`)[0]!;
        const c = contrast(paintFor(m, look)(m.stroke!), bg);
        assert.ok(c > FAINT_CONTRAST + 0.5, `group ${g} in ${theme}: ${c}`);
        const label = keyed(f, `${g}/label`).find((x) => x.fill !== null)!;
        const lc = contrast(paintFor(label, look)(label.fill!), bg);
        assert.ok(lc > 2.5, `label ${g} in ${theme}: ${lc}`);
      }
      const line = keyed(f, "threshold/line")[0]!;
      assert.ok(
        contrast(paintFor(line, look)(line.stroke!), bg) > 2.5,
        `threshold in ${theme}`,
      );
      // An empty place is seen through: faint, never solid.
      const empty = keyed(f, "empty")[0]!;
      assert.ok(empty.opacity <= 0.35);
      // The band beneath a threshold is the page's own color.
      const backing = keyed(f, "threshold/backing")[0]!;
      const bc = contrast(paintFor(backing, look)(backing.stroke!), bg);
      near(bc, 1, 0.05);
    }
  });
});
