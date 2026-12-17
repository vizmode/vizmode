/**
 * Kept shapes, posed: what a body plan draws once, apart from the props
 * that pose it, and moves each frame instead of drawing again (#240).
 *
 * A render that runs every frame costs what it builds (made.ts). A body
 * plan whose whole drawing is made anew whenever a pose prop moves
 * builds tens of thousands of numbers a frame, past what a phone draws
 * in time. Most of a body holds its shape while it moves: a claw's
 * finger turns about its joint, a spot rides the skin it is on. So the
 * body is drawn once at its rest pose, in a part kept apart from the
 * pose props (memo.ts's `keptPart`), and each frame takes those shapes
 * by identity, each carried where the pose puts it: a copy of the
 * element with its placement changed, which holds the same outline.
 * Only what truly bends is drawn again.
 *
 * Every shape keeps its key, so a posed drawing has the key paths of
 * the one drawn afresh: transitions match on them.
 */

import type { Element } from "./element.ts";
import { madeBy, makerOf } from "./element.ts";
import type { Vec } from "./geometry.ts";

/** A copy of an element with some of its props changed, made by what made it. */
export function restyled<T extends Element>(
  e: T,
  set: Readonly<Partial<Record<string, unknown>>>,
): T {
  return madeBy({ ...e, ...set }, makerOf(e) ?? e.kind);
}

/**
 * A similarity of the plane: turned by `rotate` degrees counterclockwise
 * and sized by `scale` about `pivot`, which then lands at `to`.
 */
export interface Carry {
  readonly pivot: Vec;
  readonly to: Vec;
  readonly rotate: number;
  readonly scale: number;
}

/** Where a carry takes point `p`. */
export function carried(c: Carry, p: Vec): Vec {
  const r = (c.rotate * Math.PI) / 180;
  const x = (p[0] - c.pivot[0]) * c.scale;
  const y = (p[1] - c.pivot[1]) * c.scale;
  return [
    c.to[0] + x * Math.cos(r) - y * Math.sin(r),
    c.to[1] + x * Math.sin(r) + y * Math.cos(r),
  ];
}

/** Whether a carry leaves every point where it was, within a billionth. */
export function stillCarry(c: Carry): boolean {
  return (
    Math.abs(c.rotate) < 1e-9 &&
    Math.abs(c.scale - 1) < 1e-9 &&
    Math.abs(c.to[0] - c.pivot[0]) < 1e-9 &&
    Math.abs(c.to[1] - c.pivot[1]) < 1e-9
  );
}

/**
 * The element carried: the same element when the carry leaves it
 * still, else a copy placed so that its outline, held by identity, is
 * drawn where the carry takes it. An element placed already only by
 * `at` is carried with its offset; one turned or sized already is
 * wrapped by no group, since a group would change its key path, so it
 * must be drawn unplaced or only offset.
 */
export function carry<T extends Element>(e: T, c: Carry): T {
  if (stillCarry(c)) {
    return e;
  }
  if (
    (e.rotate !== undefined && e.rotate !== 0) ||
    (e.scale !== undefined && e.scale !== 1) ||
    e.pivot !== undefined
  ) {
    throw new Error(
      `kept shape "${e.key ?? e.kind}" is turned or sized already, so a carry cannot be set on it`,
    );
  }
  const at = e.at ?? [0, 0];
  // x' = to + R S (x + at - pivot): placed about pivot - at, then moved.
  const pivot: Vec = [c.pivot[0] - at[0], c.pivot[1] - at[1]];
  return restyled(e, {
    pivot,
    at: [c.to[0] - pivot[0], c.to[1] - pivot[1]],
    rotate: c.rotate,
    scale: c.scale,
  });
}
