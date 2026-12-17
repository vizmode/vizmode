/**
 * Organic drawing: shapes that look grown rather than constructed, and
 * points strewn through an area the way ribosomes fill a cell. Both are
 * seeded, so the same props give the same picture on every host, and a
 * seed is how an author asks for a different but equally good one.
 */

import { component, random, z } from "./component.ts";
import type { PathElement, Placement, Style } from "./element.ts";
import { madeBy } from "./element.ts";
import { RenderError, placement } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { EMPTY_BOX, IDENTITY, isEmpty, union } from "./geometry.ts";
import * as P from "./path.ts";
import type { Region } from "./region.ts";
import { contains, edgeDistance, pathRegion } from "./region.ts";
import * as libm from "./libm.ts";

export interface BlobOptions extends Style, Placement {
  /** Which wobble: each seed gives a different, equally smooth outline. */
  readonly seed?: number;
  /**
   * How far the outline strays from the ellipse, as a fraction of its
   * radius: 0 is the ellipse itself, 0.1 a cell, 0.3 an amoeba.
   */
  readonly wobble?: number;
  /** Points on the outline; more gives finer wobble. */
  readonly points?: number;
}

/**
 * A blob's outline as points: an ellipse of radii `rx` and `ry`, its
 * radius varied by a few low harmonics whose sizes and phases come from
 * the seed. The harmonics' sizes sum to `wobble`, so the outline stays
 * within that fraction of the ellipse and changes smoothly as the radii
 * or the wobble animate.
 */
export function blobOutline(
  rx: number,
  ry: number,
  opts: Pick<BlobOptions, "seed" | "wobble" | "points"> = {},
): Vec[] {
  const wobble = opts.wobble ?? 0.1;
  const n = Math.round(opts.points ?? 24);
  if (!(rx > 0 && ry > 0 && Number.isFinite(rx) && Number.isFinite(ry))) {
    throw new RenderError(
      `blob: rx and ry must be positive numbers, got ${rx} and ${ry}`,
    );
  }
  if (!(wobble >= 0 && wobble < 1)) {
    throw new RenderError(
      `blob: wobble is a fraction of the radius from 0 to below 1, such as 0.1; got ${wobble}`,
    );
  }
  if (!(n >= 6 && n <= 400)) {
    throw new RenderError(`blob: points must be 6 to 400, got ${n}`);
  }
  const rng = random(opts.seed ?? 1);
  const harmonics: { k: number; a: number; phase: number }[] = [];
  let total = 0;
  for (let k = 2; k <= 5; k++) {
    const a = (0.4 + 0.6 * rng()) / k;
    harmonics.push({ k, a, phase: 2 * Math.PI * rng() });
    total += a;
  }
  const out: Vec[] = [];
  for (let i = 0; i < n; i++) {
    const t = (2 * Math.PI * i) / n;
    let w = 0;
    for (const h of harmonics) {
      w += h.a * libm.cos(h.k * t + h.phase);
    }
    const r = 1 + (wobble * w) / total;
    out.push([rx * r * libm.cos(t), ry * r * libm.sin(t)]);
  }
  return out;
}

/**
 * A closed, smooth, wobbly shape around 0,0 (move it with `at`): a cell,
 * a nucleus, a puddle, a landmass. Pass it to `group({ clip })` to clip
 * to it, or to `scatter` to fill it.
 */
export function blob(
  rx: number,
  ry: number,
  opts: BlobOptions = {},
): PathElement {
  const { seed, wobble, points, ...rest } = opts;
  const outline = blobOutline(rx, ry, {
    ...(seed === undefined ? {} : { seed }),
    ...(wobble === undefined ? {} : { wobble }),
    ...(points === undefined ? {} : { points }),
  });
  return madeBy({ kind: "path", d: P.smooth(outline, true), ...rest }, "blob");
}

/** The area another node paints, in scene space, from `ctx.shapeOf`. */
export interface Painted {
  readonly kind: "painted";
  readonly regions: readonly Region[];
}

/** An ellipse of radii `rx` and `ry` around `at`, or around 0,0. */
export interface Ellipse {
  readonly rx: number;
  readonly ry: number;
  readonly at?: Vec;
}

/**
 * An area, as `scatter` takes one: an ellipse, a polygon's points, a
 * closed path element (blob, circle, rect, polygon, with its own `at`,
 * `rotate` and `scale`), or another node's paint from `ctx.shapeOf`.
 */
export type Area = Ellipse | readonly Vec[] | PathElement | Painted;

export interface ScatterOptions {
  /** Areas the points keep out of, such as the organelles in a cell. */
  readonly avoid?: readonly (Area | undefined)[];
  /** No two points closer than this; points that cannot fit are left out. */
  readonly spacing?: number;
  /** How far points keep from the area's edge and from what they avoid. */
  readonly margin?: number;
  readonly seed?: number;
}

/** Candidates tried per point: more spreads the points more evenly. */
const CANDIDATES = 12;

/** Candidates tried per point before giving up on placing it. */
const ATTEMPTS = 600;

/**
 * Up to `n` points inside an area, spread evenly but not in rows, as
 * things scattered by nature are. Each point is the best of a dozen
 * seeded candidates, the one farthest from the points before it, so:
 * - the same arguments give the same points;
 * - raising `n` keeps the points already there and adds more;
 * - moving the area moves the points with it.
 * Fewer than `n` come back when no more fit, at the spacing asked
 * for, inside the area and clear of what they avoid.
 */
export function scatter(
  n: number,
  inside: Area,
  opts: ScatterOptions = {},
): Vec[] {
  if (!(Number.isInteger(n) && n >= 0 && n <= 2000)) {
    throw new RenderError(
      `scatter: n is how many points, a whole number from 0 to 2000; got ${n}`,
    );
  }
  const margin = opts.margin ?? 0;
  const spacing = opts.spacing ?? 0;
  if (!(margin >= 0) || !(spacing >= 0)) {
    throw new RenderError(
      `scatter: margin and spacing are distances of 0 or more; got margin ${margin} and spacing ${spacing}`,
    );
  }
  const within = regionsOf(inside, "the area to scatter inside");
  const avoid = (opts.avoid ?? []).flatMap((a, i) =>
    a === undefined ? [] : regionsOf(a, `avoid[${i}]`),
  );
  let box = EMPTY_BOX;
  for (const r of within) {
    box = union(box, r.box);
  }
  if (isEmpty(box) || n === 0) {
    return [];
  }
  // Whether a point lies at least `margin` inside the area, measured to
  // the edge of the deepest shape holding it.
  const inArea = (x: number, y: number): boolean =>
    within.some(
      (r) =>
        contains(r, x, y) && (margin === 0 || edgeDistance(r, x, y) >= margin),
    );
  const clear = (x: number, y: number): boolean =>
    avoid.every((r) => {
      const b = r.box;
      if (
        x < b.x0 - margin ||
        x > b.x1 + margin ||
        y < b.y0 - margin ||
        y > b.y1 + margin
      ) {
        return true;
      }
      return (
        !contains(r, x, y) && (margin === 0 || edgeDistance(r, x, y) >= margin)
      );
    });
  const rng = random(opts.seed ?? 1);
  const w = box.x1 - box.x0;
  const h = box.y1 - box.y0;
  const points: Vec[] = [];
  for (let i = 0; i < n; i++) {
    let best: Vec | null = null;
    let bestGap = -1;
    let found = 0;
    // Candidates are drawn in the area's box as fractions of it, so
    // moving the area moves every candidate, and every point, with it.
    for (
      let tries = 0;
      tries < ATTEMPTS && (found < CANDIDATES || bestGap < spacing);
      tries++
    ) {
      const x = box.x0 + rng() * w;
      const y = box.y0 + rng() * h;
      if (!inArea(x, y) || !clear(x, y)) {
        continue;
      }
      found++;
      let gap = Infinity;
      for (const p of points) {
        gap = Math.min(gap, Math.hypot(p[0] - x, p[1] - y));
      }
      if (gap > bestGap) {
        best = [x, y];
        bestGap = gap;
      }
    }
    if (best === null || bestGap < spacing) {
      break;
    }
    points.push(best);
  }
  return points;
}

/** An area as regions in its own space, for `scatter`. */
function regionsOf(area: Area, what: string): Region[] {
  const fail = (): never => {
    throw new RenderError(
      `scatter: ${what} is not an area; give {rx, ry, at?}, a list of [x, y] points, a closed shape such as blob(rx, ry) or circle(r), or ctx.shapeOf("node")`,
    );
  };
  if (typeof area !== "object" || area === null) {
    return fail();
  }
  if (Array.isArray(area)) {
    const pts = area as readonly Vec[];
    if (pts.length < 3) {
      fail();
    }
    return nonNull(pathRegion(P.polyline(pts, true), IDENTITY));
  }
  // Authors' code is not type-checked, so look at what came, not its type.
  const a = area as unknown as Partial<
    Ellipse & Omit<PathElement, "kind"> & Omit<Painted, "kind">
  > & { readonly kind?: string };
  if (a.kind === "painted" && a.regions !== undefined) {
    return [...a.regions];
  }
  if (a.kind === "path" && a.d !== undefined) {
    const d = typeof a.d === "string" ? P.parseSvgPath(a.d) : a.d;
    return nonNull(pathRegion(d, placement(area as PathElement)));
  }
  if (typeof a.rx === "number" && typeof a.ry === "number") {
    const [cx, cy] = a.at ?? [0, 0];
    return nonNull(pathRegion(P.ellipse(cx, cy, a.rx, a.ry), IDENTITY));
  }
  return fail();
}

function nonNull(r: Region | null): Region[] {
  return r === null ? [] : [r];
}

// ----- Standard components -------------------------------------------------

export const Blob = component({
  describe:
    "A closed, smooth, wobbly shape drawn around 0,0: a cell, a nucleus, a pond. rx and ry are its radii; wobble is how far it strays from that ellipse (0.1 a cell, 0.3 an amoeba); seed picks another outline of the same kind. Fill it to make a body, and fill it with dots by a Scatter inside it.",
  props: z.object({
    rx: z.number().positive().default(2),
    ry: z.number().positive().default(1.4),
    wobble: z.number().min(0).max(0.5).default(0.1),
    seed: z.number().int().default(1),
    color: z.string().optional(),
    fill: z.string().optional(),
    width: z.number().nonnegative().default(0.05),
    dash: z.array(z.number().positive()).optional(),
  }),
  render: (p) =>
    blob(p.rx, p.ry, {
      key: "outline",
      seed: p.seed,
      wobble: p.wobble,
      points: 32,
      width: p.width,
      ...(p.width === 0 ? { stroke: null } : {}),
      ...(p.color === undefined ? {} : { color: p.color }),
      ...(p.fill === undefined ? {} : { fill: p.fill }),
      ...(p.dash === undefined ? {} : { dash: p.dash }),
    }),
});

export const Scatter = component({
  describe:
    'Dots strewn evenly but not in rows through another node\'s shape, as ribosomes fill a cell. "inside" names the node, or a part of one ("cell.cytoplasm"); "avoid" lists nodes or parts to keep out of; margin is how far dots keep from both (default r + 0.05); spacing is the least distance between two. The same seed gives the same dots, and raising n keeps the dots already there. It draws where the shapes are: give it no place. Each dot is a keyed element, "ribosomes.d3".',
  props: z.object({
    inside: z.string(),
    avoid: z.array(z.string()).default([]),
    n: z.number().int().min(0).max(500).default(12),
    seed: z.number().int().default(1),
    r: z.number().positive().default(0.06),
    color: z.string().default("yellow"),
    margin: z.number().nonnegative().optional(),
    spacing: z.number().nonnegative().default(0),
  }),
  nodeProps: ["inside", "avoid"],
  render: (p, ctx) => {
    const area = ctx.shapeOf(p.inside);
    if (area === undefined || area.regions.length === 0) {
      throw new RenderError(
        `Scatter: "${p.inside}" paints no area to scatter in; name a node or part with a filled or closed shape`,
        "inside",
      );
    }
    const margin = p.margin ?? p.r + 0.05;
    const points = scatter(p.n, area, {
      avoid: p.avoid.map((name) => ctx.shapeOf(name)),
      margin,
      spacing: p.spacing,
      seed: p.seed,
    });
    if (points.length < p.n) {
      ctx.warn(
        `only ${points.length} of ${p.n} dots fit inside "${p.inside}"${p.avoid.length > 0 ? ` clear of ${p.avoid.map((a) => `"${a}"`).join(", ")}` : ""} at margin ${margin} and spacing ${p.spacing}; lower n, spacing or margin`,
        "n",
      );
    }
    return points.map((q, i): PathElement => ({
      kind: "path",
      key: `d${i}`,
      d: P.circle(q[0], q[1], p.r),
      fill: p.color,
      stroke: null,
    }));
  },
});
