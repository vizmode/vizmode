/**
 * Drawing in 3D: the camera components project through, and the standard
 * 3D components, Surface, Points and Axes3D.
 *
 * The three share one world, x to the right, y away and z up, in the
 * units their formulas give, and one camera, set by yaw, pitch, dist and
 * scale. The world origin projects to each node's own origin, and every
 * node's box is centered on it, so three nodes given the same camera and
 * placed at the same point draw one picture.
 */

import {
  BACKGROUND,
  PALETTE,
  formatColor,
  lerpColor,
  parseColor,
} from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, MathElement, PathElement } from "./element.ts";
import { suggest } from "./evaluate.ts";
import type { Env, Expr, Value } from "./expr.ts";
import { ExprError, dependencies, evaluate, parse } from "./expr.ts";
import { RenderError, messageOf } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

export type Vec3 = readonly [number, number, number];

/**
 * A perspective camera for drawing 3D in a component: world x to the
 * right, y away from the viewer, z up. yaw turns around z and pitch tilts
 * down onto the scene, both in degrees; dist sets the perspective (the
 * camera's distance in world units) and scale the size on screen.
 * project gives screen x, y and a depth for the element's depth, so that
 * nearer things cover farther ones. scaleAt gives the screen size of one
 * world unit at a depth, for sizing dots and heads by their distance.
 */
export function camera3d(
  o: { yaw?: number; pitch?: number; dist?: number; scale?: number } = {},
): {
  project(p: Vec3): [number, number, number];
  point(p: Vec3): Vec;
  scaleAt(depth: number): number;
} {
  const a = ((o.yaw ?? 30) * Math.PI) / 180;
  const e = ((o.pitch ?? 25) * Math.PI) / 180;
  const dist = o.dist ?? 20;
  const scale = o.scale ?? 1;
  const ca = libm.cos(a);
  const sa = libm.sin(a);
  const ce = libm.cos(e);
  const se = libm.sin(e);
  const scaleAt = (depth: number) =>
    (dist / Math.max(0.05, dist + depth)) * scale;
  const project = (p: Vec3): [number, number, number] => {
    const xr = p[0] * ca - p[1] * sa;
    const yr = p[0] * sa + p[1] * ca;
    const depth = yr * ce - p[2] * se;
    const up = yr * se + p[2] * ce;
    const s = scaleAt(depth);
    return [xr * s, up * s, depth];
  };
  return {
    project,
    point: (p) => {
      const q = project(p);
      return [q[0], q[1]];
    },
    scaleAt,
  };
}

/**
 * The box of a 3D drawing at the view's pitch, whatever its yaw, centered
 * on the origin. A fixed box keeps turning in yaw from moving the node's
 * neighbors, and a centered one keeps the world origin where the node is
 * placed, so drawings with the same camera line up.
 *
 * Turning in yaw swings a point at distance r from the z axis around it,
 * so its rotated y runs over [-r, r]. Its screen height is a ratio of two
 * functions linear in that y, which is monotonic, so its extremes are at
 * the two ends and exact. Its screen x is at most r, magnified as much as
 * the point's nearest approach to the camera allows.
 */
export function yawBox(view: View): {
  add(x: number, y: number, z: number): void;
  box(pad: number): [number, number, number, number];
} {
  const e = (view.pitch * Math.PI) / 180;
  const ce = libm.cos(e);
  const se = libm.sin(e);
  const s = (depth: number) => view.dist / Math.max(0.05, view.dist + depth);
  let w = 0;
  let v = 0;
  return {
    add(x, y, z) {
      const r = Math.hypot(x, y);
      for (const yr of [r, -r]) {
        v = Math.max(v, Math.abs((yr * se + z * ce) * s(yr * ce - z * se)));
      }
      w = Math.max(w, r * s(-r * Math.abs(ce) - z * se));
    },
    box(pad) {
      const bw = w * view.scale + pad;
      const bv = v * view.scale + pad;
      return [-bw, -bv, bw, bv];
    },
  };
}

// ----- Formulas ---------------------------------------------------------------

/**
 * Compiles a formula prop into a function of its local variables (x and y
 * for a Surface, i and n for Points). Every other name must be a param of
 * the beat; each is read once, through ctx.params, so the evaluator knows
 * the node reads it and redraws the node when it animates. Problems name
 * the prop and say what is wrong with the formula, for the author.
 */
export function formula(
  src: string,
  prop: string,
  locals: readonly string[],
  ctx: RenderContext,
): (...args: number[]) => number {
  let e: Expr;
  try {
    e = parse(src);
  } catch (err) {
    throw new RenderError(formulaProblem(src, err), prop);
  }
  const deps = dependencies(e);
  const anchor = [...deps.nodes][0];
  if (anchor !== undefined) {
    throw new RenderError(
      `formula "${src}" reads @${anchor}; a formula reads only ${[...locals, "params"].join(", ")}`,
      prop,
    );
  }
  const scope: Record<string, Value> = {};
  for (const name of deps.params) {
    if (locals.includes(name)) {
      continue;
    }
    const value = ctx.params[name];
    if (value === undefined) {
      throw new RenderError(
        `formula "${src}" reads "${name}", which is not ${names(locals)}, nor a param declared in the beat's "params"${suggest(name, [...locals, ...Object.keys(ctx.params)])}`,
        prop,
      );
    }
    scope[name] = value;
  }
  const env: Env = {
    param: (name) => scope[name],
    ref: () => {
      throw new ExprError("a formula cannot read anchors");
    },
  };
  return (...args: number[]) => {
    for (let k = 0; k < locals.length; k++) {
      scope[locals[k]!] = args[k]!;
    }
    let v: Value;
    try {
      v = evaluate(e, env);
    } catch (err) {
      throw new RenderError(formulaProblem(src, err), prop);
    }
    if (typeof v !== "number") {
      throw new RenderError(
        `formula "${src}" gives ${JSON.stringify(v)}, not a number`,
        prop,
      );
    }
    return v;
  };
}

function formulaProblem(src: string, err: unknown): string {
  const col =
    err instanceof ExprError && err.column !== undefined
      ? ` at column ${err.column}`
      : "";
  return `formula "${src}"${col}: ${messageOf(err)}`;
}

function names(locals: readonly string[]): string {
  return locals.length === 1
    ? locals[0]!
    : `${locals.slice(0, -1).join(", ")} or ${locals.at(-1)!}`;
}

// ----- Colormaps --------------------------------------------------------------

export type ColormapName = "height" | "diverging" | "viridis";

const VIRIDIS = [
  "#440154",
  "#472d7b",
  "#3b528b",
  "#2c728e",
  "#21918c",
  "#28ae80",
  "#5ec962",
  "#addc30",
  "#fde725",
];

/**
 * Colors are drawn from a table of this many steps. It is finer than the
 * eye separates on a line, and it keeps the number of distinct colors a
 * surface animating every frame hands the renderer small, since the
 * renderer remembers the paint of every color it has seen.
 */
const STEPS = 64;

/**
 * A colormap as a function from a value to a color. "height" runs one
 * color from faded (toward the background) at the low end to light at
 * the high end. "diverging" is centered on zero, blue below and red above
 * through white, scaled by the larger of the two ends so equal values
 * either side of zero get equal strength. "viridis" is the perceptually
 * uniform map, dark purple to yellow. Values beyond the range take the
 * color of its end.
 */
function colormap(
  name: ColormapName,
  base: string,
  lo: number,
  hi: number,
): (v: number) => string {
  const table = colorTable(name, base);
  let from = lo;
  let span = hi - lo;
  if (name === "diverging") {
    const m = Math.max(Math.abs(lo), Math.abs(hi));
    from = -m;
    span = 2 * m;
  }
  return (v) => {
    const t = span > 0 ? (v - from) / span : 0.5;
    return table[Math.round(Math.min(1, Math.max(0, t)) * STEPS)]!;
  };
}

const tables = new Map<string, readonly string[]>();

/** A colormap's colors at STEPS + 1 even steps, low to high. */
function colorTable(name: ColormapName, base: string): readonly string[] {
  const id = name === "height" ? `height ${base}` : name;
  let table = tables.get(id);
  if (table === undefined) {
    const stops =
      name === "viridis"
        ? VIRIDIS
        : name === "diverging"
          ? [PALETTE.blue!, PALETTE.white!, PALETTE.red!]
          : [
              mixHex(base, BACKGROUND, 0.72),
              base,
              mixHex(base, PALETTE.white!, 0.5),
            ];
    const rgba = stops.map((c) => parseColor(c));
    table = Array.from({ length: STEPS + 1 }, (_, k) => {
      const u = (k / STEPS) * (rgba.length - 1);
      const at = Math.min(rgba.length - 2, Math.floor(u));
      return formatColor(lerpColor(rgba[at]!, rgba[at + 1]!, u - at));
    });
    tables.set(id, table);
  }
  return table;
}

function mixHex(a: string, b: string, t: number): string {
  return formatColor(lerpColor(parseColor(a), parseColor(b), t));
}

/** The low and high ends of the finite values, or undefined if none are. */
function extent(values: ArrayLike<number>): [number, number] | undefined {
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < values.length; k++) {
    const v = values[k]!;
    if (Number.isFinite(v)) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  return lo <= hi ? [lo, hi] : undefined;
}

// ----- Shared props -----------------------------------------------------------

const range = z
  .tuple([z.number(), z.number()])
  .refine(([a, b]) => a < b, "a range runs from low to high: [min, max]");

export const view = {
  /** Degrees around the vertical axis. */
  yaw: z.number().default(30),
  /** Degrees of tilt down onto the ground plane. */
  pitch: z.number().default(25),
  /** The camera's distance, in world units: smaller is more perspective. */
  dist: z.number().positive().default(20),
  /** Scene units per world unit at the origin. */
  scale: z.number().positive().default(1),
};

export interface View {
  readonly yaw: number;
  readonly pitch: number;
  readonly dist: number;
  readonly scale: number;
}

const colormapSchema = z.enum(["height", "diverging", "viridis"]);

// ----- Surface ----------------------------------------------------------------

/** What a Surface's grid evaluated to, shared by render and bounds. */
interface Grid {
  readonly nx: number;
  readonly ny: number;
  /** Heights, row by row (y), each row nx + 1 long; NaN where undefined. */
  readonly h: Float64Array;
  readonly lo: number;
  readonly hi: number;
}

const grids = new WeakMap<object, Grid>();

/**
 * Each line of the wireframe is drawn in about this many runs, each one
 * mark of one color and one depth. Ten keeps a 32 by 32 surface near 700
 * marks, and the color steps between runs no larger than those between
 * neighboring lines.
 */
const RUNS_PER_LINE = 10;

const surfaceProps = z.object({
  f: z.string(),
  x: range.default([-2, 2]),
  y: range.default([-2, 2]),
  grid: z
    .union([
      z.number().int().min(1).max(80),
      z.tuple([
        z.number().int().min(1).max(80),
        z.number().int().min(1).max(80),
      ]),
    ])
    .default(24),
  z: range.optional(),
  colormap: colormapSchema.default("height"),
  color: z.string().default("blue"),
  width: z.number().nonnegative().default(0.022),
  ...view,
});

type SurfaceProps = z.infer<typeof surfaceProps>;

function surfaceGrid(p: SurfaceProps, ctx: RenderContext): Grid {
  const cached = grids.get(p);
  if (cached !== undefined) {
    return cached;
  }
  const [nx, ny] = typeof p.grid === "number" ? [p.grid, p.grid] : p.grid;
  const f = formula(p.f, "f", ["x", "y"], ctx);
  const h = new Float64Array((nx + 1) * (ny + 1));
  for (let j = 0; j <= ny; j++) {
    const y = p.y[0] + ((p.y[1] - p.y[0]) * j) / ny;
    for (let i = 0; i <= nx; i++) {
      const x = p.x[0] + ((p.x[1] - p.x[0]) * i) / nx;
      const v = f(x, y);
      h[j * (nx + 1) + i] = Number.isFinite(v) ? v : NaN;
    }
  }
  const data = extent(h);
  if (data === undefined) {
    throw new RenderError(
      `formula "${p.f}" is not a finite number anywhere on the grid`,
      "f",
    );
  }
  const grid = { nx, ny, h, lo: data[0], hi: data[1] };
  grids.set(p, grid);
  return grid;
}

export const Surface = component({
  describe:
    'A wireframe surface z = f(x, y), its lines colored by height. f is a formula in x, y and the scene\'s params ("amp * sin(x) * cos(y)"); animating a param it reads moves the surface. colormap: "height" (color, faded low to light high), "diverging" (blue below zero, white at zero, red above) or "viridis"; z fixes the range the colors span, otherwise the data\'s. grid is the cells along each side (or [nx, ny]). yaw and pitch (degrees), dist and scale (scene units per world unit) are the camera, for params and "orbit" to turn. The world origin sits at the node\'s center.',
  props: surfaceProps,
  render: (p, ctx) => {
    const g = surfaceGrid(p, ctx);
    const cam = camera3d(p);
    const zr = p.z ?? [g.lo, g.hi];
    const tone = colormap(p.colormap, p.color, zr[0], zr[1]);
    const row = g.nx + 1;
    const sx = new Float64Array(g.h.length);
    const sy = new Float64Array(g.h.length);
    const sd = new Float64Array(g.h.length);
    for (let j = 0; j <= g.ny; j++) {
      const y = p.y[0] + ((p.y[1] - p.y[0]) * j) / g.ny;
      for (let i = 0; i <= g.nx; i++) {
        const k = j * row + i;
        const x = p.x[0] + ((p.x[1] - p.x[0]) * i) / g.nx;
        const q = cam.project([x, y, g.h[k]!]);
        sx[k] = q[0];
        sy[k] = q[1];
        sd[k] = q[2];
      }
    }
    const out: Element[] = [];
    // One run of a grid line: the points at indices from, from + step,
    // ..., count of them. Undefined heights break the line.
    const run = (
      key: string,
      from: number,
      step: number,
      count: number,
      edge: boolean,
    ) => {
      const b = new P.PathBuilder();
      let heights = 0;
      let depths = 0;
      let used = 0;
      let open = false;
      for (let m = 0; m < count; m++) {
        const k = from + m * step;
        const v = g.h[k]!;
        if (Number.isNaN(v)) {
          open = false;
          continue;
        }
        if (open) {
          b.lineTo(sx[k]!, sy[k]!);
        } else {
          b.moveTo(sx[k]!, sy[k]!);
          open = true;
        }
        heights += v;
        depths += sd[k]!;
        used++;
      }
      const d = b.build();
      if (d.length === 0) {
        return;
      }
      out.push({
        kind: "path",
        key,
        d,
        color: tone(heights / used),
        width: edge ? p.width * 1.6 : p.width,
        depth: depths / used,
      } satisfies PathElement);
    };
    // Rows run along x at each grid y, keyed by row and first column;
    // columns run along y at each grid x, keyed by column and first row.
    const cx = Math.max(1, Math.round(g.nx / RUNS_PER_LINE));
    const cy = Math.max(1, Math.round(g.ny / RUNS_PER_LINE));
    for (let j = 0; j <= g.ny; j++) {
      for (let i0 = 0; i0 < g.nx; i0 += cx) {
        const count = Math.min(cx, g.nx - i0) + 1;
        run(`r${j}c${i0}`, j * row + i0, 1, count, j === 0 || j === g.ny);
      }
    }
    for (let i = 0; i <= g.nx; i++) {
      for (let j0 = 0; j0 < g.ny; j0 += cy) {
        const count = Math.min(cy, g.ny - j0) + 1;
        run(`c${i}r${j0}`, j0 * row + i, row, count, i === 0 || i === g.nx);
      }
    }
    return out;
  },
  bounds: (p, ctx) => {
    const g = surfaceGrid(p, ctx);
    const b = yawBox(p);
    for (let j = 0; j <= g.ny; j++) {
      const y = p.y[0] + ((p.y[1] - p.y[0]) * j) / g.ny;
      for (let i = 0; i <= g.nx; i++) {
        const v = g.h[j * (g.nx + 1) + i]!;
        if (!Number.isNaN(v)) {
          b.add(p.x[0] + ((p.x[1] - p.x[0]) * i) / g.nx, y, v);
        }
      }
    }
    return b.box(p.width);
  },
});

// ----- Points -----------------------------------------------------------------

interface Cloud {
  /** World positions, three to a point; NaN where a formula is not finite. */
  readonly at: Float64Array;
  /** The value each point is colored by, when the points are colormapped. */
  readonly by: Float64Array | undefined;
}

const clouds = new WeakMap<object, Cloud>();

const pointsProps = z.object({
  n: z.number().int().min(1).max(5000).default(24),
  x: z.string().default("cos(2 * PI * i / n)"),
  y: z.string().default("sin(2 * PI * i / n)"),
  z: z.string().default("0"),
  color: z.string().default("yellow"),
  size: z.number().positive().default(0.07),
  colorBy: z.string().optional(),
  colormap: colormapSchema.optional(),
  colorRange: range.optional(),
  fog: z.number().min(0).max(1).default(0.5),
  ...view,
});

type PointsProps = z.infer<typeof pointsProps>;

function cloud(p: PointsProps, ctx: RenderContext): Cloud {
  const cached = clouds.get(p);
  if (cached !== undefined) {
    return cached;
  }
  const locals = ["i", "n"];
  const fx = formula(p.x, "x", locals, ctx);
  const fy = formula(p.y, "y", locals, ctx);
  const fz = formula(p.z, "z", locals, ctx);
  const fc =
    p.colorBy === undefined
      ? undefined
      : formula(p.colorBy, "colorBy", locals, ctx);
  const at = new Float64Array(p.n * 3);
  // Points are colormapped when either colorBy or colormap is given; by
  // the point's z unless colorBy says otherwise.
  const by =
    fc !== undefined || p.colormap !== undefined
      ? new Float64Array(p.n)
      : undefined;
  for (let i = 0; i < p.n; i++) {
    at[i * 3] = fx(i, p.n);
    at[i * 3 + 1] = fy(i, p.n);
    at[i * 3 + 2] = fz(i, p.n);
    if (by !== undefined) {
      by[i] = fc === undefined ? at[i * 3 + 2]! : fc(i, p.n);
    }
  }
  const c = { at, by };
  clouds.set(p, c);
  return c;
}

export const Points = component({
  describe:
    'A cloud of n dots in 3D, drawn farthest first. x, y and z are formulas in the index i (0 to n - 1), n and the scene\'s params; the default is a ring. size is a dot\'s radius at the origin\'s distance, nearer dots larger; fog fades the farthest by that much (0 for none). Colored by color, or through colormap ("height", "diverging", "viridis") by colorBy, a formula in i, n and params (the point\'s z by default), across colorRange (the values\' range by default). Camera props as for Surface. Anchors: p0, p1, ... each point.',
  props: pointsProps,
  render: (p, ctx) => {
    const c = cloud(p, ctx);
    const cam = camera3d(p);
    let tone: ((v: number) => string) | undefined;
    if (c.by !== undefined) {
      const r = p.colorRange ?? extent(c.by) ?? [0, 1];
      tone = colormap(p.colormap ?? "height", p.color, r[0], r[1]);
    }
    // Farther points fade by up to fog, across the cloud's own depth: its
    // reach from the origin, which turning does not change, so the fading
    // stays put as the view turns.
    let reach = 0;
    for (let i = 0; i < p.n; i++) {
      const r = Math.hypot(c.at[i * 3]!, c.at[i * 3 + 1]!, c.at[i * 3 + 2]!);
      if (Number.isFinite(r)) {
        reach = Math.max(reach, r);
      }
    }
    const out: Element[] = [];
    for (let i = 0; i < p.n; i++) {
      const w: Vec3 = [c.at[i * 3]!, c.at[i * 3 + 1]!, c.at[i * 3 + 2]!];
      if (!w.every(Number.isFinite)) {
        continue;
      }
      const q = cam.project(w);
      const far = reach > 0 ? (q[2] + reach) / (2 * reach) : 0;
      const v = c.by?.[i];
      out.push({
        kind: "path",
        key: `p${i}`,
        d: P.circle(0, 0, (p.size * cam.scaleAt(q[2])) / p.scale),
        at: [q[0], q[1]],
        depth: q[2],
        fill:
          tone !== undefined && v !== undefined && Number.isFinite(v)
            ? tone(v)
            : p.color,
        // A rim in the background's color keeps overlapping dots apart.
        stroke: "background",
        width: p.size * 0.18,
        opacity: 1 - p.fog * Math.min(1, Math.max(0, far)),
      });
    }
    return out;
  },
  anchors: (p, ctx) => {
    const c = cloud(p, ctx);
    const cam = camera3d(p);
    const out: Record<string, Vec> = {};
    for (let i = 0; i < p.n; i++) {
      const w: Vec3 = [c.at[i * 3]!, c.at[i * 3 + 1]!, c.at[i * 3 + 2]!];
      if (w.every(Number.isFinite)) {
        out[`p${i}`] = cam.point(w);
      }
    }
    return out;
  },
  bounds: (p, ctx) => {
    const c = cloud(p, ctx);
    const b = yawBox(p);
    for (let i = 0; i < p.n; i++) {
      const w = [c.at[i * 3]!, c.at[i * 3 + 1]!, c.at[i * 3 + 2]!] as const;
      if (w.every(Number.isFinite)) {
        b.add(w[0], w[1], w[2]);
      }
    }
    return b.box(p.size * 1.6);
  },
});

// ----- Axes3D -----------------------------------------------------------------

const axesProps = z.object({
  length: z
    .union([
      z.number().positive(),
      z.tuple([
        z.number().positive(),
        z.number().positive(),
        z.number().positive(),
      ]),
    ])
    .default(2),
  labels: z
    .tuple([z.string(), z.string(), z.string()])
    .default(["x", "y", "z"]),
  colors: z
    .tuple([z.string(), z.string(), z.string()])
    .default(["red", "green", "blue"]),
  negative: z.boolean().default(false),
  width: z.number().nonnegative().default(0.035),
  labelSize: z.number().positive().default(0.34),
  ...view,
});

type AxesProps = z.infer<typeof axesProps>;

function axisTips(p: AxesProps): [Vec3, Vec3, Vec3] {
  const [lx, ly, lz] =
    typeof p.length === "number" ? [p.length, p.length, p.length] : p.length;
  return [
    [lx, 0, 0],
    [0, ly, 0],
    [0, 0, lz],
  ];
}

const AXES = ["x", "y", "z"] as const;

export const Axes3D = component({
  describe:
    "An x/y/z triad of arrows, to show which way is which as the view turns. Each is length long (or [lx, ly, lz]), labeled with TeX at its tip, red, green and blue by default; negative: true also draws each axis back through the origin. Camera props as for Surface. Anchors: origin, x, y, z (the tips).",
  props: axesProps,
  render: (p) => {
    const cam = camera3d(p);
    const origin = cam.project([0, 0, 0]);
    const tips = axisTips(p);
    const out: Element[] = [];
    tips.forEach((tip, k) => {
      const name = AXES[k]!;
      const color = p.colors[k]!;
      const t = cam.project(tip);
      const dx = t[0] - origin[0];
      const dy = t[1] - origin[1];
      const len = Math.hypot(dx, dy);
      // The head shrinks with distance, and with the axis as it turns
      // toward the viewer, so a foreshortened axis never becomes all head.
      const head = Math.min((0.2 * cam.scaleAt(t[2])) / p.scale, len * 0.4);
      const u: Vec = len > 1e-9 ? [dx / len, dy / len] : [0, 1];
      const children: Element[] = [
        {
          kind: "path",
          key: "shaft",
          d: P.polyline([
            [origin[0], origin[1]],
            [t[0] - u[0] * head * 0.9, t[1] - u[1] * head * 0.9],
          ]),
        },
        {
          kind: "path",
          key: "head",
          d: P.polyline(
            [
              [t[0], t[1]],
              [
                t[0] - u[0] * head - u[1] * head * 0.55,
                t[1] - u[1] * head + u[0] * head * 0.55,
              ],
              [
                t[0] - u[0] * head + u[1] * head * 0.55,
                t[1] - u[1] * head - u[0] * head * 0.55,
              ],
            ],
            true,
          ),
          fill: "currentColor",
          stroke: null,
        },
      ];
      // The negative half lies on the other side of the origin, so it
      // sorts by its own depth rather than its axis's.
      if (p.negative) {
        const back = cam.project([-tip[0], -tip[1], -tip[2]]);
        out.push({
          kind: "path",
          key: `${name}Back`,
          d: P.polyline([
            [origin[0], origin[1]],
            [back[0], back[1]],
          ]),
          color,
          width: p.width,
          opacity: 0.55,
          depth: (origin[2] + back[2]) / 2,
        });
      }
      out.push({
        kind: "group",
        key: name,
        color,
        width: p.width,
        depth: (origin[2] + t[2]) / 2,
        children,
      });
      // Labels carry no depth, so they draw after every arrow, on top.
      const gap = p.labelSize * 0.95;
      const at: Vec =
        len > p.labelSize
          ? [t[0] + u[0] * gap, t[1] + u[1] * gap]
          : [t[0] + gap * 0.7, t[1] + gap * 0.7];
      out.push({
        kind: "math",
        key: `${name}Label`,
        tex: p.labels[k]!,
        size: p.labelSize,
        at,
        align: "center",
        valign: "middle",
        color,
      } satisfies MathElement);
    });
    return out;
  },
  anchors: (p) => {
    const cam = camera3d(p);
    const [x, y, zz] = axisTips(p).map((t) => cam.point(t));
    return { origin: cam.point([0, 0, 0]), x: x!, y: y!, z: zz! };
  },
  bounds: (p) => {
    const b = yawBox(p);
    for (const t of axisTips(p)) {
      b.add(t[0], t[1], t[2]);
      if (p.negative) {
        b.add(-t[0], -t[1], -t[2]);
      }
    }
    // Room for a label beyond each tip.
    return b.box(p.labelSize * 1.6);
  },
});
