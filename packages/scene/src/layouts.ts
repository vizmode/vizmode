/**
 * Layouts that draw, and the bands behind a layered stack.
 *
 * Row, Column and Grid (in std.ts) only place their items. The layouts
 * here also draw around what they place: a Group its frame and title, a
 * Cycle the arrows that close its loop, a Quadrant its axes, a
 * Staircase its steps. Each draws once its items are arranged, from
 * `ctx.arrangement`, and is drawn behind them. Bands is not a layout: it
 * reads where the nodes it spans were placed and draws full-width
 * regions behind everything.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type { Arrangement, RenderContext, Size } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, FRAME, isEmpty, union } from "./geometry.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

const colorSchema = z.string();

/** A color blended toward another, as a hex color: `t` 0 is `a`. */
function mix(a: string, b: string, t: number): string {
  return formatColor(lerpColor(parseColor(a), parseColor(b), t));
}

/** The light tone of a palette hue, for text on a tinted ground. */
function light(color: string): string {
  return PALETTE[`${color}-light`] === undefined ? color : `${color}-light`;
}

/** A tint of a color, faint enough that what sits on it stays legible. */
function tint(color: string, strength: number): string {
  return mix(color, PALETTE.background!, 1 - strength);
}

function label(
  value: string,
  opts: Omit<TextElement, "kind" | "text">,
): TextElement {
  return { kind: "text", text: value, ...opts };
}

/** An arrowhead at `tip`, pointing along `dir`, a unit vector. */
export function head(
  key: string,
  tip: Vec,
  dir: Vec,
  size: number,
): PathElement {
  const base: Vec = [
    tip[0] - dir[0] * size * 1.1,
    tip[1] - dir[1] * size * 1.1,
  ];
  const half = size * 0.55;
  return {
    kind: "path",
    key,
    d: P.polyline(
      [
        tip,
        [base[0] - dir[1] * half, base[1] + dir[0] * half],
        [base[0] + dir[1] * half, base[1] - dir[0] * half],
      ],
      true,
    ),
    fill: "currentColor",
    stroke: null,
  };
}

/**
 * Lays sizes out along one axis with equal gaps, centered on the origin.
 * `align` places each item across the axis: centered, or flush with the
 * start (top of a row, left of a column) or the end.
 */
export function line1d(
  sizes: readonly Size[],
  gap: number,
  across: "x" | "y",
  align: "center" | "start" | "end",
): { width: number; height: number; centers: Vec[] } {
  const along = (s: Size) => (across === "x" ? s.width : s.height);
  const cross = (s: Size) => (across === "x" ? s.height : s.width);
  const total =
    sizes.reduce((t, s) => t + along(s), 0) +
    gap * Math.max(0, sizes.length - 1);
  const thick = Math.max(0, ...sizes.map(cross));
  let cursor = -total / 2;
  const centers = sizes.map((s): Vec => {
    const mid = cursor + along(s) / 2;
    cursor += along(s) + gap;
    const slack = (thick - cross(s)) / 2;
    // Start is the top of a row (y up) and the left of a column.
    const off =
      align === "center"
        ? 0
        : (align === "start") === (across === "x")
          ? slack
          : -slack;
    return across === "x" ? [mid, off] : [off, -mid];
  });
  return across === "x"
    ? { width: total, height: thick, centers }
    : { width: thick, height: total, centers };
}

/** Where a layout's drawing lives, or nothing before it is arranged. */
function arranged(ctx: RenderContext): Arrangement | null {
  return ctx.arrangement ?? null;
}

// ----- Group ----------------------------------------------------------------

const groupProps = z.object({
  items: z.array(z.string()).min(1),
  title: z.string().optional(),
  direction: z.enum(["row", "column"]).default("row"),
  gap: z.number().nonnegative().default(0.5),
  align: z.enum(["center", "start", "end"]).default("center"),
  pad: z.number().nonnegative().default(0.35),
  color: colorSchema.default("gray"),
  titleSize: z.number().positive().default(0.3),
  /**
   * The side of the frame the title stands on: across the top or the
   * bottom from its left corner, or turned, up the left side or down
   * the right.
   */
  titleSide: z.enum(["top", "bottom", "left", "right"]).default("top"),
  dash: z.array(z.number().positive()).optional(),
});

type GroupProps = z.infer<typeof groupProps>;

/** The space between a group's title and what it holds. */
const TITLE_GAP = 0.18;

function groupTitle(p: GroupProps): TextElement | null {
  return p.title === undefined
    ? null
    : label(p.title, {
        key: "title",
        size: p.titleSize,
        weight: "semibold",
        align: "left",
        valign: "top",
        color: light(p.color),
      });
}

export const Group = component({
  describe:
    'A titled frame around other nodes. It lays them out in a row (or "direction": "column"), sizes itself to them plus "pad", and puts the title in its top-left corner ("titleSide": "bottom", or "left" or "right" to run it up or down that side). Nests: an item may be a Grid, a Row or another Group. Its items take no place of their own but a size.',
  props: groupProps,
  arranges: "items",
  arrange: (p, sizes, ctx) => {
    const inner = line1d(
      sizes,
      p.gap,
      p.direction === "row" ? "x" : "y",
      p.align,
    );
    const title = groupTitle(p);
    const measured = title === null ? null : ctx.measure(title);
    // The title takes a band inside the frame along its side: across
    // the top or the bottom, or, turned, down the left or the right.
    const band = measured === null ? 0 : measured.y1 - measured.y0 + TITLE_GAP;
    const titleWidth = measured === null ? 0 : measured.x1 - measured.x0;
    const side = p.titleSide;
    if (side === "left" || side === "right") {
      const shift = side === "left" ? band / 2 : -band / 2;
      return {
        width: inner.width + band + 2 * p.pad,
        height: Math.max(inner.height, titleWidth) + 2 * p.pad,
        centers: inner.centers.map((c): Vec => [c[0] + shift, c[1]]),
      };
    }
    const shift = side === "top" ? -band / 2 : band / 2;
    return {
      width: Math.max(inner.width, titleWidth) + 2 * p.pad,
      height: inner.height + band + 2 * p.pad,
      centers: inner.centers.map((c): Vec => [c[0], c[1] + shift]),
    };
  },
  render: (p, ctx) => {
    const a = arranged(ctx);
    if (a === null) {
      return [];
    }
    const title = groupTitle(p);
    return [
      {
        kind: "path",
        key: "frame",
        d: P.rect(-a.width / 2, -a.height / 2, a.width, a.height, 0.18),
        color: p.color,
        fill: tint(p.color, 0.1),
        width: 0.03,
        ...(p.dash === undefined ? {} : { dash: p.dash }),
      },
      title === null ? null : titled(title, p, a.width, a.height),
    ];
  },
});

/** A group's title set on its side of the frame, inside its pad. */
function titled(
  title: TextElement,
  p: GroupProps,
  w: number,
  h: number,
): TextElement {
  switch (p.titleSide) {
    case "top":
      return { ...title, at: [-w / 2 + p.pad, h / 2 - p.pad] };
    case "bottom":
      return {
        ...title,
        valign: "bottom",
        at: [-w / 2 + p.pad, -h / 2 + p.pad],
      };
    case "left":
      // Turned to read upward along the side, centered on it.
      return {
        ...title,
        align: "center",
        at: [-w / 2 + p.pad, 0],
        rotate: 90,
      };
    case "right":
      return {
        ...title,
        align: "center",
        at: [w / 2 - p.pad, 0],
        rotate: -90,
      };
  }
}

// ----- Bundle ---------------------------------------------------------------

/**
 * Nodes placed freely, held as one layer: a figure and its labels faded,
 * dimmed, carried or removed together. It draws nothing and places
 * nothing; its box is the box around what it holds, which it reads once
 * they are placed, so others can be placed against it.
 */
export const Bundle = component({
  describe:
    'Holds other nodes as one layer and draws nothing. Its "opacity" fades them all as one picture, with no overlap showing through, a focus on it lights them all, and removing or carrying it takes them along. For nodes placed freely, a figure and its Callouts; they keep their own places and ids. It takes no "place"; its box is theirs, to place others against.',
  props: z.object({
    items: z.array(z.string()),
  }),
  holds: "items",
  nodeProps: ["items"],
  render: () => [],
  bounds: (p, ctx) => {
    let box = EMPTY_BOX;
    for (const id of p.items) {
      const info = ctx.nodeInfo(id);
      if (info !== undefined) {
        box = union(box, info.box);
      }
    }
    return isEmpty(box) ? [0, 0, 0, 0] : [box.x0, box.y0, box.x1, box.y1];
  },
});

// ----- Cycle ----------------------------------------------------------------

const cycleProps = z.object({
  items: z.array(z.string()).min(2),
  gap: z.number().nonnegative().default(0.9),
  radius: z.number().positive().optional(),
  arrows: z.boolean().default(true),
  clockwise: z.boolean().default(true),
  color: colorSchema.default("gray-light"),
  width: z.number().nonnegative().default(0.045),
});

type CycleProps = z.infer<typeof cycleProps>;

/** How much clear ring an arrow between two items needs. */
const MIN_ARC = 1.3;

/** A ring arrow's head; an arrow with less ring than half again this is left out. */
const ARC_HEAD = 0.22;

/** How far an arrow on the ring keeps from the boxes it joins. */
const ARC_CLEAR = 0.14;

interface Ring {
  readonly r: number;
  /** The ring's center, from the layout's center. */
  readonly c: Vec;
  /** Each item's angle on the ring, in radians. */
  readonly angles: readonly number[];
  readonly width: number;
  readonly height: number;
  readonly centers: readonly Vec[];
}

/**
 * Where a cycle's items sit: evenly around a ring, the first at the top,
 * going clockwise unless asked otherwise. The ring is as small as keeps
 * neighbors `gap` apart and leaves each arrow between them room to read.
 */
function ring(p: CycleProps, sizes: readonly Size[]): Ring {
  const n = sizes.length;
  const turn = ((p.clockwise ? -1 : 1) * 2 * Math.PI) / n;
  const angles = sizes.map((_, k) => Math.PI / 2 + k * turn);
  let r = p.radius ?? 0;
  if (p.radius === undefined) {
    // Neighbors clear each other along x or along y, whichever needs
    // the shorter chord: on a unit ring they lie dx and dy apart.
    for (let k = 0; k < n; k++) {
      const a = sizes[k]!;
      const b = sizes[(k + 1) % n]!;
      const next = angles[(k + 1) % n]!;
      const dx = Math.abs(libm.cos(next) - libm.cos(angles[k]!));
      const dy = Math.abs(libm.sin(next) - libm.sin(angles[k]!));
      const needX =
        dx < 1e-9 ? Infinity : ((a.width + b.width) / 2 + p.gap) / dx;
      const needY =
        dy < 1e-9 ? Infinity : ((a.height + b.height) / 2 + p.gap) / dy;
      r = Math.max(r, Math.min(needX, needY));
    }
    // Then wider, until every arrow has room to read as one.
    for (let i = 0; i < 40 && p.arrows; i++) {
      if (shortestArc(r, angles, sizes) >= MIN_ARC) {
        break;
      }
      r *= 1.06;
    }
  }
  const at = (k: number): Vec => [
    r * libm.cos(angles[k]!),
    r * libm.sin(angles[k]!),
  ];
  const boxes = sizes.map((s, k): Box => {
    const [x, y] = at(k);
    return {
      x0: x - s.width / 2,
      y0: y - s.height / 2,
      x1: x + s.width / 2,
      y1: y + s.height / 2,
    };
  });
  const all = boxes.reduce((u, b) => union(u, b), EMPTY_BOX);
  const c: Vec = [-(all.x0 + all.x1) / 2, -(all.y0 + all.y1) / 2];
  return {
    r,
    c,
    angles,
    width: all.x1 - all.x0,
    height: all.y1 - all.y0,
    centers: sizes.map((_, k): Vec => {
      const [x, y] = at(k);
      return [x + c[0], y + c[1]];
    }),
  };
}

/**
 * The ring through where the items are now. At rest that is the ring
 * they were arranged on; while a cycle reflows, its items glide from
 * one ring to another, and the arrows between them follow the ring
 * they are on along the way rather than the one they will end on. Its
 * center is the items' mean, which is a ring's center for two or more
 * evenly spaced items, its radius their mean distance from it, and
 * each angle is taken nearest the angle the item ends at, so arrows
 * keep their direction round.
 */
function liveRing(g: Ring, centers: readonly Vec[]): Ring {
  const n = centers.length;
  if (n < 2 || n !== g.angles.length) {
    return g;
  }
  const c: Vec = [
    centers.reduce((s, q) => s + q[0], 0) / n,
    centers.reduce((s, q) => s + q[1], 0) / n,
  ];
  const r =
    centers.reduce((s, q) => s + Math.hypot(q[0] - c[0], q[1] - c[1]), 0) / n;
  const angles = centers.map((q, k) => {
    const end = g.angles[k]!;
    const now = libm.atan2(q[1] - c[1], q[0] - c[0]);
    const turn = now - end;
    return end + libm.atan2(libm.sin(turn), libm.cos(turn));
  });
  return { ...g, c, r, angles, centers };
}

/**
 * The stretch of ring between item k and the next that lies clear of
 * both, as angles: where it leaves k's box and where it meets the
 * next's. Null when the boxes leave no ring between them.
 */
function clearArc(
  r: number,
  k: number,
  angles: readonly number[],
  sizes: readonly Size[],
): [number, number] | null {
  const n = sizes.length;
  const next = (k + 1) % n;
  const a0 = angles[k]!;
  let a1 = angles[next]!;
  // The way round from k to the next, the short way for its direction.
  const step = angles.length > 1 ? angles[1]! - angles[0]! : 0;
  if (step < 0 && a1 > a0) {
    a1 -= 2 * Math.PI;
  } else if (step > 0 && a1 < a0) {
    a1 += 2 * Math.PI;
  }
  const inside = (q: Vec, j: number) => {
    const s = sizes[j]!;
    return (
      Math.abs(q[0] - r * libm.cos(angles[j]!)) < s.width / 2 + ARC_CLEAR &&
      Math.abs(q[1] - r * libm.sin(angles[j]!)) < s.height / 2 + ARC_CLEAR
    );
  };
  const samples = 240;
  let start: number | null = null;
  let end: number | null = null;
  for (let i = 0; i <= samples; i++) {
    const a = a0 + ((a1 - a0) * i) / samples;
    const q: Vec = [r * libm.cos(a), r * libm.sin(a)];
    if (!inside(q, k) && !inside(q, next)) {
      start ??= a;
      end = a;
    } else if (start !== null && inside(q, next)) {
      break;
    }
  }
  return start === null || end === null || start === end ? null : [start, end];
}

/** The length of the shortest clear stretch of ring between neighbors. */
function shortestArc(
  r: number,
  angles: readonly number[],
  sizes: readonly Size[],
): number {
  let shortest = Infinity;
  for (let k = 0; k < sizes.length; k++) {
    const arc = clearArc(r, k, angles, sizes);
    shortest = Math.min(
      shortest,
      arc === null ? 0 : Math.abs(arc[1] - arc[0]) * r,
    );
  }
  return shortest;
}

/** Pairs of items, for messages: "a" and "b", "c" and "d". */
function pairsOf(pairs: readonly [string, string][]): string {
  return pairs.map(([a, b]) => `"${a}" and "${b}"`).join(", ");
}

export const Cycle = component({
  describe:
    'Lays out nodes evenly around a ring, the first at the top, clockwise unless "clockwise": false. An arrow runs along the ring from each to the next and the last back to the first ("arrows": false for none). The arrows are keyed arc1, arc2, …; a flow along the Cycle runs once round.',
  props: cycleProps,
  arranges: "items",
  arrange: (p, sizes) => ring(p, sizes),
  // Each arrow comes in with the item it points at, and the last, back
  // to the first, with the last item, when both its ends are there.
  itemParts: (props) => {
    const items = (props as { items?: unknown } | undefined)?.items;
    if (!Array.isArray(items) || items.length < 2) {
      return undefined;
    }
    const n = items.length;
    return items.map((_, k) =>
      k === 0 ? [] : k === n - 1 ? [`arc${k}`, `arc${n}`] : [`arc${k}`],
    );
  },
  render: (p, ctx) => {
    const a = arranged(ctx);
    if (a === null) {
      return [];
    }
    const g = liveRing(ring(p, a.sizes), a.centers);
    const items = p.items;
    const n = a.sizes.length;
    // A ring given its radius can be too small for what it holds: items
    // that touch, or no room between them for an arrow to read.
    if (p.radius !== undefined && n === items.length) {
      const touching: [string, string][] = [];
      const cramped: [string, string][] = [];
      for (let k = 0; k < n; k++) {
        const j = (k + 1) % n;
        const [ax, ay] = g.centers[k]!;
        const [bx, by] = g.centers[j]!;
        const sa = a.sizes[k]!;
        const sb = a.sizes[j]!;
        const apart = Math.max(
          Math.abs(bx - ax) - (sa.width + sb.width) / 2,
          Math.abs(by - ay) - (sa.height + sb.height) / 2,
        );
        const arc = clearArc(g.r, k, g.angles, a.sizes);
        const room = arc === null ? 0 : Math.abs(arc[1] - arc[0]) * g.r;
        if (apart <= 0.02) {
          touching.push([items[k]!, items[j]!]);
        } else if (p.arrows && room < ARC_HEAD * 1.5) {
          cramped.push([items[k]!, items[j]!]);
        }
      }
      if (touching.length + cramped.length > 0) {
        const what = [
          touching.length > 0 ? `${pairsOf(touching)} touch` : "",
          cramped.length > 0
            ? `${pairsOf(cramped)} leave no room for the arrow between them, so it is left out`
            : "",
        ].filter((s) => s !== "");
        ctx.warn(
          `on a ring of radius ${p.radius}, ${what.join(", and ")}; give a larger "radius", or leave "radius" out to size the ring to fit`,
          "radius",
        );
      }
    }
    if (!p.arrows || p.width <= 0) {
      return [];
    }
    const size = ARC_HEAD;
    const out: Element[] = [];
    for (let k = 0; k < n; k++) {
      const arc = clearArc(g.r, k, g.angles, a.sizes);
      if (arc === null || Math.abs(arc[1] - arc[0]) * g.r < size * 1.5) {
        continue;
      }
      const [s, e] = arc;
      const sign = Math.sign(e - s);
      // The shaft stops where the head begins.
      const back = e - (sign * size) / g.r;
      const tip: Vec = [g.c[0] + g.r * libm.cos(e), g.c[1] + g.r * libm.sin(e)];
      const dir: Vec = [-libm.sin(e) * sign, libm.cos(e) * sign];
      out.push({
        kind: "group",
        key: `arc${k + 1}`,
        color: p.color,
        width: p.width,
        children: [
          {
            kind: "path",
            key: "shaft",
            d: P.arc(g.c[0], g.c[1], g.r, s, back),
            fill: null,
          },
          head("head", tip, dir, size),
        ],
      });
    }
    return out;
  },
});

// ----- Quadrant -------------------------------------------------------------

const quadrantProps = z.object({
  items: z.array(z.string()).min(1).max(4),
  x: z.string().optional(),
  y: z.string().optional(),
  gap: z.number().nonnegative().default(0.3),
  color: colorSchema.default("gray-light"),
  labelSize: z.number().positive().default(0.32),
  /**
   * The least width and height of the whole, axes and labels with it:
   * the cells grow to fill it, their items centered in them.
   */
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
});

type QuadrantProps = z.infer<typeof quadrantProps>;

/** Between the cells and an axis. */
const AXIS_GAP = 0.3;

/** How far an axis runs past the cells, toward its arrowhead. */
const AXIS_RUN = 0.35;

interface Quad {
  readonly cell: Size;
  /** The grid of cells, from the layout's center. */
  readonly grid: Box;
  readonly width: number;
  readonly height: number;
  readonly centers: readonly Vec[];
}

/**
 * A two-by-two of equal cells, so the axes cross the middle of each
 * side, with room left and below for the axes and their labels.
 */
function quad(p: QuadrantProps, sizes: readonly Size[]): Quad {
  const room = (name: string | undefined) =>
    AXIS_GAP + (name === undefined ? 0 : p.labelSize * 1.6);
  const left = room(p.y);
  const below = room(p.x);
  // As large as the largest item, or as a given size leaves each cell.
  const cell = {
    width: Math.max(
      0,
      ...sizes.map((s) => s.width),
      ((p.width ?? 0) - left - AXIS_RUN - p.gap) / 2,
    ),
    height: Math.max(
      0,
      ...sizes.map((s) => s.height),
      ((p.height ?? 0) - below - AXIS_RUN - p.gap) / 2,
    ),
  };
  const gw = 2 * cell.width + p.gap;
  const gh = 2 * cell.height + p.gap;
  const width = left + gw + AXIS_RUN;
  const height = below + gh + AXIS_RUN;
  const grid = {
    x0: -width / 2 + left,
    y0: -height / 2 + below,
    x1: -width / 2 + left + gw,
    y1: -height / 2 + below + gh,
  };
  const xs = [grid.x0 + cell.width / 2, grid.x1 - cell.width / 2];
  const ys = [grid.y1 - cell.height / 2, grid.y0 + cell.height / 2];
  return {
    cell,
    grid,
    width,
    height,
    centers: sizes.map((_, i): Vec => [xs[i % 2]!, ys[Math.floor(i / 2)]!]),
  };
}

export const Quadrant = component({
  describe:
    'Lays out up to four nodes as a two-by-two in reading order, in equal cells. Axes run along the bottom (labeled by "x") and up the left ("y"), each pointing toward more. Cells are as large as the largest item; "width" and "height" make the whole at least that large, the cells growing to fill it.',
  props: quadrantProps,
  arranges: "items",
  arrange: (p, sizes) => quad(p, sizes),
  render: (p, ctx) => {
    const a = arranged(ctx);
    if (a === null) {
      return [];
    }
    const q = quad(p, a.sizes);
    const ox = q.grid.x0 - AXIS_GAP;
    const oy = q.grid.y0 - AXIS_GAP;
    const size = 0.2;
    const axis = (key: string, to: Vec, dir: Vec): Element => ({
      kind: "group",
      key,
      color: p.color,
      width: 0.04,
      children: [
        {
          kind: "path",
          key: "shaft",
          d: P.polyline([
            [ox, oy],
            [to[0] - dir[0] * size, to[1] - dir[1] * size],
          ]),
          fill: null,
        },
        head("head", to, dir, size),
      ],
    });
    return [
      axis("xAxis", [q.grid.x1 + AXIS_RUN, oy], [1, 0]),
      axis("yAxis", [ox, q.grid.y1 + AXIS_RUN], [0, 1]),
      p.x === undefined
        ? null
        : label(p.x, {
            key: "xLabel",
            size: p.labelSize,
            color: p.color,
            align: "center",
            valign: "top",
            at: [(q.grid.x0 + q.grid.x1) / 2, oy - 0.14],
          }),
      p.y === undefined
        ? null
        : label(p.y, {
            key: "yLabel",
            size: p.labelSize,
            color: p.color,
            align: "center",
            valign: "bottom",
            rotate: 90,
            at: [ox - 0.14, (q.grid.y0 + q.grid.y1) / 2],
          }),
    ];
  },
});

// ----- Staircase ------------------------------------------------------------

const staircaseProps = z.object({
  items: z.array(z.string()).min(1),
  rise: z.number().positive().optional(),
  gap: z.number().nonnegative().default(0.3),
  steps: z.boolean().default(true),
  color: colorSchema.default("gray"),
});

type StaircaseProps = z.infer<typeof staircaseProps>;

/** How far an item stands above its tread. */
const LIFT = 0.12;

/** The depth of the staircase's body under its lowest tread. */
const BASE = 0.3;

interface Stairs {
  /** Each tread's left and right ends and its height. */
  readonly treads: readonly { x0: number; x1: number; y: number }[];
  readonly base: number;
  readonly width: number;
  readonly height: number;
  readonly centers: readonly Vec[];
}

/**
 * Steps rising left to right: every tread as wide as the widest item
 * plus the gap, each a rise above the last, each item standing on its
 * own tread.
 */
function stairs(p: StaircaseProps, sizes: readonly Size[]): Stairs {
  const tread = Math.max(0, ...sizes.map((s) => s.width)) + p.gap;
  const rise = p.rise ?? Math.max(0.5, ...sizes.map((s) => s.height * 0.75));
  const n = sizes.length;
  const top = Math.max(...sizes.map((s, k) => k * rise + LIFT + s.height));
  const width = n * tread;
  const height = top + BASE;
  // From the layout's center: x from -width/2, y from the base up.
  const x0 = -width / 2;
  const y0 = -height / 2 + BASE;
  return {
    treads: sizes.map((_, k) => ({
      x0: x0 + k * tread,
      x1: x0 + (k + 1) * tread,
      y: y0 + k * rise,
    })),
    base: -height / 2,
    width,
    height,
    centers: sizes.map((s, k): Vec => [
      x0 + (k + 0.5) * tread,
      y0 + k * rise + LIFT + s.height / 2,
    ]),
  };
}

export const Staircase = component({
  describe:
    'Lays out nodes as steps rising left to right, each on its own tread a "rise" above the last. The steps are drawn under them ("steps": false for none). The steps are keyed step1, step2, …, each arriving with its item.',
  props: staircaseProps,
  arranges: "items",
  arrange: (p, sizes) => stairs(p, sizes),
  itemParts: (props) => {
    const items = (props as { items?: unknown } | undefined)?.items;
    return Array.isArray(items)
      ? items.map((_, k) => [`step${k + 1}`])
      : undefined;
  },
  render: (p, ctx) => {
    const a = arranged(ctx);
    if (a === null || !p.steps) {
      return [];
    }
    const s = stairs(p, a.sizes);
    const n = s.treads.length;
    // One piece per step, so each can arrive with its item: the column
    // of body under its tread, filled, and the edge it adds to the
    // staircase's outline, stroked. Each fill reaches a hair under the
    // next, which covers it, so the body shows no seam between steps.
    return s.treads.map((t, k): Element => {
      const below = k === 0 ? s.base : s.treads[k - 1]!.y;
      const edge = new P.PathBuilder()
        .moveTo(t.x0, s.base)
        .lineTo(t.x1, s.base)
        .moveTo(t.x0, below)
        .lineTo(t.x0, t.y)
        .lineTo(t.x1, t.y);
      if (k === n - 1) {
        edge.lineTo(t.x1, s.base);
      }
      const reach = k === n - 1 ? 0 : 0.02;
      return {
        kind: "group",
        key: `step${k + 1}`,
        children: [
          {
            kind: "path",
            key: "body",
            d: P.polyline(
              [
                [t.x0, s.base],
                [t.x0, t.y],
                [t.x1 + reach, t.y],
                [t.x1 + reach, s.base],
              ],
              true,
            ),
            fill: tint(p.color, 0.22),
            stroke: null,
          },
          {
            kind: "path",
            key: "edge",
            d: edge.build(),
            color: p.color,
            fill: null,
            width: 0.035,
            join: "round",
          },
        ],
      };
    });
  },
});

// ----- Bands ----------------------------------------------------------------

const bandSchema = z.object({
  label: z.string(),
  items: z.array(z.string()).min(1),
  color: colorSchema.optional(),
  name: z.string().optional(),
  line: z.string().optional(),
});

const BAND_COLORS = ["teal", "blue", "gray", "purple", "orange", "green"];

export const Bands = component({
  describe:
    'Full-width bands behind a layered stack, listed top to bottom. Each spans the nodes in its "items" and meets the next band halfway between, its label in the top-left corner; "line" draws a labeled dashed boundary along its top. Draws behind everything and moves nothing. Each band is a part, named by "name" or band1, band2, ….',
  props: z.object({
    bands: z.array(bandSchema).min(1),
    pad: z.number().nonnegative().default(0.3),
    labelSize: z.number().positive().default(0.3),
  }),
  nodeProps: ["bands.*.items"],
  backdrop: true,
  render: (p, ctx) => {
    const rows = bandRows(p, ctx);
    const out: Element[] = [];
    p.bands.forEach((band, i) => {
      const row = rows[i]!;
      const color = band.color ?? BAND_COLORS[i % BAND_COLORS.length]!;
      const children: (Element | null)[] = [
        {
          kind: "path",
          key: "fill",
          d: P.rect(row.x0, row.y0, row.x1 - row.x0, row.y1 - row.y0, 0),
          fill: tint(color, 0.12),
          stroke: null,
        },
        label(band.label, {
          key: "label",
          size: p.labelSize,
          italic: true,
          align: "left",
          valign: "top",
          color: light(color),
          at: [row.x0 + 0.35, row.y1 - 0.22],
        }),
      ];
      if (band.line !== undefined) {
        children.push(
          {
            kind: "path",
            key: "line",
            d: P.polyline([
              [row.x0, row.y1],
              [row.x1, row.y1],
            ]),
            color,
            width: 0.04,
            dash: [0.2, 0.15],
            fill: null,
          },
          label(band.line, {
            key: "lineLabel",
            size: p.labelSize * 0.9,
            align: "right",
            valign: "bottom",
            color: light(color),
            at: [row.x1 - 0.35, row.y1 + 0.08],
          }),
        );
      }
      out.push({
        kind: "group",
        key: bandName(band, i),
        children: children.filter((c): c is Element => c !== null),
      });
    });
    return out;
  },
  parts: (p, ctx) => {
    const rows = bandRows(p, ctx);
    return Object.fromEntries(
      p.bands.map((band, i) => {
        const r = rows[i]!;
        return [bandName(band, i), [r.x0, r.y0, r.x1, r.y1] as const];
      }),
    );
  },
});

function bandName(band: { name?: string | undefined }, i: number): string {
  return band.name ?? `band${i + 1}`;
}

/**
 * Each band's region, top to bottom: the full width of the frame, and
 * from its nodes, padded at the top and bottom of the stack, to halfway
 * to the next band's nodes between bands.
 */
function bandRows(
  p: {
    bands: readonly { label: string; items: readonly string[] }[];
    pad: number;
  },
  ctx: RenderContext,
): Box[] {
  const extents = p.bands.map((band) => {
    let box = EMPTY_BOX;
    for (const id of band.items) {
      const info = ctx.nodeInfo(id);
      if (info !== undefined) {
        box = union(box, info.box);
      }
    }
    if (isEmpty(box)) {
      throw new RenderError(
        `band "${band.label}" spans nothing drawn; list nodes that are on screen in its "items"`,
        "bands",
      );
    }
    return box;
  });
  return extents.map((box, i) => {
    const above = extents[i - 1];
    const below = extents[i + 1];
    if (below !== undefined && below.y1 > box.y0 + 1e-6) {
      ctx.warn(
        `band "${p.bands[i]!.label}" reaches down to ${round(box.y0)}, below the top of "${p.bands[i + 1]!.label}" at ${round(below.y1)}, so the two overlap; list bands top to bottom, and keep each band's nodes above the next band's`,
        "bands",
      );
    }
    return {
      x0: FRAME.x0,
      x1: FRAME.x1,
      y1: above === undefined ? box.y1 + p.pad : (above.y0 + box.y1) / 2,
      y0: below === undefined ? box.y0 - p.pad : (box.y0 + below.y1) / 2,
    };
  });
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}
