/**
 * The box a drawing fills, read from its elements: each path's own
 * bounds with half its stroke round them, placed as its groups place
 * it. A clipped group draws only inside parts drawn beside it, so it
 * adds nothing. For a body plan whose layout box is what it draws.
 */

import type { Element } from "./draw.ts";
import { turn } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";

export type Extent = readonly [number, number, number, number];

/** A point of an element's own frame, in the frame it is placed in. */
function placed(el: Element, v: Vec): Vec {
  const pivot = el.pivot ?? [0, 0];
  const s = el.scale ?? 1;
  const [sx, sy] = typeof s === "number" ? [s, s] : s;
  const q = turn(
    [(v[0] - pivot[0]) * sx, (v[1] - pivot[1]) * sy],
    el.rotate ?? 0,
  );
  const at = el.at ?? [0, 0];
  return [at[0] + pivot[0] + q[0], at[1] + pivot[1] + q[1]];
}

/** The box round every mark of `els`, or one at the origin for none. */
export function drawnExtent(els: readonly Element[]): Extent {
  let box: [number, number, number, number] | null = null;
  const take = (el: Element, up: (v: Vec) => Vec): void => {
    const to = (v: Vec): Vec => up(placed(el, v));
    if (el.kind === "group") {
      if (el.clip === undefined) {
        for (const child of el.children) {
          take(child, to);
        }
      }
      return;
    }
    if (el.kind !== "path" || typeof el.d === "string") {
      return;
    }
    const b = P.pathBounds(el.d);
    const pad = el.stroke === null ? 0 : (el.width ?? 0) / 2;
    for (const x of [b.x0 - pad, b.x1 + pad]) {
      for (const y of [b.y0 - pad, b.y1 + pad]) {
        const [px, py] = to([x, y]);
        box =
          box === null
            ? [px, py, px, py]
            : [
                Math.min(box[0], px),
                Math.min(box[1], py),
                Math.max(box[2], px),
                Math.max(box[3], py),
              ];
      }
    }
  };
  for (const el of els) {
    take(el, (v) => v);
  }
  return box ?? [0, 0, 0, 0];
}
