/**
 * Where lines meet a drawing's real edge, rather than its box: the end
 * of a Connector on a blob's outline, the point `edge(@shell, p)` names
 * for an Arrow, the start of a Callouts leader on a part that is not
 * round. A box is right only for drawings that are boxes; an arrow
 * ending on the box of a ring or a deflating blob stops in empty space.
 *
 * Everything here works on a node's ink (`RenderContext.inkOf`): its
 * marks flattened to polylines in scene space.
 */

import type { Ink, InkMark } from "./component.ts";
import type { Box, Vec } from "./geometry.ts";
import { EMPTY_BOX, boxHeight, boxWidth, union } from "./geometry.ts";
import * as libm from "./libm.ts";
import { AUTO_KEY, RING_KEY } from "./parts.ts";

/**
 * The marks that make a drawing's outline: those that enclose area and
 * are not letters. For a whole node, only its body, the shapes at least
 * half as wide or as tall as all it draws, so that a connector to a
 * plot or to a dot with a long label does not run on into a small mark
 * inside it; for a part the author named, every shape of it.
 */
export function outlineMarks(ink: Ink, whole: boolean): InkMark[] {
  const w = boxWidth(ink.box);
  const h = boxHeight(ink.box);
  return ink.marks.filter(
    (m) =>
      m.area &&
      !m.text &&
      (!whole || boxWidth(m.box) >= w / 2 || boxHeight(m.box) >= h / 2),
  );
}

/**
 * The box of what a drawing paints, as a line meets it: its shapes, and
 * its letters by the line they stand on, from the line's descent to its
 * ascent, so a word is met at one height whatever its letters reach.
 * Not a layout box, which may hold room around the drawing, nor light
 * that spills past it, which `inkOf` leaves out.
 */
export function inkBox(ink: Ink): Box {
  return ink.marks.reduce((b, m) => union(b, m.line ?? m.box), EMPTY_BOX);
}

/** Whether a point lies inside the area any of these marks enclose. */
export function insideAny(marks: readonly InkMark[], p: Vec): boolean {
  return marks.some((m) => m.area && inside(m, p[0], p[1]));
}

/** Whether a point lies inside a mark's area, by the nonzero rule. */
export function inside(m: InkMark, x: number, y: number): boolean {
  const b = m.box;
  if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) {
    return false;
  }
  return within(m.lines, x, y) && inClips(m, x, y);
}

/** Whether a point lies on a mark's stroke: within half its width of its lines, where its clips show it. */
function onStroke(m: InkMark, x: number, y: number): boolean {
  const r = m.width / 2;
  const b = m.box;
  if (
    !(r > 0) ||
    x < b.x0 - r ||
    x > b.x1 + r ||
    y < b.y0 - r ||
    y > b.y1 + r
  ) {
    return false;
  }
  for (const l of m.lines) {
    const boxes = l.length > FEW ? boxesOf(l) : undefined;
    const runs = boxes === undefined ? 1 : boxes.length / 4;
    for (let c = 0; c < runs; c++) {
      if (
        boxes !== undefined &&
        (x < boxes[c * 4]! - r ||
          y < boxes[c * 4 + 1]! - r ||
          x > boxes[c * 4 + 2]! + r ||
          y > boxes[c * 4 + 3]! + r)
      ) {
        continue;
      }
      runsRead++;
      const end =
        boxes === undefined
          ? l.length
          : Math.min(l.length, (c + 1) * RUN * 2 + 2);
      for (let i = c * RUN * 2 + 2; i + 1 < end; i += 2) {
        const ax = l[i - 2]!;
        const ay = l[i - 1]!;
        const dx = l[i]! - ax;
        const dy = l[i + 1]! - ay;
        const n = dx * dx + dy * dy;
        const t =
          n === 0
            ? 0
            : Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / n));
        const ex = ax + dx * t - x;
        const ey = ay + dy * t - y;
        if (ex * ex + ey * ey <= r * r) {
          return inClips(m, x, y);
        }
      }
    }
  }
  return false;
}

/** Whether a mark puts ink at a point: its fill, or its stroke as wide as it is drawn. */
export function inked(m: InkMark, x: number, y: number): boolean {
  return (m.filled && m.area && inside(m, x, y)) || onStroke(m, x, y);
}

/**
 * A leader's dot's radius at the least, in its leader's width: a stroke
 * narrower than the dot lies wholly under it, and covers nothing there.
 */
export const LEAST_DOT = 1.6;

/**
 * How near a point ink still counts as under it, in the leader's width:
 * a leader that ends on its part's edge ends on its part.
 */
export const ON_EDGE = 1 / 8;

/** The points round a point that a leader's dot there is asked about. */
export const ROUND: readonly (readonly [number, number])[] = Array.from(
  { length: 8 },
  (_, i) => [libm.cos((i * Math.PI) / 4), libm.sin((i * Math.PI) / 4)],
);

/** Whether a mark hides what lies beneath it at a point: by its fill, or by its stroke, however fine. */
export function hidesAt(m: InkMark, x: number, y: number): boolean {
  return (
    (m.cover === true && m.area && inside(m, x, y)) ||
    (m.strokeCover === true && onStroke(m, x, y))
  );
}

/** Whether a mark hides what lies beneath a leader's dot at a point: by its fill, or by a stroke as wide as the dot. */
export function coversLeader(
  m: InkMark,
  x: number,
  y: number,
  width: number,
): boolean {
  return (
    (m.cover === true && m.area && inside(m, x, y)) ||
    (m.strokeCover === true &&
      m.width >= 2 * LEAST_DOT * width &&
      onStroke(m, x, y))
  );
}

/** Whether closed polylines go round a point, by the nonzero rule. */
function within(lines: readonly Float64Array[], x: number, y: number): boolean {
  let w = 0;
  for (const r of lines) {
    w += winding(r, x, y);
  }
  return w !== 0;
}

/**
 * Whether a point of a mark shows through its clips, as a fish's darker
 * back shows only inside its body: what lies past them is not drawn.
 */
function inClips(m: InkMark, x: number, y: number, but = -1): boolean {
  return (m.clip ?? []).every((c, k) => k === but || within(c, x, y));
}

/**
 * Whether a mark's outline goes round a point, holes and all: a band,
 * such as an egg's shell drawn as a ring, encloses the yolk in its hole
 * as a filled shell would, though it paints nothing there. A leader
 * from the yolk crosses the shell as it crosses a cell's wall.
 */
export function encloses(m: InkMark, x: number, y: number): boolean {
  const b = m.box;
  if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) {
    return false;
  }
  return m.lines.some((r) => winding(r, x, y) !== 0) && inClips(m, x, y);
}

/**
 * How near its outline, in drawing units, the point a leader starts
 * from may lie and still be outside a shape. A leader that starts on the
 * edge of the part beside its own, where a disk meets a vertebra, is
 * drawn across that part, so the part is crossed, not left. And the
 * layout and the check each find the shape from marks of their own,
 * whose last digits differ, so a start on its edge would otherwise lie
 * inside it for one and outside for the other.
 */
export const START_EDGE = 0.001;

/**
 * Whether a shape holds the point a leader starts from, as the layout
 * and the check both ask: its area goes round the point (`encloses`)
 * farther than START_EDGE from its outline.
 */
export function holdsStart(m: InkMark, [x, y]: Vec): boolean {
  return (
    m.area &&
    encloses(m, x, y) &&
    linesDistance(m.lines, x, y, START_EDGE) >= START_EDGE
  );
}

/**
 * How long a run of points lies within the area a mark's outline goes
 * round (`encloses`): each stretch between where it crosses the outline,
 * counted when its middle lies within.
 */
export function lengthWithin(m: InkMark, points: readonly Vec[]): number {
  let n = 0;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1]!;
    const b = points[k]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) {
      continue;
    }
    const ts = [0, ...crossings([m], a, b).map((h) => h.t), 1].sort(
      (p, q) => p - q,
    );
    for (let i = 1; i < ts.length; i++) {
      const t = (ts[i - 1]! + ts[i]!) / 2;
      if (
        ts[i]! - ts[i - 1]! > 1e-9 &&
        encloses(m, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
      ) {
        n += (ts[i]! - ts[i - 1]!) * len;
      }
    }
  }
  return n;
}

/** The ways out tried, every tenth of a right angle. */
const WAYS = Array.from({ length: 40 }, (_, i): Vec => {
  const a = (i * Math.PI) / 20;
  return [libm.cos(a), libm.sin(a)];
});

const waysOut = new WeakMap<InkMark, Map<string, number>>();

/** Far enough from a point to leave a mark from it in any direction. */
function reachOf(m: InkMark, p: Vec): number {
  const b = m.box;
  return (
    2 *
    Math.hypot(
      Math.max(Math.abs(b.x0 - p[0]), Math.abs(b.x1 - p[0])),
      Math.max(Math.abs(b.y0 - p[1]), Math.abs(b.y1 - p[1])),
    )
  );
}

/**
 * How far a straight way from a point within a mark's area runs before
 * it first leaves it, looking no further than `reach`: `reach` when it
 * does not leave by then.
 */
function exitAlong(m: InkMark, p: Vec, [dx, dy]: Vec, reach: number): number {
  const to: Vec = [p[0] + dx * reach, p[1] + dy * reach];
  const ts = [...crossings([m], p, to).map((h) => h.t), 1].sort(
    (a, c) => a - c,
  );
  // The first stretch past a crossing that lies outside.
  for (let i = 0; i + 1 < ts.length; i++) {
    const t = (ts[i]! + ts[i + 1]!) / 2;
    if (!encloses(m, p[0] + dx * reach * t, p[1] + dy * reach * t)) {
      return reach * ts[i]!;
    }
  }
  return reach;
}

/**
 * The shortest way out of the area a mark's outline goes round, from a
 * point within it: the least distance, over straight ways out every
 * tenth of a right angle, to where the way first leaves the area. A
 * ring, an egg's shell round its yolk, is left past its outer edge, not
 * at its hole's. 0 for a point outside, and nearly 0 for one on its
 * edge, which is in it by a hair and no more.
 */
export function wayOut(m: InkMark, p: Vec): number {
  let seen = waysOut.get(m);
  if (seen === undefined) {
    seen = new Map();
    waysOut.set(m, seen);
  }
  const key = `${p[0]} ${p[1]}`;
  const known = seen.get(key);
  if (known !== undefined) {
    return known;
  }
  let best = encloses(m, p[0], p[1]) ? reachOf(m, p) : 0;
  for (const way of WAYS) {
    if (best === 0) {
      break;
    }
    best = exitAlong(m, p, way, best);
  }
  seen.set(key, best);
  return best;
}

/**
 * How much longer than the shortest way out a leader may run within
 * the body it starts in: LONG_WAY times it, which lets it slant up to
 * 60 degrees off the straight way out of a slab, and LONG_ROOM more than
 * it, so a start near the edge may still slant out.
 */
export const LONG_WAY = 2;

/** The least room a leader has past the shortest way out; see LONG_WAY. */
export const LONG_ROOM = 0.4;

/**
 * Whether a leader from within the area a mark goes round leaves it the
 * long way: runs within it for more than LONG_WAY times the shortest way
 * out from where it starts, and LONG_ROOM more. A leader from a fish's
 * gill cover leaves by its belly or back, or slants out; one run the
 * length of the body, to a label past its tail, leaves the long way. A
 * start only a hair inside, a vein along the heart's edge, has no way
 * out to spare: a leader from it across the body crosses a body it does
 * not start in. `shown` are the stretches of the leader where the body
 * shows, outside a cutaway's window cut into it; the whole leader when
 * none is.
 */
export function longWayOut(
  m: InkMark,
  points: readonly Vec[],
  shown: readonly (readonly Vec[])[] = [points],
): boolean {
  const start = points[0];
  if (start === undefined || points.length < 2) {
    return false;
  }
  // The cheaper measure first: most leaders run within a body briefly.
  let within = 0;
  for (const run of shown) {
    within += lengthWithin(m, run);
  }
  if (within <= LONG_ROOM) {
    return false;
  }
  const short = wayOut(m, start);
  return within > LONG_WAY * short && within > short + LONG_ROOM;
}

/** Adds how many times a closed run of points winds round each of a row of points at one height, `xs` rising, as `winding` counts them. */
function windRow(
  r: Float64Array,
  xs: readonly number[],
  y: number,
  w: Int32Array,
): void {
  forEachNear(r, xs[0]!, y, Infinity, y, (i) => {
    const ax = r[i - 2]!;
    const ay = r[i - 1]!;
    const bx = r[i]!;
    const by = r[i + 1]!;
    const up = ay <= y;
    if (up ? by <= y : by > y) {
      return;
    }
    for (const [k, x] of xs.entries()) {
      const turn = (bx - ax) * (y - ay) - (x - ax) * (by - ay);
      if (up && turn > 0) {
        w[k]!++;
      } else if (!up && turn < 0) {
        w[k]!--;
      }
    }
  });
}

/** What `inked` says of each of a row of points at one height, `xs` rising. */
export function inkedRow(
  m: InkMark,
  xs: readonly number[],
  y: number,
): readonly boolean[] {
  return onRow(m, xs, y, m.filled && m.area, m.width > 0);
}

/** What `hidesAt` says of each of a row of points at one height, `xs` rising. */
export function hiddenRow(
  m: InkMark,
  xs: readonly number[],
  y: number,
): readonly boolean[] {
  return onRow(m, xs, y, m.cover === true && m.area, m.strokeCover === true);
}

function onRow(
  m: InkMark,
  xs: readonly number[],
  y: number,
  fills: boolean,
  strokes: boolean,
): readonly boolean[] {
  runsRead += ROW;
  const b = m.box;
  const w = m.width / 2;
  if (
    y < b.y0 - w ||
    y > b.y1 + w ||
    xs[0]! > b.x1 + w ||
    xs.at(-1)! < b.x0 - w
  ) {
    return xs.map(() => false);
  }
  const on = fills ? insideRow(m, xs, y) : undefined;
  return xs.map((x, k) => on?.[k] === true || (strokes && onStroke(m, x, y)));
}

/**
 * Which of a row of points at one height, `xs` rising, lie inside a
 * mark's area: what `inside` says of each, found in one pass over its
 * outline.
 */
export function insideRow(
  m: InkMark,
  xs: readonly number[],
  y: number,
): readonly boolean[] {
  const b = m.box;
  const held = xs.map((x) => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1);
  for (const lines of [m.lines, ...(m.clip ?? [])]) {
    if (!held.includes(true)) {
      break;
    }
    const w = new Int32Array(xs.length);
    for (const l of lines) {
      windRow(l, xs, y, w);
    }
    for (const [k, n] of w.entries()) {
      held[k] &&= n !== 0;
    }
  }
  return held;
}

/**
 * How many times a closed run of points winds round a point. Only edges
 * that pass the point's height, at or right of it, count, so runs of them
 * boxed elsewhere are passed over (`boxesOf`).
 */
function winding(r: Float64Array, x: number, y: number): number {
  let w = 0;
  const boxes = r.length > FEW ? boxesOf(r) : undefined;
  const runs = boxes === undefined ? 1 : boxes.length / 4;
  for (let c = 0; c < runs; c++) {
    if (
      boxes !== undefined &&
      (y < boxes[c * 4 + 1]! || y > boxes[c * 4 + 3]! || x > boxes[c * 4 + 2]!)
    ) {
      continue;
    }
    runsRead++;
    const end =
      boxes === undefined
        ? r.length
        : Math.min(r.length, (c + 1) * RUN * 2 + 2);
    for (let i = c * RUN * 2 + 2; i < end; i += 2) {
      const ax = r[i - 2]!;
      const ay = r[i - 1]!;
      const bx = r[i]!;
      const by = r[i + 1]!;
      if (ay <= y) {
        if (by > y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) > 0) {
          w++;
        }
      } else if (by <= y && (bx - ax) * (y - ay) - (x - ax) * (by - ay) < 0) {
        w--;
      }
    }
  }
  return w;
}

/**
 * Where the segment from `a` to `b` crosses the lines of these marks,
 * as fractions of the way from `a`, each with the mark it crosses. A
 * clipped mark is crossed where what shows of it is: at its lines
 * inside its clips, and at its clips' lines inside it.
 */
export function crossings(
  marks: readonly InkMark[],
  a: Vec,
  b: Vec,
): { t: number; mark: InkMark }[] {
  const out: { t: number; mark: InkMark }[] = [];
  const x0 = Math.min(a[0], b[0]);
  const x1 = Math.max(a[0], b[0]);
  const y0 = Math.min(a[1], b[1]);
  const y1 = Math.max(a[1], b[1]);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const m of marks) {
    const mb = m.box;
    if (mb.x1 < x0 || mb.x0 > x1 || mb.y1 < y0 || mb.y0 > y1) {
      continue;
    }
    const shows = (t: number, but: number): boolean =>
      m.clip === undefined ||
      ((but < 0 || within(m.lines, a[0] + dx * t, a[1] + dy * t)) &&
        inClips(m, a[0] + dx * t, a[1] + dy * t, but));
    for (const r of m.lines) {
      forEachNear(r, x0, y0, x1, y1, (i) => {
        const t = segmentHit(a[0], a[1], dx, dy, r, i);
        if (t !== undefined && shows(t, -1)) {
          out.push({ t, mark: m });
        }
      });
    }
    for (const [k, clip] of (m.area ? (m.clip ?? []) : []).entries()) {
      for (const r of clip) {
        forEachNear(r, x0, y0, x1, y1, (i) => {
          const t = segmentHit(a[0], a[1], dx, dy, r, i);
          if (t !== undefined && shows(t, k)) {
            out.push({ t, mark: m });
          }
        });
      }
    }
  }
  return out;
}

/**
 * The stretches of the segment from `a` to `b`, one of a mark's lines,
 * that show through the mark's clips, as fractions of the way from `a`:
 * the whole of it for a mark with no clip, none where it lies past
 * them. A lens clips a band of soil wider than its frame, so only the
 * soil inside the frame is drawn, and only that is a place to point at.
 */
export function shownRuns(
  m: InkMark,
  a: Vec,
  b: Vec,
): (readonly [number, number])[] {
  if (m.clip === undefined) {
    return [[0, 1]];
  }
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const cuts = [0, 1];
  for (const clip of m.clip) {
    for (const r of clip) {
      forEachNear(
        r,
        Math.min(a[0], b[0]),
        Math.min(a[1], b[1]),
        Math.max(a[0], b[0]),
        Math.max(a[1], b[1]),
        (i) => {
          const t = segmentHit(a[0], a[1], dx, dy, r, i);
          if (t !== undefined) {
            cuts.push(t);
          }
        },
      );
    }
  }
  cuts.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let i = 1; i < cuts.length; i++) {
    const t0 = cuts[i - 1]!;
    const t1 = cuts[i]!;
    const t = (t0 + t1) / 2;
    if (t1 - t0 < 1e-9 || !inClips(m, a[0] + dx * t, a[1] + dy * t)) {
      continue;
    }
    const last = out.at(-1);
    if (last?.[1] === t0) {
      last[1] = t1;
    } else {
      out.push([t0, t1]);
    }
  }
  return out;
}

/** How many of a polyline's edges share one box (`boxesOf`). */
const RUN = 16;

/** The most numbers a polyline has that is looked through whole, without boxing its runs. */
const FEW = 3 * RUN * 2;

/** Each polyline's runs of RUN edges, boxed; see `forEachNear`. */
const runBoxes = new WeakMap<Float64Array, Float64Array>();

/**
 * The boxes of a polyline's runs of RUN edges, as `[x0, y0, x1, y1, …]`,
 * each grown by a hair, so that an edge that meets a box only by a
 * rounding is still looked at.
 */
function boxesOf(r: Float64Array): Float64Array {
  let out = runBoxes.get(r);
  if (out !== undefined) {
    return out;
  }
  const edges = Math.max(0, r.length / 2 - 1);
  out = new Float64Array(Math.ceil(edges / RUN) * 4);
  for (let c = 0; c * RUN < edges; c++) {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    const last = Math.min(r.length - 2, (c + 1) * RUN * 2);
    for (let i = c * RUN * 2; i <= last; i += 2) {
      x0 = Math.min(x0, r[i]!);
      y0 = Math.min(y0, r[i + 1]!);
      x1 = Math.max(x1, r[i]!);
      y1 = Math.max(y1, r[i + 1]!);
    }
    out[c * 4] = x0 - HAIR;
    out[c * 4 + 1] = y0 - HAIR;
    out[c * 4 + 2] = x1 + HAIR;
    out[c * 4 + 3] = y1 + HAIR;
  }
  runBoxes.set(r, out);
  return out;
}

/** How far a run's box reaches past its points (`boxesOf`). */
const HAIR = 1e-9;

/**
 * Calls `f` with the index each edge of a polyline ends at, in order,
 * passing over the runs of edges whose box lies wholly outside the box
 * given: none of those edges can meet anything inside it. A long
 * outline, a vessel's, is then looked at only where a short line nears
 * it.
 */
function forEachNear(
  r: Float64Array,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  f: (i: number) => void,
): void {
  const boxes = boxesOf(r);
  for (let c = 0; c * 4 < boxes.length; c++) {
    if (
      boxes[c * 4 + 2]! < x0 ||
      boxes[c * 4]! > x1 ||
      boxes[c * 4 + 3]! < y0 ||
      boxes[c * 4 + 1]! > y1
    ) {
      continue;
    }
    runsRead++;
    const end = Math.min(r.length, (c + 1) * RUN * 2 + 2);
    for (let i = c * RUN * 2 + 2; i < end; i += 2) {
      f(i);
    }
  }
}

let runsRead = 0;

/** How many runs of outline take about as long to read as a row of points takes besides (`onRow`). */
const ROW = 100;

/**
 * How many runs of outline (`RUN`) have been read in all, edge by edge,
 * each row of points counted as ROW more. The difference over a stretch
 * of work says how much reading it took, the same on every computer: a
 * row against a kelp's frond takes fifty times what one against a rib
 * does.
 */
export function outlineRead(): number {
  return runsRead;
}

/**
 * Where the segment from (ax, ay) along (dx, dy) crosses the edge of a
 * polyline ending at index i, as a fraction of the segment, if it does.
 */
function segmentHit(
  ax: number,
  ay: number,
  dx: number,
  dy: number,
  r: Float64Array,
  i: number,
): number | undefined {
  const px = r[i - 2]!;
  const py = r[i - 1]!;
  const ex = r[i]! - px;
  const ey = r[i + 1]! - py;
  const denom = dx * ey - dy * ex;
  if (Math.abs(denom) < 1e-12) {
    return undefined;
  }
  const t = ((px - ax) * ey - (py - ay) * ex) / denom;
  const u = ((px - ax) * dy - (py - ay) * dx) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : undefined;
}

/**
 * A route cut back to where it first meets an outline, walking from its
 * start: through its own points, then on along its last segment by
 * `reach`, since a route ends on its node's box and the outline may lie
 * inside it. Undefined when it meets no outline, or starts inside one,
 * as when two nodes overlap; the route then keeps its box end.
 */
export function clipToOutline(
  route: readonly Vec[],
  outline: readonly InkMark[],
  reach: number,
): Vec[] | undefined {
  const n = route.length;
  if (outline.length === 0 || n < 2 || insideAny(outline, route[0]!)) {
    return undefined;
  }
  const last = route[n - 1]!;
  const prev = route[n - 2]!;
  const len = Math.hypot(last[0] - prev[0], last[1] - prev[1]);
  if (len < 1e-9) {
    return undefined;
  }
  const beyond: Vec = [
    last[0] + ((last[0] - prev[0]) / len) * reach,
    last[1] + ((last[1] - prev[1]) / len) * reach,
  ];
  const walk = [...route, beyond];
  for (let i = 1; i < walk.length; i++) {
    const a = walk[i - 1]!;
    const b = walk[i]!;
    const hits = crossings(outline, a, b);
    if (hits.length === 0) {
      continue;
    }
    const t = Math.min(...hits.map((h) => h.t));
    const at: Vec = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    // Met on the way on past the route's end, it is that end moved in.
    return [...route.slice(0, Math.min(i, n - 1)), at];
  }
  return undefined;
}

/**
 * The point where an outline meets the line from `center` through
 * `toward`: the crossing nearest `toward` on its side of the outline,
 * so from outside it is where an arrow from `toward` to the middle
 * first meets the shape, and from inside where the shape's edge lies
 * beyond it. Undefined when the line meets no outline.
 */
export function edgeToward(
  outline: readonly InkMark[],
  center: Vec,
  toward: Vec,
): Vec | undefined {
  return edgeHit(outline, center, toward)?.point;
}

/** As `edgeToward`, with the mark whose outline it lies on. */
export function edgeHit(
  outline: readonly InkMark[],
  center: Vec,
  toward: Vec,
): { point: Vec; mark: InkMark } | undefined {
  let dx = toward[0] - center[0];
  let dy = toward[1] - center[1];
  if (Math.hypot(dx, dy) < 1e-9) {
    return undefined;
  }
  // Far enough to leave every mark: past the farthest corner of them.
  const far = outline.reduce(
    (d, m) =>
      Math.max(
        d,
        Math.hypot(
          Math.max(
            Math.abs(m.box.x0 - center[0]),
            Math.abs(m.box.x1 - center[0]),
          ),
          Math.max(
            Math.abs(m.box.y0 - center[1]),
            Math.abs(m.box.y1 - center[1]),
          ),
        ),
      ),
    0,
  );
  const k = Math.max(1, (2 * far) / Math.hypot(dx, dy));
  dx *= k;
  dy *= k;
  const hits = crossings(outline, center, [center[0] + dx, center[1] + dy])
    .map((h) => ({ t: h.t * k, mark: h.mark }))
    .sort((p, q) => p.t - q.t);
  if (hits.length === 0) {
    return undefined;
  }
  const outside = !insideAny(outline, toward);
  const before = hits.filter((h) => h.t <= 1);
  const after = hits.filter((h) => h.t > 1);
  const hit = outside
    ? (before.at(-1) ?? after[0]!)
    : (after[0] ?? before.at(-1)!);
  return {
    point: [center[0] + (dx / k) * hit.t, center[1] + (dy / k) * hit.t],
    mark: hit.mark,
  };
}

/**
 * A stroke at least this wide reads as a part of the drawing, twice a
 * Callouts leader's width, and a leader across it as pointing at it; a
 * thinner one, a fiber or a hairline, is crossed as figures cross them.
 */
export const HEAVY = 0.05;

/**
 * A filled mark no wider or taller than this is a speck, a dot of a
 * dotted outline or one of many strewn through a cell, which a leader
 * may pass over as it passes over a hairline.
 */
export const SPECK = 0.12;

/**
 * Whether a mark reads as a part a line should not run through: a
 * filled shape larger than a speck, or a heavy stroke.
 */
export function isSolid(m: InkMark): boolean {
  return (m.filled || m.width >= HEAVY) && !isSpeck(m);
}

/** Whether a mark is a speck: a dot no wider or taller than SPECK. */
export function isSpeck(m: InkMark): boolean {
  return (
    m.filled &&
    m.width < HEAVY &&
    boxWidth(m.box) <= SPECK &&
    boxHeight(m.box) <= SPECK
  );
}

/**
 * How near a line may run beside another's edge, past the two strokes'
 * half widths, before it reads as running along it.
 */
export const SKIM = 0.05;

/** How long a line must run along an edge for that to show. */
export const SKIM_RUN = 0.3;

/**
 * The longest stretch over which a line of a given width, a Callouts
 * leader, runs beside a mark's lines and along them, nearer than the
 * two strokes' half widths and SKIM and within ALONG of parallel. A
 * line crossing a band of strokes, as a leader crosses a membrane's
 * tails, passes near them but not along them. Its first and last
 * stretches are left out, where it leaves its part and meets its label
 * and is meant to be near both.
 */
export function runAlong(
  points: readonly Vec[],
  width: number,
  m: InkMark,
): number {
  const near = SKIM + (width + m.width) / 2;
  const box = m.box;
  const step = 0.04;
  let total = 0;
  for (let k = 1; k < points.length; k++) {
    total += Math.hypot(
      points[k]![0] - points[k - 1]![0],
      points[k]![1] - points[k - 1]![1],
    );
  }
  let best = 0;
  let run = 0;
  let at = 0;
  for (let k = 1; k < points.length; k++) {
    const [ax, ay] = points[k - 1]!;
    const [bx, by] = points[k]!;
    const len = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    // Only the pieces of the mark that come within reach of this
    // stretch can be nearest any point of it.
    const pieces = piecesNear(
      m,
      Math.min(ax, bx) - near,
      Math.min(ay, by) - near,
      Math.max(ax, bx) + near,
      Math.max(ay, by) + near,
    );
    if (pieces.length === 0) {
      run = 0;
      at += len;
      continue;
    }
    for (let s = 0; s < len; s += step) {
      const t = s / len;
      const d = at + s;
      if (d < 0.15 || d > total - 0.15) {
        run = 0;
        continue;
      }
      const x = ax + (bx - ax) * t;
      const y = ay + (by - ay) * t;
      const nearest =
        x < box.x0 - near ||
        x > box.x1 + near ||
        y < box.y0 - near ||
        y > box.y1 + near
          ? undefined
          : nearestPiece(pieces, x, y, near);
      if (
        nearest !== undefined &&
        Math.abs(nearest.dx * ux + nearest.dy * uy) > ALONG
      ) {
        run += step;
        best = Math.max(best, run);
      } else {
        run = 0;
      }
    }
    at += len;
  }
  return best;
}

/** How near parallel, as a cosine, a line runs along another: 25°. */
const ALONG = libm.cos((25 * Math.PI) / 180);

/**
 * The pieces of a mark's lines that reach into a box, in order, as
 * `[ax, ay, ex, ey, …]`.
 */
function piecesNear(
  m: InkMark,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number[] {
  const out: number[] = [];
  if (m.box.x1 < x0 || m.box.x0 > x1 || m.box.y1 < y0 || m.box.y0 > y1) {
    return out;
  }
  for (const r of m.lines) {
    forEachNear(r, x0, y0, x1, y1, (i) => {
      const ax = r[i - 2]!;
      const ay = r[i - 1]!;
      const ex = r[i]!;
      const ey = r[i + 1]!;
      if (
        Math.max(ax, ex) >= x0 &&
        Math.min(ax, ex) <= x1 &&
        Math.max(ay, ey) >= y0 &&
        Math.min(ay, ey) <= y1
      ) {
        out.push(ax, ay, ex, ey);
      }
    });
  }
  return out;
}

/**
 * Of the pieces `piecesNear` picked out, the one nearest a point, if one
 * lies within `within` of it: its distance, and its direction as a unit
 * vector.
 */
function nearestPiece(
  pieces: readonly number[],
  x: number,
  y: number,
  within: number,
): { distance: number; dx: number; dy: number } | undefined {
  const best = { distance: within, dx: 0, dy: 0 };
  let found = false;
  for (let i = 0; i + 3 < pieces.length; i += 4) {
    const ax = pieces[i]!;
    const ay = pieces[i + 1]!;
    const ex = pieces[i + 2]!;
    const ey = pieces[i + 3]!;
    if (
      x < Math.min(ax, ex) - best.distance ||
      x > Math.max(ax, ex) + best.distance ||
      y < Math.min(ay, ey) - best.distance ||
      y > Math.max(ay, ey) + best.distance
    ) {
      continue;
    }
    const dx = ex - ax;
    const dy = ey - ay;
    const len = dx * dx + dy * dy;
    const t =
      len === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len));
    const d = Math.hypot(ax + t * dx - x, ay + t * dy - y);
    if (d < best.distance && len > 0) {
      const l = Math.sqrt(len);
      best.distance = d;
      best.dx = dx / l;
      best.dy = dy / l;
      found = true;
    }
  }
  return found ? best : undefined;
}

/**
 * Which of a node's marks, given in the order drawn, is drawn at a
 * point: the topmost whose fill hides what lies beneath it (`cover`)
 * and holds the point, or whose stroke covers it; where none is, the
 * one whose outline passes nearest, the first drawn of those as near.
 * A tint, as water drawn over a kelp forest is, is seen through, not
 * drawn at the point. -1 for no marks. A label to an anchor that keys
 * no element is to the part so found (`anchorPart`): the alligator's
 * "mouth" is to its head, where its lips are drawn, not to the whole
 * animal (callouts.ts, lint.ts).
 */
export function drawnAt(marks: readonly InkMark[], [x, y]: Vec): number {
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i]!;
    if (m.cover === true && inside(m, x, y)) {
      return i;
    }
    const r = m.width / 2;
    if (
      r > 0 &&
      x >= m.box.x0 - r &&
      x <= m.box.x1 + r &&
      y >= m.box.y0 - r &&
      y <= m.box.y1 + r &&
      linesDistance(m.lines, x, y, Infinity) <= r &&
      inClips(m, x, y)
    ) {
      return i;
    }
  }
  let best = -1;
  let near = Infinity;
  for (const [i, m] of marks.entries()) {
    const b = m.box;
    const off = Math.hypot(
      Math.max(b.x0 - x, 0, x - b.x1),
      Math.max(b.y0 - y, 0, y - b.y1),
    );
    if (off >= near) {
      continue;
    }
    // A clipped mark's outline may run past its box, where it is not
    // drawn: it is as near as its box, at the nearest.
    const d = Math.max(off, linesDistance(m.lines, x, y, near));
    if (d < near) {
      best = i;
      near = d;
    }
  }
  return best;
}

/**
 * The path of keys, "reptile.skull.head", of a node's part drawn at a
 * point that names none of its own, an anchor (`drawnAt`), of its marks
 * given in the order drawn: those that show, not letters, a cutaway's
 * window or a ring round an anchor. The part is the group the mark
 * found is drawn in, as a mark keyed for its piece, the head's "lips"
 * or a body's "skin", is a piece of its part; or the mark's own keys,
 * where it is drawn in no group, or in the group of all the node draws.
 * Undefined where it is keyed by none: an unkeyed node is one part.
 */
export function anchorPart(
  marks: readonly InkMark[],
  p: Vec,
): string | undefined {
  const drawn = marks.filter(
    (m) =>
      !m.text &&
      m.opening !== true &&
      m.faint !== true &&
      !m.key.startsWith(`${RING_KEY}/`),
  );
  const found = drawn[drawnAt(drawn, p)];
  if (found === undefined) {
    return undefined;
  }
  const named = (keys: readonly string[]) =>
    keys.filter((k) => !AUTO_KEY.test(k));
  const raw = found.key.split("/");
  const own = named(raw);
  const group = named(raw.slice(0, -1));
  const prefix = `${raw.slice(0, -1).join("/")}/`;
  const whole =
    group.length === 0 || drawn.every((m) => m.key.startsWith(prefix));
  const keys = whole ? own : group;
  return keys.length === 0 ? undefined : keys.join(".");
}

/**
 * How far a point lies from polylines, `[x0, y0, x1, y1, …]`; at least
 * `beyond` where none comes nearer than that.
 */
function linesDistance(
  lines: readonly Float64Array[],
  x: number,
  y: number,
  beyond: number,
): number {
  let best = beyond;
  for (const l of lines) {
    if (l.length === 2) {
      best = Math.min(best, Math.hypot(l[0]! - x, l[1]! - y));
    }
    for (let i = 2; i + 1 < l.length; i += 2) {
      const ax = l[i - 2]!;
      const ay = l[i - 1]!;
      const dx = l[i]! - ax;
      const dy = l[i + 1]! - ay;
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

/** The middle of a box. */
export function middleOf(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}
