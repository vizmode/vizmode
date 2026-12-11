/**
 * Tiers: nodes on named levels, one above another, such as how a person
 * is seen, idealized above and devalued below. Each level is a band
 * with its name at its left and its nodes in a row across it. Moving a
 * node from one level to another is a set of "tiers" with the node
 * listed on its new level: it slides there, and both levels close up
 * and make room, as between Rows.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type { RenderContext, Size } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, TextElement } from "./element.ts";
import type { Vec } from "./geometry.ts";
import { line1d } from "./layouts.ts";
import * as P from "./path.ts";

const tierSchema = z.object({
  /** Shown at the level's left. */
  label: z.string().optional(),
  /** The level's name as a part, "levels.ideal"; defaults to tier1, tier2, …. */
  name: z.string().optional(),
  items: z.array(z.string()).default([]),
  color: z.string().optional(),
});

const tiersProps = z.object({
  tiers: z.array(tierSchema).min(1),
  /** Between the nodes on one level. */
  gap: z.number().nonnegative().default(0.6),
  /** Between one level's band and the next. */
  tierGap: z.number().nonnegative().default(0.25),
  /** Inside each band, around its nodes. */
  pad: z.number().nonnegative().default(0.3),
  /** The least width the nodes' part of every band takes. */
  width: z.number().nonnegative().default(0),
  labelSize: z.number().positive().default(0.3),
  color: z.string().default("gray"),
});

type TiersProps = z.infer<typeof tiersProps>;

/** A level's name as a part. */
function tierName(t: { name?: string | undefined }, k: number): string {
  return t.name ?? `tier${k + 1}`;
}

/** How tall an empty level stands, so it still reads as a place to go. */
const EMPTY = 0.8;

/** A color blended toward the background, faint enough to sit behind. */
function tint(color: string, strength: number): string {
  return formatColor(
    lerpColor(parseColor(color), parseColor(PALETTE.background!), 1 - strength),
  );
}

function labelOf(p: TiersProps, text: string, color: string): TextElement {
  return {
    kind: "text",
    key: "label",
    text,
    size: p.labelSize,
    italic: true,
    align: "right",
    valign: "middle",
    color: PALETTE[`${color}-light`] === undefined ? color : `${color}-light`,
  };
}

interface Levels {
  readonly width: number;
  readonly height: number;
  /** Where the labels end and the nodes' part of each band begins. */
  readonly inner: number;
  readonly bands: readonly { y0: number; y1: number }[];
  readonly centers: readonly Vec[];
}

/**
 * Lays the levels out top to bottom: a column for their labels, then
 * each level's nodes in a row, centered across the widest level.
 */
function levels(
  p: TiersProps,
  sizes: readonly Size[],
  ctx: RenderContext,
): Levels {
  const labelW = Math.max(
    0,
    ...p.tiers.map((t) => {
      if (t.label === undefined) {
        return 0;
      }
      const b = ctx.measure(labelOf(p, t.label, p.color));
      return b.x1 - b.x0;
    }),
  );
  let k = 0;
  const rows = p.tiers.map((t) => {
    const own = sizes.slice(k, k + t.items.length);
    k += t.items.length;
    return line1d(own, p.gap, "x", "center");
  });
  const inner = Math.max(p.width, ...rows.map((r) => r.width));
  const lead = labelW > 0 ? labelW + 2 * p.pad : 0;
  const width = lead + inner + 2 * p.pad;
  const heights = rows.map(
    (r) => Math.max(r.centers.length === 0 ? EMPTY : r.height, 0) + 2 * p.pad,
  );
  const height =
    heights.reduce((a, b) => a + b, 0) + p.tierGap * (p.tiers.length - 1);
  const bands: { y0: number; y1: number }[] = [];
  const centers: Vec[] = [];
  let top = height / 2;
  const x0 = -width / 2 + lead + p.pad + inner / 2;
  rows.forEach((r, i) => {
    const h = heights[i]!;
    bands.push({ y0: top - h, y1: top });
    for (const c of r.centers) {
      centers.push([x0 + c[0], top - h / 2 + c[1]]);
    }
    top -= h + p.tierGap;
  });
  return { width, height, inner: -width / 2 + lead, bands, centers };
}

export const Tiers = component({
  describe:
    'Lays out nodes on named levels, top to bottom, each level a band with its label at its left and its nodes in a row across it. The levels are "tiers": [{"label": "idealized", "name": "ideal", "items": ["mom"]}, {"label": "devalued", "name": "low", "items": []}]. A level may be empty. To move a node to another level, set "tiers" with it listed there: it slides across, as between Rows. Each level is a part, "levels.ideal" (or tier1, tier2, …): focus it to light its nodes, pulse it, or point at it.',
  props: tiersProps,
  arranges: "tiers.*.items",
  arrange: (p, sizes, ctx) => levels(p, sizes, ctx),
  render: (p, ctx) => {
    const a = ctx.arrangement;
    if (a === undefined) {
      return [];
    }
    // The bands stand where the levels end, at the size the layout has
    // now, so they grow and shrink with it while nodes move between them.
    const l = levels(p, a.sizes, ctx);
    const sx = l.width > 0 ? a.width / l.width : 1;
    const sy = l.height > 0 ? a.height / l.height : 1;
    return p.tiers.map((t, k): Element => {
      const band = l.bands[k]!;
      const color = t.color ?? p.color;
      const y0 = band.y0 * sy;
      const y1 = band.y1 * sy;
      const x0 = (-l.width / 2) * sx;
      const x1 = (l.width / 2) * sx;
      const children: Element[] = [
        {
          kind: "path",
          key: "band",
          d: P.rect(x0, y0, x1 - x0, y1 - y0, 0.14),
          fill: tint(color, 0.12),
          stroke: null,
        },
      ];
      if (t.label !== undefined) {
        children.push({
          ...labelOf(p, t.label, color),
          at: [l.inner * sx - p.pad, (y0 + y1) / 2],
        });
      }
      return { kind: "group", key: tierName(t, k), children };
    });
  },
  parts: (p, ctx) => {
    const a = ctx.arrangement;
    if (a === undefined) {
      return {};
    }
    const l = levels(p, a.sizes, ctx);
    return Object.fromEntries(
      p.tiers.map((t, k) => {
        const b = l.bands[k]!;
        return [
          tierName(t, k),
          [-l.width / 2, b.y0, l.width / 2, b.y1] as const,
        ];
      }),
    );
  },
  addTo: (props, part, ids) => {
    const tiers = props.tiers;
    if (!Array.isArray(tiers)) {
      return `its "tiers" is not a list of levels`;
    }
    const names = tiers.map((t: unknown, k) =>
      tierName((t ?? {}) as { name?: string }, k),
    );
    const k = names.indexOf(part);
    if (k < 0) {
      return `it has no level "${part}"; its levels are ${names.join(", ")}`;
    }
    const tier = tiers[k] as { items?: unknown };
    const items = Array.isArray(tier.items) ? (tier.items as unknown[]) : [];
    return {
      ...props,
      tiers: tiers.map((t: unknown, j) =>
        j === k ? { ...tier, items: [...items, ...ids] } : t,
      ),
    };
  },
  itemGroups: (props) => {
    const tiers = (props as { tiers?: unknown } | undefined)?.tiers;
    if (!Array.isArray(tiers)) {
      return undefined;
    }
    const out: Record<string, number[]> = {};
    let k = 0;
    tiers.forEach((t: unknown, i) => {
      const items = (t as { items?: unknown } | null)?.items;
      const n = Array.isArray(items) ? items.length : 0;
      out[tierName(t ?? {}, i)] = Array.from({ length: n }, (_, j) => k + j);
      k += n;
    });
    return out;
  },
});
