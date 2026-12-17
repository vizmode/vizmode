/**
 * Sessile: the growth forms of animals that grow fixed to the bottom,
 * shared by Sponge (sponge.ts) and Coral (coral.ts).
 *
 * A sponge and a coral colony share no organ a prop could name: a
 * sponge has no tissues, only cells round a system of canals, and a
 * coral is a sheet of polyps over the skeleton they lay down. What they
 * share is how they grow. Neither moves; each adds to itself where it
 * meets the water, so its shape is a growth form, the same few for
 * both: a cup or tube round an opening, a mound, a crust over rock, a
 * plate, or branches. A species is that form and a few measures.
 *
 * - A body of revolution (`revolved`) is a meridian turned round an
 *   axis, its radius moved by ridges or knobs as the angle round it
 *   goes: a vase, a barrel or a tube, its wall turned over at the lip
 *   and down inside to the floor of its cavity; a mound; a plate on its
 *   stalk.
 * - A crust (`crust`) is a height over the rock it covers, inside an
 *   outline that wanders round it.
 * - Branches (`grow`) are limbs that lengthen at their tips, turn up
 *   toward the light, and fork or put out side branches as they go:
 *   a tree drawn as tubes in space, far limbs before near ones.
 *
 * A surface is drawn as shell.ts draws a shell: sampled once for the
 * camera, its parts that face the viewer outlined, then shaded and lit
 * in steps read off the same samples. A labyrinth (`labyrinth`), the
 * meandering valleys of a brain coral, is a field over the surface: a
 * random field drawn into stripes of one width by filtering it to that
 * width and saturating it, again and again, as such stripes form.
 *
 * Distances here are the drawing's own; each component says what its
 * unit is.
 */

import { INTERIOR, tonesOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import { madeBy, makerOf } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import type { Field, Grid, Look, Sheet } from "./shell.ts";
import { ccwOf, litBy, normalOf, onPage, regions, sampled } from "./shell.ts";
import type { Camera, Drawn, Station, V3 } from "./tube.ts";
import {
  add3,
  cross3,
  depthOf,
  dot3,
  drawOrder,
  drawSegments,
  framed,
  len3,
  norm3,
  project,
  scale3,
  strip,
  sub3,
  tonerOf,
} from "./tube.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;
const TAU = 2 * Math.PI;

// ----- Looking ---------------------------------------------------------------------

/**
 * The look of a camera `elevation` degrees above the ground: x to the
 * right, y away from the viewer, z up, as tube.ts's camera sees.
 */
export function lookFrom(elevation: number): Look {
  const e = elevation * DEG;
  const c = Math.abs(libm.cos(e)) < 1e-12 ? 0 : libm.cos(e);
  return { r: [1, 0, 0], u: [0, libm.sin(e), c], v: [0, -c, libm.sin(e)] };
}

/** tube.ts's camera for the same elevation. */
export function cameraFrom(elevation: number): Camera {
  const e = elevation * DEG;
  return {
    cos: Math.abs(libm.cos(e)) < 1e-12 ? 0 : libm.cos(e),
    sin: libm.sin(e),
  };
}

// ----- Chance, fixed -----------------------------------------------------------------

/** A seeded stream of numbers from 0 to 1: the same seed, the same stream. */
export function seeded(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The nth point of the R2 sequence, which fills a square evenly with no pattern. */
export function r2(n: number): Vec {
  const g = 1.324717957244746;
  return [(0.5 + n / g) % 1, (0.5 + n / (g * g)) % 1];
}

// ----- Bodies of revolution ----------------------------------------------------------

/** A curve (r, z) by a share of its length, 0 to 1. */
export type Meridian = (s: number) => Vec;

/** A curve through points, by the share of its length along it. */
export function meridianThrough(pts: readonly Vec[]): Meridian {
  const at: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    at.push(
      at[i - 1]! +
        Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]),
    );
  }
  const total = at.at(-1)! || 1;
  return (s) => {
    const d = clamp(s) * total;
    let lo = 0;
    let hi = pts.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (at[m]! <= d) {
        lo = m;
      } else {
        hi = m;
      }
    }
    const f = (d - at[lo]!) / (at[hi]! - at[lo]! || 1);
    return [
      lerp(pts[lo]![0], pts[hi]![0], f),
      lerp(pts[lo]![1], pts[hi]![1], f),
    ];
  };
}

/** A frame in space: an origin and three directions, z the axis. */
export interface Frame {
  readonly o: V3;
  readonly x: V3;
  readonly y: V3;
  readonly z: V3;
}

export const UPRIGHT: Frame = {
  o: [0, 0, 0],
  x: [1, 0, 0],
  y: [0, 1, 0],
  z: [0, 0, 1],
};

/** A frame at `o` whose axis is `axis`, its x as near the world's x as the axis lets it be. */
export function frameAlong(o: V3, axis: V3): Frame {
  const z = norm3(axis, [0, 0, 1]);
  const hint: V3 = Math.abs(z[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0];
  const x = norm3(sub3(hint, scale3(z, dot3(hint, z))));
  return { o, x, y: cross3(z, x), z };
}

export const inFrame = (f: Frame, p: V3): V3 =>
  add3(
    f.o,
    add3(add3(scale3(f.x, p[0]), scale3(f.y, p[1])), scale3(f.z, p[2])),
  );

/**
 * A body of revolution: the meridian turned round the frame's axis,
 * `u` the turn (0 to 1, from +x toward +y) and `v` the share along the
 * meridian, its radius times `swell(angle, v)`.
 */
export function revolved(
  f: Frame,
  m: Meridian,
  swell: (a: number, v: number) => number = () => 1,
): Sheet {
  return {
    at: (u, v) => {
      const a = u * TAU;
      const [r0, z] = m(v);
      const r = r0 * swell(a, v);
      return inFrame(f, [r * libm.cos(a), r * libm.sin(a), z]);
    },
  };
}

// ----- A crust ----------------------------------------------------------------------

/**
 * A crust over flat rock: `u` the turn round its middle and `v` out
 * from the middle to its edge, at `reach(angle)`; its thickness falls
 * to nothing at the edge over `edge` of its reach, and `relief(x, y)`
 * adds to it.
 */
export function crust(
  reach: (a: number) => number,
  thick: number,
  edge: number,
  relief: (x: number, y: number) => number = () => 0,
): Sheet {
  return {
    at: (u, v) => {
      const a = u * TAU;
      const R = reach(a);
      const rho = v * R;
      const x = rho * libm.cos(a);
      const y = rho * libm.sin(a);
      // A rounded edge: the thickness rises over the outer share.
      const t = clamp((1 - v) / edge);
      const lift = Math.sqrt(1 - (1 - t) * (1 - t));
      return [x, y, lift * (thick + relief(x, y))];
    },
  };
}

// ----- Drawing a surface ---------------------------------------------------------------

/** How light the samples are under which the shade steps darker. */
export const SHADE_STEPS: readonly number[] = [0.3, 0.16, 0.02, -0.14];
/** How light they are over which the light steps brighter. */
export const LIGHT_STEPS: readonly number[] = [0.62, 0.74, 0.86];

/** What of a surface shows: its outline, its shade and light in steps, and the grid they came from. */
export interface Surface {
  readonly body: Vec[][];
  readonly shade: Vec[][][];
  readonly light: Vec[][][];
  readonly grid: Grid;
}

const SURFACES = new Map<string, Surface>();

/**
 * The surface as the look sees it, `cols` by `rows` samples, its
 * normal turned out by `out` (-1 where the sheet's own normal points in,
 * as on the inside of a cup). Kept by `key`, which names the sheet.
 */
export function seen(
  key: string,
  k: Look,
  sheet: Sheet,
  cols: number,
  rows: number,
  out: 1 | -1 = 1,
  u0 = -0.006,
  u1 = 1.006,
): Surface {
  const id = JSON.stringify([key, k, cols, rows, out, u0, u1]);
  const hit = SURFACES.get(id);
  if (hit !== undefined) {
    return hit;
  }
  const oriented: Sheet = {
    at: sheet.at,
    normal: (u, v) => scale3(normalOf(sheet, u, v), out),
  };
  const grid = sampled(k, oriented, u0, u1, cols, () => [0, 1], rows);
  const R = (f: Field): Vec[][] => regions(grid, f, 0.4);
  const surface: Surface = {
    body: R((i) => grid.toward[i]!),
    shade: SHADE_STEPS.map((t) =>
      R((i) => Math.min(grid.toward[i]!, t - grid.tone[i]!)),
    ),
    light: LIGHT_STEPS.map((t) =>
      R((i) => Math.min(grid.toward[i]!, grid.tone[i]! - t)),
    ),
    grid,
  };
  if (SURFACES.size > 96) {
    SURFACES.clear();
  }
  SURFACES.set(id, surface);
  return surface;
}

const KEPT = new Map<string, unknown>();

/**
 * What `make` gives, kept by `key`, which must name everything it reads:
 * a drawing's parts that hold while one prop tweens are made once.
 */
export function kept<T>(key: string, make: () => T): T {
  if (KEPT.has(key)) {
    return KEPT.get(key) as T;
  }
  const made = make();
  if (KEPT.size > 64) {
    KEPT.clear();
  }
  KEPT.set(key, made);
  return made;
}

/** The pieces of a surface's front where `f` is positive, as `seen` sampled it. */
export function where(s: Surface, f: Field): Vec[][] {
  return regions(
    s.grid,
    (i, u, v) => Math.min(s.grid.toward[i]!, f(i, u, v)),
    0.4,
  );
}

/** The part of a surface's front where `f` is positive, shaded and lit as the whole is. */
export function masked(
  s: Surface,
  f: Field,
): Pick<Surface, "body" | "shade" | "light"> {
  const tone = s.grid.tone;
  return {
    body: where(s, f),
    shade: SHADE_STEPS.map((t) =>
      where(s, (i, u, v) => Math.min(t - tone[i]!, f(i, u, v))),
    ),
    light: LIGHT_STEPS.map((t) =>
      where(s, (i, u, v) => Math.min(tone[i]! - t, f(i, u, v))),
    ),
  };
}

// ----- Contours ------------------------------------------------------------------------

/**
 * Where a field over a grid is positive, as closed outlines in the
 * grid's own coordinates (column, row): marching squares, each cell's
 * pieces joined into loops, closed along the grid's edge. With `wrap`
 * the columns go round, the last meeting the first, as round a body of
 * revolution, so nothing closes along that seam. An outline runs
 * counterclockwise round what is inside it and a hole clockwise, so
 * they fill by the nonzero rule as they are.
 */
export function contourLoops(
  cols: number,
  rows: number,
  value: (i: number, j: number) => number,
  wrap = false,
): Vec[][] {
  const round = (i: number): number => ((i % cols) + cols) % cols;
  // Past the grid's edge the field is outside, which closes every loop there.
  const at = (i: number, j: number): number =>
    j < 0 || j > rows
      ? -1
      : wrap
        ? value(round(i), j)
        : i < 0 || i > cols
          ? -1
          : value(i, j);
  const pos = (i: number, j: number): Vec => [
    wrap ? i : clamp(i, 0, cols),
    clamp(j, 0, rows),
  ];
  // Edges by number: a cell's bottom, right, top and left, counterclockwise.
  const stride = cols + 3;
  const column = (i: number): number => (wrap ? round(i) : i) + 1;
  const horizontal = (i: number, j: number): number =>
    2 * ((j + 1) * stride + column(i));
  const vertical = (i: number, j: number): number =>
    2 * ((j + 1) * stride + column(i)) + 1;
  const crossing = new Map<number, Vec>();
  const next = new Map<number, number>();
  const [i0, i1] = wrap ? [0, cols - 1] : [-1, cols];
  // The field at each corner, asked once, not once for each of the four
  // cells that meet there.
  const across = i1 - i0 + 2;
  const field = new Float64Array(across * (rows + 3));
  for (let j = -1; j <= rows + 1; j++) {
    for (let i = i0; i <= i1 + 1; i++) {
      field[(j + 1) * across + i - i0] = at(i, j);
    }
  }
  for (let j = -1; j <= rows; j++) {
    for (let i = i0; i <= i1; i++) {
      const o = (j + 1) * across + i - i0;
      const c0 = field[o]!;
      const c1 = field[o + 1]!;
      const c2 = field[o + across + 1]!;
      const c3 = field[o + across]!;
      if (
        (c0 <= 0 && c1 <= 0 && c2 <= 0 && c3 <= 0) ||
        (c0 > 0 && c1 > 0 && c2 > 0 && c3 > 0)
      ) {
        continue;
      }
      const corner = [c0, c1, c2, c3];
      const p = [pos(i, j), pos(i + 1, j), pos(i + 1, j + 1), pos(i, j + 1)];
      const edges = [
        horizontal(i, j),
        vertical(i + 1, j),
        horizontal(i, j + 1),
        vertical(i, j),
      ];
      // Round the cell, where the inside is left and where it is entered.
      const exits: number[] = [];
      const enters: number[] = [];
      for (let k = 0; k < 4; k++) {
        const a = corner[k]!;
        const b = corner[(k + 1) % 4]!;
        if (a > 0 === b > 0) {
          continue;
        }
        const t = a / (a - b);
        const q0 = p[k]!;
        const q1 = p[(k + 1) % 4]!;
        if (!crossing.has(edges[k]!)) {
          crossing.set(edges[k]!, [
            lerp(q0[0], q1[0], t),
            lerp(q0[1], q1[1], t),
          ]);
        }
        (a > 0 ? exits : enters).push(k);
      }
      // Each exit runs to an entry: the next one round where the middle
      // is inside, so a saddle joins its two corners through it.
      const joined = corner.reduce((sum, v) => sum + v, 0) > 0;
      for (const k of exits) {
        const turn = [1, 2, 3].map((d) =>
          joined ? (k + d) % 4 : (k + 4 - d) % 4,
        );
        const to = turn.find((e) => enters.includes(e))!;
        next.set(edges[k]!, edges[to]!);
      }
    }
  }
  const loops: Vec[][] = [];
  const done = new Set<number>();
  for (const first of next.keys()) {
    if (done.has(first)) {
      continue;
    }
    const loop: Vec[] = [];
    let e: number | undefined = first;
    while (e !== undefined && !done.has(e)) {
      done.add(e);
      const q = crossing.get(e)!;
      const last = loop.at(-1);
      if (
        last === undefined ||
        Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-9
      ) {
        loop.push(q);
      }
      e = next.get(e);
    }
    if (loop.length >= 3) {
      loops.push(loop);
    }
  }
  return loops;
}

/**
 * A body of revolution's surface sampled once for a look: `cols`
 * columns round it, u from 0 up to 1 and on round, and `rows + 1` rows
 * down it, v from 0 to 1; at each, where it is, how squarely it faces
 * the viewer and how it is lit.
 */
export interface SheetSamples {
  readonly k: Look;
  readonly sheet: Sheet;
  readonly cols: number;
  readonly rows: number;
  readonly toward: Float64Array;
  readonly tone: Float64Array;
}

export function sampledSheet(
  k: Look,
  sheet: Sheet,
  cols: number,
  rows: number,
): SheetSamples {
  const n = cols * (rows + 1);
  const toward = new Float64Array(n);
  const tone = new Float64Array(n);
  // Normals across a sample's width, so a meridian drawn in straight
  // pieces lights smoothly.
  const step = 0.75 / Math.min(cols, rows);
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i < cols; i++) {
      const v = clamp(j / rows, step, 1 - step);
      const nn = normalOf(sheet, i / cols, v, step);
      toward[j * cols + i] = dot3(nn, k.v);
      tone[j * cols + i] = litBy(k, nn);
    }
  }
  return { k, sheet, cols, rows, toward, tone };
}

/**
 * The pieces of a sampled body's front where `f` is positive, `f` read
 * at each sample by its index, u and v: outlines on the page, traced
 * over the surface and laid on the page through it, so they have no
 * seam round the body and follow its curve between samples.
 */
export function frontWhere(
  s: SheetSamples,
  f: (i: number, u: number, v: number) => number = () => 1,
  least = 0,
): Vec[][] {
  const { cols, rows, k, sheet } = s;
  const loops = contourLoops(
    cols,
    rows,
    (i, j) => {
      const at = j * cols + i;
      return Math.min(s.toward[at]!, f(at, i / cols, j / rows));
    },
    true,
  );
  // u grows to the right on the front and v downward, which turns an
  // outline round: turned back, each runs as it did. Specks under
  // `least` samples in area are the field's noise, not its pattern.
  return loops
    .filter((l) => least === 0 || Math.abs(areaOf(l)) >= least)
    .map((l) =>
      l.map(([i, j]) => onPage(k, sheet.at(i / cols, j / rows))).toReversed(),
    );
}

/** A loop's area, positive counterclockwise. */
function areaOf(l: readonly Vec[]): number {
  let a = 0;
  for (let i = 0; i < l.length; i++) {
    const p = l[i]!;
    const q = l[(i + 1) % l.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** A sampled body's front, and its shade and light in steps, as `shadedEls` draws them. */
export function frontOf(
  s: SheetSamples,
): Pick<Surface, "body" | "shade" | "light"> {
  return {
    body: frontWhere(s),
    shade: SHADE_STEPS.map((t) => frontWhere(s, (i) => t - s.tone[i]!)),
    light: LIGHT_STEPS.map((t) => frontWhere(s, (i) => s.tone[i]! - t)),
  };
}

// ----- A small disc on a surface -----------------------------------------------------

/**
 * A small round thing lying on a surface at `p` with normal `n`, `r` in
 * radius, as the look sees it: an ellipse narrowed as it turns away, or
 * null when it faces away. `facing` is how squarely it faces the viewer.
 */
export function discOn(
  k: Look,
  p: V3,
  n: V3,
  r: number,
  steps = 8,
): { readonly pts: Vec[]; readonly facing: number } | null {
  const facing = dot3(n, k.v);
  if (facing <= 0.05) {
    return null;
  }
  const a = norm3(cross3(n, Math.abs(n[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
  const b = cross3(n, a);
  const pts = Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * TAU;
    return onPage(
      k,
      add3(p, add3(scale3(a, r * libm.cos(t)), scale3(b, r * libm.sin(t)))),
    );
  });
  return { pts: ccwOf(pts), facing };
}

// ----- Branches ----------------------------------------------------------------------

/** One limb of a branching body: its centerline from its base, and its radius along it. */
export interface Limb {
  readonly pts: readonly V3[];
  readonly r: readonly number[];
  /** The limb it grew from, or -1 for one from the base. */
  readonly parent: number;
  /** How many forks lie between it and the base. */
  readonly order: number;
}

/** How a branching body grows. */
export interface TreeRule {
  readonly seed: number;
  /** Limbs from the base. */
  readonly trunks: number;
  /** How far the trunks lean from upright, degrees. */
  readonly lean: number;
  /** How far apart their roots are, as a share of the body's height. */
  readonly root: number;
  /** A limb's radius, over the body's height, at its base and at its tip. */
  readonly radius: number;
  readonly tip: number;
  /** How far a limb grows between forks, over the height, on average. */
  readonly internode: number;
  /** The angle a new limb leaves at, degrees. */
  readonly fork: number;
  /** "lateral": a side branch, the leader going on; "dichotomous": both turn apart. */
  readonly forking: "lateral" | "dichotomous";
  /** How many forks deep. */
  readonly depth: number;
  /** How strongly a limb turns up as it grows, per unit of height. */
  readonly upturn: number;
  /** How far a limb wanders, degrees per step. */
  readonly wander: number;
  /** 0: branches spread all round; 1: all in the plane facing the viewer, as a fan. */
  readonly flat: number;
  /** How far each limb grows past its last fork, over its internode. */
  readonly reach: number;
}

/**
 * A branching body grown by its rule, its height 1, its base at the
 * origin. Deterministic: one rule, one tree.
 */
export function grow(rule: TreeRule): Limb[] {
  const rnd = seeded(rule.seed);
  const limbs: Limb[] = [];
  const step = rule.radius * 1.2;
  // A direction leaned `by` degrees from `d`, toward the angle `az` round it.
  const leaned = (d: V3, by: number, az: number): V3 => {
    const f = frameAlong([0, 0, 0], d);
    const a = by * DEG;
    const b = az * DEG;
    return norm3(
      add3(
        scale3(d, libm.cos(a)),
        add3(
          scale3(f.x, libm.sin(a) * libm.cos(b)),
          scale3(f.y, libm.sin(a) * libm.sin(b)),
        ),
      ),
    );
  };
  // A fan keeps to the plane facing the viewer, y = 0.
  const flatten = (d: V3): V3 =>
    norm3([d[0], d[1] * (1 - rule.flat), d[2]], [0, 0, 1]);
  const azimuth = (): number =>
    rule.flat > 0.5 ? (rnd() < 0.5 ? 0 : 180) : rnd() * 360;
  type Bud = { p: V3; d: V3; r: number; order: number; parent: number };
  const buds: Bud[] = [];
  for (let i = 0; i < rule.trunks; i++) {
    const a =
      rule.flat > 0.5
        ? (i / Math.max(1, rule.trunks - 1) - 0.5) * 2
        : (i / rule.trunks) * 360 + rnd() * 40;
    const at: V3 =
      rule.flat > 0.5
        ? [a * rule.root, 0, 0]
        : [
            rule.root * libm.cos(a * DEG) * (0.4 + 0.6 * rnd()),
            rule.root * libm.sin(a * DEG) * (0.4 + 0.6 * rnd()),
            0,
          ];
    const d =
      rule.flat > 0.5
        ? flatten(leaned([0, 0, 1], rule.lean * a, 0))
        : leaned([0, 0, 1], rule.lean * (0.5 + 0.5 * rnd()), a);
    buds.push({ p: at, d, r: rule.radius, order: 0, parent: -1 });
  }
  while (buds.length > 0 && limbs.length < 400) {
    const bud = buds.shift()!;
    const pts: V3[] = [bud.p];
    let p = bud.p;
    let d = bud.d;
    let since = 0;
    let next = rule.internode * (0.7 + 0.6 * rnd());
    const last = bud.order >= rule.depth;
    const length = last
      ? rule.internode * rule.reach * (0.7 + 0.6 * rnd())
      : Infinity;
    let grown = 0;
    let order = bud.order;
    const index = limbs.length;
    while (grown < length && grown < 3) {
      // Turn up toward the light, and wander.
      const up = rule.upturn * step;
      d = norm3(add3(d, [0, 0, up]));
      d = leaned(d, rule.wander * (rnd() - 0.5), azimuth());
      if (rule.flat > 0) {
        d = flatten(d);
      }
      p = add3(p, scale3(d, step));
      // Nothing grows down into the rock.
      if (p[2] < rule.radius) {
        p = [p[0], p[1], rule.radius];
      }
      pts.push(p);
      grown += step;
      since += step;
      if (!last && since >= next && order < rule.depth) {
        since = 0;
        next = rule.internode * (0.7 + 0.6 * rnd());
        order += 1;
        const az = azimuth();
        if (rule.forking === "lateral") {
          buds.push({
            p,
            d: flatten(leaned(d, rule.fork * (0.8 + 0.4 * rnd()), az)),
            r: bud.r,
            order,
            parent: index,
          });
          d = leaned(d, rule.fork * 0.15, az + 180);
        } else {
          buds.push({
            p,
            d: flatten(leaned(d, rule.fork / 2, az)),
            r: bud.r,
            order,
            parent: index,
          });
          d = flatten(leaned(d, rule.fork / 2, az + 180));
        }
        if (order >= rule.depth) {
          // The leader's last stretch.
          const rest = rule.internode * rule.reach * (0.7 + 0.6 * rnd());
          let g = 0;
          while (g < rest) {
            d = norm3(add3(d, [0, 0, rule.upturn * step]));
            d = leaned(d, rule.wander * (rnd() - 0.5), azimuth());
            if (rule.flat > 0) {
              d = flatten(d);
            }
            p = add3(p, scale3(d, step));
            pts.push(p);
            g += step;
          }
          break;
        }
      }
    }
    const n = pts.length;
    limbs.push({
      pts,
      r: pts.map((_, i) =>
        lerp(bud.r, rule.radius * rule.tip, n < 2 ? 0 : i / (n - 1)),
      ),
      parent: bud.parent,
      order: bud.order,
    });
  }
  // Fit the whole to a height of 1, standing on the ground.
  let top = 0;
  for (const l of limbs) {
    for (const q of l.pts) {
      top = Math.max(top, q[2]);
    }
  }
  const k = 1 / (top || 1);
  return limbs.map((l) => ({
    ...l,
    pts: l.pts.map((q) => scale3(q, k)),
    r: l.r.map((x) => x * k),
  }));
}

/** A limb's points evenly spaced, about `step` apart, rounded off at its tip. */
export function resampled(l: Limb, step: number): Limb {
  const pts: V3[] = [];
  const r: number[] = [];
  let total = 0;
  const at: number[] = [0];
  for (let i = 1; i < l.pts.length; i++) {
    total += len3(sub3(l.pts[i]!, l.pts[i - 1]!));
    at.push(total);
  }
  const n = Math.max(1, Math.round(total / step));
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const d = (i / n) * total;
    while (j < at.length - 2 && at[j + 1]! < d) {
      j++;
    }
    const f = (d - at[j]!) / (at[j + 1]! - at[j]! || 1);
    pts.push([
      lerp(l.pts[j]![0], l.pts[j + 1]![0], f),
      lerp(l.pts[j]![1], l.pts[j + 1]![1], f),
      lerp(l.pts[j]![2], l.pts[j + 1]![2], f),
    ]);
    r.push(lerp(l.r[j]!, l.r[j + 1]!, f));
  }
  return { ...l, pts, r };
}

// ----- A labyrinth ---------------------------------------------------------------------

/** The side of the labyrinth's square, in samples. */
const N = 256;
/** Its stripes' wavelength, a valley and a ridge, in samples. */
export const LABYRINTH_WAVE = 9;

/**
 * The radix-2 transform's tables for `n` points one way, made once for
 * every row and column: the pairs the bit reversal swaps, and each
 * stage's twiddles in the order its butterflies take them. A stage's
 * twiddles are stepped by a recurrence from 1, the same numbers a
 * block's own loop would step through, so the pattern a seed grows is
 * the same to the last bit however the work is ordered.
 */
interface FftPlan {
  readonly swaps: Uint32Array;
  readonly wr: Float64Array;
  readonly wi: Float64Array;
}

const FFT_PLANS = new Map<string, FftPlan>();

function fftPlan(n: number, inverse: boolean): FftPlan {
  const key = `${n} ${inverse}`;
  const hit = FFT_PLANS.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const swaps: number[] = [];
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      swaps.push(i, j);
    }
  }
  const wr = new Float64Array(n - 1);
  const wi = new Float64Array(n - 1);
  let o = 0;
  for (let len = 2; len <= n; len <<= 1) {
    const a = ((inverse ? 2 : -2) * Math.PI) / len;
    const sr = libm.cos(a);
    const si = libm.sin(a);
    let cr = 1;
    let ci = 0;
    for (let k = 0; k < len / 2; k++) {
      wr[o + k] = cr;
      wi[o + k] = ci;
      const t = cr * sr - ci * si;
      ci = cr * si + ci * sr;
      cr = t;
    }
    o += len / 2;
  }
  const plan = { swaps: Uint32Array.from(swaps), wr, wi };
  FFT_PLANS.set(key, plan);
  return plan;
}

/**
 * The transform of the `n` rows of an `n` by `n` grid in place, then of
 * its columns: the same butterflies on every number of each, in the
 * same order, so each comes out as it would transformed alone, to the
 * last bit. A row is worked where it lies, and the columns a whole row
 * at a time, so no column is copied out of the grid and back.
 */
function fft2(
  re: Float64Array,
  im: Float64Array,
  n: number,
  inverse: boolean,
): void {
  const { swaps, wr, wi } = fftPlan(n, inverse);
  // An inverse transform divides by n, each row's and each column's.
  const divided = (): void => {
    if (inverse) {
      for (let i = 0; i < n * n; i++) {
        re[i] = re[i]! / n;
        im[i] = im[i]! / n;
      }
    }
  };
  for (let row = 0; row < n * n; row += n) {
    for (let s = 0; s < swaps.length; s += 2) {
      swap(re, im, row + swaps[s]!, row + swaps[s + 1]!);
    }
    for (let len = 2, o = 0; len <= n; o += len / 2, len <<= 1) {
      const half = len / 2;
      for (let i = row; i < row + n; i += len) {
        for (let k = 0; k < half; k++) {
          butterfly(re, im, i + k, i + k + half, wr[o + k]!, wi[o + k]!);
        }
      }
    }
  }
  divided();
  for (let s = 0; s < swaps.length; s += 2) {
    const a = swaps[s]! * n;
    const b = swaps[s + 1]! * n;
    for (let x = 0; x < n; x++) {
      swap(re, im, a + x, b + x);
    }
  }
  for (let len = 2, o = 0; len <= n; o += len / 2, len <<= 1) {
    const half = len / 2;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const cr = wr[o + k]!;
        const ci = wi[o + k]!;
        const a = (i + k) * n;
        const b = a + half * n;
        for (let x = 0; x < n; x++) {
          butterfly(re, im, a + x, b + x, cr, ci);
        }
      }
    }
  }
  divided();
}

function swap(re: Float64Array, im: Float64Array, i: number, j: number): void {
  const r = re[i]!;
  re[i] = re[j]!;
  re[j] = r;
  const m = im[i]!;
  im[i] = im[j]!;
  im[j] = m;
}

function butterfly(
  re: Float64Array,
  im: Float64Array,
  a: number,
  b: number,
  cr: number,
  ci: number,
): void {
  const xr = re[b]! * cr - im[b]! * ci;
  const xi = re[b]! * ci + im[b]! * cr;
  re[b] = re[a]! - xr;
  im[b] = im[a]! - xi;
  re[a] = re[a]! + xr;
  im[a] = im[a]! + xi;
}

/** A filter's gain at each frequency, from `gain(k)`, k in cycles across the square. */
function gains(gain: (k: number) => number): Float64Array {
  const g = new Float64Array(N * N);
  for (let y = 0; y < N; y++) {
    const ky = y <= N / 2 ? y : y - N;
    for (let x = 0; x < N; x++) {
      const kx = x <= N / 2 ? x : x - N;
      g[y * N + x] = gain(Math.hypot(kx, ky));
    }
  }
  return g;
}

/** The field filtered in its frequencies by their gains. */
function filtered(f: Float64Array, gain: Float64Array): Float64Array {
  const re = Float64Array.from(f);
  const im = new Float64Array(N * N);
  fft2(re, im, N, false);
  for (let i = 0; i < N * N; i++) {
    re[i] = re[i]! * gain[i]!;
    im[i] = im[i]! * gain[i]!;
  }
  fft2(re, im, N, true);
  return re;
}

/** A labyrinth: its value at a point in wavelengths, and its ridges' middle there. */
export interface Labyrinth {
  /** -1 in a valley to 1 on a ridge, crossing 0 at their edge. */
  readonly at: (x: number, y: number) => number;
  /** Near 1 along the middle of a ridge, near -1 along the middle of a valley. */
  readonly middle: (x: number, y: number) => number;
}

const LABYRINTHS = new Map<number, Labyrinth>();

/**
 * Stripes of one width that meander and branch as a brain coral's
 * valleys and ridges do, and as patterns that form by a short-range
 * push and a long-range pull do (Swift and Hohenberg 1977): noise
 * filtered to one wavelength, then saturated and filtered again, until
 * the stripes are as wide as each other. Read in wavelengths; it repeats
 * every N / LABYRINTH_WAVE of them.
 */
export function labyrinth(seed: number): Labyrinth {
  const hit = LABYRINTHS.get(seed);
  if (hit !== undefined) {
    return hit;
  }
  const rnd = seeded(seed);
  let f: Float64Array = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) {
    f[i] = rnd() - 0.5;
  }
  const k0 = N / LABYRINTH_WAVE;
  const band = gains((k) => libm.exp(-libm.pow((k - k0) / (0.22 * k0), 2)));
  for (let it = 0; it < 18; it++) {
    f = filtered(f, band);
    let m = 0;
    for (let i = 0; i < N * N; i++) {
      m = Math.max(m, Math.abs(f[i]!));
    }
    for (let i = 0; i < N * N; i++) {
      f[i] = libm.tanh((5 * f[i]!) / (m || 1));
    }
  }
  // The stripes' middles: the field blurred over a quarter wave.
  const sigma = k0 * 1.7;
  const mid = filtered(
    f,
    gains((k) => libm.exp(-(k * k) / (2 * sigma * sigma))),
  );
  let m = 0;
  for (let i = 0; i < N * N; i++) {
    m = Math.max(m, Math.abs(mid[i]!));
  }
  const read =
    (g: Float64Array, scale: number) =>
    (x: number, y: number): number => {
      const gx = (((x * LABYRINTH_WAVE) % N) + N) % N;
      const gy = (((y * LABYRINTH_WAVE) % N) + N) % N;
      const i = Math.floor(gx);
      const j = Math.floor(gy);
      const fx = gx - i;
      const fy = gy - j;
      const v = (a: number, b: number): number =>
        g[((b + N) % N) * N + ((a + N) % N)]!;
      return (
        lerp(
          lerp(v(i, j), v(i + 1, j), fx),
          lerp(v(i, j + 1), v(i + 1, j + 1), fx),
          fy,
        ) * scale
      );
    };
  const out: Labyrinth = { at: read(f, 1), middle: read(mid, 1 / (m || 1)) };
  if (LABYRINTHS.size > 8) {
    LABYRINTHS.clear();
  }
  LABYRINTHS.set(seed, out);
  return out;
}

// ----- Water moving -------------------------------------------------------------------

/**
 * Where specks carried along a path are at `phase` of a count. They
 * leave its start one every `gap` of time and each moves at the path's
 * speed where it is (`speeds`, one to a point, 1 where not given), so
 * they crowd where the water is slow and spread where it is fast, as
 * dye let in at even times does. Each count moves them on a gap, so at
 * every whole count they stand where they began. `s` is how far along
 * the path each is, 0 to 1.
 */
export function specksAlong(
  pts: readonly Vec[],
  gap: number,
  phase: number,
  speeds?: readonly number[],
): { readonly p: Vec; readonly s: number }[] {
  // The time to reach each point.
  const time: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(
      pts[i]![0] - pts[i - 1]![0],
      pts[i]![1] - pts[i - 1]![1],
    );
    const v = ((speeds?.[i] ?? 1) + (speeds?.[i - 1] ?? 1)) / 2;
    time.push(time[i - 1]! + d / Math.max(1e-6, v));
  }
  const total = time.at(-1)!;
  if (!(total > 0) || !(gap > 0)) {
    return [];
  }
  const out: { p: Vec; s: number }[] = [];
  const shift = ((phase % 1) + 1) % 1;
  let j = 0;
  for (let t = shift * gap; t <= total; t += gap) {
    while (j < time.length - 2 && time[j + 1]! < t) {
      j++;
    }
    const f = (t - time[j]!) / (time[j + 1]! - time[j]! || 1);
    out.push({
      p: [
        lerp(pts[j]![0], pts[j + 1]![0], f),
        lerp(pts[j]![1], pts[j + 1]![1], f),
      ],
      s: (j + f) / (pts.length - 1),
    });
  }
  return out;
}

/** Every point a list of outlines holds. */
export const pointsOf = (outlines: readonly (readonly Vec[])[]): Vec[] =>
  outlines.flatMap((o) => [...o]);

// ----- Shared drawing -----------------------------------------------------------------

/** Outlines as one path, each counterclockwise, so they fill as their union. */
export const outlines = (ps: readonly (readonly Vec[])[]): P.Path =>
  ps.flatMap((p) => P.polyline(ccwOf([...p]), true));

const OUTLINED = new WeakMap<readonly (readonly Vec[])[], P.Path>();

/**
 * `outlines(ps)`, the same path while the same list is given: a drawing
 * whose shapes are kept (`kept`) and that is drawn again only in other
 * paints, as a coral bleaching is, builds its paths once (#240). The
 * list must not change once given.
 */
export function outlinesOf(ps: readonly (readonly Vec[])[]): P.Path {
  let o = OUTLINED.get(ps);
  if (o === undefined) {
    o = outlines(ps);
    OUTLINED.set(ps, o);
  }
  return o;
}

/**
 * A polygon cut to a box, by Sutherland-Hodgman: what of it lies inside,
 * its edges along the box's where it was cut.
 */
export function clipToBox(
  points: readonly Vec[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Vec[] {
  const at = (a: Vec, b: Vec, axis: 0 | 1, v: number): Vec => {
    const t = (v - a[axis]) / (b[axis] - a[axis]);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const edges: [(p: Vec) => boolean, 0 | 1, number][] = [
    [(p) => p[0] >= x0, 0, x0],
    [(p) => p[0] <= x1, 0, x1],
    [(p) => p[1] >= y0, 1, y0],
    [(p) => p[1] <= y1, 1, y1],
  ];
  let out: Vec[] = [...points];
  for (const [inside, axis, v] of edges) {
    const input = out;
    out = [];
    input.forEach((p, i) => {
      const q = input[(i + 1) % input.length]!;
      if (inside(q)) {
        if (!inside(p)) {
          out.push(at(p, q, axis, v));
        }
        out.push(q);
      } else if (inside(p)) {
        out.push(at(p, q, axis, v));
      }
    });
    if (out.length === 0) {
      break;
    }
  }
  return out;
}

/**
 * Outlines cut to a box, for a drawing framed by one: what lies outside
 * is not drawn at all, so nothing points there.
 */
export const outlinesWithin =
  (x0: number, y0: number, x1: number, y1: number) =>
  (ps: readonly (readonly Vec[])[]): P.Path =>
    outlines(
      ps.map((p) => clipToBox(p, x0, y0, x1, y1)).filter((p) => p.length >= 3),
    );

/** A ring of points round `c`. */
export const ringAt = (c: Vec, r: number, n = 10): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    c[0] + r * libm.cos((i / n) * TAU),
    c[1] + r * libm.sin((i / n) * TAU),
  ]);

/** A band `half(t)` wide either side of a line, t from 0 at its start to 1 at its end. */
export function bandAlong(
  line: readonly Vec[],
  half: (t: number) => number,
): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = line.length - 1;
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    const h = half(n === 0 ? 0 : i / n);
    left.push([line[i]![0] + nx * h, line[i]![1] + ny * h]);
    right.push([line[i]![0] - nx * h, line[i]![1] - ny * h]);
  }
  return [...left, ...right.toReversed()];
}

/** Where light comes from on the page, as shell.ts lights a shell. */
const LIGHT_PAGE: V3 = norm3([-0.45, 0.62, 0.64]);

/** The light's direction in the world, for a look. */
export const lightIn = (k: Look): V3 =>
  norm3(
    add3(
      add3(scale3(k.r, LIGHT_PAGE[0]), scale3(k.u, LIGHT_PAGE[1])),
      scale3(k.v, LIGHT_PAGE[2]),
    ),
  );

/** A surface's shade and light in steps, over whatever is drawn on it. */
export function toneEls(
  s: Pick<Surface, "shade" | "light">,
  color: string,
  at?: (p: Vec) => Vec,
): Element[] {
  const t = tonesOf(color);
  const outlined = (ps: Vec[][]): P.Path =>
    at === undefined ? outlinesOf(ps) : outlines(ps.map((p) => p.map(at)));
  const els: Element[] = [];
  s.shade.forEach((step, i) => {
    if (step.length > 0) {
      els.push(
        path(outlined(step), {
          key: `shade${i}`,
          fill: t.shade,
          stroke: null,
          opacity: 0.3,
        }),
      );
    }
  });
  s.light.forEach((step, i) => {
    if (step.length > 0) {
      els.push(
        path(outlined(step), {
          key: `light${i}`,
          fill: t.lit,
          stroke: null,
          opacity: 0.35,
        }),
      );
    }
  });
  return els;
}

/**
 * A surface's front in one color, shaded and lit in steps, as one
 * group keyed `key`. `line` is an outline's thin line, if one is given.
 */
export function shadedEls(
  key: string,
  s: Pick<Surface, "body" | "shade" | "light">,
  color: string,
  line?: string,
  at?: (p: Vec) => Vec,
): Element[] {
  if (s.body.length === 0) {
    return [];
  }
  const t = tonesOf(color);
  return [
    group({ key }, [
      path(
        at === undefined
          ? outlinesOf(s.body)
          : outlines(s.body.map((p) => p.map(at))),
        {
          key: "skin",
          fill: t.base,
          ...(line === undefined
            ? { stroke: null }
            : { stroke: line, width: 0, pen: INTERIOR }),
        },
      ),
      ...toneEls(s, color, at),
    ]),
  ];
}

/** Limbs drawn as round tubes in space, far before near where they cross. */
export interface LimbDrawing {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly stations: Station[][];
}

/**
 * Limbs as tubes, each its stations from its base (`framed`, its tip
 * rounded), drawn in segments that are ordered far to near where they
 * cross on the page, each lit along its side toward the light and
 * shaded on the other. `skin(limb, j)` is a segment's color; `extra`
 * adds marks on a segment, drawn with it so what lies in front covers
 * them too.
 *
 * Their shapes are kept while the same stations are given
 * (`limbShapes`), so limbs drawn again in other colors, as a coral
 * bleaches, work out only their paints (#240).
 */
export function drawLimbs(
  cam: Camera,
  k: Look,
  stations: readonly Station[][],
  parents: readonly number[],
  part: string | ((limb: number, j: number) => string),
  skin: (limb: number, j: number) => string,
  outline: string | undefined,
  extra: (limb: number, j: number) => Element[] = () => [],
): LimbDrawing {
  const shapes = limbShapes(
    cam,
    k,
    stations,
    parents,
    stations.map((st, limb) =>
      st
        .slice(0, -1)
        .map((_, j) => (typeof part === "string" ? part : part(limb, j))),
    ),
    outline,
  );
  // A segment's paints, by its color and its tone, which the toner
  // takes in 32nds: the same for many segments.
  const toner = tonerOf();
  const toned = new Map<string, Readonly<Record<string, string>>>();
  const els: Element[] = [];
  for (const { limb, j } of shapes.order) {
    const c = skin(limb, j);
    const near = Math.round(clamp(shapes.tones[limb]![j]!, -1, 1) * 32) / 32;
    const at = `${c}\u0000${near}`;
    let paints = toned.get(at);
    if (paints === undefined) {
      const t = tonesOf(c);
      paints = {
        [`${ROLE}skin`]: toner(c, near),
        [`${ROLE}lit`]: toner(t.lit, near),
        [`${ROLE}shade`]: toner(t.shade, near),
      };
      toned.set(at, paints);
    }
    els.push(
      group({ key: `b${limb}s${j}` }, [
        painted(shapes.drawn[limb]![j]!, paints),
        ...extra(limb, j),
      ]),
    );
  }
  return {
    els,
    pts: [...shapes.pts],
    stations: stations.map((s) => [...s]),
  };
}

/** What marks a paint `limbShapes` leaves to be worked out: `${ROLE}skin`, `lit` or `shade`. */
const ROLE = "\u0001";

/** Limbs' shapes, their paints left as roles: each segment drawn, the order they are drawn in, and how far each is toned toward light or shade. */
interface LimbShapes {
  readonly order: readonly { readonly limb: number; readonly j: number }[];
  readonly drawn: readonly (readonly Element[])[];
  readonly tones: readonly (readonly number[])[];
  readonly pts: readonly Vec[];
}

/** Each set of stations' limb shapes, by how they are seen and named. */
const LIMB_SHAPES = new WeakMap<
  readonly (readonly Station[])[],
  Map<string, LimbShapes>
>();

/** `drawLimbs`'s shapes, kept while the same stations are given. */
function limbShapes(
  cam: Camera,
  k: Look,
  stations: readonly Station[][],
  parents: readonly number[],
  parts: readonly (readonly string[])[],
  outline: string | undefined,
): LimbShapes {
  const key = JSON.stringify([cam, k, parents, parts, outline ?? null]);
  let byKey = LIMB_SHAPES.get(stations);
  const hit = byKey?.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const L = lightIn(k);
  const items: Drawn[] = [];
  const all: { limb: number; j: number }[] = [];
  const depths: number[] = [];
  stations.forEach((st) => st.forEach((s) => depths.push(depthOf(cam, s.p))));
  const d0 = Math.min(...depths);
  const d1 = Math.max(...depths);
  const ang = (s: Station): number =>
    libm.atan2(dot3(L, s.l), dot3(L, s.u)) / DEG;
  const styles = stations.map((st, limb) =>
    st.slice(0, -1).map((s0, j) => {
      const s1 = st[j + 1]!;
      const a0 = ang(s0);
      const a1 = a0 + (((ang(s1) - a0 + 540) % 360) - 180);
      const near = ((depthOf(cam, s0.p) - d0) / (d1 - d0 || 1)) * 2 - 1;
      return {
        part: parts[limb]![j]!,
        skin: `${ROLE}skin`,
        tone: 0.35 * near,
        pieces: [
          strip("lit", "lit", `${ROLE}lit`, a0 - 50, a0 + 35, a1 - 50, a1 + 35),
          strip(
            "shade",
            "shade",
            `${ROLE}shade`,
            a0 + 125,
            a0 + 235,
            a1 + 125,
            a1 + 235,
          ),
        ],
      };
    }),
  );
  stations.forEach((st, limb) => {
    for (let j = 0; j + 1 < st.length; j++) {
      const first = j === 0 && parents[limb]! >= 0;
      items.push({
        index: items.length,
        a: project(cam, st[j]!.p),
        b: project(cam, st[j + 1]!.p),
        r: Math.max(st[j]!.rx, st[j]!.ry),
        // A limb leaving another is ordered by where it goes, not by
        // its root inside the other.
        da: depthOf(cam, first ? st[Math.min(st.length - 1, 2)]!.p : st[j]!.p),
        db: depthOf(cam, st[j + 1]!.p),
        at: limb * 10000 + j,
        reach: 1.5,
      });
      all.push({ limb, j });
    }
  });
  const { order } = drawOrder(items);
  // Each paint is left as its role, toned in `drawLimbs`.
  const drawn = stations.map((st, limb) => {
    const by = drawSegments(
      cam,
      st,
      styles[limb]!,
      st.slice(0, -1).map((_, j) => j),
      new Map(),
      (role) => role,
      outline,
    );
    return st.slice(0, -1).map((_, j) => by.get(j)!);
  });
  const pts: Vec[] = [];
  for (const i of order) {
    const { limb, j } = all[i]!;
    for (const s of [stations[limb]![j]!, stations[limb]![j + 1]!]) {
      const c = project(cam, s.p);
      const r = Math.max(s.rx, s.ry);
      pts.push([c[0] - r, c[1] - r], [c[0] + r, c[1] + r]);
    }
  }
  const shapes: LimbShapes = {
    order: order.map((i) => all[i]!),
    drawn,
    tones: styles.map((st) => st.map((s) => s.tone)),
    pts,
  };
  if (byKey === undefined) {
    byKey = new Map();
    LIMB_SHAPES.set(stations, byKey);
  }
  byKey.set(key, shapes);
  return shapes;
}

/** An element with each paint that names a role in `paints` given it, what holds none kept. */
function painted(
  e: Element,
  paints: Readonly<Record<string, string>>,
): Element {
  if (e.kind === "group") {
    let changed = false;
    const children = e.children.map((c) => {
      const p = painted(c, paints);
      changed ||= p !== c;
      return p;
    });
    return changed ? madeBy({ ...e, children }, makerOf(e) ?? "group") : e;
  }
  const fill = "fill" in e ? e.fill : undefined;
  if (typeof fill === "string" && fill.startsWith(ROLE)) {
    return madeBy({ ...e, fill: paints[fill]! }, makerOf(e) ?? e.kind);
  }
  return e;
}

/** A limb's stations, its tip rounded over a half disc; `thin` its width over its depth. */
export function limbStations(l: Limb, thin = 1): Station[] {
  const pts = [...l.pts];
  const r = [...l.r];
  const last = pts.at(-1)!;
  const d = norm3(sub3(last, pts.at(-2) ?? sub3(last, [0, 0, 0.01])));
  const rr = r.at(-1)!;
  for (let i = 1; i <= 4; i++) {
    const t = (i / 4) * (Math.PI / 2);
    pts.push(add3(last, scale3(d, rr * libm.sin(t) * 0.85)));
    r.push(Math.max(rr * 0.08, rr * libm.cos(t)));
  }
  return framed(
    pts,
    r.map((x) => x * thin),
    r,
    0,
  );
}
