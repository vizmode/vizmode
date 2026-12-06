import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { apply } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const mir: SceneNode = {
  id: "mir",
  use: "Code",
  props: {
    lang: "text",
    source: [
      "bb0: _1 = vec![1, 2, 3]",
      "bb1: _3 = &_1",
      "     _2 = index(move _3, 0)",
      "bb2: _4 = &mut _1",
      "     push(move _4, 4)",
      "bb3: _5 = &(*_2)",
      "     print(move _5)",
      "bb4: drop(_1)",
    ].join("\n"),
  },
  place: { at: "left", margin: 0.6 },
};

function spans(props: Record<string, unknown>): SceneNode {
  return { id: "spans", use: "Spans", props: { code: "mir", ...props } };
}

function run(
  nodes: SceneNode[],
  params: Record<string, number | boolean> = {},
): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes,
      params: Object.fromEntries(
        Object.entries(params).map(([k, v]) => [k, { value: v }]),
      ),
      camera: {},
    },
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

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(m !== undefined, `no ${key}; have ${keys(f).join(", ")}`);
  return m;
}

function keys(f: Frame): string[] {
  return f.marks.filter((m) => m.node === "spans").map((m) => m.key);
}

/** A bar's two ends in scene space, as drawn: start, then end. */
function ends(f: Frame, key: string): [Vec, Vec] {
  const m = mark(f, key);
  const pts = m.path[0]!.pts;
  const n = pts.length;
  return [
    apply(m.matrix, pts[0]!, pts[1]!),
    apply(m.matrix, pts[n - 2]!, pts[n - 1]!),
  ];
}

function line(f: Frame, n: number): Box {
  return f.nodes.get("mir")!.parts[`l${n}`]!;
}

void suite("Spans", () => {
  void test("a span covers its lines whole, beside the panel, from its first line toward its last", () => {
    const f = run([mir, spans({ columns: [{ label: "_2", from: 6, to: 3 }] })]);
    assert.deepEqual(errors(f), []);
    const [start, end] = ends(f, "spans/_2/bar");
    const panel = f.nodes.get("mir")!.box;
    assert.ok(start[0] > panel.x1, "beside the panel");
    assert.equal(start[0], end[0], "upright");
    // Drawn from line 6 up to line 3, its round caps inside their rows.
    const half = mark(f, "spans/_2/bar").width / 2;
    assert.ok(start[1] < end[1], "from 6 toward 3");
    assert.ok(start[1] - half >= line(f, 6).y0 - 1e-9);
    assert.ok(start[1] - half < line(f, 6).y0 + 0.1, "to the bottom of 6");
    assert.ok(end[1] + half <= line(f, 3).y1 + 1e-9);
    assert.ok(end[1] + half > line(f, 3).y1 - 0.1, "to the top of 3");
  });

  void test("a span of one line is that line's height, and a fractional end stops partway", () => {
    const one = run([mir, spans({ columns: [{ label: "a", from: 4 }] })]);
    const [a, b] = ends(one, "spans/a/bar");
    const row = line(one, 4);
    assert.ok(a[1] < row.y1 && a[1] > row.y0 && b[1] < row.y1 && b[1] > row.y0);
    assert.ok(Math.abs(a[1] - b[1]) > 0.1, "not a dot");
    const length = (to: number) => {
      const f = run([mir, spans({ columns: [{ label: "a", from: 2, to }] })]);
      const [s, e] = ends(f, "spans/a/bar");
      return Math.abs(s[1] - e[1]);
    };
    const pitch = line(one, 4).y1 - line(one, 5).y1;
    assert.ok(Math.abs(length(5.5) - (length(5) + length(6)) / 2) < 1e-9);
    assert.ok(Math.abs(length(6) - length(5) - pitch) < 1e-9);
  });

  void test("an end read from a param moves the bar", () => {
    const column = { label: "L0", from: 2, to: { $: "print ? 6 : 3" } };
    const on = run([mir, spans({ columns: [column] })], { print: true });
    const off = run([mir, spans({ columns: [column] })], { print: false });
    assert.deepEqual(errors(on), []);
    assert.ok(ends(on, "spans/L0/bar")[1][1] < ends(off, "spans/L0/bar")[1][1]);
  });

  void test("columns stand side by side with their headers above the panel, and on the left when asked", () => {
    const f = run([
      mir,
      spans({
        columns: [
          { label: "_2", from: 3, to: 6 },
          { label: "L0", from: 2, to: 6 },
        ],
      }),
    ]);
    const x0 = ends(f, "spans/_2/bar")[0][0];
    const x1 = ends(f, "spans/L0/bar")[0][0];
    assert.ok(x1 - x0 >= 0.55 - 1e-9, "spaced");
    const panel = f.nodes.get("mir")!.box;
    const header = f.marks.filter((m) => m.key.startsWith("spans/L0/label"));
    assert.ok(header.length > 0);
    for (const g of header) {
      const p = apply(g.matrix, g.path[0]!.pts[0]!, g.path[0]!.pts[1]!);
      assert.ok(p[1] > panel.y1, "above the panel");
    }
    const left = run([
      { ...mir, place: { at: "right", margin: 0.6 } },
      spans({
        side: "left",
        columns: [
          { label: "_2", from: 3, to: 6 },
          { label: "L0", from: 2, to: 6 },
        ],
      }),
    ]);
    const lp = left.nodes.get("mir")!.box;
    const l0 = ends(left, "spans/_2/bar")[0][0];
    const l1 = ends(left, "spans/L0/bar")[0][0];
    assert.ok(l0 < lp.x0 && l1 < l0, "outward from the panel");
  });

  void test("columns are named by their labels, or numbered, and are parts to focus and connect to", () => {
    const f = run([
      mir,
      spans({
        columns: [
          { label: "_2", from: 3, to: 6 },
          { label: "'a", from: 1, to: 2 },
          {
            label: "rax",
            spans: [
              { from: 1, to: 2 },
              { from: 4, to: 5, name: "v3" },
            ],
          },
        ],
      }),
      {
        id: "note",
        use: "Text",
        props: { text: "loan" },
        place: { at: "right", margin: 0.6 },
      },
      {
        id: "c",
        use: "Connector",
        props: { from: "note", to: "spans._2" },
      },
    ]);
    assert.deepEqual(errors(f), []);
    assert.ok(keys(f).includes("spans/c2/bar"), "a label that is no name");
    assert.ok(keys(f).includes("spans/rax/rax_1"));
    assert.ok(keys(f).includes("spans/rax/v3"));
    const part = f.nodes.get("spans")!.parts._2!;
    const [s, e] = ends(f, "spans/_2/bar");
    assert.ok(part.y0 <= e[1] && part.y1 >= s[1], "the column's box");
  });

  void test("each column can arrive on its own word", () => {
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { add: mir },
        { say: "The variable, then its loan." },
        {
          add: spans({
            columns: [
              { label: "_2", from: 3, to: 6 },
              { label: "L0", from: 2, to: 6 },
            ],
          }),
          at: ["variable", "loan"],
        },
      ],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.cues.at(-1)!.stagger!.items, [
      ["spans._2"],
      ["spans.L0"],
    ]);
  });

  void test("a span scrolled out of view is clipped to the shown lines, or hidden with a warning", () => {
    const shown = { ...mir, props: { ...mir.props, show: [3, 6] } };
    const f = run([
      shown,
      spans({
        columns: [
          { label: "a", from: 1, to: 4 },
          { label: "b", from: 7, to: 8 },
        ],
      }),
    ]);
    const [top] = ends(f, "spans/a/bar");
    assert.ok(Math.abs(top[1] - line(f, 3).y1) < 1e-9, "stops at line 3");
    assert.equal(mark(f, "spans/b/bar").opacity, 0);
    assert.deepEqual(warnings(f), [
      'node "spans": prop "columns[1]": the span from line 7 to 8 lies outside the lines shown, 3 to 6, so it is not drawn',
    ]);
  });

  void test("mistakes are named for the author", () => {
    const notCode = run([
      { id: "box", use: "Box", props: { label: "x" } },
      {
        id: "spans",
        use: "Spans",
        props: { code: "box", columns: [{ from: 1 }] },
      },
    ]);
    assert.deepEqual(errors(notCode), [
      'node "spans": prop "code": "box" has no numbered lines to run beside: Spans stands beside a Code node',
    ]);
    const both = run([
      mir,
      spans({ columns: [{ from: 1, spans: [{ from: 2 }] }] }),
    ]);
    assert.match(
      errors(both).join("\n"),
      /give a column either "from" \(and "to"\) for one range, or "spans"/,
    );
    const twice = run([
      mir,
      spans({
        columns: [
          { label: "x", from: 1 },
          { label: "x", from: 2 },
        ],
      }),
    ]);
    assert.deepEqual(errors(twice), [
      'node "spans": prop "columns[1]": two columns are named "x"; give one of them a "name" of its own',
    ]);
  });
});
