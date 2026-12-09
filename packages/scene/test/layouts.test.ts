import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat, Step } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { apply, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds, pointAt } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function scene(nodes: SceneNode[], extra: Partial<Scene> = {}): Scene {
  return { name: "test", nodes, params: {}, camera: {}, ...extra };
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

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

function center(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function boxOf(f: Frame, id: string): Box {
  const b = f.nodes.get(id)?.box;
  assert.ok(b !== undefined, `no node ${id}`);
  return b;
}

/** Where a node's marks are drawn, rather than its layout box. */
function drawnBox(marks: readonly Mark[], node: string): Box {
  const bs = marks
    .filter((m) => m.node === node)
    .map((m) => transformBox(m.matrix, pathBounds(m.path)));
  assert.ok(bs.length > 0, `nothing drawn for ${node}`);
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

function box(id: string, w = 2, h = 1): SceneNode {
  return { id, use: "Box", props: { label: id, width: w, height: h } };
}

function contains(outer: Box, inner: Box, margin = 0): boolean {
  return (
    inner.x0 >= outer.x0 + margin - 1e-9 &&
    inner.x1 <= outer.x1 - margin + 1e-9 &&
    inner.y0 >= outer.y0 + margin - 1e-9 &&
    inner.y1 <= outer.y1 - margin + 1e-9
  );
}

void suite("Group", () => {
  void test("frames its items with padding, its title in the corner above them", () => {
    const f = run(
      scene([
        box("a"),
        box("b"),
        {
          id: "g",
          use: "Group",
          props: { items: ["a", "b"], title: "pair", gap: 0.5, pad: 0.4 },
          place: { center: [0, 0] },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const g = boxOf(f, "g");
    const a = boxOf(f, "a");
    const b = boxOf(f, "b");
    near(b.x0 - a.x1, 0.5);
    near(a.x0 - g.x0, 0.4);
    near(g.x1 - b.x1, 0.4);
    near(a.y0 - g.y0, 0.4);
    // The title takes a band across the top, so the items sit lower.
    const title = drawnBox(
      f.marks.filter((m) => m.key.startsWith("g/title")),
      "g",
    );
    assert.ok(title.y0 > a.y1, "the title sits above the items");
    near(title.x0, g.x0 + 0.4, 0.05);
    // The frame is drawn around exactly the Group's box.
    const frame = f.marks.find((m) => m.key === "g/frame")!;
    const fb = transformBox(frame.matrix, pathBounds(frame.path));
    near(fb.x0, g.x0, 1e-6);
    near(fb.y1, g.y1, 1e-6);
  });

  void test("titleSide puts the title along the bottom, or turned up the left or down the right", () => {
    const framed = (titleSide: string) =>
      run(
        scene([
          box("a"),
          box("b"),
          {
            id: "g",
            use: "Group",
            props: { items: ["a", "b"], title: "pair", pad: 0.4, titleSide },
            place: { center: [0, 0] },
          },
        ]),
      );
    const title = (f: Frame) =>
      drawnBox(
        f.marks.filter((m) => m.key.startsWith("g/title")),
        "g",
      );
    const bottom = framed("bottom");
    assert.deepEqual(errors(bottom), []);
    assert.ok(title(bottom).y1 < boxOf(bottom, "a").y0, "under the items");
    near(boxOf(bottom, "g").y1 - boxOf(bottom, "a").y1, 0.4);
    for (const side of ["left", "right"]) {
      const f = framed(side);
      assert.deepEqual(errors(f), []);
      const t = title(f);
      const g = boxOf(f, "g");
      // Turned: taller than it is wide, beside the items, inside the frame.
      assert.ok(t.y1 - t.y0 > t.x1 - t.x0, `${side}: turned`);
      if (side === "left") {
        assert.ok(t.x1 < boxOf(f, "a").x0, "left of the items");
        near(t.x0, g.x0 + 0.4, 0.1);
      } else {
        assert.ok(t.x0 > boxOf(f, "b").x1, "right of the items");
        near(t.x1, g.x1 - 0.4, 0.1);
      }
      near(boxOf(f, "a").y1 - g.y1, -0.4);
    }
  });

  void test("nests: a Group holds a Grid and another Group, and sits in a Column", () => {
    const f = run(
      scene([
        box("s1"),
        box("s2"),
        box("s3"),
        box("s4"),
        {
          id: "grid",
          use: "Grid",
          props: { items: ["s1", "s2", "s3", "s4"], columns: 2 },
        },
        { id: "core", use: "Group", props: { items: ["grid"], title: "core" } },
        box("d1", 1.5),
        { id: "drv", use: "Group", props: { items: ["d1"], title: "drivers" } },
        {
          id: "kernel",
          use: "Group",
          props: { items: ["core", "drv"], title: "kernel" },
        },
        box("apps", 6),
        {
          id: "stack",
          use: "Column",
          props: { items: ["apps", "kernel"], gap: 0.5 },
          place: { at: "top", margin: 0.3 },
        },
        { id: "c", use: "Connector", props: { from: "apps", to: "kernel" } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const kernel = boxOf(f, "kernel");
    assert.ok(contains(kernel, boxOf(f, "core"), 0.3));
    assert.ok(contains(kernel, boxOf(f, "drv"), 0.3));
    assert.ok(contains(boxOf(f, "core"), boxOf(f, "grid"), 0.3));
    for (const id of ["s1", "s2", "s3", "s4"]) {
      assert.ok(contains(boxOf(f, "core"), boxOf(f, id), 0.3), id);
    }
    near(boxOf(f, "apps").y0 - kernel.y1, 0.5);
    // A Connector reaches the Group's frame.
    near(f.nodes.get("c")!.anchors.to![1], kernel.y1, 1e-6);
  });

  void test("draws behind the nodes it holds, though added after them", () => {
    const f = run(
      scene([
        box("a"),
        { id: "g", use: "Group", props: { items: ["a"], title: "t" } },
        { id: "outer", use: "Group", props: { items: ["g"] } },
      ]),
    );
    const first = (id: string) => f.marks.findIndex((m) => m.node === id);
    assert.ok(first("outer") < first("g"), "the outer frame first");
    assert.ok(first("g") < first("a"), "then the inner frame, then its item");
  });

  void test("a focus on a Group lights everything inside it, however deep", () => {
    const f = run(
      scene(
        [
          box("a"),
          { id: "row", use: "Row", props: { items: ["a"] } },
          { id: "g", use: "Group", props: { items: ["row"] } },
          { ...box("b"), place: { at: "top" } },
        ],
        { focus: ["g"] },
      ),
    );
    const lit = (id: string) =>
      Math.max(...f.marks.filter((m) => m.node === id).map((m) => m.opacity));
    assert.equal(lit("a"), 1);
    assert.ok(lit("b") < 0.3);
  });
});

void suite("Grid and Row cells", () => {
  void test("null in a Grid's items leaves its cell empty", () => {
    const f = run(
      scene([
        box("a"),
        box("c"),
        box("d"),
        {
          id: "g",
          use: "Grid",
          props: { items: ["a", null, "c", "d"], columns: 2, gap: 0.5 },
          place: { center: [0, 0] },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const [a, c, d] = ["a", "c", "d"].map((id) => boxOf(f, id));
    // a alone in the first row, c and d under it.
    near(a!.x0, c!.x0);
    near(c!.y1, d!.y1);
    assert.ok(a!.y0 > c!.y1, "a's row above c's");
    near(d!.x0 - c!.x1, 0.5);
    // The grid keeps the empty cell's column: as wide as two.
    near(boxOf(f, "g").x1 - boxOf(f, "g").x0, 4.5);
    const parts = f.nodes.get("g")!.parts;
    near(parts.row1!.x1 - parts.row1!.x0, 4.5);
  });

  void test("a Person's name counts in a Row, so names stand apart", () => {
    const names = ["Product manager", "Backend engineer", "Site reliability"];
    const f = run(
      scene([
        ...names.map((label, i): SceneNode => ({
          id: `p${i}`,
          use: "Person",
          props: { label },
        })),
        {
          id: "row",
          use: "Row",
          props: { items: ["p0", "p1", "p2"], gap: 0.3 },
          place: { at: "center" },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(
      warnings(f).filter((w) => w.includes("overlaps")),
      [],
    );
    const words = names.map((_, i) =>
      drawnBox(
        f.marks.filter((m) => m.key.startsWith(`p${i}/label`)),
        `p${i}`,
      ),
    );
    for (let i = 1; i < words.length; i++) {
      assert.ok(words[i]!.x0 > words[i - 1]!.x1 + 0.2, `name ${i} apart`);
    }
    // Each name lies within its figure's box.
    words.forEach((w, i) => {
      const b = boxOf(f, `p${i}`);
      assert.ok(w.x0 >= b.x0 - 1e-6 && w.x1 <= b.x1 + 1e-6, `p${i}`);
    });
  });
});

void suite("Cycle, Quadrant and Staircase", () => {
  void test("a Cycle sets its items evenly round a ring and closes the loop with arrows", () => {
    const ids = ["a", "b", "c", "d"];
    const f = run(
      scene([
        ...ids.map((id) => box(id, 2.4, 0.9)),
        {
          id: "loop",
          use: "Cycle",
          props: { items: ids },
          place: { center: [0, 0] },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const [a, b, c, d] = ids.map((id) => center(boxOf(f, id)));
    // The first at the top, then clockwise: right, bottom, left.
    assert.ok(a![1] > b![1] && b![0] > d![0] && c![1] < b![1]);
    near(a![0], c![0], 1e-6);
    near(b![1], d![1], 1e-6);
    // One arrow per neighbor, the last back to the first, none touching a box.
    const arcs = ["arc1", "arc2", "arc3", "arc4"];
    for (const arc of arcs) {
      const shaft = f.marks.find((m) => m.key === `loop/${arc}/shaft`);
      assert.ok(shaft !== undefined, `${arc} is drawn`);
      const sb = transformBox(shaft.matrix, pathBounds(shaft.path));
      for (const id of ids) {
        const bb = boxOf(f, id);
        const overlaps =
          sb.x0 < bb.x0 + 0.05 &&
          sb.x1 > bb.x1 - 0.05 &&
          sb.y0 < bb.y0 + 0.05 &&
          sb.y1 > bb.y1 - 0.05;
        assert.ok(!overlaps, `${arc} runs through ${id}`);
      }
    }
    const off = run(
      scene([
        ...ids.map((id) => box(id)),
        { id: "loop", use: "Cycle", props: { items: ids, arrows: false } },
      ]),
    );
    assert.ok(!off.marks.some((m) => m.node === "loop"));
  });

  void test("a Quadrant fills equal cells in reading order and labels its axes", () => {
    const f = run(
      scene([
        box("tl", 3, 1),
        box("tr", 2, 1.4),
        box("bl"),
        box("br"),
        {
          id: "q",
          use: "Quadrant",
          props: {
            items: ["tl", "tr", "bl", "br"],
            x: "warmth",
            y: "firmness",
          },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const [tl, tr, bl, br] = ["tl", "tr", "bl", "br"].map((id) =>
      center(boxOf(f, id)),
    );
    near(tl![1], tr![1]);
    near(bl![1], br![1]);
    near(tl![0], bl![0]);
    assert.ok(tl![1] > bl![1] && tr![0] > tl![0]);
    // Cells are as large as the largest item, so columns are 3 apart plus the gap.
    near(tr![0] - tl![0], 3 + 0.3);
    assert.ok(f.marks.some((m) => m.key.startsWith("q/xLabel/")));
    assert.ok(f.marks.some((m) => m.key.startsWith("q/yLabel/")));
    const xAxis = f.marks.find((m) => m.key === "q/xAxis/shaft")!;
    const ab = transformBox(xAxis.matrix, pathBounds(xAxis.path));
    assert.ok(ab.y1 < boxOf(f, "bl").y0, "the x axis runs below the cells");
    const five = run(
      scene([
        ...["a", "b", "c", "d", "e"].map((id) => box(id)),
        {
          id: "q",
          use: "Quadrant",
          props: { items: ["a", "b", "c", "d", "e"] },
        },
      ]),
    );
    assert.match(errors(five).join("\n"), /Quadrant: prop "items"/);
  });

  void test("a Quadrant given a width and a height grows its cells to fill them", () => {
    const quadrant = (props: Record<string, unknown>) =>
      run(
        scene([
          ...["a", "b", "c", "d"].map((id) => box(id)),
          {
            id: "q",
            use: "Quadrant",
            props: {
              items: ["a", "b", "c", "d"],
              x: "cost",
              y: "value",
              ...props,
            },
          },
        ]),
      );
    const small = quadrant({});
    const large = quadrant({ width: 9, height: 6 });
    assert.deepEqual(errors(large), []);
    const whole = large.nodes.get("q")!.box;
    near(whole.x1 - whole.x0, 9, 0.01);
    near(whole.y1 - whole.y0, 6, 0.01);
    // The items keep their size, centered in the larger cells.
    const size = (f: typeof small, id: string) =>
      boxOf(f, id).x1 - boxOf(f, id).x0;
    near(size(large, "a"), size(small, "a"), 1e-6);
    const [a, b, c] = ["a", "b", "c"].map((id) => center(boxOf(large, id)));
    const cell = (9 - 0.3 - 0.32 * 1.6 - 0.35 - 0.3) / 2;
    near(b![0] - a![0], cell + 0.3, 0.01);
    assert.ok(
      a![1] - c![1] >
        center(boxOf(small, "a"))[1] - center(boxOf(small, "c"))[1],
    );
    // A size smaller than the items need leaves the cells as they were.
    const tight = quadrant({ width: 1, height: 1 });
    near(
      tight.nodes.get("q")!.box.x1 - tight.nodes.get("q")!.box.x0,
      small.nodes.get("q")!.box.x1 - small.nodes.get("q")!.box.x0,
      1e-6,
    );
  });

  void test("a Staircase stands each item a rise above the last, on drawn steps", () => {
    const ids = ["s1", "s2", "s3"];
    const f = run(
      scene([
        ...ids.map((id) => ({ id, use: "Text", props: { text: id } })),
        { id: "st", use: "Staircase", props: { items: ids, rise: 0.8 } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const [a, b, c] = ids.map((id) => boxOf(f, id));
    near(b!.y0 - a!.y0, 0.8);
    near(c!.y0 - b!.y0, 0.8);
    assert.ok(b!.x0 > a!.x1 && c!.x0 > b!.x1, "steps run left to right");
    const steps = drawnBox(f.marks, "st");
    assert.ok(steps.y0 < a!.y0 && steps.x0 <= a!.x0, "the steps lie under");
  });
});

void suite("Bands", () => {
  const stack: SceneNode[] = [
    box("apps", 6),
    box("libc", 6),
    box("kernel", 6),
    box("hw", 6),
    {
      id: "col",
      use: "Column",
      props: { items: ["apps", "libc", "kernel", "hw"], gap: 0.4 },
      place: { at: "center" },
    },
  ];

  void test("spans the frame, meets its neighbor halfway, and draws first", () => {
    const f = run(
      scene([
        ...stack,
        {
          id: "layers",
          use: "Bands",
          props: {
            bands: [
              { label: "user space", items: ["apps", "libc"], name: "user" },
              {
                label: "kernel space",
                items: ["kernel"],
                name: "kernel",
                line: "privilege boundary",
              },
              { label: "hardware", items: ["hw"] },
            ],
          },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const info = f.nodes.get("layers")!;
    const user = info.parts.user!;
    const kernel = info.parts.kernel!;
    near(user.x0, -8);
    near(user.x1, 8);
    near(user.y0, kernel.y1);
    near(user.y0, (boxOf(f, "libc").y0 + boxOf(f, "kernel").y1) / 2);
    assert.ok(info.parts.band3 !== undefined, "an unnamed band is band3");
    assert.equal(f.marks[0]!.node, "layers", "it draws behind everything");
    assert.ok(f.marks.some((m) => m.key === "layers/kernel/line"));
  });

  void test("warns when a band's nodes reach below the next band's", () => {
    const f = run(
      scene([
        ...stack,
        {
          id: "layers",
          use: "Bands",
          props: {
            bands: [
              { label: "low", items: ["hw"] },
              { label: "high", items: ["apps"] },
            ],
          },
        },
      ]),
    );
    assert.match(
      warnings(f).join("\n"),
      /band "low" reaches down to .*, below the top of "high".*list bands top to bottom/,
    );
  });
});

void suite("Connector routes around a side", () => {
  const row: SceneNode[] = [
    box("a"),
    box("mid", 2, 1.6),
    box("b"),
    {
      id: "row",
      use: "Row",
      props: { items: ["a", "mid", "b"], gap: 0.6 },
      place: { center: [0, 0] },
    },
  ];

  void test("below runs under both ends and anything listed in around", () => {
    const route = (extra: object) => {
      const f = run(
        scene([
          ...row,
          {
            id: "c",
            use: "Connector",
            props: {
              from: "a",
              to: "b",
              route: "below",
              label: "back",
              ...extra,
            },
          },
        ]),
      );
      assert.deepEqual(errors(f), []);
      return f;
    };
    const f = route({});
    const shaft = f.marks.find((m) => m.key === "c/arrow/shaft")!;
    const sb = transformBox(shaft.matrix, pathBounds(shaft.path));
    near(sb.y0, boxOf(f, "a").y0 - 0.45, 1e-6);
    near(f.nodes.get("c")!.anchors.from![0], center(boxOf(f, "a"))[0]);
    const label = drawnBox(
      f.marks.filter((m) => m.key.startsWith("c/label")),
      "c",
    );
    assert.ok(label.y1 < sb.y0, "the label sits outside the run");
    const around = route({ around: ["row"] });
    const ab = transformBox(
      around.marks.find((m) => m.key === "c/arrow/shaft")!.matrix,
      pathBounds(around.marks.find((m) => m.key === "c/arrow/shaft")!.path),
    );
    near(ab.y0, boxOf(around, "row").y0 - 0.45, 1e-6);
  });

  void test("warns when one end lies on the side it would leave through", () => {
    const f = run(
      scene([
        { ...box("top"), place: { center: [0, 2] } },
        { ...box("bottom"), place: { center: [0, -1] } },
        {
          id: "c",
          use: "Connector",
          props: { from: "top", to: "bottom", route: "below" },
        },
        {
          id: "d",
          use: "Connector",
          props: { from: "top", to: "bottom", around: ["top"] },
        },
      ]),
    );
    const text = warnings(f).join("\n");
    assert.match(
      text,
      /node "c": prop "route": route "below" leaves one end through the other, which lies below it; route "left" or "right" instead/,
    );
    assert.match(
      text,
      /node "d": prop "around": "around" lists nodes for a route to go around, but route "auto" goes straight/,
    );
  });
});

void suite("carrying layouts into a new scene", () => {
  void test("carrying a layout carries its items, and theirs", () => {
    const prev: Scene = {
      ...EMPTY_SCENE,
      nodes: [
        box("a"),
        box("b"),
        box("x"),
        { id: "grid", use: "Grid", props: { items: ["a", "b"], columns: 2 } },
        { id: "g", use: "Group", props: { items: ["grid"], title: "t" } },
      ],
    };
    const folded = foldBeat(prev, {
      scene: { name: "next", carry: ["g"] },
      script: [{ say: "On." }],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(
      folded.start.nodes.map((n) => n.id),
      ["g", "grid", "a", "b"],
    );
    assert.deepEqual(errors(run(folded.start)), []);
  });
});

void suite("moving nodes", () => {
  function play(steps: Step[], start: Beat["script"]): Player {
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: { script: start } });
    p.push({ id: "b2", library: STANDARD_COMPONENTS, beat: { script: steps } });
    return p;
  }

  const stairs: Beat["script"] = [
    ...["s1", "s2", "s3"].map((id): Step => ({
      add: { id, use: "Text", props: { text: id } },
    })),
    {
      add: { id: "st", use: "Staircase", props: { items: ["s1", "s2", "s3"] } },
    },
    {
      add: {
        id: "her",
        use: "Dot",
        props: { r: 0.15 },
        place: { beside: "s1", side: "above" },
      },
    },
  ];

  void test("a Cycle's arrows follow its ring as it widens to more items", () => {
    const five = ["a", "b", "c", "d", "e"];
    const p = play(
      [
        { say: "Two more join, and the ring widens to hold five." },
        { set: "loop", props: { items: five }, at: "join", over: "widens" },
      ],
      [
        ...five.map((id): Step => ({
          add: box(id, 1.4, 0.6),
        })),
        {
          add: {
            id: "loop",
            use: "Cycle",
            props: { items: ["a", "b", "c"] },
            place: { at: "center" },
          },
        },
      ],
    );
    const change = p.schedule(1).changes.at(-1)!;
    const at = (share: number) =>
      p.frame(1, change.start + (change.end - change.start) * share, "alone");
    // How far the items are from their ring's center, the mean of
    // where they are, on average, and how far a to b's arrow is.
    const radii = (f: Frame) => {
      const cs = five.map((id) => center(boxOf(f, id)));
      const c: Vec = [
        cs.reduce((s, q) => s + q[0], 0) / cs.length,
        cs.reduce((s, q) => s + q[1], 0) / cs.length,
      ];
      const shaft = f.marks.find((m) => m.key === "loop/arc1/shaft")!;
      const [x, y] = pointAt(shaft.path, 0.5)!;
      const q = apply(shaft.matrix, x, y);
      return {
        items:
          cs.reduce((s, q) => s + Math.hypot(q[0] - c[0], q[1] - c[1]), 0) /
          cs.length,
        arrow: Math.hypot(q[0] - c[0], q[1] - c[1]),
      };
    };
    const end = radii(at(1));
    const mid = radii(at(0.5));
    assert.ok(mid.items < end.items - 0.2, "the ring is still widening");
    // Mid-way, a to b's arrow lies on the ring the items are on now, not
    // on the wider one they will end on.
    assert.ok(
      Math.abs(mid.arrow - mid.items) < 0.15,
      `arrow at ${mid.arrow}, items at ${mid.items}`,
    );
    near(end.arrow, end.items, 0.05);
  });

  void test("a marker set to a new place hops there by an arc, and rests", () => {
    const p = play(
      [
        { say: "She climbs one step, then another." },
        {
          set: "her",
          place: { beside: "s2", side: "above" },
          via: "arc",
          at: "climbs",
          over: "step",
        },
        { set: "her", place: { beside: "s3", side: "above" }, at: "another" },
      ],
      stairs,
    );
    const [hop, slide] = p.schedule(1).changes;
    const at = (t: number) =>
      center(p.frame(1, t, "alone").nodes.get("her")!.box);
    const from = at(hop!.start);
    const to = at(hop!.end);
    const mid = at((hop!.start + hop!.end) / 2);
    // Halfway, it is above the straight line between, on the upper side.
    const line = (from[1] + to[1]) / 2;
    assert.ok(mid[1] > line + 0.2, `hops over (${mid[1]} vs ${line})`);
    // It rests on the step until the next change moves it on.
    assert.deepEqual(at((hop!.end + slide!.start) / 2), to);
    // Without via, it moves straight across.
    const s0 = at(slide!.start);
    const s1 = at(slide!.end);
    const sm = at((slide!.start + slide!.end) / 2);
    near(sm[1], (s0[1] + s1[1]) / 2, 0.05);
  });

  void test("via a connector, the node follows its shaft", () => {
    const p = play(
      [
        { say: "The token goes down and around." },
        {
          set: "tok",
          place: { beside: "b", side: "above" },
          via: ["c"],
          at: "token",
          over: "around",
        },
      ],
      [
        { add: { ...box("a"), place: { center: [-4, 0] } } },
        { add: { ...box("b"), place: { center: [4, 0] } } },
        {
          add: {
            id: "c",
            use: "Connector",
            props: { from: "a", to: "b", route: "below" },
          },
        },
        {
          add: {
            id: "tok",
            use: "Dot",
            props: {},
            place: { beside: "a", side: "above" },
          },
        },
      ],
    );
    const move = p.schedule(1).changes[0]!;
    const mid = center(
      p.frame(1, (move.start + move.end) / 2, "alone").nodes.get("tok")!.box,
    );
    assert.ok(
      mid[1] < -0.9,
      `it dips under the boxes with the connector (${mid[1]})`,
    );
  });

  void test("a node moved into another layout flies while both layouts reflow", () => {
    const p = play(
      [
        { say: "The module moves into the kernel." },
        {
          set: "shelf",
          props: { items: ["m2"] },
          at: "module",
          over: "kernel",
        },
        {
          set: "kern",
          props: { items: ["k1", "m1"] },
          at: "module",
          over: "kernel",
        },
      ],
      [
        ...["k1", "m1", "m2"].map((id): Step => ({ add: box(id) })),
        {
          add: {
            id: "kern",
            use: "Group",
            props: { items: ["k1"], title: "kernel" },
            place: { center: [-4, 0] },
          },
        },
        {
          add: {
            id: "shelf",
            use: "Column",
            props: { items: ["m1", "m2"] },
            place: { center: [4, 0] },
          },
        },
      ],
    );
    const change = p.schedule(1).changes[0]!;
    const frame = (u: number) =>
      p.frame(1, change.start + u * (change.end - change.start), "alone");
    const before = frame(0);
    const mid = frame(0.5);
    const after = p.end(1);
    const x = (f: Frame | typeof before, id: string) =>
      center(f.nodes.get(id)!.box)[0];
    const y = (f: Frame | typeof before, id: string) =>
      center(f.nodes.get(id)!.box)[1];
    // The node travels between where it was and where it goes.
    assert.ok(
      x(mid, "m1") < x(before, "m1") - 1 && x(mid, "m1") > x(after, "m1") + 1,
    );
    // The column it left closes up over the same span, not at once.
    const y0 = y(before, "m2");
    const y1 = y(after, "m2");
    assert.ok(Math.abs(y0 - y1) > 0.5, "m2 has somewhere to go");
    assert.ok(
      Math.abs(y(mid, "m2") - (y0 + y1) / 2) < Math.abs(y0 - y1) * 0.3,
      `m2 is on its way (${y0} → ${y(mid, "m2")} → ${y1})`,
    );
    // The Group it joins grows over the span too.
    const w = (f: Frame | typeof before) => {
      const b = f.nodes.get("kern")!.box;
      return b.x1 - b.x0;
    };
    assert.ok(w(before) < w(mid) && w(mid) < w(after));
  });

  void test("a Row set to a smaller scale shrinks its items along the way", () => {
    const p = play(
      [
        { say: "The row shrinks to the top." },
        {
          set: "row",
          place: [{ at: "top" }, { scale: 0.5 }],
          at: "shrinks",
          over: "top",
        },
      ],
      [
        ...["a", "b", "c"].map((id): Step => ({ add: box(id) })),
        {
          add: {
            id: "row",
            use: "Row",
            props: { items: ["a", "b", "c"], gap: 0.6 },
            place: [{ at: "top" }, { scale: 1 }],
          },
        },
      ],
    );
    const change = p.schedule(1).changes[0]!;
    const frame = (u: number) =>
      p.frame(1, change.start + u * (change.end - change.start), "alone");
    const width = (f: Frame | ReturnType<typeof frame>, id: string) => {
      const b = f.nodes.get(id)!.box;
      return b.x1 - b.x0;
    };
    near(width(frame(0), "a"), 2);
    near(width(p.end(1), "a"), 1);
    const mid = width(frame(0.5), "a");
    assert.ok(mid > 1.1 && mid < 1.9, `a is on its way down (${mid})`);
    // Its items stay inside it all the way, rather than spilling out of
    // a box that shrinks around them.
    for (const u of [0.25, 0.5, 0.75]) {
      const f = frame(u);
      for (const id of ["a", "b", "c"]) {
        assert.ok(
          contains(f.nodes.get("row")!.box, f.nodes.get(id)!.box, -1e-6),
          `${id} inside the row at ${u}`,
        );
      }
    }
  });

  void test("an item set to a new size grows while its layout makes room", () => {
    const p = play(
      [
        { say: "The middle one swells to twice its size." },
        { set: "b", place: { scale: 2 }, at: "swells", over: "size" },
      ],
      [
        ...["a", "b", "c"].map((id): Step => ({ add: box(id) })),
        {
          add: {
            id: "row",
            use: "Row",
            props: { items: ["a", "b", "c"], gap: 0.6 },
            place: { center: [0, 0] },
          },
        },
      ],
    );
    const change = p.schedule(1).changes[0]!;
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      const f = p.frame(
        1,
        change.start + u * (change.end - change.start),
        "alone",
      );
      const [a, b, c] = ["a", "b", "c"].map((id) => f.nodes.get(id)!.box);
      // The gaps stay a gap wide all the way, opening as b grows.
      near(b!.x0 - a!.x1, 0.6, 1e-6);
      near(c!.x0 - b!.x1, 0.6, 1e-6);
    }
  });

  void test("via names nodes in the scene, and needs a place", () => {
    const fold = (step: object) =>
      foldBeat({ ...EMPTY_SCENE, nodes: [box("a"), box("b")] }, {
        script: [{ say: "Go." }, step],
      } as Beat).issues.map((i) => i.message);
    assert.deepEqual(
      fold({ set: "a", place: { beside: "b" }, via: "arc" }),
      [],
    );
    assert.match(
      fold({ set: "a", via: "arc" }).join(),
      /"via" says how the node travels to a new place, so it needs "place"/,
    );
    assert.match(
      fold({ set: "a", place: { beside: "b" }, via: ["bb.top"] }).join(),
      /"via" names "bb.top", but there is no node "bb"/,
    );
    assert.match(
      fold({ set: "a", place: { beside: "b" }, via: ["a"] }).join(),
      /which is the node travelling/,
    );
  });
});

void suite("flows through points and carrying shapes", () => {
  function flowing(step: Step): { p: Player; at: (u: number) => Frame } {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { add: { ...box("a"), place: { center: [-4, 2] } } },
          { add: { ...box("b"), place: { center: [0, -2] } } },
          { add: { ...box("c"), place: { center: [4, 2] } } },
          {
            add: {
              id: "ves",
              use: "Dot",
              props: { r: 0.2, color: "gold" },
              place: { center: [-6, -3] },
            },
          },
          { say: "Cargo goes from a by b to c." },
          step,
        ],
      },
    });
    const change = p.schedule(0).changes.at(-1)!;
    return {
      p,
      at: (u) =>
        p.frame(0, change.start + u * (change.end - change.start), "alone"),
    };
  }

  void test("a packet passes through nodes with no arrow between them", () => {
    const { at } = flowing({ flow: ["a", "b", "c"], at: "goes", over: "c" });
    const packet = (u: number) =>
      center(
        drawnBox(
          at(u).marks.filter((m) => m.key.endsWith("/core")),
          "a",
        ),
      );
    const mid = packet(0.5);
    near(mid[0], 0, 0.3);
    near(mid[1], -2, 0.3);
    assert.ok(packet(0.1)[0] < -2.5 && packet(0.9)[0] > 2.5);
  });

  void test("a flow with a shape carries a copy of the node, which stays put", () => {
    const { at } = flowing({
      flow: ["a", "b", "c"],
      shape: "ves",
      at: "goes",
      over: "c",
    });
    const f = at(0.5);
    const copy = f.marks.filter((m) => m.key.startsWith("a/flow5/ves/"));
    assert.ok(copy.length > 0, "the shape travels");
    near(center(drawnBox(copy, "a"))[0], 0, 0.3);
    assert.ok(!f.marks.some((m) => m.key.endsWith("/core")), "and no dot");
    near(center(f.nodes.get("ves")!.box)[0], -6, 1e-6);
  });

  void test("a flow names nodes and parts that exist, and a shape off its route", () => {
    const fold = (step: object) =>
      foldBeat({ ...EMPTY_SCENE, nodes: [box("a"), box("b")] }, {
        script: [{ say: "Go." }, step],
      } as Beat).issues.map((i) => i.message);
    assert.deepEqual(fold({ flow: ["a.label", "b"] }), []);
    assert.match(
      fold({ flow: ["a", "b"], shape: "vesicle" }).join(),
      /flow carries "shape" "vesicle", but there is no such node/,
    );
    assert.match(
      fold({ flow: ["a", "b"], shape: "a" }).join(),
      /the shape is what travels, so name only where it goes/,
    );
  });
});

void suite("sizes in layouts", () => {
  void test("a size on a layout scales its items and its gaps together", () => {
    const f = run(
      scene([
        box("a", 1, 1),
        box("b", 2, 0.6),
        box("c", 1, 1),
        box("d", 4, 1),
        {
          id: "r",
          use: "Row",
          props: { items: ["a", "b", "c"], gap: 0.5 },
        },
        {
          id: "col",
          use: "Column",
          props: { items: ["r", "d"], gap: 0.4 },
          place: [{ center: [0, 0] }, { scale: 0.5 }],
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const width = (id: string) => boxOf(f, id).x1 - boxOf(f, id).x0;
    // Half size, nested a layout deep, and half the gap between.
    for (const id of ["a", "b", "c", "d", "r"]) {
      near(f.nodes.get(id)!.scale, 0.5);
    }
    near(width("a"), 0.5);
    near(width("b"), 1);
    near(boxOf(f, "b").x0 - boxOf(f, "a").x1, 0.25);
    near(width("r"), (1 + 2 + 1 + 2 * 0.5) * 0.5);
    near(boxOf(f, "r").y0 - boxOf(f, "d").y1, 0.2);
    for (const id of ["a", "b", "c", "d"]) {
      assert.ok(contains(boxOf(f, "col"), boxOf(f, id)), `${id} in col`);
    }
  });

  void test("an item takes a size of its own, which its layout makes room for", () => {
    const row = (size: NonNullable<SceneNode["place"]>) =>
      run(
        scene([
          box("a", 1, 1),
          { ...box("b", 2, 1), place: size },
          box("c", 1, 1),
          {
            id: "r",
            use: "Row",
            props: { items: ["a", "b", "c"], gap: 0.5 },
            place: { center: [0, 0] },
          },
        ]),
      );
    const f = row({ scale: 0.5 });
    assert.deepEqual(errors(f), []);
    const b = boxOf(f, "b");
    near(b.x1 - b.x0, 1);
    near(b.x0 - boxOf(f, "a").x1, 0.5);
    near(boxOf(f, "c").x0 - b.x1, 0.5);
    near(boxOf(f, "r").x1 - boxOf(f, "r").x0, 1 + 1 + 1 + 2 * 0.5);
    // A width or a height sizes it the same way.
    near(row({ width: 3 }).nodes.get("b")!.scale, 1.5);
    near(row({ height: 0.5 }).nodes.get("b")!.scale, 0.5);
    // Its layout places it, so a relation that moves it is refused, and
    // so is a second size.
    for (const place of [
      { at: "left" } as const,
      [{ scale: 0.5 }, { width: 3 }],
    ]) {
      assert.match(
        errors(row(place)).join("\n"),
        /node "b": is arranged by "r", so it takes no "place" of its own but one size, \{"scale": n\}, \{"width": n\} or \{"height": n\}/,
      );
    }
    assert.match(
      errors(row({ scale: 0 })).join("\n"),
      /node "b": place \{"scale":0\} gives it a scale of 0; a node's scale must be positive/,
    );
  });
});

void suite("routes, arrivals and columns", () => {
  function play(steps: Step[], start: Beat["script"] = []): Player {
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: { script: start } });
    p.push({ id: "b2", library: STANDARD_COMPONENTS, beat: { script: steps } });
    return p;
  }

  /** Whether any mark under a key shows at all in a frame. */
  function shows(f: Frame, key: string): boolean {
    return f.marks.some((m) => m.key.startsWith(key) && m.opacity > 0.05);
  }

  void test("a node travels a route still being drawn, not straight past it", () => {
    // The route bows far up, drawn through the line the node travels
    // it in, so the frame of finished changes does not hold it yet.
    const p = play(
      [
        { say: "Caesar raced north along the river, and on to his legions." },
        {
          add: {
            id: "route",
            use: "Shape",
            props: {
              points: [
                [-4, 0],
                [0, 3],
                [4, 0],
              ],
              smooth: true,
            },
          },
          at: "Caesar",
          over: "line",
          style: "draw",
        },
        {
          set: "tok",
          place: { center: [4, 0] },
          via: ["route"],
          at: "raced",
          over: "legions",
        },
      ],
      [
        {
          add: { id: "tok", use: "Dot", props: {}, place: { center: [-4, 0] } },
        },
      ],
    );
    const move = p.schedule(1).changes.at(-1)!;
    const mid = center(
      p.frame(1, (move.start + move.end) / 2, "alone").nodes.get("tok")!.box,
    );
    assert.ok(mid[1] > 1.5, `it rides up the route (${mid[1]})`);
  });

  void test("a node travels a closed Shape's outline, not to its center", () => {
    const ring: Vec[] = [
      [0, 2],
      [2, 0],
      [0, -2],
      [-2, 0],
    ];
    const p = play(
      [
        { say: "It circles the walls and comes back." },
        {
          set: "tok",
          place: { center: [0, 2.6] },
          via: ["walls"],
          at: "circles",
          over: "back",
        },
      ],
      [
        {
          add: {
            id: "walls",
            use: "Shape",
            props: { points: ring, smooth: true, closed: true, fill: "teal" },
          },
        },
        {
          add: { id: "tok", use: "Dot", props: {}, place: { center: [0, 3] } },
        },
      ],
    );
    const move = p.schedule(1).changes.at(-1)!;
    // Every moment of the trip stays out on the ring, never its middle.
    for (const share of [0.3, 0.5, 0.7]) {
      const c = center(
        p
          .frame(1, move.start + (move.end - move.start) * share, "alone")
          .nodes.get("tok")!.box,
      );
      assert.ok(Math.hypot(c[0], c[1]) > 1.2, `at ${share}: ${c.join(", ")}`);
    }
  });

  void test("a Cycle's arrows arrive with the items they point at", () => {
    const items = ["a", "b", "c"];
    const p = play([
      { say: "First a, then b, then c closes the loop." },
      {
        add: [
          ...items.map((id) => box(id, 1.4, 0.6)),
          { id: "loop", use: "Cycle", props: { items } },
        ],
        at: ["a", "b", "c"],
      },
    ]);
    const add = p.schedule(1).changes[0]!;
    const [, b, c] = add.items!;
    const before = (t: number) => p.frame(1, t - 0.01, "alone");
    // Before b, no arrow; with b, the one into b; with c, the rest.
    assert.ok(!shows(before(b!.start), "loop/arc"), "no arrow with a alone");
    const withB = before(c!.start);
    assert.ok(shows(withB, "loop/arc1/"), "the arrow into b came with b");
    assert.ok(!shows(withB, "loop/arc2/"), "not the arrow into c");
    assert.ok(!shows(withB, "loop/arc3/"), "nor the one back to a");
    const end = p.frame(1, add.end, "alone");
    for (const k of [1, 2, 3]) {
      assert.ok(shows(end, `loop/arc${k}/`), `arc${k} at the end`);
    }
  });

  void test("a Staircase's steps arrive with their items", () => {
    const items = ["s1", "s2", "s3"];
    const p = play([
      { say: "One step, a second, a third." },
      {
        add: [
          ...items.map((id) => box(id, 1.2, 0.5)),
          { id: "st", use: "Staircase", props: { items } },
        ],
        at: ["One", "second", "third"],
      },
    ]);
    const add = p.schedule(1).changes[0]!;
    const withFirst = p.frame(1, add.items![1]!.start - 0.01, "alone");
    assert.ok(shows(withFirst, "st/step1/"));
    assert.ok(!shows(withFirst, "st/step2/"));
    assert.ok(!shows(withFirst, "st/step3/"));
    assert.ok(shows(p.frame(1, add.end, "alone"), "st/step3/"));
  });

  void test("a Connector in a list of words takes none, and arrives with its later end", () => {
    const p = play([
      { say: "The parser feeds the checker." },
      {
        add: [
          box("parse"),
          box("check"),
          { id: "c", use: "Connector", props: { from: "parse", to: "check" } },
          { id: "col", use: "Column", props: { items: ["parse", "check"] } },
        ],
        at: ["parser", "checker"],
      },
    ]);
    const add = p.schedule(1).changes[0]!;
    assert.deepEqual(
      add.items!.map((i) => i.names),
      [
        ["col", "parse"],
        ["c", "check"],
      ],
    );
    // A list that gives the connector a word of its own still times it.
    const own = play([
      { say: "The parser feeds the checker." },
      {
        add: [
          box("parse"),
          box("check"),
          { id: "c", use: "Connector", props: { from: "parse", to: "check" } },
        ],
        at: ["parser", "feeds", "checker"],
      },
    ]);
    assert.equal(own.schedule(1).changes[0]!.items!.length, 3);
  });

  void test("a Grid lines each column up by its own alignment", () => {
    const f = run(
      scene([
        { id: "r1", use: "Text", props: { text: "Context" } },
        { id: "s1", use: "Text", props: { text: "A longer sentence" } },
        { id: "r2", use: "Text", props: { text: "Gap" } },
        { id: "s2", use: "Text", props: { text: "Short" } },
        {
          id: "g",
          use: "Grid",
          props: {
            items: ["r1", "s1", "r2", "s2"],
            columns: 2,
            align: ["end", "start"],
          },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    near(boxOf(f, "r1").x1, boxOf(f, "r2").x1);
    near(boxOf(f, "s1").x0, boxOf(f, "s2").x0);
    // One alignment for every column.
    const one = run(
      scene([
        box("a", 1),
        box("b", 2),
        box("c", 2),
        box("d", 1),
        {
          id: "g",
          use: "Grid",
          props: { items: ["a", "b", "c", "d"], columns: 2, align: "start" },
        },
      ]),
    );
    near(boxOf(one, "a").x0, boxOf(one, "c").x0);
  });

  void test("a Cycle given too small a radius says its items touch", () => {
    const items = ["a", "b", "c", "d", "e"];
    const ring = (radius: number) =>
      warnings(
        run(
          scene([
            ...items.map((id) => box(id, 2, 0.8)),
            { id: "loop", use: "Cycle", props: { items, radius } },
          ]),
        ),
      ).join("\n");
    assert.match(
      ring(1),
      /node "loop": prop "radius": on a ring of radius 1, .*touch.*; give a larger "radius", or leave "radius" out to size the ring to fit/,
    );
    assert.doesNotMatch(ring(4), /radius/);
  });

  void test("a scaled node centers on an edge by its scaled box", () => {
    // The paper session's Column rode high at {"scale": 0.8} under the
    // code it ran then; an edge centers the box the scale leaves.
    const f = run(
      scene([
        ...["a", "b", "c"].map((id) => box(id, 3, 1)),
        {
          id: "col",
          use: "Column",
          props: { items: ["a", "b", "c"] },
          place: [{ at: "left", margin: 0.8 }, { scale: 0.8 }],
        },
      ]),
    );
    const top = boxOf(f, "a");
    const bottom = boxOf(f, "c");
    near((top.y1 + bottom.y0) / 2, 0);
    near(top.x0, -8 + 0.8);
    near(top.y1 - top.y0, 0.8);
  });
});
