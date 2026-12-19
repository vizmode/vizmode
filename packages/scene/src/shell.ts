/**
 * Shell: a mollusc's shell drawn from the rule it grows by, shared by
 * Gastropod (gastropod.ts) and Bivalve (bivalve.ts).
 *
 * A shell grows only at its edge, and each new ring of shell is the
 * last one a little larger and turned a little further, so the whole is
 * one shape, the edge, swept along a logarithmic spiral (Raup 1966,
 * Journal of Paleontology 40: 1178-1190). Four numbers say how:
 *
 * - W, how much the edge grows in one whorl;
 * - D, how far it stands from the axis it coils about (0: it touches
 *   the axis, and there is no umbilicus);
 * - T, how far it moves down the axis as it goes round;
 * - the edge's own shape.
 *
 * A snail's edge is its aperture, swept round an axis and down it into
 * a cone of whorls (`coilOf`). A bivalve's edge is the margin of each
 * valve, which grows so fast that it makes well under a turn before it
 * is the valve: the umbo is where it began, the growth lines are its
 * earlier edges, and the valve's swell is how far it turned (`valveOf`).
 *
 * Nothing here is a picture. A species is a few numbers, measured on
 * the animal: a snail's height over its width, its whorls, its spire's
 * angle and its aperture's share of its height, solved here for the
 * growth that makes them; a bivalve's height and width over its length.
 * The drawing is what the camera sees of the surface they make: the
 * parts that face it, outlined where they turn away, marked with the
 * lines the shell grew along.
 */

import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3, sub3 } from "./tube.ts";
import * as libm from "./libm.ts";

const DEG = Math.PI / 180;

// ----- The camera --------------------------------------------------------------------

/**
 * How a drawing sees a shell's own frame: the frame's directions that
 * point right on the page, up it, and toward the viewer. Orthographic,
 * so a direction alone says where a point lands.
 */
export interface Look {
  readonly r: V3;
  readonly u: V3;
  readonly v: V3;
}

export const onPage = (k: Look, p: V3): Vec => [dot3(p, k.r), dot3(p, k.u)];
export const nearness = (k: Look, p: V3): number => dot3(p, k.v);

/** A look turned by a rotation given as the frame's own axes in the world. */
export function lookThrough(world: Look, ax: V3, ay: V3, az: V3): Look {
  // A point (x, y, z) in the shell's frame is x ax + y ay + z az in the
  // world; its page coordinate along world direction d is that dotted
  // with d, so the frame's own direction for d is (ax.d, ay.d, az.d).
  const back = (d: V3): V3 => [dot3(ax, d), dot3(ay, d), dot3(az, d)];
  return { r: back(world.r), u: back(world.u), v: back(world.v) };
}

/** Where light comes from on the page: above and to the left, toward the viewer. */
const LIGHT: V3 = norm3([-0.45, 0.62, 0.64]);

/** How lit a surface facing `n` (in the frame) is, -1 to 1. */
export const litBy = (k: Look, n: V3): number =>
  dot3(LIGHT, [dot3(n, k.r), dot3(n, k.u), dot3(n, k.v)]);

// ----- A surface and what of it shows -------------------------------------------------

/**
 * A surface by two parameters: `u` across columns, `v` along each, its
 * outside on the left of `v` as `u` grows, so its normal is the cross
 * of the way along `v` with the way along `u`.
 */
export interface Sheet {
  readonly at: (u: number, v: number) => V3;
  /** The outward normal; by finite differences when not given. */
  readonly normal?: (u: number, v: number) => V3;
}

export function normalOf(s: Sheet, u: number, v: number, du = 1e-4): V3 {
  if (s.normal !== undefined) {
    return s.normal(u, v);
  }
  const a = sub3(s.at(u + du, v), s.at(u - du, v));
  const b = sub3(s.at(u, v + du), s.at(u, v - du));
  return norm3(cross3(b, a), [0, 0, 1]);
}

/** A column's span of `v` where a region may lie, or null where it has none. */
export type Span = (u: number) => readonly [number, number] | null;

/**
 * A surface sampled once for a camera: in each of `cols + 1` columns
 * from u0 to u1, `rows + 1` points across the column's span, each with
 * how squarely it faces the viewer and how it is lit. Every region of
 * a drawing is read off the same samples.
 */
export interface Grid {
  readonly sheet: Sheet;
  readonly k: Look;
  readonly cols: number;
  readonly rows: number;
  readonly u: Float64Array;
  /** Each column's span, NaN where it has none. */
  readonly lo: Float64Array;
  readonly hi: Float64Array;
  /** The normal's share toward the viewer, and the light on it. */
  readonly toward: Float64Array;
  readonly tone: Float64Array;
}

export function sampled(
  k: Look,
  sheet: Sheet,
  u0: number,
  u1: number,
  cols: number,
  span: Span,
  rows: number,
): Grid {
  const n = (cols + 1) * (rows + 1);
  const g: Grid = {
    sheet,
    k,
    cols,
    rows,
    u: new Float64Array(cols + 1),
    lo: new Float64Array(cols + 1),
    hi: new Float64Array(cols + 1),
    toward: new Float64Array(n),
    tone: new Float64Array(n),
  };
  for (let i = 0; i <= cols; i++) {
    const u = lerp(u0, u1, i / cols);
    g.u[i] = u;
    const s = span(u);
    if (s === null || s[1] - s[0] < 1e-9) {
      g.lo[i] = NaN;
      g.hi[i] = NaN;
      continue;
    }
    g.lo[i] = s[0];
    g.hi[i] = s[1];
    for (let j = 0; j <= rows; j++) {
      const nn = normalOf(sheet, u, lerp(s[0], s[1], j / rows));
      g.toward[i * (rows + 1) + j] = dot3(nn, k.v);
      g.tone[i * (rows + 1) + j] = litBy(k, nn);
    }
  }
  return g;
}

/** How squarely the surface faces the viewer at (u, v), read off the grid's samples; negative off it. */
export function towardOn(g: Grid, u: number, v: number): number {
  const x = ((u - g.u[0]!) / (g.u[g.cols]! - g.u[0]!)) * g.cols;
  if (!(x >= -1e-9 && x <= g.cols + 1e-9)) {
    return -1;
  }
  const i = Math.min(g.cols - 1, Math.max(0, Math.floor(x)));
  const at = (c: number): number => {
    const a = g.lo[c]!;
    const b = g.hi[c]!;
    if (Number.isNaN(a) || v < a - 1e-9 || v > b + 1e-9) {
      return -1;
    }
    const y = ((v - a) / (b - a || 1)) * g.rows;
    const j = Math.min(g.rows - 1, Math.max(0, Math.floor(y)));
    const t = y - j;
    const base = c * (g.rows + 1);
    return lerp(g.toward[base + j]!, g.toward[base + j + 1]!, t);
  };
  const t = x - i;
  return lerp(at(i), at(i + 1), t);
}

/** A value over a grid's samples, positive where a region lies: at sample `at` of the grid, at (u, v). */
export type Field = (at: number, u: number, v: number) => number;

/**
 * Each run matched to the open piece it overlaps, the largest overlaps
 * first, so a sliver of a run cannot take a piece from the run that
 * carries it on.
 */
function mostFirst<R extends { lo: number; hi: number }>(
  runs: readonly R[],
  open: readonly R[][],
): Map<R, R[]> {
  const pairs: { run: R; piece: R[]; over: number }[] = [];
  for (const run of runs) {
    for (const piece of open) {
      const last = piece.at(-1)!;
      const over = Math.min(run.hi, last.hi) - Math.max(run.lo, last.lo);
      if (over > 0) {
        pairs.push({ run, piece, over });
      }
    }
  }
  pairs.sort((x, y) => y.over - x.over);
  const matched = new Map<R, R[]>();
  const taken = new Set<R[]>();
  for (const { run, piece } of pairs) {
    if (!matched.has(run) && !taken.has(piece)) {
      matched.set(run, piece);
      taken.add(piece);
    }
  }
  return matched;
}

/**
 * The pieces of a sampled surface where `field` is positive, as the
 * camera sees them: in each column, every run of samples where it
 * holds, its ends set where the field crosses zero between samples;
 * then each run joined to the run it overlaps in the column before
 * into outlines, one down each run's low end and back up its high end,
 * broken where an end jumps. A column with two runs, a whorl's top and
 * its base both facing the viewer, keeps both. Each outline is
 * counterclockwise, so a path of several fills their union.
 *
 * `match` says how a column's runs carry on the pieces before them.
 * "first": each run in turn, low to high, takes the piece it overlaps
 * most. "most": the largest overlaps are matched first, so a sliver of a
 * run at a column's end cannot take a piece from the run that carries it
 * on and leave a gap a column wide. The shells are drawn and checked by
 * "first"; Echinoderm's sheets, whose margins fold under, need "most".
 */
export function regions(
  g: Grid,
  field: Field,
  jump = 0.3,
  match: "first" | "most" = "first",
): Vec[][] {
  const { rows, sheet, k } = g;
  type Run = { u: number; lo: number; hi: number };
  const columns: Run[][] = [];
  const f = new Float64Array(rows + 1);
  for (let i = 0; i <= g.cols; i++) {
    const u = g.u[i]!;
    const a = g.lo[i]!;
    const b = g.hi[i]!;
    const runs: Run[] = [];
    columns.push(runs);
    if (Number.isNaN(a)) {
      continue;
    }
    const v = (j: number): number => lerp(a, b, j / rows);
    for (let j = 0; j <= rows; j++) {
      f[j] = field(i * (rows + 1) + j, u, v(j));
    }
    const cross = (inside: number, outside: number): number => {
      const x = f[inside]!;
      const y = f[outside]!;
      const t = x - y === 0 ? 0.5 : x / (x - y);
      return lerp(v(inside), v(outside), Math.min(1, Math.max(0, t)));
    };
    let j = 0;
    while (j <= rows) {
      if (!(f[j]! > 0)) {
        j++;
        continue;
      }
      const start = j;
      while (j + 1 <= rows && f[j + 1]! > 0) {
        j++;
      }
      runs.push({
        u,
        lo: start === 0 ? a : cross(start, start - 1),
        hi: j === rows ? b : cross(j, j + 1),
      });
      j++;
    }
  }
  const out: Vec[][] = [];
  const close = (piece: Run[]): void => {
    if (piece.length < 2) {
      return;
    }
    // Round each end along the surface's own edge, never across it.
    const across = (c: Run, up: boolean): Vec[] =>
      Array.from({ length: 7 }, (_, j) => {
        const t = (j + 1) / 8;
        return onPage(
          k,
          sheet.at(c.u, up ? lerp(c.lo, c.hi, t) : lerp(c.hi, c.lo, t)),
        );
      });
    out.push(
      ccwOf([
        ...piece.map((c) => onPage(k, sheet.at(c.u, c.lo))),
        ...across(piece.at(-1)!, true),
        ...piece.toReversed().map((c) => onPage(k, sheet.at(c.u, c.hi))),
        ...across(piece[0]!, false),
      ]),
    );
  };
  // The pieces still open, each by its last run.
  let open: Run[][] = [];
  for (const runs of columns) {
    const next: Run[][] = [];
    const taken = new Set<Run[]>();
    const matched = match === "most" ? mostFirst(runs, open) : null;
    for (const run of runs) {
      // The open piece whose last run this one overlaps most.
      let best: Run[] | null = matched?.get(run) ?? null;
      let most = 0;
      for (const piece of matched === null ? open : []) {
        if (taken.has(piece)) {
          continue;
        }
        const last = piece.at(-1)!;
        const over = Math.min(run.hi, last.hi) - Math.max(run.lo, last.lo);
        if (over > most) {
          best = piece;
          most = over;
        }
      }
      if (best === null) {
        next.push([run]);
        continue;
      }
      taken.add(best);
      const last = best.at(-1)!;
      if (
        Math.abs(run.lo - last.lo) > jump ||
        Math.abs(run.hi - last.hi) > jump
      ) {
        close(best);
        // Overlap by a column, so the two pieces meet without a seam.
        next.push([{ u: last.u, lo: run.lo, hi: run.hi }, run]);
        continue;
      }
      best.push(run);
      next.push(best);
    }
    for (const piece of open) {
      if (!taken.has(piece)) {
        close(piece);
      }
    }
    open = next;
  }
  for (const piece of open) {
    close(piece);
  }
  return out;
}

/** A curve on the surface, as the camera sees it, in the pieces where `keep` holds. */
export function curveOn(
  k: Look,
  sheet: Sheet,
  along: (t: number) => readonly [number, number],
  n: number,
  keep: (u: number, v: number) => boolean,
): Vec[][] {
  const out: Vec[][] = [];
  let run: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const [u, v] = along(i / n);
    if (keep(u, v)) {
      run.push(onPage(k, sheet.at(u, v)));
    } else if (run.length > 0) {
      if (run.length > 1) {
        out.push(run);
      }
      run = [];
    }
  }
  if (run.length > 1) {
    out.push(run);
  }
  return out;
}

export function ccwOf(pts: readonly Vec[]): Vec[] {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a < 0 ? pts.slice().reverse() : pts.slice();
}

// ----- A coiled shell -------------------------------------------------------------------

/** What is measured on a snail's shell, and how it is sculpted. */
export interface CoilShape {
  /** Whorls from the apex to the aperture. */
  readonly whorls: number;
  /** The shell's height along its axis over its width across it. */
  readonly shape: number;
  /** The aperture's height, from where the outer lip meets the whorl above to its base, over the shell's. */
  readonly aperture: number;
  /** The spire's angle at the apex, degrees; or null, where `expansion` is given instead. */
  readonly spire: number | null;
  /** How much the whorl grows in a turn (Raup's W); or null, where `spire` is given. */
  readonly expansion: number | null;
  /** A siphonal canal's length below the aperture, over the shell's height. */
  readonly canal: number;
  /** The open umbilicus: Raup's D, 0 where the whorls close it. */
  readonly umbilicus: number;
  /** How far the outer lip runs ahead of the suture at the periphery, degrees round the axis. */
  readonly oblique: number;
  /** Folds across each whorl, from suture to suture: how many to a whorl. */
  readonly ribs: number;
  /** Spiral cords round the whorls: how many across a whorl. */
  readonly cords: number;
  /** "right" (dextral) or "left" (sinistral). */
  readonly coil: "right" | "left";
}

/** The growth a coil's measures solve to. */
export interface Coil {
  readonly shape: CoilShape;
  /** Raup's W, the growth in one whorl. */
  readonly W: number;
  /** The log spiral's rate: W = exp(2 pi k). */
  readonly k: number;
  /** The edge at the aperture, in its meridian: center out from the axis (c) and down it (h), half its width (a) and height (b). */
  readonly c: number;
  readonly h: number;
  readonly a: number;
  readonly b: number;
  /** The canal's length, in the same units. */
  readonly canalLength: number;
  /** Where the spiral starts: the apex's turn, negative, the aperture at 0. */
  readonly start: number;
  /** The angles round the edge, at the aperture's scale, where the whorl before meets it (the suture) and where it meets the whorl after. */
  readonly sutureTop: number;
  readonly sutureBottom: number;
  /** Where the whorl before leaves the edge again, low on the inner side: the columella. */
  readonly columella: number;
  /** The same point on the whorl a turn before, where the inner lip leaves it. */
  readonly parietal: number;
  /** The shell's height and width as drawn, in these units. */
  readonly height: number;
  readonly width: number;
  /** The aperture's height as drawn. */
  readonly apertureHeight: number;
  /** The spire's angle as drawn, degrees. */
  readonly spireAngle: number;
}

const TAU = 2 * Math.PI;

/**
 * The edge in its meridian, at the aperture's scale: (out from the
 * axis, up the axis), at angle `phi` round it, 0 the periphery and
 * pi/2 its top, with the canal drawn out below at share `canal` of
 * its length.
 */
function edgeAt(
  c: number,
  h: number,
  a: number,
  b: number,
  phi: number,
  canal: number,
): [number, number] {
  const rho = c + a * libm.cos(phi);
  let z = -h + b * libm.sin(phi);
  if (canal > 0) {
    // The canal leaves the base on its inner side, as the aperture
    // narrows into it: a smooth lobe down from the lowest point.
    const d = wrapAngle(phi - (1.5 * Math.PI - 0.32));
    const w = 0.85;
    if (Math.abs(d) < w) {
      const s = libm.cos((d / w) * (Math.PI / 2));
      z -= canal * s * s;
    }
  }
  return [rho, z];
}

const wrapAngle = (x: number): number => x - TAU * Math.round(x / TAU);

/** Whether a meridian point lies inside the edge scaled by `g`. */
function insideEdge(
  c: number,
  h: number,
  a: number,
  b: number,
  g: number,
  p: readonly [number, number],
): boolean {
  const x = (p[0] / g - c) / a;
  const y = (p[1] / g + h) / b;
  return x * x + y * y < 1 - 1e-9;
}

interface Solved {
  W: number;
  h: number;
  b: number;
}

/** Measures of a trial growth: the shell's height, width, aperture and spire. */
function measure(
  s: CoilShape,
  W: number,
  h: number,
  b: number,
): {
  height: number;
  width: number;
  aperture: number;
  spire: number;
  top: number;
  bottom: number;
  columella: number;
  inside: number;
} {
  const a = 1;
  const c = (a * (1 + s.umbilicus)) / (1 - s.umbilicus);
  // Round the edge, counterclockwise from the periphery, it goes up
  // over its top into the whorl before (the suture) and comes out of it
  // low on the inner side (the columella, where the inner lip runs up
  // the axis).
  const n = 240;
  const inPrev = (phi: number): boolean =>
    insideEdge(c, h, a, b, 1 / W, edgeAt(c, h, a, b, phi, 0));
  const edge = (from: number, to: number, want: boolean): number => {
    let x = from;
    let y = to;
    for (let j = 0; j < 40; j++) {
      const m = (x + y) / 2;
      if (inPrev(m) === want) {
        y = m;
      } else {
        x = m;
      }
    }
    return y;
  };
  let top = NaN;
  let columella = NaN;
  let was = inPrev(0);
  for (let i = 1; i <= n; i++) {
    const phi = (i * TAU) / n;
    const now = inPrev(phi);
    if (!was && now && Number.isNaN(top)) {
      top = edge(phi - TAU / n, phi, true);
    } else if (was && !now && !Number.isNaN(top)) {
      columella = edge(phi - TAU / n, phi, false);
    }
    was = now;
  }
  // The point of the edge nearest a goal: coarsely round it, then
  // narrowed to a millionth of a turn.
  const nearest = (goal: readonly [number, number]): [number, number] => {
    const off = (phi: number): number => {
      const [pr, pz] = edgeAt(c, h, a, b, phi, 0);
      return Math.hypot(pr - goal[0], pz - goal[1]);
    };
    let at = 0;
    let best = Infinity;
    for (let i = 0; i < n; i++) {
      const phi = -Math.PI + (i * TAU) / n;
      const f = off(phi);
      if (f < best) {
        best = f;
        at = phi;
      }
    }
    let x = at - TAU / n;
    let y = at + TAU / n;
    while (y - x > 1e-7) {
      const m1 = x + (y - x) / 3;
      const m2 = y - (y - x) / 3;
      if (off(m1) < off(m2)) {
        y = m2;
      } else {
        x = m1;
      }
    }
    const phi = (x + y) / 2;
    return [phi, off(phi)];
  };
  // The whorl after meets this one where its own suture lies: the point
  // of the edge the suture's point grows to in a whorl.
  const [sr, sz] = edgeAt(c, h, a, b, top, 0);
  const [bottom, near] = Number.isNaN(top)
    ? [NaN, Infinity]
    : nearest([sr * W, sz * W]);
  // And where the columella lies on the whorl before, inside the aperture.
  let inside = NaN;
  if (!Number.isNaN(columella)) {
    const [cr, cz] = edgeAt(c, h, a, b, columella, 0);
    inside = nearest([cr * W, cz * W])[0];
  }
  if (Number.isNaN(top) || Number.isNaN(columella) || near > 1e-4) {
    // The whorls do not touch: no shell grows so.
    return {
      height: NaN,
      width: NaN,
      aperture: NaN,
      spire: NaN,
      top,
      bottom,
      columella,
      inside,
    };
  }
  const L = s.canal > 0 ? (s.canal * (h + b)) / (1 - s.canal) : 0;
  const height = h + b + L;
  // Its width across, as an aperture view sees it: the farthest the
  // shell reaches either side of the axis, through the aperture's
  // meridian and the one opposite.
  const width = (c + a) * (1 + libm.pow(W, -0.5));
  const zTop = edgeAt(c, h, a, b, top, 0)[1];
  const aperture = zTop + h + b + L;
  let tan = 0;
  for (let i = 0; i < 360; i++) {
    const [rho, z] = edgeAt(c, h, a, b, (i * TAU) / 360, 0);
    if (z < 0) {
      tan = Math.max(tan, rho / -z);
    }
  }
  return {
    height,
    width,
    aperture: aperture / height,
    spire: (2 * libm.atan(tan)) / DEG,
    top,
    bottom,
    columella,
    inside,
  };
}

const SOLVED = new Map<string, Coil>();

/**
 * The growth that makes a shell of these measures: its height over
 * width, its aperture's share and either its spire's angle or its
 * whorl's growth, found by Newton's method on the measures themselves.
 * The edge is an ellipse touching the axis where there is no umbilicus.
 * Throws a message naming what can't be met.
 */
export function coilOf(s: CoilShape): Coil {
  const key = JSON.stringify(s);
  const hit = SOLVED.get(key);
  if (hit !== undefined) {
    return hit;
  }
  // Unknowns in logs, so they stay positive: W - 1, h, b.
  const given = s.expansion;
  const want = (x: Solved) => {
    const m = measure(s, x.W, x.h, x.b);
    const r = [
      libm.log(m.height / m.width / s.shape),
      libm.log(m.aperture / s.aperture),
    ];
    if (given === null) {
      r.push(
        libm.log(
          libm.tan((m.spire * DEG) / 2) / libm.tan(((s.spire ?? 90) * DEG) / 2),
        ),
      );
    }
    return r;
  };
  const toX = (q: readonly number[]): Solved => ({
    W: given ?? 1 + libm.exp(q[2]!),
    h: libm.exp(q[0]!),
    b: libm.exp(q[1]!),
  });
  // Start from the best of a coarse grid, then refine.
  let q: number[] = [];
  let r: number[] = [Infinity];
  for (const h of [0.5, 0.8, 1.2, 1.8, 2.6, 3.8, 5.5, 8]) {
    for (const b of [0.4, 0.6, 0.9, 1.3, 1.9, 2.8]) {
      for (const W of given === null ? [1.4, 1.8, 2.4, 3.2, 4.5, 7] : [given]) {
        const t = [libm.log(h), libm.log(b), libm.log(W - 1)].slice(
          0,
          given === null ? 3 : 2,
        );
        const rt = want(toX(t));
        if (norm(rt) < norm(r)) {
          q = t;
          r = rt;
        }
      }
    }
  }
  for (let it = 0; it < 60 && norm(r) > 1e-9; it++) {
    const J = q.map((_, j) => {
      const dq = q.slice();
      dq[j]! += 1e-6;
      const rj = want(toX(dq));
      return rj.map((v, i) => (v - r[i]!) / 1e-6);
    });
    // J[j][i] = d r_i / d q_j; solve J^T dx = -r.
    const step = solve(
      r.map((_, i) => q.map((__, j) => J[j]![i]!)),
      r.map((v) => -v),
    );
    if (step === null) {
      break;
    }
    let t = 1;
    let next = q.map((v, j) => v + t * step[j]!);
    let rn = want(toX(next));
    while (norm(rn) > norm(r) && t > 1e-3) {
      t /= 2;
      next = q.map((v, j) => v + t * step[j]!);
      rn = want(toX(next));
    }
    q = next;
    r = rn;
  }
  const x = toX(q);
  if (norm(r) > 1e-4 || !(x.W > 1.02) || !Number.isFinite(x.W)) {
    throw new Error("unsolved");
  }
  const m = measure(s, x.W, x.h, x.b);
  const a = 1;
  const c = (a * (1 + s.umbilicus)) / (1 - s.umbilicus);
  const L = s.canal > 0 ? (s.canal * (x.h + x.b)) / (1 - s.canal) : 0;
  const coil: Coil = {
    shape: s,
    W: x.W,
    k: libm.log(x.W) / TAU,
    c,
    h: x.h,
    a,
    b: x.b,
    canalLength: L,
    start: -TAU * s.whorls,
    sutureTop: m.top,
    sutureBottom: m.bottom,
    columella: m.columella,
    parietal: m.inside,
    height: m.height,
    width: m.width,
    apertureHeight: m.aperture * m.height,
    spireAngle: m.spire,
  };
  if (SOLVED.size > 64) {
    SOLVED.clear();
  }
  SOLVED.set(key, coil);
  return coil;
}

const norm = (r: readonly number[]): number => {
  const n = Math.sqrt(r.reduce((s, v) => s + v * v, 0));
  return Number.isNaN(n) ? Infinity : n;
};

/** Gaussian elimination with pivoting; null where singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) {
      if (Math.abs(M[i]![c]!) > Math.abs(M[p]![c]!)) {
        p = i;
      }
    }
    if (Math.abs(M[p]![c]!) < 1e-14) {
      return null;
    }
    [M[c], M[p]] = [M[p]!, M[c]!];
    for (let i = c + 1; i < n; i++) {
      const f = M[i]![c]! / M[c]![c]!;
      for (let j = c; j <= n; j++) {
        M[i]![j]! -= f * M[c]![j]!;
      }
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i]![n]!;
    for (let j = i + 1; j < n; j++) {
      s -= M[i]![j]! * x[j]!;
    }
    x[i] = s / M[i]![i]!;
  }
  return x;
}

/**
 * How much of the canal has grown at turn `theta`: it opens only near
 * the aperture, over the last sixth of a whorl, a short notch at the
 * lip rather than a keel along the base.
 */
export const CANAL_RUN = TAU / 6;
export function canalAt(theta: number): number {
  const t = clamp((theta + CANAL_RUN) / CANAL_RUN);
  return t * t * (3 - 2 * t);
}

/**
 * A point on the shell's outer surface, in the shell's frame: the
 * axis up z with the apex at the origin, the aperture's meridian along
 * +x, opening toward -y (toward a viewer of the aperture) on a dextral
 * shell; a sinistral one is its mirror. `theta` is the turn, 0 at the
 * aperture and negative toward the apex; `phi` the angle round the
 * edge. The sculpture rides on it: folds across the whorl and cords
 * round it, each a small swell of the surface.
 */
export function coilPoint(co: Coil, theta: number, phi: number, swell = 1): V3 {
  const g = libm.exp(co.k * theta);
  const canal = co.canalLength * canalAt(theta);
  let [rho, z] = edgeAt(co.c, co.h, co.a, co.b, phi, canal / g);
  const s = co.shape;
  if (swell > 0 && (s.ribs > 0 || s.cords > 0)) {
    // Outward from the edge's center, so a fold stands up from the whorl.
    const nx = libm.cos(phi);
    const nz = libm.sin(phi);
    const bump =
      (s.ribs > 0
        ? 0.035 * libm.pow(0.5 + 0.5 * libm.cos(s.ribs * theta), 3)
        : 0) +
      (s.cords > 0 ? 0.012 * (0.5 + 0.5 * libm.cos(s.cords * phi)) : 0);
    rho += swell * bump * co.a * nx;
    z += swell * bump * co.b * nz;
  }
  const az = -theta;
  const x = g * rho * libm.cos(az);
  const y = g * rho * libm.sin(az);
  const p: V3 = [x, y, g * z];
  return s.coil === "left" ? [-p[0], p[1], p[2]] : p;
}

/** The angles round the edge at turn `theta` that show outside, as a span from the suture round the periphery. */
export function exposed(co: Coil, theta: number): readonly [number, number] {
  const first = theta < co.start + TAU;
  const last = theta > -TAU;
  // Above: the suture with the whorl before, or, on the first whorl,
  // the edge's top round to the axis. Below: the whorl after, or on the
  // last whorl, round the base to the columella.
  const top = first ? Math.PI : co.sutureTop;
  const bottom = last ? co.columella - TAU : co.sutureBottom;
  return [bottom, top];
}

/** The shell as a sheet: columns are turns, rows the angle round the edge. */
export function coilSheet(co: Coil): Sheet {
  return { at: (u, v) => coilPoint(co, u, v, 0) };
}

// ----- Drawing a coil -------------------------------------------------------------------

/** Points thinned to within `tol` of the line through them (Douglas-Peucker). */
export function thinned(
  pts: readonly Vec[],
  tol: number,
  closed = true,
): Vec[] {
  if (pts.length < 4) {
    return pts.slice();
  }
  const keep = new Uint8Array(pts.length);
  const run = (a: number, b: number): void => {
    const p = pts[a]!;
    const q = pts[b]!;
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const l = Math.hypot(dx, dy) || 1e-12;
    let far = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const r = pts[i]!;
      const d = Math.abs((r[0] - p[0]) * dy - (r[1] - p[1]) * dx) / l;
      if (d > far) {
        far = d;
        at = i;
      }
    }
    if (far > tol) {
      keep[at] = 1;
      run(a, at);
      run(at, b);
    }
  };
  const last = pts.length - 1;
  keep[0] = 1;
  keep[last] = 1;
  if (closed) {
    // Split a ring at its farthest point from the first.
    let at = 1;
    let far = 0;
    pts.forEach((r, i) => {
      const d = Math.hypot(r[0] - pts[0]![0], r[1] - pts[0]![1]);
      if (d > far) {
        far = d;
        at = i;
      }
    });
    keep[at] = 1;
    run(0, at);
    run(at, last);
  } else {
    run(0, last);
  }
  return pts.filter((_, i) => keep[i] === 1);
}

/** The colors a coil is painted in. */
export interface CoilPaint {
  readonly shell: string;
  readonly shade: string;
  readonly light: string;
  /** The shadow just under each suture. */
  readonly groove: string;
  /** Spiral bands, each across a share of the body whorl from its base (0) to its suture (1). */
  readonly bands: readonly (readonly [number, number])[];
  readonly band: string;
  /** Whether the bands are broken into flecks along their length. */
  readonly broken: boolean;
  /** The lines the shell grew along: the suture, growth lines, cords. */
  readonly line: string;
  readonly lip: string;
  /** How wide the lip's rim is, over the shell's height: a reflected lip is wide. */
  readonly rim: number;
  readonly inside: string;
  readonly callus: string;
}

/** A piece of the coil: half a turn or less, on the far side or the near, of the spire or the body whorl. */
export interface CoilPiece {
  readonly side: "back" | "front";
  readonly part: "spire" | "bodyWhorl";
  readonly paths: LayerPaths;
}

/** A coil as the camera sees it, in the order it is drawn. */
export interface CoilDrawing {
  /** The pieces in the order they are drawn: the far side's first, the apex's first within a side. */
  readonly pieces: readonly CoilPiece[];
  /** Whether the aperture opens toward the viewer. */
  readonly open: boolean;
  /** The aperture: its opening, the callus over the whorl inside it, and the lip, each as outlines on the page. */
  readonly opening: Vec[];
  readonly callus: Vec[];
  readonly lip: Vec[];
  /** The lip's rim, a band along its edge. */
  readonly rim: Vec[][];
  /**
   * The whorl's section a little and further back inside the opening,
   * so the opening is drawn as a tube that turns away out of sight, its
   * inner wall lit near the lip and dark where it goes in.
   */
  readonly throat: Vec[][];
}

export interface LayerPaths {
  readonly shell: Vec[][];
  readonly shade: Vec[][];
  readonly light: Vec[][];
  readonly groove: Vec[][];
  readonly bands: Vec[][];
  readonly suture: Vec[][];
  readonly growth: Vec[][];
  readonly cords: Vec[][];
  /** The siphonal canal's share of the surface. */
  readonly canal: Vec[][];
}

/** The meridian's way out from the axis at turn `theta`, in the shell's frame. */
export function meridian(co: Coil, theta: number): V3 {
  const r: V3 = [libm.cos(-theta), libm.sin(-theta), 0];
  return co.shape.coil === "left" ? [-r[0], r[1], 0] : r;
}

/**
 * Where the lip stands: the edge at the aperture, run forward at the
 * periphery by `oblique` and not at all where it meets the whorl above
 * or the columella, so an oblique aperture leans as a real one does.
 */
export function lipTurn(co: Coil, phi: number): number {
  const top = co.sutureTop;
  const low = co.columella - TAU;
  const t = clamp((phi - low) / (top - low));
  return co.shape.oblique * DEG * libm.sin(Math.PI * t);
}

/** The angles round the edge that the shell reaches at turn `theta`, the lip's run past the aperture included. */
export function reached(
  co: Coil,
  theta: number,
): readonly [number, number] | null {
  if (theta <= 0) {
    return exposed(co, theta);
  }
  const most = co.shape.oblique * DEG;
  if (theta >= most) {
    return null;
  }
  const low = co.columella - TAU;
  const t = libm.asin(theta / most) / Math.PI;
  return [lerp(low, co.sutureTop, t), lerp(low, co.sutureTop, 1 - t)];
}

/** Where the edge's center is at turn `theta`. */
function centerAt(co: Coil, theta: number): V3 {
  const g = libm.exp(co.k * theta);
  const m = meridian(co, theta);
  return [g * co.c * m[0], g * co.c * m[1], -g * co.h];
}

const DRAWN = new Map<string, CoilDrawing>();

/**
 * A coil as the camera `k` sees it, in the shell's frame. The surface
 * is cut where its meridian turns from the viewer to toward it, and
 * each half drawn apart, the far halves first, so a part of the far
 * side that faces the viewer, the base seen past the columella, lies
 * under the near side that hides it.
 */
export function drawCoil(co: Coil, k: Look, paint: CoilPaint): CoilDrawing {
  const key = JSON.stringify([co.shape, k, paint]);
  const hit = DRAWN.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const sheet = coilSheet(co);
  const span = (u: number): readonly [number, number] | null => reached(co, u);
  const low = co.columella - TAU;
  const top = co.sutureTop;
  const most = co.shape.oblique * DEG;
  const share = (v: number): number => (v - low) / (top - low);
  // Cut the turns where the meridian faces neither way.
  const vx = co.shape.coil === "left" ? -k.v[0] : k.v[0];
  const vy = k.v[1];
  const side = Math.hypot(vx, vy);
  const cuts: number[] = [co.start, most, -TAU, 0];
  if (side > 0.05) {
    // The meridian (cos t, -sin t) is square to the view where
    // vx cos t = vy sin t.
    const base = libm.atan2(vx, vy);
    for (let m = -40; m <= 40; m++) {
      const t = base + m * Math.PI;
      if (t > co.start && t < most) {
        cuts.push(t);
      }
    }
  }
  cuts.sort((a, b) => a - b);
  const pieces: CoilPiece[] = [];
  const scale = co.height;
  const tol = 0.0006 * scale;
  const empty = (): LayerPaths => ({
    shell: [],
    shade: [],
    light: [],
    groove: [],
    bands: [],
    suture: [],
    growth: [],
    cords: [],
    canal: [],
  });
  const ribs = co.shape.ribs;
  const deep = 0.16 * (co.sutureTop - co.sutureBottom);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [u0, u1] = [cuts[i]!, cuts[i + 1]!];
    if (u1 - u0 < 1e-6) {
      continue;
    }
    const mid = (u0 + u1) / 2;
    const L = empty();
    pieces.push({
      side: side > 0.05 && dot3(meridian(co, mid), k.v) < 0 ? "back" : "front",
      part: mid > -TAU ? "bodyWhorl" : "spire",
      paths: L,
    });
    const grows = libm.exp((co.k * (u0 + u1)) / 2);
    const cols = Math.max(8, Math.ceil((u1 - u0) * 48 * libm.pow(grows, 0.75)));
    const g = sampled(k, sheet, u0, u1, cols, span, 32);
    const R = (field: Field): Vec[][] =>
      regions(g, field).map((p) => thinned(p, tol));
    const toward: Field = (at) => g.toward[at]!;
    L.shell.push(...R(toward));
    L.shade.push(...R((at) => Math.min(g.toward[at]!, 0.1 - g.tone[at]!)));
    L.light.push(...R((at) => Math.min(g.toward[at]!, g.tone[at]! - 0.74)));
    if (u1 > co.start + TAU) {
      L.groove.push(
        ...R((at, u, v) =>
          Math.min(g.toward[at]!, u - co.start - TAU, v - (top - deep)),
        ),
      );
    }
    if (paint.bands.length > 0) {
      L.bands.push(
        ...R((at, u, v) => {
          const f = share(v);
          // Each band's edges wander a little as the whorl grows.
          const wander =
            0.012 * libm.sin(13 * u + 1.1) + 0.008 * libm.sin(31 * u);
          let inside = -1;
          for (const [a, b] of paint.bands) {
            inside = Math.max(inside, Math.min(f - a - wander, b - f + wander));
          }
          if (!paint.broken) {
            return Math.min(g.toward[at]!, inside);
          }
          // Flecks and streaks: where the shell grew pale a while, the
          // band broken along that growth line, the lines of constant
          // turn. Narrow and unevenly spaced, the peaks of waves whose
          // periods share no measure, a streak's edges ragged where it
          // wanders a little across the whorl and some crossing one
          // band and not the next.
          const w =
            libm.sin(11 * u + 1.3) +
            0.7 * libm.sin(17.3 * u + 0.4 + 0.5 * libm.sin(9 * f)) +
            0.5 * libm.sin(27.7 * u + 2.1 + 2.4 * f);
          return Math.min(g.toward[at]!, inside, (1.5 - w) * 0.05);
        }),
      );
    }
    if (co.canalLength > 0 && u1 > -CANAL_RUN) {
      const at = 1.5 * Math.PI - 0.32 - TAU;
      L.canal.push(
        ...R((i, u, v) =>
          Math.min(
            g.toward[i]!,
            canalAt(u) - 0.25,
            0.9 - Math.abs(wrapAngle(v - at)),
          ),
        ),
      );
    }
    const seen = (u: number, v: number): boolean => towardOn(g, u, v) > 0;
    // The suture shows where either whorl it parts does: the later
    // one's shoulder, or the earlier one's side just above it, which a
    // view from below the shoulder still sees.
    const sutureSeen = (u: number, v: number): boolean =>
      seen(u, v) || dot3(normalOf(sheet, u - TAU, co.sutureBottom), k.v) > 0.02;
    const n = cols * 2;
    // The suture: where this whorl meets the one before.
    if (u1 > co.start + TAU) {
      L.suture.push(
        ...curveOn(
          k,
          sheet,
          (t) => [lerp(Math.max(u0, co.start + TAU), Math.min(u1, 0), t), top],
          n,
          sutureSeen,
        ),
      );
    }
    // Growth lines across the whorl, or its folds.
    const every = ribs > 0 ? TAU / ribs : TAU / 24;
    for (let m = Math.ceil(u0 / every); m * every < u1; m++) {
      const u = m * every;
      const s = span(u);
      if (s !== null && u < -0.05 && u > co.start + 0.3) {
        L.growth.push(
          ...curveOn(k, sheet, (t) => [u, lerp(s[0], s[1], t)], 48, seen),
        );
      }
    }
    // Spiral cords round it.
    const cords = co.shape.cords;
    for (let m = 0; m < cords; m++) {
      const v = low + ((m + 0.5) / cords) * (top + TAU - low);
      const vv = v > top ? v - TAU : v;
      L.cords.push(...curveOn(k, sheet, (t) => [lerp(u0, u1, t), vv], n, seen));
    }
  }
  // The aperture: the lip, from the columella round the base and the
  // periphery to the suture, then back along the whorl before, from the
  // suture down round its base to the columella, the parietal wall that
  // is the opening's inner side.
  const ring = 120;
  const lipAt = (i: number): number => lerp(low, top, i / ring);
  const lipPts: V3[] = Array.from({ length: ring + 1 }, (_, i) =>
    coilPoint(co, lipTurn(co, lipAt(i)), lipAt(i), 0),
  );
  let from = co.sutureBottom;
  const to = co.parietal;
  if (from < to) {
    from += TAU;
  }
  const wall: V3[] = Array.from({ length: 47 }, (_, i) =>
    coilPoint(co, -TAU, lerp(from, to, (i + 1) / 48), 0),
  );
  const opening = [...lipPts, ...wall].map((p) => onPage(k, p));
  // The callus: the glaze laid over the parietal wall, spread a little
  // out of the aperture onto the whorl before.
  const callus = [
    ...wall.map((p) => onPage(k, p)),
    ...Array.from({ length: 47 }, (_, i) => {
      const t = (i + 1) / 48;
      return onPage(
        k,
        coilPoint(
          co,
          -TAU + 0.35 * libm.sin(Math.PI * t),
          lerp(to, from, t),
          0,
        ),
      );
    }),
  ];
  // Opening toward the viewer: the way the shell grows at the aperture.
  const grow = sub3(coilPoint(co, 0.05, 0, 0), coilPoint(co, -0.05, 0, 0));
  const open = dot3(norm3(grow), k.v) > 0.05;
  // The rim: the lip's edge, turned out from the opening by `rim`.
  const outer: Vec[] = [];
  for (let i = ring; i >= 0; i--) {
    const t = lipTurn(co, lipAt(i));
    const p = lipPts[i]!;
    const c = centerAt(co, t);
    const w = (paint.rim * scale) / (co.a * libm.exp(co.k * t));
    outer.push(onPage(k, add3(p, scale3(sub3(p, c), w))));
  }
  const lip = lipPts.map((p) => onPage(k, p));
  const drawing: CoilDrawing = {
    pieces: [
      ...pieces.filter((p) => p.side === "back"),
      ...pieces.filter((p) => p.side === "front"),
    ],
    open,
    opening: ccwOf(thinned(opening, tol)),
    callus: ccwOf(thinned(callus, tol)),
    lip,
    rim: paint.rim > 0 ? [ccwOf([...lip, ...outer])] : [],
    throat: [-0.9, -2].map((t) =>
      ccwOf(
        Array.from({ length: 48 }, (_, i) =>
          onPage(k, coilPoint(co, t, (i / 48) * TAU, 0)),
        ),
      ),
    ),
  };
  if (DRAWN.size > 32) {
    DRAWN.clear();
  }
  DRAWN.set(key, drawing);
  return drawing;
}

// ----- A valve ---------------------------------------------------------------------------

/** What is measured on a bivalve's valve, and how it is sculpted. */
export interface ValveShape {
  /**
   * The margin's form: a clam's oval, a mussel's, beaked at its front,
   * a scallop's fan with ears, or a pearl oyster's round below a
   * straight hinge, its small front ear over a byssal notch.
   */
  readonly outline: "ovate" | "mytiloid" | "pectinate" | "pteriid";
  /** The valve's height over its length. */
  readonly height: number;
  /** How deep this one valve is, over the shell's length. */
  readonly depth: number;
  /** Where the beak is along the length from the front, 0 to 1 (an oval's). */
  readonly umbo: number;
  /** Radial ribs across the valve. */
  readonly ribs: number;
  /**
   * A scallop's ears, front and back, each along the hinge over the
   * length; a pearl oyster's, how far its hinge runs ahead of the beak
   * and behind it.
   */
  readonly ears: readonly [number, number];
  /** A notch under the front ear, where the byssus passes. */
  readonly notch: boolean;
}

/** A valve solved: its margin, in its own frame, and the growth that sweeps it. */
export interface Valve {
  readonly shape: ValveShape;
  /**
   * The margin, the umbo at the origin, x forward and z up, turned so
   * the hinge lies along x and the margin all below it; length 1.
   */
  readonly margin: readonly Vec[];
  /** The spiral's rate: the edge turns 1/k radians as it grows e times. */
  readonly k: number;
  /** How far the long axis is turned up from the hinge, radians: a mussel's. */
  readonly tilt: number;
  /** The margin's angular span from the umbo, where the ribs run. */
  readonly fan: readonly [number, number];
  /**
   * How much deeper the valve is than its turn alone makes it: the
   * spiral is held to a turn of no more than a half at the beak, and a
   * valve deeper than that has a margin bent out of its plane, which
   * this stretches it by.
   */
  readonly swell: number;
  /**
   * The ribs' relief at each margin point, -1 to 1: a crest at 1, the
   * groove between at -1, nothing off the fan. The surface rises by it,
   * in proportion to its size, so each rib is a rounded ridge out from
   * the beak and the margin is waved where they reach it.
   */
  readonly relief: readonly number[];
}

/** How high a rib stands, over the valve's length at the margin. */
const RIB_RELIEF = 0.018;

/** A pearl oyster's rows of flattened spines lie low: a quarter of a rib's relief. */
const ROW_RELIEF = RIB_RELIEF / 4;

/** A closed curve through points, smooth, sampled evenly by length into `n`. */
function closedCurve(ctrl: readonly Vec[], n: number): Vec[] {
  const m = ctrl.length;
  const dense: Vec[] = [];
  for (let i = 0; i < m; i++) {
    const p0 = ctrl[(i - 1 + m) % m]!;
    const p1 = ctrl[i]!;
    const p2 = ctrl[(i + 1) % m]!;
    const p3 = ctrl[(i + 2) % m]!;
    for (let j = 0; j < 24; j++) {
      const t = j / 24;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      dense.push([
        f(p0[0], p1[0], p2[0], p3[0]),
        f(p0[1], p1[1], p2[1], p3[1]),
      ]);
    }
  }
  const at = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1]!;
    const b = dense[i % dense.length]!;
    at.push(at[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = at.at(-1)!;
  const out: Vec[] = [];
  let j = 0;
  for (let i = 0; i < n; i++) {
    const d = (total * i) / n;
    while (at[j + 1]! < d) {
      j++;
    }
    const t = (d - at[j]!) / (at[j + 1]! - at[j]! || 1);
    const a = dense[j]!;
    const b = dense[(j + 1) % dense.length]!;
    out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]);
  }
  return out;
}

/** The margin's control points, the umbo first, round the front and under, at unit length. */
function marginPoints(s: ValveShape): Vec[] {
  const H = s.height;
  if (s.outline === "mytiloid") {
    // A mussel: the beak at the front tip, the ventral margin nearly
    // straight back from it, the dorsal rising to a hump and rounding
    // over the broad hind end.
    return [
      [0.5, -0.3],
      [0.3, -0.12],
      [0.05, -0.02],
      [-0.18, 0],
      [-0.4, -0.12],
      [-0.5, -0.42],
      [-0.45, -0.74],
      [-0.25, -0.95],
      [0, -1],
      [0.22, -0.86],
      [0.4, -0.6],
      [0.48, -0.42],
    ].map(([x, z]) => [x!, z! * H]);
  }
  if (s.outline === "pectinate") {
    // A scallop: a straight hinge out to the ears' tips, down each
    // ear's edge, and round the fan.
    const [ea, ep] = s.ears;
    const r = H;
    const fan: Vec[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = lerp(-0.2, Math.PI + 0.2, i / 12);
      fan.push([0.5 * libm.cos(a), -r * 0.52 - r * 0.48 * libm.sin(a)]);
    }
    const front: Vec[] = s.notch
      ? [
          [ea, 0],
          [ea, -0.06 * H],
          [ea * 0.6, -0.16 * H],
          [ea * 0.75, -0.2 * H],
        ]
      : [
          [ea, 0],
          [ea * 0.95, -0.12 * H],
          [ea * 0.75, -0.22 * H],
        ];
    return [
      [0, 0],
      [ea * 0.5, 0],
      ...front,
      ...fan.slice(1, -1),
      [-ep * 0.8, -0.22 * H],
      [-ep, -0.08 * H],
      [-ep, 0],
      [-ep * 0.5, 0],
    ];
  }
  if (s.outline === "pteriid") {
    // A pearl oyster: round below a straight hinge, the beak toward its
    // front; ahead of it a small ear over the byssal notch, the front
    // margin bulging out well beyond the ear's tip, and behind it the
    // hinge running back to a short ear, where the back margin falls
    // at about a right angle to it.
    const [ea, ep] = s.ears;
    const u = 0.12;
    const disc: Vec[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = lerp(-0.62, Math.PI + 0.3, i / 10);
      disc.push([0.5 * libm.cos(a), -0.5 * H - 0.5 * H * libm.sin(a)]);
    }
    const front: Vec[] = s.notch
      ? [
          [u + ea, -0.01 * H],
          [u + ea * 1.05, -0.06 * H],
          [u + ea * 0.75, -0.11 * H],
          [u + ea * 0.95, -0.16 * H],
        ]
      : [
          [u + ea, -0.01 * H],
          [u + ea * 1.2, -0.1 * H],
        ];
    return [
      [u, 0],
      [u + ea * 0.5, 0],
      ...front,
      ...disc,
      [u - ep * 1.07, -0.12 * H],
      [u - ep, -0.01 * H],
      [u - ep * 0.5, 0],
    ];
  }
  // An oval: the beak forward of the middle, the front shorter and
  // rounder than the back.
  const u = 0.5 - s.umbo;
  return [
    [u, 0],
    [u + 0.14, -0.06],
    [0.46, -0.3],
    [0.5, -0.48],
    [0.4, -0.78],
    [0.15, -0.97],
    [-0.12, -1],
    [-0.38, -0.86],
    [-0.5, -0.6],
    [-0.46, -0.3],
    [-0.3, -0.1],
    [u - 0.14, -0.02],
  ].map(([x, z]) => [x!, z! * H]);
}

const VALVES = new Map<string, Valve>();

/** A valve's surface point: margin point `u` (0 to 1 round it) grown to `lambda` of its size, `side` -1 for the right valve, 1 for the left. */
export function valvePoint(
  v: Valve,
  u: number,
  lambda: number,
  side: -1 | 1,
): V3 {
  const n = v.margin.length;
  const x = (((u % 1) + 1) % 1) * n;
  const i = Math.floor(x);
  const t = x - i;
  const a = v.margin[i % n]!;
  const b = v.margin[(i + 1) % n]!;
  const mx = lerp(a[0], b[0], t) * lambda;
  const mz = lerp(a[1], b[1], t) * lambda;
  // Each earlier edge is turned about the hinge by how much less it had grown.
  const turn = -libm.log(Math.max(lambda, 1e-9)) / v.k;
  const rib =
    (v.shape.outline === "pteriid" ? ROW_RELIEF : RIB_RELIEF) *
    lambda *
    lerp(v.relief[i % n] ?? 0, v.relief[(i + 1) % n] ?? 0, t);
  return [
    mx,
    side * (-mz * libm.sin(turn) * v.swell + rib),
    mz * libm.cos(turn),
  ];
}

/**
 * A valve of these measures: its margin from the outline's points, the
 * hinge turned level, and the spiral's rate solved so the valve is as
 * deep as measured.
 */
export function valveOf(s: ValveShape): Valve {
  const key = JSON.stringify(s);
  const hit = VALVES.get(key);
  if (hit !== undefined) {
    return hit;
  }
  // Finer where ribs wave the margin, a dozen points or more to each.
  let pts = closedCurve(marginPoints(s), s.ribs > 0 ? 720 : 240);
  // Start the margin at the umbo, the point nearest the first control point.
  const first = marginPoints(s)[0]!;
  let at = 0;
  let best = Infinity;
  pts.forEach((p, i) => {
    const d = Math.hypot(p[0] - first[0], p[1] - first[1]);
    if (d < best) {
      best = d;
      at = i;
    }
  });
  pts = [...pts.slice(at), ...pts.slice(0, at)];
  const o = pts[0]!;
  pts = pts.map((p) => [p[0] - o[0], p[1] - o[1]]);
  // Turn it so the hinge, the line from the umbo above all the rest, is level.
  let tilt = 0;
  for (const [x, z] of pts) {
    if (x < -0.02) {
      tilt = Math.max(tilt, libm.atan2(z, -x));
    }
  }
  const [c, sn] = [libm.cos(tilt), libm.sin(tilt)];
  pts = pts.map(([x, z]) => [x * c - z * sn, x * sn + z * c]);
  // Ribs: the margin crenulated, a rib to each crest, across the fan.
  const angles = pts.map(([x, z]) => libm.atan2(z, x));
  const below =
    (s.outline === "pectinate" ? 0.24 : s.outline === "pteriid" ? 0.2 : 0.04) *
    s.height;
  const disc = angles.filter((_, i) => pts[i]![1] < -below);
  const lo = Math.min(...disc);
  const hi = Math.max(...disc);
  // Each rib's crest, a cosine across the fan, eased in at its ends.
  const relief = pts.map(([, z], i) => {
    if (s.ribs <= 0 || z > -below) {
      return 0;
    }
    const f = (angles[i]! - lo) / (hi - lo);
    const ease = Math.min(1, f / 0.03, (1 - f) / 0.03);
    return Math.max(0, ease) * libm.cos(f * s.ribs * TAU);
  });
  if (s.ribs > 0) {
    // The margin lobed where the crests reach it.
    pts = pts.map(([x, z], i) => {
      const g = 1 + 0.006 * relief[i]!;
      return [x * g, z * g];
    });
  }
  const deepest = (k: number): number => {
    let d = 0;
    for (const [, z] of pts) {
      for (let j = 1; j < 40; j++) {
        const lam = j / 40;
        const turn = -libm.log(lam) / k;
        d = Math.max(d, -z * lam * libm.sin(Math.min(turn, Math.PI / 2)));
      }
    }
    return d;
  };
  // Deeper for a slower turn: find k so the valve is as deep as measured.
  let [a, b] = [0.2, 20];
  for (let i = 0; i < 60; i++) {
    const m = Math.sqrt(a * b);
    if (deepest(m) > s.depth) {
      a = m;
    } else {
      b = m;
    }
  }
  // No slower than a half turn from a hundredth of the size, so the
  // beak curls but never coils.
  const least = libm.log(100) / Math.PI;
  const k = Math.max(least, Math.sqrt(a * b));
  const v: Valve = {
    shape: s,
    margin: pts,
    k,
    tilt,
    fan: [lo, hi],
    swell: s.depth / deepest(k),
    relief,
  };
  VALVES.set(key, v);
  return v;
}

/** The colors a valve is painted in. */
export interface ValvePaint {
  readonly shell: string;
  readonly shade: string;
  readonly light: string;
  readonly line: string;
  /** The ribs' crests, drawn over the shell where they catch the light. */
  readonly rib: string;
  readonly inside: string;
  /** Concentric growth lines, and how many. */
  readonly growth: number;
}

/** The tones under which a valve's shade steps darker. */
export const VALVE_SHADE: readonly number[] = [0.3, 0.2, 0.12, 0.05];

/** The tones over which a valve's light steps brighter. */
export const VALVE_LIGHT: readonly number[] = [0.6, 0.7, 0.8];

/** A valve as the camera sees it, in its own frame. */
export interface ValveDrawing {
  /** The outside, where it faces the viewer, and the inside, where it does. */
  readonly outer: Vec[][];
  readonly inner: Vec[][];
  /** The shade, in steps from its edge to its darkest, each laid over the last. */
  readonly shade: Vec[][][];
  /** The light, in steps from its edge to its brightest. */
  readonly light: Vec[][][];
  readonly ribs: Vec[][];
  readonly growth: Vec[][];
  readonly ears: Vec[][];
  /** The margin on the page, round from the umbo. */
  readonly margin: Vec[];
  readonly umbo: Vec;
  /** How near the viewer the valve's middle is. */
  readonly depth: number;
}

const LAMBDA = 0.004;
const VALVE_DRAWN = new Map<string, ValveDrawing>();

/** A valve's surface as a sheet: columns round its margin, rows out from the umbo. */
export function valveSheet(v: Valve, side: -1 | 1, ribbed = true): Sheet {
  const as = ribbed ? v : { ...v, relief: [] };
  return { at: (u, w) => valvePoint(as, u, libm.pow(LAMBDA, 1 - w), side) };
}

export function drawValve(
  v: Valve,
  k: Look,
  side: -1 | 1,
  paint: ValvePaint,
): ValveDrawing {
  const key = JSON.stringify([v.shape, k, side, paint]);
  const hit = VALVE_DRAWN.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const sheet = valveSheet(v, side);
  // The sheet's normal points out of the valve where it bulges out.
  const probe = normalOf(sheet, 0.5, 0.6);
  const out = probe[1] * side > 0 ? 1 : -1;
  const oriented: Sheet = {
    at: sheet.at,
    normal: (u, w) => scale3(normalOf(sheet, u, w), out),
  };
  // Ribbed, finely enough round the margin that each rib is several columns.
  const fine = v.shape.ribs > 0 ? Math.max(144, v.shape.ribs * 20) : 144;
  const shaded = sampled(k, oriented, 0, 1, fine, () => [0, 1], 30);
  const smooth = valveSheet(v, side, false);
  // Which side of the valve shows, outside or in, is the smooth valve's:
  // a rib's far flank turned from the viewer is hidden by the crest
  // before it, not a glimpse of the inside. The ribs shade it only.
  const g =
    v.shape.ribs > 0
      ? {
          ...shaded,
          toward: sampled(
            k,
            {
              at: sheet.at,
              normal: (u, w) => scale3(normalOf(smooth, u, w), out),
            },
            0,
            1,
            fine,
            () => [0, 1],
            30,
          ).toward,
        }
      : shaded;
  const tol = 0.0006;
  const R = (f: Field): Vec[][] =>
    regions(g, f, 0.35).map((p) => thinned(p, tol));
  const [lo, hi] = v.fan;
  const angleOf = (u: number): number => {
    const p = valvePoint(v, u, 1, side);
    return libm.atan2(p[2], p[0]);
  };
  const ribPhase = (u: number): number =>
    ((angleOf(u) - lo) / (hi - lo)) * v.shape.ribs;
  const outer = R((i) => g.toward[i]!);
  const inner = R((i) => -g.toward[i]!);
  // The shade deepens in steps, so the turn from light shows no edge.
  const shade = VALVE_SHADE.map((t) =>
    R((i) => Math.min(g.toward[i]!, t - g.tone[i]!)),
  );
  const light = VALVE_LIGHT.map((t) =>
    R((i) => Math.min(g.toward[i]!, g.tone[i]! - t)),
  );
  // A pearl oyster's rows are of spines, so its stripes are broken
  // where each scale's spine began.
  const ribs =
    v.shape.ribs === 0
      ? []
      : v.shape.outline === "pteriid"
        ? R((i, u, w) =>
            Math.min(
              g.toward[i]!,
              w - 0.3,
              libm.cos(TAU * ribPhase(u)) - 0.7,
              libm.cos(TAU * 7 * w) + 0.2,
            ),
          )
        : R((i, u, w) =>
            Math.min(g.toward[i]!, w - 0.3, libm.cos(TAU * ribPhase(u)) - 0.8),
          );
  const ears =
    v.shape.outline === "pectinate"
      ? R((i, u) => {
          const a = angleOf(u);
          return Math.min(g.toward[i]!, Math.max(a - hi, lo - a));
        })
      : [];
  const growth: Vec[][] = [];
  for (let j = 1; j <= paint.growth; j++) {
    // Growth lines crowd toward the margin, as growth slows with age.
    const w =
      1 -
      libm.pow(j / (paint.growth + 1), 1.6) * 0.75 +
      0.012 * libm.sin(j * 7.1);
    growth.push(
      ...curveOn(
        k,
        oriented,
        (t) => [t, w],
        Math.max(160, fine * 1.5),
        (u, ww) => towardOn(g, u, ww) > 0,
      ),
    );
  }
  const round = Math.max(240, fine * 1.5);
  const margin = Array.from({ length: round }, (_, i) =>
    onPage(k, valvePoint(v, i / round, 1, side)),
  );
  const mid = valvePoint(v, 0.5, 0.5, side);
  const drawing: ValveDrawing = {
    outer,
    inner,
    shade,
    light,
    ribs,
    growth,
    ears,
    margin,
    umbo: onPage(k, valvePoint(v, 0, LAMBDA * 4, side)),
    depth: nearness(k, mid),
  };
  if (VALVE_DRAWN.size > 64) {
    VALVE_DRAWN.clear();
  }
  VALVE_DRAWN.set(key, drawing);
  return drawing;
}
