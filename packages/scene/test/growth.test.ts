import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import { bend, hairs, ribbon, widthAt } from "../src/growth.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds, transformPath } from "../src/path.ts";
import type { Frame } from "../src/mark.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, VIZMODE_MODULE } from "../src/std.ts";

const shaper = await testShaper();

function close(a: readonly number[], b: readonly number[], tol = 1e-6) {
  assert.ok(
    a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) < tol),
    `${JSON.stringify(a)} is not ${JSON.stringify(b)}`,
  );
}

function length(pts: readonly Vec[]): number {
  let s = 0;
  for (let k = 1; k < pts.length; k++) {
    s += Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]);
  }
  return s;
}

void suite("growth helpers", () => {
  void test("bend steps out a line of the length asked, turning from one heading to another", () => {
    const straight = bend([0, 0], 90, 90, 2, { n: 8 });
    close(straight.at(-1)!, [0, 2]);
    // An even turn of 180 degrees is a half circle: the line comes back
    // level with where it set off, a diameter of 2L/π across.
    const arc = bend([0, 0], 0, 180, Math.PI, { n: 200 });
    close(arc.at(-1)!, [0, 2], 1e-3);
    assert.ok(Math.abs(length(arc) - Math.PI) < 1e-9);
    // A curl saves the turn for the end: halfway along it has turned an
    // eighth of the way, evenly it would have turned half.
    const hook = bend([0, 0], 90, 270, 4, { n: 40, curl: 2 });
    const even = bend([0, 0], 90, 270, 4, { n: 40 });
    const drift = (pts: Vec[]) => Math.abs(pts[20]![0]);
    assert.ok(drift(hook) < 0.25 && drift(even) > 0.5);
  });

  void test("ribbon tapers a stroke by its length, not by its points", () => {
    // Points crowded at the start must not crowd the taper there.
    const line: Vec[] = [
      [0, 0],
      [0, 0.1],
      [0, 0.2],
      [0, 2],
    ];
    const out = ribbon(line, [0.4, 0]);
    // Left side up, right side back: half widths at each point.
    close(out[2]!, [-0.2 * (1 - 0.1), 0.2]);
    close(out[3]!, [0, 2]);
    close(out.at(-1)!, [0.2, 0]);
    assert.equal(
      widthAt((t) => 1 - t, 0.25),
      0.75,
    );
    assert.equal(widthAt([1, 3], 0.5), 2);
  });

  void test("hairs keep their numbers as the line grows", () => {
    const short = hairs(bend([0, 0], -90, -90, 1, { n: 10 }), {
      every: 0.25,
      length: 0.1,
    });
    const long = hairs(bend([0, 0], -90, -90, 2, { n: 20 }), {
      every: 0.25,
      length: 0.1,
    });
    assert.equal(short.length, 2 * 5);
    assert.equal(long.length, 2 * 9);
    // Hair 2 on the left grows from the same place either way.
    const find = (hs: typeof short) =>
      hs.find((h) => h.index === 2 && h.side === "left")!;
    close(find(short).from, find(long).from);
    // Square to the line heading down, on its left (east), leaning back up.
    const h = find(long);
    assert.ok(h.to[0] > h.from[0] && h.to[1] > h.from[1]);
    close([Math.hypot(h.to[0] - h.from[0], h.to[1] - h.from[1])], [0.1]);
  });

  void test("the helpers are in the module components import", () => {
    assert.equal(VIZMODE_MODULE.bend, bend);
    assert.equal(VIZMODE_MODULE.ribbon, ribbon);
    assert.equal(VIZMODE_MODULE.hairs, hairs);
  });
});

function run(
  nodes: SceneNode[],
  params: Record<string, ParamDef> = {},
  values: Record<string, number> = {},
): Frame {
  const s: Scene = { name: "test", nodes, params, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper, {
    params: values,
    lint: false,
  });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

const ROOT: SceneNode = {
  id: "root",
  use: "Stem",
  props: {
    heading: -90,
    length: 3,
    grow: { $: "g" },
    hairs: { every: 0.1, length: 0.2, bare: 0.3, ramp: 0.5, jitter: 0 },
  },
};

const G = { g: { value: 0, min: 0, max: 1 } };

void suite("Stem", () => {
  void test("grows from its tip along a path that stays put behind it", () => {
    const half = run([ROOT], G, { g: 0.5 }).nodes.get("root")!.anchors;
    const full = run([ROOT], G, { g: 1 }).nodes.get("root")!.anchors;
    close(half.tip!, [0, -1.5], 1e-9);
    close(full.at5!, half.tip!, 1e-9);
  });

  void test("grown whole, a hook stays at the tip as it lengthens", () => {
    const shoot = (g: number) =>
      run([
        {
          id: "shoot",
          use: "Stem",
          props: { length: 2, turn: 180, curl: 3, growth: "whole", grow: g },
        },
      ]).nodes.get("shoot")!.anchors;
    // Its tip points back down at every length: the hook goes with it.
    for (const g of [0.4, 1]) {
      const a = shoot(g);
      assert.ok(a.tip![1] < a.at9![1], `hooked at grow ${g}`);
    }
  });

  void test("hairs grow behind a bare tip, the youngest short, each keyed by its place", () => {
    const keys = (f: Frame) =>
      f.marks
        .filter((m) => m.key.startsWith("root/hairs/"))
        .map((m) => m.key.slice("root/hairs/".length));
    const young = run([ROOT], G, { g: 0.5 });
    const old = run([ROOT], G, { g: 1 });
    assert.deepEqual(errors(old), []);
    // 1.5 grown, 0.3 bare: hairs at 0 to 1.2, left and right.
    assert.equal(keys(young).length, 2 * 13);
    assert.ok(keys(old).includes("l26") && !keys(old).includes("l28"));
    for (const k of keys(young)) {
      assert.ok(keys(old).includes(k), `${k} kept its key`);
    }
    // The hair nearest the bare tip is still short; one far back is full.
    const reach = (f: Frame, key: string) => {
      const m = f.marks.find((x) => x.key === `root/hairs/${key}`)!;
      const b = pathBounds(transformPath(m.path, m.matrix));
      return Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
    };
    assert.ok(reach(young, "l12") < reach(young, "l2") / 2);
  });

  void test("keeps its layout box as it grows", () => {
    const box = (g: number) => run([ROOT], G, { g }).nodes.get("root")!.box;
    assert.deepEqual(box(0.2), box(1));
  });

  void test("names a bad color", () => {
    const f = run([
      { id: "s", use: "Stem", props: { color: "chartreuse-ish" } },
    ]);
    assert.match(
      errors(f).join(),
      /prop "color": "chartreuse-ish" is not a color/,
    );
  });
});
