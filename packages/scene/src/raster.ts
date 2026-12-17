/**
 * Per-pixel color: Raster, a field f(x, y) sampled to a grid of cells
 * or an image of values, colored through a colormap; and Colorbar, the
 * key that says what its colors mean.
 *
 * A raster is one mark holding its cells' colors, which every renderer
 * draws as one picture (svg.ts, the viewer's renderer), not a path per
 * cell: a 100 by 100 field would otherwise be ten thousand marks to
 * match, morph and lint on every frame. Its colors are computed here,
 * in the evaluator, so the viewer, resvg and the hosted engine are
 * given the same bytes and differ only in how they enlarge them.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import { parseColor } from "./color.ts";
import type { ColorStops, Coloring, ColormapName } from "./colormaps.ts";
import {
  COLORMAPS,
  COLORMAP_STEPS,
  colormapIndex,
  colormapTable,
  customColoring,
  isDiverging,
  namedColoring,
} from "./colormaps.ts";
import type { Element, Placement, RasterElement } from "./element.ts";
import { madeBy } from "./element.ts";
import { group, line, polygon, rect, text } from "./draw.ts";
import type { Expr } from "./expr.ts";
import { compileNumeric, dependencies, parse } from "./expr.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { formula } from "./three.ts";
import * as libm from "./libm.ts";

/** The most cells a raster has along a side. */
export const MAX_CELLS = 200;

const colormapSchema = z.enum(COLORMAPS);

const range = z
  .tuple([z.number(), z.number()])
  .refine(([a, b]) => a < b, "a range runs from low to high: [min, max]");

/**
 * An author's own colors in place of a colormap: plain colors spread
 * evenly over the range, or [value, color] pairs, each at its value.
 */
const colorsSchema = z
  .array(z.union([z.string(), z.tuple([z.number(), z.string()])]))
  .min(2);

/**
 * How a node colors its values: its own colors when given, else its
 * colormap, over the range from `lo` to `hi`. Throws a RenderError on
 * "colors" that cannot be read.
 */
function coloringOf(
  colormap: ColormapName,
  colors: ColorStops | undefined,
  lo: number,
  hi: number,
): Coloring {
  if (colors === undefined) {
    return namedColoring(colormap, lo, hi);
  }
  const made = customColoring(colors, lo, hi, parseColor);
  if (typeof made === "string") {
    throw new RenderError(made, "colors");
  }
  return made;
}

// ----- Coloring values -------------------------------------------------------

/**
 * Values colored as RGBA bytes, in the order given. A value that is not
 * finite is left clear, so a field undefined in places shows what lies
 * beneath.
 */
function colorValues(
  values: ArrayLike<number>,
  { table, at }: Coloring,
): Uint8Array {
  const out = new Uint8Array(values.length * 4);
  for (let i = 0; i < values.length; i++) {
    const t = at(values[i]!);
    if (Number.isNaN(t)) {
      continue;
    }
    const k = 4 * colormapIndex(t);
    out[4 * i] = table[k]!;
    out[4 * i + 1] = table[k + 1]!;
    out[4 * i + 2] = table[k + 2]!;
    out[4 * i + 3] = table[k + 3]!;
  }
  return out;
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

/**
 * A range to color by: the one given, or the values' own. A field of one
 * value everywhere gets a range around it, so it takes the map's middle.
 */
function colorRange(
  given: readonly [number, number] | undefined,
  values: ArrayLike<number>,
): [number, number] | undefined {
  if (given !== undefined) {
    return [given[0], given[1]];
  }
  const e = extent(values);
  if (e === undefined) {
    return undefined;
  }
  return e[0] < e[1] ? e : [e[0] - 1, e[0] + 1];
}

/**
 * A raster element of values, for a component's own drawing: `values`
 * as rows from the top, colored through a colormap over a range, the
 * values' own unless given, `width` by `height` scene units centered on
 * the element's origin. `colors`, plain colors spread over the range or
 * [value, color] pairs, stand in for the colormap. Cells show as
 * squares unless `smooth`.
 */
export function raster(
  values: readonly (readonly number[])[],
  opts: Placement & {
    width: number;
    height?: number;
    colormap?: ColormapName;
    colors?: ColorStops;
    range?: readonly [number, number];
    smooth?: boolean;
    opacity?: number;
  },
): RasterElement {
  const rows = values.length;
  const cols = values[0]?.length ?? 0;
  if (rows === 0 || cols === 0 || values.some((r) => r.length !== cols)) {
    throw new TypeError(
      `raster() takes rows of numbers, every row as long as the first; got ${rows} rows of lengths ${[...new Set(values.map((r) => r.length))].join(", ")}`,
    );
  }
  const flat = values.flat();
  const name = opts.colormap ?? "viridis";
  const r = colorRange(opts.range, flat) ?? [0, 1];
  const {
    width,
    height,
    colormap: _c,
    colors,
    range: _r,
    smooth,
    ...rest
  } = opts;
  let coloring: Coloring;
  try {
    coloring = coloringOf(name, colors, r[0], r[1]);
  } catch (err) {
    throw new TypeError(
      `raster(): colors: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return madeBy(
    {
      kind: "raster",
      cols,
      rows,
      pixels: colorValues(flat, coloring),
      width,
      height: height ?? (width * rows) / cols,
      smooth: smooth ?? false,
      ...rest,
    },
    "raster",
  );
}

// ----- Raster ----------------------------------------------------------------

const rasterProps = z.object({
  /** A formula in x, y and the scene's params, sampled at each cell's center. */
  f: z.string().optional(),
  /** Rows of numbers, the top row first: an image of values. */
  values: z.array(z.array(z.number())).optional(),
  /** The data's x and y ranges, left to right and bottom to top. */
  x: range.default([-1, 1]),
  y: range.default([-1, 1]),
  /** Cells along each side, or [across, down], for a formula. */
  grid: z
    .union([
      z.number().int().min(1).max(MAX_CELLS),
      z.tuple([
        z.number().int().min(1).max(MAX_CELLS),
        z.number().int().min(1).max(MAX_CELLS),
      ]),
    ])
    .default(64),
  width: z.number().positive().default(4),
  height: z.number().positive().optional(),
  colormap: colormapSchema.default("viridis"),
  /** The author's own colors, in place of the colormap. */
  colors: colorsSchema.optional(),
  /** The values the colormap spans; the data's own otherwise. */
  range: range.optional(),
  /** Blends neighboring cells; on for a formula, off for values. */
  smooth: z.boolean().optional(),
  /** A frame around it, in this color. */
  border: z.string().optional(),
  /** Named points in data coordinates, each an anchor: @heat.probe. */
  points: z
    .record(z.string(), z.object({ x: z.number(), y: z.number() }))
    .optional(),
});

type RasterProps = z.infer<typeof rasterProps>;

interface Sampled {
  readonly cols: number;
  readonly rows: number;
  readonly values: Float64Array;
  readonly width: number;
  readonly height: number;
}

const sampled = new WeakMap<object, Sampled>();

/**
 * A Raster's values, row by row from the top, and its size: sampled
 * from its formula at each cell's center, or as given. Shared by render
 * and anchors through the props object, which one evaluation reuses.
 */
function sample(p: RasterProps, ctx: RenderContext): Sampled {
  const cached = sampled.get(p);
  if (cached !== undefined) {
    return cached;
  }
  if ((p.f === undefined) === (p.values === undefined)) {
    throw new RenderError(
      p.f === undefined
        ? 'give "f", a formula in x and y such as "exp(-(x^2 + y^2))", or "values", rows of numbers from the top'
        : 'give "f" or "values", not both',
      p.f === undefined ? "f" : "values",
    );
  }
  let out: Sampled;
  if (p.values !== undefined) {
    const rows = p.values.length;
    const cols = p.values[0]?.length ?? 0;
    if (rows === 0 || cols === 0) {
      throw new RenderError("needs at least one row of numbers", "values");
    }
    if (rows > MAX_CELLS || cols > MAX_CELLS) {
      throw new RenderError(
        `has ${rows} rows of ${cols}; a raster holds at most ${MAX_CELLS} along a side`,
        "values",
      );
    }
    const ragged = p.values.findIndex((r) => r.length !== cols);
    if (ragged >= 0) {
      throw new RenderError(
        `row ${ragged} has ${p.values[ragged]!.length} numbers and row 0 has ${cols}; every row must be as long`,
        "values",
      );
    }
    const width = p.width;
    out = {
      cols,
      rows,
      values: Float64Array.from(p.values.flat()),
      width,
      height: p.height ?? (width * rows) / cols,
    };
  } else {
    const [cols, rows] = typeof p.grid === "number" ? [p.grid, p.grid] : p.grid;
    const values = sampleField(p.f!, p.x, p.y, cols, rows, ctx);
    const width = p.width;
    out = {
      cols,
      rows,
      values,
      width,
      height: p.height ?? (width * (p.y[1] - p.y[0])) / (p.x[1] - p.x[0]),
    };
  }
  sampled.set(p, out);
  return out;
}

/**
 * Fields sampled lately, by formula, ranges, grid and the values of
 * the params the formula reads. The player draws each moment twice,
 * the changes done and the changes in flight, with an animated param at
 * the same value in both, and a paused viewer draws the same moment
 * again; each finds the field here rather than sampling it again.
 */
const fields = new Map<string, Float64Array>();

/** How many sampled fields are kept, the least recently used dropped. */
const FIELDS_KEPT = 4;

const parsed = new Map<string, Expr | null>();

function parsedFormula(src: string): Expr | null {
  let e = parsed.get(src);
  if (e === undefined) {
    try {
      e = parse(src);
    } catch {
      // `formula` reports it, in the author's words.
      e = null;
    }
    parsed.set(src, e);
  }
  return e;
}

/**
 * A formula's values at each cell's center, row by row from the top;
 * NaN where it is not a finite number. A formula of numbers runs
 * compiled (`compileNumeric`); any other goes through `formula`, which
 * interprets it and words its errors.
 */
function sampleField(
  src: string,
  xr: readonly [number, number],
  yr: readonly [number, number],
  cols: number,
  rows: number,
  ctx: RenderContext,
): Float64Array {
  const e = parsedFormula(src);
  const vars = { x: 0, y: 0 };
  let f: ((x: number, y: number) => number) | undefined;
  let key: string | undefined;
  if (e !== null) {
    const deps = dependencies(e);
    // Reading each param through ctx.params is what tells the evaluator
    // the node reads it, so it is read even when the field is cached.
    const read: Record<string, number> = {};
    let numeric = deps.nodes.size === 0;
    for (const name of deps.params) {
      if (name === "x" || name === "y") {
        continue;
      }
      const v = ctx.params[name];
      if (typeof v === "number") {
        read[name] = v;
      } else {
        numeric = false;
      }
    }
    const compiled = numeric
      ? compileNumeric(e, (name) => {
          if (name === "x") {
            return () => vars.x;
          }
          if (name === "y") {
            return () => vars.y;
          }
          const v = read[name];
          return v === undefined ? undefined : () => v;
        })
      : undefined;
    if (compiled !== undefined) {
      f = (x, y) => {
        vars.x = x;
        vars.y = y;
        return compiled();
      };
      key = JSON.stringify([src, xr, yr, cols, rows, read]);
      const hit = fields.get(key);
      if (hit !== undefined) {
        fields.delete(key);
        fields.set(key, hit);
        return hit;
      }
    }
  }
  f ??= formula(src, "f", ["x", "y"], ctx);
  const values = new Float64Array(cols * rows);
  const [x0, x1] = xr;
  const [y0, y1] = yr;
  for (let j = 0; j < rows; j++) {
    const y = y1 - ((y1 - y0) * (j + 0.5)) / rows;
    for (let i = 0; i < cols; i++) {
      const v = f(x0 + ((x1 - x0) * (i + 0.5)) / cols, y);
      values[j * cols + i] = Number.isFinite(v) ? v : Number.NaN;
    }
  }
  if (key !== undefined) {
    fields.set(key, values);
    if (fields.size > FIELDS_KEPT) {
      fields.delete(fields.keys().next().value!);
    }
  }
  return values;
}

/** Where a point in data coordinates falls in the node's own. */
function placeData(p: RasterProps, s: Sampled, x: number, y: number): Vec {
  const [x0, x1] = p.x;
  const [y0, y1] = p.y;
  return [
    ((x - x0) / (x1 - x0) - 0.5) * s.width,
    ((y - y0) / (y1 - y0) - 0.5) * s.height,
  ];
}

export const Raster = component({
  describe:
    'Per-pixel color: a field f(x, y) sampled to a grid of cells, or "values", rows of numbers from the top (an image of values), colored through a colormap. f is a formula in x, y and the scene\'s params ("exp(-(x^2 + y^2) / (4 * t + 0.1))"); animating a param it reads moves the field. x and y are the data\'s ranges; grid the cells along each side (64; up to 200), or [across, down]. width (4) sizes it; height keeps the data\'s proportions unless given. colormap: "viridis" (dark purple to yellow), "magma" (black through red to pale yellow) or "diverging" (blue below zero, orange above, clear at zero and more opaque the larger the value, so where the field is nothing the page, or what lies beneath, shows: place a panel behind it for a ground of your own); colors, your own, in place of the colormap: [[-1, "#3b6fd1"], [0, "transparent"], [1, "#ffb347"]] puts each at its value, plain colors spread over the range; "transparent" or a color with alpha fades, keeping its neighbor\'s hue. range fixes the values the colors span, so a field that decays dims rather than rescaling, and a Colorbar with the same colormap or colors and range reads it. smooth blends cells (on for f, off for values, where each cell is a square). Each cell costs about 0.7 microseconds on a phone each time the field is sampled again, which is every frame while a param f reads moves: a field a clock moves wants few cells: smooth, about 6 across its finest ripple, and fewer ripples; a still one may have up to 200 a side. Values that are not finite are clear. points: named points in data coordinates, each an anchor (@heat.probe). Keyed parts: field, border.',
  props: rasterProps,
  render: (p, ctx) => {
    const s = sample(p, ctx);
    const r = colorRange(p.range, s.values);
    if (r === undefined) {
      throw new RenderError(
        p.f === undefined
          ? "holds no finite number"
          : `formula "${p.f}" is not a finite number anywhere on the grid`,
        p.f === undefined ? "values" : "f",
      );
    }
    const out: Element[] = [
      madeBy<RasterElement>(
        {
          kind: "raster",
          key: "field",
          cols: s.cols,
          rows: s.rows,
          pixels: colorValues(
            s.values,
            coloringOf(p.colormap, p.colors, r[0], r[1]),
          ),
          width: s.width,
          height: s.height,
          smooth: p.smooth ?? p.f !== undefined,
        },
        "raster",
      ),
    ];
    if (p.border !== undefined) {
      out.push(
        rect(s.width, s.height, {
          key: "border",
          color: p.border,
          width: 0.03,
        }),
      );
    }
    return out;
  },
  bounds: (p, ctx) => {
    const s = sample(p, ctx);
    return [-s.width / 2, -s.height / 2, s.width / 2, s.height / 2];
  },
  anchors: (p, ctx) => {
    if (p.points === undefined) {
      return {};
    }
    const s = sample(p, ctx);
    return Object.fromEntries(
      Object.entries(p.points).map(([name, q]) => [
        name,
        placeData(p, s, q.x, q.y),
      ]),
    );
  },
});

// ----- Colorbar --------------------------------------------------------------

const colorbarProps = z.object({
  colormap: colormapSchema.default("viridis"),
  /** The author's own colors, as its Raster's. */
  colors: colorsSchema.optional(),
  /** The values the bar spans, as its Raster's range; colors at values span theirs. */
  range: range.optional(),
  /** The bar's length and thickness, in scene units. */
  length: z.number().positive().default(3),
  thickness: z.number().positive().default(0.24),
  orient: z.enum(["vertical", "horizontal"]).default("vertical"),
  /** How many ticks to aim for, or the values to tick. */
  ticks: z
    .union([z.number().int().min(0).max(12), z.array(z.number())])
    .default(5),
  /** Plain text above the bar, or TeX in dollars. */
  label: z.string().optional(),
  /** A pointer at a value, as a probe's reading: read a param in it. */
  marker: z.number().optional(),
  size: z.number().positive().default(0.26),
  color: z.string().default("gray-light"),
});

type ColorbarProps = z.infer<typeof colorbarProps>;

/**
 * Tick values for a range: as near `count` of them as a step of 1, 2
 * or 5 times a power of ten gives, within the range.
 */
export function niceTicks(lo: number, hi: number, count: number): number[] {
  if (count <= 0) {
    return [];
  }
  const at = (step: number): number[] => {
    const out: number[] = [];
    for (
      let k = Math.ceil(lo / step - 1e-9);
      k * step <= hi + step * 1e-9;
      k++
    ) {
      out.push(Number((k * step).toPrecision(12)));
    }
    return out;
  };
  const p = libm.pow(
    10,
    Math.floor(libm.log10((hi - lo) / Math.max(1, count))),
  );
  let best: number[] = [];
  for (const m of [1, 2, 5, 10, 20, 50]) {
    const ticks = at(m * p);
    if (
      best.length === 0 ||
      Math.abs(ticks.length - count) < Math.abs(best.length - count)
    ) {
      best = ticks;
    }
  }
  return best;
}

function formatTick(v: number): string {
  return String(Number(v.toPrecision(4))).replace("-", "−");
}

/** The colormap from low to high, one cell per color, as a raster. */
function ramp(name: ColormapName, vertical: boolean): Uint8Array {
  const table = colormapTable(name);
  if (!vertical) {
    return table;
  }
  // Rows run from the top, where the high end is.
  const out = new Uint8Array(table.length);
  for (let k = 0; k < COLORMAP_STEPS; k++) {
    out.set(table.subarray(4 * k, 4 * k + 4), 4 * (COLORMAP_STEPS - 1 - k));
  }
  return out;
}

/**
 * The values a Colorbar spans: its range, or where its colors at values
 * run from and to. Throws a RenderError when it has neither.
 */
function barRange(p: ColorbarProps): readonly [number, number] {
  if (p.range !== undefined) {
    return p.range;
  }
  const at = p.colors?.filter((c) => typeof c !== "string");
  if (at !== undefined && at.length === p.colors!.length && at.length >= 2) {
    const lo = at[0]![0];
    const hi = at.at(-1)![0];
    if (lo < hi) {
      return [lo, hi];
    }
  }
  throw new RenderError(
    "give range, the values the bar spans, as its Raster's: [min, max]",
    "range",
  );
}

/**
 * The bar's colors, low to high: a sequential colormap whole; a
 * diverging one, which spans a range symmetric about zero, or the
 * author's own colors, only the part its range reaches.
 */
function shownPart(p: ColorbarProps, lo: number, hi: number): Uint8Array {
  const vertical = p.orient === "vertical";
  if (p.colors === undefined && !isDiverging(p.colormap)) {
    return ramp(p.colormap, vertical);
  }
  const { table, at } = coloringOf(p.colormap, p.colors, lo, hi);
  const out = new Uint8Array(COLORMAP_STEPS * 4);
  for (let k = 0; k < COLORMAP_STEPS; k++) {
    const v = lo + ((hi - lo) * (k + 0.5)) / COLORMAP_STEPS;
    const src = 4 * colormapIndex(at(v));
    const dst = vertical ? COLORMAP_STEPS - 1 - k : k;
    out.set(table.subarray(src, src + 4), 4 * dst);
  }
  return out;
}

function labelEl(label: string, at: Vec, size: number): Element {
  const tex = /^\s*\$([^$]+)\$\s*$/.exec(label)?.[1];
  return tex === undefined
    ? text(label, { key: "label", at, size, align: "center", valign: "bottom" })
    : madeBy(
        {
          kind: "math",
          key: "label",
          tex,
          at,
          size: size * 1.1,
          align: "center",
          valign: "bottom",
        },
        "math",
      );
}

export const Colorbar = component({
  describe:
    'The key to a Raster\'s colors: its colormap as a bar over a range of values, with ticks. Give it the same colormap and range as the Raster, or the same colors; colors at values need no range. Its frame marks its ends, so a clear middle, as "diverging" has, shows the page within it. orient "vertical" (default) or "horizontal"; length (3) and thickness (0.24) in scene units. ticks: about how many (5), or the values to tick. label: plain text, or TeX in dollars. marker: a pointer at a value, such as a probe\'s reading; read a param in it and it slides as the param moves. Keyed parts: bar, frame, ticks, label, marker.',
  props: colorbarProps,
  render: (p) => {
    const vertical = p.orient === "vertical";
    const [lo, hi] = barRange(p);
    const w = vertical ? p.thickness : p.length;
    const h = vertical ? p.length : p.thickness;
    // Along the bar, from the low end to the high.
    const along = (v: number): number =>
      ((v - lo) / (hi - lo) - 0.5) * p.length;
    const out: Element[] = [
      madeBy<RasterElement>(
        {
          kind: "raster",
          key: "bar",
          cols: vertical ? 1 : COLORMAP_STEPS,
          rows: vertical ? COLORMAP_STEPS : 1,
          pixels: shownPart(p, lo, hi),
          width: w,
          height: h,
          smooth: true,
        },
        "raster",
      ),
      rect(w, h, { key: "frame", color: p.color, width: 0.02 }),
    ];
    const values = Array.isArray(p.ticks)
      ? p.ticks.filter((v) => v >= lo && v <= hi)
      : niceTicks(lo, hi, p.ticks);
    const tick = 0.08;
    const ticks: Element[] = [];
    values.forEach((v, i) => {
      const s = along(v);
      if (vertical) {
        ticks.push(
          line([w / 2, s], [w / 2 + tick, s], { key: `t${i}`, width: 0.02 }),
          text(formatTick(v), {
            key: `n${i}`,
            at: [w / 2 + tick + 0.08, s],
            size: p.size,
            align: "left",
            valign: "middle",
          }),
        );
      } else {
        ticks.push(
          line([s, -h / 2], [s, -h / 2 - tick], { key: `t${i}`, width: 0.02 }),
          text(formatTick(v), {
            key: `n${i}`,
            at: [s, -h / 2 - tick - 0.06],
            size: p.size,
            align: "center",
            valign: "top",
          }),
        );
      }
    });
    out.push(group({ key: "ticks", color: p.color }, ticks));
    if (p.label !== undefined) {
      // Above the bar, and above a horizontal bar's marker.
      const lift = !vertical && p.marker !== undefined ? 0.18 : 0;
      out.push(labelEl(p.label, [0, h / 2 + 0.14 + lift], p.size * 1.1));
    }
    if (p.marker !== undefined) {
      const s = along(Math.min(hi, Math.max(lo, p.marker)));
      const a = 0.13;
      const tip: Vec = vertical ? [-w / 2 - 0.03, s] : [s, h / 2 + 0.03];
      const points: Vec[] = vertical
        ? [tip, [tip[0] - a, s + a * 0.7], [tip[0] - a, s - a * 0.7]]
        : [tip, [s - a * 0.7, tip[1] + a], [s + a * 0.7, tip[1] + a]];
      out.push(polygon(points, { key: "marker", fill: "ink", stroke: null }));
    }
    return out;
  },
  anchors: (p) => {
    const vertical = p.orient === "vertical";
    const half = p.length / 2;
    const out: Record<string, Vec> = {
      lo: vertical ? [0, -half] : [-half, 0],
      hi: vertical ? [0, half] : [half, 0],
    };
    if (p.marker !== undefined) {
      const [lo, hi] = barRange(p);
      const s =
        ((Math.min(hi, Math.max(lo, p.marker)) - lo) / (hi - lo) - 0.5) *
        p.length;
      out.marker = vertical ? [-p.thickness / 2, s] : [s, p.thickness / 2];
    }
    return out;
  },
});
