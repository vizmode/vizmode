/**
 * What salt water and fresh do to a whole cell (cell.ts, "osmosis"): the
 * shape a red blood cell takes as it loses water or takes it in, and the
 * way a plant cell's living part draws in from its wall. At 0 a cell is
 * as it normally is, below it has lost water, and above it has taken
 * more in.
 */

import type { CellForm } from "./cell-types.ts";
import type { Layout } from "./cell-layout.ts";
import type { Place } from "./cell-organelles.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { distanceTo, dist, inside, ramp } from "./cell-geom.ts";

/** Each form's states, from the one that has lost the most water. */
export const OSMOSIS: Readonly<
  Partial<Record<CellForm, { readonly from: number; readonly steps: string[] }>>
> = {
  disk: {
    from: -1,
    steps: [
      "in salt water, shrunk and spiky",
      "as it is in blood",
      "in fresh water, swollen to a ball",
      "burst",
    ],
  },
  walled: {
    from: -2,
    steps: [
      "in salt water, drawn in from its wall",
      "limp, just leaving its wall at the corners",
      "full and firm against its wall",
    ],
  },
};

// ----- A red blood cell ---------------------------------------------------------------

/**
 * Half its thickness at `r` from its middle, over the half breadth: thin
 * in the middle, thickest two thirds of the way out, and round at the
 * rim. `thick` is its greatest thickness over its breadth, and its
 * middle is 0.9 / 2.4 of that.
 */
export const halfThick = (r: number, thick: number): number => {
  const q = Math.min(1, r * r);
  return (Math.sqrt(1 - q) * (0.9 + 6.8 * q - 3.7 * q * q) * thick) / 2.39;
};

/** The area and the volume of a body round its middle, 1 in half breadth. */
export function measured(half: (r: number) => number): {
  readonly area: number;
  readonly volume: number;
} {
  let area = 0;
  let volume = 0;
  const n = 240;
  for (let i = 0; i < n; i++) {
    const [a, z] = [i, i + 1].map((k) => libm.sin(((k / n) * Math.PI) / 2));
    const [ha, hz] = [half(a!), half(z!)];
    area += 2 * Math.PI * (a! + z!) * Math.hypot(z! - a!, hz - ha);
    volume += Math.PI * (z! * z! - a! * a!) * (ha + hz);
  }
  return { area, volume };
}

/** How much of its volume it has left in salt water. Judged. */
export const SHRUNK = 0.6;
/** How thick it is when shrunk, over its breadth. Judged. */
export const PLUMP = 0.6;

export interface DiskShape {
  /** Its half breadth. */
  readonly R: number;
  /** Half its thickness at a share `r` of the way out to its rim. */
  readonly half: (r: number) => number;
  /** How far each is come, 0 to 1: a ball, shrunk, its spikes, its tear. */
  readonly ball: number;
  readonly shrunk: number;
  readonly spikes: number;
  readonly torn: number;
}

/**
 * A red blood cell's shape. Its membrane hardly stretches, so as it
 * swells it keeps its area and not its breadth: the disk rounds up into
 * a ball that is narrower than it was, and can hold no more. Shrinking,
 * it has more membrane than it needs, which goes into spikes.
 */
export function diskShape(osmosis: number, thick: number): DiskShape {
  const ball = ramp(osmosis, 0, 1);
  const shrunk = ramp(-osmosis, 0, 1);
  // It plumps up first, then its spikes come.
  const spikes = ramp(-osmosis, 0.3, 1);
  const torn = clamp(osmosis - 1);
  const rest = (r: number): number => halfThick(r, thick);
  if (osmosis === 0) {
    return { R: 1, half: rest, ball, shrunk, spikes, torn };
  }
  const plump = (r: number): number => Math.sqrt(Math.max(0, 1 - r * r));
  const unit = (r: number): number =>
    osmosis > 0
      ? lerp(rest(r), plump(r), ball)
      : lerp(rest(r), PLUMP * plump(r), 0.8 * shrunk);
  const was = measured(rest);
  const is = measured(unit);
  const R =
    osmosis > 0
      ? Math.sqrt(was.area / is.area)
      : libm.pow((was.volume * lerp(1, SHRUNK, shrunk)) / is.volume, 1 / 3);
  return { R, half: (r) => R * unit(r), ball, shrunk, spikes, torn };
}

// ----- A plant cell --------------------------------------------------------------------------

/** How far it is from the middle to a loop, along a ray. */
function reach(loop: readonly Vec[], [x, y]: Vec): number {
  const d = Math.hypot(x, y) || 1;
  const [ux, uy] = [x / d, y / d];
  let best = 0;
  for (let i = 0; i < loop.length; i++) {
    const [ax, ay] = loop[i]!;
    const [bx, by] = loop[(i + 1) % loop.length]!;
    const ca = ux * ay - uy * ax;
    const cb = ux * by - uy * bx;
    if (ca <= 0 && cb > 0) {
      const t = ca / (ca - cb);
      best = Math.max(
        best,
        (ax + (bx - ax) * t) * ux + (ay + (by - ay) * t) * uy,
      );
    }
  }
  return best;
}

export interface DrawnIn {
  /** Where its membrane lies. */
  readonly loop: Vec[];
  readonly layout: Layout;
}

/**
 * A walled cell's living part as it loses water: its membrane leaves the
 * wall at the corners first and then all round, and what it holds comes
 * in with it, each organelle as far under the membrane as it was. What
 * is lost is the vacuole's.
 */
export function drawnIn(
  osmosis: number,
  wall: readonly Vec[],
  width: number,
  L: Layout,
): DrawnIn {
  if (osmosis === 0) {
    return { loop: [...wall], layout: L };
  }
  const limp = ramp(-osmosis, 0, 1);
  const away = ramp(-osmosis, 1, 2);
  const round = (c: number, s: number, n: number): number =>
    libm.pow(libm.pow(Math.abs(c), n) + libm.pow(Math.abs(s), n), -1 / n);
  const loop = wall.map(([x, y]): Vec => {
    const d = Math.hypot(x, y / width);
    const [c, s] = [x / d, y / width / d];
    const box = round(c, s, 7);
    const a = libm.atan2(s, c);
    const k = lerp(
      lerp(1, (0.992 * round(c, s, 3.6)) / box, limp),
      ((0.85 * round(c, s, 2.6)) / box) * (1 + 0.016 * libm.sin(3 * a + 1)),
      away,
    );
    return [x * k, y * k];
  });
  /** The same depth under the membrane, less and less of it farther in. */
  const inward = (p: Vec): Vec => {
    const d = Math.hypot(p[0], p[1]);
    if (d < 1e-6) {
      return p;
    }
    const was = reach(wall, p);
    const is = reach(loop, p);
    const f = Math.min(1, d / was);
    const now = d - (was - is) * libm.sin((f * Math.PI) / 2);
    return [(p[0] * now) / d, (p[1] * now) / d];
  };
  /** A round thing kept as clear of the membrane as it was. */
  const clear = (p: Vec, r: number): Vec => {
    const was = Math.min(r + 0.03, distanceTo(wall, p));
    let q = inward(p);
    for (let i = 0; i < 60; i++) {
      if (inside(loop, q) && distanceTo(loop, q) >= was) {
        break;
      }
      q = [q[0] * 0.985, q[1] * 0.985];
    }
    return q;
  };
  const { at: home, r } = L.nucleus;
  const nucleus = r > 0 ? clear(home, r) : home;
  const by: Vec = [nucleus[0] - home[0], nucleus[1] - home[1]];
  // What is at the nucleus goes with it, so its ER stays joined to it.
  const moved = (p: Vec): Vec => {
    const q = inward(p);
    const near = r > 0 ? 1 - ramp(dist(p, home), r * 1.1, r * 2.4) : 0;
    return [lerp(q[0], p[0] + by[0], near), lerp(q[1], p[1] + by[1], near)];
  };
  const line = (l: readonly Vec[]): Vec[] => l.map(moved);
  const places = (all: readonly Place[], thick: number): Place[] =>
    all.map((p) => {
      const at = clear(p.at, p.size * thick);
      // It turns as the membrane over it turns.
      const along: Vec = [libm.cos(p.turn) * 0.05, libm.sin(p.turn) * 0.05];
      const [a, z] = [-1, 1].map((k) =>
        inward([p.at[0] + along[0] * k, p.at[1] + along[1] * k]),
      );
      const turn = libm.atan2(z![1] - a![1], z![0] - a![0]);
      const full = Math.PI * 2;
      const way = (turn - p.turn) / full;
      return { ...p, at, turn: p.turn + (way - Math.round(way)) * full };
    });
  return {
    loop,
    layout: {
      ...L,
      nucleus: { at: nucleus, r },
      nucleolus: {
        ...L.nucleolus,
        at: [L.nucleolus.at[0] + by[0], L.nucleolus.at[1] + by[1]],
      },
      roughER: L.roughER.map(line),
      smoothER: L.smoothER.map(line),
      golgi: places(L.golgi, 0.3),
      mitochondria: places(L.mitochondria, 0.23),
      chloroplasts: places(L.chloroplasts, 0.22),
      peroxisomes: places(L.peroxisomes, 0.5),
      vesicles: places(L.vesicles, 0.5),
      ribosomes: places(L.ribosomes, 0.5),
      vacuole:
        L.vacuole === undefined
          ? undefined
          : eased(line(L.vacuole), Math.max(limp, away)),
    },
  };
}

/** A loop with its corners eased, as a sac that isn't full has none. */
function eased(loop: readonly Vec[], far: number): Vec[] {
  const n = loop.length;
  return loop.map(([x, y], i): Vec => {
    let [sx, sy, of] = [0, 0, 0];
    for (let k = -7; k <= 7; k++) {
      const q = loop[(i + k + n) % n]!;
      const w = 8 - Math.abs(k);
      sx += q[0] * w;
      sy += q[1] * w;
      of += w;
    }
    return [lerp(x, sx / of, far), lerp(y, sy / of, far)];
  });
}

/** Whether a point is in the gap between a wall and what is drawn in from it, and how far. */
export const inGap = (
  wall: readonly Vec[],
  loop: readonly Vec[],
  p: Vec,
): number =>
  inside(wall, p) && !inside(loop, p)
    ? Math.min(distanceTo(loop, p), distanceTo(wall, p))
    : 0;
