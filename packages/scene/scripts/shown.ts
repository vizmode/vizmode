/**
 * What a reader can see of a figure's parts: the area each shows once
 * everything in front of it is drawn, and the least of it that can be
 * made out.
 */

import type { FigureDrawing } from "../src/atlas.ts";
import { decodeLoop } from "../src/figure.ts";

/** The least area to be made out, as a share of the picture: a square 1/64 as wide and as high. */
export const LEAST_SHARE = 1 / 64 ** 2;

/**
 * Each part's visible area as a share of the picture, by its key: the
 * pixels whose middle it fills (by the even-odd rule, as it is drawn) and
 * no later part does.
 */
export function shownShares(drawing: FigureDrawing): Map<string, number> {
  const { width: W, height: H, parts } = drawing;
  const top = new Int16Array(W * H).fill(-1);
  for (const [id, part] of parts.entries()) {
    const rows = Array.from({ length: H }, (): number[] => []);
    for (const loop of part.d.map(decodeLoop)) {
      for (const [i, [x1, y1]] of loop.entries()) {
        const [x2, y2] = loop[(i + 1) % loop.length]!;
        const first = Math.max(0, Math.ceil(Math.min(y1, y2) - 0.5));
        const end = Math.min(H, Math.ceil(Math.max(y1, y2) - 0.5));
        for (let y = first; y < end; y++) {
          rows[y]!.push(x1 + ((y + 0.5 - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
    }
    const pixel = (x: number) => Math.min(W, Math.max(0, Math.ceil(x - 0.5)));
    for (const [y, xs] of rows.entries()) {
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        top.fill(id, y * W + pixel(xs[i]!), y * W + pixel(xs[i + 1]!));
      }
    }
  }
  const shows = new Map(parts.map((p) => [p.key, 0]));
  for (const id of top) {
    if (id >= 0) {
      const { key } = parts[id]!;
      shows.set(key, shows.get(key)! + 1 / (W * H));
    }
  }
  return shows;
}

/** The parts too covered, or too small, to be made out on any side drawn. */
export function tooSmall(sides: readonly FigureDrawing[]): Set<string> {
  const shows = sides.map(shownShares);
  return new Set(
    sides
      .flatMap((s) => s.parts.map((p) => p.key))
      .filter((key) => shows.every((s) => (s.get(key) ?? 0) < LEAST_SHARE)),
  );
}
