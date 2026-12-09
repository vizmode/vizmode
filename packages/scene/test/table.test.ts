import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { FRAME_WIDTH, transformBox } from "../src/geometry.ts";
import { EDGE_ROOM } from "../src/lint.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function table(props: Record<string, unknown>): SceneNode {
  return { id: "t", use: "Table", props };
}

const COMPARE = {
  columns: ["", "C", "Rust"],
  rows: [
    ["Who frees it", "you", "the compiler"],
    ["Use after free", { text: "possible", color: "red" }, "rejected"],
  ],
};

void suite("Table colors", () => {
  void test('"header" bands the header in a color, its words in ink; a cell\'s "fill" tints the cell', () => {
    const f = run(
      table({
        columns: ["Check", "Result"],
        rows: [
          ["lint", { text: "pass", fill: "green" }],
          ["test", { text: "fail", fill: "red" }],
        ],
        header: "teal",
      }),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const band = f.marks.find((m) => m.key === "t/header/band");
    assert.ok(band !== undefined, "a band behind the header");
    const header = drawn(f.marks.filter((m) => m.key.startsWith("t/header/")));
    assert.deepEqual(drawn([band]), header, "across the whole header");
    const words = f.marks.filter(
      (m) => m.key.startsWith("t/header/c1") && m.glyph !== undefined,
    );
    assert.ok(words.length > 0);
    // Ink, not the gray a plain header's words take.
    assert.ok(words.every((m) => m.fill !== null && m.fill[0] > 0.9));
    // Each filled cell's tint lies within its cell, behind its words.
    for (const r of [1, 2]) {
      const fill = f.marks.find((m) => m.key === `t/row${r}/c2/fill`);
      assert.ok(fill !== undefined, `row ${r}'s tint`);
      const cell = f.nodes.get("t")!.parts[`r${r}c2`]!;
      const b = drawn([fill]);
      assert.ok(
        b.x0 >= cell.x0 &&
          b.x1 <= cell.x1 &&
          b.y0 >= cell.y0 &&
          b.y1 <= cell.y1,
      );
    }
    // A plain cell has none.
    assert.equal(
      f.marks.some((m) => m.key === "t/row1/c1/fill"),
      false,
    );
  });
});

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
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

function inside(inner: Box, outer: Box): boolean {
  const e = 1e-6;
  return (
    inner.x0 >= outer.x0 - e &&
    inner.x1 <= outer.x1 + e &&
    inner.y0 >= outer.y0 - e &&
    inner.y1 <= outer.y1 + e
  );
}

function cell(f: Frame, row: string, c: number): Box {
  return drawn(f.marks.filter((m) => m.key.startsWith(`t/${row}/c${c}/`)));
}

void suite("Table", () => {
  void test("the header, rows, columns and cells are parts, each holding its own text", () => {
    const f = run(table(COMPARE));
    assert.deepEqual(errors(f), []);
    const parts = f.nodes.get("t")!.parts;
    for (const name of [
      "header",
      "row1",
      "row2",
      "col1",
      "col3",
      "h2",
      "r1c1",
      "r2c3",
    ]) {
      assert.ok(parts[name] !== undefined, name);
    }
    assert.ok(parts.row1!.y0 >= parts.row2!.y1 - 1e-9, "rows go down");
    assert.ok(parts.header!.y0 >= parts.row1!.y1 - 1e-9, "the header first");
    assert.ok(inside(cell(f, "row2", 3), parts.r2c3!));
    assert.ok(inside(cell(f, "row2", 3), parts.col3!));
    assert.ok(inside(cell(f, "header", 2), parts.h2!));
    // A focus on a row lights that row's marks and no others.
    const lit = partMarks("t", "row2", f.nodes.get("t")!, f.marks);
    assert.ok(typeof lit !== "string");
    assert.ok(lit.every((m) => m.key.startsWith("t/row2/")));
  });

  void test("a column of numbers aligns right, and others left", () => {
    const f = run(
      table({
        columns: ["language", "KB"],
        rows: [
          ["C", 16],
          ["Go", "1,200"],
          ["Rust", "310"],
        ],
      }),
    );
    const rights = [1, 2, 3].map((r) => cell(f, `row${r}`, 2).x1);
    assert.ok(Math.max(...rights) - Math.min(...rights) < 0.02, "right");
    const lefts = [1, 2, 3].map((r) => cell(f, `row${r}`, 1).x0);
    assert.ok(Math.max(...lefts) - Math.min(...lefts) < 0.02, "left");
    const centered = run(
      table({
        columns: [{ label: "n", align: "center" }],
        rows: [["1"], ["1000"]],
      }),
    );
    const mid = (b: Box) => (b.x0 + b.x1) / 2;
    assert.ok(
      Math.abs(
        mid(cell(centered, "row1", 1)) - mid(cell(centered, "row2", 1)),
      ) < 0.02,
    );
  });

  void test("a table too wide for its width wraps its widest column, no narrower than its longest word", () => {
    const long = "a collector, when nothing refers to it any longer at all";
    const f = run(
      table({ columns: ["who", "when"], rows: [["GC", long]], width: 5 }),
    );
    // It wraps as asked, and says which cell and the width that holds
    // it on one line (#160).
    assert.deepEqual(warnings(f), [
      `node "t": prop "width": a cell wraps to fit the table's width: r1c2 "${long}"; a "width" of 8.3 keeps it on one line, or shorten it`,
    ]);
    const box = f.nodes.get("t")!.box;
    assert.ok(Math.abs(box.x1 - box.x0 - 5) < 1e-6, "as wide as asked");
    const one = run(table({ columns: ["who", "when"], rows: [["GC", "x"]] }));
    const h = (fr: Frame) => fr.nodes.get("t")!.parts.row1!;
    assert.ok(h(f).y1 - h(f).y0 > 2 * (h(one).y1 - h(one).y0) - 0.3, "wrapped");
    const narrow = run(
      table({ columns: ["who", "when"], rows: [["GC", long]], width: 1 }),
    );
    assert.match(
      warnings(narrow).join("\n"),
      /the table needs [\d.]+ across for its longest words, more than 1/,
    );
    assert.doesNotMatch(warnings(narrow).join("\n"), /wraps to fit/);
  });

  void test('"width": "fill" spans the frame inside its edges, its columns sharing the room', () => {
    const room = FRAME_WIDTH - 2 * EDGE_ROOM;
    const natural = run(table(COMPARE));
    const fill = run(table({ ...COMPARE, width: "fill" }));
    assert.deepEqual(errors(fill), []);
    assert.deepEqual(warnings(fill), []);
    const box = fill.nodes.get("t")!.box;
    assert.ok(
      Math.abs(box.x1 - box.x0 - room) < 1e-6,
      `${box.x1 - box.x0} wide`,
    );
    // Each column takes an equal share of the spare room.
    const col = (f: Frame, c: number) => {
      const b = f.nodes.get("t")!.parts[`col${c}`]!;
      return b.x1 - b.x0;
    };
    const spare =
      room - (natural.nodes.get("t")!.box.x1 - natural.nodes.get("t")!.box.x0);
    for (const c of [1, 2, 3]) {
      assert.ok(Math.abs(col(fill, c) - col(natural, c) - spare / 3) < 1e-6);
    }
    // A long cell still wraps to fit the frame.
    const long = run(
      table({
        columns: ["who", "when"],
        rows: [["GC", "a collector, when nothing refers to it ".repeat(4)]],
        width: "fill",
      }),
    );
    const wide = long.nodes.get("t")!.box;
    assert.ok(Math.abs(wide.x1 - wide.x0 - room) < 1e-6);
    assert.match(
      errors(run(table({ ...COMPARE, width: "wide" }))).join("\n"),
      /prop "width"/,
    );
  });

  void test("each row can arrive on its own word, after the header", () => {
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Compare who frees it, and use after free." },
        { add: table(COMPARE), at: ["Compare", "frees", "use"] },
      ],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.cues.at(-1)!.stagger!.items, [
      ["t.header"],
      ["t.row1"],
      ["t.row2"],
    ]);
  });

  void test("a row with more cells than columns says so", () => {
    const f = run(table({ columns: ["a"], rows: [["1", "2"]] }));
    assert.deepEqual(errors(f), [
      'node "t": prop "rows[0]": row 1 has 2 cells, but the table has 1 column; give each row at most one cell per column',
    ]);
  });
});
