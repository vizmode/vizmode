/**
 * A structure laid by landmark (scripts/body/nerves.ts): a nerve no
 * source has a mesh for, drawn as a tube along a smooth course through
 * named points of the meshes around it, as anatomy texts describe it.
 *
 * A spec holds the points it was laid through, each with the words for
 * the landmark it is and what the texts say it lies behind, in front of
 * or beside, next to the texts themselves. So a course can be read,
 * checked and drawn again without finding its landmarks anew. The asset
 * says which of its parts are laid (src/catalog.ts's `laid`).
 */

import type { Mesh } from "./anatomy.ts";

/** A point or a direction, in the source's frame (mm). */
export type V = readonly [number, number, number];

/** The sides of a thing another may lie on, in the body's own terms. */
export const SIDES = [
  "behind",
  "before",
  "medial",
  "lateral",
  "above",
  "below",
] as const;
export type Where = (typeof SIDES)[number];

/** One point a course passes through. */
export interface Landmark {
  /** The landmark, in words: "below the piriformis, above the superior gemellus". */
  readonly is: string;
  readonly at: V;
  /**
   * What it lies beside there, by the meshes' own names, each measured
   * when it was laid: `{"behind": ["right quadratus femoris"]}` is a
   * point straight behind that muscle.
   */
  readonly lies?: { readonly [W in Where]?: readonly string[] };
}

/** One run of a course, from its first landmark to its last. */
export interface CourseRun {
  readonly through: readonly Landmark[];
  /** How wide it is at its start (mm), and at its end where it tapers. */
  readonly width: number;
  readonly end?: number;
  /** How thick, as a share of its width; 1, round, unless said. */
  readonly flat?: number;
}

/**
 * How a run meets the others at one of its ends, found as a figure is
 * drawn (`joined`), so a spec never holds it. An end that meets nothing
 * drawn is a clean cut.
 */
export interface Meeting {
  /** The way it leaves the point they meet at. */
  readonly away: V;
  /** The way the runs lie beside each other there, square to `away`. */
  readonly across: V;
  /** Its width and thickness there, which it eases from to its own. */
  readonly wide: number;
  readonly thick: number;
  /** How far it lies off the point, to its place among those beside it. */
  readonly aside: V;
}

/** A run with what it meets at its start and its finish. */
export interface JoinedRun extends CourseRun {
  readonly start?: Meeting;
  readonly finish?: Meeting;
}

export interface Course {
  /** The texts its course is taken from, two or more, by their pages. */
  readonly after: readonly string[];
  /** Its trunk first, then each branch, starting on the run it leaves. */
  readonly runs: readonly CourseRun[];
}

type P = [number, number, number];
const add = (a: V, b: V, by = 1): P => [
  a[0] + b[0] * by,
  a[1] + b[1] * by,
  a[2] + b[2] * by,
];
const sub = (a: V, b: V): P => add(a, b, -1);
const times = (a: V, by: number): P => [a[0] * by, a[1] * by, a[2] * by];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): P => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V): P => times(a, 1 / (Math.hypot(...a) || 1));

/** A direction's part square to `t`, or the nearest axis's where it has none. */
function square(a: V, t: V): P {
  const flat = add(a, t, -dot(a, t));
  return Math.hypot(...flat) < 0.05
    ? unit(cross(t, Math.abs(t[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]))
    : unit(flat);
}

/** How far apart a course's points are, at most (mm). */
const STEP = 1;

/** Over how many widths a run comes from a meeting's width to its own. */
const EASE = 3;

/** How far a line keeps to the way it leaves a meeting, in widths of it. */
const KEEP = 5;

/** How far along runs, in widths of them, it shows which side each takes. */
const PART = 10;

const widthAt = (run: CourseRun, share: number) =>
  run.width + ((run.end ?? run.width) - run.width) * share;

/** The line's slope at its landmark i, by the spacing of those beside it. */
function slopeAt(points: readonly V[], i: number): P {
  const n = points.length;
  // Past each end, its neighbor reflected, so it sets out straight.
  const at = (k: number): V =>
    k < 0
      ? sub(times(points[0]!, 2), points[1]!)
      : k >= n
        ? sub(times(points[n - 1]!, 2), points[n - 2]!)
        : points[k]!;
  const gap = (a: V, b: V) =>
    Math.max(1e-6, Math.sqrt(Math.hypot(...sub(a, b))));
  const [a, b, c] = [at(i - 1), at(i), at(i + 1)];
  const [g, h] = [gap(a, b), gap(b, c)];
  return add(
    add(times(sub(b, a), 1 / g), sub(c, a), -1 / (g + h)),
    sub(c, b),
    1 / h,
  );
}

/** The point so far along straight lines between points, or the last. */
function goneTo(points: readonly V[], far: number): V {
  let left = far;
  for (let i = 1; i < points.length; i++) {
    const step = sub(points[i]!, points[i - 1]!);
    const long = Math.hypot(...step);
    if (long >= left) {
      return add(points[i - 1]!, step, left / long);
    }
    left -= long;
  }
  return points.at(-1)!;
}

/**
 * The courses' runs, each told what it meets at its ends: the runs that
 * start, end or pass at the same point. There they share one line, one
 * width and one way of lying, so that a nerve widens as fibers join it
 * and narrows as they leave, with no step:
 *
 * - where several make one, or one divides, they lie side by side across
 *   it, filling its width, and it starts at the width they fill;
 * - where one goes on as another, the second starts at the first's width;
 * - a branch leaves along the side of the nerve that passes there, and so
 *   does one whose end lies in a nerve, between its landmarks, as a root
 *   leaves the spinal cord.
 *
 * Ask it of all that a figure draws, and of no more: an end whose other
 * run isn't drawn is a cut.
 */
export function joined(
  courses: readonly Course[],
): readonly (readonly JoinedRun[])[] {
  interface End {
    readonly run: CourseRun;
    readonly first: boolean;
    /** The way to its next landmark. */
    readonly way: V;
    /** Where it has come to, from there, once it has parted from others. */
    readonly goes: V;
    readonly wide: number;
    readonly thick: number;
  }
  const runs = courses.flatMap((c) => c.runs);
  const name = (p: V) => p.map((c) => c.toFixed(3)).join();
  const ends = new Map<string, End[]>();
  for (const run of runs) {
    const at = run.through.map((l) => l.at);
    for (const first of [true, false]) {
      const [p, q] = first ? [at[0]!, at[1]!] : [at.at(-1)!, at.at(-2)!];
      const wide = widthAt(run, first ? 0 : 1);
      const end: End = {
        run,
        first,
        way: unit(sub(q, p)),
        goes: sub(goneTo(first ? at : at.toReversed(), PART * wide), p),
        wide,
        thick: wide * (run.flat ?? 1),
      };
      ends.set(name(p), [...(ends.get(name(p)) ?? []), end]);
    }
  }
  const found = new Map<CourseRun, { start?: Meeting; finish?: Meeting }>();
  const set = (e: End, m: Meeting) => {
    found.set(e.run, {
      ...found.get(e.run),
      [e.first ? "start" : "finish"]: m,
    });
  };
  // A nerve's fibers come down it and go on down, so one sets out the way
  // the rest run there, however far back it turns after.
  const away = (e: End, along: V) => times(along, e.first ? 1 : -1);
  /** One that leaves along the side of a nerve, `off` its middle there. */
  const beside = (
    e: End,
    of: { along: V; wide: number; thick: number },
    off: V = [0, 0, 0],
  ) => {
    const across = square(Math.hypot(...off) < 0.1 ? e.goes : off, of.along);
    const wide = Math.min(e.wide, of.wide);
    const thick = Math.min(e.thick, of.thick);
    set(e, {
      away: away(e, of.along),
      across,
      wide,
      thick,
      aside: sub(times(across, Math.max(0, (of.thick - wide) / 2)), off),
    });
  };
  for (const [key, here] of ends) {
    const passing = runs
      .flatMap((run) => {
        const at = run.through.map((l) => l.at);
        const i = at.findIndex(
          (p, k) => k > 0 && k < at.length - 1 && name(p) === key,
        );
        if (i < 0) {
          return [];
        }
        const line = curveOf(run);
        const on = line.findIndex((p) => name(p) === key);
        const wide = widthAt(run, on / (line.length - 1));
        return [
          { along: unit(slopeAt(at, i)), thick: wide * (run.flat ?? 1), wide },
        ];
      })
      .sort((a, b) => b.wide - a.wide)[0];
    if (here.length + (passing === undefined ? 0 : 1) < 2) {
      const [e] = here;
      const inside = within(runs, e!.run, e!.first);
      if (inside !== undefined) {
        beside(e!, inside, inside.off);
      }
      continue;
    }
    const mean = (list: readonly End[]): V =>
      list.reduce((sum, e) => add(sum, e.way, 1 / list.length), [0, 0, 0] as V);
    const along: V =
      passing?.along ??
      unit(
        sub(
          mean(here.filter((e) => e.first)),
          mean(here.filter((e) => !e.first)),
        ),
      );
    if (passing !== undefined) {
      for (const e of here) {
        beside(e, passing);
      }
      continue;
    }
    // Those that come in lie before the point, and those that go out after.
    const before = here.filter((e) => !e.first);
    const after = here.filter((e) => e.first);
    const many = before.length > after.length ? before : after;
    const few = many === before ? after : before;
    const sum = (list: readonly End[]) =>
      list.reduce((total, e) => total + e.wide, 0);
    const most = (list: readonly End[], of: "wide" | "thick") =>
      Math.max(0, ...list.map((e) => e[of]));
    const lone = many.length === 1 || few.length === 0;
    const wide = lone
      ? most(before.length > 0 ? before : after, "wide")
      : Math.max(
          most(many, "wide"),
          few.length > 1 ? most(few, "wide") : 0,
          Math.min(sum(many), sum(few)),
        );
    const thick = lone
      ? most(before.length > 0 ? before : after, "thick")
      : most(many, "thick");
    let across = square([1, 0, 0], along);
    let spread = 0;
    for (const a of many) {
      for (const b of many) {
        const apart = sub(a.goes, b.goes);
        const d = add(apart, along, -dot(apart, along));
        if (Math.hypot(...d) > Math.max(0.05, spread + 1e-9)) {
          spread = Math.hypot(...d);
          across = unit(d);
        }
      }
    }
    for (const list of [before, after]) {
      if (list.length === 1) {
        const [e] = list;
        set(e!, {
          away: away(e!, along),
          across,
          wide,
          thick,
          aside: [0, 0, 0],
        });
        continue;
      }
      // Side by side in the order they lie, from one edge to the other.
      const order = [...list].sort(
        (a, b) => dot(a.goes, across) - dot(b.goes, across),
      );
      const over = (sum(order) - wide) / Math.max(1, order.length - 1);
      let edge = -wide / 2;
      for (const e of order) {
        set(e, {
          away: away(e, along),
          across,
          wide: e.wide,
          thick: e.thick,
          aside: times(across, edge + e.wide / 2),
        });
        edge += e.wide - over;
      }
    }
  }
  return courses.map((c) =>
    c.runs.map((run) => ({ ...run, ...found.get(run) })),
  );
}

/**
 * The run an end lies in or against, with no landmark shared, if any
 * does: one at least twice as wide as it, as the cord is than a root. Two
 * nerves as wide as each other only pass.
 */
function within(
  runs: readonly CourseRun[],
  run: CourseRun,
  first: boolean,
): { along: V; wide: number; thick: number; off: V } | undefined {
  const p = run.through.at(first ? 0 : -1)!.at;
  let best: ReturnType<typeof within>;
  for (const of of runs) {
    if (of === run || of.width < 2 * run.width) {
      continue;
    }
    const line = curveOf(of);
    line.forEach((q, i) => {
      const wide = widthAt(of, i / (line.length - 1));
      const off = sub(p, q);
      const far = Math.hypot(...off);
      if (
        far < (wide + run.width) / 2 &&
        far < Math.hypot(...(best?.off ?? [Infinity, 0, 0]))
      ) {
        best = {
          along: unit(
            sub(
              line[Math.min(i + 1, line.length - 1)]!,
              line[Math.max(0, i - 1)]!,
            ),
          ),
          wide,
          thick: wide * (of.flat ?? 1),
          off,
        };
      }
    });
  }
  return best;
}

/** One, at an end, to none, `over` from it, with no corner at either. */
function fade(d: number, over: number): number {
  const t = Math.min(1, Math.max(0, d / over));
  return 1 - t * t * (3 - 2 * t);
}

/** A run's line: its points, how far along each lies, and its meetings' reach. */
function lineOf(run: JoinedRun): {
  at: P[];
  along: number[];
  near: (i: number) => { start: number; finish: number };
} {
  const points = run.through.map((l) => l.at);
  const n = points.length;
  if (n < 2) {
    throw new Error("a course needs two landmarks");
  }
  const at: P[] = [];
  for (let i = 0; i < n - 1; i++) {
    const [p, q] = [points[i]!, points[i + 1]!];
    const far = Math.hypot(...sub(q, p));
    const reach = Math.sqrt(far);
    // A cubic by its ends and their slopes: the centripetal Catmull-Rom
    // curve's, but at a meeting the way the runs there share.
    const a =
      i === 0 && run.start !== undefined
        ? times(run.start.away, Math.min(far, KEEP * run.start.wide))
        : times(slopeAt(points, i), reach);
    const b =
      i === n - 2 && run.finish !== undefined
        ? times(run.finish.away, -Math.min(far, KEEP * run.finish.wide))
        : times(slopeAt(points, i + 1), reach);
    const steps = Math.max(2, Math.ceil(far / STEP));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const [t2, t3] = [t * t, t * t * t];
      at.push(
        add(
          add(
            add(times(p, 2 * t3 - 3 * t2 + 1), q, 3 * t2 - 2 * t3),
            a,
            t3 - 2 * t2 + t,
          ),
          b,
          t3 - t2,
        ),
      );
    }
  }
  at.push([...points[n - 1]!] as P);
  const along = [0];
  for (let i = 1; i < at.length; i++) {
    along.push(along[i - 1]! + Math.hypot(...sub(at[i]!, at[i - 1]!)));
  }
  const whole = along.at(-1)!;
  const over = (m: Meeting | undefined) =>
    Math.min(whole / 2, EASE * Math.max(m?.wide ?? 0, run.width));
  const near = (i: number) => ({
    start: run.start === undefined ? 0 : fade(along[i]!, over(run.start)),
    finish:
      run.finish === undefined ? 0 : fade(whole - along[i]!, over(run.finish)),
  });
  const placed = at.map((p, i) => {
    const { start, finish } = near(i);
    return add(
      add(p, run.start?.aside ?? [0, 0, 0], start),
      run.finish?.aside ?? [0, 0, 0],
      finish,
    );
  });
  return { at: placed, along, near };
}

/**
 * The smooth line through a run's landmarks, each passed exactly and in
 * order, every STEP mm: a centripetal Catmull-Rom curve, which neither
 * loops nor overshoots where points lie close together. Where it meets
 * others it takes its place beside them.
 */
export function curveOf(run: JoinedRun): P[] {
  return lineOf(run).at;
}

/** Points round a run: every 15 degrees. */
const ROUND = 24;

/**
 * A run as a closed solid round its line: a band with round edges, its
 * broad side across the body where it is flat, and round where it isn't.
 * An end that meets others has their width, and goes on into them as a
 * dome, so that no flat face shows; an end that meets none is cut square.
 */
export function tubeOf(run: JoinedRun): Mesh {
  const { at: line, near } = lineOf(run);
  const last = line.length - 1;
  const heading = line.map((_, i) =>
    i === 0 && run.start !== undefined
      ? run.start.away
      : i === last && run.finish !== undefined
        ? times(run.finish.away, -1)
        : unit(sub(line[Math.min(last, i + 1)]!, line[Math.max(0, i - 1)]!)),
  );
  // Its broad side's way, turned no more than the line turns.
  const broad: V[] = [];
  let way: V = [1, 0, 0];
  for (const t of heading) {
    way = square(way, t);
    broad.push(way);
  }
  // How far that is from the way a meeting lies, by the shorter turn.
  const turn = (m: Meeting | undefined, i: number) => {
    if (m === undefined) {
      return 0;
    }
    const a = Math.atan2(
      dot(m.across, cross(heading[i]!, broad[i]!)),
      dot(m.across, broad[i]!),
    );
    return a - Math.PI * Math.round(a / Math.PI);
  };
  const [first, final] = [turn(run.start, 0), turn(run.finish, last)];
  const pos: number[] = [];
  const idx: number[] = [];
  const ring = (i: number, on: number, scale: number) => {
    const { start, finish } = near(i);
    const t = heading[i]!;
    const own = widthAt(run, i / last);
    const size = (wide: number, of: "wide" | "thick") =>
      (wide +
        ((run.start?.[of] ?? 0) - wide) * start +
        ((run.finish?.[of] ?? 0) - wide) * finish) *
      scale;
    const [w, h] = [size(own, "wide"), size(own * (run.flat ?? 1), "thick")];
    const by = first * start + final * finish;
    const side = cross(t, broad[i]!);
    const A = add(times(broad[i]!, Math.cos(by)), side, Math.sin(by));
    const B = cross(t, A);
    const round = Math.min(w, h) / 2;
    const c = add(line[i]!, t, on);
    for (let r = 0; r < ROUND; r++) {
      const th = (2 * Math.PI * r) / ROUND;
      // The way along each side it lies; on neither, at a quarter turn.
      const u = r % 12 === 6 ? 0 : r < 6 || r > 18 ? 1 : -1;
      const v = r % 12 === 0 ? 0 : r < 12 ? 1 : -1;
      pos.push(
        ...add(
          add(c, A, u * Math.max(0, w / 2 - round) + Math.cos(th) * round),
          B,
          v * Math.max(0, h / 2 - round) + Math.sin(th) * round,
        ),
      );
    }
  };
  const DOME = [60, 30].map((d) => (d * Math.PI) / 180);
  const deep = (m: Meeting) => Math.min(m.wide, m.thick) / 2;
  if (run.start !== undefined) {
    for (const a of DOME) {
      ring(0, -deep(run.start) * Math.sin(a), Math.cos(a));
    }
  }
  line.forEach((_, i) => ring(i, 0, 1));
  if (run.finish !== undefined) {
    for (const a of [...DOME].reverse()) {
      ring(last, deep(run.finish) * Math.sin(a), Math.cos(a));
    }
  }
  const rings = pos.length / 3 / ROUND;
  for (let i = 1; i < rings; i++) {
    const o = (i - 1) * ROUND;
    for (let r = 0; r < ROUND; r++) {
      const s = (r + 1) % ROUND;
      idx.push(o + r, o + ROUND + r, o + ROUND + s);
      idx.push(o + r, o + ROUND + s, o + s);
    }
  }
  for (const [i, m, end] of [
    [0, run.start, 0],
    [rings - 1, run.finish, last],
  ] as const) {
    const c = pos.length / 3;
    const on = m === undefined ? 0 : (i === 0 ? -1 : 1) * deep(m);
    pos.push(...add(line[end]!, heading[end]!, on));
    for (let r = 0; r < ROUND; r++) {
      idx.push(c, i * ROUND + r, i * ROUND + ((r + 1) % ROUND));
    }
  }
  return { pos: Float64Array.from(pos), idx: Uint32Array.from(idx) };
}
