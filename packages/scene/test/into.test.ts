import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat, Step } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function box(id: string, w = 2, h = 1): SceneNode {
  return { id, use: "Box", props: { label: id, width: w, height: h } };
}

function boxOf(f: Frame, id: string): Box {
  const b = f.nodes.get(id)?.box;
  assert.ok(b !== undefined, `no node ${id}`);
  return b;
}

function center(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

const row: Beat["script"] = [
  {
    add: [
      box("a"),
      box("b"),
      {
        id: "r",
        use: "Row",
        props: { items: ["a", "b"] },
        place: { at: "center" },
      },
    ],
  },
];

function fold(steps: Step[]): ReturnType<typeof foldBeat> {
  const first = foldBeat(EMPTY_SCENE, { script: row });
  return foldBeat(first.end, { script: steps });
}

void suite("add into a layout", () => {
  void test("appends the nodes to the layout's items, in one step", () => {
    const folded = fold([
      { say: "And a third." },
      { add: [box("c"), box("d")], into: "r", at: "third" },
    ]);
    assert.deepEqual(folded.issues, []);
    const r = folded.end.nodes.find((n) => n.id === "r")!;
    assert.deepEqual(r.props?.items, ["a", "b", "c", "d"]);
    assert.deepEqual(folded.cues[0]!.nodes, ["c", "d", "r"]);
    const f = evaluateScene(folded.end, STANDARD_COMPONENTS, shaper);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    assert.ok(center(boxOf(f, "c"))[0] > center(boxOf(f, "b"))[0]);
    assert.ok(center(boxOf(f, "d"))[0] > center(boxOf(f, "c"))[0]);
  });

  void test("the new item arrives in its place while the others make room", () => {
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: { script: row } });
    p.push({
      id: "b2",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "And a third joins them." },
          { add: box("c"), into: "r", at: "third", over: "line" },
        ],
      },
    });
    const change = p.schedule(1).changes.at(-1)!;
    const end = p.frame(1, change.end + 0.01, "alone");
    const mid = p.frame(1, (change.start + change.end) / 2, "alone");
    const before = p.frame(1, change.start - 0.01, "alone");
    // c is where it ends from the start, not flying in from the middle.
    assert.ok(
      Math.abs(center(boxOf(mid, "c"))[0] - center(boxOf(end, "c"))[0]) < 1e-6,
    );
    // b slides partway, from where it was toward where it ends.
    const [x0, x1, xm] = [before, end, mid].map(
      (f) => center(boxOf(f, "b"))[0],
    );
    assert.ok(Math.abs(x1! - x0!) > 0.5, "b moves");
    assert.ok(xm! > Math.min(x0!, x1!) + 0.1 && xm! < Math.max(x0!, x1!) - 0.1);
  });

  void test("into a column hung from the top, the new item arrives at its end, not over the one above", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          {
            add: [
              box("a"),
              {
                id: "col",
                use: "Column",
                props: { items: ["a"] },
                place: { at: "top", margin: 0.5 },
              },
            ],
          },
        ],
      },
    });
    p.push({
      id: "b2",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "And then another." },
          { add: box("b"), into: "col", at: "then", over: "line" },
        ],
      },
    });
    const change = p.schedule(1).changes.at(-1)!;
    const end = p.frame(1, change.end + 0.01, "alone");
    const mid = p.frame(1, (change.start + change.end) / 2, "alone");
    const ym = center(boxOf(mid, "b"))[1];
    const ye = center(boxOf(end, "b"))[1];
    assert.ok(Math.abs(ym - ye) < 1e-6, `b at ${ym} mid-way, ${ye} at the end`);
    assert.ok(boxOf(mid, "b").y1 < boxOf(mid, "a").y0, "below a throughout");
  });

  void test("a Graph takes the step's edges with its nodes", () => {
    const first = foldBeat(EMPTY_SCENE, {
      script: [
        {
          add: [
            box("a"),
            box("b"),
            {
              id: "g",
              use: "Graph",
              props: { items: ["a", "b"], edges: ["a->b"] },
            },
          ],
        },
      ],
    });
    const folded = foldBeat(first.end, {
      script: [{ add: box("c"), into: "g", edges: ["a->c", "b->c"] }],
    });
    assert.deepEqual(folded.issues, []);
    const g = folded.end.nodes.find((n) => n.id === "g")!;
    assert.deepEqual(g.props?.items, ["a", "b", "c"]);
    assert.deepEqual(g.props?.edges, ["a->b", "a->c", "b->c"]);
  });

  void test("says what is wrong when the step cannot add into", () => {
    const messages = (step: Step): string[] =>
      fold([step]).issues.map((i) => i.message);
    assert.match(
      messages({ add: box("c"), into: "a" })[0]!,
      /"into" names "a", a Box, which lays nothing out; name a layout to grow: .*Row/,
    );
    assert.match(
      messages({ add: box("c"), into: "rr" })[0]!,
      /"into" names "rr", but there is no such node/,
    );
    assert.match(
      messages({ add: box("c"), into: "r.left" })[0]!,
      /a Row keeps its items in one list; name the layout alone, "into": "r"/,
    );
    assert.match(
      messages({ add: box("c"), edges: ["a->c"] })[0]!,
      /name it with "into"/,
    );
    assert.match(
      messages({ add: box("c"), into: "r", edges: ["a->c"] })[0]!,
      /"edges" adds edges to a Graph, but "r" is a Row/,
    );
    assert.match(
      messages({
        add: [box("c"), { id: "col", use: "Column", props: { items: ["c"] } }],
        into: "col",
      })[0]!,
      /"into" names "col", which this step adds/,
    );
  });

  void test("a layout added later in the beat is named as such", () => {
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { add: box("a"), into: "later" },
        { add: { id: "later", use: "Column", props: { items: [] } } },
      ],
    });
    assert.match(
      folded.issues[0]!.message,
      /there is no node "later" yet: .* adds it, later in this beat/,
    );
  });
});

void suite("unchanged", () => {
  void test("an add with no into touches only what it adds", () => {
    const s: Scene = fold([{ add: box("c") }]).end;
    assert.deepEqual(s.nodes.find((n) => n.id === "r")!.props?.items, [
      "a",
      "b",
    ]);
  });
});
