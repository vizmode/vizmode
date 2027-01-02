/**
 * How earthquake waves go through the Earth, for plates.ts: rays worked
 * out from the speeds of the Preliminary Reference Earth Model
 * (Dziewonski and Anderson 1981), shell by shell. Waves that turn into
 * the other kind, or go back from a border, are left out.
 */

import * as libm from "./libm.ts";

/** Radii in kilometers, from the same model. */
export const RADII = { inner: 1221.5, outer: 3480, earth: 6371 } as const;

/** Its speeds by depth, as sums of powers of the share of the Earth's radius: from, to, P, S. */
const SPEEDS: readonly (readonly [
  from: number,
  to: number,
  p: readonly number[],
  s: readonly number[],
])[] = [
  [0, 1221.5, [11.2622, 0, -6.364], [3.6678, 0, -4.4475]],
  [1221.5, 3480, [11.0487, -4.0362, 4.8023, -13.5732], []],
  [
    3480,
    3630,
    [15.3891, -5.3181, 5.5242, -2.5514],
    [6.9254, 1.4672, -2.0834, 0.9783],
  ],
  [
    3630,
    5600,
    [24.952, -40.4673, 51.4832, -26.6419],
    [11.1671, -13.7818, 17.4575, -9.2777],
  ],
  [
    5600,
    5701,
    [29.2766, -23.6027, 5.5242, -2.5514],
    [22.3459, -17.2473, -2.0834, 0.9783],
  ],
  [5701, 5771, [19.0957, -9.8672], [9.9839, -4.9324]],
  [5771, 5971, [39.7027, -32.6166], [22.3512, -18.5856]],
  [5971, 6151, [20.3926, -12.2569], [8.9496, -4.4597]],
  [6151, 6346.6, [4.1875, 3.9382], [2.1519, 2.3481]],
  [6346.6, 6371, [6.8], [3.9]],
];
export type WaveKind = "p" | "s";
/** How fast a wave goes so far from the middle, in kilometers a second; 0 where it can't. */
export function speedAt(r: number, kind: WaveKind): number {
  const row = SPEEDS.find(([, to]) => r <= to) ?? SPEEDS.at(-1)!;
  const x = r / RADII.earth;
  return (kind === "p" ? row[2] : row[3]).reduceRight((v, c) => v * x + c, 0);
}

/** One ray: where it is, as an angle from where it began and a radius, minute by minute. */
export interface Ray {
  readonly kind: WaveKind;
  /** Angle in radians, radius as a share of the Earth's, minutes. */
  readonly at: readonly (readonly [
    angle: number,
    radius: number,
    min: number,
  ])[];
  /** Whether it comes up to the surface again, and isn't stopped by the core. */
  readonly arrives: boolean;
}
const SHELL = 20;
/** The ray that leaves the surface so many degrees from straight down. */
export function rayOf(kind: WaveKind, degrees: number): Ray {
  const top = RADII.earth;
  const p =
    (top * libm.sin((degrees * Math.PI) / 180)) / speedAt(top - 1, kind);
  const at: [number, number, number][] = [[0, 1, 0]];
  const bounds = [
    ...new Set([
      ...Array.from(
        { length: Math.ceil(top / SHELL) },
        (_, i) => top - i * SHELL,
      ),
      RADII.inner,
      RADII.outer,
      0,
    ]),
  ].sort((a, b) => b - a);
  const down: [angle: number, radius: number, time: number][] = [];
  let arrives = true;
  for (let i = 0; i + 1 < bounds.length; i++) {
    const [r1, r2] = [bounds[i]!, bounds[i + 1]!];
    const v = speedAt((r1 + r2) / 2, kind);
    if (v <= 0) {
      arrives = false;
      break;
    }
    // Within a shell the ray is straight, and passes the middle at q.
    const q = p * v;
    if (q >= r1) {
      break;
    }
    const far = Math.sqrt(r1 * r1 - q * q);
    if (q >= r2) {
      down.push([libm.acos(q / r1), q, far / v / 60]);
      break;
    }
    const near = Math.sqrt(Math.max(0, r2 * r2 - q * q));
    down.push([
      libm.acos(q / r1) - (r2 === 0 ? 0 : libm.acos(Math.min(1, q / r2))),
      r2,
      (far - near) / v / 60,
    ]);
  }
  let [a, t] = [0, 0];
  for (const [da, r, dt] of down) {
    a += da;
    t += dt;
    at.push([a, r / top, t]);
  }
  if (arrives) {
    for (let i = down.length - 1; i >= 0; i--) {
      a += down[i]![0];
      t += down[i]![2];
      at.push([a, (i === 0 ? top : down[i - 1]![1]) / top, t]);
    }
  }
  return { kind, at, arrives };
}
/** Where a ray is at a moment, in minutes; where it ends, once it has. */
export function rayAt(ray: Ray, min: number): readonly [number, number] {
  const i = ray.at.findIndex(([, , t]) => t >= min);
  if (i < 0) {
    const [a, r] = ray.at.at(-1)!;
    return [a, r];
  }
  if (i === 0) {
    return [0, 1];
  }
  const [a, b] = [ray.at[i - 1]!, ray.at[i]!];
  const k = (min - a[2]) / Math.max(1e-9, b[2] - a[2]);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
