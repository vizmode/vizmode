import assert from "node:assert/strict";
import { afterEach, suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import type { RenderContext } from "../src/component.ts";
import { rect, text } from "../src/draw.ts";
import type { EvaluateOptions } from "../src/evaluate.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import type { Element } from "../src/element.ts";
import { heldBy, madeAnew, madeEachFrame } from "../src/made.ts";
import type { RenderCost } from "../src/memo.ts";
import { keepRenders, keptPart, memoStats } from "../src/memo.ts";
import { raster } from "../src/raster.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle, use } from "../src/std.ts";

const shaper = await testShaper();

// Kept renders outlive a test, so each test names its nodes afresh where
// a render must run, rather than be taken from an earlier test's.

/** How many times each test component's render ran. */
const ran = new Map<string, number>();
const count = (name: string) => ran.set(name, (ran.get(name) ?? 0) + 1);

/** A bar as tall as the param it reads, which warns when it is negative. */
const Bar = component({
  props: z.object({ param: z.string(), width: z.number().default(1) }),
  render: (p, ctx) => {
    count("Bar");
    const h = Number(ctx.params[p.param]);
    if (h < 0) {
      ctx.warn(`"${p.param}" is negative, so the bar has no height`, "param");
    }
    return rect(p.width, Math.max(0.1, h), { key: "bar" });
  },
});

/** Draws at its props alone. */
const Dot = component({
  props: z.object({ r: z.number().default(0.5) }),
  render: (p) => {
    count("Dot");
    return circle(p.r, { key: "c" });
  },
});

/** A frame around a Bar it uses, sized by measuring it. */
const Framed = component({
  props: z.object({ param: z.string() }),
  render: (p, ctx) => {
    count("Framed");
    const inner = use("Bar", { param: p.param });
    const b = ctx.measure(inner);
    return [
      rect(b.x1 - b.x0 + 0.4, b.y1 - b.y0 + 0.4, { key: "frame" }),
      inner,
    ];
  },
});

/** Reads what another node draws, which is never kept. */
const Shadow = component({
  props: z.object({ of: z.string() }),
  nodeProps: ["of"],
  render: (p, ctx) => {
    count("Shadow");
    const ink = ctx.inkOf(p.of);
    return text(String(ink?.marks.length ?? 0), { key: "n" });
  },
});

/** A field of cells computed in render, reading a param. */
const Field = component({
  props: z.object({ k: z.number() }),
  render: (p, ctx) => {
    count("Field");
    const a = Number(ctx.params["a"] ?? 1);
    const rows = Array.from({ length: 20 }, (_, j) =>
      Array.from({ length: 30 }, (_, i) => Math.sin(p.k * i + a * j)),
    );
    return raster(rows, { key: "field", width: 3 });
  },
});

/**
 * A base kept apart as a part, as tall as the param "h" and as wide as
 * its "base" prop, which warns when negative; and a marker its "mover"
 * prop moves, drawn afresh.
 */
const Layered = component({
  props: z.object({
    base: z.number().default(1),
    mover: z.number().default(0),
  }),
  render: (p, ctx) => {
    count("Layered");
    const under = keptPart("under", p, ctx, (q, c) => {
      count("under");
      if (q.base < 0) {
        c.warn(`"base" is negative, so the base has no width`, "base");
      }
      const h = Number(c.params["h"] ?? 1);
      return [rect(Math.max(0.1, q.base), h, { key: "base" })];
    });
    return [...under, circle(0.2, { key: "mover", at: [p.mover, 0] })];
  },
});

/**
 * A body of 200 squares kept apart, posed each frame by swapping its
 * first 40 for squares moved by "mover": what a polyp drawn from a kept
 * one does (coral.ts).
 */
const Posed = component({
  props: z.object({ mover: z.number().default(0) }),
  render: (p, ctx) => {
    const body = keptPart("body", {}, ctx, () => squares(200, 0));
    return [...squares(40, p.mover), ...body.slice(40)];
  },
});

/**
 * A part that spreads the props it is given, so it reads each one
 * present and which are present: a tint an earlier show lacked must
 * draw it anew.
 */
const Spread = component({
  props: z.object({
    width: z.number().default(1),
    tint: z.string().optional(),
  }),
  render: (p, ctx) =>
    keptPart("all", p, ctx, (q) => {
      count("spread");
      const o = { ...q };
      return [rect(o.width, 1, { key: "r", fill: o.tint ?? "#000000" })];
    }),
});

/**
 * A part that spreads a view over its props, the view answering
 * "mover" itself, as a body plan's kept drawing answers its pose props.
 */
const Viewed = component({
  props: z.object({
    width: z.number().default(1),
    mover: z.number().default(0),
  }),
  render: (p, ctx) =>
    keptPart("all", p, ctx, (q) => {
      const view = new Proxy(q, {
        get: (t, name) => (name === "mover" ? 0 : t[name as keyof typeof t]),
      });
      const o = { ...view };
      return [rect(o.width, 1, { key: "r", at: [o.mover, 0] })];
    }),
});

function squares(n: number, at: number): Element[] {
  return Array.from({ length: n }, (_, i) =>
    rect(0.1, 0.1, { key: `s${i}`, at: [at + i / 10, 0] }),
  );
}

const library = new Map([
  ...STANDARD_COMPONENTS,
  ["Layered", Layered],
  ["Posed", Posed],
  ["Spread", Spread],
  ["Viewed", Viewed],
  ["Bar", Bar],
  ["Dot", Dot],
  ["Framed", Framed],
  ["Shadow", Shadow],
  ["Field", Field],
]);

function scene(nodes: SceneNode[], params: Record<string, ParamDef>): Scene {
  return { name: "memo", nodes, params, camera: {} };
}

function draw(s: Scene, options: EvaluateOptions = {}): Frame {
  return evaluateScene(s, library, shaper, { lint: false, ...options });
}

/** What a frame shows, for comparing two: its marks, issues and reads. */
function shown(f: Frame): unknown {
  return {
    marks: f.marks,
    issues: f.issues,
    read: [...f.paramsRead].sort(),
    nodes: [...f.nodes],
  };
}

afterEach(() => {
  ran.clear();
  keepRenders(true);
});

void suite("renders kept while what they read holds", () => {
  void test("a render runs again only when a param it reads changes", () => {
    const s = scene(
      [
        {
          id: "bar",
          use: "Bar",
          props: { param: "h" },
          place: { center: [0, 0] },
        },
        { id: "dot", use: "Dot", props: {}, place: { center: [3, 0] } },
      ],
      {
        h: { value: 1, min: 0, max: 3 },
        t: { value: 0, clock: true },
      },
    );
    draw(s, { params: { h: 1.5, t: 0 } });
    assert.deepEqual(Object.fromEntries(ran), { Bar: 1, Dot: 1 });
    // The clock moves, which neither reads: nothing renders.
    draw(s, { params: { h: 1.5, t: 0.5 } });
    draw(s, { params: { h: 1.5, t: 1 } });
    assert.deepEqual(Object.fromEntries(ran), { Bar: 1, Dot: 1 });
    // The param the Bar reads moves: the Bar renders, the Dot does not.
    draw(s, { params: { h: 2, t: 1 } });
    assert.deepEqual(Object.fromEntries(ran), { Bar: 2, Dot: 1 });
  });

  void test("a render whose props read a clock runs every frame", () => {
    const s = scene(
      [{ id: "dot", use: "Dot", props: { r: { $: "0.2 + t / 10" } } }],
      { t: { value: 0, clock: true } },
    );
    for (const t of [0, 0.1, 0.2, 0.3]) {
      draw(s, { params: { t } });
    }
    assert.equal(ran.get("Dot"), 4);
  });

  void test("a kept render draws exactly the frame a fresh one does", () => {
    const s = scene(
      [
        {
          id: "bar",
          use: "Bar",
          props: { param: "h" },
          place: { center: [0, 0] },
        },
        {
          id: "framed",
          use: "Framed",
          props: { param: "g" },
          place: { center: [3, 0] },
        },
        {
          id: "field",
          use: "Field",
          props: { k: 0.4 },
          place: { center: [0, 3] },
        },
      ],
      {
        h: { value: -1 },
        g: { value: 2 },
        a: { value: 1 },
        t: { value: 0, clock: true },
      },
    );
    const moments = [0, 0.5, 1, 1.5].map((t) => ({ t, h: -1, g: 2, a: 1 }));
    keepRenders(false);
    const fresh = moments.map((params) =>
      shown(evaluateScene(s, library, shaper, { params })),
    );
    keepRenders(true);
    const kept = moments.map((params) =>
      shown(evaluateScene(s, library, shaper, { params })),
    );
    assert.deepEqual(kept, fresh);
    assert.ok(memoStats.kept > 0);
  });

  void test("a kept render gives its warnings and its reads again", () => {
    const s = scene([{ id: "warner", use: "Bar", props: { param: "h" } }], {
      h: { value: -1 },
      t: { value: 0, clock: true },
    });
    const a = evaluateScene(s, library, shaper, { params: { t: 0 } });
    const b = evaluateScene(s, library, shaper, { params: { t: 1 } });
    assert.equal(ran.get("Bar"), 1);
    const warned = (f: Frame) =>
      f.issues.filter((i) => i.message.includes("negative")).length;
    assert.equal(warned(a), 1);
    assert.equal(warned(b), 1);
    assert.ok(b.paramsRead.has("h"), "the kept render's read is marked");
  });

  void test("a set between props renders at each point of its way", () => {
    const s = scene([{ id: "dot", use: "Dot", props: { r: 1 } }], {});
    const radii = [0.25, 0.5, 0.75].map((t) => {
      const f = draw(s, {
        blend: new Map([["dot", { from: { r: 0.5 }, t }]]),
      });
      return f.nodes.get("dot")!.box.x1;
    });
    assert.equal(ran.get("Dot"), 3);
    assert.ok(radii[0]! < radii[1]! && radii[1]! < radii[2]!, radii.join(", "));
  });

  void test("a component the drawing uses renders again when its own param moves", () => {
    const s = scene([{ id: "f", use: "Framed", props: { param: "g" } }], {
      g: { value: 1 },
      t: { value: 0, clock: true },
    });
    const small = draw(s, { params: { g: 1, t: 0 } });
    draw(s, { params: { g: 1, t: 1 } });
    assert.deepEqual(Object.fromEntries(ran), { Framed: 1, Bar: 1 });
    // Framed measured the Bar, so it reads what the Bar reads.
    const tall = draw(s, { params: { g: 2, t: 1 } });
    assert.equal(ran.get("Framed"), 2);
    const height = (f: Frame) => {
      const b = f.nodes.get("f")!.box;
      return b.y1 - b.y0;
    };
    assert.ok(height(tall) > height(small) + 0.5);
  });

  void test("a render that reads another node's drawing runs every time", () => {
    const s = scene(
      [
        { id: "lit", use: "Dot", props: {} },
        {
          id: "sh",
          use: "Shadow",
          props: { of: "lit" },
          place: { center: [2, 0] },
        },
      ],
      {},
    );
    draw(s);
    draw(s);
    assert.equal(ran.get("Shadow"), 2);
    assert.equal(ran.get("Dot"), 1);
  });

  void test("the zoom a render reads is asked again, so the second pass still runs", () => {
    const zoomed: number[] = [];
    const Detail = component({
      props: z.object({}),
      render: (_p, ctx: RenderContext) => {
        zoomed.push(ctx.zoom);
        return circle(ctx.zoom > 2 ? 1 : 0.5, { key: "c" });
      },
      bounds: () => [-1, -1, 1, 1],
    });
    const lib = new Map([...library, ["Detail", Detail]]);
    const s: Scene = {
      name: "zoom",
      nodes: [{ id: "d", use: "Detail", props: {} }],
      params: {},
      camera: { focus: "d" },
    };
    const a = evaluateScene(s, lib, shaper, { lint: false });
    const b = evaluateScene(s, lib, shaper, { lint: false });
    assert.deepEqual(a.marks, b.marks);
    // Both passes of the first evaluation ran; the second kept both.
    assert.equal(zoomed.length, 2);
  });
});

void suite("parts of a render kept apart", () => {
  const layered = (id: string, base: number) =>
    scene([{ id, use: "Layered", props: { base, mover: { $: "m" } } }], {
      m: { value: 0 },
      h: { value: 1 },
    });

  void test("a part is drawn again only when a prop or param it reads changes", () => {
    const s = layered("l1", 1);
    const keys = (f: Frame) => f.marks.map((m) => m.key);
    for (const m of [0, 1, 2]) {
      assert.deepEqual(keys(draw(s, { params: { m, h: 1 } })), [
        "l1/base",
        "l1/mover",
      ]);
    }
    assert.deepEqual(Object.fromEntries(ran), { Layered: 3, under: 1 });
    // A param it reads through its context.
    draw(s, { params: { m: 2, h: 2 } });
    assert.deepEqual(Object.fromEntries(ran), { Layered: 4, under: 2 });
    // A prop it reads.
    draw(layered("l1", 2), { params: { m: 2, h: 2 } });
    assert.deepEqual(Object.fromEntries(ran), { Layered: 5, under: 3 });
    // Back to the first, among the few kept.
    draw(s, { params: { m: 3, h: 1 } });
    assert.deepEqual(Object.fromEntries(ran), { Layered: 6, under: 3 });
  });

  void test("a kept part gives the frame, warnings and reads a drawn one does", () => {
    const s = layered("l2", -1);
    const moments = [0, 0.5, 1, 1.5].map((m) => ({ m, h: 1 }));
    keepRenders(false);
    const fresh = moments.map((params) =>
      shown(evaluateScene(s, library, shaper, { params })),
    );
    keepRenders(true);
    const before = memoStats.partsKept;
    const kept = moments.map((params) =>
      shown(evaluateScene(s, library, shaper, { params })),
    );
    assert.deepEqual(kept, fresh);
    assert.equal(memoStats.partsKept - before, 3);
    const f = evaluateScene(s, library, shaper, { params: { m: 2, h: 1 } });
    assert.deepEqual(
      f.issues.map((i) => i.message),
      [`"base" is negative, so the base has no width`],
    );
    assert.ok(f.paramsRead.has("h"));
  });

  void test("its cost is told apart, with the props and params it read", () => {
    const s = layered("l3", 1);
    for (const m of [0, 1]) {
      const f = evaluateScene(s, library, shaper, { params: { m, h: 1 } });
      const costs = f.renders?.get("l3") ?? [];
      assert.deepEqual(
        costs.map(({ size, drawing: _, ...c }) => ({ ...c, size })),
        [
          {
            use: "Layered",
            own: true,
            ticks: 0,
            cells: 0,
            size: costs[0]!.size,
            params: ["h"],
          },
          {
            use: "Layered",
            own: true,
            part: "under",
            props: ["base"],
            ticks: 0,
            cells: 0,
            size: costs[1]!.size,
            params: ["h"],
          },
        ],
      );
    }
    // The render's own size leaves the part's out: the marker's circle
    // alone, as a Dot of the same circle draws it.
    const f = evaluateScene(s, library, shaper, { params: { m: 0, h: 1 } });
    const [own, part] = f.renders!.get("l3")!;
    const dot = evaluateScene(
      scene([{ id: "c", use: "Dot", props: { r: 0.2 } }], {}),
      library,
      shaper,
    ).renders!.get("c")![0]!;
    assert.ok(part!.size > 0);
    assert.ok(Math.abs(own!.size - dot.size) <= 2, `${own!.size} ${dot.size}`);
  });

  void test("a part that spreads its props is drawn again for a prop an earlier show lacked", () => {
    const fill = (props: Record<string, unknown>) =>
      JSON.stringify(
        draw(scene([{ id: "spread", use: "Spread", props }], {})).marks.map(
          (m) => (m as unknown as { fill?: unknown }).fill,
        ),
      );
    const black = fill({});
    const red = fill({ tint: "#ff0000" });
    assert.equal(black, JSON.stringify([[0, 0, 0, 1]]));
    assert.equal(red, JSON.stringify([[1, 0, 0, 1]]));
    assert.equal(fill({}), black);
    // Each show drawn once, and taken again when it comes back.
    assert.equal(fill({ tint: "#ff0000" }), red);
    assert.equal(ran.get("spread"), 2);
  });

  void test("which props are given names none, so a view that answers one keeps it unread", () => {
    const s = scene(
      [{ id: "viewed", use: "Viewed", props: { mover: { $: "m" } } }],
      { m: { value: 0 } },
    );
    const f = evaluateScene(s, library, shaper, { params: { m: 1 } });
    const part = f.renders!.get("viewed")!.find((c) => c.part === "all")!;
    assert.deepEqual(part.props, ["width"]);
  });

  void test("a drawing posed from a kept part costs the shapes it builds anew", () => {
    const s = scene(
      [{ id: "posed", use: "Posed", props: { mover: { $: "m" } } }],
      { m: { value: 0 } },
    );
    const costs = (m: number) =>
      evaluateScene(s, library, shaper, { params: { m } }).renders!.get(
        "posed",
      )!;
    const before = costs(1);
    const now = costs(2);
    const [own, body] = madeEachFrame(now, before);
    // The 40 squares swapped in, not the 160 the body lends it, nor
    // nothing, as subtracting the body's size from the drawing's read.
    const forty = madeAnew(squares(40, 2));
    assert.equal(own!.size, forty);
    assert.equal(now[0]!.size, forty);
    assert.equal(body!.part, "body");
    assert.equal(now[1]!.size, madeAnew(squares(200, 0)));
    // What the frame before holds is not built again: the body, here.
    assert.equal(body!.size, 0);
    // A shape the drawing holds twice was built once.
    const square = rect(0.1, 0.1, { key: "s" });
    assert.equal(madeAnew([square, square]), madeAnew([square]));
    assert.equal(madeAnew([square], heldBy([[square]])), 0);
  });
});

void suite("the cost of renders", () => {
  void test("counts the raster cells a render colors, kept or not, and what it read", () => {
    const s = scene([{ id: "field", use: "Field", props: { k: 0.3 } }], {
      a: { value: 1 },
      t: { value: 0, clock: true },
    });
    for (const t of [0, 1]) {
      const f = evaluateScene(s, library, shaper, { params: { t } });
      const costs = f.renders?.get("field");
      assert.deepEqual(
        costs?.map(({ size, drawing: _, ...c }) => ({
          ...c,
          sized: size > 0,
        })),
        [
          {
            use: "Field",
            own: true,
            ticks: 0,
            cells: 600,
            params: ["a"],
            sized: true,
          },
        ],
      );
    }
    assert.equal(ran.get("Field"), 1);
  });

  void test("count what a hook works out with each drawing, unless it kept it from the frame before", () => {
    // Its anchors found by drawing it again, as a figure's were: 40
    // squares each time; or once, kept by its props.
    const kept = new Map<string, Record<string, readonly [number, number]>>();
    const Redrawn = component({
      props: z.object({ at: z.number(), keep: z.boolean().default(false) }),
      render: (p) => rect(1, 1, { key: "body", at: [p.at, 0] }),
      anchors: (p) => {
        const key = JSON.stringify(p);
        const hit = p.keep ? kept.get(key) : undefined;
        if (hit !== undefined) {
          return hit;
        }
        const drawn = squares(40, p.at);
        const anchors = { tip: [drawn.length / 10 + p.at, 0] as const };
        kept.set(key, anchors);
        return anchors;
      },
    });
    const lib = new Map([...library, ["Redrawn", Redrawn]]);
    const frame = (keep: boolean, at: number) =>
      evaluateScene(
        scene(
          [
            {
              id: `r${String(keep)}`,
              use: "Redrawn",
              props: { at: { $: "a" }, keep },
            },
          ],
          { a: { value: at } },
        ),
        lib,
        shaper,
        { params: { a: at } },
      ).renders!.get(`r${String(keep)}`)!;
    const hookOf = (costs: readonly RenderCost[]) =>
      costs.filter((c) => c.hook !== undefined);
    for (const keep of [false, true]) {
      const [a, b, again] = [frame(keep, 0), frame(keep, 1), frame(keep, 0)];
      // Each drawing tells what its anchors made: 40 squares' numbers.
      assert.deepEqual(
        hookOf(b).map((c) => [c.hook, c.own, c.size > 40 * 8]),
        [["anchors", true, true]],
      );
      // Worked out in both frames, as each is first drawn here, it costs
      // the frame. Kept, a frame that takes it tells nothing, and one
      // that made it costs nothing against one that took it: that was
      // the node's arrival.
      const each = madeEachFrame(b, a).filter((c) => c.hook !== undefined);
      assert.equal(each.length, 1);
      assert.ok(each[0]!.size > 40 * 8, String(keep));
      if (keep) {
        assert.deepEqual(hookOf(again), [], "taken from what it kept");
        const made = madeEachFrame(b, again).filter(
          (c) => c.hook !== undefined,
        );
        assert.deepEqual(
          made.map((c) => c.size),
          [0],
        );
      } else {
        assert.ok(hookOf(again)[0]!.size > 40 * 8);
      }
    }
  });

  void test("are not gathered for a frame only shown", () => {
    const s = scene([{ id: "dot", use: "Dot", props: {} }], {});
    assert.equal(draw(s).renders, undefined);
  });
});
