/**
 * Depth order for flat polygons and lines in 3D, by a binary space
 * partition.
 *
 * Sorting faces by their centers' depth fails wherever faces overlap
 * at different slants or lie in layers: stacked sheets of folded paper
 * sort wrongly as soon as the view tilts, and faces that pass through
 * one another have no right order at all. A partition has neither
 * problem. Each polygon's plane divides space in two; whatever lies
 * across a plane is cut along it, so every piece lies wholly on one
 * side of every plane above it in the tree. Then for any eye, drawing
 * the far side of each plane, then the plane's own polygons, then the
 * near side, paints every piece after everything it could cover.
 *
 * The tree depends only on the geometry, not on the view, so the
 * pieces a polygon is cut into stay the same as the view turns and
 * keep their names; only the order changes. Lines are carried down the
 * same tree and cut the same way, so a crease drawn on a face, or a
 * curve threading between faces, draws in its right place.
 */

export type Vec3 = readonly [number, number, number];

/** A polygon or polyline to order, in its own world coordinates. */
export interface Item {
  readonly points: readonly Vec3[];
  /** A polyline rather than a polygon. */
  readonly line?: boolean;
  /**
   * Values per point carried through cuts by interpolation, such as a
   * smooth surface's normals: one array per point, all the same length.
   */
  readonly attrs?: readonly (readonly number[])[];
}

/** One piece of an item, as the partition cut it. */
export interface Piece {
  /** The item it was cut from, by its place in the list given. */
  readonly item: number;
  /**
   * Which piece of its item: 0 for an item never cut, otherwise
   * numbered in the order the cuts made them, which depends only on
   * the geometry, so a piece keeps its number as the view turns.
   */
  readonly piece: number;
  readonly points: readonly Vec3[];
  readonly attrs?: readonly (readonly number[])[];
  /**
   * For a polygon: for each edge, from point k to point k + 1, whether
   * it lies on the item's own outline rather than along a cut, so an
   * outline can be drawn without the cuts showing.
   */
  readonly rim?: readonly boolean[];
}

interface Plane {
  readonly n: Vec3;
  readonly d: number;
}

interface Node {
  readonly plane: Plane;
  /** The polygons lying in the plane, in the order given. */
  readonly polys: Piece[];
  /** Lines lying in the plane, drawn just after its polygons. */
  readonly lines: Piece[];
  front: Tree;
  back: Tree;
}

/** Where no polygon divides space further: the lines that end up there. */
interface Leaf {
  readonly lines: Piece[];
}

type Tree = Node | Leaf | null;

export interface Partition {
  readonly root: Tree;
  /** How many pieces the items were cut into, polygons and lines. */
  readonly pieces: number;
}

/** A partition that would cut its items into more pieces than this is refused. */
export const MAX_PIECES = 20000;

/**
 * How many polygons are tried as the plane at each level. Trying a few
 * and keeping the one that cuts fewest keeps closed shapes, such as a
 * cube or a ring, from being cut much at all; trying all would make
 * building the tree quadratic.
 */
const CANDIDATES = 12;

export class PartitionError extends Error {}

/**
 * Builds the partition of polygons and lines. Points closer to a plane
 * than a millionth of the drawing's size count as lying in it, so
 * faces that share an edge are not cut along it.
 */
export function partition(items: readonly Item[]): Partition {
  const eps = tolerance(items);
  const counter = { next: new Map<number, number>(), total: 0 };
  const polys: Piece[] = [];
  const lines: Piece[] = [];
  items.forEach((it, item) => {
    if (it.line === true) {
      if (it.points.length >= 2) {
        lines.push(start(it, item));
      }
    } else if (it.points.length >= 3 && normalOf(it.points) !== null) {
      polys.push({ ...start(it, item), rim: it.points.map(() => true) });
    }
  });
  counter.total = polys.length + lines.length;
  const root = build(polys, eps, counter);
  let tree: Tree = root;
  for (const line of lines) {
    tree = insertLine(tree, line, eps, counter);
  }
  return { root: tree, pieces: counter.total };
}

function start(it: Item, item: number): Piece {
  return {
    item,
    piece: 0,
    points: it.points,
    ...(it.attrs === undefined ? {} : { attrs: it.attrs }),
  };
}

/** The pieces in drawing order for an eye at `eye`: farthest first. */
export function order(p: Partition, eye: Vec3): Piece[] {
  const out: Piece[] = [];
  const walk = (t: Tree): void => {
    if (t === null) {
      return;
    }
    if (!("plane" in t)) {
      out.push(...farFirst(t.lines, eye));
      return;
    }
    const side = dot(t.plane.n, eye) - t.plane.d;
    if (side >= 0) {
      walk(t.back);
      out.push(...t.polys);
      out.push(...t.lines);
      walk(t.front);
    } else {
      walk(t.front);
      // Seen from behind, polygons stacked in one plane cover each
      // other the other way round: the first given is on top.
      for (let k = t.polys.length - 1; k >= 0; k--) {
        out.push(t.polys[k]!);
      }
      out.push(...t.lines);
      walk(t.back);
    }
  };
  walk(p.root);
  return out;
}

/** Lines in one cell of the partition, farthest from the eye first. */
function farFirst(lines: readonly Piece[], eye: Vec3): Piece[] {
  if (lines.length < 2) {
    return [...lines];
  }
  const far = lines.map((l) => {
    const c = centroid(l.points);
    return Math.hypot(c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]);
  });
  return lines
    .map((l, k) => ({ l, k }))
    .sort((a, b) => far[b.k]! - far[a.k]! || a.k - b.k)
    .map((e) => e.l);
}

function build(
  polys: readonly Piece[],
  eps: number,
  counter: { next: Map<number, number>; total: number },
): Tree {
  if (polys.length === 0) {
    return null;
  }
  const splitter = choose(polys, eps);
  const plane = planeOf(splitter.points);
  const node: Node = { plane, polys: [], lines: [], front: null, back: null };
  const front: Piece[] = [];
  const back: Piece[] = [];
  for (const p of polys) {
    if (p === splitter) {
      node.polys.push(p);
      continue;
    }
    const side = classify(p.points, plane, eps);
    if (side === 0) {
      node.polys.push(p);
    } else if (side === 1) {
      front.push(p);
    } else if (side === -1) {
      back.push(p);
    } else {
      const [f, b] = splitPolygon(p, plane, eps, counter);
      if (f !== null) {
        front.push(f);
      }
      if (b !== null) {
        back.push(b);
      }
    }
  }
  node.front = build(front, eps, counter);
  node.back = build(back, eps, counter);
  return node;
}

/**
 * The polygon whose plane cuts fewest of the others, among a few spread
 * through the list, the more even split breaking ties. The first is
 * always among them, so a list given in a sensible order, such as a
 * shape's base first, is partitioned the way it reads.
 */
function choose(polys: readonly Piece[], eps: number): Piece {
  if (polys.length <= 2) {
    return polys[0]!;
  }
  const tries = Math.min(CANDIDATES, polys.length);
  let best = polys[0]!;
  let bestScore = Infinity;
  for (let k = 0; k < tries; k++) {
    const cand = polys[Math.floor((k * polys.length) / tries)]!;
    const plane = planeOf(cand.points);
    let cuts = 0;
    let balance = 0;
    for (const p of polys) {
      if (p === cand) {
        continue;
      }
      const side = classify(p.points, plane, eps);
      if (side === 2) {
        cuts++;
      } else if (side === 1) {
        balance++;
      } else if (side === -1) {
        balance--;
      }
    }
    const score = cuts * 8 + Math.abs(balance);
    if (score < bestScore) {
      best = cand;
      bestScore = score;
      if (cuts === 0 && Math.abs(balance) <= 1) {
        break;
      }
    }
  }
  return best;
}

/** 1 in front of the plane, -1 behind, 0 in it, 2 across it. */
function classify(points: readonly Vec3[], plane: Plane, eps: number): number {
  let front = false;
  let back = false;
  for (const p of points) {
    const s = dot(plane.n, p) - plane.d;
    if (s > eps) {
      front = true;
    } else if (s < -eps) {
      back = true;
    }
  }
  return front && back ? 2 : front ? 1 : back ? -1 : 0;
}

/**
 * Cuts a polygon along a plane into the piece in front and the piece
 * behind (either may be null where nothing of it lies on that side).
 * Points within `eps` of the plane go to both. The front piece keeps
 * the polygon's number and the back takes the next free one, so the
 * numbering follows the tree, not the view.
 */
function splitPolygon(
  p: Piece,
  plane: Plane,
  eps: number,
  counter: { next: Map<number, number>; total: number },
): [Piece | null, Piece | null] {
  const n = p.points.length;
  const s = p.points.map((q) => {
    const v = dot(plane.n, q) - plane.d;
    return Math.abs(v) <= eps ? 0 : v;
  });
  const rim = p.rim ?? p.points.map(() => true);
  const side = (sign: 1 | -1) => {
    const pts: Vec3[] = [];
    const attrs: (readonly number[])[] = [];
    const edges: boolean[] = [];
    const push = (q: Vec3, a: readonly number[] | undefined, e: boolean) => {
      pts.push(q);
      if (a !== undefined) {
        attrs.push(a);
      }
      edges.push(e);
    };
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const si = s[i]! * sign;
      const sj = s[j]! * sign;
      const a = p.points[i]!;
      const b = p.points[j]!;
      if (si >= 0) {
        if (sj >= 0) {
          push(a, p.attrs?.[i], rim[i]!);
        } else if (si > 0) {
          // Leaving: the edge's kept part, then along the cut.
          push(a, p.attrs?.[i], rim[i]!);
          const t = si / (si - sj);
          push(lerp3(a, b, t), lerpAttr(p.attrs, i, j, t), false);
        } else {
          // Leaving from a point in the plane: along the cut from here.
          push(a, p.attrs?.[i], false);
        }
      } else if (sj > 0) {
        // Entering: the rest of the edge is the polygon's own.
        const t = si / (si - sj);
        push(lerp3(a, b, t), lerpAttr(p.attrs, i, j, t), rim[i]!);
      }
    }
    return pts.length >= 3 ? { pts, attrs, edges } : null;
  };
  const f = side(1);
  const b = side(-1);
  if (f === null || b === null) {
    // A sliver within eps: no cut after all.
    return s.some((v) => v > 0) ? [p, null] : [null, p];
  }
  const next = counter.next.get(p.item) ?? 1;
  counter.next.set(p.item, next + 1);
  counter.total++;
  if (counter.total > MAX_PIECES) {
    throw new PartitionError(
      `the faces cut each other into more than ${MAX_PIECES} pieces`,
    );
  }
  const make = (r: NonNullable<typeof f>, piece: number): Piece => ({
    item: p.item,
    piece,
    points: r.pts,
    ...(p.attrs === undefined ? {} : { attrs: r.attrs }),
    rim: r.edges,
  });
  return [make(f, p.piece), make(b, next)];
}

/** Carries a line down the tree, cutting it where it crosses a plane. */
function insertLine(
  t: Tree,
  line: Piece,
  eps: number,
  counter: { next: Map<number, number>; total: number },
): Tree {
  if (t === null) {
    return { lines: [line] };
  }
  if (!("plane" in t)) {
    t.lines.push(line);
    return t;
  }
  for (const run of splitLine(line, t.plane, eps, counter)) {
    if (run.side === 0) {
      t.lines.push(run.piece);
    } else if (run.side === 1) {
      t.front = insertLine(t.front, run.piece, eps, counter);
    } else {
      t.back = insertLine(t.back, run.piece, eps, counter);
    }
  }
  return t;
}

/**
 * Cuts a polyline into runs, each wholly in front of the plane, behind
 * it or in it. The first run keeps the line's number.
 */
function splitLine(
  line: Piece,
  plane: Plane,
  eps: number,
  counter: { next: Map<number, number>; total: number },
): { side: number; piece: Piece }[] {
  const pts = line.points;
  const s = pts.map((q) => {
    const v = dot(plane.n, q) - plane.d;
    return Math.abs(v) <= eps ? 0 : v;
  });
  // Each segment's side; one across the plane is cut in two.
  const runs: { side: number; points: Vec3[] }[] = [];
  const add = (side: number, a: Vec3, b: Vec3) => {
    const last = runs.at(-1);
    if (last?.side === side) {
      last.points.push(b);
    } else {
      runs.push({ side, points: [a, b] });
    }
  };
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const sa = s[i]!;
    const sb = s[i + 1]!;
    if (sa * sb < 0) {
      const m = lerp3(a, b, sa / (sa - sb));
      add(Math.sign(sa), a, m);
      add(Math.sign(sb), m, b);
    } else {
      add(sa > 0 || sb > 0 ? 1 : sa < 0 || sb < 0 ? -1 : 0, a, b);
    }
  }
  if (runs.length <= 1) {
    return [{ side: runs[0]?.side ?? 0, piece: line }];
  }
  return runs.map((r, k) => {
    let piece = line.piece;
    if (k > 0) {
      piece = counter.next.get(line.item) ?? 1;
      counter.next.set(line.item, piece + 1);
      counter.total++;
      if (counter.total > MAX_PIECES) {
        throw new PartitionError(
          `the faces cut the lines into more than ${MAX_PIECES} pieces`,
        );
      }
    }
    return {
      side: r.side,
      piece: { item: line.item, piece, points: r.points },
    };
  });
}

// ----- Geometry -------------------------------------------------------------

/**
 * A polygon's unit normal by Newell's method, which holds up for
 * polygons that are not quite flat, such as a curved surface's quads.
 * Its direction follows the points counter-clockwise, as seen from the
 * side it points to. Null for a polygon with no area.
 */
export function normalOf(points: readonly Vec3[]): Vec3 | null {
  let x = 0;
  let y = 0;
  let z = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!;
    const q = points[(i + 1) % points.length]!;
    x += (p[1] - q[1]) * (p[2] + q[2]);
    y += (p[2] - q[2]) * (p[0] + q[0]);
    z += (p[0] - q[0]) * (p[1] + q[1]);
  }
  const l = Math.hypot(x, y, z);
  return l > 1e-12 ? [x / l, y / l, z / l] : null;
}

function planeOf(points: readonly Vec3[]): Plane {
  const n = normalOf(points) ?? [0, 0, 1];
  return { n, d: dot(n, centroid(points)) };
}

export function centroid(points: readonly Vec3[]): Vec3 {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = Math.max(1, points.length);
  return [x / n, y / n, z / n];
}

function tolerance(items: readonly Item[]): number {
  let lo = [Infinity, Infinity, Infinity];
  let hi = [-Infinity, -Infinity, -Infinity];
  for (const it of items) {
    for (const p of it.points) {
      lo = lo.map((v, k) => Math.min(v, p[k]!));
      hi = hi.map((v, k) => Math.max(v, p[k]!));
    }
  }
  const size = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!);
  return Number.isFinite(size) && size > 0 ? size * 1e-6 : 1e-9;
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function lerp3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function lerpAttr(
  attrs: readonly (readonly number[])[] | undefined,
  i: number,
  j: number,
  t: number,
): readonly number[] | undefined {
  if (attrs === undefined) {
    return undefined;
  }
  const a = attrs[i]!;
  const b = attrs[j]!;
  return a.map((v, k) => v + (b[k]! - v) * t);
}

/**
 * A drawing order as close to farthest-first as the partition allows.
 *
 * The partition's order is right wherever two pieces overlap on the
 * page, but it can draw a near piece long before far ones it never
 * touches, which other nodes in the same space, merged in by depth,
 * would then draw over wrongly. Only the order of pieces whose boxes
 * on the page overlap matters, so this keeps the partition's order for
 * those pairs and otherwise draws the farthest piece it may next: a
 * topological sort of the overlaps, by depth.
 *
 * `boxes` are each piece's box on the page, [x0, y0, x1, y1], and
 * `depths` its depth, both in the partition's order; the result lists
 * the pieces by their place in that order.
 */
export function relax(
  boxes: readonly (readonly [number, number, number, number])[],
  depths: readonly number[],
): number[] {
  const n = boxes.length;
  const after: number[][] = boxes.map(() => []);
  const before = new Int32Array(n);
  const byX = [...boxes.keys()].sort((a, b) => boxes[a]![0] - boxes[b]![0]);
  for (let s = 0; s < n; s++) {
    const i = byX[s]!;
    const a = boxes[i]!;
    for (let t = s + 1; t < n; t++) {
      const j = byX[t]!;
      const b = boxes[j]!;
      if (b[0] > a[2]) {
        break;
      }
      if (b[1] > a[3] || b[3] < a[1]) {
        continue;
      }
      const [first, second] = i < j ? [i, j] : [j, i];
      after[first]!.push(second);
      before[second]!++;
    }
  }
  // A heap of the pieces free to draw, farthest on top; the earlier in
  // the partition's order on a tie, so equal depths keep it.
  const heap: number[] = [];
  const higher = (x: number, y: number) =>
    depths[x]! > depths[y]! || (depths[x] === depths[y] && x < y);
  const push = (v: number) => {
    heap.push(v);
    let k = heap.length - 1;
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (!higher(heap[k]!, heap[up]!)) {
        break;
      }
      [heap[k], heap[up]] = [heap[up]!, heap[k]!];
      k = up;
    }
  };
  const pop = (): number => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let k = 0;
      while (true) {
        const l = 2 * k + 1;
        const r = l + 1;
        let m = k;
        if (l < heap.length && higher(heap[l]!, heap[m]!)) {
          m = l;
        }
        if (r < heap.length && higher(heap[r]!, heap[m]!)) {
          m = r;
        }
        if (m === k) {
          break;
        }
        [heap[k], heap[m]] = [heap[m]!, heap[k]!];
        k = m;
      }
    }
    return top;
  };
  for (let i = 0; i < n; i++) {
    if (before[i] === 0) {
      push(i);
    }
  }
  const out: number[] = [];
  while (heap.length > 0) {
    const i = pop();
    out.push(i);
    for (const j of after[i]!) {
      if (--before[j]! === 0) {
        push(j);
      }
    }
  }
  return out;
}
