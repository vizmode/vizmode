/**
 * Layers: a cross-section through something built in concentric
 * layers, an egg, the Earth, a cell wall, an onion, a tree's rings, the
 * atmosphere: a core and the layers around it, inside out, each as
 * thick as it is now.
 *
 * A layer's thickness, color and opacity may each follow a param, so
 * the layers can be laid down one by one as a slider moves, and a layer
 * of no thickness is still drawn, clear and keyed, so a label or a
 * focus that names it before it forms is not an error. Each layer past
 * the core is a band, its outline with the next one in cut out of it,
 * filled rather than stroked, so it scales with its node as a stroke
 * would not: a small egg riding a duct keeps its proportions.
 */

import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

const layerSchema = z.object({
  /** The layer's name, which keys it: "egg.shell". */
  name: z.string().regex(/^[A-Za-z_][\w-]*$/, {
    message: "a name of letters, digits, _ and -, starting with a letter",
  }),
  /** The core's radius, for the first; each later layer's own thickness. */
  thickness: z.number().nonnegative(),
  color: z.string().default("gray"),
  opacity: z.number().min(0).max(1).default(1),
});

const props = z.object({
  /** From the core outward. */
  layers: z.array(layerSchema).min(1),
  /**
   * The outline every layer follows: a "circle", an "ellipse" as tall as
   * "aspect" times its width, or an "egg", blunt at the top.
   */
  shape: z.enum(["circle", "ellipse", "egg"]).default("circle"),
  aspect: z.number().positive().default(1.32),
  /**
   * The outer radius the layout keeps room for, so the box holds still
   * while layers grow; by default, the layers as they are now.
   */
  size: z.number().positive().optional(),
});

type Props = z.infer<typeof props>;

/** Points around each outline: enough for a smooth curve at any size. */
const N = 72;

/** The outline at radius r, as points around it, the first at the top. */
function outline(p: Props, r: number): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    if (p.shape === "circle") {
      out.push([r * libm.sin(t), r * libm.cos(t)]);
    } else if (p.shape === "ellipse") {
      out.push([r * libm.sin(t), r * p.aspect * libm.cos(t)]);
    } else {
      // Narrower toward the pointed bottom, as a hen's egg is.
      out.push([
        r * libm.sin(t) * (1 + 0.13 * libm.cos(t)),
        r * p.aspect * libm.cos(t),
      ]);
    }
  }
  return out;
}

/** How far out each layer reaches: its inner and outer radius. */
function radii(p: Props): { inner: number; outer: number }[] {
  let r = 0;
  return p.layers.map((l) => {
    const inner = r;
    r += l.thickness;
    return { inner, outer: r };
  });
}

export const Layers = component({
  describe:
    'A cross-section through something built in concentric layers. It draws an egg, the Earth, a cell wall, an onion, tree rings, the atmosphere. layers, from the core outward: [{"name": "yolk", "thickness": 0.55, "color": "gold"}, {"name": "white", "thickness": {"$": "0.4 * white"}, "color": "gray-light", "opacity": 0.5}, …], the first\'s thickness its radius, each later one\'s its own. Thickness, color and opacity may follow params, so layers form as a slider moves; a layer of thickness 0 is drawn clear but keeps its name, so a label may name it before it forms. shape: "circle", "ellipse" or "egg" (blunt at the top), "aspect" its height over its width. size: the outer radius to keep room for, so the box holds still as layers grow. Each layer is a part by its name ("egg.white") for Callouts, focus and pulse.',
  props,
  render: (p) => {
    const seen = new Set<string>();
    p.layers.forEach((l, i) => {
      if (seen.has(l.name)) {
        throw new RenderError(
          `two layers are named "${l.name}"; each layer's name keys it, so give each its own`,
          `layers[${i}].name`,
        );
      }
      seen.add(l.name);
    });
    const rs = radii(p);
    const shape = (r: number) => P.smooth(outline(p, Math.max(r, 1e-3)), true);
    return p.layers.map((l, i): Element => {
      const { inner, outer } = rs[i]!;
      // A band of no width keeps a sliver of one, so it has a place to
      // be named at; it is drawn clear.
      const d =
        i === 0
          ? shape(outer)
          : [
              ...shape(Math.max(outer, inner + 1e-3)),
              ...P.reversePath(shape(inner)),
            ];
      return path(d, {
        key: l.name,
        fill: l.color,
        stroke: null,
        opacity: outer - inner > 1e-9 ? l.opacity : 0,
      });
    });
  },
  bounds: (p) => {
    const r = p.size ?? radii(p).at(-1)!.outer;
    const pts = outline(p, r);
    const xs = pts.map((q) => q[0]);
    const ys = pts.map((q) => q[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  },
});
