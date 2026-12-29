/**
 * The gut's microbes, what they do with fiber, and the gut's talk with
 * the brain (motion.ts; notebooks/anatomy.md, "What the gut's microbes
 * do"), six counts: 1 the microbes, most of them in the colon; 2 fiber,
 * which the gut can't digest, has come into it; 3 they have fermented
 * the fiber into short-chain fatty acids, and made vitamins; 4 those
 * have gone out through the colon's wall; 5 what the gut senses has gone
 * up the vagus nerve to the brain; 6 the brain's answer has come down.
 *
 * Every dot is a judged amount, and the colon has more microbes to one
 * of the small intestine's than any picture could show. The vagus is
 * drawn as far as the stomach, so what goes along it from the bowel is
 * drawn straight from there.
 */

import type { FigureMotion } from "../src/figure.ts";
import {
  along,
  courseOf,
  darting,
  middleOf,
  seatsIn,
  sending,
  sends,
  straight,
} from "./dots.ts";
import { evenly, inside, middle, smoothed } from "./midline.ts";
import type { Pt, Still } from "./motion.ts";
import { add, dist, loopsOf, sub, unit, within } from "./motion.ts";

const COUNTS = 6;

// What notebooks/anatomy.md judges, in millimeters.
/** A microbe, a piece of fiber, what is made of it, and a signal. */
const MICROBE = 1.6;
const FIBER = 3;
const MADE = 2.2;
const SIGNAL = 4;
/** How far apart the colon's microbes are, and how many the small intestine has. */
const APART = 9;
const FEW = 4;
/** How far past the wall what they make goes. */
const OUT = 9;
/** And how far off that wall may be. */
const REACH = 30;

const COLON = ["ascending_colon", "transverse_colon", "descending_colon"];

export function gutMicrobes(still: Still): FigureMotion {
  const mm = 1 / still.fig.unit!;
  /** A part's largest outline. */
  const outline = (key: string) =>
    loopsOf(still.draw({ parts: [key] }), key, "d").reduce((a, b) =>
      b.length > a.length ? b : a,
    );
  const end = (loop: readonly Pt[], way: Pt): Pt =>
    loop.reduce((a, b) =>
      b[0] * way[0] + b[1] * way[1] > a[0] * way[0] + a[1] * way[1] ? b : a,
    );
  const [ascending, transverse, descending] = COLON.map(outline);
  const small = outline("small_intestine");
  // The colon's middle, the way food goes: up the body's right, across,
  // and down its left.
  const colon = smoothed(
    evenly(
      [
        ...middle(
          ascending!,
          end(ascending!, [0, 1]),
          end(ascending!, [0, -1]),
        ),
        ...middle(
          transverse!,
          end(transverse!, [-1, 0]),
          end(transverse!, [1, 0]),
        ),
        ...middle(
          descending!,
          end(descending!, [0, -1]),
          end(descending!, [0, 1]),
        ),
      ],
      3 * mm,
    ),
    6,
  );

  // ----- The microbes, and what they make

  // What lies before the colon hides it, and nothing is put there: dots
  // over the small intestine would say that they are in it.
  const shows = (key: string) => loopsOf(still.fig, key, "d");
  const before = ["small_intestine", "stomach"].map(shows);
  const open = (p: Pt) => before.every((loops) => !within(loops, p));
  /** Whether a whole dot there is. */
  const clear = (p: Pt) =>
    [
      [0, 0],
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].every(([x, y]) => open(add(p, [x!, y!], MICROBE * mm)));
  /** Places in the colon, apart from one another and inside its wall. */
  const homes = COLON.flatMap((key) => {
    const loop = outline(key);
    return seatsIn([loop], 4000, 6 * mm, { by: 2 * mm }).filter(
      (p) => within(shows(key), p) && clear(p),
    );
  }).reduce<Pt[]>(
    (kept, p) =>
      kept.every((q) => dist(p, q) > APART * mm) ? [...kept, p] : kept,
    [],
  );
  const few = seatsIn([small], 4000, 6 * mm, { by: 4 * mm })
    .filter((p) =>
      [-3, 0, 3].every((up) => within(before[0]!, add(p, [0, up * mm]))),
    )
    .reduce<Pt[]>(
      (kept, p) =>
        kept.length < FEW && kept.every((q) => dist(p, q) > 45 * mm)
          ? [...kept, p]
          : kept,
      [],
    );
  /** From a place in the colon out through the nearest wall with room past it. */
  const colons = [ascending!, transverse!, descending!];
  const outOf = (p: Pt): Pt | undefined => {
    const loop = colons.find((l) => inside(p, l))!;
    const outs = loop
      .map((wall) => ({ wall, d: dist(wall, p) }))
      .filter(({ d }) => d < REACH * mm)
      .sort((a, b) => a.d - b.d)
      .map(({ wall, d }) => add(p, unit(sub(wall, p)), d + OUT * mm));
    return outs.find((q) => open(q) && colons.every((l) => !inside(q, l)));
  };
  const made = homes
    .flatMap((p) => {
      const to = outOf(p);
      return to === undefined ? [] : [{ seat: p, to }];
    })
    .filter((_, i) => i % 2 === 0);
  const beside = (p: Pt): Pt => add(p, [0, 1], (MICROBE + MADE) * mm);
  const makes = (key: string, of: typeof made) =>
    darting({
      key,
      r: MADE * mm,
      counts: COUNTS,
      each: of.map(({ seat, to }, i) => ({
        seat: beside(seat),
        comes: 2.3 + (0.3 * i) / of.length,
        to,
        goes: 3.05 + (0.3 * i) / of.length,
        used: 4.1,
      })),
    });

  // ----- The gut and the brain

  const nerve = outline("left_vagus_nerve");
  const [top, foot] = [end(nerve, [0, -1]), end(nerve, [0, 1])];
  const crossing = middleOf([transverse!]);
  const inBrain = middleOf([outline("brainstem")]);
  const rises = evenly(
    [
      crossing,
      ...straight(crossing, foot, 3 * mm),
      ...middle(nerve, foot, top),
      top,
      ...straight(top, inBrain, 3 * mm),
    ],
    3 * mm,
  );
  const line = smoothed(rises, 8);
  const [up, down] = [
    courseOf(line, 2 * SIGNAL * mm),
    courseOf([...line].reverse(), 2 * SIGNAL * mm),
  ];
  const talks = (key: string, course: typeof up, at: number, used?: number) =>
    sending({
      key,
      course,
      r: SIGNAL * mm,
      counts: COUNTS,
      seats: [course === up ? crossing : inBrain],
      lanes: [0.25],
      sends: [
        {
          n: 12,
          at,
          stop: along(course.length * 0.06, course.length - SIGNAL * mm),
          ...(used === undefined ? {} : { used }),
        },
      ],
    });

  const road = courseOf(colon, 8 * mm);
  return sends(still, "microbes", COUNTS, [
    darting({
      key: "gut_microbes",
      r: MICROBE * mm,
      counts: COUNTS,
      each: [...homes, ...few].map((p, i) => ({
        seat: p,
        comes: (0.7 * i) / (homes.length + few.length),
      })),
    }),
    sending({
      key: "fiber",
      course: road,
      r: FIBER * mm,
      counts: COUNTS,
      seats: [colon[0]!],
      lanes: [0.2, 0.8],
      sends: [
        {
          n: 14,
          at: 1,
          stop: along(road.length * 0.04, road.length * 0.62),
          used: 2.1,
          there: true,
        },
      ],
    }),
    makes(
      "fatty_acids",
      made.filter((_, i) => i % 3 !== 2),
    ),
    makes(
      "vitamins",
      made.filter((_, i) => i % 3 === 2),
    ),
    talks("gut_signals", up, 4, 5.05),
    talks("brain_signals", down, 5),
  ]);
}
