/**
 * Where a Connector comes into its ends: the side of a part that faces
 * the other end, the side the author asks for, and, for a node that
 * paints only lines, where the route meets what it paints.
 *
 * A part of a wide drawing, a segment of a long bar, was met sideways,
 * as a line of code is, so a connector from a node above it ran along
 * the bar through the segments beside it and their words. A part the
 * other end lies above or below is now met on that side, when the way
 * in from there crosses nothing else of its node; a line of code, with
 * lines above and below it, is still met from the side.
 */

import type { InkMark, RenderContext } from "./component.ts";
import type { Box, Vec } from "./geometry.ts";
import { crossings, inside, isSpeck } from "./outline.ts";
import { splitPart } from "./scene.ts";

/** A side of an end that a route comes in by. */
export type EntrySide = "top" | "bottom" | "left" | "right";

/** How far a route around an end stands off it. */
const AROUND = 0.45;

/** Less than this apart, two ends are taken as level, not one over the other. */
const LEVEL = 0.3;

/**
 * The side of a part, "node.part", by which a route from `other` comes
 * in: the top or the bottom, when `other` lies above or below it more
 * than beside it and the way in from that side crosses nothing else of
 * its node. Undefined for a whole node, an anchor, a part the other end
 * lies beside, or one whose node draws in the way, which a route meets
 * from the side as before.
 */
export function partSide(
  name: string,
  part: Box,
  other: Box,
  ctx: RenderContext,
): EntrySide | undefined {
  const { node, part: key } = splitPart(name);
  if (key === undefined || part.x1 - part.x0 < 1e-6) {
    return undefined;
  }
  const gapX = Math.max(other.x0 - part.x1, part.x0 - other.x1);
  const gapY = Math.max(other.y0 - part.y1, part.y0 - other.y1);
  if (gapY <= gapX || gapY < LEVEL) {
    return undefined;
  }
  const side: EntrySide = other.y0 >= part.y1 ? "top" : "bottom";
  const info = ctx.nodeInfo(node);
  const ink = ctx.inkOf(node);
  const whole = ink?.box ?? info?.box;
  if (whole === undefined) {
    return side;
  }
  const x = (part.x0 + part.x1) / 2;
  const from: Vec = [x, side === "top" ? part.y1 : part.y0];
  const to: Vec = [x, side === "top" ? whole.y1 + AROUND : whole.y0 - AROUND];
  const middle: Vec = [x, (part.y0 + part.y1) / 2];
  // Another part of its node in the way, drawn or only declared, as the
  // lines of code above one are; or anything else its node draws there.
  const parts = Object.entries(info?.parts ?? {}).some(
    ([name, b]) =>
      !related(name, key) && !holds(b, middle) && crossesUpright(b, from, to),
  );
  const marks = (ink?.marks ?? []).some(
    (m) => !own(m, key, middle) && inTheWay(m, from, to),
  );
  return parts || marks ? undefined : side;
}

/** Whether one part's name is the other's, or names a part of it, or its holder. */
function related(name: string, key: string): boolean {
  return (
    name === key || name.startsWith(`${key}.`) || key.startsWith(`${name}.`)
  );
}

function holds(b: Box, p: Vec): boolean {
  return p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1;
}

/** Whether an upright segment runs into a box's inside. */
function crossesUpright(b: Box, from: Vec, to: Vec): boolean {
  const e = 1e-6;
  const y0 = Math.min(from[1], to[1]);
  const y1 = Math.max(from[1], to[1]);
  return (
    from[0] > b.x0 + e && from[0] < b.x1 - e && b.y1 > y0 + e && b.y0 < y1 - e
  );
}

/**
 * Whether a mark is the part's own, or holds it, as a frame holds the
 * segments drawn in it, or is too small to be in the way.
 */
function own(m: InkMark, key: string, middle: Vec): boolean {
  return (
    m.key.split("/").includes(key) ||
    (m.area && inside(m, middle[0], middle[1])) ||
    isSpeck(m)
  );
}

/** Whether an upright way in runs through a mark, or its letters. */
function inTheWay(m: InkMark, from: Vec, to: Vec): boolean {
  if (m.text) {
    const y0 = Math.min(from[1], to[1]);
    const y1 = Math.max(from[1], to[1]);
    return (
      m.box.x0 <= from[0] &&
      m.box.x1 >= from[0] &&
      m.box.y1 >= y0 &&
      m.box.y0 <= y1
    );
  }
  return crossings([m], from, to).length > 0;
}

/**
 * A route from box `a` into box `b` by its side `side`, its last leg
 * square on to that side, at its middle: straight in when `a` lies
 * across from that side and overlaps it; otherwise out of the side of
 * `a` that faces it, across halfway, and in; or, from beside `b`, along
 * and in; or, from behind it, around and in.
 */
export function routeInto(a: Box, b: Box, side: EntrySide): Vec[] {
  // Worked out as though coming in at the top, then turned back.
  const turn = TURNS[side];
  const ta = turnBox(a, turn);
  const tb = turnBox(b, turn);
  return routeIntoTop(ta, tb).map((q) => unturn(q, turn));
}

function routeIntoTop(a: Box, b: Box): Vec[] {
  const ax = (a.x0 + a.x1) / 2;
  const ay = (a.y0 + a.y1) / 2;
  const bx = (b.x0 + b.x1) / 2;
  if (a.y0 >= b.y1 + LEVEL) {
    // Above it: straight down where the two overlap, at b's middle if
    // a reaches over that, or else down, across and down.
    if (bx > a.x0 + 0.1 && bx < a.x1 - 0.1) {
      return [
        [bx, a.y0],
        [bx, b.y1],
      ];
    }
    const lo = Math.max(a.x0, b.x0);
    const hi = Math.min(a.x1, b.x1);
    if (hi - lo > 0.2) {
      const x = (lo + hi) / 2;
      return [
        [x, a.y0],
        [x, b.y1],
      ];
    }
    const my = (a.y0 + b.y1) / 2;
    return [
      [ax, a.y0],
      [ax, my],
      [bx, my],
      [bx, b.y1],
    ];
  }
  if (ay >= b.y1 + LEVEL && (a.x0 >= b.x1 || a.x1 <= b.x0)) {
    // Beside it and higher: along, and down.
    return [
      [a.x0 >= b.x1 ? a.x0 : a.x1, ay],
      [bx, ay],
      [bx, b.y1],
    ];
  }
  // Level with it or below: up, over, and down.
  const top = Math.max(a.y1, b.y1) + AROUND;
  return [
    [ax, a.y1],
    [ax, top],
    [bx, top],
    [bx, b.y1],
  ];
}

/** Quarter turns that bring a side round to the top, as [cos, sin]. */
const TURNS: Readonly<Record<EntrySide, Vec>> = {
  top: [1, 0],
  bottom: [-1, 0],
  left: [0, -1],
  right: [0, 1],
};

function turnPoint(p: Vec, [c, s]: Vec): Vec {
  return [c * p[0] - s * p[1], s * p[0] + c * p[1]];
}

function unturn(p: Vec, [c, s]: Vec): Vec {
  return turnPoint(p, [c, -s]);
}

function turnBox(b: Box, turn: Vec): Box {
  const ps = [turnPoint([b.x0, b.y0], turn), turnPoint([b.x1, b.y1], turn)];
  return {
    x0: Math.min(ps[0]![0], ps[1]![0]),
    y0: Math.min(ps[0]![1], ps[1]![1]),
    x1: Math.max(ps[0]![0], ps[1]![0]),
    y1: Math.max(ps[0]![1], ps[1]![1]),
  };
}

/** How near what a node paints a route's end must lie to be on it. */
const ON_PAINT = 0.25;

/**
 * For a whole node that paints only lines, a ring of arrows round its
 * items or an open frame, and whose route ends on its box where it
 * paints nothing, such as the empty corner beside a ring: the lines it
 * paints, so the route runs on in to meet them. None where the end
 * lies on what it paints already.
 */
export function paintedLines(
  name: string,
  end: Vec,
  ctx: RenderContext,
): InkMark[] {
  if (name.includes(".")) {
    return [];
  }
  const lines = (ctx.inkOf(name)?.marks ?? []).filter(
    (m) => !m.text && m.width > 0 && !isSpeck(m),
  );
  return lines.some((m) => near(m, end, ON_PAINT)) ? [] : lines;
}

/** Whether any of a mark's lines comes within `d` of a point. */
function near(m: InkMark, p: Vec, d: number): boolean {
  if (
    p[0] < m.box.x0 - d ||
    p[0] > m.box.x1 + d ||
    p[1] < m.box.y0 - d ||
    p[1] > m.box.y1 + d
  ) {
    return false;
  }
  for (const line of m.lines) {
    for (let i = 2; i + 1 < line.length; i += 2) {
      const ax = line[i - 2]!;
      const ay = line[i - 1]!;
      const dx = line[i]! - ax;
      const dy = line[i + 1]! - ay;
      const l2 = dx * dx + dy * dy;
      const t =
        l2 < 1e-12
          ? 0
          : Math.max(
              0,
              Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / l2),
            );
      if (Math.hypot(ax + dx * t - p[0], ay + dy * t - p[1]) <= d) {
        return true;
      }
    }
  }
  return false;
}
