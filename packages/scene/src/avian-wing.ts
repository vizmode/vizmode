/**
 * A bird's wing feather by feather: what Avian's `feathers` draws in
 * place of a wing of one shape (notebooks/assets.md, "A wing's
 * feathers").
 *
 * The flight feathers grow from the arm. The primaries, the outer ones,
 * are fixed to the bones of the hand; the secondaries, the inner ones,
 * to the ulna of the forearm. Coverts lie over the roots of both, and a
 * few small feathers on the thumb, the alula, sit at the wrist's front.
 *
 * So the arm is laid out first, shoulder, elbow, wrist and the hand's
 * end, and each feather runs from its own root on a bone to its own
 * place on the trailing edge. Folding turns the joints as a bird's do,
 * the forearm back along the upper arm and the hand back along the
 * forearm, and the feathers slide together behind it.
 */

import { painted, stepOn, tonesOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, group, line, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** How many flight feathers a wing has. */
export interface Remiges {
  readonly primaries: number;
  readonly secondaries: number;
}

/**
 * Ten primaries, as most birds have. Secondaries are drawn ten where a
 * species' own number is not given: they run from 6 to 40.
 */
export const REMIGES: Remiges = { primaries: 10, secondaries: 10 };

/** A wing to draw, in its own frame: the shoulder at the origin, the tip along -x, its leading edge on top. */
export interface WingOf {
  /** Shoulder to tip, and the breadth it is drawn from. */
  readonly length: number;
  readonly chord: number;
  /** Folded, 0, to open, 1. */
  readonly spread: number;
  readonly remiges: Remiges;
  /** The coverts', the primaries' and the secondaries' colors. */
  readonly color: string;
  readonly primaries: string;
  readonly secondaries: string;
  readonly outline?: string;
  /**
   * Bars across the inner wing, as a rock pigeon's: one on the
   * secondaries and one on their coverts.
   */
  readonly bars?: string;
  /** The wing behind the bird, whose parts are not pointed at. */
  readonly far: boolean;
  /** The bones of the arm drawn through the coverts. */
  readonly bones: boolean;
}

interface Arm {
  readonly elbow: Vec;
  readonly wrist: Vec;
  readonly end: Vec;
}

const DEG = Math.PI / 180;

/** On from a point, `d` along a direction `a` degrees from -x toward the trailing edge. */
const along = (p: Vec, d: number, a: number): Vec => [
  p[0] - d * libm.cos(a * DEG),
  p[1] - d * libm.sin(a * DEG),
];

/** The arm's joints at this spread. */
export function armOf(w: Pick<WingOf, "length" | "chord" | "spread">): Arm {
  const { length: L, spread: s } = w;
  const elbow = along([0, 0], 0.2 * L, lerp(6, 24, s));
  // The forearm turns on the elbow, over the upper arm, as it folds.
  const wrist = along(elbow, lerp(0.22, 0.3, s) * L, lerp(-168, -30, s));
  const end = along(wrist, lerp(0.24, 0.2, s) * L, lerp(8, 4, s));
  return { elbow, wrist, end };
}

/** Where a feather's tip lies on the trailing edge: `u` 0 at the wing's tip, 1 by the body. */
function tipAt(w: WingOf, u: number): Vec {
  const b = w.chord * lerp(0.3, 0.5, w.spread);
  // Folded, even the innermost lies back along the body.
  return [
    lerp(-w.length, lerp(-0.52, -0.1, w.spread) * w.length, u),
    lerp(-0.15 * b, -0.95 * b, libm.sin((u * Math.PI) / 2)),
  ];
}

/** A flight feather, root to tip, bowed a little back, and its shaft. */
/** A point `t` of the way along a feather, bowed a little toward the trailing edge. */
function onQuill(root: Vec, tip: Vec, t: number): Vec {
  const [dx, dy] = [tip[0] - root[0], tip[1] - root[1]];
  const len = Math.hypot(dx, dy) || 1;
  const n: Vec = [dy / len, -dx / len];
  const k = 4 * t * (1 - t) * 0.035 * len;
  return [root[0] + dx * t + n[0] * k, root[1] + dy * t + n[1] * k];
}

/**
 * A bar across a row of feathers, as a pigeon's, over all of them at
 * once, from `t0` to `t1` along each.
 */
function bar(
  quills: readonly (readonly [Vec, Vec])[],
  fill: string,
  t0 = 0.6,
  t1 = 0.72,
): Element {
  const near = quills.map(([r, t]) => onQuill(r, t, t0));
  const far = quills.map(([r, t]) => onQuill(r, t, t1)).reverse();
  return group({ key: "wingBars" }, [
    path(P.polyline([...near, ...far], true), {
      key: "band",
      fill,
      stroke: null,
    }),
  ]);
}

function quill(
  key: string,
  root: Vec,
  tip: Vec,
  width: number,
  pointed: boolean,
  fill: string,
  outline: string | undefined,
): Element {
  const spine = [0, 0.3, 0.6, 0.85, 1].map((t) => onQuill(root, tip, t));
  const widths = pointed
    ? [0.35 * width, 0.95 * width, width, 0.78 * width, 0.12 * width]
    : [0.35 * width, 0.95 * width, width, width, 0.5 * width];
  return group({ key }, [
    path(P.smooth(ribbon(spine, widths), true), {
      key: "vane",
      ...painted(outline)(fill),
    }),
    path(P.smooth(spine), {
      key: "shaft",
      stroke: stepOn(fill, 0.13),
      width: 0.09 * width,
      cap: "round",
    }),
  ]);
}

/** The near wing's coverts: a patch over the arm, its edge in short feathers. */
function coverts(w: WingOf, arm: Arm, key: string, count: number): Element {
  const { length: L, spread: s } = w;
  const b = w.chord * lerp(0.3, 0.5, s);
  const tones = tonesOf(w.color);
  const quills = Array.from({ length: count }, (_, i): [Vec, Vec] => {
    const u = (i + 0.5) / count;
    const root = rootAt(arm, u, s);
    const tip = tipAt(w, u);
    return [
      root,
      [
        lerp(root[0], tip[0], lerp(0.6, 0.42, s)),
        lerp(root[1], tip[1], lerp(0.6, 0.42, s)),
      ],
    ];
  });
  const row = quills.map(([root, end], i) => {
    const gap = (0.9 * L) / count;
    return quill(
      `covert${i}`,
      root,
      end,
      gap * lerp(1, 1.25, s),
      false,
      i % 2 === 0 ? tones.base : mix(tones.base, tones.shade, 0.45),
      w.outline,
    );
  });
  // The small coverts, and the fold of skin before the elbow.
  const patch = P.smooth(
    [
      [0.04 * L, 0.02 * b],
      [-0.16 * L, 0.3 * b],
      [Math.min(-0.36 * L, arm.wrist[0]), Math.max(0.44 * b, arm.wrist[1])],
      [-0.6 * L, 0.36 * b],
      [arm.end[0] - 0.05 * L, arm.end[1] - lerp(0.12, 0, s) * b],
      [
        lerp(arm.wrist[0], arm.end[0], 0.5),
        arm.end[1] - lerp(0.4, 0.14, s) * b,
      ],
      // Folded, the patch comes down over the feathers' roots.
      [
        arm.elbow[0],
        Math.min(arm.elbow[1], -0.12 * b) - lerp(0.36, 0.12, s) * b,
      ],
      [0.02 * L, lerp(-0.56, -0.42, s) * b],
    ],
    true,
  );
  // A bar on the greater coverts, those over the secondaries.
  const inner = quills.filter((_, i) => (i + 0.5) / count > splitOf(s));
  return group({ key }, [
    ...row,
    ...(w.bars === undefined || w.far || inner.length < 2
      ? []
      : [bar(inner, w.bars, 0.62, 0.8)]),
    path(patch, { key: "patch", ...painted(w.outline)(tones.base) }),
  ]);
}

/** Where on the arm a feather at `u` of the trailing edge is rooted: the hand's end, the wrist, the elbow. */
function rootAt(arm: Arm, u: number, s: number): Vec {
  const split = splitOf(s);
  const [a, c, t] =
    u < split
      ? [arm.end, arm.wrist, u / split]
      : [arm.wrist, arm.elbow, (u - split) / (1 - split)];
  return [lerp(a[0], c[0], t), lerp(a[1], c[1], t)];
}

/** The share of the trailing edge that is the primaries', from the tip. */
const splitOf = (s: number): number => lerp(0.42, 0.5, s);

/** The arm's bones, as an X-ray shows them through the feathers. */
function armBones(w: WingOf, arm: Arm): Element {
  const BONE = "#efe6d2";
  const edge = mix(BONE, "#1d1512", 0.55);
  const size = clamp(w.length / 1.4, 0.4, 1.3);
  const bone = (key: string, a: Vec, c: Vec, k: number): Element =>
    group({ key }, [
      line(a, c, { key: "edge", color: edge, width: 0.06 * k, cap: "round" }),
      line(a, c, { key: "shaft", color: BONE, width: 0.036 * k, cap: "round" }),
    ]);
  // A joint's head over a disc of its edge, drawn, not outlined.
  const joint = (key: string, at: Vec): Element =>
    group({ key }, [
      circle(0.044 * size, { key: "edge", at, fill: edge, stroke: null }),
      circle(0.032 * size, { key: "head", at, fill: BONE, stroke: null }),
    ]);
  // The ulna bows behind the radius and carries the secondaries.
  const [dx, dy] = [arm.wrist[0] - arm.elbow[0], arm.wrist[1] - arm.elbow[1]];
  const d = Math.hypot(dx, dy) || 1;
  const off: Vec = [(-0.032 * size * dy) / d, (0.032 * size * dx) / d];
  // Away from the trailing edge, whichever way the forearm lies.
  const up = off[1] >= 0 ? 1 : -1;
  const shift = (p: Vec, k: number): Vec => [
    p[0] + up * k * off[0],
    p[1] + up * k * off[1],
  ];
  return group({ key: "armBones" }, [
    bone("humerus", [0, 0], arm.elbow, 1.25 * size),
    bone("radius", shift(arm.elbow, 1), shift(arm.wrist, 1), 0.7 * size),
    bone("ulna", shift(arm.elbow, -1), shift(arm.wrist, -1), size),
    bone("hand", arm.wrist, arm.end, size),
    joint("shoulderJoint", [0, 0]),
    joint("elbow", arm.elbow),
    joint("wrist", arm.wrist),
  ]);
}

/** The wing, its parts keyed, from its outermost feather in to its coverts. */
export function feathered(w: WingOf): Element[] {
  const arm = armOf(w);
  const { spread: s, length: L } = w;
  const split = splitOf(s);
  const row = (
    key: string,
    n: number,
    from: number,
    to: number,
    fill: string,
    pointed: boolean,
  ): Element => {
    const tones = tonesOf(fill);
    const tone = w.far ? tones.shade : tones.base;
    const other = w.far
      ? stepOn(tones.shade, 0.04)
      : mix(tones.base, tones.shade, 0.55);
    const quills = Array.from({ length: n }, (_, i): [Vec, Vec] => {
      // The outermost reaches the wing's tip itself.
      const u = lerp(from, to, n === 1 ? 0 : i / (n - 1));
      return [rootAt(arm, u, s), tipAt(w, u)];
    });
    const gap = ((to - from) * 0.9 * L) / n;
    return group({ key }, [
      ...quills.map(([root, tip], i) =>
        quill(
          `quill${i}`,
          root,
          tip,
          // Wide enough to lie over the next; the tips of open ones part.
          gap * lerp(1.5, pointed ? 1.35 : 1.6, s) + 0.02 * L,
          pointed,
          i % 2 === 0 ? tone : other,
          w.outline,
        ),
      ),
      // A bar across the secondaries, as a pigeon's.
      ...(w.bars === undefined || w.far || pointed
        ? []
        : [bar(quills, w.bars)]),
    ]);
  };
  // A far wing's parts go unnamed: the near one is the one to point at.
  const name = (key: string): string => (w.far ? `${key}Far` : key);
  const step = (1 - split) / w.remiges.secondaries;
  const thumb = tonesOf(w.color).shade;
  return [
    row(
      name("primaries"),
      w.remiges.primaries,
      0,
      split - 0.5 * step,
      w.primaries,
      true,
    ),
    row(
      name("secondaries"),
      w.remiges.secondaries,
      split + 0.5 * step,
      1,
      w.secondaries,
      false,
    ),
    coverts(
      w,
      arm,
      name("coverts"),
      w.remiges.primaries + w.remiges.secondaries - 4,
    ),
    group(
      { key: name("alula") },
      [0, 1, 2].map((i) => {
        // At the front of the wrist, along the leading edge.
        const b = w.chord * lerp(0.3, 0.5, s);
        const from: Vec = [
          lerp(-0.2, -0.42, s) * L - 0.015 * L * i,
          lerp(0.22, 0.33, s) * b,
        ];
        return quill(
          `quill${i}`,
          from,
          along(from, (0.17 - 0.03 * i) * L, lerp(4, -4, s) + 7 * i),
          0.035 * L,
          true,
          i % 2 === 0 ? thumb : stepOn(thumb, 0.04),
          w.outline,
        );
      }),
    ),
    ...(w.bones && !w.far ? [armBones(w, arm)] : []),
  ];
}
