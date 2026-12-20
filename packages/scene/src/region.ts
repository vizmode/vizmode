/**
 * The area a mark paints, flattened to polygons in scene space, for the
 * lints that ask whether a point lies inside a shape: text hidden under
 * a later fill, a part poking out of its container, two parts that
 * overlap. Curves are flattened finely enough for those questions, not
 * for drawing.
 */

import type { Box, Matrix } from "./geometry.ts";
import { apply, intersects, meanScale } from "./geometry.ts";
import type { Clip, Mark } from "./mark.ts";
import type { Path } from "./path.ts";

/**
 * A mark's outline in scene space: one closed ring per subpath, as
 * flat `[x0, y0, x1, y1, …]` lists, filled by the nonzero rule as SVG
 * and canvas fill them.
 */
export interface Region {
  readonly rings: readonly Float64Array[];
  readonly box: Box;
  /** The clips the paint shows through: a point must lie in each. */
  readonly clips?: readonly Region[];
}

/**
 * Flattens the subpaths of a mark that enclose area: every subpath of
 * a filled mark, since a fill closes an open subpath, and the closed
 * subpaths of a mark that is only stroked. Null when none does.
 */
export function regionOf(mark: Mark, box: Box): Region | null {
  const filled = mark.fill !== null && mark.fill[3] > 0;
  const rings = pathRings(mark.path, mark.matrix, filled);
  if (rings.length === 0) {
    return null;
  }
  return mark.clip === undefined
    ? { rings, box }
    : { rings, box, clips: mark.clip.map(clipRegion) };
}

/**
 * The rings a path's area is flattened to in scene space, as its mark's
 * region has them (`regionOf`): its closed subpaths, or all of them
 * where it is filled. Callouts ask it of the dots they will draw, so a
 * dot hides what the check finds it hides.
 */
export function pathRings(
  path: Path,
  matrix: Matrix,
  filled: boolean,
): Float64Array[] {
  const rings: Float64Array[] = [];
  for (const sub of path) {
    if ((filled || sub.closed) && sub.pts.length >= 8) {
      rings.push(flattenSubpath(matrix, sub.pts));
    }
  }
  return rings;
}

const clipRegions = new WeakMap<Clip, Region>();

/**
 * A clip's area in scene space, made once per clip: the marks of a
 * clipped group share one clip object.
 */
export function clipRegion(clip: Clip): Region {
  let r = clipRegions.get(clip);
  if (r === undefined) {
    r = pathRegion(clip.path, clip.matrix) ?? {
      rings: [],
      box: { x0: 0, y0: 0, x1: -1, y1: -1 },
    };
    clipRegions.set(clip, r);
  }
  return r;
}

const clipLines = new WeakMap<Clip, readonly Float64Array[]>();

/**
 * A mark's clips as closed polylines in scene space, each running back
 * to its start, as `markLines` gives an area's: `InkMark.clip`.
 */
export function clipLinesOf(
  mark: Pick<Mark, "clip">,
): readonly (readonly Float64Array[])[] | undefined {
  return mark.clip?.map((c) => {
    let lines = clipLines.get(c);
    if (lines === undefined) {
      lines = clipRegion(c).rings.map((r) =>
        Float64Array.of(...r, r[0]!, r[1]!),
      );
      clipLines.set(c, lines);
    }
    return lines;
  });
}

/** Whether a point of a mark shows through the mark's clips. */
export function visible(mark: Mark, x: number, y: number): boolean {
  return (
    mark.clip === undefined ||
    mark.clip.every((c) => contains(clipRegion(c), x, y))
  );
}

/**
 * The area a path encloses, every subpath closed, mapped through a
 * matrix: a clip, or an area to scatter points in. Null when no
 * subpath encloses any.
 */
export function pathRegion(path: Path, m: Matrix): Region | null {
  const rings: Float64Array[] = [];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const sub of path) {
    if (sub.pts.length < 8) {
      continue;
    }
    const ring = flattenSubpath(m, sub.pts);
    for (let i = 0; i < ring.length; i += 2) {
      x0 = Math.min(x0, ring[i]!);
      x1 = Math.max(x1, ring[i]!);
      y0 = Math.min(y0, ring[i + 1]!);
      y1 = Math.max(y1, ring[i + 1]!);
    }
    rings.push(ring);
  }
  return rings.length === 0 ? null : { rings, box: { x0, y0, x1, y1 } };
}

/**
 * A mark's subpaths as polylines in scene space, for asking where a
 * line meets it. A subpath that encloses area, because the mark is
 * filled or the subpath is closed, runs back to its start, as the fill
 * or the close draws it; an open stroke stays open.
 */
export function markLines(mark: Mark): readonly Float64Array[] {
  const filled = mark.fill !== null && mark.fill[3] > 0;
  const lines: Float64Array[] = [];
  for (const sub of mark.path) {
    if (sub.pts.length < 8) {
      continue;
    }
    const ring = flattenSubpath(mark.matrix, sub.pts);
    lines.push(
      filled || sub.closed
        ? Float64Array.of(...ring, ring[0]!, ring[1]!)
        : ring,
    );
  }
  return lines;
}

/** Scene units between points, flattening curves and sampling outlines. */
const STEP = 0.05;

function flattenSubpath(m: Matrix, p: readonly number[]): Float64Array {
  const out: number[] = [];
  const k = meanScale(m) || 1;
  const push = (x: number, y: number) => {
    const [sx, sy] = apply(m, x, y);
    out.push(sx, sy);
  };
  push(p[0]!, p[1]!);
  for (let i = 2; i + 5 < p.length; i += 6) {
    const x0 = p[i - 2]!;
    const y0 = p[i - 1]!;
    const x3 = p[i + 4]!;
    const y3 = p[i + 5]!;
    // A segment whose controls lie on its chord is a straight line, the
    // case of every polygon edge, so it needs no points between.
    if (
      onChord(x0, y0, x3, y3, p[i]!, p[i + 1]!) &&
      onChord(x0, y0, x3, y3, p[i + 2]!, p[i + 3]!)
    ) {
      push(x3, y3);
      continue;
    }
    const n = Math.min(
      16,
      Math.max(
        2,
        Math.ceil(
          k *
            (Math.hypot(p[i]! - x0, p[i + 1]! - y0) +
              Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!) +
              Math.hypot(x3 - p[i + 2]!, y3 - p[i + 3]!)) *
            (1 / (2 * STEP)),
        ),
      ),
    );
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const u = 1 - t;
      const a = u * u * u;
      const b = 3 * u * u * t;
      const c = 3 * u * t * t;
      const d = t * t * t;
      push(
        a * x0 + b * p[i]! + c * p[i + 2]! + d * x3,
        a * y0 + b * p[i + 1]! + c * p[i + 3]! + d * y3,
      );
    }
  }
  return Float64Array.from(out);
}

function onChord(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  cx: number,
  cy: number,
): boolean {
  const cross = (x1 - x0) * (cy - y0) - (y1 - y0) * (cx - x0);
  const length = Math.hypot(x1 - x0, y1 - y0);
  return Math.abs(cross) <= 1e-9 + 1e-6 * length * length;
}

/** Whether a point lies in the region's paint, by the nonzero rule. */
export function contains(region: Region, x: number, y: number): boolean {
  const b = region.box;
  if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) {
    return false;
  }
  if (
    region.clips !== undefined &&
    !region.clips.every((c) => contains(c, x, y))
  ) {
    return false;
  }
  const rings = region.rings;
  const grid = rings.length < GRID_MIN ? null : gridOf(rings);
  if (grid === null) {
    let winding = 0;
    for (const r of rings) {
      winding += windingOf(r, x, y);
    }
    return winding !== 0;
  }
  const cell = grid.cell(x, y);
  if (cell === undefined) {
    return false;
  }
  const boxes = grid.boxes;
  let winding = 0;
  for (const k of cell) {
    if (
      x >= boxes[4 * k]! &&
      x <= boxes[4 * k + 2]! &&
      y >= boxes[4 * k + 1]! &&
      y <= boxes[4 * k + 3]!
    ) {
      winding += windingOf(rings[k]!, x, y);
    }
  }
  return winding !== 0;
}

/**
 * How many times a ring winds around a point: the edges crossing the
 * point's row to its right, counted up and down, each vertex taken as
 * above or below the row by a half-open test.
 */
function windingOf(r: Float64Array, x: number, y: number): number {
  let winding = 0;
  const n = r.length;
  for (let i = 0; i < n; i += 2) {
    const ax = r[i]!;
    const ay = r[i + 1]!;
    const bx = r[(i + 2) % n]!;
    const by = r[(i + 3) % n]!;
    if (ay <= y) {
      if (by > y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0) {
        winding++;
      }
    } else if (by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) < 0) {
      winding--;
    }
  }
  return winding;
}

/**
 * Rings from which a region is worth indexing: a mark that draws a
 * whole kelp's blades as one path holds over a thousand, and every
 * point asked of it would otherwise walk every edge of all of them.
 */
const GRID_MIN = 16;
/** The most cells along either side of a ring index. */
const GRID_SIDE = 64;
/** How far a ring's box reaches left of it, over its width. */
const LEFT = 1e-9;

/**
 * A region's rings filed by the cells of a grid their bounding boxes
 * meet, so a point is tested against the rings whose boxes hold it.
 * Leaving out a ring whose box does not hold the point changes no
 * answer, in floating point as well as in exact arithmetic:
 * - a point above or below the ring meets none of its edges, by the
 *   half-open test;
 * - a point to its right finds every edge crossing its row on its
 *   left, and so counts none of them: the cross product's two terms
 *   keep their order through rounding;
 * - a point to its left finds every such edge on its right, so the
 *   ring's edges up and down cancel, as they do across any closed
 *   ring. Here rounding could zero a cross product for a point within
 *   about 1e-15 of the ring's width of its left side, so a box reaches
 *   LEFT of its width further left, a million times that.
 */
interface RingGrid {
  /** Each ring's box, x0, y0, x1, y1, in turn, x0 reaching LEFT further. */
  readonly boxes: Float64Array;
  /** The rings whose boxes meet the cell holding a point, if any does. */
  cell(x: number, y: number): readonly number[] | undefined;
}

const grids = new WeakMap<readonly Float64Array[], RingGrid | null>();

/** The rings' grid, or null where a ring's points are not all finite. */
function gridOf(rings: readonly Float64Array[]): RingGrid | null {
  let grid = grids.get(rings);
  if (grid === undefined) {
    grid = buildGrid(rings);
    grids.set(rings, grid);
  }
  return grid;
}

function buildGrid(rings: readonly Float64Array[]): RingGrid | null {
  const boxes = new Float64Array(4 * rings.length);
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  rings.forEach((r, k) => {
    let rx0 = Infinity;
    let ry0 = Infinity;
    let rx1 = -Infinity;
    let ry1 = -Infinity;
    for (let i = 0; i < r.length; i += 2) {
      rx0 = Math.min(rx0, r[i]!);
      rx1 = Math.max(rx1, r[i]!);
      ry0 = Math.min(ry0, r[i + 1]!);
      ry1 = Math.max(ry1, r[i + 1]!);
    }
    rx0 -= LEFT * (rx1 - rx0);
    boxes.set([rx0, ry0, rx1, ry1], 4 * k);
    x0 = Math.min(x0, rx0);
    y0 = Math.min(y0, ry0);
    x1 = Math.max(x1, rx1);
    y1 = Math.max(y1, ry1);
  });
  if (!Number.isFinite(x0 + y0 + x1 + y1 + boxes.reduce((a, b) => a + b, 0))) {
    return null;
  }
  const side = Math.min(GRID_SIDE, Math.ceil(Math.sqrt(rings.length)));
  const cols = x1 > x0 ? side : 1;
  const rows = y1 > y0 ? side : 1;
  const cw = (x1 - x0) / cols;
  const ch = (y1 - y0) / rows;
  // A cell's column and row; the same arithmetic files a ring's box
  // and finds a point, so a point in a box finds the box's cells.
  const col = (x: number): number =>
    cw > 0 ? Math.min(cols - 1, Math.floor((x - x0) / cw)) : 0;
  const row = (y: number): number =>
    ch > 0 ? Math.min(rows - 1, Math.floor((y - y0) / ch)) : 0;
  const cells: number[][] = Array.from({ length: cols * rows }, () => []);
  for (let k = 0; k < rings.length; k++) {
    for (let r = row(boxes[4 * k + 1]!); r <= row(boxes[4 * k + 3]!); r++) {
      for (let c = col(boxes[4 * k]!); c <= col(boxes[4 * k + 2]!); c++) {
        cells[r * cols + c]!.push(k);
      }
    }
  }
  return {
    boxes,
    cell: (x, y) =>
      x >= x0 && x <= x1 && y >= y0 && y <= y1
        ? cells[row(y) * cols + col(x)]
        : undefined,
  };
}

/** The distance from a point to the nearest edge of a region. */
export function edgeDistance(region: Region, x: number, y: number): number {
  let best = Infinity;
  for (const r of region.rings) {
    const n = r.length;
    for (let i = 0; i < n; i += 2) {
      const ax = r[i]!;
      const ay = r[i + 1]!;
      const dx = r[(i + 2) % n]! - ax;
      const dy = r[(i + 3) % n]! - ay;
      const len = dx * dx + dy * dy;
      const t =
        len === 0
          ? 0
          : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len));
      best = Math.min(best, Math.hypot(ax + t * dx - x, ay + t * dy - y));
    }
  }
  return best;
}

/** The distance from a point to a box, zero inside it. */
export function boxDistance(box: Box, x: number, y: number): number {
  const dx = Math.max(box.x0 - x, 0, x - box.x1);
  const dy = Math.max(box.y0 - y, 0, y - box.y1);
  return Math.hypot(dx, dy);
}

/**
 * Points along a mark's outline in scene space, about STEP apart and
 * at most `limit` of them, spread evenly over the whole outline when
 * it is longer than that.
 */
export function outlinePoints(
  mark: Mark,
  limit = 400,
): readonly [number, number][] {
  const filled = mark.fill !== null && mark.fill[3] > 0;
  const rings: Float64Array[] = mark.path
    .filter((sub) => sub.pts.length >= 8)
    .map((sub) => {
      const ring = flattenSubpath(mark.matrix, sub.pts);
      // A shape's edge runs back to its start, even where the path
      // leaves that last side for the fill or the close to draw.
      return sub.closed || filled
        ? Float64Array.of(...ring, ring[0]!, ring[1]!)
        : ring;
    });
  let length = 0;
  for (const r of rings) {
    for (let i = 2; i < r.length; i += 2) {
      length += Math.hypot(r[i]! - r[i - 2]!, r[i + 1]! - r[i - 1]!);
    }
  }
  const step = Math.max(STEP, length / limit);
  const out: [number, number][] = [];
  for (const r of rings) {
    out.push([r[0]!, r[1]!]);
    let carry = 0;
    for (let i = 2; i < r.length; i += 2) {
      const ax = r[i - 2]!;
      const ay = r[i - 1]!;
      const seg = Math.hypot(r[i]! - ax, r[i + 1]! - ay);
      if (seg === 0) {
        // A doubled point, as where a closed path's last corner is its
        // first: no way along, and a sample there would have no place.
        continue;
      }
      let at = step - carry;
      while (at <= seg) {
        const t = at / seg;
        out.push([ax + t * (r[i]! - ax), ay + t * (r[i + 1]! - ay)]);
        at += step;
      }
      carry = seg - (at - step);
    }
  }
  // A clipped outline is measured only where it shows.
  return mark.clip === undefined
    ? out
    : out.filter(([x, y]) => visible(mark, x, y));
}

/** Regions of marks, built on first use and kept for the frame's lint. */
export class Regions {
  readonly #marks: readonly Mark[];
  readonly #bounds: readonly Box[];
  readonly #built = new Map<number, Region | null>();

  constructor(marks: readonly Mark[], bounds: readonly Box[]) {
    this.#marks = marks;
    this.#bounds = bounds;
  }

  of(index: number): Region | null {
    let r = this.#built.get(index);
    if (r === undefined) {
      r = regionOf(this.#marks[index]!, this.#bounds[index]!);
      this.#built.set(index, r);
    }
    return r;
  }

  /** Whether any of these marks paints the point. */
  cover(indices: readonly number[], x: number, y: number): boolean {
    return indices.some((i) => {
      const b = this.#bounds[i]!;
      return (
        x >= b.x0 &&
        x <= b.x1 &&
        y >= b.y0 &&
        y <= b.y1 &&
        contains(this.of(i)!, x, y)
      );
    });
  }

  /**
   * How deep a point lies inside these marks' paint: its distance to
   * the nearest edge of the deepest shape holding it, or 0 when none
   * does. It measures how far two parts would have to move apart.
   */
  depth(indices: readonly number[], x: number, y: number): number {
    let deepest = 0;
    for (const i of indices) {
      const region = this.of(i)!;
      if (contains(region, x, y)) {
        deepest = Math.max(deepest, edgeDistance(region, x, y));
      }
    }
    return deepest;
  }

  /**
   * How far a point lies outside these marks' paint: its distance to
   * the nearest of them, or 0 when one holds it.
   */
  gap(indices: readonly number[], x: number, y: number): number {
    if (this.cover(indices, x, y)) {
      return 0;
    }
    let best = Infinity;
    for (const i of indices) {
      if (boxDistance(this.#bounds[i]!, x, y) < best) {
        best = Math.min(best, edgeDistance(this.of(i)!, x, y));
      }
    }
    return best;
  }

  /** The marks among these whose bounds meet a box. */
  near(indices: readonly number[], box: Box): number[] {
    return indices.filter((i) => intersects(this.#bounds[i]!, box));
  }
}
