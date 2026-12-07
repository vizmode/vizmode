import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Matrix, Vec } from "../src/geometry.ts";
import {
  apply,
  invert,
  lerpRigid,
  multiply,
  rotate,
  translate,
} from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { jointMatrix } from "../src/mark.ts";
import { Player } from "../src/player.ts";
import { STANDARD_COMPONENTS, VIZMODE_MODULE as V } from "../src/std.ts";
import { MorphCache, tweenMarks } from "../src/tween.ts";

const shaper = await testShaper();

const TURNS = [0.1, 0.25, 0.4, 0.5, 0.6, 0.75, 0.9];

/** A door on a hinge at its node's 0,0, its leaf drawn from its middle. */
const Door = component({
  props: z.object({ open: z.boolean().default(false) }),
  bounds: () => [-0.3, -0.3, 2.3, 2.3],
  render: (p: { open: boolean }) => [
    V.line([0, -0.2], [0, 2.2], { key: "jamb" }),
    V.group({ key: "door", rotate: p.open ? 90 : 0 }, [
      V.rect(2, 0.16, { key: "leaf", at: [1, 0] }),
      V.circle(0.07, { key: "knob", at: [1.8, 0.14] }),
      V.text("EXIT", { key: "sign", at: [1, 0.3], size: 0.2 }),
    ]),
  ],
});

/** A chest whose lid turns about its back edge. */
const Chest = component({
  props: z.object({ open: z.boolean().default(false) }),
  bounds: () => [-1.2, -0.8, 1.2, 2.4],
  render: (p: { open: boolean }) => [
    V.rect(2, 1.2, { key: "body", at: [0, -0.2] }),
    V.group({ key: "lid", pivot: [-1, 0.4], rotate: p.open ? 115 : 0 }, [
      V.rect(2, 0.3, { key: "top", at: [0, 0.55] }),
    ]),
  ],
});

const POSES: Record<string, [number, number]> = {
  down: [0, 0],
  up: [150, 60],
};

/** An arm in nested groups: the forearm's group inside the upper arm's. */
const NestedArm = component({
  props: z.object({ pose: z.string().default("down") }),
  bounds: () => [-2.2, -2.2, 2.2, 2.2],
  render: (p: { pose: string }) => {
    const [s, e] = POSES[p.pose]!;
    return [
      V.group({ key: "upper", rotate: s }, [
        V.rect(0.24, 1.1, { key: "bone", at: [0, -0.55] }),
        V.group({ key: "lower", at: [0, -1.1], rotate: e }, [
          V.rect(0.2, 0.9, { key: "bone", at: [0, -0.45] }),
        ]),
      ]),
    ];
  },
});

/** The same arm drawn flat: each piece placed at its own joint. */
const FlatArm = component({
  props: z.object({ pose: z.string().default("down") }),
  bounds: () => [-2.2, -2.2, 2.2, 2.2],
  render: (p: { pose: string }) => {
    const [s, e] = POSES[p.pose]!;
    const elbow = apply(rotate((s * Math.PI) / 180), 0, -1.1);
    const wrist = apply(
      multiply(translate(...elbow), rotate(((s + e) * Math.PI) / 180)),
      0,
      -0.9,
    );
    return [
      V.rect(0.6, 0.6, { key: "body", at: [0, 0.4] }),
      V.line([0, 0], [0, -1.1], { key: "upper", rotate: s }),
      V.line([0, 0], [0, -0.9], { key: "lower", at: elbow, rotate: s + e }),
      V.circle(0.1, { key: "hand", at: wrist }),
    ];
  },
});

const library = new Map<string, Component>([
  ...STANDARD_COMPONENTS,
  ["Door", Door],
  ["Chest", Chest],
  ["NestedArm", NestedArm],
  ["FlatArm", FlatArm],
]);

function frame(
  use: string,
  props: Readonly<Record<string, unknown>>,
  rotateBy = 0,
): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        {
          id: "n",
          use,
          props,
          ...(rotateBy === 0 ? {} : { rotate: rotateBy }),
          place: { center: [1, -0.5] },
        },
      ],
      params: {},
      camera: {},
    },
    library,
    shaper,
    { lint: false },
  );
}

function byKey(marks: readonly Mark[], key: string): Mark {
  const m = marks.find((x) => x.key === key);
  assert.ok(m !== undefined, `no mark ${key}`);
  return m;
}

function at(m: Matrix, p: Vec): Vec {
  return apply(m, p[0], p[1]);
}

function far(p: Vec, q: Vec): number {
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
}

/** Morphs one node from `a` to `b` at each of TURNS. */
function morphs(a: Frame, b: Frame): Mark[][] {
  const cache = new MorphCache();
  return TURNS.map((t) => tweenMarks(a.marks, b.marks, t, "auto", cache));
}

void suite("hinges through a morph", () => {
  void test("every mark is its node's placement times its joints", () => {
    // What a morph takes apart: a node's marks share the matrix that
    // placed the node once their joints are taken out.
    for (const [use, props] of [
      ["Door", { open: true }],
      ["Chest", { open: true }],
      ["NestedArm", { pose: "up" }],
      ["FlatArm", { pose: "up" }],
      ["Person", { pose: "wave", label: "Ada" }],
      ["Rig", { plan: "quadruped", pose: "sit" }],
      ["Callouts", { around: "n", labels: [] }],
    ] as const) {
      const f = frame(use, props, 30);
      const nodes = f.marks.map((m) =>
        multiply(m.matrix, invert(jointMatrix(m.joint))),
      );
      for (const [i, n] of nodes.entries()) {
        for (let k = 0; k < 6; k++) {
          assert.ok(
            Math.abs(n[k]! - nodes[0]![k]!) < 1e-9,
            `${use}: ${f.marks[i]!.key} is placed by ${JSON.stringify(n)}, not ${JSON.stringify(nodes[0])}`,
          );
        }
      }
    }
  });

  void test("a door stays on its hinge, its knob and sign on the leaf", () => {
    const shut = frame("Door", { open: false });
    const open = frame("Door", { open: true });
    const hinge = at(byKey(shut.marks, "n/door/leaf").matrix, [-1, 0]);
    // The knob and the sign ride the leaf: where they sit on it.
    const leaf = byKey(shut.marks, "n/door/leaf").matrix;
    const knob = multiply(
      invert(leaf),
      byKey(shut.marks, "n/door/knob").matrix,
    );
    for (const marks of morphs(shut, open)) {
      const m = byKey(marks, "n/door/leaf").matrix;
      assert.ok(far(at(m, [-1, 0]), hinge) < 1e-9, "the hinge stays put");
      const k = multiply(invert(m), byKey(marks, "n/door/knob").matrix);
      knob.forEach((v, i) => assert.ok(Math.abs(v - k[i]!) < 1e-9));
    }
    // Halfway it has turned halfway: 45°, the leaf's far end on the arc.
    const half = byKey(morphs(shut, open)[3]!, "n/door/leaf").matrix;
    const tip = at(half, [1, 0]);
    assert.ok(Math.abs(far(tip, hinge) - 2) < 1e-9);
    assert.ok(Math.abs(tip[0] - hinge[0] - Math.SQRT2) < 1e-9);
  });

  void test("a lid turns about the pivot its group names", () => {
    const shut = frame("Chest", { open: false });
    const open = frame("Chest", { open: true });
    const body = byKey(shut.marks, "n/body").matrix;
    // The pivot [-1, 0.4] in the chest's own coordinates, where it is.
    const hinge = at(body, [-1, 0.6]);
    const top = byKey(shut.marks, "n/lid/top").matrix;
    const onLid = at(invert(top), hinge);
    for (const marks of morphs(shut, open)) {
      const m = byKey(marks, "n/lid/top").matrix;
      assert.ok(far(at(m, onLid), hinge) < 1e-9);
    }
  });

  void test("nested joints each turn their own way, the elbow on the arm", () => {
    const down = frame("NestedArm", { pose: "down" });
    const up = frame("NestedArm", { pose: "up" });
    let bend = 0;
    for (const marks of morphs(down, up)) {
      const upper = byKey(marks, "n/upper/bone").matrix;
      const lower = byKey(marks, "n/upper/lower/bone").matrix;
      // The elbow: the upper bone's bottom and the forearm's top.
      assert.ok(far(at(upper, [0, -0.55]), at(lower, [0, 0.45])) < 1e-9);
      // 150° and 60° turn the forearm 210° in all, the long way round,
      // so turning the whole matrix would bend the elbow backward.
      const rel = multiply(invert(upper), lower);
      const angle = (Math.atan2(rel[1], rel[0]) * 180) / Math.PI;
      assert.ok(angle > bend, `the elbow bends on, ${angle}° after ${bend}°`);
      bend = angle;
    }
  });

  void test("a figure drawn piece by piece keeps its pieces joined", () => {
    for (const [use, a, b, pairs] of [
      [
        "FlatArm",
        { pose: "down" },
        { pose: "up" },
        [
          ["n/upper", [0, -1.1], "n/lower", [0, 0]],
          ["n/lower", [0, -0.9], "n/hand", [0, 0]],
        ],
      ],
      [
        "Person",
        { pose: "stand", mood: "neutral" },
        { pose: "wave", mood: "happy" },
        [],
      ],
    ] as const) {
      const from = frame(use, a);
      const to = frame(use, b);
      for (const marks of morphs(from, to)) {
        for (const [p, x, c, y] of pairs) {
          const gap = far(
            at(byKey(marks, p).matrix, x),
            at(byKey(marks, c).matrix, y),
          );
          assert.ok(gap < 1e-9, `${c} is ${gap} off ${p}`);
        }
      }
      if (use === "Person") {
        // A set of a pose with a mood cannot blend, so it morphs: each
        // hand stays on its wrist, each forearm on its elbow.
        const ends = (marks: readonly Mark[], key: string): [Vec, Vec] => {
          const m = byKey(marks, key);
          const pts = m.path[0]!.pts;
          return [
            at(m.matrix, [pts[0]!, pts[1]!]),
            at(m.matrix, [pts.at(-2)!, pts.at(-1)!]),
          ];
        };
        for (const marks of morphs(from, to)) {
          for (const side of ["L", "R"]) {
            const upper = ends(marks, `n/figure/arm${side}/upperArm${side}`);
            const fore = ends(marks, `n/figure/arm${side}/forearm${side}`);
            const hand = at(
              byKey(marks, `n/figure/arm${side}/hand${side}`).matrix,
              [0, 0],
            );
            assert.ok(far(upper[1], fore[0]) < 1e-9, `elbow ${side}`);
            assert.ok(far(fore[1], hand) < 1e-9, `wrist ${side}`);
          }
        }
      }
    }
  });

  void test("a node turning whole stays in one piece", () => {
    const a = frame("NestedArm", { pose: "down" });
    const b = frame("NestedArm", { pose: "down" }, 90);
    const points = (marks: readonly Mark[]) => [
      at(byKey(marks, "n/upper/bone").matrix, [0, 0.55]),
      at(byKey(marks, "n/upper/lower/bone").matrix, [0, -0.45]),
    ];
    const [s, e] = points(a.marks);
    const length = far(s!, e!);
    for (const marks of morphs(a, b)) {
      const [p, q] = points(marks);
      assert.ok(Math.abs(far(p!, q!) - length) < 1e-9);
    }
  });

  void test("a set that opens a door swings it on its hinge as it plays", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library,
      beat: { script: [{ add: { id: "n", use: "Door" } }] },
    });
    p.push({
      id: "b2",
      library,
      beat: {
        script: [
          { say: "It opens." },
          { set: "n", props: { open: true }, over: "line" },
        ],
      },
    });
    const hingeAt = (f: { marks: readonly Mark[] }) =>
      at(byKey(f.marks, "n/door/leaf").matrix, [-1, 0]);
    const start = hingeAt(p.frame(1, 0, "alone"));
    const end = p.end(1);
    assert.ok(far(hingeAt(end), start) < 1e-9);
    let turned = 0;
    for (let k = 1; k < 10; k++) {
      const f = p.frame(1, (p.duration(1, "alone") * k) / 10, "alone");
      assert.ok(far(hingeAt(f), start) < 1e-9, `the hinge at ${k}/10`);
      const m = byKey(f.marks, "n/door/leaf").matrix;
      turned = Math.max(turned, Math.atan2(m[1], m[0]));
    }
    assert.ok(turned > 0.5, "and it turns on the way");
  });
});

void suite("lerpRigid", () => {
  void test("turns about the point the turn leaves in place", () => {
    const c: Vec = [3, -2];
    const about = (deg: number) =>
      multiply(
        translate(c[0], c[1]),
        multiply(rotate((deg * Math.PI) / 180), translate(-c[0], -c[1])),
      );
    const m = multiply(translate(1, 1), rotate(0.3));
    const n = multiply(about(100), m);
    for (const t of TURNS) {
      const got = lerpRigid(m, n, t);
      const want = multiply(about(100 * t), m);
      got.forEach((v, i) => assert.ok(Math.abs(v - want[i]!) < 1e-9));
    }
  });

  void test("moves straight with no turn, and blends a change of size", () => {
    const m = translate(0, 0);
    const n: Matrix = [2, 0, 0, 2, 4, 2];
    const half = lerpRigid(m, n, 0.5);
    [1.5, 0, 0, 1.5, 2, 1].forEach((v, i) =>
      assert.ok(Math.abs(half[i]! - v) < 1e-12),
    );
  });
});
