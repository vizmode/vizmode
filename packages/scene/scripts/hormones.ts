/**
 * Hormones the brain calls for through the pituitary gland (motion.ts):
 * the hypothalamus sends a releasing hormone down the pituitary's stalk,
 * the pituitary sends its own down the blood to a gland, the gland sends
 * its hormone back up, and that one, reaching the hypothalamus and the
 * pituitary, has them make less (notebooks/anatomy.md, "Hormones the
 * brain calls for").
 *
 * At every whole count the hormone just sent is on its way, spread from
 * the gland that made it to the one it acts on, and at the next it goes
 * in there and is used. What comes down from the brain keeps to the
 * middle and parts to both adrenal glands, or both of the thyroid's
 * lobes; what goes up keeps to the outside, so the two never meet.
 *
 * Every dot is a judged amount: what counts is more or fewer from one
 * count to the next. The blood's way is drawn straight: in life it runs
 * through the heart and round the body.
 */

import type { FigureFlow, FigureMotion } from "../src/figure.ts";
import type { Course, Dot } from "./dots.ts";
import { courseOf, dots, middleOf, sends, straight } from "./dots.ts";
import type { Pt, Still } from "./motion.ts";
import { ease, loopsOf, mid } from "./motion.ts";

// What notebooks/anatomy.md judges, in millimeters.
/** A dot in the blood: larger where the figure is of more of the body. */
const R = { adrenal_glands: 5.5, thyroid_gland: 3.5 } as const;
/** A releasing hormone's, as the stalk is narrow. */
const SMALL = { adrenal_glands: 4, thyroid_gland: 3 } as const;
/** How far short of its gland the first of what comes down stops. */
const SHORT = { adrenal_glands: 32, thyroid_gland: 19 } as const;
/** Where across the way they share those for each side keep, to pass no other. */
const LANES = [0.2, 0.8] as const;
/** How far to each side of the middle what goes up keeps. */
const ASIDE = 34;
/** Over how much of its way a course turns to a gland. */
const TURN = 45;
/** How far out from the thyroid what comes up from below passes. */
const ROUND = 52;

/** The body's sides as a front view draws them, its right on the left. */
const SIDES = [-1, 1] as const;

/** Dots sent along a course together. */
interface Sent {
  readonly at: number;
  /** How far along it each dot stops, the first the farthest on. */
  readonly stops: readonly number[];
  /** When each goes on to the place before it, and the first is used. */
  readonly on?: number;
  /** When every one goes on to the course's end and is used. */
  readonly used?: number;
}

/** So many places, `by` apart, back from the farthest. */
const back = (n: number, far: number, by: number): number[] =>
  Array.from({ length: n }, (_, k) => far - by * k);

/** So many places from one to another, the farthest first. */
const spread = (n: number, from: number, to: number): number[] =>
  back(n, to, n === 1 ? 0 : (to - from) / (n - 1));

/** Before a dot has come in, and how far past its use it is gone. */
const GONE = 21;

/** Where a sent dot is along its course at a count. */
function wayOf(
  { at, stops, on, used }: Sent,
  k: number,
  length: number,
): Dot["where"] {
  const stop = stops[k]!;
  const comes = at + (0.2 * k) / Math.max(5, stops.length);
  const next = k === 0 ? length + GONE : stops[k - 1]!;
  return (t) =>
    t < comes + 0.2
      ? GONE * (ease(t, comes, comes + 0.2) - 1)
      : stop * ease(t, comes + 0.2, comes + 0.7) +
        (on === undefined ? 0 : (next - stop) * ease(t, on + 0.1, on + 0.9)) +
        (used === undefined
          ? 0
          : (length + GONE - (on === undefined ? stop : next)) *
            ease(t, used + 0.05, used + 0.55));
}

/** The ways between the brain and a gland. */
interface Axis {
  readonly mm: number;
  readonly small: number;
  readonly short: number;
  /** From the hypothalamus to the pituitary. */
  readonly stalk: Course;
  /** From the pituitary to the gland, by side. */
  readonly down: readonly Course[];
  /** From the gland to the hypothalamus, by side, and to the pituitary. */
  readonly up: readonly Course[];
  readonly aside: readonly Course[];
  /** To the hypothalamus from the frame's foot, round the gland. */
  readonly below: readonly Course[];
  readonly flow: (
    key: string,
    way: Course,
    sent: readonly Sent[],
    more?: { readonly r?: number; readonly lane?: number },
  ) => FigureFlow;
}

function axisOf(still: Still, gland: keyof typeof R, counts: number): Axis {
  const mm = 1 / still.fig.unit!;
  const r = R[gland] * mm;
  const loops = (key: string) =>
    loopsOf(still.draw({ parts: [key] }), key, "d");
  const hypothalamus = middleOf(loops("hypothalamus"));
  const pituitary = middleOf(loops("pituitary_gland"));
  const stem = middleOf(loops("pituitary_stalk"));
  const x = stem[0];
  // Each side's gland, or its half of one that crosses the middle.
  const glands = SIDES.map((side) =>
    middleOf([
      loops(gland)
        .flat()
        .filter((p) => (p[0] - x) * side > 0),
    ]),
  );
  const step = 1.5 * mm;
  /** Points along straight lines, each corner of them rounded. */
  const through = (...at: readonly Pt[]): Course => {
    const line = at.flatMap((p, i): Pt[] => {
      const [before, after] = [at[i - 1], at[i + 1]];
      if (before === undefined || after === undefined) {
        return [p];
      }
      const cut = (q: Pt, half: boolean): Pt => {
        const far = Math.hypot(q[0] - p[0], q[1] - p[1]);
        return mid(p, q, Math.min(half ? 0.5 : 0.9, (TURN * mm) / far));
      };
      const a = cut(before, i > 1);
      const b = cut(after, i < at.length - 2);
      return Array.from({ length: 13 }, (_, k) =>
        mid(mid(a, p, k / 12), mid(p, b, k / 12), k / 12),
      );
    });
    return courseOf(
      line.flatMap((p, i) => (i === 0 ? [p] : straight(line[i - 1]!, p, step))),
      2 * r,
    );
  };
  const outer = (side: number) => x + side * ASIDE * mm;
  return {
    mm,
    small: SMALL[gland] * mm,
    short: SHORT[gland] * mm,
    stalk: through(hypothalamus, stem, pituitary),
    down: glands.map((g) => through(pituitary, [x, g[1] - 25 * mm], g)),
    up: SIDES.map((side, i) =>
      through(
        glands[i]!,
        [outer(side), glands[i]![1] - 40 * mm],
        [outer(side), hypothalamus[1]],
        hypothalamus,
      ),
    ),
    aside: SIDES.map((side, i) =>
      through(
        glands[i]!,
        [outer(side), glands[i]![1] - 40 * mm],
        [outer(side), pituitary[1]],
        pituitary,
      ),
    ),
    below: SIDES.map((side, i) =>
      through(
        [x + side * ROUND * mm, still.fig.height - 2 * r],
        [x + side * ROUND * mm, glands[i]![1] - 20 * mm],
        [outer(side), glands[i]![1] - 50 * mm],
        [outer(side), hypothalamus[1]],
        hypothalamus,
      ),
    ),
    flow: (key, way, sent, { r: size = r, lane = 0.5 } = {}) =>
      dots(
        { key, course: way, r: size, counts },
        sent.flatMap((s) =>
          s.stops.map((_, k) => ({
            // It comes in where the course starts, in the gland's middle.
            seat: mid(way.sides[0][0]!, way.sides[1][0]!),
            lane,
            used: way.length,
            where: wayOf(s, k, way.length),
          })),
        ),
      ),
  };
}

/** Where so many stop on their way down the stalk, and one halfway. */
const downStalk = ({ stalk, mm }: Axis, n: number): number[] =>
  n === 1
    ? [stalk.length * 0.64]
    : spread(n, stalk.length * 0.12, stalk.length - 9 * mm);

/**
 * Where so many to each side stop on their way down from the pituitary,
 * by side: the first of each near its own gland, past where the two ways
 * part, and the rest along the way they share, one to the one side, the
 * next to the other.
 */
function downBlood({ down, mm, short }: Axis, n: number): number[][] {
  const from = 28 * mm;
  const parts = Math.min(...down.map((d) => d.length)) - (TURN + 10) * mm;
  const by = (parts - from) / (n - 1.5);
  return down.map((way, i) => [
    way.length - short,
    ...back(n - 1, parts - (by * i) / 2, by),
  ]);
}

/** Where what a gland sends back stops, by side. */
interface Answer {
  /** On the way to the hypothalamus, so far apart. */
  readonly up: readonly number[];
  readonly by: number;
  /** On the way to the pituitary, halfway between two of those. */
  readonly aside: readonly number[];
}

function answers({ up, aside, mm }: Axis, n: number): Answer[] {
  return up.map((way, i) => {
    const far = way.length - 26 * mm;
    const by = (far - 26 * mm) / (n - 1);
    // Where the two ways part, and the last place before it.
    const near = aside[i]!.length;
    const parts = near - (ASIDE + TURN) * mm;
    const last = far - by * (Math.ceil((far - parts) / by - 0.5) + 0.5);
    return { up: back(n, far, by), by, aside: [near - 21 * mm, last] };
  });
}

/**
 * stress_hormones, the HPA axis, four counts: 1 under stress CRH is on
 * its way down the stalk to the pituitary; 2 ACTH is on its way down the
 * blood to both adrenal glands; 3 cortisol is on its way up from both to
 * the brain; 4 it has reached the hypothalamus and the pituitary, with
 * more behind it, and they send one CRH where they sent four, and one
 * ACTH to each gland where they sent four.
 */
export function stressHormones(still: Still): FigureMotion {
  const axis = axisOf(still, "adrenal_glands", 4);
  const { small, stalk, down, up, aside, flow } = axis;
  const [many, few] = [downBlood(axis, 4), downBlood(axis, 1)];
  const answer = answers(axis, 7);
  return sends(still, "stress", 4, [
    flow(
      "crh",
      stalk,
      [
        { at: 0, stops: downStalk(axis, 4), used: 1 },
        { at: 3, stops: downStalk(axis, 1) },
      ],
      { r: small },
    ),
    ...down.map((way, i) =>
      flow(
        "acth",
        way,
        [
          { at: 1, stops: many[i]!, used: 2 },
          { at: 3, stops: few[i]! },
        ],
        { lane: LANES[i]! },
      ),
    ),
    ...answer.flatMap((a, i) => [
      flow("cortisol", up[i]!, [{ at: 2, stops: a.up, on: 3 }]),
      flow("cortisol", aside[i]!, [{ at: 2, stops: a.aside, on: 3 }]),
    ]),
  ]);
}

/**
 * thyroid_hormones, six counts: 1 TRH on its way to the pituitary; 2 TSH
 * to both of the thyroid's lobes; 3 T4 up the blood to the brain; 4 it
 * has got there, and TRH and TSH are few; 5 the thyroid underactive: the
 * T4 in the blood used, each lobe sends one, and TRH and TSH climb; 6
 * thyroid hormone taken as a pill, T4 too, comes up the blood from the
 * gut, and TRH and TSH are few again.
 */
export function thyroidHormones(still: Still): FigureMotion {
  const axis = axisOf(still, "thyroid_gland", 6);
  const { mm, small, stalk, down, up, aside, below, flow } = axis;
  const few = downBlood(axis, 1);
  const answer = answers(axis, 5);
  return sends(still, "thyroid", 6, [
    flow(
      "trh",
      stalk,
      [
        { at: 0, stops: downStalk(axis, 4), used: 1 },
        { at: 3, stops: downStalk(axis, 1), used: 4 },
        { at: 4, stops: downStalk(axis, 5), used: 5 },
        { at: 5, stops: downStalk(axis, 1) },
      ],
      { r: small },
    ),
    ...down.map((way, i) =>
      flow(
        "tsh",
        way,
        [
          { at: 1, stops: downBlood(axis, 3)[i]!, used: 2 },
          { at: 3, stops: few[i]!, used: 4 },
          { at: 4, stops: downBlood(axis, 4)[i]!, used: 5 },
          { at: 5, stops: few[i]! },
        ],
        { lane: LANES[i]! },
      ),
    ),
    ...answer.flatMap((a, i) => [
      flow("t4", up[i]!, [
        { at: 2, stops: a.up, on: 3, used: 4 },
        { at: 4, stops: [a.up[3]! + a.by / 2] },
      ]),
      flow("t4", aside[i]!, [{ at: 2, stops: a.aside, on: 3, used: 4 }]),
    ]),
    ...below.map((way, i) =>
      flow("t4_pill", way, [
        {
          at: 5,
          stops: back(
            Math.floor((way.length - 26 * mm) / answer[i]!.by),
            way.length - 26 * mm,
            answer[i]!.by,
          ),
        },
      ]),
    ),
  ]);
}
