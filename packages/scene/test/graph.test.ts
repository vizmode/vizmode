import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat, Step } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { apply } from "../src/geometry.ts";
import { isotonic } from "../src/graph.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathLength, pointAt } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const EMPTY: Scene = { name: "s", nodes: [], params: {}, camera: {} };

function scene(nodes: SceneNode[]): Scene {
  return { name: "test", nodes, params: {}, camera: {} };
}

function run(s: Scene): Frame {
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function box(id: string, w = 1.6, h = 0.8): SceneNode {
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

function graph(
  items: string[],
  edges: unknown[],
  extra: Record<string, unknown> = {},
): SceneNode {
  return {
    id: "g",
    use: "Graph",
    props: { items, edges, ...extra },
  };
}

/** Points along an edge's shaft, in scene space. */
function shaft(f: Frame, key: string): Vec[] {
  const m = f.marks.find((m: Mark) => m.key === `g/${key}/shaft`);
  assert.ok(m !== undefined, `no shaft for ${key}`);
  return Array.from({ length: 41 }, (_, i) => {
    const [x, y] = pointAt(m.path, i / 40)!;
    return apply(m.matrix, x, y);
  });
}

function inside(q: Vec, b: Box, margin = 0): boolean {
  return (
    q[0] > b.x0 + margin &&
    q[0] < b.x1 - margin &&
    q[1] > b.y0 + margin &&
    q[1] < b.y1 - margin
  );
}

void suite("Graph", () => {
  void test("a chain goes down a layer per edge, lined up", () => {
    const f = run(
      scene([
        box("a"),
        box("b"),
        box("c"),
        graph(["a", "b", "c"], ["a->b", "b->c"]),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const [a, b, c] = ["a", "b", "c"].map((id) => boxOf(f, id));
    assert.ok(a!.y0 > b!.y1 && b!.y0 > c!.y1, "each below the last");
    assert.ok(Math.abs(center(a!)[0] - center(c!)[0]) < 1e-6);
    // The edge leaves a's bottom and arrives just above b's top.
    const s = shaft(f, "a->b");
    assert.ok(Math.abs(s[0]![1] - a!.y0) < 0.15, `starts at ${s[0]![1]}`);
    assert.ok(s.at(-1)![1] > b!.y1, "stops short of b, for its head");
  });

  void test("a branch and a join: the arms side by side, in the order listed, between their ends", () => {
    const f = run(
      scene([
        box("entry"),
        box("some"),
        box("none"),
        box("join"),
        graph(
          ["entry", "some", "none", "join"],
          ["entry->some", "entry->none", "some->join", "none->join"],
        ),
      ]),
    );
    const [entry, some, none, join] = ["entry", "some", "none", "join"].map(
      (id) => center(boxOf(f, id)),
    );
    assert.ok(Math.abs(some![1] - none![1]) < 1e-6, "one layer");
    assert.ok(some![0] < none![0], "the arm listed first on the left");
    assert.ok(entry![1] > some![1] && join![1] < some![1]);
    const mid = (some![0] + none![0]) / 2;
    assert.ok(Math.abs(entry![0] - mid) < 1e-3, "the branch over the middle");
    assert.ok(Math.abs(join![0] - mid) < 1e-3, "the join under it");
  });

  void test("orders a layer to undo crossings the listing makes", () => {
    // Listed so that a over c and b over d would cross a->d and b->c.
    const f = run(
      scene([
        box("a"),
        box("b"),
        box("c"),
        box("d"),
        graph(["a", "b", "c", "d"], ["a->d", "b->c"]),
      ]),
    );
    const x = (id: string) => center(boxOf(f, id))[0];
    assert.ok(x("a") < x("b"));
    assert.ok(x("d") < x("c"), "d moves under a, c under b");
  });

  void test("an edge across layers goes around the node between, not through it", () => {
    const f = run(
      scene([
        box("a"),
        box("b", 3, 0.8),
        box("c"),
        graph(["a", "b", "c"], ["a->b", "b->c", "a->c"]),
      ]),
    );
    const b = boxOf(f, "b");
    for (const q of shaft(f, "a->c")) {
      assert.ok(
        !inside(q, b),
        `the long edge passes through b at ${q.join(", ")}`,
      );
    }
  });

  void test("an edge that closes a loop is drawn back up, its head at the node it returns to", () => {
    const f = run(
      scene([
        box("head"),
        box("body"),
        box("exit"),
        graph(
          ["head", "body", "exit"],
          ["head->body", "body->head", "head->exit"],
        ),
      ]),
    );
    assert.deepEqual(errors(f), []);
    const head = boxOf(f, "head");
    const body = boxOf(f, "body");
    assert.ok(head.y0 > body.y1, "the loop's header stays on top");
    const back = shaft(f, "body->head");
    assert.ok(back[0]![1] < back.at(-1)![1], "drawn upward");
    assert.ok(Math.abs(back[0]![1] - body.y1) < 0.15, "out of body's top");
    assert.ok(head.y0 - back.at(-1)![1] < 0.35, "into head's bottom");
  });

  void test("a node that only feeds a late one sits just above it", () => {
    const f = run(
      scene([
        box("a"),
        box("b"),
        box("c"),
        box("lemma"),
        graph(["a", "b", "c", "lemma"], ["a->b", "b->c", "lemma->c"]),
      ]),
    );
    const y = (id: string) => center(boxOf(f, id))[1];
    assert.ok(Math.abs(y("lemma") - y("b")) < 1e-6, "on b's layer, not a's");
  });

  void test("runs left to right with direction right", () => {
    const f = run(
      scene([
        box("a"),
        box("b"),
        box("c"),
        graph(["a", "b", "c"], ["a->b", "a->c"], { direction: "right" }),
      ]),
    );
    const [a, b, c] = ["a", "b", "c"].map((id) => center(boxOf(f, id)));
    assert.ok(b![0] > a![0] && c![0] > a![0]);
    assert.ok(Math.abs(b![0] - c![0]) < 1e-6);
    assert.ok(b![1] > c![1], "the first listed on top");
  });

  void test("a self-loop and a labeled edge draw; a label sits clear of the lines", () => {
    const f = run(
      scene([
        box("a"),
        box("b"),
        box("c"),
        graph(
          ["a", "b", "c"],
          [
            "a->a",
            { from: "a", to: "b", label: "Some" },
            { from: "a", to: "c", label: "None" },
          ],
        ),
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.ok(f.marks.some((m) => m.key === "g/a->a/shaft"));
    assert.deepEqual(
      warnings(f).filter((w) => /overlap|cross/.test(w)),
      [],
    );
    const label = f.marks.filter((m) => m.key.startsWith("g/a->b/label/"));
    assert.ok(label.length > 0, "the label is drawn");
  });

  void test("an edge naming no item is an error naming the edge, with a suggestion", () => {
    const f = run(
      scene([box("bb1"), box("bb2"), graph(["bb1", "bb2"], ["bb1->bb3"])]),
    );
    const e = errors(f);
    assert.equal(e.length, 1);
    assert.match(
      e[0]!,
      /edge "bb1->bb3" names "bb3", which is not one of the graph's items/,
    );
    assert.match(e[0]!, /did you mean "bb1"|did you mean "bb2"/);
  });

  void test("an edge that is not from->to says how to write one", () => {
    const f = run(scene([box("a"), box("b"), graph(["a", "b"], ["a-b"])]));
    assert.match(errors(f)[0]!, /write "from->to"/);
  });

  void test("an edge listed twice is drawn once, with a warning", () => {
    const f = run(
      scene([box("a"), box("b"), graph(["a", "b"], ["a->b", "a -> b"])]),
    );
    assert.deepEqual(errors(f), []);
    assert.equal(f.marks.filter((m) => m.key === "g/a->b/shaft").length, 1);
    assert.ok(warnings(f).some((w) => w.includes(`"a->b" is listed twice`)));
  });

  void test("an edge is a part: focus lights it and dims the others", () => {
    const s = scene([
      box("a"),
      box("b"),
      box("c"),
      graph(["a", "b", "c"], ["a->b", "a->c"]),
    ]);
    const f = run({ ...s, focus: ["g.a->b"] });
    assert.deepEqual(errors(f), []);
    const lit = f.marks.find((m) => m.key === "g/a->b/shaft")!;
    const dim = f.marks.find((m) => m.key === "g/a->c/shaft")!;
    assert.ok(lit.opacity > dim.opacity);
  });

  void test("too large for the frame: one warning on the graph, with the size that fits", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g1"];
    const f = run(
      scene([
        ...ids.map((id) => box(id, 2, 1.2)),
        graph(ids, ["a->b", "b->c", "c->d", "d->e", "e->f", "f->g1"]),
      ]),
    );
    const w = warnings(f);
    const own = w.filter((m) => m.startsWith(`node "g"`));
    assert.equal(own.length, 1, w.join("\n"));
    assert.match(own[0]!, /more than the frame holds/);
    assert.match(own[0]!, /"direction":"right"/);
    assert.deepEqual(
      w.filter((m) => /node "[a-f]"/.test(m) && /edge/.test(m)),
      [],
      "its items are not warned of one by one",
    );
  });
});

void suite("Graph placement", () => {
  void test("isotonic keeps order and spacing, as near the targets as it can", () => {
    const x = isotonic(
      [
        { t: 0, w: 1 },
        { t: 0, w: 1 },
        { t: 5, w: 1 },
      ],
      [1, 1],
    );
    assert.deepEqual(
      x.map((v) => Math.round(v * 1000) / 1000),
      [-0.5, 0.5, 5],
    );
  });
});

void suite("Graph motion", () => {
  function play(steps: Step[], start: Beat["script"]): Player {
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: { script: start } });
    p.push({ id: "b2", library: STANDARD_COMPONENTS, beat: { script: steps } });
    return p;
  }

  const start: Beat["script"] = [
    {
      add: [
        box("a"),
        box("b"),
        box("c"),
        {
          ...graph(["a", "b"], ["a->b"]),
          place: { at: "center" },
        },
      ],
    },
  ];

  void test("grown by a node and an edge, its edges stay joined to the nodes as they move", () => {
    const p = play(
      [
        { say: "A third block joins under the first." },
        {
          add: box("d"),
          into: "g",
          edges: ["a->d"],
          at: "third",
          over: "line",
        },
      ],
      [...start],
    );
    const change = p.schedule(1).changes.at(-1)!;
    const f = p.frame(1, (change.start + change.end) / 2, "alone");
    const a = boxOf(f, "a");
    const b = boxOf(f, "b");
    const s = shaft(f, "a->b");
    // Mid-way, a->b leaves a's bottom and arrives over b, wherever they
    // have got to.
    assert.ok(inside([s[0]![0], a.y0 + 0.01], a), "leaves from a");
    assert.ok(s[0]![1] <= a.y0 + 1e-6 && a.y0 - s[0]![1] < 0.15);
    // b has one edge in, so it arrives over b's middle as b slides.
    near(s.at(-1)![0], center(b)[0], 0.02);
    // The new edge is drawing on, not drawn whole.
    const grown = f.marks.find((m) => m.key === "g/a->d/shaft");
    const done = p.frame(1, change.end + 0.01, "alone");
    const whole = done.marks.find((m) => m.key === "g/a->d/shaft")!;
    assert.ok(
      grown === undefined || pathLength(grown.path) < pathLength(whole.path),
    );
    // In the end d sits beside b, under a.
    near(center(boxOf(done, "d"))[1], center(boxOf(done, "b"))[1]);
  });

  void test("set with more items and edges, its edges follow the nodes rather than morphing behind them", () => {
    const p = play(
      [
        { say: "Then c joins it, under a." },
        {
          set: "g",
          props: { items: ["a", "b", "c"], edges: ["a->b", "a->c"] },
          at: "joins",
          over: "line",
        },
      ],
      [...start],
    );
    const change = p.schedule(1).changes.at(-1)!;
    const f = p.frame(1, (change.start + change.end) / 2, "alone");
    const s = shaft(f, "a->b");
    near(s.at(-1)![0], center(boxOf(f, "b"))[0], 0.02);
  });

  void test("a flow along edges runs along their shafts", () => {
    const p = play(
      [
        { say: "Control passes from a to b." },
        { flow: ["g.a->b"], at: "passes", over: "line" },
      ],
      [...start],
    );
    const change = p.schedule(1).changes.at(-1)!;
    // Early on, so the packet is near the start of the edge, not at the
    // middle of its drawing, where a part's center would hold it.
    const f = p.frame(
      1,
      change.start + (change.end - change.start) * 0.2,
      "alone",
    );
    const packet = f.marks.filter(
      (m) => m.node === "g" && m.key.includes("flow"),
    );
    assert.ok(packet.length > 0, "a packet is drawn");
    const pb = packet
      .map((m) => {
        const [x, y] = pointAt(m.path, 0)!;
        return apply(m.matrix, x, y);
      })
      .at(-1)!;
    const line = shaft(f, "a->b");
    const nearest = Math.min(
      ...line.map((q) => Math.hypot(q[0] - pb[0], q[1] - pb[1])),
    );
    assert.ok(nearest < 0.25, `the packet is ${nearest} from the edge`);
    const mid = line[20]!;
    assert.ok(
      Math.hypot(mid[0] - pb[0], mid[1] - pb[1]) > 0.15,
      "the packet has not jumped to the edge's middle",
    );
  });

  void test("a set that adds edges may give each new edge its word", () => {
    const start = foldBeat(EMPTY, {
      script: [
        {
          add: [box("a"), box("b"), box("c"), graph(["a", "b", "c"], ["a->b"])],
        },
      ],
    });
    const folded = foldBeat(start.end, {
      script: [
        { say: "a calls c, and b calls c." },
        {
          set: "g",
          props: { edges: ["a->b", "a->c", "b->c"] },
          at: ["calls", "calls#2"],
        },
      ],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.cues[0]!.stagger!.items, [["g.a->c"], ["g.b->c"]]);
  });

  void test("a word per item brings each edge in with the later of its ends", () => {
    const folded = foldBeat(
      { name: "s", nodes: [], params: {}, camera: {} },
      {
        script: [
          { say: "First a, then b, then c." },
          {
            add: [
              box("a"),
              box("b"),
              box("c"),
              graph(["a", "b", "c"], ["a->c", "a->b", "b->c"]),
            ],
            at: ["first", "then", "then#2"],
          },
        ],
      },
    );
    assert.deepEqual(folded.issues, []);
    const items = folded.cues[0]!.stagger!.items;
    assert.deepEqual(items[0], ["g", "a"]);
    assert.deepEqual(items[1], ["g.a->b", "b"]);
    assert.deepEqual(items[2], ["g.a->c", "g.b->c", "c"]);
  });
});

function near(actual: number, expected: number, tolerance = 1e-3): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}
