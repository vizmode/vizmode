import { CEILING, FLOOR } from "../src/anatomy.ts";
import type { RGBA } from "../src/color.ts";
import { BACKGROUND, formatColor, parseColor, toOklab } from "../src/color.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import type { Box } from "../src/geometry.ts";
import * as libm from "../src/libm.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox } from "../src/mark.ts";
import type { Region } from "../src/region.ts";
import { contains, outlinePoints, regionOf, visible } from "../src/region.ts";

/**
 * Parts lost on the bare ground. The contrast check judges a part where
 * it lies on another node's drawing and leaves one on the bare
 * background to the palette, whose tones keep above a floor that shows
 * on the dark ground and under a ceiling that shows on white. A part
 * painted in a color of its own, not a tone, has nothing to keep it
 * there: a clawed frog's black claws, past its toes, were lost on the
 * dark ground, and no check said so. So this holds a figure's parts to
 * the palette's own bounds wherever they meet the bare ground: each
 * solid mark with a third of its edge or more on nothing drawn, in the
 * paint it shows by, its fill or its outline, on the dark ground as
 * authored and on white as the light theme restates it.
 */

const GROUND: RGBA = parseColor(BACKGROUND);

/** A part's paint this faint, its alpha times its opacity, is faint by design. */
const SOLID = 0.6;

/** A line narrower than this is a hairline, faint by design. */
const HAIRLINE = 0.012;

/** How far outside its edge a part's surroundings are read, at most. */
const OUTSIDE = 0.03;

/** At most this many points along a part's edge. */
const SAMPLES = 32;

/** Rounding in a color written as hex, in Oklab lightness. */
const EPS = 0.005;

/** A part lost on a ground: its key, the ground, and the paint it shows. */
export interface Lost {
  readonly key: string;
  readonly ground: "dark" | "light";
  readonly paint: string;
}

/** The parts of a frame lost where they meet the bare ground. */
export function lostOnGround(f: Frame): Lost[] {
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
    m.raster === undefined &&
    m.opening === undefined;
  const covered = (i: number, x: number, y: number): boolean =>
    marks.some((o, j) => {
      const b = boxes[j]!;
      if (
        j === i ||
        !drawn(o) ||
        x < b.x0 ||
        x > b.x1 ||
        y < b.y0 ||
        y > b.y1
      ) {
        return false;
      }
      const r = regionAt(j);
      return r !== null && contains(r, x, y) && visible(o, x, y);
    });
  const lost: Lost[] = [];
  marks.forEach((m, i) => {
    const filled = m.fill !== null && m.fill[3] * m.opacity >= SOLID;
    const stroked =
      m.stroke !== null &&
      m.width >= HAIRLINE &&
      m.stroke[3] * m.opacity >= SOLID;
    // A patch of the ground's own color is the ground showing through.
    const ground =
      filled &&
      !stroked &&
      m.fill.every((v, k) => Math.abs(v - GROUND[k]!) < 1e-3);
    if (!drawn(m) || (!filled && !stroked) || ground) {
      return;
    }
    const paints: RGBA[] = [
      ...(filled ? [m.fill] : []),
      ...(stroked ? [m.stroke] : []),
    ];
    // Just outside its edge, nearer for a small part, a claw, and all
    // round it, for a part so small its outline has few points.
    const own = filled ? regionAt(i) : null;
    const b = boxes[i]!;
    const size = Math.hypot(b.x1 - b.x0, b.y1 - b.y0);
    const d = Math.min(OUTSIDE, size / 4) + (stroked ? m.width / 2 : 0);
    const round = Array.from({ length: 16 }, (_, k): [number, number] => {
      const a = (k / 16) * 2 * Math.PI;
      return [
        (b.x0 + b.x1) / 2 + (size / 2 + d) * libm.cos(a),
        (b.y0 + b.y1) / 2 + (size / 2 + d) * libm.sin(a),
      ];
    });
    const around = [
      ...outlinePoints(m, SAMPLES).flatMap(([x, y]): [number, number][] => [
        [x + d, y],
        [x - d, y],
        [x, y + d],
        [x, y - d],
      ]),
      ...round,
    ].filter(([x, y]) => own === null || !contains(own, x, y));
    const bare = around.filter(([x, y]) => !covered(i, x, y)).length;
    if (around.length === 0 || bare * 3 < around.length) {
      return;
    }
    for (const ground of ["dark", "light"] as const) {
      const look = paintFor(m, ground === "dark" ? DARK : LIGHT);
      // The paint that stands off this ground most is the one it shows by.
      const lightness = paints.map((p) => toOklab(look(p))[0]);
      const L =
        ground === "dark" ? Math.max(...lightness) : Math.min(...lightness);
      if (ground === "dark" ? L < FLOOR - EPS : L > CEILING + EPS) {
        const shown = look(paints[lightness.indexOf(L)]!);
        lost.push({ key: m.key, ground, paint: formatColor(shown) });
      }
    }
  });
  return lost;
}
