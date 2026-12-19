/**
 * The nerves between the ribs (scripts/body/nerves.ts), which no source
 * has a mesh for: each out of its foramen and round under its rib, in
 * the groove on the rib's inner face, below the vessels that run there.
 */

import type { Course, CourseRun, Landmark, V } from "../course.ts";
import { curveOf, joined } from "../course.ts";
import type { Body } from "./landmarks.ts";
import { mark, mid } from "./landmarks.ts";

const WIKI = "https://en.wikipedia.org/wiki";
const TMA = "https://teachmeanatomy.info/thorax";

const AFTER = [
  `${WIKI}/Intercostal_nerves`,
  `${WIKI}/Intercostal_space`,
  `${WIKI}/Intercostal_arteries`,
  `${TMA}/bones/ribcage/`,
  `${TMA}/muscles/thoracic-cage/`,
];

/** The ribs, from the top. */
export const RIB = [
  ...["first", "second", "third", "fourth", "fifth", "sixth"],
  ...["seventh", "eighth", "ninth", "tenth", "eleventh", "twelfth"],
] as const;

/** Where BodyParts3D's midline lies (common.ts's MIDLINE). */
const MIDDLE = -0.66;

/** How far past the transverse process's tip the nerve meets its rib (mm). */
const PAST = 5;

/** How far below a rib's lower inner edge the nerve lies (mm). */
const UNDER = 2.5;

/** The disk under a thoracic vertebra; the twelfth's the lists name by its class alone. */
const diskUnder = (n: number) =>
  n === 12
    ? "FJ3211"
    : `intervertebral disk of ${RIB[n - 1]} thoracic vertebra`;

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** How far out from the middle a foramen is laid through (mm). */
const IN = 13;
/** How far behind the disk's back a foramen may be laid through, in order (mm). */
const DEPTHS = [3, 0, -3, -6];
/** How far out of its foramen a nerve goes before it turns along its rib (mm). */
const OUT = 10;

/**
 * The foramen a thoracic nerve leaves by, and where it is out of it: the
 * gap under its vertebra's pedicle, behind the back of the disk below,
 * between that vertebra, the next, its own rib and the next rib's head. The nerve is
 * laid through the middle of that gap's height, there and just outside.
 */
function foramen(body: Body, n: number): readonly [V, V] {
  const vertebra = `${RIB[n - 1]} thoracic vertebra`;
  const around = [
    vertebra,
    `{side} ${RIB[n - 1]} rib`,
    ...(n < 12 ? [`${RIB[n]} thoracic vertebra`, `{side} ${RIB[n]} rib`] : []),
  ];
  const disk = diskUnder(n);
  const { lo, hi } = body.solid(disk);
  const cut = body.section(disk, "z", (lo[2] + hi[2]) / 2).flat();
  const back = Math.max(...cut.map((p) => p[1]));
  // The pedicle's lowest, all the way across it.
  const z: number[] = [];
  for (let x = 8; x <= 20; x += 1) {
    try {
      z.push(
        body.underside(
          vertebra,
          body.off([MIDDLE, back, 0], { lateral: x, behind: 5 }),
        )[2],
      );
    } catch {
      continue;
    }
  }
  if (z.length === 0) {
    throw new Error(`the ${vertebra} has no pedicle`);
  }
  // Clear of them by a nerve's half-width, every way across it.
  const clear = (p: V) =>
    [{}, { above: 1.5 }, { below: 1.5 }, { before: 1.5 }, { behind: 1.5 }]
      .map((by) => body.off(p, by))
      .every((q) => around.every((b) => !body.holds(b, q)));
  // Out of it, clear of them all the way: straight out where it can, or
  // up over the next rib's head, or forward of it, as little as it must.
  const tries = Array.from({ length: 21 }, (_, k) => k / 2)
    .flatMap((up) => (up === 0 ? [0] : [up, -up]))
    .flatMap((up) => [0, 2, 4, 6].map((fore) => [up, fore] as const))
    .sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  // In the foramen, at the depth the gap is: the middle of its height
  // under the pedicle, as near the disk's back as it can be.
  for (const behind of DEPTHS) {
    const at = (h: number) =>
      body.off([MIDDLE, back, h], { lateral: IN, behind });
    const gap: number[] = [];
    for (let h = Math.min(...z) - 0.5; h > Math.min(...z) - 14; h -= 0.5) {
      if (clear(at(h))) {
        gap.push(h);
      } else if (gap.length > 0) {
        break;
      }
    }
    if (gap.length === 0) {
      continue;
    }
    const p = at((gap[0]! + gap.at(-1)!) / 2);
    const free = (q: V) =>
      Array.from({ length: OUT + 1 }, (_, k): V => [
        p[0] + ((q[0] - p[0]) * k) / OUT,
        p[1] + ((q[1] - p[1]) * k) / OUT,
        p[2] + ((q[2] - p[2]) * k) / OUT,
      ]).every(clear);
    for (const [up, fore] of tries) {
      const q = body.off(p, { lateral: OUT, above: up, before: fore });
      if (free(q)) {
        return [p, q];
      }
    }
  }
  throw new Error(`no way out of the foramen under the ${vertebra}`);
}

/**
 * The artery that runs under a rib: the first two and the subcostal are
 * meshes of their own, and the third to the eleventh one mesh a side,
 * which the lists name only by its class.
 */
export function arteryUnder(body: Body, n: number): string {
  return n === 1 || n === 2
    ? `{side} ${RIB[n - 1]} posterior intercostal artery`
    : n === 12
      ? "{side} subcostal artery"
      : body.side === "right"
        ? "FJ1961"
        : "FJ1975";
}

/** How near a rib's edge an artery's section is the one under that rib (mm). */
const NEAR = 8;
/** How far below the artery the nerve runs, center to center (mm). */
const BELOW = 2;
/**
 * How much nearer its foramen a point under a rib may come than the
 * farthest before it (mm): the cartilages turn in by up to 5.
 */
const BACK = 10;

/** A point a nerve is laid through under a rib or its cartilage, and which. */
interface Under {
  readonly at: V;
  readonly on: string;
}

/**
 * Points under a rib and on under its cartilage, from its back to its
 * front: in each half-plane out from the chest's middle, the lowest point
 * of the rib, or past its end of the cartilage, at its inner face, and
 * below it, and below the artery that runs there.
 */
function underRib(
  body: Body,
  bars: readonly string[],
  artery: string,
): Under[] {
  const { lo, hi } = body.solid(bars[0]!);
  const out = body.way("lateral")[0];
  const c: V = [MIDDLE, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  const points: Under[] = [];
  for (let deg = 0; deg <= 180; deg += 6) {
    const t = (deg * Math.PI) / 180;
    const d: V = [out * Math.sin(t), Math.cos(t), 0];
    const n: V = [d[1], -d[0], 0];
    const ahead = (p: V) => dot(minus(p, c), d) > 0;
    const on = bars.find(
      (b) => body.across(b, c, n).flat().filter(ahead).length > 0,
    );
    if (on === undefined) {
      continue;
    }
    const cut = body.across(on, c, n).flat().filter(ahead);
    const low = Math.min(...cut.map((p) => p[2]));
    const edge = cut
      .filter((p) => p[2] < low + 2.5)
      .reduce((a, b) => (dot(minus(b, c), d) < dot(minus(a, c), d) ? b : a));
    const vessel = body
      .across(artery, c, n)
      .flat()
      .filter((p) => ahead(p) && Math.hypot(...minus(p, edge)) < NEAR);
    const floor = Math.min(low, ...vessel.map((p) => p[2]));
    points.push({
      at: [edge[0], edge[1], Math.min(edge[2] - UNDER, floor - BELOW)],
      on,
    });
  }
  return points;
}

/**
 * One side's intercostal nerve under rib `n`, or the subcostal under the
 * twelfth: out of the foramen under its vertebra and round under its
 * rib, to the rib's front end, and on under its cartilage where the
 * source names it, the first seven's, toward the breastbone.
 */
export function intercostal(body: Body, n: number): Course {
  const rib = `{side} ${RIB[n - 1]} rib`;
  const bars = [
    rib,
    ...(n <= 7 ? [`{side} ${RIB[n - 1]} costal cartilage`] : []),
  ];
  // It meets its rib past the tip of the vertebra's transverse process,
  // where the rib's tubercle rests.
  const out = body.way("lateral");
  const vertebra = `${RIB[n - 1]} thoracic vertebra`;
  const tip = dot(body.tip(vertebra, "lateral"), out);
  // Where the rib's end turns, a point under its edge may have no rib
  // straight above it, and is no point under the rib.
  const [exit, outside] = foramen(body, n);
  // And each goes on along the rib, from its back to its front, away from
  // the foramen: where the first seven cartilages turn in to the
  // breastbone they come back a little nearer, but a half-plane that meets
  // the rib again far nearer, as one meets a short rib's head, is no step
  // along it.
  const far = (u: Under) => Math.hypot(...minus(u.at, outside));
  const under = underRib(body, bars, arteryUnder(body, n))
    .filter(
      (u) => dot(u.at, out) > tip + PAST && body.lies(u.at, "below", u.on),
    )
    .reduce<Under[]>(
      (kept, u) =>
        far(u) < Math.max(0, ...kept.map(far)) - BACK ? kept : [...kept, u],
      [],
    );
  const through: Landmark[] = [
    mark(
      body,
      `out of the foramen under the ${RIB[n - 1]} thoracic vertebra`,
      exit,
    ),
    mark(body, "out of it, in front of the transverse process", outside),
    ...under.map((u) =>
      mark(
        body,
        u.on === rib
          ? `round under the ${RIB[n - 1]} rib, in its groove`
          : `on under the ${RIB[n - 1]} costal cartilage`,
        u.at,
        { below: [u.on] },
      ),
    ),
  ];
  return {
    after: AFTER,
    runs: [{ through, width: 3, end: 2 }],
  };
}

/** One side's nerves between the ribs, the eleven and the subcostal, as one course. */
export function intercostals(body: Body): Course {
  const all = RIB.map((_, i) => intercostal(body, i + 1));
  return { after: all[0]!.after, runs: all.flatMap((c) => c.runs) };
}

/** How far above its foramen a root may leave the cord, highest first (mm). */
const RISE = [12, 10, 8, 6, 4, 2, 0];
/** How far out from the cord's middle a root leaves it (mm). */
const SIDE = 3;
/** How far a root may bend back or up in the canal, least first (mm). */
const BENDS: readonly (readonly [number, number])[] = [
  [0, 0],
  ...[2, 4, 6].flatMap((r) => [
    [r, 0] as const,
    [0, r] as const,
    [-r, 0] as const,
    [0, -r] as const,
  ]),
];

/**
 * Each nerve from the spinal cord, its root laid to its foramen as
 * straight as the way is clear of the vertebrae and ribs beside it, and
 * from as high up the cord, as the brachial plexus's roots are laid
 * (courses-arm.ts), and on round its rib as `intercostals` lays it. The
 * first is the smaller of the first thoracic nerve's two branches, the
 * larger going on into the plexus: it leaves the plexus's T1 root where
 * that comes out, at `t1`.
 */
export function fromCord(
  body: Body,
  cord: Course,
  nerves: Course,
  t1: Landmark,
): Course {
  // Down the cord and on down its end, which goes on from it.
  const line = cord.runs.flatMap((r) => r.through.map((l) => l.at));
  const root = (run: CourseRun, i: number): CourseRun => {
    const n = i + 1;
    if (n === 1) {
      return {
        ...run,
        through: [
          t1,
          ...run.through.filter((l) => !l.is.startsWith("out of the foramen")),
        ],
      };
    }
    const out = run.through[0]!;
    const near = [n - 1, n, n + 1].flatMap((k) =>
      k === 0
        ? ["seventh cervical vertebra"]
        : k === 13
          ? ["first lumbar vertebra"]
          : [`${RIB[k - 1]} thoracic vertebra`, `{side} ${RIB[k - 1]} rib`],
    );
    for (const rise of RISE) {
      const z = out.at[2] + rise;
      const k = line.findIndex((p) => p[2] < z);
      const [a, b] = [line[k - 1]!, line[k]!];
      // From the cord's own side, as the other side's from its.
      const from = body.off(mid(a, b, (a[2] - z) / (a[2] - b[2])), {
        lateral: SIDE,
      });
      for (const [back, above] of BENDS) {
        const bend = body.off(mid(from, out.at), { behind: back, above });
        const laid: CourseRun = {
          ...run,
          through: [
            mark(body, `off the cord, the T${n} root`, from),
            ...(back === 0 && above === 0
              ? []
              : [mark(body, `in the canal, the T${n} root`, bend)]),
            ...run.through,
          ],
        };
        const drawn = joined([{ after: [], runs: [laid] }])[0]![0]!;
        if (curveOf(drawn).every((p) => near.every((v) => !body.holds(v, p)))) {
          return laid;
        }
      }
    }
    throw new Error(`the vertebrae leave no way to the T${n} foramen`);
  };
  return { after: nerves.after, runs: nerves.runs.map(root) };
}

/**
 * The nerves from their foramina on, for a figure that draws no cord:
 * the first from where the T1 root comes out, which is its foramen.
 */
export function fromForamen(course: Course): Course {
  return {
    after: course.after,
    runs: course.runs.map((run) => ({
      ...run,
      through: run.through.slice(
        Math.max(
          0,
          run.through.findIndex((l) => l.is.startsWith("out of the foramen")),
        ),
      ),
    })),
  };
}
