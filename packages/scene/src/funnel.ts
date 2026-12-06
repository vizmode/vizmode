/**
 * Funnel: a layout of stacked bands that taper, top to bottom, or
 * narrow to a waist and widen again, as an hourglass does, or widen as
 * a pyramid does. A sales funnel, the readers who stop at each layer of
 * a paper, the IMRaD hourglass, a hierarchy of needs.
 *
 * Each item stands in a band of its own, and the outline runs through
 * the middles of the bands' sides, so the sides taper smoothly rather
 * than stepping. The outline is the one thing a hand-built version got
 * wrong: sized by eye, it cut through the boxes in the narrow bands.
 * Here the width is found from the items, the least at which every
 * item, at its full height, stands clear of the outline by the band's
 * padding, so nothing it holds can poke out of a narrow band.
 *
 * Side labels name a band or a run of them, outside the outline, with
 * a bracket along a run, as a paper's sections span the hourglass:
 * "Introduction" across context and gap.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type { RenderContext, Size } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { FRAME_WIDTH } from "./geometry.ts";
import { EDGE_ROOM } from "./lint.ts";
import * as P from "./path.ts";
import { suggest } from "./suggest.ts";

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const labelSchema = z.object({
  text: z.string().min(1),
  /** The item it names, or the run of items it spans, first to last. */
  items: z.union([z.string(), z.array(z.string()).min(1)]),
  side: z.enum(["right", "left"]).default("right"),
  name: z
    .string()
    .regex(NAME, 'a name is letters, digits and "_", such as "intro"')
    .optional(),
});

const funnelProps = z.object({
  items: z.array(z.string()).min(1),
  shape: z.enum(["funnel", "hourglass", "pyramid"]).default("funnel"),
  /** Each band's width at its middle, as a share of the widest. */
  widths: z.array(z.number().positive()).optional(),
  /** The narrowest band's width, as a share of the widest. */
  narrow: z.number().positive().max(1).default(0.45),
  /** The widest band's width; by default, the least that clears every item. */
  width: z.number().positive().optional(),
  /** Space around each item inside its band. */
  pad: z.number().nonnegative().default(0.22),
  color: z.string().default("gray"),
  /** Fill colors, one per band in order; by default, the outline's. */
  colors: z.array(z.string()).optional(),
  labels: z.array(labelSchema).default([]),
  labelSize: z.number().positive().default(0.28),
});

type FunnelProps = z.infer<typeof funnelProps>;

/** Between the outline's widest point along a label's span and the label. */
const LABEL_GAP = 0.3;

/** The frame's width inside its edges, which a funnel should fit. */
const ROOM_WIDTH = FRAME_WIDTH - 2 * EDGE_ROOM;

/** How far a bracket's ends turn back toward the bands. */
const TICK = 0.12;

/** Each band's width at its middle, as a share of the widest. */
function shares(p: FunnelProps, n: number): number[] {
  if (p.widths !== undefined) {
    if (p.widths.length !== n) {
      throw new RenderError(
        `"widths" gives ${p.widths.length} width${p.widths.length === 1 ? "" : "s"} for ${n} item${n === 1 ? "" : "s"}; give one per item, top to bottom`,
        "widths",
      );
    }
    const top = Math.max(...p.widths);
    return p.widths.map((w) => w / top);
  }
  if (n === 1) {
    return [1];
  }
  const k = 1 - p.narrow;
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    if (p.shape === "funnel") {
      return 1 - k * t;
    }
    if (p.shape === "pyramid") {
      return p.narrow + k * t;
    }
    // An hourglass: narrowest at the middle, its waist a band, or two
    // bands of one width when their number is even.
    return p.narrow + k * Math.abs(2 * t - 1);
  });
}

interface Shape {
  /** The outline's half-widths, from the top edge down: top, middles, bottom. */
  readonly half: readonly number[];
  /** The heights those half-widths are at, from the layout's center. */
  readonly ys: readonly number[];
  /** Each band's top and bottom. */
  readonly bands: readonly { top: number; bottom: number; mid: number }[];
  readonly width: number;
  readonly height: number;
  /** Where the outline's middle is, across, from the layout's center. */
  readonly cx: number;
  readonly centers: readonly Vec[];
  readonly labels: readonly Label[];
}

interface Label {
  readonly key: string;
  readonly text: TextElement;
  readonly right: boolean;
  /** The span's top and bottom, and how far out its text starts. */
  readonly top: number;
  readonly bottom: number;
  readonly x: number;
  readonly bracket: boolean;
}

/**
 * The half-width of a polyline outline at height y, through points
 * (half[k], ys[k]) with ys descending.
 */
function halfAt(
  half: readonly number[],
  ys: readonly number[],
  y: number,
): number {
  for (let k = 1; k < ys.length; k++) {
    if (y >= ys[k]! - 1e-12) {
      const span = ys[k - 1]! - ys[k]!;
      const t = span <= 0 ? 0 : (ys[k - 1]! - y) / span;
      return half[k - 1]! + (half[k]! - half[k - 1]!) * t;
    }
  }
  return half.at(-1)!;
}

function shapeOf(
  p: FunnelProps,
  sizes: readonly Size[],
  ctx: RenderContext,
): Shape {
  const n = sizes.length;
  const r = shares(p, n);
  // Bands stacked from the top, each as tall as its item and padding.
  const heights = sizes.map((s) => s.height + 2 * p.pad);
  const total = heights.reduce((a, b) => a + b, 0);
  let y = total / 2;
  const bands = heights.map((h) => {
    const band = { top: y, bottom: y - h, mid: y - h / 2 };
    y -= h;
    return band;
  });
  // The outline's share at the top and bottom edges carries on the
  // slope between the first two bands and the last two, so a funnel's
  // sides run straight past its first and last bands.
  const edge = (a: number, b: number, ha: number, hb: number) => {
    const slope = (r[a]! - r[b]!) / ((ha + hb) / 2);
    return Math.max(0.05, r[a]! + (slope * ha) / 2);
  };
  const shareTop = n === 1 ? r[0]! : edge(0, 1, heights[0]!, heights[1]!);
  const shareBottom =
    n === 1 ? r[0]! : edge(n - 1, n - 2, heights[n - 1]!, heights[n - 2]!);
  const share = [shareTop, ...r, shareBottom];
  const ys = [total / 2, ...bands.map((b) => b.mid), -total / 2];
  // The least width at which each item, top to bottom, clears the
  // outline by the padding: the outline is straight between the points
  // above, so checking an item's top, middle and bottom is enough.
  // In half-widths of a share of 1, and the item that needs the most.
  let need = 0;
  let widestItem = 0;
  sizes.forEach((s, i) => {
    const b = bands[i]!;
    for (const at of [b.mid + s.height / 2, b.mid, b.mid - s.height / 2]) {
      const f = halfAt(share, ys, at);
      const want = (s.width / 2 + p.pad) / f;
      if (want > need) {
        need = want;
        widestItem = i;
      }
    }
  });
  const widest = Math.max(...share);
  let scale = need;
  if (p.width !== undefined) {
    if (p.width / (2 * widest) < need - 1e-9) {
      ctx.warn(
        `a width of ${p.width} is too narrow for "${p.items[widestItem]}" in band ${widestItem + 1}, so the funnel is ${round(2 * need * widest)} wide; leave "width" out, or make that item smaller`,
        "width",
      );
    } else {
      scale = p.width / (2 * widest);
    }
  } else if (2 * need * widest > ROOM_WIDTH) {
    ctx.warn(
      `"${p.items[widestItem]}" is too wide for band ${widestItem + 1}, which is narrowed to ${round(r[widestItem]!)} of the widest, so the funnel is ${round(2 * need * widest)} wide; raise "narrow", give "widths" that leave it more room, or make it smaller`,
      p.widths === undefined ? "narrow" : "widths",
    );
  }
  const half = share.map((f) => f * scale);
  const labels = labelsOf(p, bands, half, ys);
  const extent = (right: boolean) =>
    Math.max(
      widest * scale,
      ...labels
        .filter((l) => l.right === right)
        .map((l) => {
          const m = ctx.measure(l.text);
          return l.x + (m.x1 - m.x0);
        }),
    );
  const rightEdge = extent(true);
  const leftEdge = extent(false);
  const cx = (leftEdge - rightEdge) / 2;
  return {
    half,
    ys,
    bands,
    width: leftEdge + rightEdge,
    height: total,
    cx,
    centers: bands.map((b): Vec => [cx, b.mid]),
    labels,
  };
}

function labelsOf(
  p: FunnelProps,
  bands: readonly { top: number; bottom: number }[],
  half: readonly number[],
  ys: readonly number[],
): Label[] {
  const names = new Set<string>();
  return p.labels.map((l, k): Label => {
    const items = typeof l.items === "string" ? [l.items] : l.items;
    const at = items.map((id) => {
      const i = p.items.indexOf(id);
      if (i < 0) {
        throw new RenderError(
          `the label "${l.text}" names "${id}", which is not one of the funnel's items${suggest(id, p.items)}`,
          `labels[${k}].items`,
        );
      }
      return i;
    });
    const first = Math.min(...at);
    const last = Math.max(...at);
    if (last - first + 1 !== new Set(at).size) {
      throw new RenderError(
        `the label "${l.text}" names items that are not next to each other; a label spans a run of bands, so list its first and last`,
        `labels[${k}].items`,
      );
    }
    const key = l.name ?? `label${k + 1}`;
    if (names.has(key)) {
      throw new RenderError(
        `two labels are named "${key}"; give each its own "name"`,
        `labels[${k}].name`,
      );
    }
    names.add(key);
    const top = bands[first]!.top;
    const bottom = bands[last]!.bottom;
    // Clear of the outline wherever the span runs.
    let reach = 0;
    for (const y of [top, bottom, ...ys.filter((v) => v < top && v > bottom)]) {
      reach = Math.max(reach, halfAt(half, ys, y));
    }
    const bracket = last > first;
    const x = reach + LABEL_GAP + (bracket ? TICK + 0.12 : 0);
    const right = l.side === "right";
    return {
      key,
      right,
      top,
      bottom,
      x,
      bracket,
      text: {
        kind: "text",
        key: "text",
        text: l.text,
        size: p.labelSize,
        color: "gray-light",
        align: right ? "left" : "right",
        valign: "middle",
      },
    };
  });
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

/** A tint of a color, faint enough that what sits on it stays legible. */
function tint(color: string, strength: number): string {
  return formatColor(
    lerpColor(parseColor(color), parseColor(PALETTE.background!), 1 - strength),
  );
}

export const Funnel = component({
  describe:
    'Lays out nodes as stacked bands, top to bottom, inside one outline that tapers ("shape": "funnel"), narrows to a waist and widens again ("hourglass"), or widens ("pyramid"); "narrow" is the narrowest band\'s share of the widest (default 0.45), or "widths" gives each band\'s share. The width is found from the items, so the outline clears everything in the narrow bands; "width" sets it wider. "colors" fills each band; "labels": [{"text": "Introduction", "items": ["ctx", "gap"], "side"?: "left"}] names a band or a run of them outside the outline, with a bracket along a run. Each band is a part, "funnel.band2", lighting its item with it; labels are keyed label1, label2 (or "name").',
  props: funnelProps,
  arranges: "items",
  arrange: (p, sizes, ctx) => {
    const s = shapeOf(p, sizes, ctx);
    return { width: s.width, height: s.height, centers: s.centers };
  },
  itemParts: (props) => {
    const items = (props as { items?: unknown } | undefined)?.items;
    return Array.isArray(items)
      ? items.map((_, k) => [`band${k + 1}`])
      : undefined;
  },
  itemGroups: (props) => {
    const items = (props as { items?: unknown } | undefined)?.items;
    return Array.isArray(items)
      ? Object.fromEntries(items.map((_, k) => [`band${k + 1}`, [k]]))
      : undefined;
  },
  render: (p, ctx) => {
    const a = ctx.arrangement;
    if (a === undefined) {
      return [];
    }
    return drawFunnel(p, shapeOf(p, a.sizes, ctx));
  },
});

function drawFunnel(p: FunnelProps, s: Shape): Element[] {
  const at = (y: number) => halfAt(s.half, s.ys, y);
  const out: Element[] = s.bands.map((b, k): Element => {
    // The band's outline: down its right side through its middle, back
    // up its left, so it meets its neighbors' along a level line.
    const right: Vec[] = [
      [s.cx + at(b.top), b.top],
      [s.cx + at(b.mid), b.mid],
      [s.cx + at(b.bottom), b.bottom],
    ];
    const left = right.map(([x, y]): Vec => [2 * s.cx - x, y]).reverse();
    const color = p.colors?.[k] ?? p.color;
    return {
      kind: "group",
      key: `band${k + 1}`,
      children: [
        {
          kind: "path",
          key: "fill",
          d: P.polyline([...right, ...left], true),
          fill: tint(color, 0.22),
          stroke: null,
        },
        ...(k === 0
          ? []
          : [
              {
                kind: "path" as const,
                key: "edge",
                d: P.polyline([
                  [s.cx - at(b.top), b.top],
                  [s.cx + at(b.top), b.top],
                ]),
                fill: null,
                stroke: p.color,
                width: 0.02,
              },
            ]),
      ],
    };
  });
  const side = s.ys.map((y): Vec => [s.cx + at(y), y]);
  out.push({
    kind: "path",
    key: "outline",
    d: P.polyline(
      [...side, ...side.map(([x, y]): Vec => [2 * s.cx - x, y]).reverse()],
      true,
    ),
    fill: null,
    stroke: p.color,
    width: 0.035,
    join: "round",
  });
  for (const l of s.labels) {
    const sign = l.right ? 1 : -1;
    const children: Element[] = [];
    const mid = (l.top + l.bottom) / 2;
    if (l.bracket) {
      const bx = s.cx + sign * (l.x - 0.12);
      const inset = 0.06;
      children.push({
        kind: "path",
        key: "bracket",
        d: P.polyline([
          [bx - sign * TICK, l.top - inset],
          [bx, l.top - inset],
          [bx, l.bottom + inset],
          [bx - sign * TICK, l.bottom + inset],
        ]),
        fill: null,
        stroke: "gray",
        width: 0.025,
        join: "round",
      });
    }
    children.push({ ...l.text, at: [s.cx + sign * l.x, mid] });
    out.push({ kind: "group", key: l.key, children });
  }
  return out;
}
