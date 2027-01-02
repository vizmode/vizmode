/**
 * How an epidemic spreads, and what slows it (notebooks/assets.md, "How an
 * epidemic spreads"), in six views, by "shows":
 *
 * - "crowd": 300 people, and how many are sick each day, from one sick
 *   person to the end (0 to 4);
 * - "tree": who caught it from whom, R0 counted from that, R as it falls,
 *   and the R0 of real germs (0 to 4);
 * - "changes": the same crowd with one thing changed (0 to 6);
 * - "chance": twelve crowds alike but for luck, and how few pass it on to
 *   many (0 to 3);
 * - "equations": the SIR model beside the same run (0 to 4);
 * - "school": a real epidemic of flu, and where the model misses (0 to 2).
 *
 * The people drawn, the lines and the numbers are all counted from runs of
 * epidemic-run.ts. HerdImmunity draws who a germ can reach in a crowd that
 * is partly vaccinated; this draws how many are sick as the days go by.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, soft } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, math, named } from "./draw.ts";
import type { Rates, Run, Setup, State, Three } from "./epidemic-run.ts";
import {
  CROWD,
  MEETS,
  PASSES,
  R0,
  RATES,
  SICK,
  countAt,
  endOf,
  everOf,
  passedOn,
  peakOf,
  rOver,
  runOf,
  solve,
  stateAt,
} from "./epidemic-run.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as C } from "./immune-response.ts";
import { clamp, lerp } from "./kit.ts";
import { hashed, oval } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const EPIDEMIC_VIEWS = [
  "crowd",
  "tree",
  "changes",
  "chance",
  "equations",
  "school",
] as const;
export type EpidemicView = (typeof EPIDEMIC_VIEWS)[number];
export const LAST: Readonly<Record<EpidemicView, number>> = {
  crowd: 4,
  tree: 4,
  changes: 6,
  chance: 3,
  equations: 4,
  school: 2,
};
/** The views that `time` plays. */
export const PLAYED: readonly EpidemicView[] = ["changes", "chance"];

/** The colors are HerdImmunity's, with one more for those past it. */
export const HUE = {
  well: C.bCells,
  vaccinated: C.memoryCells,
  sick: C.antigens,
  past: "#7fae8a",
  before: "#9a9fa8",
  model: "#7a5bb5",
} as const;
const STATES: readonly State[] = ["well", "vaccinated", "past", "sick"];
const SMALL = 0.25;

// ----- The runs drawn -------------------------------------------------------------------------------------

/** The crowd that is followed. It is also one of the twelve in "chance". */
export const MAIN: Setup = { seed: 10 };
/** The crowd that is changed. Five are sick at the start, so that luck doesn't end it. */
export const BEFORE: Setup = { seed: 201, first: 5 };
/** What is changed, each by enough that a sick person infects about 1.5 at the start, and not 2.5. */
export const CHANGES: readonly Partial<Setup>[] = [
  {},
  { meets: 0.6 },
  { home: 0.5 },
  { passes: 0.6 },
  { vaccinated: 0.4 },
  { meets: 0.6, home: 0.5, passes: 0.6, vaccinated: 0.4 },
  { meets: 0.6, until: 25 },
];
export const changed = (k: number): Run => runOf({ ...BEFORE, ...CHANGES[k]! });
/** Twelve crowds, by the first twelve seeds there are. */
export const SEEDS: readonly number[] = Array.from({ length: 12 }, (_, i) => i);
export const TOOK_OFF = 30;
/** How many of the first to catch it are counted for R0. */
export const EARLY = 10;
/** The spans of days that R is counted over, by when people caught it. */
export const SPANS: readonly (readonly [number, number])[] = [
  [0, 4],
  [4, 8],
  [8, 12],
  [12, 16],
  [16, 20],
  [20, Infinity],
];

/** The day a step of "crowd" stands at. */
export const stopsOf = (run: Run): readonly number[] => [
  0,
  8,
  peakOf(run).day,
  peakOf(run).day,
  Math.ceil(endOf(run)),
];
export function dayAt(run: Run, step: number): number {
  const stops = stopsOf(run);
  const i = Math.min(Math.floor(step), stops.length - 2);
  return lerp(stops[i]!, stops[i + 1]!, step - i);
}
/** Of those the sick met within a day of `day`, the share who could still catch it. */
export function couldCatch(run: Run, day: number): number {
  const met = run.meetings.filter((m) => m.day >= day - 1 && m.day < day + 1);
  return met.filter((m) => m.came !== "immune").length / met.length;
}

// ----- What was measured ----------------------------------------------------------------------------------

/** How many boys were in bed each day, January 22 to February 4, 1978, of 763 (the R package outbreaks). */
export const IN_BED = [
  3, 8, 26, 76, 225, 298, 258, 233, 189, 128, 68, 29, 14, 4,
] as const;
export const BOYS = 763;
export const FELL_ILL = 512;
/** The rates and the start that come nearest to it, by least squares. */
export const SCHOOL: Rates = { people: BOYS, beta: 1.788, gamma: 0.4557 };
export const SCHOOL_START: Three = [BOYS - 2.09, 2.09, 0];

/** R0 as published: the low and high of a range, and its middle where one is given. */
export const REAL = [
  {
    key: "fluR",
    name: "flu, a usual winter",
    low: 1.19,
    high: 1.37,
    mid: 1.28,
    said: "1.2 to 1.4",
  },
  {
    key: "pandemicR",
    name: "flu of 1918",
    low: 1.47,
    high: 2.27,
    mid: 1.8,
    said: "1.5 to 2.3",
  },
  {
    key: "ebolaR",
    name: "Ebola",
    low: 1.1,
    high: 10,
    mid: 1.95,
    said: "1.1 to 10",
  },
  {
    key: "covidR",
    name: "COVID-19, early 2020",
    low: 1.4,
    high: 6.49,
    mid: 2.79,
    said: "1.4 to 6.5",
  },
  {
    key: "measlesR",
    name: "measles",
    low: 12,
    high: 18,
    mid: undefined,
    said: "12 to 18",
  },
] as const;

/** Of 100 people with SARS in Singapore in 2003, by how many each was likely to infect. */
export const SARS = { under1: 73, over8: 6 } as const;

// ----- Words ----------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
const fixed = (n: number, d = 1): string => n.toFixed(d);
/** What a view says. Each number of a run is counted from the run. */
export function saidOf(shows: EpidemicView): readonly Said[] {
  const run = runOf(MAIN);
  const peak = peakOf(run);
  const sickOn = (d: number): number => countAt(run, d).sick;
  switch (shows) {
    case "crowd":
      return [
        [
          "One sick person",
          `A crowd of ${CROWD}. One has a germ that passes from person to person, and no one else has met it.`,
          `The sick meet ${MEETS} people a day, anyone in the crowd, and pass it on once in ${Math.round(1 / PASSES)} times.`,
        ],
        [
          "It grows by multiplying",
          `${sickOn(4)} were sick on day 4, and ${sickOn(8)} on day 8. Each sick person gives it to more than one other,`,
          "and each of those to more than one. So the more are sick, the faster it grows.",
        ],
        [
          "The peak",
          `On day ${Math.round(peak.day)} the most are sick at once, ${peak.n} of ${CROWD}. From here on the number falls.`,
          `And ${countAt(run, peak.day).well} people haven't caught it. So why does it turn now?`,
        ],
        [
          "Why it turns: it runs short of people",
          "The sick meet as many people as before. But more and more of those have had it, and can't catch it.",
          `Once fewer than about ${Math.round(100 / R0)} in 100 still can, each sick person passes it to fewer than one other.`,
        ],
        [
          "It ends before everyone has had it",
          `${everOf(run)} caught it, and ${CROWD - everOf(run)} never did. They weren't stronger. They were lucky:`,
          "the germ ran out of sick people before it came to them.",
        ],
      ];
    case "tree": {
      const n = passedOn(run);
      const sum = run.order.slice(0, EARLY).reduce((s, i) => s + n[i]!, 0);
      return [
        [
          "Who caught it from whom",
          `The first ${EARLY} people to catch it, numbered, and everyone they gave it to.`,
          "Each line goes from a sick person to one who caught it from them, on the day it happened.",
        ],
        [
          "R0: how many each one infects at the start",
          `Together these ${EARLY} passed it to ${sum} people. That is ${fixed(sum / EARLY)} each. Some gave it to no one.`,
          `R0 (say "R naught") is that average while no one is immune. This germ was made with an R0 of ${R0}.`,
        ],
        [
          "R falls as the epidemic goes on",
          "R is the same average at any later time. It falls because more and more people have had it.",
          "Above 1 the number of sick people grows. Below 1 it shrinks.",
        ],
        [
          "The R0 of real germs",
          "Each bar is a range that studies found, and the white mark its middle. Measles is among the highest known.",
          "R0 doesn't say how ill a germ makes people, or how fast it goes from one to the next.",
        ],
        [
          "Why the ranges are so wide",
          "R0 isn't a fixed property of a germ. It belongs to a germ, a place and a time together.",
          "And nobody can count it directly in a real crowd, so it has to be estimated.",
        ],
      ];
    }
    case "changes": {
      const lifted = changed(6);
      const same = "The same people and the same luck. Only this is changed.";
      return [
        [
          "The same crowd, before anything changes",
          "Five people are sick on the first day, and nobody does anything about it.",
          "What follows changes one thing at a time, and counts the peak and the total again.",
        ],
        [
          "Fewer meetings",
          same,
          "The sick meet 6 people a day where they met 10.",
        ],
        [
          "Staying home when sick",
          same,
          "Half of the sick stay home from a day after they catch it. That first day still counts.",
        ],
        [
          "Masks, or cleaner air",
          same,
          "People meet as often, but 4 of every 10 times it would have passed on, it doesn't.",
        ],
        [
          "A vaccine, before it starts",
          `${same} Here 4 in 10 people can't catch it.`,
          "They are out of its way, and they stand in its way too. That is herd immunity.",
        ],
        [
          "All four together",
          "Each alone left every sick person infecting more than one other. Together they leave fewer than one.",
          "So the germ dies out while nearly everyone is still well.",
        ],
        [
          "Fewer meetings, but only until day 25",
          "Then people meet as before, and it comes back, since most of them can still catch it.",
          `The peak is lower and later, which is easier on hospitals. The total is ${everOf(lifted)}, nearly as before.`,
        ],
      ];
    }
    case "chance": {
      const off = (uneven: boolean): number =>
        SEEDS.filter((seed) => everOf(crowdOf(seed, uneven)) >= TOOK_OFF)
          .length;
      const u = unevenRun();
      const fifth = topFifth(u);
      const none = passedOn(u).filter(
        (n, i) => n === 0 && u.caught[i]! < Infinity,
      ).length;
      return [
        [
          "The same start, twelve times",
          "Every crowd has the same germ and one sick person. Only luck differs.",
          `In ${SEEDS.length - off(false)} of the ${SEEDS.length} it died out by itself. In the rest it reached most people.`,
        ],
        [
          "When a few infect many",
          "The same average, shared out unevenly: at each meeting, one person in five is 16 times as likely to pass it on.",
          `Now it dies out in ${SEEDS.length - off(true)} of the ${SEEDS.length}. Where it takes hold, it is as large as before.`,
        ],
        [
          "Many infect no one, and a few infect many",
          `One bar for each person who caught it, as tall as how many they infected. Below, ${none} of ${everOf(u)} infected no one.`,
          `There the top fifth did ${Math.round(100 * fifth)} in every 100 of the infecting. It is often chance: where a person was, and when.`,
        ],
        [
          "SARS spread this way",
          "In Singapore in 2003, by who caught it from whom, most people with SARS would infect hardly anyone.",
          "In the study's models, isolating some of the sick fully did more than everyone infecting a little less.",
        ],
      ];
    }
    case "equations":
      return [
        [
          "Three boxes",
          "Put everyone in a box: S can still catch it, I is sick with it, R is past it. People move to the right.",
          "This is the SIR model, from 1927.",
        ],
        [
          "How fast people move, as equations",
          "More people catch it when there are more sick, and when there are more left to catch it.",
          "The left side of each is how fast that box changes.",
        ],
        [
          "The equations beside the crowd",
          "The smooth line is worked out from the equations, the other counted from the crowd.",
          "The equations give the average, in parts of people. One crowd is rougher, and comes early or late by luck.",
        ],
        [
          "Where it turns",
          `The most are sick when S has fallen to N divided by R0: ${CROWD} ÷ ${R0} = ${CROWD / R0} people.`,
          `In the crowd, ${countAt(run, peak.day).well} could still catch it on its peak day.`,
        ],
        [
          "What the model leaves out",
          "It is a place to start from, not a forecast.",
          "Each thing it leaves out can change how high and how long an epidemic is.",
        ],
      ];
    default:
      return [
        [
          "A real one: flu in a school",
          `In January 1978, flu came to a boarding school for boys in England. There were ${BOYS} of them.`,
          "Each dot is how many were in bed that day.",
        ],
        [
          "The model beside it",
          "The line is the SIR model, with the two rates and the start that come nearest to the dots.",
          `It goes up, turns and comes down with them. Its R0 is ${fixed(SCHOOL.beta / SCHOOL.gamma)}.`,
        ],
        [
          "Where the model misses",
          `The model has ${schoolTotal()} boys catching it. In fact ${FELL_ILL} fell ill. It also falls too slowly at the end.`,
          "Boys in bed weren't all who could pass it on, and some may have been immune already.",
        ],
      ];
  }
}
/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.05, k + 0.35));
const from = (step: number, k: number): number => ramp(step, k - 0.35, k);
const written = (shows: EpidemicView, step: number): Element[] =>
  saidOf(shows).flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");

// ----- People ---------------------------------------------------------------------------------------------

const ACROSS = 20;
const SEATS: readonly Vec[] = (() => {
  const all = Array.from({ length: CROWD }, (_, k): Vec => [
    -7.2 + (k % ACROSS) * 0.34 + 0.06 * (hashed(k, 91) - 0.5),
    2.42 - Math.floor(k / ACROSS) * 0.342 + 0.06 * (hashed(k, 92) - 0.5),
  ]);
  const order = all
    .map((_, k) => k)
    .toSorted((a, b) => hashed(a, 93) - hashed(b, 93));
  // The first to be sick stands in the middle.
  const middle = order.indexOf(7 * ACROSS + 9);
  [order[0], order[middle]] = [order[middle]!, order[0]!];
  return order.map((k) => all[k]!);
})();
/** Where each person stands. */
export const seatOf = (i: number): Vec => SEATS[i]!;
/** A person, as HerdImmunity draws one, with fewer points. */
const person = ([x, y]: Vec, s: number): Vec[][] => [
  oval([x, y + 0.1 * s], 0.1 * s, 0.1 * s, 10),
  [
    ...oval([x, y - 0.17 * s], 0.16 * s, 0.15 * s, 16).filter(
      ([, b]) => b >= y - 0.172 * s,
    ),
  ].toSorted((a, b) => b[0] - a[0]),
];
const people = (at: readonly Vec[], s: number, fill: string, key: string) =>
  soft(
    at.flatMap((p) => person(p, s)),
    fill,
    { key },
  );
/** The crowd on a day, by how each one is. */
const crowd = (run: Run, day: number, clear = 1): Element =>
  group(
    { key: "people", ...(clear < 1 ? { opacity: clear } : {}) },
    STATES.flatMap((state) => {
      const who = SEATS.filter((_, i) => stateAt(run, i, day) === state);
      return who.length === 0 ? [] : [people(who, 0.82, HUE[state], state)];
    }),
  );
/** Who it has just come from and to. */
const passing = (run: Run, day: number): Element[] => {
  const new0 = run.order.filter(
    (i) =>
      run.by[i]! >= 0 && run.caught[i]! <= day && run.caught[i]! > day - 0.5,
  );
  return new0.length === 0
    ? []
    : [
        lines(
          new0.map((i) => [seatOf(run.by[i]!), seatOf(i)]),
          0.022,
          { key: "passing", stroke: HUE.sick, opacity: 0.6 },
        ),
      ];
};

// ----- Charts ---------------------------------------------------------------------------------------------

export interface Panel {
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
  readonly days: number;
  readonly most: number;
}
export const onPanel = (p: Panel, day: number, n: number): Vec => [
  lerp(p.x[0], p.x[1], day / p.days),
  lerp(p.y[0], p.y[1], n / p.most),
];
const counted = new Map<Run, readonly Vec[]>();
const PER_DAY = 4;
/** How many are sick, four times a day and at the peak. */
const sickness = (run: Run): readonly Vec[] => {
  const n =
    counted.get(run) ??
    [
      ...Array.from(
        { length: Math.ceil(endOf(run)) * PER_DAY + 1 },
        (_, k) => k / PER_DAY,
      ),
      peakOf(run).day,
    ]
      .toSorted((a, b) => a - b)
      .map((d): Vec => [d, countAt(run, d).sick]);
  counted.set(run, n);
  return n;
};
/** The line of how many are sick, as far as a day. */
export function sickLine(p: Panel, run: Run, until: number): Vec[] {
  const day = Math.min(until, p.days);
  const all = sickness(run).flatMap(([d, n]) =>
    d < day ? [onPanel(p, d, n)] : [],
  );
  const ended = endOf(run);
  return [
    ...all,
    ...(day > ended ? [onPanel(p, ended, 0)] : []),
    onPanel(p, day, countAt(run, day).sick),
  ];
}
const axes = (
  p: Panel,
  across: readonly number[],
  up: readonly number[],
  under = "day",
): Element[] => [
  lines(
    [
      [
        [p.x[0], p.y[1] + 0.1],
        [p.x[0], p.y[0]],
        [p.x[1], p.y[0]],
      ],
      ...up.map((n): Vec[] => [
        [p.x[0] - 0.08, onPanel(p, 0, n)[1]],
        [p.x[0], onPanel(p, 0, n)[1]],
      ]),
      ...across.map((d): Vec[] => [
        [onPanel(p, d, 0)[0], p.y[0]],
        [onPanel(p, d, 0)[0], p.y[0] - 0.08],
      ]),
    ],
    0.025,
    { key: "axes" },
  ),
  ...up.map((n) =>
    word(
      `up${n}`,
      `${n}`,
      [p.x[0] - 0.15, onPanel(p, 0, n)[1] - 0.09],
      SMALL,
      "right",
    ),
  ),
  ...across.map((d) =>
    word(`on${d}`, `${d}`, [onPanel(p, d, 0)[0], p.y[0] - 0.35], SMALL),
  ),
  word("under", under, [p.x[1], p.y[0] - 0.68], SMALL, "right"),
];
/** Short dashes from one place to another. */
const dashed = (a: Vec, b: Vec): Vec[][] => {
  const n = Math.max(
    1,
    Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.16),
  );
  const at = (t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  return Array.from({ length: n }, (_, i) => [at(i / n), at((i + 0.55) / n)]);
};
const bar = (x0: number, x1: number, y: number, tall = 0.26): Vec[] =>
  box(x0, y - tall / 2, Math.max(x1, x0 + 0.02), y + tall / 2);

const NAMES: Readonly<Record<State, string>> = {
  well: "well",
  sick: "sick",
  past: "past it",
  vaccinated: "vaccinated",
};
/** Who is who, and how many of each there are, under the crowd. */
const key = (run: Run, day: number): Element[] => {
  const n = countAt(run, day);
  const some = (["well", "sick", "past", "vaccinated"] as const).filter(
    (s) => s !== "vaccinated" || n.vaccinated > 0,
  );
  const at = (i: number): Vec => [-7.2 + 1.72 * i, -2.78];
  return [
    group(
      { key: "keyPeople" },
      some.map((s, i) => people([at(i)], 0.95, HUE[s], `${s}Key`)),
    ),
    ...some.map((s, i) =>
      word(
        `${s}Is`,
        `${n[s]} ${NAMES[s]}`,
        [at(i)[0] + 0.24, -2.9],
        SMALL,
        "left",
      ),
    ),
  ];
};

// ----- "crowd" --------------------------------------------------------------------------------------------

export const SICK_PANEL: Panel = {
  x: [1.2, 7.3],
  y: [-0.8, 2.15],
  days: 50,
  most: 100,
};
const crowdView = (step: number): Element[] => {
  const run = runOf(MAIN);
  const day = dayAt(run, step);
  const p = SICK_PANEL;
  const why = only(step, 3, LAST.crowd);
  const shares = (why > 0 ? [1, peakOf(run).day] : []).map(
    (d, i) =>
      [
        i === 0 ? "thenIs" : "nowIs",
        `day ${Math.round(d)}`,
        couldCatch(run, d),
      ] as const,
  );
  const [x0, x1] = [2.2, 7.3];
  return [
    ...passing(run, day),
    crowd(run, day),
    ...axes(p, [0, 10, 20, 30, 40, 50], [0, 50, 100]),
    word("atOnceIs", "sick at once", [p.x[0], p.y[1] + 0.25], SMALL, "left"),
    lines([sickLine(p, run, day)], 0.06, { key: "sickLine", stroke: HUE.sick }),
    dots([[...onPanel(p, day, countAt(run, day).sick), 0.09]], HUE.sick, {
      key: "today",
    }),
    ...key(run, day),
    ...shown("metBars", why, () => [
      facets(
        shares.map(([, , s], i) => bar(x0, lerp(x0, x1, s), -2.28 - 0.42 * i)),
        HUE.well,
        { key: "stillCan" },
      ),
      facets(
        shares.map(([, , s], i) => bar(lerp(x0, x1, s), x1, -2.28 - 0.42 * i)),
        HUE.past,
        { key: "noLonger" },
      ),
      ...shares.map(([k, s], i) =>
        word(k, s, [x0 - 0.12, -2.37 - 0.42 * i], SMALL, "right"),
      ),
      ...shares.map(([k, , s], i) =>
        word(
          `${k}Share`,
          `${Math.round(100 * s)} in 100`,
          [x0 + 0.1, -2.37 - 0.42 * i],
          SMALL,
          "left",
          "#2f2a26",
        ),
      ),
      word(
        "metIs",
        "met by the sick, and able to catch it:",
        [x0, -2.02],
        SMALL,
        "left",
      ),
    ]),
    note(
      "crowdNote",
      `A made-up germ in a made-up crowd, counted as it runs. People are sick for ${SICK} days on average.`,
    ),
  ];
};

// ----- "tree" ---------------------------------------------------------------------------------------------

interface Branch {
  readonly who: number;
  readonly at: Vec;
  /** Its place among the first to catch it, or -1. */
  readonly early: number;
}
/** The first ten and everyone they gave it to, by the day across. */
export function treeOf(run: Run): readonly Branch[] {
  const first = run.order.slice(0, EARLY);
  const whom = (i: number): readonly number[] =>
    first.includes(i) ? run.order.filter((j) => run.by[j] === i) : [];
  const tips: number[] = [];
  const count = (i: number): void => {
    const next = whom(i);
    if (next.length === 0) {
      tips.push(i);
    }
    next.forEach(count);
  };
  count(first[0]!);
  const [x0, x1, y0, y1, days] = [-7.0, 7.1, -2.15, 2.5, 18];
  const out: Branch[] = [];
  const place = (i: number): number => {
    const next = whom(i);
    const y =
      next.length === 0
        ? lerp(y1, y0, tips.indexOf(i) / (tips.length - 1))
        : next.map(place).reduce((a, b) => a + b, 0) / next.length;
    out.push({
      who: i,
      at: [lerp(x0, x1, run.caught[i]! / days), y],
      early: first.indexOf(i),
    });
    return y;
  };
  place(first[0]!);
  return out;
}
/** How large the first ten are drawn. */
const DISC = 0.17;
/** The line from who gave it to who caught it, from edge to edge. */
const branch = (up: Vec, { at, early }: Branch): Vec[] => {
  const end: Vec = [at[0] - (early < 0 ? 0 : DISC), at[1]];
  const bend: Vec = [Math.min(up[0] + 0.16, end[0] - 0.01), at[1]];
  const long = Math.hypot(bend[0] - up[0], bend[1] - up[1]);
  return long <= DISC
    ? [[up[0] + DISC, up[1]], end]
    : [
        [
          up[0] + (DISC * (bend[0] - up[0])) / long,
          up[1] + (DISC * (bend[1] - up[1])) / long,
        ],
        bend,
        end,
      ];
};
const REAL_AT = { x0: -3.2, x1: 7.2, most: 20, y: 2.05, apart: 0.72 } as const;
const realX = (r: number): number =>
  lerp(REAL_AT.x0, REAL_AT.x1, r / REAL_AT.most);
const WHY = [
  [
    "Where",
    "How many people someone meets differs between a village, a city and a school.",
  ],
  [
    "When",
    "12 to 18 for measles is from before 1980. A later review found under 4 to over 200.",
  ],
  [
    "How",
    "Two models given the same numbers can differ. For one school's flu they said 3.9 and 8.1.",
  ],
] as const;
const tree = (step: number): Element[] => {
  const run = runOf(MAIN);
  const all = treeOf(run);
  const n = passedOn(run);
  const where = new Map(all.map((b) => [b.who, b.at]));
  const early = all.filter((b) => b.early >= 0);
  const late = all.filter((b) => b.early < 0);
  const real = Math.min(from(step, 3), only(step, 3, LAST.tree));
  const spans = SPANS.map(([a, b]) => rOver(run, a, b));
  const [bx, by, tall] = [-4.6, -1.9, 1.35];
  return [
    ...shown("whoFromWhom", 1 - ramp(step, 1.05, 1.4), () => [
      lines(
        all.flatMap((b) => {
          const up = where.get(run.by[b.who]!);
          return up === undefined ? [] : [branch(up, b)];
        }),
        0.03,
        { key: "branches" },
      ),
      people(
        late.map((b) => b.at),
        0.58,
        HUE.sick,
        "caughtFromThem",
      ),
      dots(
        early.map((b) => [...b.at, DISC] as const),
        HUE.sick,
        { key: "firstTen" },
      ),
      ...early.map((b) =>
        word(
          `no${b.early}`,
          `${b.early + 1}`,
          [b.at[0], b.at[1] - 0.085],
          0.24,
          "center",
          "#ffffff",
        ),
      ),
      lines(
        [
          [
            [-7.0, -2.5],
            [7.1, -2.5],
          ],
        ],
        0.025,
        { key: "dayLine" },
      ),
      ...[0, 5, 10, 15].map((d) =>
        word(
          `day${d}`,
          d === 0 ? "day 0" : `${d}`,
          [lerp(-7.0, 7.1, d / 18), -2.85],
          SMALL,
        ),
      ),
      ...shown("handedOn", from(step, 1), () => {
        const top = early.toSorted((a, b) => a.early - b.early);
        return [
          word(
            "gaveIs",
            "how many each infected",
            [4.15, -0.35],
            SMALL,
            "left",
          ),
          ...top.map((b, i) =>
            word(
              `gave${i}`,
              `${i + 1}: ${n[b.who]!}`,
              [4.15 + 1.5 * Math.floor(i / 5), -0.75 - 0.33 * (i % 5)],
              SMALL,
              "left",
            ),
          ),
        ];
      }),
    ]),
    ...shown(
      "rFalls",
      Math.min(from(step, 2), only(step, 2, LAST.tree)),
      () => [
        facets(
          spans.map(({ r }, i) =>
            box(bx + 1.75 * i, by, bx + 1.75 * i + 1.1, by + tall * r),
          ),
          HUE.sick,
          { key: "rBars" },
        ),
        lines(
          [
            [
              [bx - 0.3, by],
              [bx + 10.2, by],
            ],
          ],
          0.025,
          { key: "rBase" },
        ),
        lines(dashed([bx - 0.3, by + tall], [bx + 10.2, by + tall]), 0.035, {
          key: "one",
        }),
        word("oneIs", "1", [bx - 0.45, by + tall - 0.09], 0.28, "right"),
        word(
          "rIs",
          "how many each one went on to infect, on average",
          [bx - 0.3, 2.3],
          0.28,
          "left",
        ),
        ...spans.flatMap(({ r, people: who }, i) => [
          word(
            `r${i}`,
            fixed(r),
            [bx + 1.75 * i + 0.55, by + 0.14],
            0.32,
            "center",
            "#ffffff",
          ),
          word(
            `span${i}`,
            i === SPANS.length - 1
              ? `after ${SPANS[i]![0]}`
              : `day ${SPANS[i]![0]} to ${SPANS[i]![1]}`,
            [bx + 1.75 * i + 0.55, by - 0.36],
            SMALL,
          ),
          word(
            `who${i}`,
            `${who} people`,
            [bx + 1.75 * i + 0.55, by - 0.72],
            SMALL,
          ),
        ]),
      ],
    ),
    ...shown("publishedR0", real, () => [
      facets(
        REAL.map(({ low, high }, i) =>
          bar(realX(low), realX(high), REAL_AT.y - REAL_AT.apart * i, 0.3),
        ),
        HUE.sick,
        { key: "ranges" },
      ),
      facets(
        REAL.flatMap(({ mid }, i) => {
          const y = REAL_AT.y - REAL_AT.apart * i;
          return mid === undefined
            ? []
            : [box(realX(mid) - 0.022, y - 0.15, realX(mid) + 0.022, y + 0.15)];
        }),
        "#ffffff",
        { key: "middles" },
      ),
      ...REAL.flatMap(({ key: k, name, said, high }, i) => {
        const y = REAL_AT.y - REAL_AT.apart * i - 0.1;
        return [
          word(k, name, [REAL_AT.x0 - 0.2, y], 0.28, "right"),
          word(`${k}Is`, said, [realX(high) + 0.15, y], 0.28, "left"),
        ];
      }),
      lines(
        [
          [
            [realX(0), -1.55],
            [realX(20), -1.55],
          ],
          ...[0, 5, 10, 15, 20].map((r): Vec[] => [
            [realX(r), -1.55],
            [realX(r), -1.63],
          ]),
        ],
        0.025,
        { key: "realBase" },
      ),
      ...[0, 5, 10, 15, 20].map((r) =>
        word(`at${r}`, `${r}`, [realX(r), -1.92], SMALL),
      ),
      word(
        "fluNote",
        "For flu it is R, which is lower than R0, since some people were already immune.",
        [-7.45, -2.5],
        SMALL,
        "left",
      ),
    ]),
    ...shown("whyWide", from(step, 4), () => [
      facets(
        WHY.map((_, i) => box(-7.3, 0.95 - 1.45 * i, 7.3, 2.05 - 1.45 * i)),
        HUE.well,
        { key: "reasons" },
      ),
      ...WHY.flatMap(([a, b], i) => [
        word(`why${a}`, a, [-7.0, 1.4 - 1.45 * i], 0.34, "left", "#2f2a26"),
        word(`why${a}Is`, b, [-5.6, 1.41 - 1.45 * i], 0.28, "left", "#2f2a26"),
      ]),
    ]),
    ...(step < 2.7
      ? [note("treeNote", "Counted from the same run as the crowd.")]
      : [
          note(
            "realNote",
            "Published estimates, each for its own places and times. None is a forecast.",
          ),
        ]),
  ];
};

// ----- "changes" ------------------------------------------------------------------------------------------

export const CHANGE_PANEL: Panel = {
  x: [1.2, 7.3],
  y: [0.1, 2.2],
  days: 80,
  most: 90,
};
/** The step of "changes" drawn: its own, until halfway to the next. */
const nearest = (step: number): number => Math.round(step);
const changes = (step: number, time: number): Element[] => {
  const p = CHANGE_PANEL;
  const k = nearest(step);
  // Halfway between two steps the one crowd gives way to the other.
  const clear = 1 - 0.9 * ramp(Math.abs(step - k), 0.1, 0.5);
  const [before, now] = [changed(0), changed(k)];
  const day = (p.days * time) / 100;
  const so = (run: Run, i: number): string =>
    `${[peakOf(run).n, everOf(run)][i]!}`;
  const wide = (n: number, most: number): number => (4.0 * n) / most;
  const bars = [
    ["peaks", "most sick at once", -1.28],
    ["totals", "caught it in all", -2.32],
  ] as const;
  const value = (run: Run, i: number): number =>
    i === 0 ? peakOf(run).n : everOf(run);
  const most = [90, CROWD] as const;
  return [
    ...passing(now, day),
    crowd(now, day, clear),
    ...key(now, day),
    ...axes(p, [0, 20, 40, 60, 80], [0, 40, 80]),
    word("atOnceIs", "sick at once", [p.x[0], p.y[1] + 0.25], SMALL, "left"),
    ...(k === 0
      ? []
      : [
          lines([sickLine(p, before, p.days)], 0.05, {
            key: "beforeLine",
            stroke: HUE.before,
          }),
        ]),
    ...(k === 6
      ? [
          lines(dashed(onPanel(p, 25, 0), onPanel(p, 25, 88)), 0.03, {
            key: "lifted",
          }),
          word("liftedIs", "day 25", onPanel(p, 26, 82), SMALL, "left"),
        ]
      : []),
    lines([sickLine(p, now, day)], 0.06, { key: "sickLine", stroke: HUE.sick }),
    dots([[...onPanel(p, day, countAt(now, day).sick), 0.09]], HUE.sick, {
      key: "today",
    }),
    group(
      { key: "compared" },
      bars.flatMap(([b, , y], i) => [
        ...(k === 0
          ? []
          : [
              facets(
                [bar(1.3, 1.3 + wide(value(before, i), most[i]!), y)],
                HUE.before,
                { key: `${b}Before` },
              ),
            ]),
        facets(
          [bar(1.3, 1.3 + wide(value(now, i), most[i]!), y - 0.3)],
          HUE.sick,
          { key: `${b}Now` },
        ),
      ]),
    ),
    ...bars.flatMap(([b, said, y], i) => [
      word(`${b}Is`, said, [1.3, y + 0.24], SMALL, "left"),
      ...(k === 0
        ? []
        : [
            word(
              `${b}Was`,
              `${so(before, i)} before`,
              [1.42 + wide(value(before, i), most[i]!), y - 0.09],
              SMALL,
              "left",
            ),
          ]),
      word(
        `${b}Is2`,
        so(now, i),
        [1.42 + wide(value(now, i), most[i]!), y - 0.39],
        SMALL,
        "left",
      ),
    ]),
    note(
      "changesNote",
      k === 6
        ? "In 1918, US cities that acted early had peaks about half as high. Their totals differed less, and less surely."
        : k === 4
          ? "How large each change is was made up, and this vaccine works perfectly, which real ones don't. Real ones vary."
          : "How large each change is was made up: each takes what one sick person infects from 2.5 to about 1.5. Real ones vary.",
    ),
  ];
};

// ----- "chance" -------------------------------------------------------------------------------------------

export const crowdOf = (seed: number, uneven: boolean): Run =>
  runOf(uneven ? { seed, uneven } : { seed });
/** The crowd of "a few infect many", and how much its top fifth did. */
export const unevenRun = (): Run => crowdOf(MAIN.seed, true);
export function topFifth(run: Run): number {
  const n = passedOn(run);
  const each = run.order.map((i) => n[i]!).toSorted((a, b) => b - a);
  const sum = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0);
  return sum(each.slice(0, Math.round(each.length / 5))) / sum(each);
}
/** Twelve small charts, four across. */
export const smallPanel = (i: number): Panel => ({
  x: [-7.3 + 3.75 * (i % 4), -4.0 + 3.75 * (i % 4)],
  y: [1.35 - 1.72 * Math.floor(i / 4), 2.45 - 1.72 * Math.floor(i / 4)],
  days: 90,
  most: 100,
});
const twelve = (uneven: boolean, time: number): Element[] => {
  const all = SEEDS.map((seed) => crowdOf(seed, uneven));
  const upTo = (p: Panel): number => (p.days * time) / 100;
  const reached = (run: Run, day: number): number =>
    run.order.filter((i) => run.caught[i]! <= day).length;
  return [
    facets(
      all.map((_, i) => {
        const p = smallPanel(i);
        return box(p.x[0], p.y[0], p.x[1], p.y[1]);
      }),
      HUE.well,
      { key: "plots", opacity: 0.28 },
    ),
    facets(
      all.map((run, i) => {
        const p = smallPanel(i);
        const line = sickLine(p, run, upTo(p));
        return [
          [p.x[0], p.y[0]] as Vec,
          ...line,
          [line.at(-1)![0], p.y[0]] as Vec,
        ];
      }),
      HUE.sick,
      { key: "sickAreas" },
    ),
    ...all.map((run, i) => {
      const p = smallPanel(i);
      const n = reached(run, upTo(p));
      return word(
        `reached${i}`,
        n === 1 ? "1 caught it" : `${n} caught it`,
        [p.x[0], p.y[0] - 0.33],
        SMALL,
        "left",
      );
    }),
  ];
};
const SORTED = { x0: -7.2, x1: 7.2, each: 0.105 } as const;
const sortedBars = (run: Run, y: number, fill: string, k: string): Element => {
  const n = passedOn(run);
  const all = run.order.map((i) => n[i]!).toSorted((a, b) => b - a);
  const w = (SORTED.x1 - SORTED.x0) / CROWD;
  return facets(
    all.map((m, i) =>
      box(
        SORTED.x0 + w * i,
        y,
        SORTED.x0 + w * (i + 0.72),
        y + Math.max(0.018, SORTED.each * m),
      ),
    ),
    fill,
    { key: k },
  );
};
const chance = (step: number, time: number): Element[] => {
  const [even, uneven] = [runOf(MAIN), unevenRun()];
  const per = passedOn(even);
  const zero = even.order.filter((i) => per[i] === 0).length;
  return [
    ...shown("twelve", only(step, 0, LAST.chance), () => twelve(false, time)),
    ...shown("twelveUneven", only(step, 1, LAST.chance), () =>
      twelve(true, time),
    ),
    ...shown("whoInfected", only(step, 2, LAST.chance), () => [
      sortedBars(even, 0.75, HUE.before, "evenBars"),
      word(
        "evenIs",
        `All alike, and still uneven by luck: ${zero} of ${everOf(even)} infected no one.`,
        [-3.2, 1.9],
        0.28,
        "left",
      ),
      sortedBars(uneven, -2.55, HUE.sick, "unevenBars"),
      word(
        "unevenIs",
        "One in five is far more likely to pass it on.",
        [-3.2, -0.9],
        0.28,
        "left",
      ),
    ]),
    ...shown("sars", only(step, 3, LAST.chance), () => {
      const at = (i: number): Vec => [
        -6.95 + 0.73 * Math.floor(i / 5),
        1.5 - 0.82 * (i % 5),
      ];
      const ids = Array.from({ length: 100 }, (_, i) => i);
      const low = SARS.under1;
      const mid = 100 - SARS.over8;
      return [
        people(ids.slice(0, low).map(at), 1.6, HUE.before, "sarsFew"),
        people(ids.slice(low, mid).map(at), 1.6, HUE.vaccinated, "sarsSome"),
        people(ids.slice(mid).map(at), 1.6, HUE.sick, "sarsMany"),
        word(
          "sarsFewIs",
          `${low} of 100: fewer than one`,
          [-7.2, 2.2],
          0.28,
          "left",
        ),
        word("sarsSomeIs", `${mid - low}: one to 8`, [4.4, 2.2], 0.28),
        word(
          "sarsManyIs",
          `${SARS.over8}: more than 8`,
          [7.2, -2.5],
          0.28,
          "right",
        ),
      ];
    }),
    note(
      "chanceNote",
      step < 1.7
        ? "These are the first 12 runs, not picked ones. Each chart is 90 days."
        : step < 2.7
          ? "The upper row is the crowd of the first view. The lower is the same crowd, made uneven."
          : "An estimate from who caught it from whom (Lloyd-Smith and others 2005). One outbreak, and not every germ is so uneven.",
    ),
  ];
};

// ----- "equations" ----------------------------------------------------------------------------------------

const BOXES = [
  ["S", "can still catch it", HUE.well, -5.2],
  ["I", "sick with it", HUE.sick, 0],
  ["R", "past it", HUE.past, 5.2],
] as const;
export const MODEL_PANEL: Panel = {
  x: [-6.4, 1.6],
  y: [-2.1, 2.15],
  days: 50,
  most: 100,
};
let solved: readonly Three[] | undefined;
/** The equations from one sick person, ten times a day. */
export const modelRun = (): readonly Three[] =>
  (solved ??= solve([CROWD - 1, 1, 0], RATES, MODEL_PANEL.days));
const LEFT_OUT = [
  "Everyone meets everyone. Real people have families, classes and towns.",
  "Everyone is alike: in age, in health, in how much they pass on.",
  "You can pass it on at once. Many germs need days before you can.",
  "Nobody changes what they do when they see others getting sick.",
  "Nobody is born, dies, comes or goes, or catches it a second time.",
] as const;
const boxArrow = (x0: number, x1: number, y: number): Vec[] => [
  [x0, y - 0.05],
  [x1 - 0.28, y - 0.05],
  [x1 - 0.28, y - 0.17],
  [x1, y],
  [x1 - 0.28, y + 0.17],
  [x1 - 0.28, y + 0.05],
  [x0, y + 0.05],
];
const equations = (step: number): Element[] => {
  const run = runOf(MAIN);
  const p = MODEL_PANEL;
  const curve = modelRun().map((v, k) => onPanel(p, k / 10, v[1]));
  const half = CROWD / R0;
  const turn = modelRun().findIndex((v) => v[0] <= half) / 10;
  const top = modelRun()[Math.round(turn * 10)]![1];
  const beside = Math.min(from(step, 2), 1 - ramp(step, 3.05, 3.35));
  return [
    ...shown("boxes", 1 - ramp(step, 1.05, 1.4), () => [
      facets(
        BOXES.map(([, , , x]) => box(x - 1.45, 1.05, x + 1.45, 2.45)),
        HUE.before,
        { key: "boxBack", opacity: 0.25 },
      ),
      ...BOXES.flatMap(([s, said, fill, x]) => [
        people([[x - 0.75, 1.82]], 2.4, fill, `box${s}`),
        word(`boxName${s}`, s, [x + 0.45, 1.55], 0.6),
        word(`boxSaid${s}`, said, [x, 0.66], 0.28),
      ]),
      facets([boxArrow(-3.5, -1.7, 1.75), boxArrow(1.7, 3.5, 1.75)], AXIS, {
        key: "moves",
      }),
      word("catches", "catch it", [-2.6, 2.08], 0.28),
      word("recovers", "get over it", [2.6, 2.08], 0.28),
    ]),
    ...shown("inWords", only(step, 0, LAST.equations), () => [
      word(
        "ruleOne",
        "Each sick person passes it on so many times a day, less as fewer are left who can catch it.",
        [0, -0.6],
        0.28,
      ),
      word(
        "ruleTwo",
        `Each day one in ${SICK} of the sick get over it. Nobody goes back a box.`,
        [0, -1.15],
        0.28,
      ),
    ]),
    ...shown("asEquations", only(step, 1, LAST.equations), () => [
      math("\\frac{dS}{dt} = -\\beta \\frac{S I}{N}", {
        key: "sRule",
        at: [-5.2, -0.45],
        size: 0.42,
        align: "center",
        valign: "middle",
        fill: AXIS,
      }),
      math("\\frac{dI}{dt} = \\beta \\frac{S I}{N} - \\gamma I", {
        key: "iRule",
        at: [0, -0.45],
        size: 0.42,
        align: "center",
        valign: "middle",
        fill: AXIS,
      }),
      math("\\frac{dR}{dt} = \\gamma I", {
        key: "rRule",
        at: [5.2, -0.45],
        size: 0.42,
        align: "center",
        valign: "middle",
        fill: AXIS,
      }),
      word(
        "betaIs",
        `β: how many a sick person would infect in a day if all could catch it, here ${RATES.beta}`,
        [-5.9, -1.6],
        0.28,
        "left",
      ),
      word(
        "gammaIs",
        `γ: the share of the sick who get over it in a day, here ${RATES.gamma}`,
        [-5.9, -2.03],
        0.28,
        "left",
      ),
      word(
        "r0Is",
        `N: everyone, ${CROWD}. R0 is β divided by γ: ${RATES.beta} ÷ ${RATES.gamma} = ${R0}`,
        [-5.9, -2.46],
        0.28,
        "left",
      ),
    ]),
    ...shown("besideCrowd", beside, () => [
      ...axes(p, [0, 10, 20, 30, 40, 50], [0, 50, 100]),
      word("atOnceIs", "sick at once", [p.x[0], p.y[1] + 0.22], SMALL, "left"),
      lines([sickLine(p, run, p.days)], 0.045, {
        key: "sickLine",
        stroke: HUE.sick,
      }),
      lines([curve], 0.06, { key: "modelLine", stroke: HUE.model }),
      facets([bar(2.4, 2.9, 1.9, 0.16)], HUE.sick, { key: "crowdKey" }),
      word("crowdIs", "the crowd, counted", [3.05, 1.81], 0.28, "left"),
      facets([bar(2.4, 2.9, 1.45, 0.16)], HUE.model, { key: "modelKey" }),
      word("modelIs", "the equations", [3.05, 1.36], 0.28, "left"),
      word("modelAll", "caught it in all", [2.4, 0.5], 0.28, "left"),
      word("crowdAll", `the crowd: ${everOf(run)}`, [2.4, 0.08], 0.28, "left"),
      word(
        "equationsAll",
        `the equations: ${Math.round(CROWD - modelRun().at(-1)![0])}`,
        [2.4, -0.32],
        0.28,
        "left",
      ),
    ]),
    ...shown(
      "atTheTop",
      Math.min(from(step, 3), only(step, 3, LAST.equations)),
      () => [
        lines(dashed(onPanel(p, turn, 0), onPanel(p, turn, top)), 0.035, {
          key: "turnLine",
        }),
        dots([[...onPanel(p, turn, top), 0.1]], HUE.model, { key: "turnDot" }),
        math("S = \\frac{N}{R_0}", {
          key: "turnRule",
          at: [4.4, -1.35],
          size: 0.46,
          align: "center",
          valign: "middle",
          fill: AXIS,
        }),
      ],
    ),
    ...shown("leftOut", from(step, 4), () => [
      facets(
        LEFT_OUT.map((_, i) =>
          box(-7.3, 1.55 - 0.95 * i, 7.3, 2.25 - 0.95 * i),
        ),
        HUE.well,
        { key: "missing" },
      ),
      ...LEFT_OUT.map((s, i) =>
        word(`out${i}`, s, [-7.0, 1.81 - 0.95 * i], 0.28, "left", "#2f2a26"),
      ),
    ]),
    note(
      "equationsNote",
      "SIR is from Kermack and McKendrick, 1927. The crowd follows the same rules, one whole person at a time.",
    ),
  ];
};

// ----- "school" -------------------------------------------------------------------------------------------

export const SCHOOL_PANEL: Panel = {
  x: [-6.4, 2.6],
  y: [-2.1, 2.15],
  days: 13,
  most: 320,
};
let fitted: readonly Three[] | undefined;
/** The model of the school, a hundred days of it. */
export const schoolRun = (): readonly Three[] =>
  (fitted ??= solve(SCHOOL_START, SCHOOL, 60, 20));
export const schoolTotal = (): number =>
  Math.round(BOYS - schoolRun().at(-1)![0]);
const school = (step: number): Element[] => {
  const p = SCHOOL_PANEL;
  const upTo = clamp(step) * p.days;
  const curve = schoolRun().flatMap((v, k) =>
    k / 20 <= upTo ? [onPanel(p, k / 20, v[1])] : [],
  );
  const named13 = [
    [0, "Jan 22"],
    [5, "Jan 27"],
    [10, "Feb 1"],
  ] as const;
  const totals = [
    ["fellIll", "fell ill", FELL_ILL, HUE.sick],
    ["modelSays", "the model says", schoolTotal(), HUE.model],
  ] as const;
  const high = (n: number): number => lerp(-2.1, 1.7, n / BOYS);
  return [
    lines(
      [
        [
          [p.x[0], p.y[1] + 0.1],
          [p.x[0], p.y[0]],
          [p.x[1], p.y[0]],
        ],
        ...[0, 100, 200, 300].map((n): Vec[] => [
          [p.x[0] - 0.08, onPanel(p, 0, n)[1]],
          [p.x[0], onPanel(p, 0, n)[1]],
        ]),
        ...named13.map(([d]): Vec[] => [
          [onPanel(p, d, 0)[0], p.y[0]],
          [onPanel(p, d, 0)[0], p.y[0] - 0.08],
        ]),
      ],
      0.025,
      { key: "axes" },
    ),
    ...[0, 100, 200, 300].map((n) =>
      word(
        `up${n}`,
        `${n}`,
        [p.x[0] - 0.15, onPanel(p, 0, n)[1] - 0.09],
        SMALL,
        "right",
      ),
    ),
    ...named13.map(([d, s]) =>
      word(`on${d}`, s, [onPanel(p, d, 0)[0], p.y[0] - 0.38], SMALL),
    ),
    word("bedIs", "boys in bed", [p.x[0], p.y[1] + 0.25], SMALL, "left"),
    ...(curve.length > 1
      ? [lines([curve], 0.06, { key: "modelLine", stroke: HUE.model })]
      : []),
    dots(
      IN_BED.map((n, d) => [...onPanel(p, d, n), 0.1] as const),
      HUE.sick,
      { key: "schoolSick" },
    ),
    ...shown("totals", from(step, 2), () => [
      ...totals.flatMap(([k, said, n, fill], i) => [
        facets([box(3.7 + 1.95 * i, -2.1, 4.9 + 1.95 * i, high(n))], fill, {
          key: k,
        }),
        word(`${k}N`, `${n}`, [4.3 + 1.95 * i, -2.86], 0.28),
        word(`${k}Is`, said, [4.3 + 1.95 * i, -2.48], SMALL),
      ]),
      lines(dashed([3.5, high(BOYS)], [7.2, high(BOYS)]), 0.03, {
        key: "everyone",
      }),
      word(
        "everyoneIs",
        `all ${BOYS} boys`,
        [3.5, high(BOYS) + 0.13],
        SMALL,
        "left",
      ),
    ]),
    note(
      "schoolNote",
      step < 1.5
        ? "The dots were read off a printed chart, so they may be slightly off."
        : "A fuller model of 2024 fits all of it, with an R0 of 8.1. A boarding school is crowded: this isn't the R0 of flu.",
    ),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface EpidemicBuild {
  readonly shows: EpidemicView;
  readonly step: number;
  readonly time: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step, time }: EpidemicBuild): Element[] => {
  switch (shows) {
    case "crowd":
      return crowdView(step);
    case "tree":
      return tree(step);
    case "changes":
      return changes(step, time);
    case "chance":
      return chance(step, time);
    case "equations":
      return equations(step);
    default:
      return school(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "people",
  "keyPeople",
  "compared",
  "whoFromWhom",
  "rFalls",
  "publishedR0",
  "whyWide",
  "twelve",
  "twelveUneven",
  "whoInfected",
  "sars",
  "boxes",
  "besideCrowd",
  "leftOut",
  "schoolSick",
  "totals",
];
const INKED = [
  ...STATES,
  ...STATES.map((s) => `${s}Key`),
  "peaksBefore",
  "peaksNow",
  "totalsBefore",
  "totalsNow",
  "firstTen",
  "caughtFromThem",
  "rBars",
  "ranges",
  "reasons",
  "sickAreas",
  "evenBars",
  "unevenBars",
  "sarsFew",
  "sarsSome",
  "sarsMany",
  ...BOXES.map(([s]) => `box${s}`),
  "crowdKey",
  "modelKey",
  "missing",
  "schoolSick",
  "fellIll",
  "modelSays",
];
export const drawEpidemic = (b: EpidemicBuild): Element[] => [
  group(
    { key: "epidemic", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const EPIDEMIC_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function epidemicAnchors(b: EpidemicBuild): Record<string, Vec> {
  const { shows, step, time } = b;
  const seats = (run: Run, day: number): Record<string, Vec> =>
    Object.fromEntries(
      STATES.flatMap((s) => {
        const i = SEATS.findIndex((_, k) => stateAt(run, k, day) === s);
        return i < 0 ? [] : [[`${s}One`, seatOf(i)]];
      }),
    );
  switch (shows) {
    case "crowd": {
      const run = runOf(MAIN);
      const day = dayAt(run, step);
      return {
        ...seats(run, day),
        now: onPanel(SICK_PANEL, day, countAt(run, day).sick),
      };
    }
    case "tree": {
      const first = treeOf(runOf(MAIN)).find((t) => t.early === 0)!;
      return step < 1.3
        ? { firstCase: first.at }
        : step < 2.3
          ? { rAtFirst: [-4.05, -1.2] }
          : step < 3.3
            ? { measles: [realX(15), REAL_AT.y - 4 * REAL_AT.apart] }
            : {};
    }
    case "changes": {
      const run = changed(nearest(step));
      const day = (CHANGE_PANEL.days * time) / 100;
      return {
        ...seats(run, day),
        now: onPanel(CHANGE_PANEL, day, countAt(run, day).sick),
      };
    }
    case "school":
      return { schoolPeak: onPanel(SCHOOL_PANEL, 5, IN_BED[5]) };
    default:
      return {};
  }
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: EpidemicView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  people: VIEW("crowd", ', the default, and with "changes"'),
  well: VIEW("crowd", ', the default, and with "changes"'),
  sick: VIEW("crowd", ', the default, before step 4, and with "changes"'),
  past: VIEW("crowd", ', the default, from step 1, and with "changes"'),
  vaccinated: VIEW("changes", " at steps 4 and 5"),
  sickLine: VIEW("crowd", ', the default, and with "changes" and "equations"'),
  metBars: VIEW("crowd", ", the default, at step 3"),
  whoFromWhom: VIEW("tree", " until step 1"),
  firstTen: VIEW("tree", " until step 1"),
  rFalls: VIEW("tree", " at step 2"),
  publishedR0: VIEW("tree", " at step 3"),
  whyWide: VIEW("tree", " at step 4"),
  beforeLine: VIEW("changes", " from step 1"),
  compared: VIEW("changes"),
  lifted: VIEW("changes", " at step 6"),
  twelve: VIEW("chance", " at step 0"),
  twelveUneven: VIEW("chance", " at step 1"),
  whoInfected: VIEW("chance", " at step 2"),
  sars: VIEW("chance", " at step 3"),
  boxes: VIEW("equations", " until step 1"),
  asEquations: VIEW("equations", " at step 1"),
  modelLine: VIEW("equations", ' at steps 2 and 3, and with "school" from 1'),
  atTheTop: VIEW("equations", " at step 3"),
  leftOut: VIEW("equations", " at step 4"),
  schoolSick: VIEW("school"),
  totals: VIEW("school", " at step 2"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "crowd" 300 people and how many are sick each day; "tree" who caught it from whom, and R0; "changes" the same crowd with one thing changed; "chance" twelve crowds alike but for luck, and how few infect many; "equations" the SIR model beside the run; "school" flu in an English school in 1978, and where the model misses. */
  shows: z.enum(EPIDEMIC_VIEWS).default("crowd"),
  /** "crowd": 0 one sick, 1 it grows, 2 the peak, 3 why it turns, 4 the end. "tree": 0 who from whom, 1 R0, 2 R falls, 3 real germs, 4 why the ranges are wide. "changes": 0 none, 1 fewer meetings, 2 home when sick, 3 masks or cleaner air, 4 a vaccine, 5 all four, 6 fewer meetings until day 25. "chance": 0 luck, 1 uneven, 2 who infected how many, 3 SARS. "equations": 0 boxes, 1 equations, 2 beside the crowd, 3 where it turns, 4 what is left out. "school": 0 the boys in bed, 1 the model, 2 where it misses. The first unless given. */
  step: z.number().default(0),
  /** How far through the days "changes" and "chance" are, 0 to 100: it plays them. 100, the end, unless given. */
  time: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): EpidemicBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  if (p.time !== undefined && !PLAYED.includes(p.shows)) {
    throw new RenderError(
      `"time" goes with "shows": "changes" or "chance", and not "${p.shows}", where "step" moves the days`,
      "time",
    );
  }
  if (p.time !== undefined && (p.time < 0 || p.time > 100)) {
    throw new RenderError(
      `"time" goes from 0 to 100, and not ${p.time}`,
      "time",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    time: p.time ?? 100,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Epidemic = component({
  describe:
    "How an epidemic spreads: a crowd catching a germ day by day, who infected whom and R0, what flattens the curve, luck, the SIR equations, and a real school's flu.",
  props,
  presets: "asset",
  render: (p: Props) => drawEpidemic(buildOf(p)),
  anchors: (p: Props) => epidemicAnchors(buildOf(p)),
  bounds: () => EPIDEMIC_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawEpidemic(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
