import type { RGBA } from "../src/color.ts";
import { formatColor, toOklab } from "../src/color.ts";
import type { Look } from "../src/effects.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import type { Box } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox } from "../src/mark.ts";
import type { Region } from "../src/region.ts";
import { contains, regionOf, visible } from "../src/region.ts";

/**
 * Parts the hold merges with what they lie on. Holding the library's
 * true colors off each theme's ground (held.ts) moves a color past a
 * bound to it, and two colors past the same bound meet there: a
 * whale's black pupil on its dark eye, both under the dark ground's
 * floor, became one color. This finds each solid part whose middle lies
 * on another part's fill, that stood apart from it as written, by
 * `APART` in Oklab lightness or more, and that a theme's hold paints
 * within `MERGED` of it in Oklab, lightness and hue together: a hold
 * moves lightness alone, so a part that still differs in hue shows.
 */

/** As far apart as written, in Oklab lightness, as a part must be to count. */
export const APART = 0.03;

/** As close as painted, in Oklab, as counts as one color. */
export const MERGED = 0.015;

/** A part's paint this faint, its alpha times its opacity, is faint by design. */
const SOLID = 0.5;

/** A part merged by a theme's hold with the part beneath it. */
export interface Merged {
  readonly key: string;
  readonly under: string;
  readonly ground: "dark" | "light";
  readonly paint: string;
}

const L = (c: RGBA): number => toOklab(c)[0];

/** The distance of two colors in Oklab. */
function distance(a: RGBA, b: RGBA): number {
  const p = toOklab(a);
  const q = toOklab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** The paint a part shows by: its fill, or its outline where it has none. */
function paintOf(m: Mark): RGBA | null {
  if (m.fill !== null && m.fill[3] * m.opacity >= SOLID) {
    return m.fill;
  }
  return m.stroke !== null && m.width > 0 && m.stroke[3] * m.opacity >= SOLID
    ? m.stroke
    : null;
}

/** As a theme paints a mark's color, but without the hold. */
function unheld(m: Mark, look: Look): (c: RGBA) => RGBA {
  return paintFor({ ...m, held: false }, look);
}

/** The parts of a frame a theme's hold merges with what they lie on. */
export function mergedByHold(f: Frame): Merged[] {
  const marks = f.marks;
  const boxes: Box[] = marks.map((m) => exactMarkBox(m));
  const regions = new Map<number, Region | null>();
  const regionAt = (j: number): Region | null => {
    if (!regions.has(j)) {
      regions.set(j, regionOf(marks[j]!, boxes[j]!));
    }
    return regions.get(j)!;
  };
  const drawn = (m: Mark): boolean =>
    m.glyph === undefined &&
    m.halo !== true &&
    m.image === undefined &&
    m.raster === undefined;
  const out: Merged[] = [];
  marks.forEach((m, i) => {
    const own = paintOf(m);
    if (!drawn(m) || own === null) {
      return;
    }
    const b = boxes[i]!;
    const x = (b.x0 + b.x1) / 2;
    const y = (b.y0 + b.y1) / 2;
    // The part drawn last beneath its middle.
    for (let j = i - 1; j >= 0; j--) {
      const o = marks[j]!;
      const ob = boxes[j]!;
      if (
        !drawn(o) ||
        x < ob.x0 ||
        x > ob.x1 ||
        y < ob.y0 ||
        y > ob.y1 ||
        !visible(o, x, y)
      ) {
        continue;
      }
      const r = regionAt(j);
      if (r === null || !contains(r, x, y)) {
        continue;
      }
      const under =
        o.fill !== null && o.fill[3] * o.opacity >= SOLID ? o.fill : null;
      if (under === null) {
        return;
      }
      for (const [ground, look] of [
        ["dark", DARK],
        ["light", LIGHT],
      ] as const) {
        const a = unheld(m, look)(own);
        const c = unheld(o, look)(under);
        if (Math.abs(L(a) - L(c)) < APART) {
          continue;
        }
        const pa = paintFor(m, look)(own);
        const pc = paintFor(o, look)(under);
        if (distance(pa, pc) < MERGED) {
          out.push({
            key: m.key,
            under: o.key,
            ground,
            paint: `${formatColor(pa)} on ${formatColor(pc)}`,
          });
        }
      }
      return;
    }
  });
  return out;
}
