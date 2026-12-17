/**
 * UnitChart: a count drawn as units in a shape, grouped by color, with
 * thresholds: seats on the arcs of a hemicycle, cells of a grid, discs
 * in stacks, or dots sampled from a distribution.
 *
 * Every unit has a place of its own that never changes as the count
 * grows. The places are laid out for "total" units, the whole chamber
 * or grid, so drawing more of them adds units and moves none: unit k is
 * where it was at any smaller count, in the same group, keyed unitk. A
 * count between whole numbers eases its top unit in. Sampled units come
 * from a seeded stream, the k-th sample unit k's, so they too stand
 * where they stood whatever the count.
 *
 * Groups fill in order: the first "count" units are the first group's,
 * then the next group's. On a hemicycle the seats are taken by angle,
 * left to right across every row at once, so a group is a wedge, as
 * parliament diagrams draw them.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import { intersects, union } from "./geometry.ts";
import type { Path } from "./path.ts";
import * as P from "./path.ts";
import {
  THRESHOLD_STYLE,
  light,
  thresholdList,
  thresholdProp,
} from "./stages.ts";
import type { Threshold } from "./stages.ts";
import { formula } from "./three.ts";
import * as libm from "./libm.ts";

const ARRANGEMENTS = ["hemicycle", "grid", "stack", "sampled"] as const;

/** The most units one chart draws. */
export const MAX_UNITS = 5000;

/** Colors for groups in turn, where a group names none. */
const GROUP_COLORS = ["blue", "orange", "teal", "purple", "pink", "green"];

/** Names the chart draws under itself, which no group may take. */
const RESERVED = [
  "units",
  "rest",
  "empty",
  "floor",
  "threshold",
  "fill",
  "next",
  "label",
  "line",
  "backing",
  "edge",
  "face",
];

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const groupSchema = z
  .object({
    count: z.number().nonnegative(),
    color: z.string().optional(),
    name: z
      .string()
      .regex(
        NAME,
        'a group\'s "name" is a word that keys it ("chart.yea"), letters, digits and "_"; for words with spaces, give "label": "Not voting" beside it',
      )
      .optional(),
    label: z.string().optional(),
  })
  .strict();

const range = z
  .tuple([z.number(), z.number()])
  .refine(([a, b]) => a < b, "a range runs from low to high: [min, max]");

const unitChartProps = z.object({
  n: z.number().optional(),
  arrangement: z.enum(ARRANGEMENTS).default("grid"),
  groups: z.array(groupSchema).min(1).optional(),
  total: z.number().int().positive().optional(),
  threshold: thresholdProp.optional(),
  color: z.string().optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  per: z.number().int().positive().optional(),
  distribution: z.string().optional(),
  x: range.default([-3, 3]),
  seed: z.number().int().default(1),
  bins: z.number().int().positive().optional(),
  empty: z.boolean().optional(),
  labels: z.boolean().default(true),
  size: z.number().positive().default(0.3),
});

type Props = z.infer<typeof unitChartProps>;

type Shape = "dot" | "square" | "coin";

/** A group as drawn: the units it takes, from `start`, and its look. */
interface Group {
  readonly key: string;
  readonly start: number;
  readonly count: number;
  readonly color: string;
  readonly label: string | undefined;
}

/** Where every unit goes, for `total` of them, whatever the count drawn. */
interface Places {
  readonly total: number;
  readonly at: readonly Vec[];
  readonly shape: Shape;
  /** A dot's radius, a square's half side, a coin's half width. */
  readonly r: number;
  /** A coin's thickness and the half height of its face. */
  readonly coin?: { readonly th: number; readonly ry: number };
  /** The drawing's box, units and their floor, before any label. */
  readonly box: Box;
  /** A hemicycle's middle, outer edge and seat angles, by unit. */
  readonly arc?: {
    readonly center: Vec;
    readonly inner: number;
    readonly outer: number;
    readonly angles: readonly number[];
    /** Each seat's row, inner first, and each row's radius. */
    readonly rows: readonly number[];
    readonly radii: readonly number[];
    /** From one row to the next. */
    readonly pitch: number;
  };
  /** A grid's or stacks' cell: columns, its pitch across and up, origin. */
  readonly lattice?: {
    readonly per: number;
    readonly dx: number;
    readonly dy: number;
    readonly x0: number;
    readonly y0: number;
  };
  /** A pile's floor, where sampled units stack in bins. */
  readonly floor?: readonly [Vec, Vec];
  /**
   * A pile's pitch, from one unit to the next up a column; its tallest
   * bin's count; and the height that would set them DOTTED_PITCH apart.
   */
  readonly pile?: {
    readonly pitch: number;
    readonly most: number;
    readonly roomy: number;
  };
}

/**
 * The least pitch at which a column of dots reads as dots rather than
 * a fuzzy line: the check's least period for a dashed line, which a
 * pile's columns are drawn as.
 */
const DOTTED_PITCH = 0.06;

interface Label {
  readonly el: TextElement;
  readonly box: Box;
}

interface ThresholdMark {
  readonly key: string;
  readonly line: Path;
  readonly color: string;
  readonly label: Label | undefined;
  /** The line's width, and whether a clear band runs beneath it. */
  readonly width: number;
  readonly backing: boolean;
}

interface Chart {
  readonly places: Places;
  readonly groups: readonly Group[];
  /** Units past every group's count, in the chart's own color. */
  readonly rest: Group;
  readonly thresholds: readonly ThresholdMark[];
  /** Each group's label by its key, where there is room for it. */
  readonly labels: ReadonlyMap<string, Label>;
  readonly bounds: Box;
}

// ----- Places ------------------------------------------------------------------

/**
 * Seats on concentric arcs, filled by angle: the standard parliament
 * layout. Rows run from an inner radius 0.4 of the outer, a seat pitch
 * apart, as few rows as hold every seat; each row takes seats in
 * proportion to its length, so seats are as far apart along a row as
 * across rows. Seats are then ordered by angle, left to right, so the
 * first units form a wedge.
 */
function hemicycle(total: number, width: number): Places {
  let rows = 1;
  let pitch = 1;
  const radii: number[] = [];
  if (total > 8) {
    for (rows = 2; ; rows++) {
      pitch = 0.6 / (rows - 1);
      let room = 0;
      for (let i = 0; i < rows; i++) {
        room += Math.floor((Math.PI * (0.4 + i * pitch)) / pitch) + 1;
      }
      if (room >= total) {
        break;
      }
    }
    for (let i = 0; i < rows; i++) {
      radii.push(0.4 + i * pitch);
    }
  } else {
    radii.push(1);
  }
  // Seats per row in proportion to its radius, by largest remainder.
  const sum = radii.reduce((a, b) => a + b, 0);
  const exact = radii.map((r) => (total * r) / sum);
  const seats = exact.map(Math.floor);
  let left = total - seats.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, rem: e - Math.floor(e) }))
    .sort((a, b) => b.rem - a.rem || b.i - a.i);
  for (let j = 0; left > 0; j++, left--) {
    seats[order[j % order.length]!.i]!++;
  }
  const all: { angle: number; row: number }[] = [];
  seats.forEach((m, row) => {
    for (let j = 0; j < m; j++) {
      all.push({
        angle: m === 1 ? Math.PI / 2 : Math.PI * (1 - j / (m - 1)),
        row,
      });
    }
  });
  all.sort((a, b) => b.angle - a.angle || a.row - b.row);
  // A seat's radius: under half the pitch across rows and along each.
  let along = Infinity;
  seats.forEach((m, row) => {
    if (m > 1) {
      along = Math.min(along, (Math.PI * radii[row]!) / (m - 1));
    }
  });
  const rs = 0.42 * Math.min(rows > 1 ? pitch : 0.6, along, 0.6);
  const k = width / 2 / (1 + rs);
  const outer = k * (1 + rs);
  const cy = -outer / 2;
  const at = all.map(({ angle, row }): Vec => {
    const r = radii[row]! * k;
    return [r * libm.cos(angle), cy + r * libm.sin(angle)];
  });
  return {
    total,
    at,
    shape: "dot",
    r: rs * k,
    box: { x0: -outer, y0: cy - rs * k, x1: outer, y1: cy + outer },
    arc: {
      center: [0, cy],
      inner: radii[0]! * k - rs * k,
      outer,
      angles: all.map((s) => s.angle),
      rows: all.map((s) => s.row),
      radii: radii.map((r) => r * k),
      pitch: (rows > 1 ? pitch : 2.4 * rs) * k,
    },
  };
}

/**
 * Where the first `count` seats of a hemicycle end: in each row, the
 * angle midway between its last seat taken and its first left, inner
 * row first. A row wholly taken ends past its right end, one with
 * none taken before its left.
 */
function seatBoundary(
  arc: NonNullable<Places["arc"]>,
  count: number,
): number[] {
  const byRow = arc.radii.map(() => [] as number[]);
  const taken = arc.radii.map(() => 0);
  arc.angles.forEach((angle, k) => {
    const row = arc.rows[k]!;
    byRow[row]!.push(angle);
    if (k < count) {
      taken[row]!++;
    }
  });
  return byRow.map((angles, row) => {
    const c = taken[row]!;
    const step = angles.length > 1 ? angles[0]! - angles[1]! : Math.PI / 2;
    return c === 0
      ? angles[0]! + step / 2
      : c === angles.length
        ? angles[c - 1]! - step / 2
        : (angles[c - 1]! + angles[c]!) / 2;
  });
}

/** A grid's columns where none are given: a round number, rows no more than columns. */
function gridColumns(total: number): number {
  if (total <= 10) {
    return total;
  }
  for (const c of [5, 10, 20, 25, 50, 100]) {
    if (Math.ceil(total / c) <= c) {
      return c;
    }
  }
  return Math.ceil(Math.sqrt(total));
}

/** Squares in rows, `per` to a row, filled from the bottom left, row by row, rising. */
function grid(total: number, per: number, width: number | undefined): Places {
  const rows = Math.ceil(total / per);
  const w = width ?? Math.min(6, per * 0.45);
  const d = w / per;
  const x0 = -w / 2;
  const y0 = -(rows * d) / 2;
  const at: Vec[] = [];
  for (let k = 0; k < total; k++) {
    at.push([x0 + ((k % per) + 0.5) * d, y0 + (Math.floor(k / per) + 0.5) * d]);
  }
  return {
    total,
    at,
    shape: "square",
    r: d * 0.4,
    box: { x0, y0, x1: x0 + w, y1: y0 + rows * d },
    lattice: { per, dx: d, dy: d, x0, y0 },
  };
}

/** Units to a stack where none are given: one stack up to 40, else stacks as even as can be. */
function stackPer(total: number): number {
  return total <= 40 ? total : Math.ceil(total / Math.ceil(total / 40));
}

/** Discs stacked from the bottom, `per` to a stack, stacks left to right. */
function stacks(
  total: number,
  per: number,
  width: number | undefined,
  height: number | undefined,
): Places {
  const n = Math.ceil(total / per);
  const cw = width === undefined ? 1.2 : width / (n + (n - 1) * 0.3);
  const pitch = cw * 1.3;
  const th = Math.min(cw * 0.14, (height ?? 4.5) / per);
  const ry = cw * 0.16;
  const w = n * cw + (n - 1) * 0.3 * cw;
  const x0 = -w / 2;
  const h = per * th + 2 * ry;
  const y0 = -h / 2 + ry;
  const at: Vec[] = [];
  for (let k = 0; k < total; k++) {
    at.push([
      x0 + Math.floor(k / per) * pitch + cw / 2,
      y0 + (k % per) * th + th / 2,
    ]);
  }
  return {
    total,
    at,
    shape: "coin",
    r: cw / 2,
    coin: { th, ry },
    box: { x0, y0: y0 - ry, x1: x0 + w, y1: y0 + per * th + ry },
    lattice: { per, dx: pitch, dy: th, x0, y0 },
  };
}

/** Samples kept, by everything that decides them. */
const sampledKept = new Map<string, Places>();
const SAMPLED_KEPT = 16;

/**
 * Units at points drawn from a distribution, a density in x over the
 * range "x": the k-th of a seeded stream is unit k's, so a unit never
 * moves as more are drawn. Strewn, a unit's height is a second draw;
 * piled, in "bins", each unit settles on the units already in its bin,
 * so the pile is a histogram of the samples drawn.
 */
function sampled(p: Props, total: number, ctx: RenderContext): Places {
  const src = p.distribution!;
  const f = formula(src, "distribution", ["x"], ctx);
  const [a, b] = p.x;
  const CELLS = 1024;
  const density = new Float64Array(CELLS);
  let negative: number | undefined;
  for (let i = 0; i < CELLS; i++) {
    const x = a + ((b - a) * (i + 0.5)) / CELLS;
    const v = f(x);
    if (Number.isFinite(v) && v < 0 && negative === undefined) {
      negative = x;
    }
    density[i] = Number.isFinite(v) && v > 0 ? v : 0;
  }
  if (negative !== undefined) {
    ctx.warn(
      `"distribution" is below 0 at x = ${round(negative)}; a density is never negative, so those parts count as 0`,
      "distribution",
    );
  }
  const W = p.width ?? 6;
  const H = p.height ?? 3;
  const key = JSON.stringify([
    Array.from(density.filter((_, i) => i % 7 === 0)),
    a,
    b,
    total,
    p.seed,
    p.bins ?? 0,
    W,
    H,
  ]);
  const hit = sampledKept.get(key);
  if (hit !== undefined) {
    return hit;
  }
  const cum = new Float64Array(CELLS + 1);
  for (let i = 0; i < CELLS; i++) {
    cum[i + 1] = cum[i]! + density[i]!;
  }
  const mass = cum[CELLS]!;
  if (!(mass > 0)) {
    throw new RenderError(
      `"distribution" "${src}" is 0 everywhere over "x" [${a}, ${b}], so no unit has anywhere to fall; give a density that is above 0 somewhere in that range`,
      "distribution",
    );
  }
  const draw = (u: number): number => {
    const want = u * mass;
    let lo = 0;
    let hi = CELLS;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid]! <= want) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    const span = cum[lo + 1]! - cum[lo]!;
    const t = span > 0 ? (want - cum[lo]!) / span : 0.5;
    return a + ((b - a) * (lo + t)) / CELLS;
  };
  const rnd = ctx.random(p.seed);
  const xs: number[] = [];
  const us: number[] = [];
  for (let k = 0; k < total; k++) {
    xs.push(draw(rnd()));
    us.push(rnd());
  }
  const x0 = -W / 2;
  const y0 = -H / 2;
  const across = (x: number) => x0 + ((x - a) / (b - a)) * W;
  let places: Places;
  if (p.bins === undefined) {
    // As many as there will be, spread over the band: a dot's share.
    const r = Math.min(
      0.12,
      Math.max(0.012, 0.3 * Math.sqrt((W * H) / Math.max(1, total))),
    );
    places = {
      total,
      // Where a unit stands is the stream's alone: its size, which the
      // total sets, only rounds it.
      at: xs.map((x, k): Vec => [across(x), y0 + us[k]! * H]),
      shape: "dot",
      r,
      box: { x0: x0 - r, y0: y0 - r, x1: x0 + W + r, y1: y0 + H + r },
    };
  } else {
    const bins = p.bins;
    const bw = W / bins;
    const binOf = (x: number) =>
      Math.min(bins - 1, Math.max(0, Math.floor(((x - a) / (b - a)) * bins)));
    const counts = new Array<number>(bins).fill(0);
    for (const x of xs) {
      counts[binOf(x)]!++;
    }
    const most = Math.max(...counts);
    // A bin's columns, inside a margin that keeps bins apart, and as
    // many across it as the tallest pile needs to stand in the height.
    const inner = bins === 1 ? bw : bw * 0.84;
    let m = 1;
    while (Math.ceil(most / m) * (inner / m) > H && m < 64) {
      m++;
    }
    const d = inner / m;
    const filled = new Array<number>(bins).fill(0);
    const at = xs.map((x): Vec => {
      const bin = binOf(x);
      const c = filled[bin]!++;
      return [
        x0 + bin * bw + (bw - inner) / 2 + ((c % m) + 0.5) * d,
        y0 + (Math.floor(c / m) + 0.5) * d,
      ];
    });
    // The height in which they would stand far enough apart to read.
    const across = Math.max(1, Math.floor(inner / DOTTED_PITCH));
    const roomy = Math.ceil(most / across) * (inner / across);
    places = {
      total,
      at,
      shape: "dot",
      r: d * 0.36,
      box: { x0, y0, x1: x0 + W, y1: y0 + H },
      floor: [
        [x0, y0],
        [x0 + W, y0],
      ],
      pile: {
        pitch: d,
        most,
        roomy,
      },
    };
  }
  sampledKept.set(key, places);
  if (sampledKept.size > SAMPLED_KEPT) {
    sampledKept.delete(sampledKept.keys().next().value!);
  }
  return places;
}

/** Places laid out, by everything that decides them but samples. */
const placesKept = new Map<string, Places>();
const PLACES_KEPT = 32;

function placesOf(p: Props, total: number, ctx: RenderContext): Places {
  if (p.arrangement === "sampled") {
    return sampled(p, total, ctx);
  }
  const key = JSON.stringify([p.arrangement, total, p.per, p.width, p.height]);
  let places = placesKept.get(key);
  if (places === undefined) {
    places =
      p.arrangement === "hemicycle"
        ? hemicycle(total, p.width ?? 6)
        : p.arrangement === "grid"
          ? grid(total, p.per ?? gridColumns(total), p.width)
          : stacks(total, p.per ?? stackPer(total), p.width, p.height);
    placesKept.set(key, places);
    if (placesKept.size > PLACES_KEPT) {
      placesKept.delete(placesKept.keys().next().value!);
    }
  }
  return places;
}

// ----- The chart ---------------------------------------------------------------

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

/** How many units the chart lays out places for. */
function totalOf(p: Props): number {
  const counted = p.groups?.reduce((s, g) => s + g.count, 0);
  const total =
    p.total ??
    (counted !== undefined && counted > 0
      ? Math.ceil(counted - 1e-9)
      : p.n !== undefined
        ? Math.ceil(Math.max(1, p.n) - 1e-9)
        : undefined);
  if (total === undefined) {
    throw new RenderError(
      'give "n", how many units to draw, or "groups" with their counts; and while "n" grows, "total", how many places the chart lays out, so no unit moves',
      "n",
    );
  }
  if (total > MAX_UNITS) {
    throw new RenderError(
      `a chart draws at most ${MAX_UNITS} units, and this one would lay out ${total}; let a unit stand for several (one per 10, say in the label), or draw the amount with Bar or Plot`,
      p.total === undefined ? "groups" : "total",
    );
  }
  if (counted !== undefined && counted > total + 1e-9) {
    throw new RenderError(
      `the groups' counts add up to ${round(counted)}, more than "total", ${total}; raise "total" or lower a count`,
      "groups",
    );
  }
  return total;
}

function groupsOf(p: Props): { groups: Group[]; rest: Group } {
  const seen = new Set<string>();
  let start = 0;
  const groups = (p.groups ?? []).map((g, i): Group => {
    const key = g.name ?? `g${i + 1}`;
    if (RESERVED.includes(key) || /^(unit|threshold)\d+$/.test(key)) {
      throw new RenderError(
        `the name "${key}" is taken by a piece the chart draws itself; give the group another "name"`,
        `groups[${i}].name`,
      );
    }
    if (seen.has(key)) {
      throw new RenderError(
        `two groups are named "${key}"; a group's name keys it ("chart.${key}"), so give each its own`,
        `groups[${i}].name`,
      );
    }
    seen.add(key);
    const group: Group = {
      key,
      start: Math.round(start),
      count: Math.round(start + g.count) - Math.round(start),
      color: g.color ?? GROUP_COLORS[i % GROUP_COLORS.length]!,
      label: g.label ?? g.name,
    };
    start += g.count;
    return group;
  });
  const end = Math.round(start);
  return {
    groups,
    rest: {
      key: groups.length === 0 ? "units" : "rest",
      start: end,
      count: Infinity,
      color: p.color ?? (groups.length === 0 ? "blue" : "gray"),
      label: undefined,
    },
  };
}

function text(
  value: string,
  at: Vec,
  align: NonNullable<TextElement["align"]>,
  valign: NonNullable<TextElement["valign"]>,
  color: string,
  size: number,
): TextElement {
  return {
    kind: "text",
    key: "label",
    text: value,
    size,
    align,
    valign,
    color: light(color),
    at,
  };
}

/** A label set at a point just past the end of a ray at `angle`, clear of the ray. */
function rayLabel(
  value: string,
  tip: Vec,
  angle: number,
  color: string,
  size: number,
  ctx: RenderContext,
): Label {
  const c = libm.cos(angle);
  const s = libm.sin(angle);
  const el = text(
    value,
    [tip[0] + 0.08 * c, tip[1] + 0.08 * s],
    c > 0.25 ? "left" : c < -0.25 ? "right" : "center",
    s > 0.35 ? "bottom" : "middle",
    color,
    size,
  );
  return { el, box: ctx.measure(el) };
}

function grow(b: Box, by: number): Box {
  return { x0: b.x0 - by, y0: b.y0 - by, x1: b.x1 + by, y1: b.y1 + by };
}

/** Where a count `t` reaches: the boundary after `t` units, clamped to the chart. */
function reach(t: number, total: number): number {
  return Math.min(total, Math.max(0, Math.round(t)));
}

function chartOf(p: Props, ctx: RenderContext): Chart {
  const total = totalOf(p);
  if (p.arrangement === "sampled" && p.distribution === undefined) {
    throw new RenderError(
      'a sampled chart draws its units from "distribution", a density in x over "x" (default [-3, 3]), such as "exp(-x^2 / 2)"; give one',
      "distribution",
    );
  }
  if (p.arrangement !== "sampled" && p.distribution !== undefined) {
    throw new RenderError(
      `"distribution" places units only when "arrangement" is "sampled"; this chart is a ${p.arrangement}`,
      "distribution",
    );
  }
  const list = thresholdList(p.threshold);
  if (p.arrangement === "sampled" && list.length > 0) {
    throw new RenderError(
      'a sampled chart places units by x, so a count has no place on it to mark; drop "threshold", or show the count beside it in Text',
      "threshold",
    );
  }
  for (const [prop, given, takes] of [
    ["per", p.per, ["grid", "stack"]],
    ["bins", p.bins, ["sampled"]],
    ["height", p.height, ["stack", "sampled"]],
  ] as const) {
    if (
      given !== undefined &&
      !(takes as readonly string[]).includes(p.arrangement)
    ) {
      ctx.warn(
        `"${prop}" is for a ${takes.join(" or ")}, and this chart is a ${p.arrangement}, so it does nothing here`,
        prop,
      );
    }
  }
  const places = placesOf(p, total, ctx);
  const { groups, rest } = groupsOf(p);
  const size = p.size;
  const labels = new Map<string, Label>();
  const thresholds: ThresholdMark[] = [];
  const taken: Box[] = [];
  const arc = places.arc;
  if (arc !== undefined) {
    const [cx, cy] = arc.center;
    const ray = (angle: number, r: number): Vec => [
      cx + r * libm.cos(angle),
      cy + r * libm.sin(angle),
    ];
    list.forEach((t: Threshold, j) => {
      // Out from the middle between the seats taken and the rest, row
      // by row, so the mark runs in the gaps and crosses no seat.
      const ends = seatBoundary(arc, reach(t.value, total));
      const half = arc.pitch / 2;
      const points: Vec[] = [ray(ends[0]!, Math.max(0, arc.inner - 0.1))];
      ends.forEach((angle, row) => {
        points.push(
          ray(angle, arc.radii[row]! - half),
          ray(angle, arc.radii[row]! + half),
        );
      });
      const angle = ends.at(-1)!;
      const color = t.color ?? THRESHOLD_STYLE.color;
      const tip = ray(angle, arc.outer + 0.14);
      points.push(tip);
      const label =
        t.label === undefined
          ? undefined
          : rayLabel(t.label, tip, angle, color, size * 0.9, ctx);
      if (label !== undefined) {
        taken.push(label.box);
      }
      thresholds.push({
        key: list.length === 1 ? "threshold" : `threshold${j + 1}`,
        line: P.polyline(points),
        width: Math.min(
          THRESHOLD_STYLE.width,
          Math.max(0.016, arc.pitch * 0.15),
        ),
        backing: false,
        color,
        label,
      });
    });
    if (p.labels) {
      // Each group's name past the arc at its wedge's middle, turned
      // toward its far side while it would meet another label.
      for (const g of groups) {
        const n = Math.min(g.count, total - g.start);
        if (g.label === undefined || n <= 0) {
          continue;
        }
        const first = arc.angles[g.start]!;
        const last = arc.angles[g.start + n - 1]!;
        const mid = (first + last) / 2;
        let placed: Label | undefined;
        for (let step = 0; step <= 12 && placed === undefined; step++) {
          for (const sign of step === 0 ? [1] : [1, -1]) {
            const angle = mid + sign * step * 0.04;
            if (angle > first + 1e-9 || angle < last - 1e-9) {
              continue;
            }
            const l = rayLabel(
              g.label,
              ray(angle, arc.outer + 0.06),
              angle,
              g.color,
              size,
              ctx,
            );
            if (!taken.some((t) => intersects(grow(l.box, 0.04), t))) {
              placed = l;
              break;
            }
          }
        }
        if (placed === undefined) {
          ctx.warn(
            `group "${g.key}"'s label "${g.label}" has no room beside its seats that another label does not take, so it is left out; shorten it, or name the group in the narration`,
            "groups",
          );
          continue;
        }
        taken.push(placed.box);
        labels.set(g.key, placed);
      }
    }
  } else if (places.lattice !== undefined) {
    const L = places.lattice;
    const right = places.box.x1 + 0.2;
    const coin = places.coin;
    // Labels in a column beside the units, each level with what it
    // names, spread apart where they would meet, in order.
    const beside: {
      key: string;
      text: string;
      color: string;
      y: number;
      size: number;
      group: boolean;
    }[] = [];
    list.forEach((t: Threshold, j) => {
      const k = reach(t.value, total);
      const color = t.color ?? THRESHOLD_STYLE.color;
      const key = list.length === 1 ? "threshold" : `threshold${j + 1}`;
      let line: Path;
      let y: number;
      if (coin === undefined) {
        // A grid fills row by row: the line runs across between the
        // rows, stepping round a row partly reached.
        const row = Math.floor(k / L.per);
        const col = k % L.per;
        const yAt = (r: number) => L.y0 + r * L.dy;
        const x0 = places.box.x0 - 0.12;
        const x1 = places.box.x1 + 0.12;
        y = yAt(row);
        line =
          col === 0
            ? P.polyline([
                [x0, y],
                [x1, y],
              ])
            : P.polyline([
                [x0, yAt(row + 1)],
                [L.x0 + col * L.dx, yAt(row + 1)],
                [L.x0 + col * L.dx, y],
                [x1, y],
              ]);
      } else {
        // A stack: across the stack the count reaches, at its level,
        // and on past any stacks after it to the label.
        const s =
          k > 0 && k % L.per === 0 ? k / L.per - 1 : Math.floor(k / L.per);
        const level = k - s * L.per;
        y = L.y0 + level * L.dy;
        line = P.polyline([
          [L.x0 + s * L.dx - 0.12, y],
          [places.box.x1 + 0.12, y],
        ]);
      }
      thresholds.push({
        key,
        line,
        color,
        label: undefined,
        width: THRESHOLD_STYLE.width,
        backing: true,
      });
      if (t.label !== undefined) {
        beside.push({
          key,
          text: t.label,
          color,
          y,
          size: size * 0.9,
          group: false,
        });
      }
    });
    if (p.labels) {
      for (const g of groups) {
        const n = Math.min(g.count, total - g.start);
        if (g.label === undefined || n <= 0) {
          continue;
        }
        const ys = places.at.slice(g.start, g.start + n).map((v) => v[1]);
        beside.push({
          key: g.key,
          text: g.label,
          color: g.color,
          y: (Math.min(...ys) + Math.max(...ys)) / 2,
          size,
          group: true,
        });
      }
    }
    beside.sort((a, b) => b.y - a.y);
    let above = Infinity;
    let half = 0;
    for (const item of beside) {
      const probe = text(
        item.text,
        [right, 0],
        "left",
        "middle",
        item.color,
        item.size,
      );
      const h = ctx.measure(probe);
      const hh = (h.y1 - h.y0) / 2;
      const y = Math.min(item.y, above - half - hh - 0.06);
      above = y;
      half = hh;
      const el = { ...probe, at: [right, y] as Vec };
      const label: Label = { el, box: ctx.measure(el) };
      if (item.group) {
        labels.set(item.key, label);
      } else {
        const i = thresholds.findIndex((t) => t.key === item.key);
        thresholds[i] = { ...thresholds[i]!, label };
      }
    }
  }
  let bounds = places.box;
  for (const l of labels.values()) {
    bounds = union(bounds, l.box);
  }
  for (const t of thresholds) {
    bounds = union(bounds, P.pathBounds(t.line));
    if (t.label !== undefined) {
      bounds = union(bounds, t.label.box);
    }
  }
  return { places, groups, rest, thresholds, labels, bounds };
}

// ----- Drawing -----------------------------------------------------------------

type Stroke = Pick<
  PathElement,
  "d" | "width" | "cap" | "fill" | "dash" | "scaleWidth"
>;

/** The darker tone of a palette hue, where it has one. */
function dark(color: string): string {
  return /^[a-z]+$/.test(color) && color !== "gray" && color !== "ink"
    ? `${color}-dark`
    : color;
}

/**
 * A disc seen a little from above, its bottom at `y`: the band of its
 * edge, from the near rim of its bottom to the near rim of its face. A
 * disc stacked on it covers its face, so only the topmost shows one.
 */
function coinEdge(
  b: P.PathBuilder,
  x: number,
  y: number,
  rx: number,
  ry: number,
  th: number,
): void {
  P.arcSegments(b, x, y, rx, ry, Math.PI, 2 * Math.PI, true);
  P.arcSegments(b, x, y + th, rx, ry, 2 * Math.PI, Math.PI, false);
  b.close();
}

/**
 * Dots or squares as short strokes as wide as a unit, with round or
 * square caps, all in one path: a unit is 8 numbers, where a filled
 * circle is 26, which counts when a chart of hundreds draws again
 * every frame its count moves.
 */
function dabs(places: Places, from: number, to: number, r: number): Stroke {
  const square = places.shape === "square";
  const half = square ? r : r * 0.01;
  const d: P.Subpath[] = [];
  for (let k = from; k < to; k++) {
    const [x, y] = places.at[k]!;
    d.push({
      closed: false,
      pts: [x - half, y, x - half, y, x + half, y, x + half, y],
    });
  }
  return {
    d,
    width: 2 * r,
    cap: square ? "butt" : "round",
    fill: null,
    scaleWidth: true,
  };
}

/**
 * A pile's units from `from` to `to`, as dotted runs up its columns:
 * a column's units sit a pitch apart, one above another in the order
 * they came, so a run of them is one dashed stroke, however many.
 */
function pileRuns(places: Places, from: number, to: number): Stroke {
  const pitch = places.pile!.pitch;
  const runs = new Map<string, { x: number; lo: number; hi: number }>();
  for (let k = from; k < to; k++) {
    const [x, y] = places.at[k]!;
    const col = x.toFixed(4);
    const run = runs.get(col);
    if (run === undefined) {
      runs.set(col, { x, lo: y, hi: y });
    } else {
      run.lo = Math.min(run.lo, y);
      run.hi = Math.max(run.hi, y);
    }
  }
  const tiny = pitch * 0.001;
  const d: P.Subpath[] = [];
  for (const { x, lo, hi } of runs.values()) {
    const top = hi + tiny;
    d.push({ closed: false, pts: [x, lo, x, lo, x, top, x, top] });
  }
  return {
    d,
    width: 2 * places.r,
    cap: "round",
    fill: null,
    dash: [tiny, pitch - tiny],
    scaleWidth: true,
  };
}

/**
 * A group's discs from `from` to `to`: their edges as one path, then the
 * faces that show, those of `tops`, on top.
 */
function coins(
  places: Places,
  from: number,
  to: number,
  color: string,
  tops: ReadonlySet<number>,
): Element {
  const { th, ry } = places.coin!;
  const edges = new P.PathBuilder();
  const faces = new P.PathBuilder();
  for (let k = from; k < to; k++) {
    const [x, y] = places.at[k]!;
    coinEdge(edges, x, y - th / 2, places.r, ry, th);
    if (tops.has(k)) {
      P.arcSegments(faces, x, y + th / 2, places.r, ry, 0, 2 * Math.PI, true);
      faces.close();
    }
  }
  const children: Element[] = [
    {
      kind: "path",
      key: "edge",
      d: edges.build(),
      fill: color,
      color: dark(color),
      width: 0.014,
    },
  ];
  const face = faces.build();
  if (face.length > 0) {
    children.push({
      kind: "path",
      key: "face",
      d: face,
      fill: light(color),
      color: dark(color),
      width: 0.014,
    });
  }
  return { kind: "group", key: "fill", children };
}

/**
 * Unit k on its way in, `t` of the way from 0: a dot or a square
 * growing in its place, a disc dropping onto its stack.
 */
function arriving(
  places: Places,
  k: number,
  color: string,
  t: number,
): Element {
  const opacity = Math.min(1, t * 1.5);
  if (places.coin !== undefined) {
    const { th, ry } = places.coin;
    const [x, y] = places.at[k]!;
    const yb = y - th / 2 + (1 - t) * th * 4;
    const edge = new P.PathBuilder();
    coinEdge(edge, x, yb, places.r, ry, th);
    return {
      kind: "group",
      key: "next",
      opacity,
      children: [
        {
          kind: "path",
          key: "edge",
          d: edge.build(),
          fill: color,
          color: dark(color),
          width: 0.014,
        },
        {
          kind: "path",
          key: "face",
          d: P.ellipse(x, yb + th, places.r, ry),
          fill: light(color),
          color: dark(color),
          width: 0.014,
        },
      ],
    };
  }
  const s = t * t * (3 - 2 * t);
  return {
    kind: "path",
    key: "next",
    color,
    opacity,
    ...dabs(places, k, k + 1, places.r * Math.max(0.05, s)),
  };
}

function render(p: Props, ctx: RenderContext): Element[] {
  const chart = chartOf(p, ctx);
  const { places } = chart;
  const total = places.total;
  let n = p.n ?? total;
  if (!Number.isFinite(n) || n < 0) {
    if (n < 0) {
      ctx.warn(
        `"n" is ${round(n)}; a count is never below 0, so none are drawn`,
        "n",
      );
    }
    n = 0;
  }
  if (n > total + 1e-9) {
    ctx.warn(
      `"n" is ${round(n)}, more than the ${total} places the chart lays out, so ${total} are drawn; give "total": ${Math.ceil(n)}, or more, for room for every unit`,
      "n",
    );
    n = total;
  }
  const whole = Math.floor(n + 1e-9);
  const part = n - whole;
  const out: Element[] = [];
  const showEmpty =
    p.empty ?? (p.arrangement === "hemicycle" || p.arrangement === "grid");
  if (p.empty === true && places.shape === "coin") {
    ctx.warn(
      '"empty" shows the places not yet filled on a hemicycle, a grid or a sampled chart; a stack has no places to show until its units are on it',
      "empty",
    );
  }
  if (showEmpty && whole < total && places.shape !== "coin") {
    // Places not yet taken, faint: seen through, as a neutral is.
    out.push({
      kind: "path",
      key: "empty",
      color: "gray",
      opacity: 0.3,
      ...dabs(places, whole, total, places.r),
    });
  }
  // A pile's columns are dotted runs, one stroke each, while they stand
  // far enough apart to read as dots.
  const pile = places.pile;
  const dotted = pile !== undefined && pile.pitch >= DOTTED_PITCH - 1e-9;
  if (pile !== undefined && !dotted) {
    ctx.warn(
      `${total} units pile ${round(pile.pitch)} apart to stand ${pile.most} in the tallest of ${p.bins} bins, too close to read as dots; give "height": ${Math.ceil(pile.roomy * 10) / 10}, or a smaller "total"`,
      "height",
    );
  }
  if (places.floor !== undefined) {
    out.push({
      kind: "path",
      key: "floor",
      d: P.polyline(places.floor),
      color: "gray",
      width: 0.025,
      fill: null,
    });
  }
  // Discs whose top shows: each stack's topmost whole disc.
  const tops = new Set<number>();
  if (places.coin !== undefined) {
    const per = places.lattice!.per;
    for (let s = 0; s * per < whole; s++) {
      tops.add(Math.min(whole, (s + 1) * per) - 1);
    }
  }
  for (const g of [...chart.groups, chart.rest]) {
    const end = Math.min(total, g.start + g.count);
    const upto = Math.min(end, whole);
    const children: Element[] = [];
    if (upto > g.start) {
      children.push(
        places.coin !== undefined
          ? coins(places, g.start, upto, g.color, tops)
          : {
              kind: "path",
              key: "fill",
              color: g.color,
              ...(dotted
                ? pileRuns(places, g.start, upto)
                : dabs(places, g.start, upto, places.r)),
            },
      );
    }
    if (part > 1e-6 && whole >= g.start && whole < end) {
      children.push(arriving(places, whole, g.color, part));
    }
    const label = chart.labels.get(g.key);
    if (label !== undefined) {
      // A group's name shows as its first unit does.
      const shown = Math.min(1, Math.max(0, n - g.start));
      children.push({ ...label.el, opacity: shown });
    }
    if (children.length > 0 || g !== chart.rest) {
      out.push({ kind: "group", key: g.key, children });
    }
  }
  for (const t of chart.thresholds) {
    const children: Element[] = [];
    if (t.backing) {
      children.push({
        // A clear band beneath the line, so it reads where it crosses
        // the units, in either theme.
        kind: "path",
        key: "backing",
        d: t.line,
        color: "background",
        width: t.width + 0.06,
        fill: null,
        container: false,
      });
    }
    children.push({
      kind: "path",
      key: "line",
      d: t.line,
      color: t.color,
      width: t.width,
      dash: THRESHOLD_STYLE.dash,
      fill: null,
    });
    if (t.label !== undefined) {
      children.push(t.label.el);
    }
    out.push({ kind: "group", key: t.key, children });
  }
  return out;
}

export const UnitChart = component({
  describe:
    'A count drawn as units: seats, a grid, stacks, or samples of a density. "n" units are drawn (a param; while it moves, the top unit eases in) of "total" places laid out (by default the groups\' counts), so no unit moves as n grows. "groups": [{"count", "color"?, "name"?, "label"?}] fill in order; a hemicycle fills by angle, so groups are wedges. "threshold" is Bar\'s: a count, {"value", "label"?, "color"?}, or a list. "sampled" draws unit k from the density "distribution" in x over "x", seeded, strewn or piled in "bins". Groups are parts by name; units are anchors, @chart.unit12 or @chart.unit(k).',
  props: unitChartProps,
  indexed: { unit: "unit" },
  render: (p, ctx) => render(p, ctx),
  bounds: (p, ctx) => {
    const b = chartOf(p, ctx).bounds;
    return [b.x0, b.y0, b.x1, b.y1];
  },
  anchors: (p, ctx) => {
    const { places } = chartOf(p, ctx);
    const out: Record<string, Vec> = {};
    places.at.forEach((v, k) => {
      out[`unit${k + 1}`] = v;
    });
    return out;
  },
});

export { chartOf as unitChart, unitChartProps };
