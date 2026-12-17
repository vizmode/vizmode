/**
 * Morphing one outline into another.
 *
 * Two paths can only be interpolated point for point once they have the
 * same structure: as many subpaths, each with as many segments. Aligning
 * them adds collapsed subpaths where one side has fewer, subdivides
 * segments where one subpath has fewer, and rotates the start of closed
 * subpaths so corresponding points sit near each other, which keeps the
 * shape from twisting through itself as it morphs.
 */

import type { Path, Subpath } from "./path.ts";
import { segmentCount, splitCubic } from "./path.ts";
import * as libm from "./libm.ts";

/** Two paths with identical structure, ready to interpolate. */
export interface Aligned {
  readonly from: Path;
  readonly to: Path;
}

export function alignPaths(a: Path, b: Path): Aligned {
  const n = Math.max(a.length, b.length);
  const from: Subpath[] = [];
  const to: Subpath[] = [];
  for (let i = 0; i < n; i++) {
    const sa = a[i];
    const sb = b[i];
    // A subpath with no counterpart grows from, or shrinks to, a point
    // at the center of the one it pairs with.
    const pa = sa ?? collapsed(sb!);
    const pb = sb ?? collapsed(sa!);
    const [x, y] = alignSubpaths(pa, pb);
    from.push(x);
    to.push(y);
  }
  return { from, to };
}

/** Interpolates two aligned paths. */
export function lerpAligned(aligned: Aligned, t: number): Path {
  if (t <= 0) {
    return aligned.from;
  }
  if (t >= 1) {
    return aligned.to;
  }
  return aligned.from.map((sa, i) => {
    const sb = aligned.to[i]!;
    const pts = new Array<number>(sa.pts.length);
    for (let k = 0; k < sa.pts.length; k++) {
      pts[k] = sa.pts[k]! + (sb.pts[k]! - sa.pts[k]!) * t;
    }
    // A morph between an open and a closed subpath closes only at the end.
    return { closed: t < 0.5 ? sa.closed : sb.closed, pts };
  });
}

function collapsed(sub: Subpath): Subpath {
  let cx = 0;
  let cy = 0;
  const count = sub.pts.length / 2;
  for (let i = 0; i < sub.pts.length; i += 2) {
    cx += sub.pts[i]!;
    cy += sub.pts[i + 1]!;
  }
  cx /= count;
  cy /= count;
  const pts: number[] = [];
  for (let i = 0; i < sub.pts.length; i += 2) {
    pts.push(cx, cy);
  }
  return { closed: sub.closed, pts };
}

function alignSubpaths(a: Subpath, b: Subpath): [Subpath, Subpath] {
  const na = segmentCount(a);
  const nb = segmentCount(b);
  const n = Math.max(na, nb, 1);
  let pa = subdivide(a, n);
  const pb = subdivide(b, n);
  if (a.closed && b.closed) {
    pa = bestRotation(pa, pb);
  }
  return [pa, pb];
}

/**
 * Subdivides a subpath to exactly `n` segments, splitting its longest
 * segments in half first, so added points spread where there is room.
 */
function subdivide(sub: Subpath, n: number): Subpath {
  const count = segmentCount(sub);
  if (count >= n) {
    return sub;
  }
  if (count === 0) {
    // A lone point: repeat it as degenerate segments.
    const pts = [sub.pts[0]!, sub.pts[1]!];
    for (let i = 0; i < n; i++) {
      pts.push(
        sub.pts[0]!,
        sub.pts[1]!,
        sub.pts[0]!,
        sub.pts[1]!,
        sub.pts[0]!,
        sub.pts[1]!,
      );
    }
    return { closed: sub.closed, pts };
  }
  // How many pieces each segment is cut into: spread the extra cuts by
  // chord length, so long segments take more of them.
  const lengths: number[] = [];
  for (let i = 2; i + 5 < sub.pts.length; i += 6) {
    lengths.push(
      Math.hypot(
        sub.pts[i + 4]! - sub.pts[i - 2]!,
        sub.pts[i + 5]! - sub.pts[i - 1]!,
      ) + 1e-9,
    );
  }
  const pieces = lengths.map(() => 1);
  for (let extra = n - count; extra > 0; extra--) {
    let best = 0;
    let bestScore = -1;
    for (let i = 0; i < lengths.length; i++) {
      const score = lengths[i]! / pieces[i]!;
      if (score > bestScore) {
        bestScore = score;
        best = i;
      }
    }
    pieces[best]!++;
  }
  const pts = [sub.pts[0]!, sub.pts[1]!];
  for (let s = 0; s < lengths.length; s++) {
    const i = 2 + s * 6;
    let seg = [sub.pts[i - 2]!, sub.pts[i - 1]!, ...sub.pts.slice(i, i + 6)];
    for (let k = pieces[s]!; k > 1; k--) {
      // Cut off 1/k of what remains, so the k pieces come out equal.
      const [head, tail] = splitCubic(seg, 2, 1 / k);
      pts.push(...head);
      seg = [head[4]!, head[5]!, ...tail];
    }
    pts.push(...seg.slice(2));
  }
  return { closed: sub.closed, pts };
}

/**
 * Rotates a closed subpath's starting segment to the one that makes its
 * points closest to `target`'s, by summed squared distance of anchors.
 */
function bestRotation(sub: Subpath, target: Subpath): Subpath {
  const n = segmentCount(sub);
  if (n < 2) {
    return sub;
  }
  const anchor = (s: Subpath, k: number): [number, number] => {
    const i = k === 0 ? 0 : 2 + (k - 1) * 6 + 4;
    return [s.pts[i]!, s.pts[i + 1]!];
  };
  let best = 0;
  let bestCost = Infinity;
  for (let r = 0; r < n; r++) {
    let cost = 0;
    for (let k = 0; k < n; k++) {
      const [x, y] = anchor(sub, (k + r) % n);
      const [tx, ty] = anchor(target, k);
      cost += libm.pow(x - tx, 2) + libm.pow(y - ty, 2);
    }
    if (cost < bestCost) {
      bestCost = cost;
      best = r;
    }
  }
  if (best === 0) {
    return sub;
  }
  // Re-thread the segments starting at segment `best`.
  const segments: number[][] = [];
  for (let k = 0; k < n; k++) {
    segments.push(sub.pts.slice(2 + k * 6, 2 + k * 6 + 6));
  }
  const start = anchor(sub, best);
  const pts = [start[0], start[1]];
  for (let k = 0; k < n; k++) {
    pts.push(...segments[(k + best) % n]!);
  }
  return { closed: true, pts };
}
