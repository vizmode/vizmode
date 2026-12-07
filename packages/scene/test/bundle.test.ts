import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat, Step } from "../src/beat.ts";
import { foldBeat, openScene } from "../src/beat.ts";
import { fadeNode, layerGroups } from "../src/composite.ts";
import { FOCUS_DIM, evaluateScene } from "../src/evaluate.ts";
import type { Frame, Layer, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { frameToSvg } from "../src/svg.ts";

const shaper = await testShaper();

function box(id: string, center: [number, number]): SceneNode {
  return {
    id,
    use: "Box",
    props: { label: id, width: 2, height: 1 },
    place: { center },
  };
}

/** A box, a second one over its corner, and a third elsewhere. */
const nodes: SceneNode[] = [
  box("a", [-3, 0]),
  box("x", [3, 0]),
  box("b", [-2, 0.5]),
  { id: "g", use: "Bundle", props: { items: ["a", "b"] } },
];

function run(list: SceneNode[], extra: Partial<Scene> = {}): Frame {
  const s: Scene = {
    name: "test",
    nodes: list,
    params: {},
    camera: {},
    ...extra,
  };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

const of = (f: Frame, node: string): Mark[] =>
  f.marks.filter((m) => m.node === node);

const groupsIn = (svg: string): string[] =>
  [...svg.matchAll(/<g opacity="([\d.]+)">/g)].map((m) => m[1]!);

void suite("a Bundle", () => {
  void test("draws nothing, and holding changes nothing while solid", () => {
    const held = run(nodes);
    const free = run(nodes.filter((n) => n.id !== "g"));
    assert.deepEqual(errors(held), []);
    assert.equal(of(held, "g").length, 0);
    assert.deepEqual(
      held.marks.map((m) => [m.node, m.key, m.opacity]),
      free.marks.map((m) => [m.node, m.key, m.opacity]),
    );
    assert.equal(frameToSvg(held), frameToSvg(free));
  });

  void test("fades what it holds as one picture, drawn together", () => {
    const f = run(
      nodes.map((n) => (n.id === "g" ? { ...n, opacity: 0.3 } : n)),
    );
    assert.deepEqual(errors(f), []);
    for (const id of ["a", "b"]) {
      for (const m of of(f, id)) {
        assert.deepEqual(m.layers, [
          { id: "g", opacity: 0.3 },
          { id, opacity: 1 },
        ]);
        assert.ok(Math.abs(m.opacity - 0.3) < 1e-9);
      }
    }
    for (const m of of(f, "x")) {
      assert.equal(m.opacity, 1);
    }
    // "x" was added between them, but the two draw as one run, where
    // the first of them draws, so one group holds both.
    const order = [...new Set(f.marks.map((m) => m.node))];
    assert.deepEqual(order, ["a", "b", "x"]);
    assert.deepEqual(groupsIn(frameToSvg(f)), ["0.3"]);
    const groups = layerGroups(f.marks).filter((g) => g !== null);
    assert.equal(new Set(groups).size, 1);
  });

  void test("a focus on it lights all it holds, and dims the rest", () => {
    const f = run(nodes, { focus: ["g"] });
    assert.deepEqual(errors(f), []);
    for (const id of ["a", "b"]) {
      for (const m of of(f, id)) {
        assert.equal(m.opacity, 1);
      }
    }
    for (const m of of(f, "x")) {
      assert.ok(Math.abs(m.opacity - FOCUS_DIM) < 1e-9);
    }
    // Focused elsewhere, it dims once, as one picture.
    const away = run(nodes, { focus: ["x"] });
    for (const m of of(away, "a")) {
      assert.deepEqual(m.layers, [
        { id: "g", opacity: FOCUS_DIM },
        { id: "a", opacity: 1 },
      ]);
    }
  });

  void test("its box is what it holds, to place others against", () => {
    const f = run([
      ...nodes,
      {
        id: "cap",
        use: "Text",
        props: { text: "both", size: 0.3 },
        place: { beside: "g", side: "below", gap: 0.2 },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const g = f.nodes.get("g")!.box;
    const a = f.nodes.get("a")!.box;
    const b = f.nodes.get("b")!.box;
    assert.deepEqual(g, {
      x0: Math.min(a.x0, b.x0),
      y0: Math.min(a.y0, b.y0),
      x1: Math.max(a.x1, b.x1),
      y1: Math.max(a.y1, b.y1),
    });
    const cap = f.nodes.get("cap")!.box;
    assert.ok(Math.abs(cap.y1 - (g.y0 - 0.2)) < 1e-6, `${cap.y1}`);
  });

  void test("refuses what it cannot do, saying what to do instead", () => {
    const one = (extra: Partial<SceneNode>, more: SceneNode[] = []) =>
      errors(
        run([
          ...nodes.filter((n) => n.id !== "g"),
          ...more,
          { id: "g", use: "Bundle", props: { items: ["a", "b"] }, ...extra },
        ]),
      );
    assert.match(
      one({ place: { at: "center" } }).join("\n"),
      /takes no "place"/,
    );
    assert.match(one({ rotate: 30 }).join("\n"), /takes no "rotate"/);
    assert.match(one({ z: 2 }).join("\n"), /takes no "z"/);
    assert.match(
      one({}, [{ id: "h", use: "Bundle", props: { items: ["a"] } }]).join("\n"),
      /"h" holds already; a node belongs to one Bundle/,
    );
    assert.match(
      one({ props: { items: ["a", "nope"] } }).join("\n"),
      /names node "nope", but there is no such node/,
    );
    const row = errors(
      run([
        { id: "p", use: "Box", props: { label: "p" } },
        { id: "r", use: "Row", props: { items: ["p"] } },
        { id: "g", use: "Bundle", props: { items: ["p"] } },
      ]),
    );
    assert.match(row.join("\n"), /which "r" arranges.*hold "r" instead/);
    const arranged = errors(
      run([
        box("p", [0, 0]),
        { id: "g", use: "Bundle", props: { items: ["p"] } },
        { id: "r", use: "Row", props: { items: ["g"] } },
      ]),
    );
    assert.match(arranged.join("\n"), /is arranged by "r"/);
    const within = errors(
      run([
        { ...box("p", [0, 0]), within: "g" },
        { id: "g", use: "Bundle", props: { items: [] } },
      ]),
    );
    assert.match(within.join("\n"), /list "p" in its "items" instead/);
  });

  void test("a part within a shape it holds stays in that shape's layer", () => {
    const f = run([
      box("shell", [0, 0]),
      {
        id: "dot",
        use: "Dot",
        props: { r: 0.1 },
        place: { center: [0, 0] },
        within: "shell",
      },
      {
        id: "g",
        use: "Bundle",
        props: { items: ["shell", "dot"] },
        opacity: 0.5,
      },
    ]);
    assert.deepEqual(errors(f), []);
    for (const m of of(f, "dot")) {
      assert.deepEqual(
        m.layers?.map((l) => l.id),
        ["g", "shell", "dot"],
      );
    }
  });

  void test("two sets of labels, each with a caption below, find an order", () => {
    const labeled = (k: string, x: number): SceneNode[] => [
      box(`f${k}`, [x, 0]),
      {
        id: `l${k}`,
        use: "Callouts",
        props: { around: `f${k}`, labels: [{ to: `f${k}`, text: "box" }] },
      },
      { id: `g${k}`, use: "Bundle", props: { items: [`f${k}`, `l${k}`] } },
      {
        id: `c${k}`,
        use: "Text",
        props: { text: "caption", size: 0.3 },
        place: { beside: `g${k}`, side: "below" },
      },
    ];
    const f = run([...labeled("1", -4), ...labeled("2", 4)]);
    assert.deepEqual(errors(f), []);
  });
});

void suite("a Bundle in a story", () => {
  const item = (id: string): SceneNode => ({
    id,
    use: "Box",
    props: { label: id, width: 1, height: 1 },
  });
  const start: Beat["script"] = [
    {
      add: [
        box("a", [-3, 0]),
        box("b", [-2, 0.5]),
        box("x", [3, 0]),
        item("p"),
        item("q"),
        { id: "r", use: "Row", props: { items: ["p", "q"] } },
      ],
    },
    { add: { id: "g", use: "Bundle", props: { items: ["a", "b", "r"] } } },
  ];
  const first = foldBeat(EMPTY_SCENE, { script: start });

  function fold(steps: Step[]): ReturnType<typeof foldBeat> {
    return foldBeat(first.end, { script: steps });
  }

  const ids = (s: Scene) => s.nodes.map((n) => n.id);

  void test("removing it removes all it holds, a layout's items too", () => {
    assert.deepEqual(first.issues, []);
    const folded = fold([{ say: "Gone." }, { remove: "g", at: "gone" }]);
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.warnings ?? [], []);
    assert.deepEqual(ids(folded.end), ["x"]);
    assert.deepEqual(
      new Set(folded.cues[0]!.nodes),
      new Set(["g", "a", "b", "r", "p", "q"]),
    );
  });

  void test("removing one node it holds takes that one out of it", () => {
    const folded = fold([{ say: "One goes." }, { remove: "b", at: "goes" }]);
    assert.deepEqual(folded.issues, []);
    const g = folded.end.nodes.find((n) => n.id === "g")!;
    assert.deepEqual(g.props?.items, ["a", "r"]);
    assert.deepEqual(
      errors(evaluateScene(folded.end, STANDARD_COMPONENTS, shaper)),
      [],
    );
  });

  void test("carrying it carries all it holds, keeping their ids", () => {
    const issues: { message: string }[] = [];
    const next = openScene(first.end, { name: "two", carry: ["g"] }, issues);
    assert.deepEqual(issues, []);
    assert.deepEqual(
      new Set(ids(next)),
      new Set(["g", "a", "b", "r", "p", "q"]),
    );
  });

  void test("into adds to it", () => {
    const folded = fold([
      { say: "And one more." },
      { add: box("c", [0, -2]), into: "g", at: "more" },
    ]);
    assert.deepEqual(folded.issues, []);
    const g = folded.end.nodes.find((n) => n.id === "g")!;
    assert.deepEqual(g.props?.items, ["a", "b", "r", "c"]);
  });
});

void suite("a Bundle on its way", () => {
  void test("what it holds leaves inside its layer, as one picture", () => {
    const layers: Layer[] = [
      { id: "g", opacity: 1 },
      { id: "a", opacity: 1 },
    ];
    const m = { key: "k", node: "a", opacity: 1, layers } as unknown as Mark;
    assert.deepEqual(fadeNode(m, 0.4).layers, [
      { id: "g", opacity: 1 },
      { id: "a", opacity: 0.4 },
    ]);
    assert.deepEqual(fadeNode(m, 0.4, (l) => l === "g").layers, [
      { id: "g", opacity: 0.4 },
      { id: "a", opacity: 1 },
    ]);
  });

  function player(second: Beat["script"]): Player {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { add: nodes },
          { say: "Two boxes, held together, and one apart." },
        ],
      },
    });
    p.push({
      id: "b2",
      library: STANDARD_COMPONENTS,
      beat: { script: second },
    });
    return p;
  }

  function midway(p: Player): Frame {
    const change = p.schedule(1).changes.at(-1)!;
    return p.frame(1, (change.start + change.end) / 2, "alone");
  }

  void test("removed, what it holds fades in its layer, together", () => {
    const f = midway(
      player([
        { say: "Now they leave together." },
        { remove: "g", at: "leave", over: "line" },
      ]),
    );
    const a = of(f, "a");
    assert.ok(a.length > 0);
    const outer = a[0]!.layers![0]!;
    assert.equal(outer.id, "g");
    assert.ok(outer.opacity > 0.05 && outer.opacity < 0.95, `${outer.opacity}`);
    for (const m of [...a, ...of(f, "b")]) {
      assert.deepEqual(m.layers![0], outer);
      assert.equal(m.layers![1]!.opacity, 1);
    }
  });

  void test("faded, what it holds fades with it, not at once", () => {
    const f = midway(
      player([
        { say: "Now they step back together." },
        { set: "g", opacity: 0.2, at: "step", over: "line" },
      ]),
    );
    const outer = of(f, "a")[0]!.layers![0]!;
    assert.equal(outer.id, "g");
    assert.ok(outer.opacity > 0.25 && outer.opacity < 0.95, `${outer.opacity}`);
  });

  void test("a pulse of it swells all it holds, and nothing else", () => {
    const p = player([
      { say: "These two, together." },
      { pulse: "g", at: "these", over: "line" },
    ]);
    const still = p.frame(1, 0, "alone");
    const f = midway(p);
    const moved = (id: string) =>
      of(f, id).some(
        (m, i) =>
          JSON.stringify(m.matrix) !== JSON.stringify(of(still, id)[i]!.matrix),
      );
    assert.ok(moved("a") && moved("b"));
    assert.ok(!moved("x"));
  });
});
