/**
 * What the animal rigs share: vector sums and the outline a cartoon fill
 * takes. Their bones are solved by the skeleton (skeleton.ts).
 *
 * The outline is the one thing here with an opinion. A fill's outline
 * is normally its own hue much darker (`edgeOf`), which reads on either
 * background; but a black coat or a crow is already nearly as dark as
 * the dark ground, and an outline darker still leaves the animal a
 * hole in the picture. A dark fill is rimmed in a lighter tone of its
 * own instead, as a backlit animal is, so its shape and the seams
 * between its parts show on the dark ground; on a light one the dark
 * fill carries the shape and the rim reads as sheen.
 */

import { parseColor, toOklab } from "./color.ts";
import type { Opts } from "./draw.ts";
import { edgeOf, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";

export function add(a: Vec, b: Vec): Vec {
  return [a[0] + b[0], a[1] + b[1]];
}

export function scaled(v: Vec, k: number): Vec {
  return [v[0] * k, v[1] * k];
}

/**
 * Below this Oklab lightness a fill is about as dark as the dark
 * ground (#191919 is 0.21): a black coat at 0.33 and a crow at 0.29
 * vanish there, while a brown dog at 0.51 still reads.
 */
const DARK_FILL = 0.42;

/** True for a fill too dark to show against the dark ground alone. */
export function isDark(color: string): boolean {
  try {
    return toOklab(parseColor(color))[0] < DARK_FILL;
  } catch {
    // A bad color is reported by the flattener in the author's words.
    return false;
  }
}

/** The pale tone a dark fill is rimmed in. */
export const RIM = "#e8e0d4";

/**
 * The outlines of an animal whose coat (or back) is `coat`: each
 * fill's own hue darker, or, on an animal as dark as the ground, a
 * dark part's lighter, so its shape still shows there. Only a dark
 * animal is rimmed: a hawk's shaded far wing or an owl's dark beak sit
 * against its own lighter feathers, where a dark outline reads.
 */
export function outlineFor(coat: string): (fill: string) => string {
  const dark = isDark(coat);
  return (fill) => (dark && isDark(fill) ? mix(fill, RIM, 0.42) : edgeOf(fill));
}

/** A part filled and outlined, with the rig's outline width. */
export function filledWith(
  edge: number,
  outline: (fill: string) => string,
): (fill: string, extra?: Opts) => Opts {
  return (fill, extra = {}) => ({
    fill,
    stroke: outline(fill),
    width: edge,
    ...extra,
  });
}

/** A box mirrored about x = 0, for a figure facing left. */
export function mirrored(
  b: readonly [number, number, number, number],
): [number, number, number, number] {
  return [-b[2], b[1], -b[0], b[3]];
}
