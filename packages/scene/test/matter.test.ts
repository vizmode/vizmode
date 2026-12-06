import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import type { Element, GroupElement, PathElement } from "../src/element.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import { apply } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { PARTICLE_KINDS, PRESETS, particles } from "../src/matter.ts";
import { pathBounds, pointAt } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, VIZMODE_MODULE as V } from "../src/std.ts";
import { echoes, trail } from "../src/trail.ts";

const shaper = await testShaper();

function scene(
  nodes: SceneNode[],
  params: Record<string, number> = {},
  extra: [string, Component][] = [],
): Frame {
  const library = new Map<string, Component>([
    ...STANDARD_COMPONENTS,
    ...extra,
  ]);
  return evaluateScene(
    {
      name: "t",
      nodes,
      params: Object.fromEntries(
        Object.entries(params).map(([k, v]) => [k, { value: v }]),
      ),
      camera: {},
    },
    library,
    shaper,
  );
}

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join("\n");

const own = (f: Frame, node: string): Mark[] =>
  f.marks.filter((m) => m.node === node);

/** Where a mark's path starts, in the scene. */
const start = (m: Mark): Vec => {
  const p = m.path[0]!.pts;
  return apply(m.matrix, p[0]!, p[1]!);
};

/** A mark's box center, in the scene. */
const center = (m: Mark): Vec => {
  const b = markBox(m);
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
};

void suite("trails", () => {
  void test("a trail runs from where the point was to where it is, fading in toward the head", () => {
    const at = (s: number): Vec => [s, s * s];
    const el = trail(at, { now: 1, frames: 10, dt: 0.05 });
    const d = el.d as readonly { pts: readonly number[] }[];
    const pts = d[0]!.pts;
    assert.deepEqual([pts[0], pts[1]], [0.5, 0.25]);
    assert.deepEqual(pts.slice(-2), [1, 1]);
    assert.deepEqual(el.stroke, {
      gradient: "along",
      stops: ["transparent", "white"],
    });
  });

  void test("a trail reaches back no further than when the motion began", () => {
    const el = trail((s): Vec => [s, 0], {
      now: 0.1,
      frames: 10,
      dt: 0.05,
      since: 0,
    });
    const b = pathBounds(el.d as never);
    assert.ok(Math.abs(b.x0) < 1e-9 && Math.abs(b.x1 - 0.1) < 1e-9);
    // Before the motion begins there is nothing to draw.
    const none = trail((s): Vec => [s, 0], { now: -1, since: 0 });
    assert.deepEqual(none.d, []);
  });

  void test("echoes are copies at earlier phases, the oldest faintest and drawn first", () => {
    const g = echoes(1, { frames: 2, dt: 0.1 }, (s, fade) =>
      V.circle(0.1, { key: "c", at: [s, 0], opacity: fade }),
    );
    assert.deepEqual(
      g.children.map((c) => c.key),
      ["echo2", "echo1", "echo0"],
    );
    const fades = g.children.map(
      (c) => ((c as GroupElement).children[0] as PathElement).opacity,
    );
    assert.ok(fades[0]! < fades[1]! && fades[1]! < fades[2]!);
    assert.equal(fades[2], 1);
  });

  void test("a Trail node follows the formula that moves a node, over its param", () => {
    const f = scene(
      [
        {
          id: "tail",
          use: "Trail",
          props: { point: "[cos(t), sin(t)]", over: "t", span: 1 },
        },
      ],
      { t: 2 },
    );
    assert.equal(errors(f), "");
    const m = own(f, "tail")[0]!;
    const head = pointAt(m.path, 1)!;
    assert.ok(Math.hypot(head[0] - Math.cos(2), head[1] - Math.sin(2)) < 1e-6);
    const tail = start(m);
    assert.ok(Math.hypot(tail[0] - Math.cos(1), tail[1] - Math.sin(1)) < 1e-6);
  });

  void test("a Trail says what is wrong with its formula", () => {
    const bad = (props: Record<string, unknown>, params = { t: 0 }) =>
      errors(scene([{ id: "tail", use: "Trail", props }], params));
    assert.match(
      bad({ point: "[t, 0]", over: "s" }),
      /"over" names the param the point moves with, a number; there is no number param "s"; the params are t/,
    );
    assert.match(
      bad({ point: "t * 2" }),
      /point must be a formula giving \[x, y\], such as .*; at t = -0\.5 it gives 0|point must be a formula giving \[x, y\]/,
    );
    assert.match(
      bad({ point: "@ball.center" }),
      /a Trail's point cannot read "@ball", since other nodes' points are known only for now/,
    );
  });
});

void suite("particles", () => {
  /** The particle marks of a system at time t. */
  const at = (t: number, options: Record<string, unknown> = {}): Element[] =>
    particles({ kind: "sparks", t, ...options } as never).children as Element[];

  void test("are the same at the same t, and keep their keys as they move", () => {
    assert.deepEqual(at(0.3), at(0.3));
    const before = new Map(
      at(0.2).map((e) => [e.key, (e as PathElement).d] as const),
    );
    const after = at(0.21);
    const kept = after.filter((e) => before.has(e.key ?? ""));
    assert.ok(kept.length > 30, `${kept.length} kept their keys`);
    // A moment later each has moved a little, not jumped.
    for (const e of kept) {
      const a = pathBounds(before.get(e.key ?? "") as never);
      const b = pathBounds((e as PathElement).d as never);
      assert.ok(Math.hypot(a.x0 - b.x0, a.y0 - b.y0) < 0.2, `${e.key} jumped`);
    }
  });

  void test("a burst is not there before it fires, nor once its t reaches 1", () => {
    for (const kind of PARTICLE_KINDS) {
      if (PRESETS[kind].count === undefined) {
        continue;
      }
      assert.equal(at(0, { kind }).length, 0, `${kind} at 0`);
      assert.ok(at(0.2, { kind }).length > 0, `${kind} at 0.2`);
      assert.equal(at(1, { kind }).length, 0, `${kind} at 1`);
    }
  });

  void test("a stream keeps about rate times life of them alive, for as long as it runs", () => {
    const n = (t: number) =>
      at(t, { kind: "smoke", rate: 10, life: [2, 2] }).length;
    assert.ok(Math.abs(n(50) - 20) <= 1, `${n(50)} alive at 50`);
    assert.ok(Math.abs(n(1000) - 20) <= 1, `${n(1000)} alive at 1000`);
    // A stream that stopped emitting at 5 has none left by 7.
    assert.equal(
      at(7.01, { kind: "smoke", rate: 10, life: [2, 2], emit: [0, 5] }).length,
      0,
    );
  });

  void test("particles aimed at a target land on it as they die, arcing on the way", () => {
    const from: Vec = [0, 2];
    const to: Vec = [3, -1];
    const life = 1;
    const ends = at(0.999, {
      kind: "sprinkle",
      from,
      to,
      spread: 0,
      life: [life, life],
      speed: [1, 1],
      spawn: 0,
      emit: [0, 0],
      rate: undefined,
      count: 5,
    });
    assert.ok(ends.length > 0);
    for (const e of ends) {
      const b = pathBounds((e as PathElement).d as never);
      const c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      assert.ok(Math.hypot(c[0]! - to[0], c[1]! - to[1]) < 0.05, c.join(", "));
    }
    // Midway it is above the straight line: launched to land on time
    // against gravity, it arcs, as anything thrown at a target does.
    const mid = at(0.5, {
      kind: "sprinkle",
      from,
      to,
      spread: 0,
      life: [life, life],
      speed: [1, 1],
      spawn: 0,
      emit: [0, 0],
      count: 1,
    })[0] as PathElement;
    const b = pathBounds(mid.d as never);
    assert.ok((b.y0 + b.y1) / 2 > (from[1] + to[1]) / 2 + 0.5);
  });

  void test("bad options are errors that say what each means", () => {
    const bad = (props: Record<string, unknown>) =>
      errors(
        scene([{ id: "p", use: "Particles", props: { t: 0.5, ...props } }]),
      );
    assert.match(
      bad({ life: [1, 0.5] }),
      /particles: life is \[least, most\], numbers from 0 with the least first; got \[1,0\.5\]/,
    );
    assert.match(
      bad({ kind: "smoke", rate: 400, life: [2, 3] }),
      /rate 400 with lives up to 3 keeps up to 1200 alive at once, more than 600; lower the rate or shorten the life/,
    );
    assert.match(bad({ kind: "lava" }), /prop "kind"/);
  });

  void test("a Particles node is placed by where they come from, not where they fly", () => {
    const f = scene([
      {
        id: "p",
        use: "Particles",
        props: { kind: "sparks", t: 0.4, from: [2, 1] },
      },
    ]);
    assert.equal(errors(f), "");
    const box = f.nodes.get("p")!.box;
    assert.ok(Math.abs((box.x0 + box.x1) / 2 - 2) < 1e-9);
    assert.ok(own(f, "p").length > 10);
    assert.ok(own(f, "p").every((m) => m.key.startsWith("p/particles/p")));
  });
});

void suite("pouring, liquids and heaps", () => {
  void test("a pour's stream leaves the lip, lands on the target, and is gone when done", () => {
    const pour = (t: number) =>
      scene([
        {
          id: "s",
          use: "Pour",
          props: { from: [-2, 2], to: [1, -2], t, splash: false },
        },
      ]);
    assert.equal(own(pour(0), "s").length, 0);
    assert.equal(own(pour(1), "s").length, 0);
    const f = pour(0.5);
    assert.equal(errors(f), "");
    const stream = own(f, "s").find((m) => m.key === "s/stream")!;
    const b = markBox(stream);
    assert.ok(Math.abs(b.y1 - 2) < 0.15, `top ${b.y1}`);
    assert.ok(Math.abs(b.y0 - -2) < 0.15, `bottom ${b.y0}`);
    // Partway, the head has not yet reached the target.
    const early = markBox(
      own(pour(0.1), "s").find((m) => m.key === "s/stream")!,
    );
    assert.ok(early.y0 > -1.5, `head at ${early.y0} at 0.1`);
  });

  /** A glass: its inside a closed shape keyed "inside". */
  const Glass = component({
    props: z.object({}),
    render: () =>
      V.polygon(
        [
          [-1, 1],
          [-1, -1],
          [1, -1],
          [1, 1],
        ],
        { key: "inside", fill: "#202020", stroke: null },
      ),
  });

  void test("a liquid fills its container to its level, clipped to it", () => {
    const fill = (level: number) =>
      scene(
        [
          { id: "glass", use: "Glass" },
          {
            id: "water",
            use: "Liquid",
            props: { inside: "glass.inside", level, wave: 0 },
          },
        ],
        {},
        [["Glass", Glass]],
      );
    const f = fill(0.25);
    assert.equal(errors(f), "");
    const body = own(f, "water").find((m) => m.key === "water/liquid/body")!;
    const b = markBox(body);
    assert.ok(Math.abs(b.y1 - -0.5) < 1e-6, `surface at ${b.y1}`);
    assert.ok(Math.abs(b.y0 - -1) < 1e-6 && Math.abs(b.x0 - -1) < 1e-6);
    assert.equal(own(fill(0), "water").length, 0);
  });

  void test("a liquid says when what it is to fill encloses nothing", () => {
    const f = scene([
      { id: "cup", use: "Line", props: { from: [-1, 0], to: [1, 0] } },
      { id: "water", use: "Liquid", props: { inside: "cup" } },
    ]);
    assert.match(
      errors(f),
      /Liquid: "cup" encloses no area to fill; name a node or part with a filled or closed shape, or give "outline"/,
    );
    const g = scene([
      {
        id: "water",
        use: "Liquid",
        props: {
          outline: [
            [-1, 1],
            [-0.8, -1],
            [0.8, -1],
            [1, 1],
          ],
          level: 0.5,
        },
      },
    ]);
    assert.equal(errors(g), "");
  });

  void test("a heap fills from the bottom up and is the same heap every time", () => {
    const heap = (fill: number) =>
      own(scene([{ id: "h", use: "Heap", props: { n: 30, fill } }]), "h");
    assert.equal(heap(0).length, 0);
    const full = heap(1);
    assert.ok(full.length >= 24, `${full.length} pieces`);
    assert.deepEqual(heap(1), full);
    const half = heap(0.5);
    const top = (ms: Mark[]) => Math.max(...ms.map((m) => center(m)[1]));
    assert.ok(top(half) < top(full));
  });
});
