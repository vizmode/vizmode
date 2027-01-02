/**
 * The fields and numbers of Magnetism (magnetism.ts), all worked out.
 *
 * A bar magnet's field is that of a current going around its sides, the
 * same as a coil's, so one exact formula makes both. Lines follow that
 * field step by step. Each starts where an equal share of the flux goes
 * by, so that lines are close where the field is strong.
 *
 * In a picture's own frame x runs along the magnets' axis and y out from
 * it, in the picture's units, and strengths are in units of their own.
 */

import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { atan2, cos, log, sin } from "./libm.ts";
import { hashed } from "./plant-geom.ts";

/** The magnetic constant, in N/A² (CODATA). */
export const MU0 = 1.25663706127e-6;
const TAU = 2 * Math.PI;

// ----- A current around a tube --------------------------------------------------------------------------

/**
 * Bulirsch's complete elliptic integral, which every field here is made
 * of: averages taken again and again, so square roots alone. `k` and
 * `p` above 0.
 */
function cel(k: number, p: number, c: number, s: number): number {
  let pp = Math.sqrt(p);
  let [cc, ss, em, kk, g] = [c, s / pp, 1, k, 0];
  let q = k;
  for (let i = 0; i < 12; i++) {
    const f = cc;
    cc += ss / pp;
    g = q / pp;
    ss = 2 * (ss + f * g);
    pp += g;
    g = em;
    em += kk;
    if (Math.abs(g - kk) <= 1e-7 * g) {
      break;
    }
    kk = 2 * Math.sqrt(q);
    q = kk * em;
  }
  return ((Math.PI / 2) * (ss + cc * em)) / (em * (em + pp));
}
/** A magnet or a coil along the axis: its middle, how long, half how tall, and 1 if its north is at the right. */
export interface Bar {
  readonly x: number;
  readonly long: number;
  readonly half: number;
  readonly way: 1 | -1;
}
/**
 * One's field, along the axis and out from it, if 1 is what a very long
 * one has inside (Derby and Olbert's exact sum for an ideal coil).
 */
export function barField(b: Bar, [x, y]: Vec): Vec {
  const a = b.half;
  // On the wall itself it jumps: stand a hair inside.
  const r = Math.abs(Math.abs(y) - a) < 1e-6 ? a - 1e-6 : Math.abs(y);
  const g = (a - r) / (a + r);
  const end = (z: number): Vec => {
    const far = Math.sqrt(z * z + (r + a) * (r + a));
    const k = Math.max(1e-9, Math.sqrt(z * z + (a - r) * (a - r)) / far);
    return [(z / far) * cel(k, g * g, 1, g), (a / far) * cel(k, 1, 1, -1)];
  };
  const [z1, r1] = end(x - b.x + b.long / 2);
  const [z0, r0] = end(x - b.x - b.long / 2);
  const along = (b.way * a * (z1 - z0)) / (Math.PI * (a + r));
  const out = (b.way * (r1 - r0)) / Math.PI;
  return [along, y < 0 ? -out : out];
}
/** The field of them all at a point. */
export function fieldAt(bars: readonly Bar[], at: Vec): Vec {
  let [bx, by] = [0, 0];
  for (const b of bars) {
    const [fx, fy] = barField(b, at);
    bx += fx;
    by += fy;
  }
  return [bx, by];
}
/** The flux through circles around the axis at `x`, out to `r` in `n` even steps: how much by each. */
export function fluxOut(
  bars: readonly Bar[],
  x: number,
  r: number,
  n = 24,
): number[] {
  const out = [0];
  for (let i = 0; i < n; i++) {
    const at = (r * (i + 0.5)) / n;
    out.push(out[i]! + (TAU * at * r * fieldAt(bars, [x, at])[0]) / n);
  }
  return out;
}
type Box4 = readonly [x0: number, y0: number, x1: number, y1: number];
/** A line from a point, with the field or against it, until it leaves the box or comes back to the middle plane it began on. */
function follow(
  bars: readonly Bar[],
  from: Vec,
  way: 1 | -1,
  [x0, y0, x1, y1]: Box4,
): Vec[] {
  const out: Vec[] = [from];
  let [x, y] = from;
  for (let i = 0; i < 1500; i++) {
    const unit = (p: Vec): Vec => {
      const [bx, by] = fieldAt(bars, p);
      const b = Math.max(1e-12, Math.hypot(bx, by));
      return [(way * bx) / b, (way * by) / b];
    };
    // Shorter steps by a magnet's corners and sides, where the field turns fast.
    const near = Math.min(
      ...bars.map((b) => {
        const past = Math.max(0, Math.abs(x - b.x) - b.long / 2);
        return Math.hypot(past, Math.abs(y) - b.half);
      }),
    );
    const step = clamp(0.35 * near, 0.001, 0.12);
    // Runge and Kutta's four looks at each step.
    const on = ([ux, uy]: Vec, far: number): Vec => [
      x + far * ux,
      y + far * uy,
    ];
    const u1 = unit([x, y]);
    const u2 = unit(on(u1, step / 2));
    const u3 = unit(on(u2, step / 2));
    const u4 = unit(on(u3, step));
    const [nx, ny] = on(
      [0, 1].map(
        (k) => (u1[k]! + 2 * u2[k]! + 2 * u3[k]! + u4[k]!) / 6,
      ) as unknown as Vec,
      step,
    );
    // Home again: it crosses the plane it began on, outside.
    const before = x - from[0];
    const after = nx - from[0];
    if (i > 6 && before * after <= 0 && Math.abs(ny) > Math.abs(from[1])) {
      const t = before === after ? 0 : before / (before - after);
      out.push([from[0], lerp(y, ny, t)]);
      return out;
    }
    [x, y] = [nx, ny];
    out.push([x, y]);
    if (x < x0 || x > x1 || y < y0 || y > y1) {
      return out;
    }
  }
  return out;
}
/** Lines above the axis that start in the middle of a bar, `many` with an equal share of its flux between them, each way the field runs. One that runs on through another bar is given once. */
export function linesOf(
  bars: readonly Bar[],
  many: number,
  box: Box4,
): readonly (readonly Vec[])[] {
  const out: Vec[][] = [];
  for (const [which, b] of bars.entries()) {
    const sums = fluxOut(bars, b.x, 0.999 * b.half);
    const n = sums.length - 1;
    for (let j = 0; j < many; j++) {
      const want = (sums[n]! * (j + 0.5)) / many;
      const i = sums.findIndex((s) => s / want >= 1);
      const t = (want - sums[i - 1]!) / (sums[i]! - sums[i - 1]!);
      const from: Vec = [b.x, (0.999 * b.half * (i - 1 + t)) / n];
      const through = out
        .slice(0, which * many)
        .some((l) =>
          l.some(
            ([x, y], k) =>
              k > 0 &&
              (x - b.x) * (l[k - 1]![0] - b.x) <= 0 &&
              Math.abs(y - from[1]) < 0.06,
          ),
        );
      if (!through) {
        const back = follow(bars, from, -1, box).toReversed();
        const line = [...back, ...follow(bars, from, 1, box).slice(1)];
        const [[ax, ay], [zx, zy]] = [line[0]!, line.at(-1)!];
        if (Math.hypot(ax - zx, ay - zy) < 0.02) {
          // A closed one: its ends meet, with no crumb of a step left by them.
          const meet: Vec = [(ax + zx) / 2, (ay + zy) / 2];
          const rest = line.filter(
            ([x, y]) => Math.hypot(x - meet[0], y - meet[1]) > 0.02,
          );
          out.push([meet, ...rest, meet]);
          continue;
        }
        out.push(line);
      }
    }
  }
  return out;
}
/** A grain of iron: where it lies, how it lay to begin with, how the field turns it, and how strongly. */
export interface Filing {
  readonly at: Vec;
  readonly lay: number;
  readonly turned: number;
  readonly pull: number;
}
/** Filings sprinkled over a box, none on a bar, each with the field where it lies. */
export function filingsOn(
  bars: readonly Bar[],
  [x0, y0, x1, y1]: Box4,
  apart: number,
  seed: number,
): readonly Filing[] {
  const [across, up] = [
    Math.floor((x1 - x0) / apart),
    Math.floor((y1 - y0) / apart),
  ];
  const out: Filing[] = [];
  for (let i = 0; i < across * up; i++) {
    const at: Vec = [
      x0 + ((i % across) + 0.15 + 0.7 * hashed(i, seed)) * ((x1 - x0) / across),
      y0 +
        (Math.floor(i / across) + 0.15 + 0.7 * hashed(i, seed + 1)) *
          ((y1 - y0) / up),
    ];
    if (
      bars.some(
        (b) =>
          Math.abs(at[0] - b.x) < b.long / 2 + 0.1 &&
          Math.abs(at[1]) < b.half + 0.1,
      )
    ) {
      continue;
    }
    const [bx, by] = fieldAt(bars, at);
    const turned = atan2(by, bx);
    // A filing has no north of its own: it turns the shorter way.
    let lay = Math.PI * hashed(i, seed + 2);
    while (lay - turned > Math.PI / 2) {
      lay -= Math.PI;
    }
    while (turned - lay > Math.PI / 2) {
      lay += Math.PI;
    }
    out.push({ at, lay, turned, pull: Math.hypot(bx, by) });
  }
  return out;
}

// ----- The Earth ------------------------------------------------------------------------------------------

/** How far the Earth's magnetic axis leans from the one it turns on, in degrees (NOAA, 2025). */
export const LEANS = 9.21;
/** A dipole's line that leaves the ground at a magnetic latitude, in radii of the Earth, the axis upright. */
export function dipoleLine(latitude: number, n = 40): Vec[] {
  const l = (latitude * Math.PI) / 180;
  const far = 1 / (cos(l) * cos(l));
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const a = lerp(-l, l, i / n);
    const r = far * cos(a) * cos(a);
    return [r * cos(a), r * sin(a)];
  });
}
/** Where the north dip pole was, by NOAA's record and models: the year, its longitude east, its latitude. */
export const WANDERED: readonly (readonly [
  year: number,
  lon: number,
  lat: number,
])[] = [
  [1831, 261.93, 70.41],
  [1900, 263.81, 70.46],
  [1910, 263.28, 70.78],
  [1920, 262.62, 71.34],
  [1930, 261.32, 72.27],
  [1940, 260.13, 73.3],
  [1950, 259.14, 74.64],
  [1960, 258.97, 75.3],
  [1970, 259.03, 75.88],
  [1980, 258.32, 76.91],
  [1990, 256.31, 78.09],
  [1995, 254.71, 79.04],
  [2000, 250.36, 80.97],
  [2005, 241.78, 83.19],
  [2010, 227.17, 85.02],
  [2015, 199.66, 86.31],
  [2020, 162.87, 86.49],
  [2025, 138.06, 85.78],
];
/** Kilometers between two of its places. */
export function kmBetween(
  [, lon0, lat0]: readonly [number, number, number],
  [, lon1, lat1]: readonly [number, number, number],
): number {
  const r = Math.PI / 180;
  const at = (lon: number, lat: number) =>
    [
      cos(lat * r) * cos(lon * r),
      cos(lat * r) * sin(lon * r),
      sin(lat * r),
    ] as const;
  const [a, b] = [at(lon0, lat0), at(lon1, lat1)];
  const half = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / 2;
  return 2 * 6371 * atan2(half, Math.sqrt(1 - half * half));
}

// ----- Currents -------------------------------------------------------------------------------------------

/** Teslas, `far` meters from a long straight wire. */
export const aroundWire = (amperes: number, far: number): number =>
  (MU0 * amperes) / (TAU * far);
/** The wire over the compass: its current, how high it is, and the level part of the Earth's field there. */
export const OERSTED = { amperes: 5, far: 0.05, level: 20e-6 } as const;
/** Degrees the needle turns from north, for a share of that current. */
export const needleAt = (share: number): number =>
  (atan2(aroundWire(OERSTED.amperes * share, OERSTED.far), OERSTED.level) *
    180) /
  Math.PI;
/** The coil: its turns, how long and how wide, in meters, and its current. */
export const COIL = {
  turns: 200,
  long: 0.1,
  radius: 0.01,
  amperes: 1,
} as const;
/** Teslas in the middle of a coil with nothing in it. */
export const inCoil = (c: {
  readonly turns: number;
  readonly long: number;
  readonly radius: number;
  readonly amperes: number;
}): number =>
  (MU0 * c.turns * c.amperes) /
  Math.sqrt(c.long * c.long + 4 * c.radius * c.radius);
/** How many times an iron rod multiplies the field of the coil around it: its ends hold it back, by a share that goes by how many times as long as wide it is (that of an ellipsoid). */
export function timesIron(ratio: number, permeability = 5000): number {
  const m = Math.sqrt(ratio * ratio - 1);
  const back = ((ratio / m) * log(ratio + m) - 1) / (m * m);
  return permeability / (1 + back * (permeability - 1));
}
/** The iron bolt in the coil: as long as it, and 1 cm thick. */
export const BOLT = { long: 0.1, thick: 0.01 } as const;
/** Teslas: about what the Earth has at the ground, and iron with all of it lined up (HyperPhysics). */
export const GROUND = 50e-6;
export const FULL_IRON = 2.1;
/** Powers of ten. */
export const tens = (n: number): number => log(n) / log(10);

// ----- Iron -----------------------------------------------------------------------------------------------

/** Ways a patch of iron may point, in quarter turns. */
export const PATCHES: readonly (readonly (0 | 1 | 2 | 3)[])[] = [
  [0, 2, 1, 3, 2, 0, 3, 1],
  [3, 1, 0, 2, 1, 3, 0, 2],
  [2, 0, 3, 1, 0, 2, 1, 3],
  [1, 3, 2, 0, 3, 1, 2, 0],
];
/** How wide each patch of a row is, of 1, when those that point along the field have grown so far, from 0 to 1. */
export function widthsAt(row: readonly number[], grown: number): number[] {
  const raw = row.map((q) =>
    q === 0
      ? 1 + 5 * clamp(grown)
      : q === 2
        ? 1 - 0.9 * clamp(grown)
        : 1 - 0.7 * clamp(grown),
  );
  const sum = raw.reduce((a, b) => a + b, 0);
  return raw.map((w) => w / sum);
}
/** The share of the iron that is lined up, in all: patches that point opposite ways cancel. */
export const linedUp = (grown: number): number =>
  PATCHES.reduce(
    (sum, row) =>
      sum +
      widthsAt(row, grown).reduce(
        (s, w, i) => s + w * (row[i] === 0 ? 1 : row[i] === 2 ? -1 : 0),
        0,
      ),
    0,
  ) / PATCHES.length;
/** Where iron stops being magnetic, in °C: 1043 K. */
export const TOO_HOT = 770;

// ----- A loop that turns ----------------------------------------------------------------------------------

/** The loop of the motor and of the generator: turns, square meters, teslas. */
export const LOOP = { turns: 100, area: 0.01, tesla: 0.1, amperes: 1 } as const;
/** How much of the current goes around the loop, and which way, when its plane is so many radians from the field. */
export const fed = (angle: number, swaps: boolean): number =>
  swaps ? clamp(cos(angle) / 0.14, -1, 1) : 1;
/** The turning push, as a share of the most there is: to the left if above 0. */
export const torqueAt = (angle: number, swaps: boolean): number =>
  fed(angle, swaps) * cos(angle);
/** The most it is, in newton meters. */
export const MOST_TORQUE = LOOP.turns * LOOP.area * LOOP.tesla * LOOP.amperes;
/** The volts of a turning loop, as a share of the most, by the same angle. */
export const voltsAt = (angle: number, swaps: boolean): number =>
  swaps ? Math.abs(cos(angle)) : cos(angle);
/** The most volts, at so many turns a second. */
export const mostVolts = (turns: number): number =>
  LOOP.turns * LOOP.area * LOOP.tesla * TAU * turns;

// ----- A magnet through a coil ----------------------------------------------------------------------------

/** The magnet that passes, and the coil it passes through, in the picture's units. */
export const PASSING: Bar = { x: 0, long: 2.2, half: 0.34, way: 1 };
export const AROUND = { turns: 8, long: 1.5, radius: 0.72 } as const;
/** The flux that a ring of current, 1 in all, sends through a circle on the same axis: each one's radius, and how far apart (Maxwell). */
export function ringFlux(a: number, r: number, apart: number): number {
  const wide = (a + r) * (a + r) + apart * apart;
  const m = (4 * a * r) / wide;
  const k = Math.sqrt(1 - m);
  return (
    Math.sqrt(wide) * ((1 - m / 2) * cel(k, 1, 1, 1) - cel(k, 1, 1, k * k))
  );
}
/**
 * How fast the flux through all the coil's turns changes, for each unit the
 * magnet moves, with its middle `x` from the coil's. A magnet that moves
 * on a little gains a ring of current at its front and loses one behind.
 */
export function changeAt(x: number): number {
  let sum = 0;
  for (let i = 0; i < AROUND.turns; i++) {
    const turn = AROUND.long * ((i + 0.5) / AROUND.turns - 0.5) - x;
    sum +=
      ringFlux(PASSING.half, AROUND.radius, turn - PASSING.long / 2) -
      ringFlux(PASSING.half, AROUND.radius, turn + PASSING.long / 2);
  }
  return sum;
}
