/**
 * A figure's data, apart from Anatomy, the component that draws it
 * (atlas.ts): its shape as an asset of the anatomy family, its loops'
 * decoding, and each part's share of it, which the catalog's search
 * reads. A host that keeps sessions imports it through
 * `@vizmode/scene/fold` without loading the component.
 */

import type { Asset } from "./catalog.ts";
import type { Vec } from "./geometry.ts";

/**
 * A figure: an asset of the anatomy family (catalog.ts), whose head
 * names its parts, their plain names and systems and FMA concepts, and
 * whose body is its drawing, as scripts/anatomy.ts writes it.
 */
export type Figure = Asset<FigureBody>;

/** A figure's drawing: the right's or its only one, and the left's. */
export interface FigureBody extends FigureDrawing {
  /**
   * A figure drawn for each side of the body, as a knee: the left, from
   * the left's own meshes, with the same parts by key. The body's own
   * size and parts are the right's.
   */
  readonly left?: FigureDrawing;
}

/** One side's drawing of a figure, or a figure's only one. */
export interface FigureDrawing {
  /** Its image's size, in the pixels its loops are drawn in, y down. */
  readonly width: number;
  readonly height: number;
  readonly parts: readonly FigurePart[];
}

/** A part as one side draws it, by the key the figure's head names it by. */
export interface FigurePart {
  readonly key: string;
  /** This side's FMA concepts for it. */
  readonly fma: readonly string[];
  /** Its outline's loops, encoded; holes are loops wound the other way. */
  readonly d: readonly string[];
  readonly shadow: readonly string[];
  readonly light: readonly string[];
  /** In a cutaway, where its plane cuts the part: its cut face. */
  readonly section?: readonly string[];
}

/** Google's polyline decoding, in half pixels (scripts/anatomy.ts's encode). */
export function decodeLoop(s: string): Vec[] {
  const out: Vec[] = [];
  let i = 0;
  let x = 0;
  let y = 0;
  const next = () => {
    let shift = 0;
    let n = 0;
    let c: number;
    do {
      c = s.charCodeAt(i++) - 63;
      n |= (c & 0x1f) << shift;
      shift += 5;
    } while (c >= 0x20);
    return n & 1 ? ~(n >> 1) : n >> 1;
  };
  while (i < s.length) {
    x += next();
    y += next();
    out.push([x / 2, y / 2]);
  }
  return out;
}

/**
 * How much of a figure each part is: its outline's area over all its
 * parts', by key, so a search can tell the figure a part is the subject
 * of from one it is only in. The skeleton drawn faintly behind an organ
 * figure (system "context") is no part of what the figure shows, and
 * counts for none. Undefined for an asset that is not an anatomy figure.
 */
export function partShares(asset: Asset): Record<string, number> | undefined {
  if (asset.family !== "anatomy" || asset.kind !== "figure") {
    return undefined;
  }
  const body = asset.body as FigureDrawing;
  const context = new Set(
    asset.parts.filter((p) => p.system === "context").map((p) => p.key),
  );
  const areas = new Map<string, number>();
  for (const part of body.parts) {
    if (context.has(part.key)) {
      continue;
    }
    // Holes are wound the other way, so the signed areas' sum is the
    // part's own, whichever way its outer loops go.
    let signed = 0;
    for (const loop of part.d) {
      const pts = decodeLoop(loop);
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i]!;
        const [x1, y1] = pts[(i + 1) % pts.length]!;
        signed += x0 * y1 - x1 * y0;
      }
    }
    areas.set(part.key, (areas.get(part.key) ?? 0) + Math.abs(signed) / 2);
  }
  const total = [...areas.values()].reduce((a, b) => a + b, 0);
  if (total === 0) {
    return undefined;
  }
  return Object.fromEntries(
    [...areas].map(([key, area]) => [
      key,
      Math.round((area / total) * 1000) / 1000,
    ]),
  );
}
