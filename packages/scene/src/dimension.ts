/**
 * Dimension: a measurement drawn as a drawing office draws one, a line
 * between two points with a tick or an arrowhead at each end and its
 * label set beside the line, never across it, at any angle.
 *
 * The label stays upright and stands off the line by the half of its
 * box that faces the line plus a gap, so an upright dimension carries
 * its label to one side, where a double Arrow's label once crossed the
 * shaft. With an offset the line moves off the points it measures,
 * along its normal, and extension lines run out to it from just clear
 * of each point.
 *
 * Its ends are points or names of points, "seed.bottom", so a dimension
 * between two nodes follows them as they move. It takes no place.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { line, path, text } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import { splitPart } from "./scene.ts";

/** A point [x, y], or a node, its anchor or its part: "seed.bottom". */
export const end = z.union([z.tuple([z.number(), z.number()]), z.string()]);

const props = z.object({
  /** A point [x, y], or a node, its anchor or its part: "seed.bottom". */
  from: end,
  to: end,
  label: z.string().optional(),
  /** How far the line stands off the points, along its left normal. */
  offset: z.number().default(0),
  ends: z.enum(["ticks", "arrows"]).default("ticks"),
  /** Puts the label on the other side of the line. */
  flip: z.boolean().default(false),
  size: z.number().positive().default(0.3),
  color: z.string().default("gray-light"),
  width: z.number().positive().default(0.03),
});

type Props = z.infer<typeof props>;

/** Half a tick's length, and an arrowhead's length and half width. */
const TICK = 0.11;
const HEAD = 0.16;
const HEAD_HALF = 0.07;

/** Room between the label and the line, and between a point and its extension line. */
const LABEL_GAP = 0.1;
const POINT_GAP = 0.06;

/**
 * Where an end is: a point as given, or a named point's place now, a
 * node's middle, its anchor, or its part's middle. Undefined for a
 * name the evaluator has already reported missing.
 */
export function resolve(
  e: z.infer<typeof end>,
  ctx: RenderContext,
): Vec | undefined {
  if (typeof e !== "string") {
    return e;
  }
  const { node, part } = splitPart(e);
  const info = ctx.nodeInfo(node);
  if (info === undefined) {
    return undefined;
  }
  if (part === undefined) {
    const b = info.box;
    return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }
  const anchor = info.anchors[part];
  if (anchor !== undefined) {
    return anchor;
  }
  const b = info.parts[part];
  // The evaluator has already reported a name the node lacks.
  return b === undefined ? undefined : [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

/** A dimension's geometry: the line's ends and the side its label takes. */
export function dimensionLine(
  a: Vec,
  b: Vec,
  offset: number,
): { from: Vec; to: Vec; dir: Vec; normal: Vec; length: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const length = Math.hypot(dx, dy);
  const dir: Vec = length < 1e-9 ? [1, 0] : [dx / length, dy / length];
  // The left normal: above a line drawn left to right, left of one
  // drawn upward.
  const normal: Vec = [-dir[1], dir[0]];
  return {
    from: [a[0] + normal[0] * offset, a[1] + normal[1] * offset],
    to: [b[0] + normal[0] * offset, b[1] + normal[1] * offset],
    dir,
    normal,
    length,
  };
}

export const Dimension = component({
  describe:
    'A measurement between two points. It is a line with a slash (or "ends": "arrows") at each end and its label set beside the line, upright and clear of it at any angle. from and to are points [x, y] or named points, "seed.bottom", "ruler.top", and it follows them. offset moves the line off the points along its left normal (above a line drawn left to right, left of one drawn up), with extension lines out to it; flip puts the label on the other side. It takes no place.',
  props,
  nodeProps: ["from", "to"],
  render: (p: Props, ctx) => {
    const a = resolve(p.from, ctx);
    const b = resolve(p.to, ctx);
    if (a === undefined || b === undefined) {
      return [];
    }
    const g = dimensionLine(a, b, p.offset);
    const style = { color: p.color, width: p.width };
    const out: Element[] = [];
    // Extension lines, from just clear of each point out past the line.
    if (Math.abs(p.offset) > POINT_GAP) {
      const s = Math.sign(p.offset);
      for (const [key, pt, at] of [
        ["extFrom", a, g.from],
        ["extTo", b, g.to],
      ] as const) {
        out.push(
          line(
            [
              pt[0] + g.normal[0] * s * POINT_GAP,
              pt[1] + g.normal[1] * s * POINT_GAP,
            ],
            [at[0] + g.normal[0] * s * TICK, at[1] + g.normal[1] * s * TICK],
            { key, ...style },
          ),
        );
      }
    }
    out.push(line(g.from, g.to, { key: "line", ...style, cap: "butt" }));
    for (const [key, at, outward] of [
      ["endFrom", g.from, -1],
      ["endTo", g.to, 1],
    ] as const) {
      if (p.ends === "ticks") {
        // A slash across the end, as architects draw it: square across,
        // it would lie along the extension line and vanish into it.
        const t: Vec = [
          (g.normal[0] + g.dir[0]) * Math.SQRT1_2 * TICK,
          (g.normal[1] + g.dir[1]) * Math.SQRT1_2 * TICK,
        ];
        out.push(
          line([at[0] - t[0], at[1] - t[1]], [at[0] + t[0], at[1] + t[1]], {
            key,
            ...style,
            width: p.width * 1.6,
          }),
        );
      } else {
        // An arrowhead whose tip sits on the end, pointing out along the line.
        const head = Math.min(HEAD, g.length / 3);
        const half = (HEAD_HALF * head) / HEAD;
        const back: Vec = [
          at[0] - g.dir[0] * outward * head,
          at[1] - g.dir[1] * outward * head,
        ];
        out.push(
          path(
            P.polyline(
              [
                at,
                [back[0] + g.normal[0] * half, back[1] + g.normal[1] * half],
                [back[0] - g.normal[0] * half, back[1] - g.normal[1] * half],
              ],
              true,
            ),
            { key, fill: p.color, stroke: null },
          ),
        );
      }
    }
    if (p.label !== undefined) {
      const label = text(p.label, {
        key: "label",
        size: p.size,
        align: "center",
        valign: "middle",
        color: p.color,
      });
      const box = ctx.measure(label);
      const w = box.x1 - box.x0;
      const h = box.y1 - box.y0;
      // The side away from what it measures: the offset's, or the left
      // normal's when there is none; flip takes the other.
      const side = (p.offset < 0 ? -1 : 1) * (p.flip ? -1 : 1);
      const n: Vec = [g.normal[0] * side, g.normal[1] * side];
      // How far the box reaches toward the line from its center.
      const reach = (Math.abs(n[0]) * w) / 2 + (Math.abs(n[1]) * h) / 2;
      const mid: Vec = [(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2];
      const d = reach + LABEL_GAP;
      out.push({ ...label, at: [mid[0] + n[0] * d, mid[1] + n[1] * d] });
    }
    return out;
  },
  anchors: (p: Props, ctx) => {
    const a = resolve(p.from, ctx);
    const b = resolve(p.to, ctx);
    if (a === undefined || b === undefined) {
      return {};
    }
    const g = dimensionLine(a, b, p.offset);
    return {
      from: g.from,
      to: g.to,
      mid: [(g.from[0] + g.to[0]) / 2, (g.from[1] + g.to[1]) / 2],
    };
  },
});
