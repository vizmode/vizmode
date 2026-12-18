/**
 * The shoulder joint's capsule (scripts/body/laid.ts), which no source has
 * a mesh of: a sleeve from the socket's edge to the neck of the arm bone,
 * lying on the ball between them. So its two edges are the bones' own, cut
 * across there, and what is between is the ball, a little over.
 */

import type { PartSpec } from "../anatomy.ts";
import type { V } from "../course.ts";
import type { Body, Stretch } from "./landmarks.ts";

const AFTER = [
  "https://teachmeanatomy.info/upper-limb/joints/shoulder/",
  "https://www.kenhub.com/en/library/anatomy/the-shoulder-joint",
];

/** Points round the sleeve, and the rings between its two edges. */
const ROUND = 48;
const BETWEEN = 5;

/** How far off the ball it lies, its own thickness and the fluid's (mm). */
const OFF = 2.5;

/** How far it hangs slack in the armpit, the arm being down. */
const SLACK = 5;

/** How far down the arm bone's inner side it reaches past the neck. */
const DOWN = 10;

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const to = (a: V, b: V, by = 1): V => [
  a[0] + b[0] * by,
  a[1] + b[1] * by,
  a[2] + b[2] * by,
];
const from = (a: V, b: V): V => to(b, a, -1);
const far = (a: V, b: V) => Math.hypot(...from(a, b));
const unit = (a: V): V => to([0, 0, 0], a, 1 / Math.hypot(...a));
const cross = (a: V, b: V): V => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** The ball some points lie on, by least squares: its middle and radius. */
export function ballOf(points: readonly V[]): { at: V; radius: number } {
  // |p|² = 2c·p + (r² − |c|²), four unknowns, by Gaussian elimination. The
  // points are taken from their middle, to keep the numbers small.
  const mean = points
    .reduce((s, p) => to(s, p), [0, 0, 0] as V)
    .map((x) => x / points.length) as unknown as V;
  const rows = [0, 1, 2, 3].map(() => [0, 0, 0, 0, 0]);
  for (const q of points) {
    const p = from(mean, q);
    const r = [2 * p[0], 2 * p[1], 2 * p[2], 1, dot(p, p)];
    for (const [i, row] of rows.entries()) {
      for (let j = 0; j < 5; j++) {
        row[j] = row[j]! + r[i]! * r[j]!;
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    for (let r = 0; r < 4; r++) {
      if (r !== i) {
        const k = rows[r]![i]! / rows[i]![i]!;
        rows[r] = rows[r]!.map((x, j) => x - k * rows[i]![j]!);
      }
    }
  }
  const [x, y, z, k] = rows.map((row, i) => row[4]! / row[i]!) as [
    number,
    number,
    number,
    number,
  ];
  const c: V = [x, y, z];
  return { at: to(mean, c), radius: Math.sqrt(k + dot(c, c)) };
}

/** How far from `p`, along `way`, a section's outline is first crossed. */
function reach(
  outline: readonly Stretch[],
  p: V,
  way: V,
  n: V,
): number | undefined {
  const side = cross(n, way);
  const found = outline.flatMap(([a, b]) => {
    const [da, db] = [dot(from(p, a), side), dot(from(p, b), side)];
    if (da > 0 === db > 0) {
      return [];
    }
    const along = dot(from(p, to(a, from(a, b), da / (da - db))), way);
    return along > 0 ? [along] : [];
  });
  return found.length === 0 ? undefined : Math.min(...found);
}

/** The capsule of the side's shoulder. */
export function capsule(body: Body): NonNullable<PartSpec["sleeve"]> {
  const arm = "{side} humerus";
  const blade = "{side} scapula";
  // The ball: the arm bone's points nearest one sphere, found again from
  // each sphere fitted to them.
  const top = body.solid(arm).hi[2];
  const points = body.solid(arm).tris.flat();
  let ball = ballOf(points.filter((p) => p[2] > top - 37));
  for (const within of [4, 3, 2, 1, 1, 1, 1]) {
    ball = ballOf(
      points.filter(
        (p) =>
          p[2] > top - 57 && Math.abs(far(p, ball.at) - ball.radius) < within,
      ),
    );
  }
  const { at: c, radius } = ball;
  // The socket faces the ball: the way to the blade's points nearest it.
  const near = body
    .solid(blade)
    .tris.flat()
    .filter((p) => far(p, c) < radius + 7);
  const socket = unit(near.reduce((s, p) => to(s, from(c, p)), [0, 0, 0] as V));
  // The ball's own way leans up from there, halfway to straight up, as the
  // neck it sits on does.
  const ballWay = unit([
    socket[0],
    socket[1],
    Math.hypot(socket[0], socket[1]),
  ]);
  /** The ways round an axis, the first one up. */
  const round = (axis: V, k: number): V => {
    const up = unit(to([0, 0, 1], axis, -axis[2]));
    const t = (2 * Math.PI * k) / ROUND;
    return to(to([0, 0, 0], up, Math.cos(t)), cross(axis, up), Math.sin(t));
  };
  const edge = (term: string, axis: V, off: number, most: number) => {
    const p = to(c, axis, off);
    const outline = body.across(term, p, axis);
    let out = Array.from({ length: ROUND }, (_, k) =>
      Math.min(most, reach(outline, p, round(axis, k), axis) ?? most),
    );
    // A capsule is one even sleeve, and fastens across a bone's small dips.
    for (let pass = 0; pass < 3; pass++) {
      out = out.map(
        (r, k) => (out.at(k - 1)! + 2 * r + out[(k + 1) % ROUND]!) / 4,
      );
    }
    return out.map((r, k) => to(p, round(axis, k), r));
  };
  // On the blade's neck, just behind the socket's rim, where the way to
  // the hooked process above it is no part of the rim.
  const rim = edge(blade, socket, radius + 4, radius - 6);
  // The neck of the ball: less of it than half lies beyond.
  const neck = edge(arm, ballWay, 5, radius + 6).map((p) => {
    const down = Math.max(0, -unit(from(c, p))[2]);
    const low = body.onto(arm, to(p, [0, 0, -1], DOWN * down));
    return to(low.at, low.out, 0.5);
  });
  const rings = [
    rim,
    ...Array.from({ length: BETWEEN }, (_, i) => {
      const t = (i + 1) / (BETWEEN + 1);
      return rim.map((p, k): V => {
        const q = neck[k]!;
        const [a, b] = [unit(from(c, p)), unit(from(c, q))];
        const way = unit(to(to([0, 0, 0], a, 1 - t), b, t));
        const straight = far(c, p) * (1 - t) + far(c, q) * t;
        const slack = SLACK * Math.max(0, -way[2]) * Math.sin(Math.PI * t);
        return to(c, way, Math.max(radius + OFF, straight) + slack);
      });
    }),
    neck,
  ];
  return {
    after: AFTER,
    rings: rings.map((r) =>
      r.map((p) => p.map((x) => Math.round(x * 10) / 10) as unknown as V),
    ),
  };
}
