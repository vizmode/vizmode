/**
 * The sphere, seen orthographically: what Planet draws its surface with
 * and what Map draws a globe with. A point of longitude and latitude
 * becomes a point on the unit sphere, x right, y up and z toward the
 * viewer; the near side (z > 0) shows, and outlines that pass behind are
 * cut at the limb and closed along it.
 */

import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";

export const RAD = Math.PI / 180;

/** A point on the unit sphere, x right, y up, z toward the viewer. */
export type Point3 = readonly [number, number, number];

/** Rings of longitude, latitude pairs: an outline, then any holes. */
export type Polygon = readonly Float64Array[];

/** The orthographic view of a sphere centered on a longitude and latitude. */
export function viewFrom(
  lon0: number,
  lat0: number,
): (lon: number, lat: number) => Point3 {
  const s0 = libm.sin(lat0 * RAD);
  const c0 = libm.cos(lat0 * RAD);
  return (lon, lat) => {
    const dl = (lon - lon0) * RAD;
    const cl = libm.cos(lat * RAD);
    const sl = libm.sin(lat * RAD);
    return [
      cl * libm.sin(dl),
      c0 * sl - s0 * cl * libm.cos(dl),
      s0 * sl + c0 * cl * libm.cos(dl),
    ];
  };
}

/**
 * viewFrom undone: the longitude and latitude seen at a point of the
 * unit disc, on the near side. A point past the limb is taken to the
 * limb.
 */
export function unviewFrom(
  lon0: number,
  lat0: number,
): (x: number, y: number) => Vec {
  const s0 = libm.sin(lat0 * RAD);
  const c0 = libm.cos(lat0 * RAD);
  return (x0, y0) => {
    const d = Math.hypot(x0, y0);
    const [x, y] = d > 1 ? [x0 / d, y0 / d] : [x0, y0];
    const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
    const sl = c0 * y + s0 * z;
    const lat = libm.asin(Math.max(-1, Math.min(1, sl))) / RAD;
    const lon = lon0 + libm.atan2(x, -s0 * y + c0 * z) / RAD;
    return [lon - 360 * Math.round(lon / 360), lat];
  };
}

/** A longitude and latitude as a point on the unit sphere, z north. */
export function toUnit(lon: number, lat: number): Point3 {
  const l = lon * RAD;
  const f = lat * RAD;
  return [libm.cos(f) * libm.cos(l), libm.cos(f) * libm.sin(l), libm.sin(f)];
}

/** A point on the unit sphere (z north) as longitude and latitude. */
export function fromUnit([x, y, z]: Point3): Vec {
  return [libm.atan2(y, x) / RAD, libm.atan2(z, Math.hypot(x, y)) / RAD];
}

/**
 * The turn of the sphere about the axis through a pole by an angle in
 * degrees, counterclockwise seen from above the pole (the right-hand
 * rule, as plate motions are given): about [0, 90], 10 moves everything
 * 10° east.
 */
export function rotationAbout(pole: Vec, angle: number): (p: Point3) => Point3 {
  const [kx, ky, kz] = toUnit(pole[0], pole[1]);
  const c = libm.cos(angle * RAD);
  const s = libm.sin(angle * RAD);
  return ([x, y, z]) => {
    const dot = (kx * x + ky * y + kz * z) * (1 - c);
    return [
      x * c + (ky * z - kz * y) * s + kx * dot,
      y * c + (kz * x - kx * z) * s + ky * dot,
      z * c + (kx * y - ky * x) * s + kz * dot,
    ];
  };
}

/** Where an edge from a seen point to a hidden one crosses the limb. */
function limbCrossing(a: Point3, b: Point3): Vec {
  const t = a[2] / (a[2] - b[2]);
  const x = a[0] + t * (b[0] - a[0]);
  const y = a[1] + t * (b[1] - a[1]);
  const n = Math.hypot(x, y) || 1;
  return [x / n, y / n];
}

/** A run of a ring across the seen side, from the limb back to it. */
interface Run {
  readonly pts: Vec[];
  readonly enter: number;
  readonly exit: number;
}

/** Points along the limb, counterclockwise from one angle by a turn. */
function limbArc(from: number, turn: number, out: Vec[]): void {
  const steps = Math.ceil(turn / (4 * RAD));
  for (let i = 1; i < steps; i++) {
    const a = from + (turn * i) / steps;
    out.push([libm.cos(a), libm.sin(a)]);
  }
}

/**
 * A polygon on the sphere as seen: closed loops on the unit disc. Each
 * ring is cut where it passes behind the limb, and the pieces in front
 * are joined along the limb, counterclockwise from where one leaves to
 * where the next enters, which keeps the inside on the left for
 * outlines (counterclockwise) and holes (clockwise) alike. A ring
 * wholly behind is dropped: an outline wound counterclockwise round
 * less than a hemisphere (`aroundSmaller`) cannot hold the whole seen
 * side inside it.
 */
export function clipToDisc(
  rings: Polygon,
  view: (lon: number, lat: number) => Point3,
): Vec[][] {
  const loops: Vec[][] = [];
  const runs: Run[] = [];
  for (const ring of rings) {
    const n = ring.length / 2;
    const pts: Point3[] = [];
    for (let i = 0; i < n; i++) {
      pts.push(view(ring[2 * i]!, ring[2 * i + 1]!));
    }
    const seen = (i: number): boolean => pts[i]![2] > 0;
    if (pts.every((p) => p[2] > 0)) {
      loops.push(pts.map((p) => [p[0], p[1]]));
      continue;
    }
    const start = pts.findIndex((_, i) => seen(i) && !seen((i - 1 + n) % n));
    if (start < 0) {
      continue;
    }
    let cur: Vec[] | undefined;
    let enter = 0;
    for (let k = 0; k < n; k++) {
      const i = (start + k) % n;
      if (!seen(i)) {
        continue;
      }
      const prev = (i - 1 + n) % n;
      const next = (i + 1) % n;
      if (!seen(prev)) {
        const c = limbCrossing(pts[i]!, pts[prev]!);
        cur = [c];
        enter = libm.atan2(c[1], c[0]);
      }
      cur!.push([pts[i]![0], pts[i]![1]]);
      if (!seen(next)) {
        const c = limbCrossing(pts[i]!, pts[next]!);
        cur!.push(c);
        runs.push({ pts: cur!, enter, exit: libm.atan2(c[1], c[0]) });
        cur = undefined;
      }
    }
  }
  const ccw = (a: number, b: number) =>
    (((b - a) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const used = new Set<number>();
  for (let i = 0; i < runs.length; i++) {
    if (used.has(i)) {
      continue;
    }
    const loop: Vec[] = [];
    let j = i;
    for (let guard = 0; guard <= runs.length; guard++) {
      used.add(j);
      const run = runs[j]!;
      loop.push(...run.pts);
      let best = j;
      let gap = Infinity;
      for (const [k, other] of runs.entries()) {
        const d = ccw(run.exit, other.enter);
        if (d < gap && (k === i || !used.has(k))) {
          gap = d;
          best = k;
        }
      }
      limbArc(run.exit, gap, loop);
      if (best === i) {
        break;
      }
      j = best;
    }
    loops.push(loop);
  }
  return loops;
}

/**
 * A line on the sphere as seen: its runs across the near side, each
 * ending where it meets the limb, with nothing drawn along the limb.
 */
export function clipLineToDisc(pts: readonly Point3[]): Vec[][] {
  const out: Vec[][] = [];
  let cur: Vec[] | undefined;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    if (p[2] > 0) {
      if (cur === undefined) {
        cur = i > 0 ? [limbCrossing(p, pts[i - 1]!)] : [];
      }
      cur.push([p[0], p[1]]);
    } else if (cur !== undefined) {
      cur.push(limbCrossing(pts[i - 1]!, p));
      out.push(cur);
      cur = undefined;
    }
  }
  if (cur !== undefined) {
    out.push(cur);
  }
  return out.filter((run) => run.length >= 2);
}

/**
 * A ring wound counterclockwise round the smaller of the two regions it
 * parts the sphere into, as clipToDisc and the outlines of the world
 * are: an author's outline may run either way. Its winding is found
 * flat, seen from above its own middle.
 */
export function aroundSmaller(ring: Float64Array): Float64Array {
  const n = ring.length / 2;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = toUnit(ring[2 * i]!, ring[2 * i + 1]!);
    sx += x;
    sy += y;
    sz += z;
  }
  const [lon0, lat0] = fromUnit([sx, sy, sz]);
  const view = viewFrom(lon0, lat0);
  let area = 0;
  let prev = view(ring[2 * (n - 1)]!, ring[2 * (n - 1) + 1]!);
  for (let i = 0; i < n; i++) {
    const p = view(ring[2 * i]!, ring[2 * i + 1]!);
    area += prev[0] * p[1] - p[0] * prev[1];
    prev = p;
  }
  if (area >= 0) {
    return ring;
  }
  const out = new Float64Array(ring.length);
  for (let i = 0; i < n; i++) {
    out[2 * i] = ring[2 * (n - 1 - i)]!;
    out[2 * i + 1] = ring[2 * (n - 1 - i) + 1]!;
  }
  return out;
}

/**
 * The middle of a region on the sphere, as a longitude and latitude:
 * its points' mean direction, each weighted by the length of the edges
 * either side of it, so a stretch traced finely does not pull it.
 */
export function sphericalMiddle(ring: readonly Vec[]): Vec {
  const pts = ring.map(([lon, lat]) => toUnit(lon, lat));
  const n = pts.length;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n]!;
    const p = pts[i]!;
    const b = pts[(i + 1) % n]!;
    const w =
      Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]) +
      Math.hypot(b[0] - p[0], b[1] - p[1], b[2] - p[2]);
    sx += p[0] * w;
    sy += p[1] * w;
    sz += p[2] * w;
  }
  return fromUnit([sx, sy, sz]);
}

/**
 * Douglas–Peucker over a closed ring of longitude, latitude pairs, in
 * degrees: a globe is drawn far smaller than the coastlines' detail.
 */
export function simplify(ring: Float64Array, tolerance: number): Float64Array {
  const n = ring.length / 2;
  if (n <= 4) {
    return ring;
  }
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    const ax = ring[2 * a]!;
    const ay = ring[2 * a + 1]!;
    const dx = ring[2 * b]! - ax;
    const dy = ring[2 * b + 1]! - ay;
    const len = Math.hypot(dx, dy);
    let far = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const px = ring[2 * i]! - ax;
      const py = ring[2 * i + 1]! - ay;
      const d =
        len < 1e-12 ? Math.hypot(px, py) : Math.abs(px * dy - py * dx) / len;
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (far > tolerance) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i] === 1) {
      out.push(ring[2 * i]!, ring[2 * i + 1]!);
    }
  }
  return Float64Array.from(out);
}

/** A ring's area in square degrees, its longitudes shrunk by latitude. */
export function ringArea(ring: Float64Array): number {
  let sum = 0;
  const n = ring.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const k = libm.cos(((ring[2 * i + 1]! + ring[2 * j + 1]!) / 2) * RAD);
    sum +=
      (ring[2 * i]! * ring[2 * j + 1]! - ring[2 * j]! * ring[2 * i + 1]!) * k;
  }
  return Math.abs(sum) / 2;
}
