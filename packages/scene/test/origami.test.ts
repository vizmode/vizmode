import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { formatIssue } from "../src/mark.ts";
import type { Frame } from "../src/mark.ts";
import type {
  Facet,
  FoldSpec,
  Folding,
  StepSpec,
  V2,
  V3,
} from "../src/origami.ts";
import {
  FoldError,
  at,
  clip,
  foldSheet,
  normal,
  partway,
  placed,
  reflect,
  rotateAbout,
  skin,
  whereIs,
} from "../src/origami.ts";
import type { ParamDef, Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const SQUARE: V2[] = [
  [-2, -2],
  [2, -2],
  [2, 2],
  [-2, 2],
];

const POINTS: Record<string, V2> = {
  c0: [-2, -2],
  c1: [2, -2],
  c2: [2, 2],
  c3: [-2, 2],
  center: [0, 0],
};

function fold(f: Partial<FoldSpec>, prop: string): FoldSpec {
  return {
    kind: "valley",
    angle: 180,
    layers: "all",
    during: [0, 1],
    arrow: true,
    prop,
    ...f,
  };
}

function step(
  f: Partial<FoldSpec> | Partial<FoldSpec>[],
  i = 0,
  unfold = false,
): StepSpec {
  const list = Array.isArray(f) ? f : [f];
  return {
    kind: "fold",
    folds: list.map((g, k) =>
      fold(g, list.length === 1 ? `folds.${i}` : `folds.${i}.folds.${k}`),
    ),
    unfold,
    prop: `folds.${i}`,
  };
}

const over = (i: number): StepSpec => ({
  kind: "turn",
  over: true,
  degrees: 180,
  prop: `folds.${i}`,
});

function sheet(steps: StepSpec[]): Folding {
  return foldSheet({ shape: SQUARE, points: POINTS, steps });
}

function close(a: readonly number[], b: readonly number[], tol = 1e-6) {
  assert.ok(
    a.length === b.length && a.every((v, i) => Math.abs(v - b[i]!) < tol),
    `${JSON.stringify(a)} is not ${JSON.stringify(b)}`,
  );
}

/** The model's extent across the diagram, [x0, y0, x1, y1]. */
function extent(pts: readonly (V2 | V3)[]): number[] {
  return [
    Math.min(...pts.map((p) => p[0])),
    Math.min(...pts.map((p) => p[1])),
    Math.max(...pts.map((p) => p[0])),
    Math.max(...pts.map((p) => p[1])),
  ];
}

function where(f: Folding, s: number, name: string): V3 {
  return whereIs(POINTS[name]!, at(f, s), 1e-6)!;
}

/** The facets covering a point of the diagram, front first. */
function stackAt(facets: readonly Facet[], p: V2): Facet[] {
  const inside = (f: Facet) => {
    const poly = placed(f);
    let pos = false;
    let neg = false;
    poly.forEach((a, k) => {
      const b = poly[(k + 1) % poly.length]!;
      const s = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      pos ||= s > 1e-9;
      neg ||= s < -1e-9;
    });
    return !(pos && neg);
  };
  return facets
    .filter(inside)
    .sort((a, b) => placed(b)[0]![2] - placed(a)[0]![2]);
}

function errorOf(fn: () => unknown): FoldError {
  try {
    fn();
  } catch (err) {
    assert.ok(err instanceof FoldError, String(err));
    return err;
  }
  assert.fail("expected a FoldError");
}

void suite("fold helpers", () => {
  void test("clip keeps what lies left of the line, cutting the edges it crosses", () => {
    close(extent(clip(SQUARE, [0, -5], [0, 5])), [-2, -2, 0, 2]);
    // A height rides along, interpolated where an edge is cut.
    const tilted: V3[] = [
      [-2, 0, 0],
      [2, 0, 4],
      [2, 1, 4],
      [-2, 1, 0],
    ];
    const half = clip(tilted, [0, 5], [0, -5]);
    assert.ok(half.some((p) => p[0] === 0 && p[2] === 2));
  });

  void test("reflect mirrors a point in a line, and rotateAbout turns it about an axis", () => {
    close(reflect([1, 0], [0, 0], [1, 1]), [0, 1]);
    close(reflect([3, 2], [0, 0], [1, 0]), [3, -2]);
    close(rotateAbout([1, 0, 0], [0, 0, 0], [0, 0, 1], 90), [0, 1, 0]);
    // Folding a flap 180 degrees about a line is reflecting it in that line.
    close(rotateAbout([1, 2, 0], [0, 0, 0], [0, 1, 0], 180), [-1, 2, 0]);
  });
});

void suite("folding a sheet", () => {
  void test("a valley fold lands the flap on top, mirrored, showing its back", () => {
    const f = sheet([
      step({
        line: [
          [0, -2],
          [0, 2],
        ],
        side: [-1, 0],
      }),
    ]);
    const end = at(f, 1);
    assert.equal(end.length, 2);
    close(extent(end.flatMap(placed)), [0, -2, 2, 2]);
    const [top, bottom] = stackAt(end, [1, 0]);
    assert.ok(placed(top!)[0]![2] > placed(bottom!)[0]![2]);
    assert.ok(normal(top!.m)[2] < 0, "the flap shows its back");
    assert.ok(normal(bottom!.m)[2] > 0);
    // The part that stays keeps the paper's key; the flap is new.
    assert.equal(bottom!.key, "f0");
    close(where(f, 1, "c3").slice(0, 2), [2, 2]);
  });

  void test("a mountain fold lands the flap beneath", () => {
    const f = sheet([
      step({
        line: [
          [0, -2],
          [0, 2],
        ],
        side: [-1, 0],
        kind: "mountain",
      }),
    ]);
    const [top, bottom] = stackAt(at(f, 1), [1, 0]);
    assert.equal(top!.key, "f0");
    assert.ok(normal(bottom!.m)[2] < 0);
  });

  void test("halfway through a fold the flap stands upright, toward the viewer for a valley", () => {
    const f = sheet([
      step({
        line: [
          [0, -2],
          [0, 2],
        ],
        side: [-1, 0],
      }),
    ]);
    const c3 = where(f, 0.5, "c3");
    // Upright, a hair off the line by the hinge's height above the paper.
    close([c3[0], c3[1]], [0, 2], 0.05);
    assert.ok(c3[2] > 1.9);
  });

  void test("bring folds one point onto another, and a fold made and undone leaves its crease", () => {
    const f = sheet([step({ bring: ["c0", "c2"] }, 0, true)]);
    assert.equal(at(f, 1).length, 2, "the crease divides the paper");
    close(where(f, 1, "c0"), [-2, -2, 0]);
    close(where(f, 0.5, "c0").slice(0, 2), [2, 2]);
  });

  void test("a turn over mirrors the model left to right and shows its back", () => {
    const f = sheet([over(0)]);
    close(where(f, 1, "c0").slice(0, 2), [2, -2]);
    assert.ok(normal(at(f, 1)[0]!.m)[2] < 0);
  });

  void test("layers picks flaps from the front at the side point", () => {
    // Fold the right half over, then fold the top layer's free corner.
    const f = sheet([
      step({
        line: [
          [0, 2],
          [0, -2],
        ],
        side: [1, 0],
      }),
      step(
        {
          line: [
            [-2, -1],
            [-1, -2],
          ],
          side: [-1.8, -1.8],
          layers: 1,
        },
        1,
      ),
    ]);
    const end = at(f, 2);
    // Where the corner was, only the bottom half is left; where it
    // lands, the corner lies on both halves.
    assert.equal(stackAt(end, [-1.9, -1.9]).length, 1);
    assert.equal(stackAt(end, [-1.2, -1.2]).length, 3);
  });

  void test("a flap is the fewest layers that come away without tearing", () => {
    // Folded in half, then in half again: four layers, joined in pairs
    // along the top edge, the front pair's and the back pair's.
    const twice = [
      step({
        line: [
          [2, 0],
          [-2, 0],
        ],
        side: [0, 1],
      }),
      step(
        {
          line: [
            [0, -2],
            [0, 2],
          ],
          side: [1, -1],
        },
        1,
      ),
    ];
    const corner = {
      line: [
        [-2, -1],
        [-1, 0],
      ] as [V2, V2],
      side: [-1.8, -0.2] as V2,
    };
    const flap = sheet([...twice, step({ ...corner, layers: "flap" }, 2)]);
    const n = (s: Facet[]) => stackAt(s, [-1.8, -0.2]).length;
    assert.equal(n(at(flap, 2)), 4);
    // The front pair's corner folds over: the back pair stays.
    assert.equal(n(at(flap, 3)), 2);
    const back = sheet([...twice, step({ ...corner, layers: "back" }, 2)]);
    assert.equal(n(at(back, 3)), 2);
    const err = errorOf(() =>
      sheet([...twice, step({ ...corner, layers: 1 }, 2)]),
    );
    assert.equal(err.prop, "folds.2");
    assert.match(err.message, /tears the paper/);
    assert.match(err.message, /"layers"/);
  });

  void test("folds made together carry a flap on the flap it hangs from", () => {
    // Fold the bottom strip up, and with it, fold its right end over:
    // the end rides on the strip.
    const f = sheet([
      step([
        {
          line: [
            [1, -2],
            [1, -1],
          ],
          side: [1.5, -1.5],
          layers: 1,
        },
        {
          line: [
            [-2, -1],
            [2, -1],
          ],
          side: [0, -1.5],
          layers: 1,
        },
      ]),
    ]);
    // The strip's corner c0 lands up at y = 0; the end's corner c1 lands
    // with the strip, folded over its own line first.
    close(where(f, 1, "c0").slice(0, 2), [-2, 0]);
    close(where(f, 1, "c1").slice(0, 2), [0, 0]);
  });

  void test("a waterbomb base collapses into a triangle, whole, and bends rather than tears on the way", () => {
    const f = sheet([
      step({ line: ["c0", "c2"] }, 0, true),
      step({ line: ["c1", "c3"] }, 1, true),
      over(2),
      step(
        {
          line: [
            [2, 0],
            [-2, 0],
          ],
        },
        3,
        true,
      ),
      over(4),
      step(
        [
          {
            line: [
              [0, 0],
              [-2, 0],
            ],
            side: [-1.5, 0.5],
            layers: 1,
          },
          {
            line: [
              [0, 0],
              [2, 0],
            ],
            side: [1.5, 0.5],
            layers: 1,
          },
          {
            line: [
              [0, 0],
              [-2, -2],
            ],
            side: [-1.5, -0.5],
            kind: "mountain",
            layers: 1,
          },
          {
            line: [
              [0, 0],
              [2, -2],
            ],
            side: [1.5, -0.5],
            kind: "mountain",
            layers: 1,
          },
          {
            line: [
              [-2, 0],
              [2, 0],
            ],
            side: [0, 1.5],
            kind: "mountain",
            layers: 1,
          },
        ],
        5,
      ),
    ]);
    const end = at(f, 6);
    close(extent(end.flatMap(placed)), [-2, -2, 2, 0]);
    assert.equal(stackAt(end, [-0.5, -1.5]).length, 4);
    // Mid-collapse the flaps pull the top's corners away from the sides'
    // corners; drawn, every corner's copies meet.
    const motion = f.motions[5]!;
    const mid = partway(motion, 0.4);
    const drawn = skin(mid, motion.facets, f);
    const corner = (polys: V3[][]) =>
      mid.flatMap((fc, k) =>
        fc.paper.flatMap((p, n) =>
          Math.hypot(p[0] + 2, p[1] - 2) < 1e-6 ? [polys[k]![n]!] : [],
        ),
      );
    const spread = (pts: V3[]) =>
      Math.max(
        ...pts.map((p) =>
          Math.hypot(p[0] - pts[0]![0], p[1] - pts[0]![1], p[2] - pts[0]![2]),
        ),
      );
    assert.ok(spread(corner(mid.map(placed))) > 0.5);
    assert.ok(spread(corner(drawn)) < 1e-9);
  });

  void test("layers stay a hair apart, however many folds stacked them", () => {
    const f = sheet([
      step({
        line: [
          [0, 2],
          [0, -2],
        ],
        side: [1, 0],
      }),
      step(
        {
          line: [
            [-2, 0],
            [2, 0],
          ],
          side: [0, 1],
        },
        1,
      ),
      step(
        {
          line: [
            [-2, -1],
            [0, -1],
          ],
          side: [-1, -0.5],
        },
        2,
      ),
    ]);
    const zs = stackAt(at(f, 3), [-1, -1.5])
      .map((fc) => placed(fc)[0]![2])
      .sort((a, b) => a - b);
    assert.equal(zs.length, 8);
    for (let k = 1; k < zs.length; k++) {
      close([zs[k]! - zs[k - 1]!], [f.gap], 1e-9);
    }
    // Eight layers read as one folded thickness, not a stack of sheets:
    // under 1% of the paper across, so a model seen at an angle does
    // not fan its folded edges apart.
    assert.ok(zs.at(-1)! - zs[0]! < f.size * 0.01);
  });

  void test("errors name the fold and say what to do", () => {
    const unknown = errorOf(() => sheet([step({ line: ["c0", "corner2"] })]));
    assert.equal(unknown.prop, "folds.0.line");
    assert.match(
      unknown.message,
      /"corner2" is not a point of the sheet.*"c2"/,
    );
    const onLine = errorOf(() =>
      sheet([
        step({
          line: [
            [0, -2],
            [0, 2],
          ],
          side: [0, 1],
        }),
      ]),
    );
    assert.equal(onLine.prop, "folds.0.side");
    assert.match(onLine.message, /lies on the fold line/);
    const off = errorOf(() =>
      sheet([
        step({
          line: [
            [0, -2],
            [0, 2],
          ],
          side: [-3, 0],
          layers: 1,
        }),
      ]),
    );
    assert.match(off.message, /no paper at "side" \[-3, 0\]/);
    const missing = errorOf(() =>
      sheet([
        step({
          line: [
            [0, -2],
            [0, 2],
          ],
          side: [-1, 0],
          layers: [3],
        }),
      ]),
    );
    assert.match(
      missing.message,
      /there is 1 layer at "side" \[-1, 0\], so layer 3 is not there/,
    );
    const nothing = errorOf(() =>
      sheet([
        step({
          line: [
            [3, -2],
            [3, 2],
          ],
          side: [5, 0],
        }),
      ]),
    );
    assert.match(nothing.message, /nothing folds/);
  });

  void test("coordinates written to a few places fold along the crease they mean", () => {
    // The line misses the corner by a hair: no sliver is cut off.
    const f = sheet([
      step({
        line: [
          [-2.00004, -2],
          [2, 2.00003],
        ],
        side: [-1, 1],
      }),
    ]);
    assert.equal(at(f, 1).length, 2);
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

const BOOK = [
  {
    line: [
      [0, -2],
      [0, 2],
    ],
    side: [-1, 0],
  },
  { turn: "over" },
  { bring: ["c3", "c0"] },
];

void suite("Sheet", () => {
  void test("draws its facets as keyed faces, its step played by a param", () => {
    const params = { k: { value: 0, min: 0, max: 3 } };
    const node: SceneNode = {
      id: "paper",
      use: "Sheet",
      props: { folds: BOOK, step: { $: "k" } },
    };
    const flat = run([node], params, { k: 0 });
    assert.deepEqual(errors(flat), []);
    assert.deepEqual(
      flat.marks.filter((m) => m.node === "paper").map((m) => m.key),
      ["paper/f0"],
    );
    const done = run([node], params, { k: 3 });
    assert.deepEqual(errors(done), []);
    const keys = new Set(done.marks.map((m) => m.key.split("/")[1]));
    assert.deepEqual(
      [...keys].sort((a, b) => a!.localeCompare(b!)),
      ["f0", "f1", "f2", "f3"],
    );
  });

  void test("keeps one layout box through the whole sequence", () => {
    const params = { k: { value: 0, min: 0, max: 3 } };
    const boxes = [0, 0.5, 1, 2.5, 3].map((k) => {
      const f = run(
        [
          {
            id: "paper",
            use: "Sheet",
            props: { folds: BOOK, step: { $: "k" } },
          },
        ],
        params,
        { k },
      );
      return f.nodes.get("paper")!.box;
    });
    for (const b of boxes) {
      assert.deepEqual(b, boxes[0]);
    }
  });

  void test("names its points wherever the folds take them", () => {
    const f = run([
      {
        id: "paper",
        use: "Sheet",
        props: { folds: [BOOK[0]], points: { mid: [-1, 0] } },
      },
    ]);
    const a = f.nodes.get("paper")!.anchors;
    close(a.c0!, [2, -2], 0.01);
    close(a.mid!, [1, 0], 0.01);
    close(a.center!, [0, 0], 1e-3);
  });

  void test("a diagram dashes the next fold's line and arrows its flap", () => {
    const f = run([
      {
        id: "paper",
        use: "Sheet",
        props: { folds: BOOK, step: 0, diagram: true },
      },
    ]);
    assert.ok(f.marks.some((m) => m.key.startsWith("paper/arrow0/")));
    const mountain = run([
      {
        id: "paper",
        use: "Sheet",
        props: {
          folds: [{ ...BOOK[0], kind: "mountain" }],
          step: 0,
          diagram: true,
        },
      },
    ]);
    const dash = (fr: Frame) =>
      fr.marks.find((m) => m.key === "paper/crease0")!.dash!;
    assert.equal(dash(f).length, 2, "a valley is dashed");
    assert.equal(dash(mountain).length, 4, "a mountain is dash-dotted");
  });

  void test("refuses folds it cannot make, naming the prop", () => {
    const torn = run([
      {
        id: "paper",
        use: "Sheet",
        props: {
          folds: [
            {
              line: [
                [2, 0],
                [-2, 0],
              ],
              side: [0, 1],
            },
            {
              line: [
                [0, -2],
                [0, 2],
              ],
              side: [-1, -1],
              layers: 1,
            },
          ],
        },
      },
    ]);
    assert.match(errors(torn).join(), /folds\.1.*tears the paper/);
    const both = run([
      {
        id: "paper",
        use: "Sheet",
        props: {
          folds: [
            {
              turn: "over",
              line: [
                [0, 0],
                [1, 1],
              ],
            },
          ],
        },
      },
    ]);
    assert.match(errors(both).join(), /a turn is a step of its own/);
    const concave = run([
      {
        id: "paper",
        use: "Sheet",
        props: {
          shape: [
            [0, 0],
            [2, 0],
            [1, 0.2],
            [2, 2],
            [0, 2],
          ],
        },
      },
    ]);
    assert.match(errors(concave).join(), /convex outline/);
  });
});
