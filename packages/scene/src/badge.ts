/**
 * How a numbered label's badge sits on the part it names. The check
 * (lint.ts, `lintBadges`) warns by this measure and Callouts place
 * their badges by it (callouts.ts, `placeBadge`), so a badge the layout
 * counts as well placed is one the check passes.
 */

import type { InkMark } from "./component.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, intersects, isEmpty, union } from "./geometry.ts";
import {
  LONG_WAY,
  hiddenRow,
  hidesAt,
  inked,
  inkedRow,
  isSolid,
} from "./outline.ts";

/**
 * The share a badge may cover of what shows of the piece it sits on, or
 * of a part another label names: more hides most of it.
 */
export const BADGE_HIDES = 0.5;

/** How many points across a piece's box, each way, it is sampled at, and the fewest where a part has many. */
const ACROSS = 24;
const FEWEST_ACROSS = 6;

/**
 * The fewest of those points that measure a piece by its area. One too
 * thin for the grid to catch, a nerve or a hair, is measured along its
 * lines as well.
 */
const BY_AREA = 16;

/** One mark of a drawing, in the order drawn, and whether it is the part's own. */
export interface PartInk {
  readonly ink: InkMark;
  readonly own: boolean;
  /** Points along its outline, read only for a part too thin for the grid; `ink.samples` unless given. */
  readonly samples?: () => readonly Vec[];
}

/** One piece of a part: what of it touches, apart from the rest. */
interface Piece {
  readonly box: Box;
  /** Points where it shows, spread evenly over it. */
  readonly points: readonly Vec[];
}

/** Whether a mark hides the parts beneath it, and so shows in their place: a solid shape or stroke, not a tint. */
export function hidesParts(m: InkMark): boolean {
  return (
    !m.text &&
    m.opening !== true &&
    isSolid(m) &&
    (m.cover === true || m.strokeCover === true)
  );
}

/** What shows of a part, as a badge on it is measured. */
export interface PartShown {
  /**
   * Its pieces that show: one for most parts, and several for one drawn
   * scattered, as a cell's granules are.
   */
  readonly pieces: readonly Piece[];
  /** The points of all of them. */
  readonly points: readonly Vec[];
  /** Whether it shows at a point: its own ink, and no other part's over it. */
  readonly at: (x: number, y: number) => boolean;
}

/** A box grown by `d` on every side. */
function grown(b: Box, d: number): Box {
  return { x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d };
}

/**
 * The boxes of a part's pieces: its marks' outlines, those whose boxes
 * meet taken as one.
 */
function pieceBoxes(own: readonly InkMark[]): Box[] {
  const out: Box[] = [];
  for (const m of own) {
    for (const line of m.lines) {
      let b: Box = EMPTY_BOX;
      for (let i = 0; i + 1 < line.length; i += 2) {
        const [x, y] = [line[i]!, line[i + 1]!];
        b = union(b, { x0: x, y0: y, x1: x, y1: y });
      }
      // What of it its clips leave, as wide as its stroke.
      b = {
        x0: Math.max(b.x0, m.box.x0),
        y0: Math.max(b.y0, m.box.y0),
        x1: Math.min(b.x1, m.box.x1),
        y1: Math.min(b.y1, m.box.y1),
      };
      if (isEmpty(b)) {
        continue;
      }
      b = grown(b, m.width / 2);
      for (let i = out.length - 1; i >= 0; i--) {
        if (intersects(out[i]!, b)) {
          b = union(b, out[i]!);
          out.splice(i, 1);
          i = out.length;
        }
      }
      out.push(b);
    }
  }
  return out;
}

/** Points spread evenly over a box, `n` each way. */
function gridOf(b: Box, n: number): Vec[] {
  const w = (b.x1 - b.x0) / n;
  const h = (b.y1 - b.y0) / n;
  return Array.from({ length: n * n }, (_, k): Vec => [
    b.x0 + ((k % n) + 0.5) * w,
    b.y0 + (Math.floor(k / n) + 0.5) * h,
  ]);
}

/**
 * What shows of a part among the marks drawn, or undefined for one that
 * draws nothing, an anchor or a point. A solid mark hides what it is
 * drawn over: a filled shape or a heavy stroke, not a hairline or a
 * speck, which a badge covers as it covers the part's own texture.
 */
export function partShown(drawn: readonly PartInk[]): PartShown | undefined {
  const own = drawn.filter((m) => m.own && !m.ink.text);
  const boxes = pieceBoxes(own.map((m) => m.ink));
  if (boxes.length === 0) {
    return undefined;
  }
  const whole = boxes.reduce(union);
  const near = drawn.filter(
    ({ ink }) =>
      // A stroke's box holds its line, not its width.
      !ink.text && intersects(grown(ink.box, ink.width / 2), whole),
  );
  const covers = near.map(
    ({ ink, own }) => !own && ink.opening !== true && isSolid(ink),
  );
  const at = (x: number, y: number): boolean => {
    for (let i = near.length - 1; i >= 0; i--) {
      const { ink, own } = near[i]!;
      if (own && inked(ink, x, y)) {
        return true;
      }
      if (covers[i]! && hidesAt(ink, x, y)) {
        return false;
      }
    }
    return false;
  };
  // What `at` says of each point of a grid, a row at a time: a point's
  // topmost mark that is the part's own, or hides it, settles it.
  const pointsIn = (box: Box, n: number): Vec[] => {
    const grid = gridOf(box, n);
    const here = near.flatMap(({ ink, own }, i) =>
      (own || covers[i]!) && intersects(grown(ink.box, ink.width / 2), box)
        ? [{ ink, own }]
        : [],
    );
    const out: Vec[] = [];
    for (let j = 0; j < n; j++) {
      const row = grid.slice(j * n, (j + 1) * n);
      const y = row[0]![1];
      const xs = row.map((p) => p[0]);
      const says: (boolean | undefined)[] = xs.map(() => undefined);
      for (let i = here.length - 1; i >= 0 && says.includes(undefined); i--) {
        const { ink, own } = here[i]!;
        const on = own ? inkedRow(ink, xs, y) : hiddenRow(ink, xs, y);
        for (const [k, it] of on.entries()) {
          if (it && says[k] === undefined) {
            says[k] = own;
          }
        }
      }
      out.push(...row.filter((_, k) => says[k] === true));
    }
    return out;
  };
  const n = Math.max(
    FEWEST_ACROSS,
    Math.round(ACROSS / Math.sqrt(boxes.length)),
  );
  const pieces = boxes.map((box): Piece => {
    const points = pointsIn(box, n);
    if (points.length < BY_AREA) {
      for (const [i, { ink, own, samples }] of near.entries()) {
        if (!own || !intersects(ink.box, box)) {
          continue;
        }
        for (const p of samples?.() ?? ink.samples ?? []) {
          const [x, y] = p;
          if (
            holds(box, p) &&
            !near.some((m, j) => j > i && covers[j]! && hidesAt(m.ink, x, y))
          ) {
            points.push(p);
          }
        }
      }
    }
    return { box, points };
  });
  return {
    pieces: pieces.filter((q) => q.points.length > 0),
    points: pieces.flatMap((q) => q.points),
    at,
  };
}

/**
 * What shows of a part known only by its box, a TeX term or a declared
 * part with no element of its own: all of the box.
 */
export function boxShown(box: Box): PartShown {
  const points = gridOf(box, ACROSS);
  return {
    pieces: [{ box, points }],
    points,
    at: (x, y) => holds(box, [x, y]),
  };
}

function holds(b: Box, [x, y]: Vec): boolean {
  return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
}

/** The share of points a badge of radius `r` at `at` covers. */
function shareUnder(points: readonly Vec[], [x, y]: Vec, r: number): number {
  let n = 0;
  for (const [px, py] of points) {
    if ((px - x) * (px - x) + (py - y) * (py - y) <= r * r) {
      n++;
    }
  }
  return points.length === 0 ? 0 : n / points.length;
}

/** The share of all that shows of a part that a badge covers. */
export function badgeCovers(part: PartShown, at: Vec, r: number): number {
  if (!part.pieces.some((q) => intersects(grown(q.box, r), pointBox(at)))) {
    return 0;
  }
  return shareUnder(part.points, at, r);
}

/**
 * The share a badge covers of the piece of its part that it sits on: one
 * that hides a granule whole names nothing the reader can see there,
 * however many others show.
 */
export function badgeCoversPiece(part: PartShown, at: Vec, r: number): number {
  const under = part.pieces.find((q) => holds(q.box, at));
  return under === undefined
    ? badgeCovers(part, at, r)
    : shareUnder(under.points, at, r);
}

/** How many cells across a badge's radius its ground is read in, for whose outlines it covers. */
export const AMID_CELLS = 14;

/**
 * How much of other parts' outlines, against its own part's, a badge may
 * cover. Two vessels alike that cross square on under a badge give the
 * lower one its outline less the width of the upper, as much as four
 * tenths of the badge for a heavy one, and either could be meant.
 */
const AMID_SHARE = 0.6;

/** What a badge covers, read cell by cell. */
export interface BadgeGround {
  /** How long an outline of its own part it covers, in cells' edges. */
  readonly own: number;
  /** How long an outline of other parts. */
  readonly others: number;
  /** The share of it that lies over other parts, bare ground counted half. */
  readonly off: number;
  /** The part it could as well mean as its own, where there is one. */
  readonly amid?: string;
}

/**
 * What a badge covers. It could as well mean another part where it covers
 * near as much of other parts' outlines as of its own (AMID_SHARE): the
 * one it covers most of. Under a badge where vessels cross, the reader
 * sees several go in. The disc is read cell by cell, `who` saying what
 * shows in one: `true` for the badge's part, another part's name, or
 * undefined for bare ground. A part's outline is where its cells meet
 * others; where another part meets the badge's own, that edge is its own
 * part's alone, so a disk of the spine is not taken for the vertebra it
 * touches, nor a nerve for the body it lies on. Cells are `cell` wide,
 * and lie on one grid over the whole drawing, so the check and the
 * layout read the same ones.
 */
export function badgeGround(
  [x, y]: Vec,
  r: number,
  cell: number,
  who: (i: number, j: number) => string | true | undefined,
): BadgeGround {
  const [i0, j0] = [Math.floor((x - r) / cell), Math.floor((y - r) / cell)];
  const n = Math.ceil((2 * r) / cell) + 2;
  const seen: (string | true | undefined | null)[] = [];
  let read = 0;
  let off = 0;
  for (let k = 0; k < n * n; k++) {
    const i = i0 + (k % n);
    const j = j0 + Math.floor(k / n);
    const dx = (i + 0.5) * cell - x;
    const dy = (j + 0.5) * cell - y;
    if (dx * dx + dy * dy > r * r) {
      seen.push(null);
      continue;
    }
    const at = who(i, j);
    seen.push(at);
    read++;
    off += at === true ? 0 : at === undefined ? 0.5 : 1;
  }
  let own = 0;
  let others = 0;
  const each = new Map<string, number>();
  const meet = (a: (typeof seen)[number], b: (typeof seen)[number]): void => {
    if (a === null || b === null || a === b) {
      return;
    }
    if (a === true || b === true) {
      own++;
      return;
    }
    others++;
    for (const c of [a, b]) {
      if (c !== undefined) {
        each.set(c, (each.get(c) ?? 0) + 1);
      }
    }
  };
  for (let k = 0; k < seen.length; k++) {
    if (k % n < n - 1) {
      meet(seen[k], seen[k + 1]);
    }
    if (k + n < seen.length) {
      meet(seen[k], seen[k + n]);
    }
  }
  const amid =
    others === 0 || others < AMID_SHARE * own
      ? undefined
      : [...each].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  return {
    own,
    others,
    off: off / Math.max(1, read),
    ...(amid === undefined ? {} : { amid }),
  };
}

/**
 * How much farther than its part's own best way out a leader may run
 * over other parts: LONG_WAY times it, as within the body it starts in
 * (`longWayOut`), and by this share of the figure's longer side, so one
 * to a part near the edge may still clip its neighbor.
 */
const LONG_RUN = 1 / 6;

/** How far apart a leader is asked what it runs over. */
const RUN_STEP = 0.04;

/** Whether a mark is something a leader runs over: a shape or a heavy stroke, no letter nor speck. */
export function isGround(m: InkMark): boolean {
  return !m.text && m.opening !== true && isSolid(m);
}

/**
 * Whether a leader takes the long way over a figure: how far it runs
 * over other parts (`over`), not its own nor a body that holds its
 * start, and how near its part comes to the figure's edge (`from`, the
 * points the part shows at, or an anchor's point), where the one is more
 * than LONG_WAY times the other, and by LONG_RUN. The leader to a left
 * rib that comes in from the right crosses the breastbone and every rib
 * between, and reads as pointing along them, though the check warned of
 * it no more than of one that clips the part next to its own. One that
 * passes over open ground, to a bird's feet beneath its belly, crosses
 * nothing however long it is.
 */
export function longRun(
  points: readonly Vec[],
  figure: Box,
  over: (x: number, y: number) => boolean,
  from: () => readonly Vec[],
): { readonly run: number; readonly best: number } | undefined {
  const most =
    LONG_RUN * Math.max(figure.x1 - figure.x0, figure.y1 - figure.y0);
  if (isEmpty(figure)) {
    return undefined;
  }
  const lengths = points
    .slice(1)
    .map(([bx, by], k) => Math.hypot(bx - points[k]![0], by - points[k]![1]));
  if (!(lengths.reduce((a, b) => a + b, 0) > most)) {
    return undefined;
  }
  let run = 0;
  let left = lengths.reduce((a, b) => a + b, 0);
  for (const [k, length] of lengths.entries()) {
    const [ax, ay] = points[k]!;
    const [bx, by] = points[k + 1]!;
    const n = Math.max(1, Math.ceil(length / RUN_STEP));
    for (let i = 0; i < n; i++) {
      // Too little is left for it to come to that.
      if (run + left < most - 1e-6) {
        return undefined;
      }
      const t = (i + 0.5) / n;
      if (over(ax + (bx - ax) * t, ay + (by - ay) * t)) {
        run += length / n;
      }
      left -= length / n;
    }
  }
  if (!(run > most)) {
    return undefined;
  }
  const best = from().reduce(
    (m, [x, y]) =>
      Math.min(
        m,
        Math.max(
          0,
          Math.min(x - figure.x0, figure.x1 - x, y - figure.y0, figure.y1 - y),
        ),
      ),
    Infinity,
  );
  return run > LONG_WAY * best && run > best + most ? { run, best } : undefined;
}

/** Whether a leader of a width runs under a badge drawn over it, or ends there. */
export function runsUnder(
  points: readonly Vec[],
  width: number,
  { at: [x, y], r }: { readonly at: Vec; readonly r: number },
): boolean {
  for (let k = 1; k < points.length; k++) {
    const [ax, ay] = points[k - 1]!;
    const [dx, dy] = [points[k]![0] - ax, points[k]![1] - ay];
    const n = dx * dx + dy * dy;
    const t =
      n === 0
        ? 0
        : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / n));
    if (Math.hypot(ax + dx * t - x, ay + dy * t - y) < r + width / 2) {
      return true;
    }
  }
  return false;
}

function pointBox([x, y]: Vec): Box {
  return { x0: x, y0: y, x1: x, y1: y };
}
