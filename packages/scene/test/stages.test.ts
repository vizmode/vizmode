import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { RGBA } from "../src/color.ts";
import { parseColor } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds, pathLength } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function scene(nodes: SceneNode[], extra: Partial<Scene> = {}): Scene {
  return { name: "test", nodes, params: {}, camera: {}, ...extra };
}

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(scene(nodes), STANDARD_COMPONENTS, shaper);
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

function mark(f: { marks: readonly Mark[] }, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(
    m !== undefined,
    `no mark ${key}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  return m;
}

/** Where a set of marks is drawn, in scene space. */
function drawn(marks: readonly Mark[]): Box {
  assert.ok(marks.length > 0, "nothing drawn");
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

/** The marks under a key path: "list/s3/text" is every glyph of row 3's text. */
function under(f: { marks: readonly Mark[] }, prefix: string): Mark[] {
  return f.marks.filter(
    (m) => m.key === prefix || m.key.startsWith(`${prefix}/`),
  );
}

function center(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

/** The paint of a text: its first glyph's fill. */
function ink(f: Frame, prefix: string): RGBA {
  const glyph = under(f, prefix).find((m) => m.glyph !== undefined);
  assert.ok(
    glyph?.fill !== undefined && glyph.fill !== null,
    `no text at ${prefix}`,
  );
  return glyph.fill;
}

function sameColor(a: RGBA, b: string): boolean {
  const c = parseColor(b);
  return [0, 1, 2].every((i) => Math.abs(a[i]! - c[i]!) < 0.01);
}

const STEPS = [
  "Boil the water",
  "Warm the pot",
  "Add the leaves",
  "Pour, and wait",
  "Strain into cups",
];

function checklist(props: Record<string, unknown>): SceneNode {
  return { id: "list", use: "Checklist", props: { steps: STEPS, ...props } };
}

void suite("Checklist", () => {
  void test("puts every number in a badge of one size in one column, so the digits line up", () => {
    const steps = Array.from({ length: 12 }, (_, i) => `step ${i + 1}`);
    const f = run({ id: "list", use: "Checklist", props: { steps } });
    assert.deepEqual(errors(f), []);
    const one = drawn([mark(f, "list/s1/badge")]);
    const twelve = drawn([mark(f, "list/s12/badge")]);
    near(one.x0, twelve.x0);
    near(one.x1 - one.x0, twelve.x1 - twelve.x0);
    // "12" sits inside its badge, centered on it.
    const digits = drawn(under(f, "list/s12/number"));
    assert.ok(digits.x0 > twelve.x0 && digits.x1 < twelve.x1);
    near(center(digits)[0], center(twelve)[0], 0.02);
    // The rows' texts start at one x.
    near(
      drawn(under(f, "list/s1/text")).x0,
      drawn(under(f, "list/s12/text")).x0,
      0.05,
    );
  });

  void test("checks the steps before current, highlights current, and leaves the rest", () => {
    const f = run(checklist({ current: 3 }));
    assert.deepEqual(errors(f), []);
    assert.equal(mark(f, "list/s1/check").opacity, 1);
    assert.equal(mark(f, "list/s2/check").opacity, 1);
    // A step not yet done keeps its check, undrawn, as the same mark.
    assert.equal(mark(f, "list/s3/check").opacity, 0);
    assert.equal(mark(f, "list/s5/check").opacity, 0);
    near(
      center(drawn([mark(f, "list/highlight")]))[1],
      center(drawn([mark(f, "list/s3/badge")]))[1],
      0.02,
    );
    assert.ok(sameColor(ink(f, "list/s3/text"), "ink"), "current reads in ink");
    assert.ok(sameColor(ink(f, "list/s1/text"), "ink"), "done reads in full");
    assert.ok(sameColor(ink(f, "list/s5/text"), "gray-light"));
  });

  void test("a finished list reads as done, not disabled: every step in ink, every check in its color", () => {
    const f = run(checklist({ current: STEPS.length + 1 }));
    assert.deepEqual(errors(f), []);
    STEPS.forEach((_, i) => {
      const row = `list/s${i + 1}`;
      assert.ok(sameColor(ink(f, `${row}/text`), "ink"), `${row} in ink`);
      assert.equal(mark(f, `${row}/check`).opacity, 1);
      const badge = mark(f, `${row}/badge`).fill;
      assert.ok(badge !== null && badge !== undefined);
      assert.ok(sameColor(badge, "green"), `${row}'s badge is the done color`);
    });
    // A done color of one's own is kept.
    const own = run(checklist({ current: STEPS.length + 1, done: "blue" }));
    assert.ok(sameColor(mark(own, "list/s1/badge").fill!, "blue"));
  });

  void test("between two steps, the highlight is between their rows and the check half drawn", () => {
    const whole = run(checklist({ current: 3 }));
    const half = run(checklist({ current: 2.5 }));
    const y = (f: Frame, k: string) =>
      center(drawn([mark(f, `list/${k}/badge`)]))[1];
    const hy = center(drawn([mark(half, "list/highlight")]))[1];
    near(hy, (y(half, "s2") + y(half, "s3")) / 2, 0.02);
    const full = pathLength(mark(whole, "list/s2/check").path);
    const part = pathLength(mark(half, "list/s2/check").path);
    assert.ok(part > 0 && part < full, `${part} of ${full}`);
  });

  void test("holds its box still whichever step is current, and none", () => {
    const boxes = [0, 1, 3, 6].map(
      (current) => run(checklist({ current })).nodes.get("list")!.box,
    );
    for (const b of boxes) {
      assert.deepEqual(b, boxes[0]);
    }
  });

  void test("each step is a part another node can sit beside", () => {
    const f = run(checklist({}), {
      id: "note",
      use: "Text",
      props: { text: "here" },
      place: { beside: "list.s4", side: "right" },
    });
    assert.deepEqual(errors(f), []);
    const row = drawn(under(f, "list/s4"));
    near(center(f.nodes.get("note")!.box)[1], center(row)[1], 0.02);
  });

  void test("names a step by its own name, and brings steps in one by one", () => {
    const steps = ["Boil", { text: "Steep", name: "steep" }];
    const f = run({ id: "list", use: "Checklist", props: { steps } });
    assert.deepEqual(errors(f), []);
    mark(f, "list/steep/badge");
    assert.deepEqual(
      STANDARD_COMPONENTS.get("Checklist")!.arrivals!({ steps }),
      ["s1", "steep"],
    );
  });

  void test("warns of a current past the steps, a list too tall, and a name used twice", () => {
    assert.match(
      warnings(run(checklist({ current: 9 }))).join("\n"),
      /"current" is 9, but there are 5 steps; give 1 to 5 for the step under way, 6 once all are done/,
    );
    const many = Array.from({ length: 24 }, (_, i) => `step ${i + 1}`);
    assert.match(
      warnings(
        run({ id: "list", use: "Checklist", props: { steps: many } }),
      ).join("\n"),
      /its 24 steps stand [\d.]+ tall, more than the 7.4 the frame has above the captions; give "size": 0\.\d+/,
    );
    const twice = run({
      id: "list",
      use: "Checklist",
      props: {
        steps: [
          { text: "a", name: "x" },
          { text: "b", name: "x" },
        ],
      },
    });
    assert.match(
      errors(twice).join("\n"),
      /two of its steps are named "x"; give each its own "name"/,
    );
    assert.deepEqual(warnings(run(checklist({ current: 6 }))), []);
  });

  void test("wraps its steps to the width it is given (#154)", () => {
    // Reported as wrapping at about 6 units with a width of 9.5. Each
    // step's lines reach close to the width's right edge, and no
    // further, at every width.
    const steps = [
      "Measure the river's flow at three points along its course",
      "Compare each reading with the long-run average for the season",
      "Flag any station whose reading falls more than two deviations low",
    ];
    for (const width of [6, 9.5, 11]) {
      const f = run({ id: "list", use: "Checklist", props: { steps, width } });
      assert.deepEqual(warnings(f), []);
      const right = Math.max(
        ...under(f, "list")
          .filter((m) => m.glyph !== undefined && /\/text\//.test(m.key))
          .map((m) => transformBox(m.matrix, pathBounds(m.path)).x1),
      );
      assert.ok(right <= width / 2 + 1e-6, `${width}: ${right}`);
      // Short of the edge by less than the longest word, "deviations".
      assert.ok(right > width / 2 - 1.8, `${width}: ${right}`);
    }
  });
});

const EGGS = [
  { label: "runny", to: 3 },
  { label: "glossy", to: 5.5 },
  { label: "just set", to: 7 },
  { label: "dry", to: 10 },
];

function eggs(props: Record<string, unknown>): SceneNode {
  return {
    id: "eggs",
    use: "Scale",
    props: { stages: EGGS, width: 10, ...props },
  };
}

void suite("Scale", () => {
  void test("gives each stage the width of the values it spans, and puts the marker at the value", () => {
    const f = run(eggs({ value: 6.4 }));
    assert.deepEqual(errors(f), []);
    const runny = drawn([mark(f, "eggs/s1/band")]);
    const set = drawn([mark(f, "eggs/s3/band")]);
    // 3 of 10 and 1.5 of 10 of a scale 10 wide, less the seams.
    near(runny.x1 - runny.x0, 3, 0.05);
    near(set.x1 - set.x0, 1.5, 0.06);
    const needle = drawn([mark(f, "eggs/marker/needle")]);
    near(center(needle)[0], runny.x0 + 6.4, 0.03);
    near(f.nodes.get("eggs")!.anchors.marker![0], runny.x0 + 6.4, 0.03);
  });

  void test("lights the stage the marker is in, or every stage reached", () => {
    const f = run(eggs({ value: 6.4 }));
    assert.ok(sameColor(ink(f, "eggs/s3/label"), "ink"));
    assert.ok(sameColor(ink(f, "eggs/s1/label"), "gray"));
    assert.ok(sameColor(ink(f, "eggs/s4/label"), "gray"));
    const r = run(eggs({ value: 6.4, lit: "reached" }));
    for (const k of ["s1", "s2", "s3"]) {
      assert.ok(sameColor(ink(r, `eggs/${k}/label`), "ink"), k);
    }
    assert.ok(sameColor(ink(r, "eggs/s4/label"), "gray"));
  });

  void test("hands the light on across an edge rather than flicking it", () => {
    const lit = (v: number, k: string) =>
      ink(run(eggs({ value: v })), `eggs/${k}/label`)[0];
    // On the edge between glossy and just set, both are half lit.
    near(lit(5.5, "s2"), lit(5.5, "s3"), 0.01);
    assert.ok(lit(5.5, "s2") < lit(4, "s2") && lit(5.5, "s2") > lit(4, "s3"));
  });

  void test("holds its box still as the marker moves", () => {
    const a = run(eggs({ value: 0, label: "now" })).nodes.get("eggs")!.box;
    const b = run(eggs({ value: 10, label: "now" })).nodes.get("eggs")!.box;
    assert.deepEqual(a, b);
  });

  void test("each stage counts 1 from 0 when no stage says where it ends", () => {
    const f = run({
      id: "s",
      use: "Scale",
      props: { stages: ["a", "b", "c", "d"], value: 2.5, width: 8 },
    });
    near(f.nodes.get("s")!.anchors.marker![0], 1, 1e-6);
  });

  void test("warns of a value off the scale", () => {
    assert.match(
      warnings(run(eggs({ value: 12 }))).join("\n"),
      /"value" is 12, outside the scale's 0 to 10, so the marker stops at its end/,
    );
  });

  void test("warns when the moved labels need more room than the scale is wide", () => {
    const f = run({
      id: "s",
      use: "Scale",
      props: {
        stages: [
          { label: "germination", to: 1 },
          { label: "first roots", to: 2 },
          { label: "true leaves", to: 3 },
        ],
        width: 3,
      },
    });
    assert.match(
      warnings(f).join("\n"),
      /the stages' labels too wide for their stages, moved below them, need [\d.]+ across, more than the scale's width, so they reach past its ends; give "width": [\d.]+/,
    );
  });

  void test("moves a label that would meet its neighbor's down a row, on a leader", () => {
    const narrow = run({
      id: "s",
      use: "Scale",
      props: {
        stages: [
          { label: "germination", to: 1 },
          { label: "first roots", to: 2 },
          { label: "shoot", to: 12 },
        ],
        width: 6,
      },
    });
    assert.deepEqual(errors(narrow), []);
    assert.deepEqual(warnings(narrow), []);
    const box = (k: string) =>
      drawn(narrow.marks.filter((m) => m.key.startsWith(`s/${k}/label`)));
    const [g, r, s] = [box("s1"), box("s2"), box("s3")];
    // "germination" and "first roots" would meet, so the one that
    // overhangs its stage more moves below the row; the other would then
    // stand over its leader, so it moves too, and they keep their order.
    // "shoot" stays under its stage.
    assert.ok(g.y1 < s.y0 && r.y1 < s.y0, "moved below the row");
    assert.ok(g.x1 < r.x0, "in order, apart");
    for (const k of ["s1", "s2"]) {
      const l = drawn([mark(narrow, `s/${k}/leader`)]);
      const stage = drawn([mark(narrow, `s/${k}/band`)]);
      assert.ok(l.x0 <= stage.x1 && l.x1 >= stage.x0, `${k}'s leader`);
    }
    assert.ok(!narrow.marks.some((m) => m.key === "s/s3/leader"));
  });

  void test("a label reaching a little past its stage, into room no other wants, stays", () => {
    // The last stage is narrower than its label, which reaches past the
    // scale's end, as "coughed up" did in an owl's digestion.
    const f = run({
      id: "s",
      use: "Scale",
      props: {
        stages: [
          { label: "digesting", to: 6 },
          { label: "pellet waits", to: 14 },
          { label: "coughed up", to: 18 },
        ],
        width: 6.2,
      },
    });
    assert.ok(!f.marks.some((m) => m.key.endsWith("/leader")));
  });

  void test("a stage left unlabeled on purpose gets no leader", () => {
    const f = run({
      id: "s",
      use: "Scale",
      props: {
        stages: [
          { label: "", to: 0.25 },
          { label: "shell gland", to: 24.5 },
          { label: "", to: 25 },
        ],
        width: 6,
      },
    });
    assert.deepEqual(warnings(f), []);
    assert.ok(!f.marks.some((m) => m.key.endsWith("/leader")));
  });

  void test("refuses stages out of order", () => {
    const backwards = run(
      eggs({
        stages: [
          { label: "a", to: 3 },
          { label: "b", to: 2 },
        ],
      }),
    );
    assert.match(
      errors(backwards).join("\n"),
      /stage "b" ends at 2, which is not past where "a" ends, 3/,
    );
  });
});

const CLOCKS = [
  { date: -1500, label: "water clocks" },
  { date: 1283, label: "tower clocks" },
  { date: 1656, label: "pendulum" },
  { date: 1761, label: "chronometer" },
  { date: 1927, label: "quartz" },
];

function clocks(props: Record<string, unknown>): SceneNode {
  return {
    id: "tl",
    use: "Timeline",
    props: { events: CLOCKS, breaks: [[-1400, 1200]], ...props },
  };
}

void suite("Timeline", () => {
  void test("lays dates to scale, with a break cutting the empty stretch out", () => {
    const f = run(clocks({}));
    assert.deepEqual(errors(f), []);
    const x = (k: number) => center(drawn([mark(f, `tl/e${k}/dot`)]))[0];
    // Past the break, the axis keeps one scale.
    near((x(4) - x(3)) / (x(3) - x(2)), (1761 - 1656) / (1656 - 1283), 1e-6);
    // The break is drawn, and the first event sits before it.
    const cut = drawn(under(f, "tl/axis/break1a"));
    assert.ok(x(1) < cut.x0 && cut.x1 < x(2));
  });

  void test("alternates labels above and below the axis, the dates nearest it", () => {
    const f = run(clocks({}));
    const label = (k: number) => center(drawn(under(f, `tl/e${k}/label`)));
    const date = (k: number) => center(drawn(under(f, `tl/e${k}/date`)));
    assert.ok(label(1)[1] > 0 && label(2)[1] < 0 && label(3)[1] > 0);
    assert.ok(date(1)[1] < label(1)[1], "above, the date is under the label");
    assert.ok(date(2)[1] > label(2)[1], "below, the date is over the label");
    // With no "current", every event is shown, plainly.
    assert.ok(sameColor(ink(f, "tl/e5/date"), "blue-light"));
    assert.ok(sameColor(ink(f, "tl/e5/label"), "ink"));
  });

  void test("writes years before the common era as BCE, and the rest as CE beside them", () => {
    const f = run(clocks({}));
    const text = (k: number) =>
      under(f, `tl/e${k}/date`)
        .map((m) => m.glyph ?? "")
        .join("");
    assert.equal(text(1).replace(/\s/g, ""), "1500BCE");
    assert.equal(text(2).replace(/\s/g, ""), "1283CE");
  });

  void test("dims what is past, marks the current event, and hides what is to come", () => {
    const f = run(clocks({ current: 3 }));
    assert.ok(sameColor(ink(f, "tl/e1/label"), "gray"));
    assert.ok(sameColor(ink(f, "tl/e3/label"), "ink"));
    const ahead = under(f, "tl/e4/label").find((m) => m.glyph !== undefined)!;
    assert.equal(ahead.opacity, 0);
    near(
      center(drawn([mark(f, "tl/marker")]))[0],
      center(drawn([mark(f, "tl/e3/dot")]))[0],
    );
    near(
      f.nodes.get("tl")!.anchors.marker![0],
      center(drawn([mark(f, "tl/e3/dot")]))[0],
    );
    const shown = run(clocks({ current: 3, upcoming: "show" }));
    assert.equal(
      under(shown, "tl/e4/label").find((m) => m.glyph !== undefined)!.opacity,
      1,
    );
  });

  void test("holds its box still as events appear", () => {
    const a = run(clocks({ current: 1 })).nodes.get("tl")!.box;
    const b = run(clocks({ current: 5 })).nodes.get("tl")!.box;
    assert.deepEqual(a, b);
  });

  void test("moves a label that would collide out a tier, or across the axis", () => {
    const f = run({
      id: "tl",
      use: "Timeline",
      props: {
        events: [
          { date: 1900, label: "one", side: "above" },
          { date: 1901, label: "two", side: "above" },
          { date: 2000, label: "three" },
        ],
        width: 10,
      },
    });
    assert.deepEqual(errors(f), []);
    const one = drawn(under(f, "tl/e1/label"));
    const two = drawn(under(f, "tl/e2/label"));
    assert.ok(two.y0 > one.y1, "the second goes out a tier above the first");
  });

  void test("refuses an event inside a break, and warns of crowding and disorder", () => {
    assert.match(
      errors(run(clocks({ breaks: [[1200, 1700]] }))).join("\n"),
      /the event "tower clocks" at 1283 lies inside the break \[1200, 1700\]/,
    );
    const crowded = run({
      id: "tl",
      use: "Timeline",
      props: { events: CLOCKS.slice(0, 4).concat({ date: 1762, label: "x" }) },
    });
    assert.match(
      warnings(crowded).join("\n"),
      /too close to tell apart; cut the long stretch between -1500 and 1283 out with "breaks": \[\[-1361, 1144\]\], or give "spacing": "even"/,
    );
    const disorder = run({
      id: "tl",
      use: "Timeline",
      props: { events: [CLOCKS[2], CLOCKS[1]], spacing: "even" },
    });
    assert.match(
      warnings(disorder).join("\n"),
      /its events are out of date order: "tower clocks" \(1283\) comes after "pendulum" \(1656\)/,
    );
  });
});

function bars(props: Record<string, unknown>): SceneNode {
  return {
    id: "bar",
    use: "Bar",
    props: {
      bars: [
        {
          name: "sum",
          stack: [
            { value: 3, label: "size" },
            { value: 4, label: "2·i" },
          ],
        },
        { value: 5, label: "floor" },
      ],
      max: 10,
      height: 5,
      ...props,
    },
  };
}

void suite("Bar", () => {
  void test("grows each bar from the baseline to its value, stacking its pieces", () => {
    const f = run(bars({}));
    assert.deepEqual(errors(f), []);
    const size = drawn([mark(f, "bar/sum/sum_1/fill")]);
    const index = drawn([mark(f, "bar/sum/sum_2/fill")]);
    const floor = drawn([mark(f, "bar/b2/fill")]);
    // Half a unit of value per unit of scale: 5 tall for 10.
    near(size.y1 - size.y0, 1.5, 1e-3);
    near(index.y0, size.y1, 1e-3);
    near(index.y1 - index.y0, 2, 1e-3);
    near(floor.y1 - floor.y0, 2.5, 1e-3);
    near(f.nodes.get("bar")!.anchors.sumTop![1], index.y1, 1e-3);
  });

  void test('"show" fades a bar in its place, and the chart holds still', () => {
    const all = run(bars({}));
    const faded = run(
      bars({
        bars: [
          { name: "sum", value: 7 },
          { value: 5, label: "floor", show: 0.25 },
        ],
      }),
    );
    const hidden = run(
      bars({
        bars: [
          { name: "sum", value: 7 },
          { value: 5, label: "floor", show: false },
        ],
      }),
    );
    assert.deepEqual(errors(faded), []);
    assert.deepEqual(
      drawn(under(faded, "bar/b2")),
      drawn(under(all, "bar/b2")),
      "in its place",
    );
    for (const m of under(faded, "bar/b2")) {
      assert.ok(m.opacity <= 0.25 + 1e-9, `${m.key} at ${m.opacity}`);
    }
    for (const m of under(hidden, "bar/b2")) {
      assert.equal(m.opacity, 0, m.key);
    }
    assert.ok(under(faded, "bar/sum").every((m) => m.opacity === 1));
    assert.deepEqual(hidden.nodes.get("bar")!.box, all.nodes.get("bar")!.box);
  });

  void test("draws a threshold line across at its value", () => {
    const f = run(bars({ threshold: { value: 6, label: "floor" } }));
    const line = drawn([mark(f, "bar/threshold/line")]);
    const base = drawn([mark(f, "bar/baseline")]);
    near(line.y0 - base.y0, 3, 1e-3);
  });

  void test("holds its box still as the values change", () => {
    const a = run(bars({})).nodes.get("bar")!.box;
    const b = run(
      bars({
        bars: [
          {
            name: "sum",
            stack: [
              { value: 9, label: "size" },
              { value: 0.5, label: "2·i" },
            ],
          },
          { value: 1, label: "floor" },
        ],
      }),
    ).nodes.get("bar")!.box;
    assert.deepEqual(a, b);
  });

  void test("lets a piece's label fade when the piece is too thin for it", () => {
    const f = run(
      bars({
        bars: [
          { name: "sum", stack: [{ value: 0.1, label: "size" }, { value: 4 }] },
        ],
      }),
    );
    const label = under(f, "bar/sum/sum_1/label").find(
      (m) => m.glyph !== undefined,
    )!;
    assert.equal(label.opacity, 0);
    assert.deepEqual(warnings(f), []);
  });

  void test("warns of a value off the scale and a label wider than its bar, and refuses a bar with no value", () => {
    assert.match(
      warnings(run(bars({ max: 6 }))).join("\n"),
      /bar "sum" reaches 7, outside the scale's 0 to 6, so it is cut off at the top/,
    );
    assert.match(
      warnings(
        run(
          bars({
            bars: [{ stack: [{ value: 5, label: "a much longer label" }] }],
          }),
        ),
      ).join("\n"),
      /the label "a much longer label" of bar "b1" is wider than the bar, 1.2; give "barWidth": [\d.]+/,
    );
    assert.match(
      errors(run(bars({ bars: [{ label: "empty" }] }))).join("\n"),
      /give the bar either a "value" or a "stack" of contributions, not neither/,
    );
  });
});

void suite("Timer", () => {
  void test("sweeps its hand clockwise from the top as progress runs", () => {
    const hand = (progress: number) => {
      const f = run({ id: "t", use: "Timer", props: { progress } });
      const b = drawn([mark(f, "t/hand")]);
      return center(b);
    };
    assert.ok(hand(0)[1] > 0 && Math.abs(hand(0)[0]) < 1e-6, "up at the start");
    assert.ok(hand(0.25)[0] > 0, "right at a quarter");
    assert.ok(hand(0.5)[1] < 0, "down at half");
    assert.match(
      warnings(run({ id: "t", use: "Timer", props: { progress: 1.5 } })).join(
        "\n",
      ),
      /"progress" is 1.5; it runs from 0, the wait begun, to 1, the wait over/,
    );
  });
});

void suite("staged components' boxes", () => {
  void test("hold what each draws, and fit it when all of it shows", () => {
    // A Bar keeps room over its scale for a value at the top, so only
    // its tallest drawing fills its box.
    const full = bars({
      bars: [{ name: "sum", stack: [{ value: 6 }, { value: 4 }] }],
      threshold: { value: 6, label: "floor" },
    });
    const cases: SceneNode[] = [
      checklist({ current: 3 }),
      eggs({ value: 10, label: "now", numbers: true, unit: " min" }),
      clocks({ current: 5 }),
      full,
    ];
    for (const node of cases) {
      const f = run(node);
      assert.deepEqual(errors(f), []);
      const box = f.nodes.get(node.id)!.box;
      const ink = drawn(
        f.marks.filter((m) => m.node === node.id && m.opacity > 0),
      );
      for (const side of ["x0", "y0", "x1", "y1"] as const) {
        assert.ok(
          Math.abs(box[side] - ink[side]) <= 0.2,
          `${node.use} ${side}: box ${box[side]}, drawn ${ink[side]}`,
        );
      }
    }
  });
});

void suite("staged components in motion", () => {
  void test("a set of current slides the highlight and draws the check over its span", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: { script: [{ add: checklist({ current: 1 }) }] },
    });
    p.push({
      id: "b2",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "Then warm the pot." },
          { set: "list", props: { current: 2 }, over: "line", ease: "linear" },
        ],
      },
    });
    const change = p.schedule(1).changes[0]!;
    const mid = p.frame(1, (change.start + change.end) / 2, "alone");
    const end = p.end(1);
    const y = (f: { marks: readonly Mark[] }, key: string) =>
      center(drawn([mark(f, key)]))[1];
    const hy = y(mid, "list/highlight");
    assert.ok(hy < y(end, "list/s1/badge") && hy > y(end, "list/s2/badge"));
    const check = mark(mid, "list/s1/check");
    assert.ok(check.opacity === 1 || check.opacity === 0);
    assert.ok(
      pathLength(check.path) < pathLength(mark(end, "list/s1/check").path),
    );
  });

  void test("a set that gives a Timer its first progress sweeps it rather than morphing", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: { script: [{ add: { id: "t", use: "Timer", props: {} } }] },
    });
    p.push({
      id: "b2",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "Let it sit a few minutes." },
          { set: "t", props: { progress: 1 }, over: "line", ease: "linear" },
        ],
      },
    });
    const change = p.schedule(1).changes[0]!;
    const mid = p.frame(
      1,
      change.start + (change.end - change.start) / 2,
      "alone",
    );
    // Halfway, the hand points down, as progress 0.5 draws it; a morph
    // between its two ends, both pointing up, would leave it up.
    assert.ok(center(drawn([mark(mid, "t/hand")]))[1] < 0);
  });
});
