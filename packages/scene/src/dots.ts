/**
 * Dots: labeled points, as towns on a map or points on a chart, each
 * label set beside its dot with no leader.
 *
 * One node places every label, because labels must keep clear of each
 * other, and only something that sees all of them can. A label takes
 * one of eight places around its dot. Each place has a cost: what the
 * label would cover there, the other labels and dots, the letters and
 * lines of the figure, the edge of the figure or the frame, and last a
 * cartographer's order of preference, beside the dot to its right
 * first. Every label takes its cheapest place given the labels before
 * it, then each looks again given all the others, until none moves. A
 * label with no clear place takes the one that covers least, and the
 * check says what it covers.
 */

import type { Ink, RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, PathElement, TextElement } from "./element.ts";
import { HALO_WIDTH, RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, FRAME, isEmpty, union } from "./geometry.ts";
import { CAPTION_ROOM, EDGE_ROOM } from "./lint.ts";
import * as P from "./path.ts";
import { splitPart } from "./scene.ts";

/** The eight places around a dot, in order of preference. */
const SIDES = [
  "right",
  "above-right",
  "below-right",
  "left",
  "above-left",
  "below-left",
  "above",
  "below",
] as const;

type Side = (typeof SIDES)[number];

const dotSchema = z.object({
  /** Where the dot is: a point in scene space, or "node.part" to name one. */
  at: z.union([z.tuple([z.number(), z.number()]), z.string()]),
  label: z.string().optional(),
  /** The dot's key, for focus and pulse; defaults to its label. */
  key: z.string().optional(),
  color: z.string().optional(),
  side: z.enum(["auto", ...SIDES]).default("auto"),
  /** Hollow, a ring, or filled; the node's "ring" by default. */
  ring: z.boolean().optional(),
});

type Dot = z.infer<typeof dotSchema>;

/**
 * A dot's key: its own, or its label without the characters that part
 * key paths and names ("St. Louis" is "St Louis"), or its place.
 */
function dotKey(dot: Dot, i: number): string {
  return dot.key ?? dot.label?.replace(/[./]/g, "") ?? `dot${i}`;
}

/**
 * What covering each thing costs a label, in one scale: anything that
 * hides a word or a dot costs more than every lesser fault together, so
 * a label crosses a line or leaves the figure before it covers a word.
 */
const COST = {
  /** Past the frame's edge, or under the captions. */
  frame: 10000,
  /** On another label, or on a dot. */
  cover: 1000,
  /** On a letter of the figure. */
  letter: 1000,
  /** Across a line too wide for the label's halo to paint out. */
  wide: 300,
  /** Out of the figure it labels. */
  outside: 100,
  /** Across a line its halo paints out. */
  line: 20,
  /** Each step down the order of preference. */
  rank: 1,
} as const;

/** A filled mark no wider or taller than this is a dot or a head. */
const SPOT = 0.3;

/** What a frame leaves for labels: inside its edges, above the captions. */
const ROOM: Box = {
  x0: FRAME.x0 + EDGE_ROOM,
  y0: FRAME.y0 + CAPTION_ROOM,
  x1: FRAME.x1 - EDGE_ROOM,
  y1: FRAME.y1 - EDGE_ROOM,
};

export const Dots = component({
  describe:
    'Labeled points, as towns on a map or points on a chart. Each label goes on the side of its dot that keeps it clear of the other labels and dots and of the lines and words of the figure it labels, inside that figure, with no leader. dots: [{"at": [x, y], "label": "Riverford"}], where "at" is a point in scene space or names one ("map.ford", or {"$": "@plot.a"}). around: the node or nodes whose drawing the labels keep clear of and stay inside. side: one of right, left, above, below, above-right, above-left, below-right, below-left to fix one; otherwise the best. Labels are haloed (halo: false to drop it). "ring": true, on the node or on one dot, draws it hollow. Each dot is keyed by its label, or its "key". Takes no place: it draws where its points are. A node added after it draws over its labels; to keep them on top of markers added later, give the Dots a higher "z".',
  props: z.object({
    dots: z.array(dotSchema).min(1),
    around: z.union([z.string(), z.array(z.string()).min(1)]).optional(),
    r: z.number().positive().default(0.08),
    size: z.number().positive().default(0.3),
    color: z.string().default("ink"),
    halo: z.union([z.boolean(), z.string()]).default(true),
    /** Every dot hollow, a ring, unless it says otherwise. */
    ring: z.boolean().default(false),
  }),
  nodeProps: ["dots.*.at", "around"],
  arrivals: (props) => {
    const dots = (props as { dots?: unknown } | undefined)?.dots;
    if (!Array.isArray(dots)) {
      return undefined;
    }
    const keys: string[] = [];
    for (const [i, d] of (dots as unknown[]).entries()) {
      const parsed = dotSchema.safeParse(d);
      if (!parsed.success) {
        return undefined;
      }
      keys.push(dotKey(parsed.data, i));
    }
    return keys;
  },
  labels: (p) =>
    Object.fromEntries(
      p.dots.map((dot, i) => [
        dotKey(dot, i),
        typeof dot.at === "string" ? [dot.at] : [],
      ]),
    ),
  render: (p, ctx) => {
    const around = p.around === undefined ? [] : [p.around].flat();
    const figure = around.reduce<Box>((b, id) => {
      const info = ctx.nodeInfo(id);
      return info === undefined ? b : union(b, info.box);
    }, EMPTY_BOX);
    const clear = around
      .map((id) => ctx.inkOf(id))
      .filter((c): c is Ink => c !== undefined);
    const keys = new Set<string>();
    const placed: Placed[] = [];
    p.dots.forEach((dot, i) => {
      const key = dotKey(dot, i);
      if (keys.has(key)) {
        throw new RenderError(
          `two dots are keyed "${key}"; give one of them a "key" of its own, such as "${key}2"`,
          `dots[${i}]`,
        );
      }
      keys.add(key);
      const at = pointOf(dot.at, ctx);
      if (at === undefined) {
        // The evaluator has already reported the name as missing.
        return;
      }
      const label =
        dot.label === undefined
          ? undefined
          : ctx.measure(labelElement(dot, p, [0, 0], "left", "middle"));
      const shown = shownOf(dot.at, ctx);
      placed.push({
        dot,
        key,
        at,
        label,
        side: "right",
        // A hidden dot's label waits on its right, unplaced.
        box:
          label === undefined || shown > 0
            ? EMPTY_BOX
            : boxAt("right", at, label, p.r, p.size),
        shown,
      });
    });
    // A dot at a place that does not show, as one behind a globe, fades
    // with it; while it is hidden, its label takes no room from others.
    place(
      placed.filter((d) => d.shown > 0),
      p,
      figure,
      clear,
    );
    return placed.map((d): Element => {
      const color = d.dot.color ?? p.color;
      const children = marker(
        (r, style) => ({
          kind: "path",
          d: P.circle(d.at[0], d.at[1], r),
          ...style,
        }),
        p.r,
        color,
        d.dot.ring ?? p.ring,
        undefined,
      );
      if (d.label !== undefined) {
        const [align, valign] = ALIGN[d.side];
        const b = d.box;
        children.push(
          labelElement(
            d.dot,
            p,
            [
              align === "left" ? b.x0 : align === "right" ? b.x1 : mid(b)[0],
              valign === "bottom" ? b.y0 : valign === "top" ? b.y1 : mid(b)[1],
            ],
            align,
            valign,
          ),
        );
      }
      return {
        kind: "group",
        key: d.key,
        children,
        ...(d.shown < 1 ? { opacity: d.shown } : {}),
      };
    });
  },
});

/** How far a ripple spreads, in radii past the dot's own. */
const RIPPLE_REACH = 1.8;

/**
 * A point's marker, keyed "dot": a filled dot, or with `ring` a hollow
 * one, whose outer edge is where the filled dot's would be, so the two
 * take the same room. With `ripple`, a ring keyed "ripple" spreads out
 * from it, beneath it, fading as it goes: one ripple for each whole
 * number the value passes, so a clock param reading it keeps the
 * marker pulsing, and a ripple always spreads the same way whatever
 * the value it starts from. `circle` draws a circle of a radius about
 * the point, as the caller has always drawn its dot.
 */
export function marker(
  circle: (r: number, style: Omit<PathElement, "kind" | "d">) => PathElement,
  r: number,
  color: string,
  ring: boolean,
  ripple: number | undefined,
): Element[] {
  const out: Element[] = [];
  if (ripple !== undefined && Number.isFinite(ripple)) {
    const f = ripple - Math.floor(ripple);
    const spread = r * (1 + RIPPLE_REACH * f);
    const width = Math.max(0.025, r * 0.26) * (1 - 0.4 * f);
    out.push(
      circle(spread - width / 2, {
        key: "ripple",
        color,
        fill: null,
        width,
        // Gone before it starts again, so the restart never shows.
        opacity: 0.9 * (1 - f),
      }),
    );
  }
  if (ring) {
    const width = ringWidth(r);
    out.push(circle(r - width / 2, { key: "dot", color, fill: null, width }));
  } else {
    out.push(circle(r, { key: "dot", fill: color, stroke: null }));
  }
  return out;
}

/** A ring's stroke: bold enough to read as a mark, not a hairline. */
function ringWidth(r: number): number {
  return Math.max(0.035, r * 0.34);
}

/** A dot on its way to its place. */
interface Placed {
  readonly dot: Dot;
  readonly key: string;
  readonly at: Vec;
  /** Its label's box drawn at 0,0, or undefined for a bare dot. */
  readonly label: Box | undefined;
  side: Side;
  /** Where its label is, in scene space. */
  box: Box;
  /** How much of its place shows, from 0 to 1. */
  readonly shown: number;
}

/**
 * How much shows of a point named by "node.part", from 0 to 1: an anchor
 * of a node that says it does not wholly show, as a place behind a
 * globe, or else all of it.
 */
function shownOf(at: Vec | string, ctx: RenderContext): number {
  if (typeof at !== "string") {
    return 1;
  }
  const { node, part } = splitPart(at);
  return part === undefined ? 1 : (ctx.nodeInfo(node)?.shown?.[part] ?? 1);
}

/** A point named by "node.part": an anchor, or the middle of a part or node. */
function pointOf(at: Vec | string, ctx: RenderContext): Vec | undefined {
  if (typeof at !== "string") {
    return at;
  }
  const { node, part } = splitPart(at);
  const info = ctx.nodeInfo(node);
  if (info === undefined) {
    return undefined;
  }
  if (part === undefined) {
    return mid(info.box);
  }
  const box = info.parts[part];
  return box === undefined ? info.anchors[part] : mid(box);
}

/** How the text of a label on each side is aligned to its box. */
const ALIGN: Record<
  Side,
  readonly ["left" | "right" | "center", "top" | "middle" | "bottom"]
> = {
  right: ["left", "middle"],
  left: ["right", "middle"],
  above: ["center", "bottom"],
  below: ["center", "top"],
  "above-right": ["left", "bottom"],
  "above-left": ["right", "bottom"],
  "below-right": ["left", "top"],
  "below-left": ["right", "top"],
};

/**
 * Where a label of a given size goes on a side of its dot. It keeps
 * the room a Dot's label keeps, growing with the text; on a diagonal
 * its near corner sits that far from the dot each way, less a little,
 * since a corner already stands clear of the dot's round edge.
 */
function boxAt(side: Side, at: Vec, label: Box, r: number, size: number): Box {
  const w = label.x1 - label.x0;
  const h = label.y1 - label.y0;
  const off = r + 0.12 * (size / 0.32);
  const diag = off * 0.7;
  const [x, y] = at;
  switch (side) {
    case "right":
      return { x0: x + off, y0: y - h / 2, x1: x + off + w, y1: y + h / 2 };
    case "left":
      return { x0: x - off - w, y0: y - h / 2, x1: x - off, y1: y + h / 2 };
    case "above":
      return { x0: x - w / 2, y0: y + off, x1: x + w / 2, y1: y + off + h };
    case "below":
      return { x0: x - w / 2, y0: y - off - h, x1: x + w / 2, y1: y - off };
    case "above-right":
      return { x0: x + diag, y0: y + diag, x1: x + diag + w, y1: y + diag + h };
    case "above-left":
      return { x0: x - diag - w, y0: y + diag, x1: x - diag, y1: y + diag + h };
    case "below-right":
      return { x0: x + diag, y0: y - diag - h, x1: x + diag + w, y1: y - diag };
    case "below-left":
      return { x0: x - diag - w, y0: y - diag - h, x1: x - diag, y1: y - diag };
  }
}

/**
 * Gives each label its place: the cheapest given the labels placed
 * before it, then, round after round, the cheapest given all the
 * others, until a round moves none. A move lowers the sum of every
 * label's cost, since a label two labels share costs each of them, so
 * the rounds end; a cap bounds them all the same.
 */
function place(
  dots: Placed[],
  p: { r: number; size: number; halo: boolean | string },
  figure: Box,
  clear: readonly Ink[],
): void {
  // A line no wider than a label's halo is painted out round its letters.
  const halo = p.halo === false ? 0 : p.size * HALO_WIDTH;
  const labeled = dots.filter((d) => d.label !== undefined);
  // What labels keep clear of in the figure: its lines, each with the
  // box around it, to pass over those nowhere near a place without
  // looking at their points; its letters; and its dots and heads.
  // Large fills are the ground a label sits on, as land under a name.
  const lines: { points: Vec[]; width: number; box: Box }[] = [];
  const letters: Box[] = [];
  for (const m of clear.flatMap((ink) => ink.marks)) {
    const small = m.box.x1 - m.box.x0 <= SPOT && m.box.y1 - m.box.y0 <= SPOT;
    if (m.text || (m.filled && small)) {
      letters.push(m.box);
    } else if (m.width > 0) {
      for (const poly of m.lines) {
        const points: Vec[] = [];
        for (let i = 0; i + 1 < poly.length; i += 2) {
          points.push([poly[i]!, poly[i + 1]!]);
        }
        lines.push({ points, width: m.width, box: m.box });
      }
    }
  }
  const cost = (d: Placed, side: Side, others: readonly Placed[]): number => {
    const box = boxAt(side, d.at, d.label!, p.r, p.size);
    let total = SIDES.indexOf(side) * COST.rank;
    if (!inside(box, ROOM)) {
      total += COST.frame;
    }
    if (!isEmpty(figure) && !inside(box, figure)) {
      total += COST.outside;
    }
    // Room kept around another label: a word space up and down, more
    // along a line, so two labels never read as one.
    const apart = grown(box, 0.06, p.size * 0.5);
    for (const o of others) {
      if (o !== d && o.label !== undefined && meets(apart, o.box)) {
        total += COST.cover;
      }
    }
    const near = grown(box, p.r * 0.5, p.r * 0.5);
    for (const o of dots) {
      if (o !== d && pointNear(near, o.at, p.r)) {
        total += COST.cover;
      }
    }
    for (const b of letters) {
      if (meets(box, b)) {
        total += COST.letter;
      }
    }
    for (const line of lines) {
      const pad = line.width / 2;
      if (
        meets(grown(box, pad, pad), line.box) &&
        runsInto(line.points, grown(box, pad, pad))
      ) {
        total += line.width <= halo + 1e-9 ? COST.line : COST.wide;
      }
    }
    return total;
  };
  const best = (d: Placed, others: readonly Placed[]): Side => {
    const fixed = d.dot.side;
    if (fixed !== "auto") {
      return fixed;
    }
    let pick: Side = SIDES[0];
    let low = Infinity;
    for (const side of SIDES) {
      const c = cost(d, side, others);
      if (c < low) {
        low = c;
        pick = side;
      }
    }
    return pick;
  };
  const set = (d: Placed, side: Side): void => {
    d.side = side;
    d.box = boxAt(side, d.at, d.label!, p.r, p.size);
  };
  labeled.forEach((d, i) => set(d, best(d, labeled.slice(0, i))));
  for (let round = 0; round < 8; round++) {
    let moved = false;
    for (const d of labeled) {
      const side = best(d, labeled);
      if (
        side !== d.side &&
        cost(d, side, labeled) < cost(d, d.side, labeled)
      ) {
        set(d, side);
        moved = true;
      }
    }
    if (!moved) {
      break;
    }
  }
}

function labelElement(
  dot: Dot,
  p: { size: number; color: string; halo: boolean | string },
  at: Vec,
  align: "left" | "right" | "center",
  valign: "top" | "middle" | "bottom",
): TextElement {
  return {
    kind: "text",
    key: "label",
    text: dot.label ?? "",
    size: p.size,
    at,
    align,
    valign,
    color: dot.color ?? p.color,
    halo: p.halo,
  };
}

function mid(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function inside(b: Box, area: Box): boolean {
  return (
    b.x0 >= area.x0 && b.x1 <= area.x1 && b.y0 >= area.y0 && b.y1 <= area.y1
  );
}

function grown(b: Box, dy: number, dx: number): Box {
  return { x0: b.x0 - dx, y0: b.y0 - dy, x1: b.x1 + dx, y1: b.y1 + dy };
}

function meets(a: Box, b: Box): boolean {
  return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

/** Whether a point comes within `pad` of a box. */
function pointNear(b: Box, [x, y]: Vec, pad: number): boolean {
  return x > b.x0 - pad && x < b.x1 + pad && y > b.y0 - pad && y < b.y1 + pad;
}

/**
 * Whether a polyline enters a box: some stretch of it, not only some
 * point, since a straight line is flattened to its two ends.
 */
function runsInto(points: readonly Vec[], b: Box): boolean {
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i]!;
    if (pointNear(b, [x, y], 0)) {
      return true;
    }
    if (i > 0 && segmentCrosses(points[i - 1]!, points[i]!, b)) {
      return true;
    }
  }
  return false;
}

/** Whether a segment crosses a box, clipped to it as Liang and Barsky do. */
function segmentCrosses([x0, y0]: Vec, [x1, y1]: Vec, b: Box): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let lo = 0;
  let hi = 1;
  for (const [p, q] of [
    [-dx, x0 - b.x0],
    [dx, b.x1 - x0],
    [-dy, y0 - b.y0],
    [dy, b.y1 - y0],
  ] as const) {
    if (p === 0) {
      if (q < 0) {
        return false;
      }
    } else {
      const t = q / p;
      if (p < 0) {
        lo = Math.max(lo, t);
      } else {
        hi = Math.min(hi, t);
      }
    }
  }
  return lo <= hi;
}
