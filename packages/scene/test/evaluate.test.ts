import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { parseColor } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { CAPTION_ROOM, EDGE_ROOM, viewBox } from "../src/lint.ts";
import { formatIssue } from "../src/mark.ts";
import type { Frame } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { frameToSvg } from "../src/svg.ts";
import { STANDARD_COMPONENTS, camera3d, circle, polygon } from "../src/std.ts";
import { apply, boxHeight, transformBox } from "../src/geometry.ts";

const shaper = await testShaper();

function scene(nodes: SceneNode[], extra: Partial<Scene> = {}): Scene {
  return { name: "test", nodes, params: {}, camera: {}, ...extra };
}

function run(s: Scene, library = STANDARD_COMPONENTS, params = {}): Frame {
  return evaluateScene(s, library, shaper, { params });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("evaluateScene", () => {
  void test("places a dot exactly on a plotted curve through the plot's anchor", () => {
    const f = run(
      scene(
        [
          {
            id: "plot",
            use: "Plot",
            props: {
              f: "x^2",
              x: [-3, 3],
              y: [-0.5, 9],
              width: 6.5,
              height: 4.6,
            },
            place: { at: "left", margin: 0.8 },
          },
          {
            id: "ball",
            use: "Dot",
            props: { at: { $: "@plot.origin + [x * 6.5/6, (x^2) * 4.6/9.5]" } },
          },
        ],
        { params: { x: { value: 2.2 } } },
      ),
    );
    assert.deepEqual(errors(f), []);
    const dot = f.marks.find((m) => m.key === "ball/dot")!;
    const b = transformBox(dot.matrix, pathBounds(dot.path));
    const center = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2] as const;
    // The curve's point at x = 2.2, mapped by the plot's own axes.
    const plot = f.nodes.get("plot")!;
    const origin = plot.anchors.origin!;
    near(center[0], origin[0] + (2.2 * 6.5) / 6, 1e-6);
    near(center[1], origin[1] + (2.2 * 2.2 * 4.6) / 9.5, 1e-6);
    // And the drawn curve passes through that point: interpolate between
    // the curve's on-curve points that bracket the dot's x.
    const curve = f.marks.find((m) => m.key === "plot/f0")!;
    const pts = curve.path[0]!.pts;
    const onCurve: (readonly [number, number])[] = [];
    for (let i = 0; i < pts.length; i += 6) {
      onCurve.push(apply(curve.matrix, pts[i]!, pts[i + 1]!));
    }
    const k = onCurve.findIndex((p) => p[0] >= center[0]);
    const [p0, p1] = [onCurve[k - 1]!, onCurve[k]!];
    const y = p0[1] + ((center[0] - p0[0]) / (p1[0] - p0[0])) * (p1[1] - p0[1]);
    near(y, center[1], 2e-3);
  });

  void test("keeps a node where its component drew it when nothing places it", () => {
    const f = run(scene([{ id: "d", use: "Dot", props: { at: [1, 2] } }]));
    const info = f.nodes.get("d")!;
    near(info.anchors.dot![0], 1);
    near(info.anchors.dot![1], 2);
  });

  void test("solves beside, align and frame relations", () => {
    const f = run(
      scene([
        {
          id: "a",
          use: "Box",
          props: { width: 2, height: 1 },
          place: { at: "topLeft", margin: 0.5 },
        },
        {
          id: "b",
          use: "Box",
          props: { width: 1, height: 1 },
          place: { beside: "a", gap: 0.5 },
        },
        {
          id: "c",
          use: "Box",
          props: { width: 1, height: 2 },
          place: [{ beside: "a", side: "below", gap: 0.25, align: "start" }],
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("a")!.box;
    const b = f.nodes.get("b")!.box;
    const c = f.nodes.get("c")!.box;
    near(a.x0, -7.5);
    near(a.y1, 4);
    near(b.x0, a.x1 + 0.5);
    near((b.y0 + b.y1) / 2, (a.y0 + a.y1) / 2);
    near(c.y1, a.y0 - 0.25);
    near(c.x0, a.x0);
  });

  void test("scales a node to a width and lets another share its scale", () => {
    const f = run(
      scene([
        {
          id: "a",
          use: "Box",
          props: { width: 2, height: 1 },
          place: { width: 4 },
        },
        {
          id: "b",
          use: "Box",
          props: { width: 1, height: 1 },
          place: [{ sameScale: "a" }, { beside: "a" }],
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    near(f.nodes.get("a")!.scale, 2);
    near(f.nodes.get("b")!.scale, 2);
  });

  void test("reports two relations that fix the same axis", () => {
    const f = run(
      scene([
        { id: "a", use: "Box", props: {} },
        {
          id: "b",
          use: "Box",
          props: {},
          place: [{ beside: "a" }, { align: "left", with: "a" }],
        },
      ]),
    );
    assert.match(
      errors(f).join("\n"),
      /node "b": place \{"align":"left","with":"a"\} fixes x, but \{"beside":"a"\} already fixes x; give each axis one relation/,
    );
  });

  void test("a beside and an edge that clash name the axis each claims, and the fix", () => {
    const f = run(
      scene([
        { id: "a", use: "Box", props: {} },
        {
          id: "b",
          use: "Box",
          props: {},
          place: [{ beside: "a", side: "right" }, { at: "left" }],
        },
      ]),
    );
    assert.deepEqual(errors(f), [
      'node "b": place {"at":"left"} fixes x, but {"beside":"a","side":"right"} already fixes x; give each axis one relation. "beside" fixes both axes: x by its side, and y by its "align" ("start", "center" or "end" of "a"). Keep one: beside alone, or drop beside and give y a relation of its own: [{"at":"left"},{"align":"centerY","with":"a"}]',
    ]);
    // The fix it gives places the node.
    const fixed = run(
      scene([
        { id: "a", use: "Box", props: {} },
        {
          id: "b",
          use: "Box",
          props: {},
          place: [{ at: "left" }, { align: "centerY", with: "a" }],
        },
      ]),
    );
    assert.deepEqual(errors(fixed), []);
  });

  void test("names unknown components, params and nodes, with a suggestion", () => {
    const f = run(
      scene(
        [
          { id: "label", use: "Txt", props: { text: "hi" } },
          { id: "dot", use: "Dot", props: { at: { $: "[lr, 0]" } } },
          {
            id: "arrow",
            use: "Arrow",
            props: { from: { $: "@lable.right" }, to: [0, 0] },
          },
        ],
        { params: { lrate: { value: 1 } } },
      ),
    );
    const e = errors(f).join("\n");
    assert.match(
      e,
      /node "label": uses unknown component "Txt" \(did you mean "Text"\?\)/,
    );
    assert.match(e, /node "dot": prop "at": reads unknown param "lr"/);
    assert.match(
      e,
      /node "arrow": prop "from": reads @lable, but there is no node "lable" \(did you mean "label"\?\)/,
    );
  });

  void test("reports bad props by name and still draws the rest of the scene", () => {
    const f = run(
      scene([
        { id: "ok", use: "Text", props: { text: "fine" } },
        { id: "bad", use: "Dot", props: { r: "big" } },
      ]),
    );
    assert.match(errors(f).join("\n"), /node "bad": Dot: prop "r": .*number/i);
    assert.ok(f.nodes.has("ok"));
    assert.ok(!f.nodes.has("bad"));
  });

  void test("reports an expression's syntax error with its column", () => {
    const f = run(
      scene([{ id: "d", use: "Dot", props: { at: { $: "[1, 2" } } }]),
    );
    assert.match(
      errors(f).join("\n"),
      /node "d": prop "at": expression "\[1, 2" at column \d+: expected "\]"/,
    );
  });

  void test("detects anchors read in a cycle", () => {
    const f = run(
      scene([
        { id: "a", use: "Dot", props: { at: { $: "@b.center" } } },
        { id: "b", use: "Dot", props: { at: { $: "@a.center" } } },
      ]),
    );
    assert.match(errors(f).join("\n"), /cycle/);
  });

  void test("turns a throwing component into an issue for that node only", () => {
    const Boom = component({
      props: z.object({}),
      render: () => {
        throw new Error("kaboom");
      },
    }) as Component;
    const lib = new Map(STANDARD_COMPONENTS).set("Boom", Boom);
    const f = run(
      scene([
        { id: "x", use: "Boom" },
        { id: "y", use: "Text", props: { text: "still here" } },
      ]),
      lib,
    );
    assert.deepEqual(errors(f), [
      'node "x": Boom threw while rendering: kaboom',
    ]);
    assert.ok(f.nodes.has("y"));
  });

  void test("rejects geometry that is not finite", () => {
    const Bad = component({
      props: z.object({}),
      render: () => circle(NaN),
    }) as Component;
    const lib = new Map(STANDARD_COMPONENTS).set("Bad", Bad);
    const f = run(scene([{ id: "x", use: "Bad" }]), lib);
    assert.match(
      errors(f).join("\n"),
      /node "x": path "path0" has a coordinate that is not a finite number/,
    );
  });

  void test("exposes TeX terms as anchors", () => {
    const f = run(
      scene([{ id: "eq", use: "Math", props: { tex: "a + \\cssId{b}{b^2}" } }]),
    );
    const info = f.nodes.get("eq")!;
    assert.ok(info.parts.b !== undefined);
    assert.ok(info.parts.b.x0 > info.box.x0);
    assert.ok(f.marks.some((m) => m.key.startsWith("eq/tex/b/")));
  });

  void test("warns about text that would be too small to read", () => {
    const f = run(
      scene([
        { id: "tiny", use: "Text", props: { text: "small print", size: 0.1 } },
      ]),
    );
    assert.match(
      f.issues.map(formatIssue).join("\n"),
      /node "tiny": its text "small print" \(tiny\.text\) is 0\.1 tall on screen, under the legible minimum of 0\.2; give it "size": 0\.2, or zoom in/,
    );
  });

  void test("re-evaluates the same scene to the same frame", () => {
    const s = scene([
      { id: "t", use: "Text", props: { text: "same" }, place: { at: "top" } },
      { id: "p", use: "Plot", props: { f: "sin(x)" } },
    ]);
    assert.deepEqual(run(s).marks, run(s).marks);
  });

  void test("warns when a line runs through another node's text, not when it points at it", () => {
    const f = run(
      scene([
        { id: "label", use: "Text", props: { text: "a label in the way" } },
        { id: "through", use: "Arrow", props: { from: [-3, 0], to: [3, 0] } },
        {
          id: "eq",
          use: "Math",
          props: { tex: "x + \\cssId{y}{y}" },
          place: { center: [0, 3] },
        },
        {
          id: "at",
          use: "Arrow",
          props: { from: [0, 1.5], to: { $: "@eq.y.bottom - [0, 0.05]" } },
        },
      ]),
    );
    const w = f.issues
      .filter((i) => i.severity === "warning")
      .map(formatIssue)
      .join("\n");
    assert.match(
      w,
      /node "through": a line of it runs through the text "[^"]*" of "label"/,
    );
    assert.doesNotMatch(w, /node "at": a line of it runs through/);
  });

  void test("warns when a node crowds the edge of the view", () => {
    const f = run(
      scene([
        {
          id: "high",
          use: "Dot",
          props: { r: 0.3 },
          place: { at: "top", margin: 0.05 },
        },
      ]),
    );
    assert.match(
      f.issues.map(formatIssue).join("\n"),
      /node "high": sits 0\.05 from the top edge/,
    );
  });

  void test("names every edge a node crosses or crowds, not only the worst", () => {
    // A box below the bottom and past the right, as in a test session
    // that heard only of the right.
    const f = run(
      scene([
        {
          id: "corner",
          use: "Box",
          props: { width: 2, height: 1 },
          place: { center: [7.6, -4.3] },
        },
      ]),
    );
    const out = f.issues.map(formatIssue).join("\n");
    assert.match(out, /node "corner": extends 0\.6 past the right edge/);
    assert.match(out, /node "corner": extends 0\.3 past the bottom edge/);
    // Crowding two edges names both too.
    const g = run(
      scene([
        {
          id: "near",
          use: "Dot",
          props: { r: 0.3 },
          place: { at: "topLeft", margin: 0.1 },
        },
      ]),
    );
    const near = g.issues.map(formatIssue).join("\n");
    assert.match(near, /node "near": sits 0\.1 from the top edge/);
    assert.match(near, /node "near": sits 0\.1 from the left edge/);
  });

  void test("warns when a node sits where the captions cover it", () => {
    const at = (margin: number) =>
      run(
        scene([
          {
            id: "low",
            use: "Dot",
            props: { r: 0.3 },
            place: { at: "bottom", margin },
          },
        ]),
      )
        .issues.map(formatIssue)
        .join("\n");
    assert.match(
      at(0.8),
      /node "low": sits 0\.8 from the bottom of the view, where the captions cover it/,
    );
    assert.doesNotMatch(at(1.2), /captions/);
  });

  void test("measures text by its glyphs, not its line box", () => {
    // "low" has no descender, so its glyphs stand above the bottom of
    // its line box: placed 1.05 up, it is drawn clear of the captions.
    const f = run(
      scene([
        {
          id: "low",
          use: "Text",
          props: { text: "low" },
          place: { at: "bottom", margin: 1.05 },
        },
      ]),
    );
    assert.doesNotMatch(f.issues.map(formatIssue).join("\n"), /captions/);
  });

  void test("measures what a component draws, not its bounds()", () => {
    // A small layout box, and a drawing that reaches past it: the way a
    // 3D component's turned corner reaches past its fixed bounds.
    const Reach = component({
      props: z.object({ down: z.number(), opacity: z.number().default(1) }),
      render: (p) => [
        circle(0.5, { key: "body", fill: "teal" }),
        polygon(
          [
            [-0.2, 0],
            [0.2, 0],
            [0, -p.down],
          ],
          { key: "corner", fill: "teal", opacity: p.opacity },
        ),
      ],
      bounds: () => [-0.5, -0.5, 0.5, 0.5],
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Reach", Reach]]);
    const warnings = (props: Record<string, unknown>) =>
      run(scene([{ id: "r", use: "Reach", props }]), library)
        .issues.map(formatIssue)
        .join("\n");
    // The box sits 4 above the bottom; the corner reaches 0.5 from it.
    assert.match(
      warnings({ down: 4 }),
      /node "r": sits 0\.5 from the bottom of the view, where the captions cover it/,
    );
    assert.match(
      warnings({ down: 5 }),
      /node "r": extends 0\.5 past the bottom edge of the camera's view; move it up at least 1\.6, above the captions, or make it smaller/,
    );
    // A mark nobody can see is not drawn, so it is not measured.
    assert.equal(warnings({ down: 5, opacity: 0 }), "");
    // And the layout box still lays the node out.
    const f = run(
      scene([{ id: "r", use: "Reach", props: { down: 5 } }]),
      library,
    );
    assert.deepEqual(f.nodes.get("r")!.box, {
      x0: -0.5,
      y0: -0.5,
      x1: 0.5,
      y1: 0.5,
    });
  });

  void test("places a node at a point of the frame, nudged by an offset", () => {
    const f = run(
      scene([
        {
          id: "a",
          use: "Dot",
          props: { r: 0.5 },
          place: { at: "right", margin: 0.5, offset: [-1, 2] },
        },
        {
          id: "b",
          use: "Dot",
          props: { r: 0.25 },
          place: { inside: "a", at: "topLeft", pad: 0, offset: [0.25, -0.1] },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("a")!.box;
    // The margin insets the right edge from the frame's; the offset
    // then moves it 1 left, and the center 2 up from the frame's.
    near(a.x1, 8 - 0.5 - 1);
    near((a.y0 + a.y1) / 2, 2);
    const b = f.nodes.get("b")!.box;
    near(b.x0, a.x0 + 0.25);
    near(b.y1, a.y1 - 0.1);
  });

  void test("says what an offset must be, by relation", () => {
    const f = run(
      scene([
        { id: "a", use: "Dot", place: { at: "top", offset: 1 } as never },
        {
          id: "b",
          use: "Dot",
          place: { align: "left", with: "a", offset: [1, 2] } as never,
        },
      ]),
    );
    assert.deepEqual(errors(f), [
      'node "a": place {"at":"top","offset":1}: "offset" must be [dx, dy] numbers, the nudge from where "at" puts the node',
      'node "b": place {"align":"left","with":"a","offset":[1,2]}: "offset" beside "align" must be a number, the distance from the aligned edge',
    ]);
    // An offset in a relation of its own has nothing to nudge from: it
    // belongs inside the "at" relation, whatever it was given as.
    for (const offset of [[0, 0.3], 0.3]) {
      const lone = run(
        scene([
          {
            id: "c",
            use: "Dot",
            place: [{ at: "left", margin: 1.2 }, { offset }] as never,
          },
        ]),
      );
      assert.match(
        errors(lone).join("\n"),
        /"offset" nudges the node from where the rest of its own relation puts it, so it has nothing to nudge from here: put "offset": \[dx, dy\] inside the "at" relation/,
      );
    }
  });

  void test("a Plot draws its curves only from and to the x given, and clips them to y", () => {
    // x [0, 4] and y [0, 2] on a 7 by 4.5 plot at the origin: x maps to
    // 7/4 x - 3.5 and y to 2.25 y - 2.25.
    const curve = (props: Record<string, unknown>, t = 0) => {
      const f = run(
        scene(
          [{ id: "p", use: "Plot", props: { x: [0, 4], y: [0, 2], ...props } }],
          { params: { t: { value: t } } },
        ),
      );
      assert.deepEqual(errors(f), []);
      const m = f.marks.find((k) => k.key === "p/f0")!;
      return { box: transformBox(m.matrix, pathBounds(m.path)), mark: m };
    };
    // Revealed up to a param: nothing is drawn past it, not even a flat
    // line, and the curve starts where "from" says.
    const revealed = curve({ f: "x / 4", from: 0.5, to: { $: "t" } }, 1);
    near(revealed.box.x0, 0.5 * 1.75 - 3.5);
    near(revealed.box.x1, 1 * 1.75 - 3.5);
    // Nothing at all before the reveal starts.
    assert.equal(curve({ f: "x / 4", to: { $: "t" } }, 0).mark.path.length, 0);
    // x^2 leaves the top at x = sqrt(2): the curve stops on the edge
    // there, and draws nothing above it.
    const clipped = curve({ f: "x^2" });
    near(clipped.box.y1, 2 * 2.25 - 2.25, 1e-9);
    near(clipped.box.x1, Math.SQRT2 * 1.75 - 3.5, 1e-6);
    // A curve leaving and coming back is two pieces, each ending on an
    // edge.
    const wave = curve({ f: "1 + 1.5 * sin(3 * x)" });
    assert.ok(wave.mark.path.length > 2);
    near(wave.box.y0, -2.25, 1e-9);
    near(wave.box.y1, 2.25, 1e-9);
  });

  void test("a Plot's curves each take their own color, reveal, dashes and label", () => {
    const f = run(
      scene(
        [
          {
            id: "p",
            use: "Plot",
            props: {
              x: [0, 4],
              y: [0, 2],
              from: 1,
              colors: ["teal", "orange", "red"],
              f: [
                "x / 4",
                { f: "x / 2", to: { $: "home" }, label: "stays home" },
                {
                  f: "1",
                  color: "gray",
                  from: 0,
                  dash: [0.1, 0.1],
                  label: "day one",
                },
                { f: "x / 3", to: { $: "goes" }, label: "goes in" },
              ],
            },
          },
        ],
        { params: { home: { value: 2 }, goes: { value: 0 } } },
      ),
    );
    assert.deepEqual(errors(f), []);
    const curve = (k: string) => f.marks.find((m) => m.key === `p/${k}`);
    const box = (k: string) =>
      transformBox(curve(k)!.matrix, pathBounds(curve(k)!.path));
    // The plot's "from" holds unless a curve gives its own; "to" reads
    // a param per curve.
    near(box("f0").x0, 1 * 1.75 - 3.5);
    near(box("f1").x0, 1 * 1.75 - 3.5);
    near(box("f1").x1, 2 * 1.75 - 3.5);
    near(box("f2").x0, -3.5);
    // An entry's color wins over "colors", which wins over the default.
    assert.deepEqual(curve("f0")!.stroke, parseColor("teal"));
    assert.deepEqual(curve("f1")!.stroke, parseColor("orange"));
    assert.deepEqual(curve("f2")!.stroke, parseColor("gray"));
    assert.deepEqual(curve("f2")!.dash, [0.1, 0.1]);
    assert.equal(curve("f1")!.dash, null);
    // Labels sit at the visible ends, in their curves' colors; a curve
    // with nothing drawn yet has none.
    const label = (k: string) =>
      f.marks.filter(
        (m) => m.key.startsWith(`p/${k}-label/text/`) && m.halo !== true,
      );
    assert.equal(label("f3").length, 0);
    const home = label("f1");
    assert.ok(home.length > 0);
    assert.deepEqual(home[0]!.fill, curve("f1")!.stroke);
    const textBox = (ms: typeof home) =>
      ms
        .map((m) => transformBox(m.matrix, pathBounds(m.path)))
        .reduce((a, b) => ({
          x0: Math.min(a.x0, b.x0),
          y0: Math.min(a.y0, b.y0),
          x1: Math.max(a.x1, b.x1),
          y1: Math.max(a.y1, b.y1),
        }));
    const end = { x: box("f1").x1, y: box("f1").y1 };
    const hb = textBox(home);
    assert.ok(
      hb.x0 >= end.x - 0.05 && hb.x0 < end.x + 0.4,
      `"stays home" starts just right of its curve's end (${hb.x0} vs ${end.x})`,
    );
    assert.ok(hb.y0 < end.y + 0.3 && hb.y1 > end.y - 0.3);
    // "day one" runs to the right edge, and its label stands beyond it,
    // in the room the plot holds for it there (#196), clear of the other
    // label.
    const db = textBox(label("f2"));
    assert.ok(db.x0 > box("f2").x1 - 0.05, `${db.x0} vs ${box("f2").x1}`);
    assert.ok(db.x1 < hb.x0 || db.x0 > hb.x1 || db.y1 < hb.y0 || db.y0 > hb.y1);
  });

  void test("a curve's label keeps clear of the axes and the labels before it", () => {
    // Two curves end at the same point, on the x axis: neither label
    // may cross the axis or the other.
    const f = run(
      scene([
        {
          id: "p",
          use: "Plot",
          props: {
            x: [0, 4],
            y: [0, 2],
            xLabel: "time",
            f: [
              { f: "2 - x / 2", label: "first" },
              { f: "(4 - x) / 2", label: "second" },
            ],
          },
        },
      ]),
    );
    const boxOf = (prefix: string) =>
      f.marks
        .filter((m) => m.key.startsWith(prefix) && m.halo !== true)
        .map((m) => transformBox(m.matrix, pathBounds(m.path)))
        .reduce((a, b) => ({
          x0: Math.min(a.x0, b.x0),
          y0: Math.min(a.y0, b.y0),
          x1: Math.max(a.x1, b.x1),
          y1: Math.max(a.y1, b.y1),
        }));
    const first = boxOf("p/f0-label/text/");
    const second = boxOf("p/f1-label/text/");
    const xAxis = boxOf("p/axes/xAxis/");
    const time = boxOf("p/axes/xLabel/");
    const apart = (a: typeof first, b: typeof first) =>
      a.x1 <= b.x0 || b.x1 <= a.x0 || a.y1 <= b.y0 || b.y1 <= a.y0;
    assert.ok(apart(first, second), "the labels do not overlap");
    for (const l of [first, second]) {
      assert.ok(apart(l, xAxis), "a label does not cross the x axis");
      assert.ok(apart(l, time), "nor the axis's own label");
    }
  });

  void test("axis labels are plain text, and TeX in dollars", () => {
    const f = run(
      scene([
        {
          id: "p",
          use: "Plot",
          props: { xLabel: "that morning", yLabel: "$\\theta$" },
        },
        { id: "q", use: "Plot", props: { yLabel: "\\theta" } },
      ]),
    );
    const glyphs = (key: string) =>
      f.marks.filter((m) => m.key.startsWith(key)).map((m) => m.glyph);
    // Plain text keeps its space: two words, eleven letters.
    assert.equal(glyphs("p/axes/xLabel/").length, 11);
    const words = f.marks
      .filter((m) => m.key.startsWith("p/axes/xLabel/"))
      .map((m) => transformBox(m.matrix, pathBounds(m.path)));
    const gaps = words.slice(1).map((b, i) => b.x0 - words[i]!.x1);
    assert.ok(Math.max(...gaps) > 0.06, "a space between the words");
    // TeX typesets: \theta is one glyph.
    assert.equal(glyphs("p/axes/yLabel").length, 1);
    // TeX without dollars is drawn as written, with a warning saying so.
    const warnings = f.issues.map(formatIssue).join("\n");
    assert.match(
      warnings,
      /node "q": prop "yLabel": yLabel "\\\\theta" looks like TeX, but labels are plain text unless wrapped in dollars; to typeset it, write "\$\\\\theta\$"/,
    );
    assert.doesNotMatch(warnings, /node "p": prop/);
  });

  void test("a Box wraps a long label to its width and grows to hold it, with a caption under it", () => {
    const f = run(
      scene([
        {
          id: "one",
          use: "Box",
          props: { label: "scheduler", width: 3 },
          place: { center: [-4, 0] },
        },
        {
          id: "wrapped",
          use: "Box",
          props: { label: "virtual filesystem and the page cache", width: 3 },
          place: { center: [0, 0] },
        },
        {
          id: "captioned",
          use: "Box",
          props: { label: "scheduler", caption: "kernel/sched/", width: 3 },
          place: { center: [4, 0] },
        },
      ]),
    );
    assert.deepEqual(
      f.issues.map(formatIssue),
      [],
      "nothing runs past an edge",
    );
    const height = (id: string) => boxHeight(f.nodes.get(id)!.box);
    assert.ok(height("wrapped") > height("one") * 1.6, "wrapped is taller");
    assert.ok(height("captioned") > height("one"), "a caption adds a line");
    const textBox = (prefix: string) =>
      f.marks
        .filter((m) => m.key.startsWith(prefix))
        .map((m) => transformBox(m.matrix, pathBounds(m.path)))
        .reduce((a, b) => ({
          x0: Math.min(a.x0, b.x0),
          y0: Math.min(a.y0, b.y0),
          x1: Math.max(a.x1, b.x1),
          y1: Math.max(a.y1, b.y1),
        }));
    const label = textBox("captioned/label/");
    const caption = textBox("captioned/caption/");
    assert.ok(caption.y1 < label.y0, "the caption sits under the label");
    assert.ok(boxHeight(caption) < boxHeight(label), "and is smaller than it");
    // Label and caption are centered in the box together.
    const box = f.nodes.get("captioned")!.box;
    near((label.y1 + caption.y0) / 2 - (box.y0 + box.y1) / 2, 0, 0.12);
    // Snug: a caption adds about its own line, not half a box again,
    // and the text keeps clear of the box's edges.
    assert.ok(
      height("captioned") < height("one") + 0.2,
      `snug (${height("captioned")} against ${height("one")})`,
    );
    assert.ok(label.y1 < box.y1 - 0.15 && caption.y0 > box.y0 + 0.15);
  });

  void test("a Plot warns when one of its lines strikes through a tick number", () => {
    const plot = (from: [number, number]) =>
      run(
        scene([
          {
            id: "p",
            use: "Plot",
            props: {
              f: "x",
              x: [-1, 2],
              y: [-1, 2],
              xStep: 0.5,
              numbers: true,
              lines: [{ from, to: [0.5, 2], dash: [0.1, 0.08] }],
            },
          },
        ]),
      )
        .issues.map(formatIssue)
        .join("\n");
    assert.match(
      plot([0.5, -1]),
      /node "p": prop "lines": lines\[0\] from \[0\.5, -1\] to \[0\.5, 2\] runs through the tick number "0\.5"; end the line at the axis/,
    );
    // Ending at the axis, it stops above the number.
    assert.doesNotMatch(plot([0.5, 0]), /tick number/);
  });

  void test("a point outside a Plot's ranges is not drawn, and does not move the plot", () => {
    // A session hid points until their time with "t >= 1 ? 5 : -50".
    // Drawn at -50, the point stretched the plot's layout box, so "at"
    // centered the stretched box and threw the axes off the screen.
    const at = (t: number) =>
      run(
        scene(
          [
            {
              id: "track",
              use: "Plot",
              props: {
                x: [0, 4],
                y: [0, 10],
                points: {
                  early: { x: 1, y: 5 },
                  late: { x: 2, y: { $: "t >= 1 ? 5 : -50" } },
                },
                lines: [{ from: [2, 5], to: [{ $: "2 + clamp(t, 0, 1)" }, 5] }],
              },
              place: { at: "right", margin: 0.6 },
            },
          ],
          { params: { t: { value: t } } },
        ),
      );
    const hidden = at(0);
    const shown = at(1);
    assert.deepEqual(errors(hidden), []);
    assert.deepEqual(
      hidden.nodes.get("track")!.box,
      shown.nodes.get("track")!.box,
    );
    const axis = (f: Frame) =>
      f.marks.find((m) => m.key.startsWith("track/axes/xAxis"))!;
    assert.deepEqual(axis(hidden).matrix, axis(shown).matrix);
    const keys = (f: Frame) => f.marks.map((m) => m.key).join("\n");
    assert.doesNotMatch(keys(hidden), /points\/late\//);
    assert.match(keys(shown), /points\/late\//);
    // A line whose ends meet draws nothing, not a stray dot.
    assert.doesNotMatch(keys(hidden), /track\/lines\/line0/);
    assert.match(keys(shown), /track\/lines\/line0/);
    assert.deepEqual(
      hidden.issues.filter((i) => i.severity === "warning").map(formatIssue),
      [
        'node "track": prop "points": point "late" lies outside the plot\'s x and y ranges, so it is not drawn; to show a point later, add it to "points" with a set when it should appear',
      ],
    );
  });

  void test("a chirp revealed to its end stays inside its plot", () => {
    // The gravitational-wave session's chirp, on a y range its last
    // swings exceed, top and bottom: it reaches each edge and no further.
    const f = run(
      scene(
        [
          {
            id: "chirp",
            use: "Plot",
            props: {
              f: "0.55*(3.05-x)^(-0.25)*cos(40*(3.05-x)^0.625)",
              x: [0, 3],
              y: [-0.8, 0.8],
              width: 6.5,
              height: 3,
              to: { $: "tt" },
            },
          },
        ],
        { params: { tt: { value: 2.99 } } },
      ),
    );
    const m = f.marks.find((k) => k.key === "chirp/f0")!;
    const box = transformBox(m.matrix, pathBounds(m.path));
    near(box.y1, 1.5, 1e-9);
    near(box.y0, -1.5, 1e-9);
  });

  void test("places a node against a TeX term, and names the terms when one is missing", () => {
    const f = run(
      scene([
        { id: "eq", use: "Math", props: { tex: "a + \\cssId{b}{b^2}" } },
        {
          id: "note",
          use: "Text",
          props: { text: "squared" },
          place: { beside: "eq.b", side: "above", gap: 0.2 },
        },
        {
          id: "bad",
          use: "Text",
          props: { text: "x" },
          place: { beside: "eq.c" },
        },
      ]),
    );
    assert.deepEqual(errors(f), [
      'node "bad": is placed relative to "eq.c", but "eq" has no part, anchor or keyed element "c"; it has parts b; keyed elements tex; to name a term, key it in the TeX with \\cssId{c}{…}',
    ]);
    const term = f.nodes.get("eq")!.parts.b!;
    const note = f.nodes.get("note")!.box;
    near((note.x0 + note.x1) / 2, (term.x0 + term.x1) / 2);
    near(note.y0, term.y1 + 0.2);
  });

  void test("rejects an expression naming a relation's node with a message, not a crash", () => {
    const f = run(
      scene([
        { id: "a", use: "Dot" },
        {
          id: "b",
          use: "Text",
          props: { text: "t" },
          place: { beside: { $: "@a.top" } } as never,
        },
      ]),
    );
    assert.match(
      errors(f).join("\n"),
      /node "b": place .*: "beside" must be written out, not computed. A relation computes only its numbers and points \(origin, center, offset/,
    );
  });

  void test("colors TeX terms by key", () => {
    const f = run(
      scene([
        {
          id: "eq",
          use: "Math",
          props: { tex: "a + \\cssId{b}{b}", colors: { b: "#ff0000" } },
        },
      ]),
    );
    const b = f.marks.find((m) => m.key.startsWith("eq/tex/b/"))!;
    const a = f.marks.find((m) => m.key === "eq/tex/u1d44e")!;
    assert.deepEqual(b.fill, [1, 0, 0, 1]);
    assert.notDeepEqual(a.fill, [1, 0, 0, 1]);
  });

  void test("lays a component out by its fixed bounds when it declares them", () => {
    const Grow = component({
      props: z.object({ r: z.number() }),
      render: (p) => circle(p.r),
      bounds: () => [-2, -1, 2, 1],
    }) as Component;
    const lib = new Map(STANDARD_COMPONENTS).set("Grow", Grow);
    const f = run(
      scene([
        { id: "g", use: "Grow", props: { r: 0.3 } },
        {
          id: "t",
          use: "Text",
          props: { text: "next" },
          place: { beside: "g", gap: 0 },
        },
      ]),
      lib,
    );
    near(f.nodes.get("t")!.box.x0, 2);
  });

  void test("puts Plot points and lines in the plot's own coordinates, clipped to it", () => {
    const f = run(
      scene([
        {
          id: "p",
          use: "Plot",
          props: {
            f: "x^2",
            x: [-3, 3],
            y: [-1, 9],
            points: { a: { x: 1, y: 1 } },
            lines: [{ from: [1, 1], to: [2, 4], extend: true }],
          },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("p")!;
    // Width 7 over x in [-3, 3]; height 4.5 over y in [-1, 9]; centered.
    near(info.anchors.a![0], (1 + 3) * (7 / 6) - 3.5);
    near(info.anchors.a![1], (1 + 1) * (4.5 / 10) - 2.25);
    const secant = f.marks.find((m) => m.key === "p/lines/line0")!;
    const b = transformBox(secant.matrix, pathBounds(secant.path));
    // The secant y = 3x - 2 leaves through the right edge (x = 3, y = 7)
    // and the bottom (y = -1, x = 1/3); it stops at both.
    near(b.y1, info.anchors.origin![1] + 7 * 0.45, 1e-6);
    near(b.x1, info.anchors.origin![0] + 3 * (7 / 6), 1e-6);
    near(b.y0, info.anchors.origin![1] - 1 * 0.45, 1e-6);
  });

  void test("a Slider is a node that says which param it sets, and where its track runs", () => {
    const f = run(
      scene(
        [
          {
            id: "s",
            use: "Slider",
            props: { param: "lr", width: 4 },
            place: { center: [1, -2] },
          },
        ],
        {
          params: {
            lr: { value: 0.3, min: 0, max: 1.2, label: "learning rate" },
          },
        },
      ),
      STANDARD_COMPONENTS,
      { lr: 0.9 },
    );
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("s")!;
    assert.deepEqual(info.control, {
      kind: "slider",
      param: "lr",
      value: 0.9,
      min: 0,
      max: 1.2,
      step: 0.01,
      label: "learning rate",
    });
    const start = info.anchors.start!;
    const end = info.anchors.end!;
    near(end[0] - start[0], 4);
    near(start[1], end[1]);
    // The thumb sits three quarters along, at 0.9 of 0..1.2.
    near(info.anchors.thumb![0], start[0] + 3);
    // The value's text is a mark like any other.
    assert.ok(f.marks.some((m) => m.key.startsWith("s/value")));
  });

  void test("a Slider's label keeps clear of its value, cut short with a warning", () => {
    const slider = (label: string) =>
      run(
        scene([{ id: "s", use: "Slider", props: { param: "rem" } }], {
          params: { rem: { value: 3, min: 0, max: 10, step: 0.5, label } },
        }),
      );
    const textOf = (f: Frame, key: string) =>
      f.marks
        .filter((m) => m.key.startsWith(`s/${key}/`))
        .map((m) => transformBox(m.matrix, pathBounds(m.path)));
    const long = slider("excess of inert primes (rem)");
    const label = textOf(long, "label");
    const value = textOf(long, "value");
    const right = Math.max(...label.map((b) => b.x1));
    const left = Math.min(...value.map((b) => b.x0));
    assert.ok(
      right < left - 0.1,
      `label ends at ${right}, value starts at ${left}`,
    );
    assert.ok(long.marks.some((m) => m.glyph === "…"));
    assert.match(
      long.issues.map(formatIssue).join("\n"),
      /node "s": prop "label": its label "excess of inert primes \(rem\)" is too long to sit beside the value, so it is cut to "excess of[^"]*…"; widen the slider \("width": [\d.]+\) or shorten the label/,
    );
    // A label that fits is left whole, with nothing to say.
    const short = slider("rem");
    assert.deepEqual(short.issues.map(formatIssue), []);
    assert.equal(textOf(short, "label").length, 3);
  });

  void test("a control names what its param lacks", () => {
    const missing = run(
      scene([{ id: "s", use: "Slider", props: { param: "lr" } }]),
    );
    assert.match(errors(missing).join("\n"), /no param "lr": declare it/);
    const noRange = run(
      scene([{ id: "s", use: "Slider", props: { param: "lr" } }], {
        params: { lr: { value: 0.3 } },
      }),
    );
    assert.match(errors(noRange).join("\n"), /needs "min" and "max"/);
    // A Toggle on a number flips it between two ends, which must differ.
    const toggle = run(
      scene([{ id: "t", use: "Toggle", props: { param: "lr" } }], {
        params: { lr: { value: 0.3, min: 1, max: 1 } },
      }),
    );
    assert.match(
      errors(toggle).join("\n"),
      /a Toggle flips a number between its "min" and "max", 0 and 1 unless given, so "max" must be above "min"/,
    );
  });

  void test("a node can be dragged by one of its anchors, to set a param", () => {
    const plot = (
      drag: Record<string, unknown>,
      params: Record<string, unknown>,
    ) =>
      run(
        scene(
          [
            {
              id: "p",
              use: "Plot",
              props: {
                f: "x^2",
                points: { pt: { x: { $: "a" }, y: { $: "a^2" } } },
              },
              drag: drag as never,
            },
          ],
          { params: params as never },
        ),
        STANDARD_COMPONENTS,
        { a: 1.5 },
      );
    const f = plot(
      { param: "a", anchor: "pt" },
      { a: { value: 1, min: -2, max: 2, label: "a" } },
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(f.nodes.get("p")!.drag, {
      param: "a",
      anchor: "pt",
      value: 1.5,
      min: -2,
      max: 2,
      step: 0.05,
      label: "a",
    });
    assert.match(
      errors(plot({ param: "a", anchor: "pt" }, { a: { value: 1 } })).join(
        "\n",
      ),
      /drag: "a" must be a number param with "min" and "max"/,
    );
    assert.match(
      errors(
        plot(
          { param: "a", anchor: "nope" },
          { a: { value: 1, min: 0, max: 2 } },
        ),
      ).join("\n"),
      /drag: "p" has no anchor, part or keyed element "nope"; .*anchors origin, pt;/,
    );
  });

  void test("a node can be dragged by a keyed element of its drawing, held by its middle", () => {
    const Track = component({
      props: z.object({ o: z.number().default(0) }),
      render: (p) => [
        circle(0.2, { key: "marker", at: [-2 + 4 * p.o, 0], fill: "teal" }),
      ],
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Track", Track]]);
    const f = (anchor: string) =>
      run(
        scene(
          [
            {
              id: "t",
              use: "Track",
              props: { o: { $: "o" } },
              drag: { param: "o", anchor },
            },
          ],
          { params: { o: { value: 0.25, min: 0, max: 1 } } },
        ),
        library,
      );
    const ok = f("marker");
    assert.deepEqual(errors(ok), []);
    assert.equal(ok.nodes.get("t")!.drag!.anchor, "marker");
    // Its middle as drawn, where the frame put it: the circle's center.
    const box = ok.nodes.get("t")!.box;
    const [x, y] = ok.nodes.get("t")!.anchors.marker!;
    near(y, (box.y0 + box.y1) / 2);
    near(x, box.x0 + 0.2);
    assert.deepEqual(errors(f("markr")), [
      'node "t": prop "drag.anchor": drag: "t" has no anchor, part or keyed element "markr" (did you mean "marker"?); give a point of the box (center, top, …), or it has keyed elements marker',
    ]);
  });

  void test("a node can be clicked to add to, set, flip or restart a param", () => {
    const params = {
      a: { value: 0.5, min: 0, max: 1, label: "admiration" },
      on: { value: false },
      free: { value: 1 },
      swing: { value: 99, clock: true as const },
    };
    const clicked = (click: Record<string, unknown>) =>
      run(
        scene([{ id: "praise", use: "Dot", click }], {
          params,
        }),
        STANDARD_COMPONENTS,
        { a: 0.2 },
      );
    const add = clicked({ param: "a", add: 0.3 });
    assert.deepEqual(errors(add), []);
    assert.deepEqual(add.nodes.get("praise")!.click, {
      param: "a",
      does: "add",
      amount: 0.3,
      value: 0.2,
      min: 0,
      max: 1,
      label: "praise: adds 0.3 to admiration",
    });
    assert.equal(
      clicked({ param: "on", toggle: true }).nodes.get("praise")!.click!.does,
      "toggle",
    );
    assert.deepEqual(
      clicked({ param: "a", set: 1, label: "max it out" }).nodes.get("praise")!
        .click,
      {
        param: "a",
        does: "set",
        to: 1,
        value: 0.2,
        min: 0,
        max: 1,
        label: "max it out",
      },
    );
    // A clock takes no verb: a click can only restart it.
    assert.equal(
      clicked({ param: "swing" }).nodes.get("praise")!.click!.does,
      "restart",
    );
    const refused = (click: Record<string, unknown>, why: RegExp) => {
      const f = clicked(click);
      assert.equal(f.nodes.get("praise")!.click, undefined);
      assert.match(errors(f).join("\n"), why);
    };
    refused({ param: "nope", add: 1 }, /click: there is no param "nope"/);
    refused({ param: "a" }, /click: say what a click does to "a"/);
    refused({ param: "on", add: 1 }, /"add" takes a number param/);
    refused({ param: "a", toggle: true }, /"toggle" flips a true\/false/);
    refused({ param: "free", add: 1 }, /declare its "min" and "max"/);
    refused({ param: "a", set: 2 }, /"set" 2 is outside "a"'s range/);
    refused({ param: "a", set: true }, /so "set" cannot be true/);
    refused(
      { param: "swing", add: 1 },
      /"swing" is a clock, which a click can only restart/,
    );
  });

  void test("a Button restarts a clock, and dips as it is pressed", () => {
    const button = (params: Scene["params"], swing?: number) =>
      run(
        scene(
          [
            {
              id: "go",
              use: "Button",
              props: { param: "swing", label: "Swing!" },
            },
          ],
          { params },
        ),
        STANDARD_COMPONENTS,
        swing === undefined ? {} : { swing },
      );
    const params = { swing: { value: 99, clock: true as const } };
    const rest = button(params);
    assert.deepEqual(errors(rest), []);
    assert.deepEqual(rest.nodes.get("go")!.control, {
      kind: "button",
      param: "swing",
      label: "Swing!",
    });
    const face = (f: Frame) =>
      transformBox(
        f.marks.find((m) => m.key === "go/face")!.matrix,
        pathBounds(f.marks.find((m) => m.key === "go/face")!.path),
      );
    // Just pressed, the face sits lower and a ring goes out; a moment
    // later it is back where it rests, and its box never moves.
    const pressed = button(params, 0.02);
    assert.ok(face(pressed).y0 < face(rest).y0 - 0.05);
    assert.ok(pressed.marks.some((m) => m.key === "go/ring"));
    assert.ok(!rest.marks.some((m) => m.key === "go/ring"));
    near(face(button(params, 1)).y0, face(rest).y0);
    assert.deepEqual(pressed.nodes.get("go")!.box, rest.nodes.get("go")!.box);
    // Any other param is refused, with how to declare one.
    assert.match(
      errors(button({ swing: { value: 0, min: 0, max: 1 } })).join("\n"),
      /a press restarts a clock, which then reads the seconds since: declare "swing" as \{"value": 99, "clock": true\}/,
    );
  });

  void test("a Slider marks its stops, names the named ones, and lights the one reached", () => {
    const slider = (stops: unknown[], fold = 0.4, width = 4) =>
      run(
        scene(
          [
            {
              id: "s",
              use: "Slider",
              props: { param: "fold", stops, width },
            },
          ],
          { params: { fold: { value: 0, min: 0, max: 1 } } },
        ),
        STANDARD_COMPONENTS,
        { fold: fold },
      );
    const named = [
      0,
      { value: 0.4, label: "square base" },
      { value: 1, label: "bird base" },
    ];
    const f = slider(named);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(f.issues.map(formatIssue), []);
    assert.deepEqual(f.nodes.get("s")!.control, {
      kind: "slider",
      param: "fold",
      value: 0.4,
      min: 0,
      max: 1,
      step: 0.01,
      label: "fold",
      stops: [
        { value: 0 },
        { value: 0.4, label: "square base" },
        { value: 1, label: "bird base" },
      ],
    });
    const keys = new Set(f.marks.map((m) => m.key.split("/")[1]));
    for (const k of ["tick1", "tick2", "tick3", "stop2", "stop3"]) {
      assert.ok(keys.has(k), `has ${k}`);
    }
    assert.ok(!keys.has("stop1"), "an unnamed stop has only its tick");
    // The stop the thumb rests on is lit; the others are not.
    const color = (frame: Frame, key: string) =>
      frame.marks.find((m) => m.key.startsWith(`s/${key}/`))!.fill;
    assert.notDeepEqual(color(f, "stop2"), color(f, "stop3"));
    assert.deepEqual(color(slider(named, 1), "stop2"), color(f, "stop3"));
    // The names hang below the track, inside the Slider's box, and the
    // name at the end is kept within it.
    const box = f.nodes.get("s")!.box;
    for (const m of f.marks.filter((x) => /^s\/stop/.test(x.key))) {
      const b = transformBox(m.matrix, pathBounds(m.path));
      assert.ok(b.y0 >= box.y0 - 1e-6 && b.x1 <= box.x1 + 1e-6, m.key);
    }
    // Names too close to share the track are warned about.
    const crowded = slider(
      [
        { value: 0.4, label: "square base" },
        { value: 0.5, label: "bird base" },
      ],
      0.4,
      3,
    );
    assert.match(
      crowded.issues.map(formatIssue).join("\n"),
      /stops "square base" and "bird base" are too close for their names to fit under the track; widen the slider \("width": [\d.]+\)/,
    );
    assert.match(
      errors(slider([1.5])).join("\n"),
      /stop 1.5 is outside "fold"'s range, 0 to 1/,
    );
  });

  void test("warns when text runs past the shape it sits in", () => {
    const box = (label: string) =>
      run(
        scene([
          { id: "b", use: "Box", props: { label, width: 2, height: 0.8 } },
        ]),
      )
        .issues.map(formatIssue)
        .join("\n");
    assert.match(
      box("a label far too long for its box"),
      /node "b": its text "a label far too long for its box" runs .* past the edge of "b\.box", the shape it sits in/,
    );
    assert.doesNotMatch(box("fits"), /past the edge/);
  });

  void test("a Connector joins two nodes by id, between the sides that face", () => {
    const f = run(
      scene([
        {
          id: "a",
          use: "Box",
          props: { label: "a" },
          place: { center: [-3, 0] },
        },
        {
          id: "b",
          use: "Box",
          props: { label: "b" },
          place: { center: [3, 0] },
        },
        {
          id: "c",
          use: "Box",
          props: { label: "c" },
          place: { center: [3, -3] },
        },
        { id: "ab", use: "Connector", props: { from: "a", to: "b" } },
        { id: "ac", use: "Connector", props: { from: "a", to: "c" } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("a")!.box;
    const b = f.nodes.get("b")!.box;
    const c = f.nodes.get("c")!.box;
    const ab = f.nodes.get("ab")!.anchors;
    near(ab.from![0], a.x1);
    near(ab.to![0], b.x0);
    near(ab.from![1], ab.to![1]);
    // a and c sit diagonally, so one turn joins them. Out of a's right
    // side and into c's top would turn inside b, so the route turns the
    // other way: out of a's bottom and into c's left side.
    const ac = f.nodes.get("ac")!.anchors;
    near(ac.from![0], (a.x0 + a.x1) / 2);
    near(ac.from![1], a.y0);
    near(ac.to![0], c.x0);
    near(ac.to![1], (c.y0 + c.y1) / 2);
    const typo = run(
      scene([
        { id: "core", use: "Box", props: { label: "core" } },
        { id: "x", use: "Connector", props: { from: "cor", to: "core" } },
      ]),
    );
    assert.match(
      errors(typo).join("\n"),
      /names node "cor", but there is no such node \(did you mean "core"\?\)/,
    );
  });

  void test("a bent Arrow's label sits outside the bend", () => {
    const labelY = (bend: number) => {
      const f = run(
        scene([
          {
            id: "a",
            use: "Arrow",
            props: { from: [-3, 0], to: [3, 0], bend, label: "x" },
          },
        ]),
      );
      const glyphs = f.marks.filter((m) => m.key.startsWith("a/label"));
      const box = glyphs.map((m) => transformBox(m.matrix, pathBounds(m.path)));
      return (
        (Math.min(...box.map((b) => b.y0)) +
          Math.max(...box.map((b) => b.y1))) /
        2
      );
    };
    // Travel is +x, so a positive bend bows up (left) and a negative one down.
    assert.ok(labelY(0.3) > 0.3 * 6, `above the upward bow (${labelY(0.3)})`);
    assert.ok(
      labelY(-0.3) < -0.3 * 6,
      `below the downward bow (${labelY(-0.3)})`,
    );
  });

  void test("an upright Arrow's label sits clear of the shaft, on either side", () => {
    const arrowAt = (props: Record<string, unknown>) => {
      const f = run(
        scene([
          {
            id: "a",
            use: "Arrow",
            props: {
              from: [0, 0],
              to: [0, 0.8],
              label: "the signal",
              ...props,
            },
          },
        ]),
      );
      const glyphs = f.marks.filter((m) => m.key.startsWith("a/label"));
      const bs = glyphs.map((m) => transformBox(m.matrix, pathBounds(m.path)));
      return {
        x0: Math.min(...bs.map((b) => b.x0)),
        x1: Math.max(...bs.map((b) => b.x1)),
        warnings: f.issues.map(formatIssue),
      };
    };
    // Travel is up, so left of travel is -x: the whole label lies left
    // of the shaft at x = 0 and its half width, and right for "right".
    const left = arrowAt({ labelSide: "left" });
    assert.ok(left.x1 < -0.045 / 2, `left of the shaft (${left.x1})`);
    assert.deepEqual(left.warnings, []);
    const right = arrowAt({ labelSide: "right" });
    assert.ok(right.x0 > 0.045 / 2, `right of the shaft (${right.x0})`);
    // A deep bend with the label forced inside it can't be cleared.
    const inside = arrowAt({
      from: [-1, 0],
      to: [1, 0],
      bend: 0.6,
      labelSide: "right",
    });
    assert.ok(
      inside.warnings.some((w) =>
        w.startsWith(
          'node "a": prop "label": its label "the signal" lies across its own shaft, which bends round into it; let labelSide be "auto"',
        ),
      ),
      inside.warnings.join("\n"),
    );
  });

  void test("a Row lays its nodes out with equal gaps, and is placed as one", () => {
    const f = run(
      scene([
        { id: "a", use: "Box", props: { label: "a", width: 1, height: 1 } },
        { id: "b", use: "Box", props: { label: "b", width: 2, height: 0.6 } },
        { id: "c", use: "Box", props: { label: "c", width: 1, height: 1 } },
        {
          id: "r",
          use: "Row",
          props: { items: ["a", "b", "c"], gap: 0.5, align: "start" },
          place: { at: "top", margin: 1 },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const box = (id: string) => f.nodes.get(id)!.box;
    near(box("b").x0 - box("a").x1, 0.5, 1e-6);
    near(box("c").x0 - box("b").x1, 0.5, 1e-6);
    // Centered as a whole, its top a margin below the frame's top.
    near((box("a").x0 + box("c").x1) / 2, 0, 1e-6);
    near(box("r").y1, 4.5 - 1, 1e-6);
    // "start" aligns the row's tops.
    near(box("b").y1, box("a").y1, 1e-6);
  });

  void test("a Grid fills rows, sizing columns and rows to their largest cells", () => {
    const cell = (id: string, w: number) => ({
      id,
      use: "Box",
      props: { label: id, width: w, height: 1 },
    });
    const f = run(
      scene([
        cell("a", 1),
        cell("b", 3),
        cell("c", 2),
        cell("d", 1),
        {
          id: "g",
          use: "Grid",
          props: { items: ["a", "b", "c", "d"], columns: 2, gap: 0.5 },
          place: { center: [0, 0] },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const c = (id: string): [number, number] => {
      const b = f.nodes.get(id)!.box;
      return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    };
    // Column widths 2 and 3, gap 0.5, 5.5 in all: centers at -1.75 and 1.25.
    near(c("a")[0], -1.75, 1e-6);
    near(c("c")[0], -1.75, 1e-6);
    near(c("b")[0], 1.25, 1e-6);
    near(c("a")[1], 0.75, 1e-6);
    near(c("d")[1], -0.75, 1e-6);
  });

  void test("a layout's nodes take no place of their own, and must exist", () => {
    const f = run(
      scene([
        { id: "a", use: "Box", props: { label: "a" }, place: { at: "left" } },
        { id: "r", use: "Row", props: { items: ["a", "bee"] } },
        { id: "b", use: "Box", props: { label: "b" } },
      ]),
    );
    const text = errors(f).join("\n");
    assert.match(
      text,
      /node "a": is arranged by "r", so it takes no "place" of its own/,
    );
    assert.match(text, /arranges "bee", but there is no such node/);
  });

  void test("a focus dims every node but those named, and a layout's items with it", () => {
    const f = run(
      scene(
        [
          { id: "a", use: "Box", props: { label: "a" } },
          { id: "b", use: "Box", props: { label: "b" } },
          { id: "r", use: "Row", props: { items: ["a", "b"] } },
          { id: "c", use: "Box", props: { label: "c" }, place: { at: "top" } },
        ],
        { focus: ["r"] },
      ),
    );
    assert.deepEqual(errors(f), []);
    const opacity = (id: string) =>
      Math.max(...f.marks.filter((m) => m.node === id).map((m) => m.opacity));
    assert.equal(opacity("a"), 1);
    assert.equal(opacity("b"), 1);
    assert.ok(opacity("c") < 0.3);
  });

  void test("Code warns of an emphasis on a token it cannot find, and says why", () => {
    const warned = (token: string, show?: [number, number]) =>
      run(
        scene([
          {
            id: "c",
            use: "Code",
            props: {
              source:
                'let first = s1;\nprintln!("{first}");\nlet second = first;',
              lang: "rust",
              start: 4,
              ...(show === undefined ? {} : { show }),
              emphasis: [{ token, style: "box" }],
            },
          },
        ]),
      )
        .issues.filter((i) => i.severity === "warning")
        .map(formatIssue);
    // The second use is inside a string, one token: mark it by range.
    assert.deepEqual(warned("first#3"), [
      'node "c": prop "emphasis": emphasis on token "first#3": "first#3" marks nothing: "first" is used 2 times, but its other uses appear only inside a string, which is one token; to mark it there, use {"range": "l5:12-16"}; its tokens: first, s1, println, second',
    ]);
    assert.match(
      warned("frist")[0]!,
      /"frist" is not a token of the code \(did you mean "first"\?\); its tokens: first, s1/,
    );
    assert.deepEqual(warned("first#2"), []);
    // Scrolled out of the shown lines, it marks nothing on purpose.
    assert.deepEqual(warned("second", [4, 5]), []);
  });

  void test("Code highlights tokens, keys lines, and anchors lines and identifiers", () => {
    const source = "const x = run(1); // go\nreturn x;";
    const f = run(
      scene([
        {
          id: "c",
          use: "Code",
          props: {
            source,
            start: 10,
            emphasis: [
              { token: "run", style: "squiggle" },
              { lines: 11, style: "band" },
            ],
          },
        },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const keys = f.marks.map((m) => m.key);
    for (const k of [
      "c/l10/t0",
      "c/l10/t1",
      "c/l11/t0",
      "c/squiggle0",
      "c/band0",
      "c/n10",
      "c/n11",
    ]) {
      assert.ok(
        keys.some((m) => m === k || m.startsWith(`${k}/`)),
        `${k} is drawn`,
      );
    }
    const a = f.nodes.get("c")!.anchors;
    assert.ok(
      a.l10 !== undefined && a.l11 !== undefined && a.l10start !== undefined,
    );
    assert.ok(
      a.run !== undefined && a.x !== undefined,
      "identifiers are anchors",
    );
    assert.ok(a.l10[1] > a.l11[1], "line 11 is below line 10");
    const bad = run(
      scene([
        {
          id: "c",
          use: "Code",
          props: { source, emphasis: [{ token: "run", lines: 1 }] },
        },
      ]),
    );
    assert.match(
      errors(bad).join("\n"),
      /give exactly one of "lines", "token" or "range"/,
    );
  });

  void test("Code dedents, shows a window, squiggles a line's text only, and has parts", () => {
    const source = "    function f() {\n      return 1;\n    }\n    f();";
    const code = (props: Record<string, unknown>) =>
      run(scene([{ id: "c", use: "Code", props: { source, ...props } }]));
    const all = code({ emphasis: [{ lines: 2, style: "squiggle" }] });
    assert.deepEqual(errors(all), []);
    // Dedented: "function" starts the first line, at the left of the text.
    const first = all.marks.find((m) => m.key.startsWith("c/l1/t0/"))!;
    const left = transformBox(first.matrix, pathBounds(first.path)).x0;
    const sq = all.marks.find((m) => m.key.startsWith("c/squiggle0"))!;
    const sb = transformBox(sq.matrix, pathBounds(sq.path));
    // Under "return 1;" only: after its two-space indent, not the panel's width.
    assert.ok(
      sb.x0 > left + 0.2,
      `starts after the indent (${sb.x0} vs ${left})`,
    );
    assert.ok(
      sb.x1 - sb.x0 < 9 * 0.17,
      `as long as "return 1;" (${sb.x1 - sb.x0})`,
    );
    const info = all.nodes.get("c")!;
    assert.ok(
      info.parts.l2 !== undefined && info.parts.f !== undefined,
      "lines and identifiers are parts",
    );
    // A window of lines 2 to 3: line 1 is not drawn, the box is two lines tall.
    const win = code({ show: [2, 3] });
    assert.deepEqual(errors(win), []);
    assert.ok(
      win.marks
        .filter((m) => m.key.startsWith("c/l1/"))
        .every((m) => m.opacity === 0),
    );
    assert.ok(boxHeight(win.nodes.get("c")!.box) < boxHeight(info.box));
  });

  void test("Code gives a letter and its combining accent one column, as drawn", () => {
    // "café" written with é whole, and with e and a combining accent.
    const xAt = (word: string) => {
      const f = run(
        scene([
          { id: "c", use: "Code", props: { source: `s = "${word}"; x` } },
        ]),
      );
      assert.deepEqual(errors(f), []);
      const x = f.marks.find((m) => m.key.startsWith("c/l1/t4/"))!;
      return transformBox(x.matrix, pathBounds(x.path)).x0;
    };
    near(xAt("café"), xAt("café"), 1e-9);
  });

  void test("a Connector can end on a part of a node, leaving it sideways", () => {
    const f = run(
      scene([
        {
          id: "c",
          use: "Code",
          props: { source: "a();\nb();\nc();" },
          place: { center: [-2, 0] },
        },
        {
          id: "box",
          use: "Box",
          props: { label: "b" },
          place: { center: [4, -3] },
        },
        { id: "k", use: "Connector", props: { from: "c.l2", to: "box" } },
      ]),
    );
    assert.deepEqual(errors(f), []);
    const from = f.nodes.get("k")!.anchors.from!;
    const panel = f.nodes.get("c")!.box;
    near(from[0], panel.x1, 1e-6);
    const typo = run(
      scene([
        { id: "c", use: "Code", props: { source: "a();" } },
        { id: "box", use: "Box", props: { label: "b" } },
        { id: "k", use: "Connector", props: { from: "c.l9", to: "box" } },
      ]),
    );
    assert.match(
      errors(typo).join("\n"),
      /prop "from": names "c.l9", but "c" has no part, anchor or keyed element "l9"; it has parts l1, a;/,
    );
  });

  void test("text scaled below the legible size is flagged", () => {
    const f = run(
      scene([
        {
          id: "t",
          use: "Text",
          props: { text: "small", size: 0.3 },
          place: { scale: 0.5 },
        },
      ]),
    );
    assert.match(
      f.issues.map(formatIssue).join("\n"),
      /node "t": its text "small" \(t\.text\) is 0\.15 tall on screen, under the legible minimum of 0\.2; it is drawn at scale 0\.5, and a "scale" of 0\.67 in its "place" would make it legible, or give it "size": 0\.4, or zoom in/,
    );
  });

  void test("a small figure's name is warned with the labelSize that keeps it readable", () => {
    const person = (props: Record<string, unknown>) =>
      run(
        scene([
          {
            id: "ann",
            use: "Person",
            props: { label: "Ann", ...props },
            place: { scale: 0.5 },
          },
        ]),
      );
    const small = person({});
    assert.match(
      small.issues.map(formatIssue).join("\n"),
      /node "ann": its text "Ann" \(ann\.label\) is 0\.15 tall on screen, under the legible minimum of 0\.2; it is drawn at scale 0\.5, and a "scale" of 0\.67 in its "place" would make it legible, or give it "labelSize": 0\.4, or zoom in/,
    );
    // Given it, the name reads, and the figure's box makes room for it.
    const sized = person({ labelSize: 0.4 });
    assert.doesNotMatch(sized.issues.map(formatIssue).join("\n"), /units tall/);
    const box = (f: Frame) => f.nodes.get("ann")!.box;
    assert.ok(box(sized).y0 < box(small).y0 - 0.05);
    near(box(sized).y1, box(small).y1);
  });

  void test("elements with depth draw farthest first, keeping their keys", () => {
    const lib = new Map(STANDARD_COMPONENTS);
    lib.set(
      "Stack",
      component({
        props: z.object({}),
        render: () => [
          circle(0.5, { key: "near", depth: 1, fill: "red" }),
          circle(0.5, { key: "far", depth: 5, fill: "blue" }),
          circle(0.5, { key: "flat", fill: "green" }),
        ],
      }),
    );
    const f = run(scene([{ id: "s", use: "Stack" }]), lib);
    assert.deepEqual(
      f.marks.map((m) => m.key),
      ["s/far", "s/near", "s/flat"],
    );
  });

  void test("depths equal but for a float's last bit draw as returned, on every machine", () => {
    // 0.1 + 0.2 is a bit above 0.3. Which of such a pair a machine
    // makes larger turns on its Math.sin (#168), so depth ties to a
    // millionth, and the order returned decides.
    const lib = new Map(STANDARD_COMPONENTS);
    lib.set(
      "Pair",
      component({
        props: z.object({ flip: z.boolean() }),
        render: (p) => {
          const pair = [
            circle(0.5, { key: "a", depth: 0.3, fill: "red" }),
            circle(0.5, { key: "b", depth: 0.1 + 0.2, fill: "blue" }),
          ];
          return p.flip ? pair.reverse() : pair;
        },
      }),
    );
    const order = (flip: boolean) =>
      run(scene([{ id: "s", use: "Pair", props: { flip } }]), lib).marks.map(
        (m) => m.key,
      );
    assert.deepEqual(order(false), ["s/a", "s/b"]);
    assert.deepEqual(order(true), ["s/b", "s/a"]);
  });

  void test("camera3d projects with perspective: nearer is larger, and turns with yaw", () => {
    const cam = camera3d({ yaw: 0, pitch: 0, dist: 10 });
    const close = cam.project([1, -2, 0]);
    const away = cam.project([1, 2, 0]);
    assert.ok(close[2] < away[2], "depth grows away from the viewer");
    assert.ok(Math.abs(close[0]) > Math.abs(away[0]), "nearer is drawn larger");
    const turned = camera3d({ yaw: 90, pitch: 0, dist: 10 }).point([1, 0, 0]);
    near(turned[0], 0, 1e-9);
  });

  void test("an orbit names number params, and reports their values", () => {
    const f = run(
      scene([{ id: "d", use: "Dot", orbit: { yaw: "yaw", pitch: "pitch" } }], {
        params: { yaw: { value: 30, min: -90, max: 90 }, pitch: { value: 20 } },
      }),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(f.nodes.get("d")!.orbit, {
      yaw: { param: "yaw", value: 30, min: -90, max: 90 },
      pitch: { param: "pitch", value: 20 },
    });
    const bad = run(scene([{ id: "d", use: "Dot", orbit: { yaw: "nope" } }]));
    assert.match(
      errors(bad).join("\n"),
      /orbit: yaw "nope" must be a number param/,
    );
  });

  void test("a prop the component does not have is warned about, not dropped silently", () => {
    const f = run(
      scene([{ id: "b", use: "Box", props: { label: "x", lable: "y" } }]),
    );
    assert.match(
      f.issues.map(formatIssue).join("\n"),
      /node "b".*Box has no prop "lable" \(did you mean "label"\?\), so it is ignored/,
    );
    const dashed = run(
      scene([
        {
          id: "a",
          use: "Arrow",
          props: { from: [0, 0], to: [2, 0], dash: [0.1, 0.1] },
        },
      ]),
    );
    assert.deepEqual(
      f.issues.filter((i) => i.node === "a"),
      [],
    );
    assert.ok(
      dashed.marks.some((m) => m.key.endsWith("shaft") && m.dash !== null),
      "an Arrow takes dash",
    );
  });

  void test("an unknown prop suggests the name this component gives what another calls it", () => {
    const f = run(
      scene([
        { id: "a", use: "Box", props: { title: "x" } },
        { id: "g", use: "Group", props: { items: ["a"], label: "y" } },
        { id: "c", use: "Code", props: { code: "let x = 1;" } },
        { id: "t", use: "Text", props: { text: "z", fontSize: 0.4 } },
      ]),
    );
    const lines = f.issues.map(formatIssue).join("\n");
    assert.match(lines, /Box has no prop "title" \(did you mean "label"\?\)/);
    assert.match(lines, /Group has no prop "label" \(did you mean "title"\?\)/);
    // A required prop given under another name is an error, and says so.
    assert.match(
      lines,
      /node "c": Code: prop "source": .*; it was given "code", which Code calls "source"/,
    );
    assert.match(
      lines,
      /Text has no prop "fontSize" \(did you mean "size"\?\)/,
    );
  });

  void test("an Arrow or a Line given node ids says it takes points, and names Connector", () => {
    const f = run(
      scene([
        { id: "a", use: "Box", props: { label: "a" } },
        { id: "b", use: "Box", props: { label: "b" } },
        { id: "ab", use: "Arrow", props: { from: "a", to: "b" } },
        { id: "l", use: "Line", props: { from: "a", to: [1, 1] } },
      ]),
    );
    const lines = errors(f);
    assert.ok(
      lines.includes(
        'node "ab": Arrow: prop "from": Arrow takes points, [x, y] or {"$": "@a.right"}; to join two nodes, use a Connector, whose "from" and "to" are node ids',
      ),
      lines.join("\n"),
    );
    assert.match(
      lines.join("\n"),
      /node "l": Line: prop "from": Line takes points/,
    );
    // A point of the wrong shape keeps the plain message.
    const short = run(
      scene([{ id: "ab", use: "Arrow", props: { from: [0], to: [1, 1] } }]),
    );
    assert.doesNotMatch(errors(short).join("\n"), /Connector/);
  });

  void test("a clock cannot be set by a Slider, a drag or an orbit", () => {
    const params = { t: { value: 0, min: 0, max: 10, clock: true as const } };
    const refused = (node: SceneNode, what: string) => {
      const f = run(scene([node], { params }));
      assert.match(
        errors(f).join("\n"),
        new RegExp(
          `param "t" is a clock: it counts playback seconds by itself, so ${what} cannot set it`,
        ),
      );
    };
    refused({ id: "s", use: "Slider", props: { param: "t" } }, "a Slider");
    refused({ id: "d", use: "Dot", drag: { param: "t" } }, "drag");
    refused({ id: "d", use: "Dot", orbit: { yaw: "t" } }, "orbit");
    // A Button may only restart it, and a click too.
    for (const node of [
      { id: "b", use: "Button", props: { param: "t" } },
      { id: "d", use: "Dot", click: { param: "t" } },
    ]) {
      assert.deepEqual(errors(run(scene([node], { params }))), []);
    }
    // A session's own control is refused too, not only Slider.
    const Knob = component({
      describe: "A knob.",
      props: z.object({ param: z.string() }),
      render: () => circle(0.3, { key: "k" }),
      control: (p) => ({
        kind: "slider",
        param: p.param,
        value: 0,
        min: 0,
        max: 1,
        step: 0.1,
        label: "knob",
      }),
    });
    const f = run(
      scene([{ id: "k", use: "Knob", props: { param: "t" } }], { params }),
      new Map([...STANDARD_COMPONENTS, ["Knob", Knob as Component]]),
    );
    assert.match(errors(f).join("\n"), /so a Knob cannot set it/);
  });

  void test("pictures write translucency on the paint, never as an element's opacity", () => {
    const f = run(
      scene([{ id: "d", use: "Dot", props: { r: 0.5 }, opacity: 0.3 }]),
    );
    const svg = frameToSvg(f);
    assert.match(svg, /fill-opacity="0\.3"/);
    assert.doesNotMatch(svg, / opacity="/);
  });

  void test("the camera frames a part of a node, as parts are named elsewhere", () => {
    const f = run(
      scene(
        [
          {
            id: "plot",
            use: "Plot",
            props: { f: "x^2", points: { p: { x: 2, y: 4 } } },
          },
          { id: "far", use: "Dot", props: { at: [-6, -3] } },
        ],
        { camera: { focus: "plot.p", zoom: 3 } },
      ),
    );
    assert.deepEqual(errors(f), []);
    // The point stands in the middle of the room above the captions,
    // which is above the frame's middle.
    const p = f.nodes.get("plot")!.anchors.p!;
    near(f.view.center[0], p[0], 1e-6);
    near(f.view.center[1], p[1] - (CAPTION_ROOM - EDGE_ROOM) / 2 / 3, 1e-6);
    const bad = run(
      scene([{ id: "plot", use: "Plot", props: { f: "x^2" } }], {
        camera: { focus: "plot.nope" },
      }),
    );
    assert.match(
      errors(bad).join("\n"),
      /camera: focus names "plot.nope", but "plot" has no part, anchor or element "nope"; it has/,
    );
  });

  void test("a camera that frames nodes keeps them clear of the captions band, whatever its pad (#240)", () => {
    // The pad is room around the subject; the captions band at the
    // bottom and the margins at the edges are never the subject's.
    for (const camera of [
      { focus: "d" },
      { focus: "d", pad: 0 },
      { focus: "d", center: [0.5, 0.5] as [number, number] },
    ]) {
      const f = run(
        scene([{ id: "d", use: "Dot", props: { r: 1 } }], { camera }),
      );
      const view = viewBox(f.view);
      const box = f.nodes.get("d")!.box;
      const screen = (y: number) => (y - view.y0) * f.view.zoom;
      assert.ok(
        screen(box.y0) >= CAPTION_ROOM - 1e-6,
        `${JSON.stringify(camera)}: the dot stands ${screen(box.y0).toFixed(2)} from the bottom`,
      );
      assert.ok(
        (view.y1 - box.y1) * f.view.zoom >= EDGE_ROOM - 1e-6,
        `${JSON.stringify(camera)}: the dot reaches the top`,
      );
      assert.deepEqual(
        f.issues
          .filter((i) => i.node === "d" && i.severity === "warning")
          .map(formatIssue),
        [],
      );
    }
  });
});

void suite("components from the history and paper reports", () => {
  const warned = (f: Frame) =>
    f.issues.filter((i) => i.severity === "warning").map(formatIssue);
  const glyphs = (f: Frame, node: string) =>
    f.marks
      .filter((m) => m.node === node && m.glyph !== undefined)
      .map((m) => transformBox(m.matrix, pathBounds(m.path)));

  void test("a Dot's label takes a size, as a Box's does", () => {
    const tall = (size?: number) => {
      const f = run(
        scene([
          {
            id: "town",
            use: "Dot",
            props: { label: "Alesia", ...(size === undefined ? {} : { size }) },
          },
        ]),
      );
      assert.deepEqual(errors(f), []);
      return f.marks.find((m) => m.key === "town/label/A")!.textSize!;
    };
    near(tall(), 0.32);
    near(tall(0.24), 0.24);
  });

  void test("a short arrow's head shrinks to leave its shaft showing", () => {
    const head = (to: number) => {
      const f = run(
        scene([
          { id: "a", use: "Arrow", props: { from: [0, 0], to: [to, 0] } },
        ]),
      );
      const h = f.marks.find((m) => m.key === "a/arrow/head")!;
      const b = transformBox(h.matrix, pathBounds(h.path));
      return { length: b.x1 - b.x0, warnings: warned(f).join("\n") };
    };
    // Points 0.6 apart, 0.4 after the gaps: a smaller head, no warning.
    const short = head(0.6);
    assert.ok(short.length < 0.24 && short.length > 0.13, `${short.length}`);
    assert.equal(short.warnings, "");
    near(head(3).length, 0.22 * 1.1, 1e-9);
    // Too short even for the smallest head: warned, as before.
    assert.match(
      head(0.3).warnings,
      /lone arrowhead|little more than its head/,
    );
  });

  void test("a Box keeps a label on one line when its letters fit", () => {
    const rows = (label: string, width: number) => {
      const f = run(scene([{ id: "b", use: "Box", props: { label, width } }]));
      const bottoms = new Set(glyphs(f, "b").map((g) => Math.round(g.y0 * 4)));
      return { rows: bottoms.size, warnings: warned(f).join("\n") };
    };
    // Their ink fits; their advances, which were measured, did not.
    assert.equal(rows("Outsider reads", 2.7).rows, 1);
    assert.equal(rows("3  Discussion", 2.6).rows, 1);
    // Kept whole, however near the border, it says nothing.
    assert.equal(rows("Outsider reads", 2.7).warnings, "");
    // One that wraps says what width keeps it whole.
    assert.match(
      rows("Outsider reads", 2.4).warnings,
      /its label "Outsider reads" wraps to 2 lines in a width of 2\.4; a width of 2\.85 keeps it from wrapping/,
    );
    assert.equal(rows("Outsider reads", 3).warnings, "");
  });

  void test("a Box given a height that holds its wrapped label says nothing of the wrap", () => {
    const box = (props: Record<string, unknown>) => {
      const f = run(scene([{ id: "b", use: "Box", props }]));
      const bottoms = new Set(glyphs(f, "b").map((g) => Math.round(g.y0 * 4)));
      return { rows: bottoms.size, warnings: warned(f).join("\n") };
    };
    // Two lines in a box made tall enough for two: made so on purpose.
    const held = box({ label: "LDA immediate", width: 2.6, height: 1 });
    assert.equal(held.rows, 2);
    assert.equal(held.warnings, "");
    // Too short for them, the lines run out of it: still warned, with
    // the width that keeps the label on one line.
    assert.match(
      box({ label: "LDA immediate", width: 2.6, height: 0.6 }).warnings,
      /its label "LDA immediate" wraps to 2 lines in a width of 2\.6; a width of 2\.9 keeps it from wrapping/,
    );
    // A caption under the two lines needs more than the height gives.
    assert.match(
      box({
        label: "LDA immediate",
        caption: "loads a byte",
        width: 2.6,
        height: 1,
      }).warnings,
      /its label "LDA immediate" wraps to 2 lines/,
    );
    // A label that breaks its own lines said where they break: one more
    // is an accident, though the height holds it.
    assert.match(
      box({
        label: "Tools\nRead · Edit · Bash · Grep · WebSearch",
        size: 0.28,
        width: 4.6,
        height: 1.1,
      }).warnings,
      /wraps to 3 lines in a width of 4\.6/,
    );
    // With no height, the box grows, and the wrap is warned as before.
    assert.match(
      box({ label: "LDA immediate", width: 2.6 }).warnings,
      /wraps to 2 lines/,
    );
  });

  void test("a struck-through Text is crossed by a line of its own, and no line crosses it", () => {
    const f = run(
      scene([
        {
          id: "myth",
          use: "Text",
          props: { text: "Bats are blind\nand so are moles", strike: true },
        },
      ]),
    );
    const strikes = f.marks.filter((m) => m.key === "myth/text/strike");
    assert.equal(strikes.length, 1);
    // One stroke per line of the text, across its letters.
    assert.equal(strikes[0]!.path.length, 2);
    const ink = glyphs(f, "myth");
    const line = transformBox(strikes[0]!.matrix, pathBounds(strikes[0]!.path));
    near(line.x0, Math.min(...ink.map((b) => b.x0)), 1e-6);
    assert.deepEqual(warned(f), []);
  });

  void test("a blend that makes a value the props refuse morphs instead of failing", () => {
    const dots: SceneNode[] = [
      {
        id: "hill",
        use: "Blob",
        props: { rx: 2, ry: 1, fill: "gold" },
      },
      {
        id: "gauls",
        use: "Scatter",
        props: { inside: "hill", n: 12, r: 0.05 },
      },
    ];
    const f = evaluateScene(scene(dots), STANDARD_COMPONENTS, shaper, {
      blend: new Map([
        ["gauls", { from: { inside: "hill", n: 26, r: 0.05 }, t: 0.25 }],
      ]),
    });
    assert.deepEqual(errors(f), []);
    assert.equal(f.unblended?.has("gauls"), true);
    assert.equal(f.marks.filter((m) => m.node === "gauls").length, 12);
  });

  void test("a focus leaves a fixed node, such as a title, lit", () => {
    const f = run(
      scene(
        [
          { id: "title", use: "Text", props: { text: "Title" }, fixed: true },
          { id: "a", use: "Box", props: { label: "a" } },
          { id: "b", use: "Box", props: { label: "b" } },
        ],
        { focus: ["a"] },
      ),
    );
    const lit = (id: string) =>
      f.marks.filter((m) => m.node === id).every((m) => m.opacity === 1);
    assert.ok(lit("title"));
    assert.ok(lit("a"));
    assert.ok(!lit("b"));
  });
});
