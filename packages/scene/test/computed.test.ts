import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { boxHeight, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { STANDARD_COMPONENTS, circle, mix } from "../src/std.ts";

/**
 * What expressions compute beyond a component's props: a node's
 * opacity, derived params, the points and numbers of a relation, and
 * reads of a layout's items and a Code node's lines by an index.
 */

const shaper = await testShaper();

function scene(
  nodes: SceneNode[],
  params: Record<string, ParamDef> = {},
): Scene {
  return { name: "test", nodes, params, camera: {} };
}

function run(s: Scene, params: Record<string, number | boolean> = {}): Frame {
  return evaluateScene(s, STANDARD_COMPONENTS, shaper, { params });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function marksOf(f: Frame, id: string): Mark[] {
  return f.marks.filter((m) => m.node === id);
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

/** The center of a path mark's drawing, in scene space. */
function centerOf(m: Mark): [number, number] {
  const b = transformBox(m.matrix, pathBounds(m.path));
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

void suite("a node's opacity, computed", () => {
  const label = (opacity: unknown): Scene =>
    scene(
      [
        {
          id: "t",
          use: "Text",
          props: { text: "impossible" },
          opacity,
        } as SceneNode,
      ],
      {
        rem: { value: 1, min: 0, max: 3 },
      },
    );

  void test("follows a slider across a threshold", () => {
    const s = label({ $: "rem > 1.8 ? 1 : 0.2" });
    const dim = run(s);
    assert.deepEqual(errors(dim), []);
    assert.ok(marksOf(dim, "t").length > 0);
    for (const m of marksOf(dim, "t")) {
      near(m.opacity, 0.2);
    }
    for (const m of marksOf(run(s, { rem: 2 }), "t")) {
      near(m.opacity, 1);
    }
    // The slider's param counts as read, so moving it redraws.
    assert.ok(dim.paramsRead.has("rem"));
  });

  void test("takes a comparison as shown or hidden, and clamps a number into 0..1", () => {
    const shown = label({ $: "rem > 1.8" });
    assert.ok(marksOf(run(shown), "t").every((m) => m.opacity === 0));
    assert.ok(
      marksOf(run(shown, { rem: 2 }), "t").every((m) => m.opacity === 1),
    );
    const raw = label({ $: "rem - 1" });
    assert.ok(marksOf(run(raw, { rem: 3 }), "t").every((m) => m.opacity === 1));
    assert.ok(marksOf(run(raw, { rem: 0 }), "t").every((m) => m.opacity === 0));
    near(marksOf(run(raw, { rem: 1.5 }), "t")[0]!.opacity, 0.5);
  });

  void test("names the node and its opacity when the expression gives something else", () => {
    const f = run(label({ $: 'rem > 1 ? "red" : "blue"' }));
    assert.match(
      errors(f).join("\n"),
      /node "t": prop "opacity": expression "rem > 1 \? "red" : "blue"": gives "blue", but opacity is a number from 0 \(hidden\) to 1/,
    );
    const unknown = run(label({ $: "rme > 1" }));
    assert.match(
      errors(unknown).join("\n"),
      /node "t": prop "opacity": reads unknown param "rme" \(did you mean "rem"\?\)/,
    );
  });

  void test("may read another node, which is then drawn first", () => {
    const f = run(
      scene([
        {
          id: "t",
          use: "Text",
          props: { text: "wide" },
          opacity: { $: "@b.width > 2 ? 1 : 0.5" },
        },
        { id: "b", use: "Box", props: { width: 3, height: 1 } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    assert.ok(marksOf(f, "t").every((m) => m.opacity === 1));
  });
});

void suite("a color mixed by a param", () => {
  void test("dulls as the param falls, through the colors between", () => {
    const s = (supply: number) =>
      run(
        scene(
          [
            {
              id: "shell",
              use: "Dot",
              props: { r: 0.5, color: { $: 'mix("gray", "gold", supply)' } },
            },
          ],
          { supply: { value: supply, min: 0, max: 1 } },
        ),
      );
    const fill = (f: Frame) => marksOf(f, "shell")[0]!.fill;
    const full = run(
      scene([{ id: "shell", use: "Dot", props: { r: 0.5, color: "gold" } }]),
    );
    assert.deepEqual(fill(s(1)), fill(full));
    const half = run(
      scene([
        {
          id: "shell",
          use: "Dot",
          props: { r: 0.5, color: mix("gray", "gold", 0.5) },
        },
      ]),
    );
    assert.deepEqual(fill(s(0.5)), fill(half));
  });
});

void suite("derived params", () => {
  const model = {
    day: { value: 2, min: 0, max: 10 },
    temp: { value: 60, min: 40, max: 90 },
    g: { $: "max(0, day * (temp - 50))" },
  } satisfies Record<string, ParamDef>;

  void test("drive every node that reads them, and follow the params they read", () => {
    const s = scene(
      [
        { id: "readout", use: "Text", props: { text: { $: '"growth " + g' } } },
        {
          id: "sprout",
          use: "Dot",
          props: { at: { $: "[g / 10, 0]" }, r: 0.2 },
        },
      ],
      model,
    );
    const f = run(s);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(f.derived, { g: 20 });
    near(centerOf(marksOf(f, "sprout")[0]!)[0], 2);
    // Moving a param it reads moves everything that reads it.
    const cold = run(s, { temp: 45 });
    assert.deepEqual(cold.derived, { g: 0 });
    near(centerOf(marksOf(cold, "sprout")[0]!)[0], 0);
    // Reading it reads what it is derived from, so an animation of
    // day is known to move the picture.
    assert.ok(f.paramsRead.has("g"));
    assert.ok(f.paramsRead.has("day"));
    assert.ok(f.paramsRead.has("temp"));
  });

  void test("may read each other, in any order they are declared", () => {
    const f = run(
      scene([{ id: "d", use: "Dot", props: { at: { $: "[h, 0]" } } }], {
        h: { $: "g / 10" },
        ...model,
      }),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(f.derived, { h: 2, g: 20 });
    assert.ok(f.paramsRead.has("day"));
  });

  void test("are not set by an override, which belongs to the params they read", () => {
    const f = run(scene([], model), { g: 99 });
    assert.deepEqual(f.derived, { g: 20 });
  });

  void test("say what is wrong with them, and fail the nodes that read them", () => {
    const f = run(
      scene([{ id: "d", use: "Dot", props: { at: { $: "[bad, 0]" } } }], {
        x: { value: 1 },
        bad: { $: "x + dya" },
        cyc1: { $: "cyc2 + 1" },
        cyc2: { $: "cyc1 + x" },
        node: { $: "@d.x" },
        syntax: { $: "x +" },
      }),
    );
    const all = errors(f).join("\n");
    assert.match(
      all,
      /param "bad", derived as "x \+ dya": reads unknown param "dya"/,
    );
    assert.match(
      all,
      /param "cyc1", derived as "cyc2 \+ 1": is derived from itself, through "cyc1" → "cyc2" → "cyc1"; one of them must be an ordinary param/,
    );
    assert.match(
      all,
      /param "cyc2", derived as "cyc1 \+ x": is derived from itself/,
    );
    assert.match(
      all,
      /param "node", derived as "@d.x": reads @d, but a derived param reads only other params/,
    );
    assert.match(
      all,
      /param "syntax", derived as "x \+": expression "x \+" at column 4/,
    );
    assert.match(
      all,
      /node "d": prop "at": reads param "bad", which could not be derived; see its own error/,
    );
    assert.equal(f.nodes.has("d"), false);
  });

  void test("cannot be given to a Slider, a drag or an orbit", () => {
    const f = run(
      scene(
        [
          { id: "s", use: "Slider", props: { param: "g" } },
          {
            id: "d",
            use: "Dot",
            props: { at: { $: "[g / 10, 0]" } },
            drag: { param: "g" },
          },
        ],
        model,
      ),
    );
    const all = errors(f).join("\n");
    assert.match(
      all,
      /node "s": prop "param": param "g" is derived, \{"\$": "max\(0, day \* \(temp - 50\)\)"\}: it follows the params it reads, so a Slider cannot set it. Give a Slider one of the params it reads \("day", "temp"\) instead/,
    );
    assert.match(all, /node "d": drag: param "g" is derived/);
  });
});

void suite("a relation's points and numbers, computed", () => {
  void test("a label follows a point an expression gives", () => {
    const s = scene(
      [
        {
          id: "lbl",
          use: "Dot",
          props: { r: 0.1 },
          place: { origin: { $: "[x, x * x / 4]" } },
        },
      ],
      { x: { value: 1, min: -3, max: 3 } },
    );
    for (const x of [1, 2.5, -2]) {
      const f = run(s, { x });
      assert.deepEqual(errors(f), []);
      const [cx, cy] = centerOf(marksOf(f, "lbl")[0]!);
      near(cx, x);
      near(cy, (x * x) / 4);
    }
  });

  void test("reads other nodes' points, and computes centers, offsets and gaps", () => {
    const f = run(
      scene(
        [
          { id: "a", use: "Box", props: { width: 2, height: 1 } },
          {
            id: "b",
            use: "Box",
            props: { width: 1, height: 1 },
            place: { center: { $: "@a.top + [0, k]" } },
          },
          {
            id: "c",
            use: "Box",
            props: { width: 1, height: 1 },
            place: [{ beside: "a", side: "below", gap: { $: "k / 2" } }],
          },
          {
            id: "d",
            use: "Box",
            props: { width: 1, height: 1 },
            place: { at: "topLeft", offset: { $: "[k, -k]" } },
          },
        ],
        { k: { value: 2 } },
      ),
    );
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("a")!.box;
    const b = f.nodes.get("b")!.box;
    near((b.y0 + b.y1) / 2, a.y1 + 2);
    near(f.nodes.get("c")!.box.y1, a.y0 - 1);
    const d = f.nodes.get("d")!.box;
    // The frame's top-left inset by the default margin, then nudged.
    near(d.x0, -8 + 0.5 + 2);
    near(d.y1, 4.5 - 0.5 - 2);
  });

  void test("says what a computed point or number must be", () => {
    const f = run(
      scene([
        {
          id: "p",
          use: "Dot",
          place: { origin: { $: '"a"' } },
        },
        {
          id: "q",
          use: "Dot",
          place: { center: { $: "[1, 2, 3]" } },
        },
        {
          id: "r",
          use: "Dot",
          place: [{ at: "left" }, { scale: { $: "[1, 1]" } }],
        },
      ]),
    );
    const all = errors(f).join("\n");
    assert.match(
      all,
      /node "p": prop "place.origin": expression ""a"": gives "a", but "origin" is a point \[x, y\]; to put the origin at a node's point, name it instead, "origin": "nucleus.pore"/,
    );
    assert.match(
      all,
      /node "q": prop "place.center": expression "\[1, 2, 3\]": gives \[1, 2, 3\], but "center" is a point \[x, y\]/,
    );
    assert.match(
      all,
      /node "r": prop "place\[1\].scale": expression "\[1, 1\]": gives \[1, 1\], but "scale" is a number/,
    );
  });

  void test("sizes a layout's item by a computed scale", () => {
    const f = run(
      scene(
        [
          {
            id: "a",
            use: "Box",
            props: { width: 1, height: 1 },
            place: { scale: { $: "k" } },
          },
          { id: "b", use: "Box", props: { width: 1, height: 1 } },
          { id: "row", use: "Row", props: { items: ["a", "b"] } },
        ],
        { k: { value: 2 } },
      ),
    );
    assert.deepEqual(errors(f), []);
    near(
      boxHeight(f.nodes.get("a")!.box),
      2 * boxHeight(f.nodes.get("b")!.box),
    );
  });
});

void suite("reading by index", () => {
  const memory = (pc: number, extra: SceneNode[] = []): Frame =>
    run(
      scene(
        [
          ...["c0", "c1", "c2", "c3"].map((id): SceneNode => ({
            id,
            use: "Box",
            props: { label: id, width: 1, height: 0.8 },
          })),
          {
            id: "mem",
            use: "Row",
            props: { items: ["c0", "c1", "c2", "c3"], gap: 0.5 },
          },
          {
            id: "ptr",
            use: "Arrow",
            props: {
              from: { $: "@mem[pc].bottom - [0, 1.2]" },
              to: { $: "@mem[pc].bottom" },
              gap: 0,
            },
          },
          ...extra,
        ],
        { pc: { value: pc, min: 0, max: 3 } },
      ),
    );

  void test("@mem[pc] points at the layout's item pc, from 0", () => {
    for (const pc of [0, 2, 3]) {
      const f = memory(pc);
      assert.deepEqual(errors(f), []);
      const cell = f.nodes.get(`c${pc}`)!.anchors.bottom!;
      const tip = f.nodes.get("ptr")!.anchors.to!;
      near(tip[0], cell[0]);
      near(tip[1], cell[1]);
    }
  });

  void test("glides between two items at a fractional index", () => {
    const f = memory(1.25);
    const c1 = f.nodes.get("c1")!.anchors.bottom!;
    const c2 = f.nodes.get("c2")!.anchors.bottom!;
    const tip = f.nodes.get("ptr")!.anchors.to!;
    near(tip[0], c1[0] + 0.25 * (c2[0] - c1[0]));
  });

  void test("reads a keyed element inside whichever item it picks", () => {
    const f = memory(2, [
      {
        id: "tag",
        use: "Dot",
        props: { r: 0.05 },
        place: { origin: { $: "@mem[pc].label.top" } },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const label = f.nodes.get("c2")!.parts.label;
    assert.ok(label !== undefined, "the item's label was measured");
    near(centerOf(marksOf(f, "tag")[0]!)[1], label.y1);
  });

  void test("says when the index runs off the layout, or the node is no layout", () => {
    const f = memory(0, [
      { id: "x", use: "Dot", props: { at: { $: "@mem[4].center" } } },
      { id: "y", use: "Dot", props: { at: { $: "@c0[0]" } } },
    ]);
    const all = errors(f).join("\n");
    assert.match(
      all,
      /node "x": prop "at": expression "@mem\[4\].center": @mem\[4\]: "mem" arranges 4 items, so its index runs from 0 to 3/,
    );
    assert.match(
      all,
      /node "y": prop "at": expression "@c0\[0\]": @c0\[…\] reads an item of a layout, but "c0" is a Box, which arranges none/,
    );
  });

  const code = (pt: number, props: Record<string, unknown> = {}): Frame =>
    run(
      scene(
        [
          {
            id: "mir",
            use: "Code",
            props: {
              source: "let a = 1;\nlet b = a;\nlet c = b;\nlet d = c;",
              start: 10,
              ...props,
            },
          },
          {
            id: "dot",
            use: "Dot",
            props: { r: 0.05, at: { $: "[0, @mir.line(pt).y]" } },
          },
        ],
        { pt: { value: pt, min: 10, max: 13 } },
      ),
    );

  void test("@code.line(pt) reads line pt, numbered as the code is", () => {
    const f = code(12);
    assert.deepEqual(errors(f), []);
    near(
      centerOf(marksOf(f, "dot")[0]!)[1],
      f.nodes.get("mir")!.anchors.l12![1],
    );
    // Between two lines at a fractional number.
    const g = code(10.5);
    const l10 = g.nodes.get("mir")!.anchors.l10![1];
    const l11 = g.nodes.get("mir")!.anchors.l11![1];
    near(centerOf(marksOf(g, "dot")[0]!)[1], (l10 + l11) / 2);
  });

  void test("says which lines there are, and which components number names", () => {
    const f = code(14);
    assert.match(
      errors(f).join("\n"),
      /node "dot": prop "at": expression "\[0, @mir.line\(pt\).y\]": @mir.line\(14\): "mir" has no line 14; it has line 10 to 13/,
    );
    const g = run(
      scene([
        { id: "b", use: "Box" },
        { id: "d", use: "Dot", props: { at: { $: "@b.line(1)" } } },
      ]),
    );
    assert.match(
      errors(g).join("\n"),
      /@b.line\(…\): a Box has no numbered names to read by number; Code's line\(n\) does, and a layout's items by @id\[n\]/,
    );
  });

  void test("a component of one's own may number its anchors for reading by index", () => {
    const Strip = component({
      props: z.object({}),
      indexed: { cell: "c" },
      render: () =>
        [0, 1, 2, 3].map((k) => circle(0.1, { key: `c${k}`, at: [k, 0] })),
      anchors: () => ({ c0: [0, 0], c1: [1, 0], c2: [2, 0], c3: [3, 0] }),
    });
    const library = new Map([
      ...STANDARD_COMPONENTS,
      ["Strip", Strip as Component],
    ]);
    const f = evaluateScene(
      scene(
        [
          { id: "strip", use: "Strip" },
          {
            id: "d",
            use: "Dot",
            props: { r: 0.05, at: { $: "@strip.cell(pc) + [0, 1]" } },
          },
        ],
        { pc: { value: 2.5 } },
      ),
      library,
      shaper,
    );
    assert.deepEqual(errors(f), []);
    const [x, y] = centerOf(marksOf(f, "d")[0]!);
    near(x, 2.5);
    near(y, 1);
  });

  void test("a Code cursor sits in the gutter at its line, and glides between lines", () => {
    const at = (cursor: number, props: Record<string, unknown> = {}) => {
      const f = code(10, { cursor, ...props });
      assert.deepEqual(errors(f), []);
      const m = f.marks.find((x) => x.key === "mir/cursor")!;
      return { f, m, box: markBox(m) };
    };
    const { f, m, box } = at(12);
    const mir = f.nodes.get("mir")!;
    near((box.y0 + box.y1) / 2, mir.anchors.l12![1]);
    // In the gutter: inside the panel, left of the line numbers.
    assert.ok(box.x0 > mir.box.x0 && box.x1 < mir.anchors.l12start![0]);
    assert.equal(m.opacity, 1);
    const half = at(11.5).box;
    near(
      (half.y0 + half.y1) / 2,
      (mir.anchors.l11![1] + mir.anchors.l12![1]) / 2,
    );
    // Scrolled out of the window, it is hidden at its row.
    assert.equal(at(13, { show: [10, 11] }).m.opacity, 0);
  });

  void test("a cursor off the code is a warning on the prop", () => {
    const f = code(10, { cursor: 20 });
    assert.match(
      f.issues.map(formatIssue).join("\n"),
      /node "mir": prop "cursor": cursor 20 is outside the code, whose lines run from 10 to 13/,
    );
  });
});

void suite("names of nodes are never computed", () => {
  const boxes: SceneNode[] = [
    { id: "a", use: "Box", props: { label: "a" }, place: { at: "left" } },
    { id: "b", use: "Box", props: { label: "b" }, place: { at: "right" } },
  ];
  const params = { x: { value: 0, min: 0, max: 2 } };

  void test("a computed name is refused on every branch, not only the one taken", () => {
    const f = run(
      scene(
        [
          ...boxes,
          {
            id: "c",
            use: "Connector",
            props: { from: "a", to: { $: "x > 1 ? 'b' : 'a'" } },
          },
        ],
        params,
      ),
    );
    assert.deepEqual(errors(f), [
      'node "c": prop "to": is computed and may give the name of a node, but Connector reads the nodes it names before anything is computed, to place them first and measure their parts, so a computed name would draw nothing. Write it out; to change it, set it at a word',
    ]);
  });

  void test("a derived param that may give a name is refused, whatever it gives now", () => {
    const f = run(
      scene(
        [
          ...boxes,
          { id: "d", use: "Dots", props: { dots: [{ at: { $: "pick" } }] } },
        ],
        { ...params, pick: { $: "x > 1 ? 'a.center' : [0, 0]" } },
      ),
    );
    assert.match(
      errors(f).join("\n"),
      /node "d": prop "dots\[0\].at": is computed and may give the name of a node/,
    );
  });

  void test("a layout's items computed are refused", () => {
    const f = run(
      scene([
        ...boxes.map(({ place: _, ...n }) => n),
        { id: "r", use: "Row", props: { items: { $: "['a', 'b']" } } },
      ]),
    );
    assert.match(
      errors(f).join("\n"),
      /node "r": prop "items": is computed and may give the name of a node, but Row reads/,
    );
  });

  void test("computed points where a name could go are fine, as a list too", () => {
    const f = run(
      scene(
        [
          ...boxes,
          {
            id: "d",
            use: "Dots",
            props: {
              dots: {
                $: "[{at: [x, 0], label: 'p'}, {at: @a.center, label: 'q'}]",
              },
            },
          },
        ],
        params,
      ),
    );
    assert.deepEqual(errors(f), []);
    assert.ok(marksOf(f, "d").length > 0);
  });
});

void suite("a node's rotate, computed", () => {
  const bar = (rotate: unknown, extra: Partial<SceneNode> = {}): Scene =>
    scene(
      [
        {
          id: "bar",
          use: "Box",
          props: { label: "", width: 4, height: 1 },
          rotate,
          ...extra,
        } as SceneNode,
      ],
      { s: { value: 0, min: 0, max: 1 } },
    );

  void test("turns the node as its param moves", () => {
    const flat = run(bar({ $: "s * 90" }));
    assert.deepEqual(errors(flat), []);
    const box = flat.nodes.get("bar")!.box;
    assert.ok(box.x1 - box.x0 > box.y1 - box.y0, "flat at s = 0");
    const up = run(bar({ $: "s * 90" }), { s: 1 }).nodes.get("bar")!.box;
    assert.ok(up.y1 - up.y0 > up.x1 - up.x0, "upright at s = 1");
    assert.ok(flat.paramsRead.has("s"));
  });

  void test("swings from a computed turn to a written one", () => {
    const s = bar(0);
    const half = evaluateScene(s, STANDARD_COMPONENTS, shaper, {
      params: { s: 1 },
      blend: new Map([
        ["bar", { from: s.nodes[0]!.props, rotate: { $: "s * 90" }, t: 0.5 }],
      ]),
    });
    assert.deepEqual(errors(half), []);
    // Halfway from the computed 90 to the written 0, it stands at 45,
    // its turned box as wide as it is tall.
    const box = half.nodes.get("bar")!.box;
    near(box.x1 - box.x0, box.y1 - box.y0);
  });

  void test("says what it gave when it is not a number of degrees", () => {
    const f = run(bar({ $: "'up'" }));
    assert.match(
      errors(f).join("\n"),
      /node "bar": prop "rotate": expression "'up'": gives "up", but rotate is a number of degrees, counter-clockwise/,
    );
  });
});
