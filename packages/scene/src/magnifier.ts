/**
 * Magnifier: an inset lens showing a small part of the scene enlarged,
 * live, as a textbook figure insets a close-up beside the whole: the
 * egg as it travels the oviduct, a chip on a board, a cell in a tissue.
 *
 * The lens shows what is drawn, not a second drawing wired to the same
 * params, so it can never disagree with the scene: what moves, grows or
 * changes color under the small circle does so in the lens, and when
 * the thing it follows moves, the small circle goes with it. A ring
 * marks what is enlarged, and two lines join it to the lens, tangent to
 * both, as a drawing office joins a detail to its view. A lens set far
 * from what moves would have them sweep across the whole picture, so
 * they may be cut to stubs pointing the way to the lens, or left out.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { circle, line } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { splitPart } from "./scene.ts";

const props = z.object({
  /** What it enlarges: a node, or a part or anchor of one, "egg.yolk". */
  of: z.string(),
  /** The middle of the lens, in scene space. */
  at: z.tuple([z.number(), z.number()]),
  /** How many times larger the lens shows it. */
  zoom: z.number().min(1).default(4),
  radius: z.number().positive().default(1.4),
  /** The nodes it shows; every node beneath the small circle by default. */
  nodes: z.array(z.string()).optional(),
  color: z.string().default("gray-light"),
  width: z.number().positive().default(0.03),
  /**
   * The lines joining the ring to the lens: whole, cut to stubs that
   * leave the ring toward the lens, or left out.
   */
  lines: z.enum(["full", "stub", "none"]).default("full"),
});

type Props = z.infer<typeof props>;

/** How long a stub is, as a share of the lens's radius. */
const STUB = 0.5;

/** Where the thing enlarged is: its anchor, or the middle of its part or box. */
function sourceOf(p: Props, ctx: RenderContext): Vec | undefined {
  const { node, part } = splitPart(p.of);
  const info = ctx.nodeInfo(node);
  if (info === undefined) {
    return undefined;
  }
  const b = part === undefined ? info.box : info.parts[part];
  if (b !== undefined) {
    return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }
  // The evaluator has already reported a name the node lacks.
  return part === undefined ? undefined : info.anchors[part];
}

/**
 * The two lines tangent to both circles on their outsides, from the
 * small one to the large: none when one circle holds the other.
 */
function tangents(c1: Vec, r1: number, c2: Vec, r2: number): [Vec, Vec][] {
  const dx = c2[0] - c1[0];
  const dy = c2[1] - c1[1];
  const d = Math.hypot(dx, dy);
  if (d <= Math.abs(r2 - r1) + 1e-9) {
    return [];
  }
  const ux = dx / d;
  const uy = dy / d;
  // The normal's component along the line of centers, for outer tangents.
  const c = (r1 - r2) / d;
  const h = Math.sqrt(Math.max(0, 1 - c * c));
  return [1, -1].map((s): [Vec, Vec] => {
    const nx = c * ux - s * h * uy;
    const ny = c * uy + s * h * ux;
    return [
      [c1[0] + r1 * nx, c1[1] + r1 * ny],
      [c2[0] + r2 * nx, c2[1] + r2 * ny],
    ];
  });
}

/** The point `length` along the way from a to b, or b if that is nearer. */
function stub(a: Vec, b: Vec, length: number): Vec {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (d <= length) {
    return b;
  }
  const k = length / d;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}

export const Magnifier = component({
  describe:
    'An inset lens showing a small part of the scene enlarged, live. It shows what is drawn there, moving and changing as the scene does, not a second copy wired to the same params. of: the node, part or anchor it follows ("egg", "tract.magnum"); at: the middle of the lens, in scene space, [x, y] or computed ({"$": "@clock.top + [0, 2]"}); zoom: how many times larger (default 4); radius: the lens\'s. A ring marks what is enlarged, joined to the lens by two lines; for a lens set far from something that moves, whose lines would sweep across the picture, "lines": "stub" cuts them to short stubs pointing the way, and "none" leaves them out. Labels on what the lens shows ("zoom.egg") may run across the rest of what it shows. It shows the shapes and lines of every node under the ring, but not their text, nor nodes on the screen; "nodes" lists the ones to show instead. Give it a "z" above what it may cover. Takes no place: it draws where "at" puts it.',
  props,
  nodeProps: ["of", "nodes"],
  neighbors: true,
  render: (p, ctx) => {
    const from = sourceOf(p, ctx);
    if (from === undefined) {
      return [];
    }
    const r = p.radius / p.zoom;
    const style = { color: p.color, width: p.width };
    const out: Element[] = [
      circle(r, { key: "ring", at: from, fill: null, ...style }),
    ];
    if (p.lines !== "none") {
      tangents(from, r, p.at, p.radius).forEach(([a, b], i) => {
        out.push(
          line(a, p.lines === "stub" ? stub(a, b, STUB * p.radius) : b, {
            key: i === 0 ? "line1" : "line2",
            ...style,
          }),
        );
      });
    }
    out.push(
      circle(p.radius, {
        key: "face",
        at: p.at,
        fill: "background",
        stroke: null,
      }),
      // The enlargement goes in here, after the face; see `lens`.
      circle(p.radius, { key: "rim", at: p.at, fill: null, ...style }),
    );
    return out;
  },
  lens: (p, ctx) => {
    const from = sourceOf(p, ctx);
    return from === undefined
      ? undefined
      : {
          from,
          to: p.at,
          radius: p.radius,
          zoom: p.zoom,
          ...(p.nodes === undefined ? {} : { nodes: p.nodes }),
        };
  },
});
