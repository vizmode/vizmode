/**
 * What the animal rigs share: vector sums, two-bone inverse kinematics
 * for a leg, and the outline a cartoon fill takes.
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
import { clamp } from "./kit.ts";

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

/**
 * Two-bone inverse kinematics: the joint between segments `a` and `b`
 * from `root` toward `target`, bending to the side `bend` (1 forward,
 * -1 back). A target out of reach straightens the leg toward it.
 */
export function reach(
  root: Vec,
  target: Vec,
  a: number,
  b: number,
  bend: 1 | -1,
): { joint: Vec; end: Vec } {
  const dx = target[0] - root[0];
  const dy = target[1] - root[1];
  const far = Math.hypot(dx, dy);
  const d = Math.min(Math.max(far, Math.abs(a - b) + 1e-6), a + b - 1e-6);
  const ux = far < 1e-9 ? 0 : dx / far;
  const uy = far < 1e-9 ? -1 : dy / far;
  const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const angle = bend * Math.acos(cos);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const joint: Vec = [
    root[0] + a * (ux * c - uy * s),
    root[1] + a * (ux * s + uy * c),
  ];
  const end: Vec = [root[0] + ux * d, root[1] + uy * d];
  return { joint, end };
}

/** A box mirrored about x = 0, for a figure facing left. */
export function mirrored(
  b: readonly [number, number, number, number],
): [number, number, number, number] {
  return [-b[2], b[1], -b[0], b[3]];
}
