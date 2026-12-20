/**
 * The shapes a cut animal's organs are drawn with, placed by shares of
 * the body they lie in (anuran-cut.ts, cephalopod-cut.ts): a soft blob,
 * and a tube whose width may change along it.
 */

import type { Element } from "./draw.ts";
import { path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import * as P from "./path.ts";

/** Places, each a share along the body and a share across it. */
export type Places = readonly (readonly [number, number])[];

/** A smooth line through points, sampled close enough to widen. */
export function along(pts: readonly Vec[], n = 24): Vec[] {
  const line = P.smooth([...pts]);
  return Array.from({ length: n + 1 }, (_, i) => P.pointAt(line, i / n)!);
}

/** The two shapes, for a body laid out by `at`, widths in shares of `size`. */
export function organs(
  at: (along: number, across: number) => Vec,
  size: number,
): {
  readonly blob: (key: string, pts: Places, fill: string) => Element;
  readonly tube: (
    key: string,
    pts: Places,
    wide: number | ((u: number) => number),
    fill: string,
  ) => Element;
} {
  return {
    blob: (key, pts, fill) =>
      path(
        P.smooth(
          pts.map(([a, c]) => at(a, c)),
          true,
        ),
        { key, fill, stroke: null },
      ),
    tube: (key, pts, wide, fill) =>
      path(
        P.polyline(
          ribbon(
            along(pts.map(([a, c]) => at(a, c))),
            typeof wide === "number" ? wide * size : (u) => wide(u) * size,
          ),
          true,
        ),
        { key, fill, stroke: null },
      ),
  };
}
