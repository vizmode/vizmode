/**
 * How populations grow, and what stops them (notebooks/assets.md, "How
 * populations grow"), in seven views, by "shows":
 *
 * - "doubling": cells dividing in a dish, each one drawn, and the same
 *   count on a log scale (0 to 4);
 * - "limits": the same cells with room and food running short, and where
 *   births and deaths meet (0 to 4);
 * - "reindeer": the herd of St. Matthew Island, and how well its story is
 *   known (0 to 2);
 * - "ages": why a crowd goes on growing after births fall (0 to 4);
 * - "people": the world's numbers, births and deaths, and the UN's
 *   projections (0 to 5);
 * - "equations": the exponential and the logistic beside the cells (0 to 3);
 * - "strategies": many young or few (0 to 2).
 *
 * Cells, lines, bars and numbers are counted from the runs of
 * population-run.ts. PredatorPrey draws two kinds that hold each other
 * down; this draws one kind and what it lives on.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, putAll, ramp, soft } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { AXIS, INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, math, named } from "./draw.ts";
import { Fish } from "./fish.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, oval } from "./plant-geom.ts";
import type { Run, Setup } from "./population-run.ts";
import {
  GROUPS,
  HARM,
  PARENTS,
  RATE,
  SEATS,
  SPAN,
  agesOf,
  aliveAt,
  countAt,
  holds,
  later5,
  logistic,
  runOf,
} from "./population-run.ts";
import { Quadruped } from "./quadruped.ts";
import { drawnKeys } from "./unseen.ts";

export const GROWTH_VIEWS = [
  "doubling",
  "limits",
  "reindeer",
  "ages",
  "people",
  "equations",
  "strategies",
] as const;
export type GrowthView = (typeof GROWTH_VIEWS)[number];
export const LAST: Readonly<Record<GrowthView, number>> = {
  doubling: 4,
  limits: 4,
  reindeer: 2,
  ages: 4,
  people: 5,
  equations: 3,
  strategies: 2,
};

export const HUE = {
  cell: "#3f8f8a",
  young: "#e0902f",
  births: "#3f8f8a",
  deaths: "#a0556b",
  before: "#9a9fa8",
  model: "#7a5bb5",
  pale: "#a9c0e6",
  deer: "#a4743f",
} as const;
const SMALL = 0.25;

// ----- The runs drawn -------------------------------------------------------------------------------------

const SEED = 5;
/** The cells with no limit, for nine hours. */
export const FREE: Setup = { seed: SEED, hours: 9 };
export const ROOM = 600;
export const SMALLER = 320;
export const HOURS = 24;
/** The same cells in a dish with room for 600, one made smaller at hour 14, and one where what is left shows late. */
export const LIMITED: Setup = { seed: SEED, hours: HOURS, room: ROOM };
export const SHRUNK: Setup = {
  ...LIMITED,
  then: { at: 14, room: SMALLER },
};
export const LATE: Setup = { ...LIMITED, lag: 3 };
/** The run each step of "limits" draws. */
export const LIMITS: readonly Setup[] = [
  LIMITED,
  LIMITED,
  LIMITED,
  SHRUNK,
  LATE,
];
/** The hour a step stands at. */
export const HOUR_STOPS: Readonly<
  Record<"doubling" | "limits", readonly number[]>
> = { doubling: [0, 5, 9, 9, 9], limits: [6, 11, 24, 24, 24] };
const between = (stops: readonly number[], step: number): number => {
  const i = Math.min(Math.floor(step), stops.length - 2);
  return lerp(stops[i]!, stops[i + 1]!, step - i);
};
/** How often cells in a run divide and die, by how many were there, up to an hour. */
export const WIDE = 75;
export function oftenBy(
  run: Run,
  until: number,
): readonly {
  readonly n: number;
  readonly divide: number;
  readonly die: number;
}[] {
  const bins = Array.from({ length: ROOM / WIDE }, () => ({
    n: 0,
    sum: 0,
    divide: 0,
    die: 0,
  }));
  for (const t of run.turns) {
    const b = bins[Math.floor(t.n / WIDE)];
    if (t.at <= until && b !== undefined) {
      b.n += 1;
      b.sum += t.n;
      b.divide += Number(t.came === "divided");
      b.die += Number(t.came === "died");
    }
  }
  return bins
    .filter((b) => b.n >= 40)
    .map((b) => ({ n: b.sum / b.n, divide: b.divide / b.n, die: b.die / b.n }));
}

// ----- What was counted and estimated -----------------------------------------------------------------------

/** Reindeer on St. Matthew Island. */
export const HERD = [
  [1944, 29],
  [1957, 1350],
  [1963, 6000],
  [1966, 42],
] as const;
/** How many times as many each year, for 19 years (Miller and others 2005). */
export const HERD_RATE = 1.32;
/** Calves for every 100 cows, in both summers, by the same. */
export const CALVES = 60;

/** People in the world, in millions. */
export const WORLD = [
  [1700, 595],
  [1750, 753],
  [1800, 983],
  [1850, 1276],
  [1900, 1627],
  [1910, 1767],
  [1920, 1895],
  [1930, 2072],
  [1940, 2292],
  [1950, 2493],
  [1955, 2740],
  [1960, 3015],
  [1965, 3335],
  [1970, 3695],
  [1975, 4071],
  [1980, 4448],
  [1985, 4869],
  [1990, 5328],
  [1995, 5759],
  [2000, 6172],
  [2005, 6587],
  [2010, 7022],
  [2015, 7470],
  [2020, 7887],
  [2023, 8092],
] as const;
/** How much the world's number grew each year, in percent, from 1950 to 2023. */
export const GROWTH_RATE = [
  1.74, 1.75, 1.94, 1.9, 1.99, 2.01, 1.98, 2.07, 2.0, 1.73, 1.58, 1.67, 2.11,
  2.28, 2.16, 2.09, 2.04, 2.0, 2.09, 2.06, 2.06, 1.97, 1.97, 1.94, 1.88, 1.8,
  1.78, 1.75, 1.74, 1.79, 1.8, 1.82, 1.85, 1.78, 1.8, 1.8, 1.83, 1.84, 1.78,
  1.78, 1.76, 1.63, 1.57, 1.52, 1.47, 1.45, 1.42, 1.39, 1.36, 1.34, 1.35, 1.33,
  1.3, 1.29, 1.28, 1.27, 1.28, 1.28, 1.28, 1.28, 1.27, 1.26, 1.27, 1.23, 1.22,
  1.18, 1.17, 1.12, 1.07, 1.03, 0.9, 0.8, 0.88, 0.87,
] as const;
/** Births for each woman in the world, in 1963 and 2023. */
export const PER_WOMAN = [5.3, 2.3] as const;

/** Births and deaths for every 1,000 people. */
export interface Rates {
  readonly years: readonly number[];
  readonly births: readonly number[];
  readonly deaths: readonly number[];
}
/** Sweden, the average of each ten years from 1750. */
export const SWEDEN: Rates = {
  years: Array.from({ length: 26 }, (_, i) => 1755 + 10 * i),
  births: [
    35.8, 34.5, 32.7, 32.5, 33.5, 30.4, 33.3, 34.7, 31.6, 31.1, 32.5, 32, 30.4,
    29.2, 27.3, 26, 22.2, 18.4, 14.5, 18.3, 15, 14.8, 12.8, 12, 12.2, 11.2,
  ],
  deaths: [
    27.4, 27.5, 29.4, 27.1, 25.2, 28.2, 26.6, 23.6, 23.2, 20.6, 21.9, 19.9,
    18.4, 17.1, 16.4, 15.2, 14.4, 12.2, 11.7, 10.6, 9.7, 10.1, 10.6, 11.1, 10.8,
    10.2,
  ],
};
const SINCE = [...Array.from({ length: 15 }, (_, i) => 1950 + 5 * i), 2023];
/** Four countries since 1950, one each from four parts of the world. */
export const COUNTRIES: readonly (Rates & { readonly name: string })[] = [
  {
    name: "Kenya",
    years: SINCE,
    births: [
      49.3, 53.8, 55.2, 54.9, 52.5, 49.8, 48.2, 46.9, 43.9, 40.8, 40.2, 38.8,
      36.3, 30.9, 27.8, 27.1,
    ],
    deaths: [
      30.5, 24.1, 18.8, 15.7, 13.6, 11.5, 9.7, 8.7, 9.5, 10.3, 9.9, 8.6, 7.4,
      7.1, 7.9, 7.2,
    ],
  },
  {
    name: "Bangladesh",
    years: SINCE,
    births: [
      46.4, 47.8, 49, 48, 47.4, 47.2, 45.2, 40.7, 35.1, 30.4, 29.6, 26.1, 21.9,
      20.3, 20.3, 20.4,
    ],
    deaths: [
      27.6, 24.1, 21.6, 19.8, 22.1, 16.6, 15.4, 13.8, 12, 10.1, 8.3, 6.8, 6,
      5.6, 6.1, 5,
    ],
  },
  {
    name: "Mexico",
    years: SINCE,
    births: [
      49.2, 48, 46.9, 46.5, 44.5, 40.1, 35, 32.7, 29.4, 27.1, 24.2, 21.9, 20.3,
      18.2, 16.6, 15.7,
    ],
    deaths: [
      21.6, 17, 14, 11.6, 10, 8.2, 6.9, 6.3, 6.2, 5.7, 5.5, 5.5, 5.7, 5.8, 8.4,
      6.2,
    ],
  },
  {
    name: "Japan",
    years: SINCE,
    births: [
      28.5, 19.7, 17.3, 18.5, 18.3, 17.4, 13.5, 11.5, 9.5, 9.3, 9.4, 8.4, 8.4,
      7.8, 6.7, 6,
    ],
    deaths: [
      10.9, 7.9, 7.7, 7.2, 7, 6.4, 6.3, 6.4, 6.7, 7.6, 7.8, 8.8, 9.6, 10.4,
      11.3, 12.3,
    ],
  },
];
/** What the UN projected for the world, in millions, by the year it did. */
export const PROJECTED: readonly {
  readonly made: number;
  readonly for: readonly (readonly [number, number])[];
}[] = [
  {
    made: 1968,
    for: [
      [1970, 3632],
      [1980, 4457],
      [1990, 5438],
      [2000, 6494],
    ],
  },
  {
    made: 1980,
    for: [
      [1985, 4826],
      [1990, 5242],
      [1995, 5677],
      [2000, 6119],
    ],
  },
  {
    made: 1990,
    for: [
      [1995, 5770],
      [2000, 6261],
      [2010, 7204],
      [2020, 8092],
    ],
  },
  {
    made: 1998,
    for: [
      [2000, 6055],
      [2010, 6795],
      [2020, 7502],
    ],
  },
  {
    made: 2012,
    for: [
      [2015, 7325],
      [2020, 7717],
    ],
  },
];
/** The UN's projection of 2024, to 2100. */
export const NEWEST = [
  [2023, 8092],
  [2030, 8569],
  [2040, 9177],
  [2050, 9664],
  [2060, 9989],
  [2070, 10189],
  [2080, 10283],
  [2084, 10289],
  [2090, 10272],
  [2100, 10180],
] as const;
/** The world's number in a year, between two counts in a straight line. */
export function worldIn(year: number): number {
  const i = Math.max(
    1,
    WORLD.findIndex(([y]) => y >= year),
  );
  const [[a, m], [b, n]] = [WORLD[i - 1]!, WORLD[i]!];
  return lerp(m, n, (year - a) / (b - a));
}
/** How far off a projection was, as a share of what came. */
export const offBy = (made: number, year: number): number => {
  const said = PROJECTED.find((p) => p.made === made)!.for.find(
    ([y]) => y === year,
  )![1];
  return said / worldIn(year) - 1;
};

/** Eggs a salmon lays, years between an elephant's calves, and her age at the first. */
export const EGGS = 7500;
export const CALF_EVERY = 4.5;
export const FIRST_CALF = 14.1;
/** So how many calves one who lives to 50 has. */
export const CALVES_BY_50 = Math.round(1 + (50 - FIRST_CALF) / CALF_EVERY);

// ----- People by age --------------------------------------------------------------------------------------

/** Children for each couple, before and after. Here two are enough to replace them, since all grow up. */
export const CHILDREN = { before: 4, after: 2 } as const;
export const AT_FIRST = 1000;
const AGED: readonly (readonly number[])[] = (() => {
  const all = [agesOf(CHILDREN.before, AT_FIRST)];
  for (let i = 0; i < 20; i++) {
    all.push(later5(all[i]!, CHILDREN.after));
  }
  return all;
})();
export const YEAR_STOPS = [0, 5, 30, 65, 100] as const;
const sumOf = (l: readonly number[]): number => l.reduce((a, b) => a + b, 0);
/** The people by age group, so many years after births fell. */
export function agesAt(year: number): readonly number[] {
  const i = Math.min(Math.floor(year / SPAN), AGED.length - 2);
  return AGED[i]!.map((n, g) => lerp(n, AGED[i + 1]![g]!, year / SPAN - i));
}
export const crowdAt = (year: number): number => sumOf(agesAt(year));
/** Births and deaths in the five years up to a year; before 5, as before births fell. */
export function fiveYears(year: number): {
  readonly births: number;
  readonly deaths: number;
} {
  const to = agesAt(Math.max(year, SPAN));
  const since = agesAt(Math.max(year, SPAN) - SPAN);
  if (year < SPAN / 2) {
    const next = later5(AGED[0]!, CHILDREN.before);
    return {
      births: next[0]!,
      deaths: AT_FIRST + next[0]! - sumOf(next),
    };
  }
  return { births: to[0]!, deaths: sumOf(since) + to[0]! - sumOf(to) };
}

// ----- Words ----------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
const whole = (n: number): string =>
  `${Math.round(n)}`.replace(/\B(?=(\d{3})+$)/g, ",");
/** Two to a whole power, by doubling. */
export const doubled = (times: number): number => {
  let n = 1;
  for (let i = 0; i < times; i++) {
    n *= 2;
  }
  return n;
};
/** What a view says. Each number of a run is counted from the run. */
export function saidOf(shows: GrowthView): readonly Said[] {
  const free = runOf(FREE);
  const held = runOf(LIMITED);
  switch (shows) {
    case "doubling":
      return [
        [
          "One cell",
          "A harmless bacterium in a dish, with all the food and room it could use.",
          "About once an hour each one splits in two. That time is called the doubling time.",
        ],
        [
          "Five hours: still hardly any",
          `There are ${countAt(free, 5)} now. Each hour there are about twice as many as the hour before.`,
          "So it isn't the same number added each hour. What is added doubles too.",
        ],
        [
          "Nine hours: suddenly everywhere",
          `There are ${countAt(free, 9)}, and ${countAt(free, 8)} an hour ago. The orange ones came in the last hour: about half.`,
          "Nothing changed. It seems slow and then sudden, but it doubled all the way.",
        ],
        [
          "The same count on a log scale",
          "Here each step up is ten times as many, and not a fixed number more.",
          "Anything that keeps doubling in the same time becomes a straight line. This is exponential growth.",
        ],
        [
          "It can't go on",
          "These are the numbers if every cell went on splitting each hour.",
          "Something always runs short first: food, room, or somewhere to put the waste.",
        ],
      ];
    case "limits": {
      const late = runOf(LATE);
      const [top, low] = topAndLow(late);
      return [
        [
          "The same cells, but room and food are limited",
          "At first it makes no difference. There is plenty for everyone, and they double as before.",
          "Each time its turn comes, a cell may split, or die, or do neither.",
        ],
        [
          "Births fall and deaths rise",
          `Now there are ${countAt(held, 11)}. With less for each, a cell splits less often and dies more often.`,
          "Dots: how often they did, counted in this dish. Lines: the rule they follow.",
        ],
        [
          "Where the two are equal, the number holds",
          `That number is the carrying capacity, here ${holds(ROOM)}. Now there are ${countAt(held, 24)}, give or take.`,
          "It isn't a wall. Cells still split and die all the time, as many of one as of the other.",
        ],
        [
          "Carrying capacity can move",
          `At hour 14 the dish holds less food and room. Births and deaths now meet at ${holds(SMALLER)}.`,
          "So the number comes down to that. With more food it would go up. In nature it moves all the time.",
        ],
        [
          "Too many, then too few",
          "The same dish as at first, but the cells feel the shortage three hours late. So they go past what it holds,",
          `to ${whole(top)}, and fall to ${whole(low)} before they settle. This is overshoot, and being late is the cause.`,
        ],
      ];
    }
    case "reindeer":
      return [
        [
          "29 reindeer on an island",
          "In 1944, 29 were set free on St. Matthew Island, Alaska. In 1957 there were 1,350, and in 1963 about 6,000.",
          "Nobody hunted them. Three years later, in 1966, there were 42.",
        ],
        [
          "The story as it is often told",
          "They ate the lichen faster than it grew, and far more were born than the island could feed.",
          "So they starved: overshoot and a crash, as in the dish. It has become the classic example.",
        ],
        [
          "It isn't so simple",
          "A study in 2005 looked again. Nearly all died in one very hard winter, 1963 to 1964. Until then the herd grew",
          "fast, with as many calves as before. How much was hunger, and how much the winter, is disputed.",
        ],
      ];
    case "ages": {
      const top = crowdAt(65);
      return [
        [
          "The shape of ages",
          `Each bar is people of one age, in a made-up crowd of ${whole(AT_FIRST)} where each couple has ${CHILDREN.before} children.`,
          "So there are many children, fewer parents, and few old people.",
        ],
        [
          `Now each couple has ${CHILDREN.after}`,
          "That is just enough to replace them. The lowest bar gets shorter at once.",
          "So it would seem that the crowd stops growing today.",
        ],
        [
          "30 years later it is still growing",
          "The many children have grown up, so there are more couples than ever, with two children each.",
          "Few are old yet, so few die. Births go on being more than deaths.",
        ],
        [
          "It levels off after about 65 years",
          `By then there are ${whole(top)}, more than half again as many. About as many die now as are born.`,
          "This is called population momentum.",
        ],
        [
          "The world today is the same",
          "Most of the growth the UN expects by 2054, 79 in 100, comes from how many young people there already are,",
          "and not from how many children each will have. The picture is still the made-up crowd.",
        ],
      ];
    }
    case "people": {
      const peak = Math.max(...GROWTH_RATE);
      return [
        [
          "People in the world",
          "It took until about 1800 to reach 1 billion, and until 1927 to reach 2. Then it went faster: 8 billion in 2022.",
          "Before 1950 these are estimates, and the older ones are rough.",
        ],
        [
          "Growth has slowed since the 1960s",
          `In 1963 the world grew by ${fixed(peak)} in 100 a year. In 2023 it was ${fixed(GROWTH_RATE.at(-1)!)}. It still grows, but more slowly.`,
          `Women have fewer children than then: ${PER_WOMAN[0]} on average in 1963, and ${PER_WOMAN[1]} in 2023.`,
        ],
        [
          "First deaths fall, then births",
          "In Sweden deaths fell from about 1800, and births only from about 1870. In between, its number grew fast.",
          "This is the demographic transition. At its end both are low, and there is little growth again.",
        ],
        [
          "It has come at different times",
          "Births and deaths a year for every 1,000 people. Where the gap between the lines is wide, the number grows fast.",
          "In each of these, deaths had fallen first. In Japan there are now more deaths than births.",
        ],
        [
          "How good are projections?",
          "Each line is one of the UN's projections, and how far it was from the number that came.",
          `Some were too high and some too low. For 2000, the one of 1968 was ${Math.round(100 * offBy(1968, 2000))} in 100 too high.`,
        ],
        [
          "The newest projection",
          "In 2024 the UN expected a peak of about 10.3 billion people in the 2080s, and then slightly fewer.",
          "It put the odds of a peak this century at 80 in 100. Ten years before, it said 30. So this may move again.",
        ],
      ];
    }
    case "equations":
      return [
        [
          "Doubling as an equation",
          "N is how many there are. The left side is how fast that changes: the more there are, the faster.",
          "The line is the equation, started from the cells at hour 4. The dots are the cells, counted.",
        ],
        [
          "With a limit: the logistic equation",
          "The new part, in parentheses, is the share of the carrying capacity K that isn't used yet.",
          "With few cells it is almost 1, and nothing changes. At K it is 0, and growth stops.",
        ],
        [
          "It grows fastest in the middle",
          "How many are added in an hour, by how many there are. Few cells add few, however fast each one splits.",
          "Near K there are many, but they hardly grow. Past K the number falls.",
        ],
        [
          "What the equations leave out",
          "They are a place to start from. Few real populations follow them for long.",
          "Each thing left out can make a population rise and fall where the equations hold steady.",
        ],
      ];
    default:
      return [
        [
          "Many young, or few",
          `A salmon lays about ${whole(EGGS)} eggs. Each dot is ten of them.`,
          `An elephant has her first calf at about 14, and then one every ${CALF_EVERY} years or so.`,
        ],
        [
          "Both can hold steady",
          "A number holds when, of all the young a pair ever has, two live to have young of their own.",
          "If more live, it grows, as the elephants of Amboseli in Kenya have since 1979.",
        ],
        [
          'Why "r and K" is too simple',
          "An old idea sorts life in two: r, with many young, and K, with few. The letters are from the equation.",
          "It started the study of such things, and was then set aside for something better.",
        ],
      ];
  }
}
const fixed = (n: number, d = 1): string => n.toFixed(d);
/** The most there were in a run, and the fewest after that. */
export function topAndLow(run: Run): readonly [number, number] {
  let top = 0;
  let low = 0;
  for (const t of hourly(run)) {
    if (t[1] > top) {
      top = t[1];
      low = t[1];
    }
    low = Math.min(low, t[1]);
  }
  return [top, low];
}
/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.05, k + 0.35));
const from = (step: number, k: number): number => ramp(step, k - 0.35, k);
const written = (shows: GrowthView, step: number): Element[] =>
  saidOf(shows).flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");

// ----- Charts ---------------------------------------------------------------------------------------------

export interface Panel {
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
  /** What its two ends across stand for. */
  readonly across: readonly [number, number];
  readonly most: number;
}
/** Where a number is, on a plain scale or, as `log` goes to 1, on a log one from 1 up. */
export const onPanel = (p: Panel, at: number, n: number, log = 0): Vec => {
  const plain = n / p.most;
  const high =
    log === 0
      ? plain
      : lerp(plain, libm.log(Math.max(n, 1)) / libm.log(p.most), log);
  return [
    lerp(p.x[0], p.x[1], (at - p.across[0]) / (p.across[1] - p.across[0])),
    lerp(p.y[0], p.y[1], high),
  ];
};
const axes = (
  p: Panel,
  across: readonly (readonly [number, string])[],
  up: readonly (readonly [number, string])[],
  log = 0,
  key = "axes",
): Element[] => [
  lines(
    [
      [
        [p.x[0], p.y[1] + 0.1],
        [p.x[0], p.y[0]],
        [p.x[1], p.y[0]],
      ],
      ...up.map(([n]): Vec[] => {
        const y = onPanel(p, p.across[0], n, log)[1];
        return [
          [p.x[0] - 0.08, y],
          [p.x[0], y],
        ];
      }),
      ...across.map(([a]): Vec[] => {
        const x = onPanel(p, a, 0)[0];
        return [
          [x, p.y[0]],
          [x, p.y[0] - 0.08],
        ];
      }),
    ],
    0.025,
    { key },
  ),
  ...up.map(([n, s]) =>
    word(
      `${key}Up${n}`,
      s,
      [p.x[0] - 0.15, onPanel(p, p.across[0], n, log)[1] - 0.09],
      SMALL,
      "right",
    ),
  ),
  ...across.map(([a, s]) =>
    word(`${key}At${a}`, s, [onPanel(p, a, 0)[0], p.y[0] - 0.35], SMALL),
  ),
];
const plain = (l: readonly number[]): (readonly [number, string])[] =>
  l.map((n) => [n, whole(n)]);
/** Short dashes from one place to another. */
const dashed = (a: Vec, b: Vec): Vec[][] => {
  const n = Math.max(
    1,
    Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.16),
  );
  const at = (t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  return Array.from({ length: n }, (_, i) => [at(i / n), at((i + 0.55) / n)]);
};
const line = (
  p: Panel,
  pts: readonly (readonly [number, number])[],
  key: string,
  stroke: string,
  width = 0.06,
  log = 0,
): Element =>
  lines([pts.map(([a, n]) => onPanel(p, a, n, log))], width, { key, stroke });

const hours = new WeakMap<Run, readonly (readonly [number, number])[]>();
/** How many cells there were, four times an hour. */
export function hourly(run: Run): readonly (readonly [number, number])[] {
  const known = hours.get(run);
  if (known !== undefined) {
    return known;
  }
  const all = Array.from(
    { length: run.setup.hours * 4 + 1 },
    (_, i) => [i / 4, countAt(run, i / 4)] as const,
  );
  hours.set(run, all);
  return all;
}
export const upTo = (
  run: Run,
  hour: number,
): readonly (readonly [number, number])[] => [
  ...hourly(run).filter(([h]) => h < hour),
  [hour, countAt(run, hour)],
];

// ----- The dish -------------------------------------------------------------------------------------------

export const DISH = { at: [-4.45, -0.25] as Vec, r: 2.62 } as const;
const ROD: readonly Vec[] = [
  [-0.05, -0.027],
  [0.05, -0.027],
  [0.071, -0.016],
  [0.077, 0],
  [0.071, 0.016],
  [0.05, 0.027],
  [-0.05, 0.027],
  [-0.071, 0.016],
  [-0.077, 0],
  [-0.071, -0.016],
];
/** Where a seat is in the dish. */
export const seatAt = (seat: number): Vec => {
  const [x, y] = SEATS[seat]!;
  return [DISH.at[0] + 0.95 * DISH.r * x, DISH.at[1] + 0.95 * DISH.r * y];
};
/** The dish at an hour, the cells that came in the last hour in another color. */
const dish = (run: Run, hour: number, clear = 1): Element[] => {
  const all = run.cells.filter((c) => aliveAt(c, hour));
  const young = all.filter((c) => c.from >= 0 && hour - c.born < 1);
  const old = all.filter((c) => !(c.from >= 0 && hour - c.born < 1));
  const rods = (cells: typeof all, key: string, fill: string): Element[] =>
    cells.length === 0
      ? []
      : [
          facets(
            cells.map((c) =>
              putAll(ROD, seatAt(c.seat), 6.283 * hashed(c.seat, 71)),
            ),
            fill,
            { key },
          ),
        ];
  return [
    soft([oval(DISH.at, DISH.r, DISH.r, 40)], HUE.pale, {
      key: "dish",
      opacity: 0.3,
    }),
    group({ key: "cells", ...(clear < 1 ? { opacity: clear } : {}) }, [
      ...rods(old, "older", HUE.cell),
      ...rods(young, "newest", HUE.young),
    ]),
    word(
      "count",
      `${whole(all.length)} ${all.length === 1 ? "cell" : "cells"}`,
      [-7.35, -2.85],
      0.32,
      "left",
    ),
  ];
};

// ----- "doubling" -----------------------------------------------------------------------------------------

export const FREE_PANEL: Panel = {
  x: [0.6, 7.2],
  y: [-1.9, 2.15],
  across: [0, 9],
  most: 450,
};
const LATER = [
  ["after 12 hours", 12],
  ["after one day", 24],
  ["after two days", 48],
] as const;
const doubling = (step: number): Element[] => {
  const run = runOf(FREE);
  const hour = between(HOUR_STOPS.doubling, step);
  const p = FREE_PANEL;
  const log = ramp(step, 2.35, 2.9);
  const chart = 1 - ramp(step, 3.05, 3.35);
  return [
    ...dish(run, hour),
    ...shown("countChart", chart, () => [
      lines(
        [
          [
            [p.x[0], p.y[1] + 0.1],
            [p.x[0], p.y[0]],
            [p.x[1], p.y[0]],
          ],
          ...counted(0, 9).map((h): Vec[] => [
            onPanel(p, h, 0),
            [onPanel(p, h, 0)[0], p.y[0] - 0.08],
          ]),
        ],
        0.025,
        { key: "axes" },
      ),
      ...[0, 3, 6, 9].map((h) =>
        word(`hour${h}`, `${h}`, [onPanel(p, h, 0)[0], p.y[0] - 0.35], SMALL),
      ),
      word("hoursIs", "hours", [p.x[1], p.y[0] - 0.68], SMALL, "right"),
      word("cellsIs", "cells", [p.x[0], p.y[1] + 0.25], SMALL, "left"),
      ...shown("plainScale", 1 - ramp(step, 2.05, 2.35), () =>
        [0, 100, 200, 300, 400].map((n) =>
          word(
            `plain${n}`,
            `${n}`,
            [p.x[0] - 0.15, onPanel(p, 0, n)[1] - 0.09],
            SMALL,
            "right",
          ),
        ),
      ),
      ...shown("logScale", ramp(step, 2.9, 3), () =>
        [1, 10, 100].map((n) =>
          word(
            `log${n}`,
            `${n}`,
            [p.x[0] - 0.15, onPanel(p, 0, n, 1)[1] - 0.09],
            SMALL,
            "right",
          ),
        ),
      ),
      line(p, upTo(run, hour), "cellsLine", HUE.cell, 0.06, log),
      dots([[...onPanel(p, hour, countAt(run, hour), log), 0.09]], HUE.cell, {
        key: "cellsNow",
      }),
    ]),
    ...shown("ifItWentOn", from(step, 4), () => [
      facets(
        LATER.map((_, i) => box(-0.9, 1.05 - 1.25 * i, 7.3, 2 - 1.25 * i)),
        HUE.pale,
        { key: "cards" },
      ),
      ...LATER.flatMap(([s, h], i) => [
        word(`later${h}`, s, [-0.6, 1.42 - 1.25 * i], 0.3, "left", INK),
        word(
          `many${h}`,
          whole(doubled(h)),
          [7, 1.4 - 1.25 * i],
          0.36,
          "right",
          INK,
        ),
      ]),
    ]),
    note(
      "dishNote",
      "A made-up kind, drawn far too large, and counted as it runs. Real ones in the wild often take many hours.",
    ),
  ];
};
const counted = (a: number, b: number): number[] =>
  Array.from({ length: b - a + 1 }, (_, i) => a + i);

// ----- "limits" -------------------------------------------------------------------------------------------

export const HOLD_PANEL: Panel = {
  x: [0.6, 7.2],
  y: [0.55, 2.2],
  across: [0, HOURS],
  most: 800,
};
export const MEET_PANEL: Panel = {
  x: [0.6, 7.2],
  y: [-2.25, -0.75],
  across: [0, ROOM],
  most: 1,
};
/** The chance to split or die at a turn, by how many there are. */
export const chanceTo = (
  what: "divide" | "die",
  n: number,
  room: number,
): number => (what === "divide" ? 1 - n / room : (HARM * n) / room);
const limits = (step: number, time: number | undefined): Element[] => {
  const k = Math.round(step);
  const clear =
    k > 2 || step > 2 ? 1 - 0.9 * ramp(Math.abs(step - k), 0.1, 0.5) : 1;
  const run = runOf(LIMITS[k]!);
  const hour =
    time === undefined
      ? between(HOUR_STOPS.limits, step)
      : (HOURS * time) / 100;
  const [p, q] = [HOLD_PANEL, MEET_PANEL];
  const room = k === 3 && hour >= SHRUNK.then!.at ? SMALLER : ROOM;
  const at = holds(room);
  const measured = k < 3 ? oftenBy(run, hour) : [];
  const rule = (what: "divide" | "die"): (readonly [number, number])[] => [
    [0, chanceTo(what, 0, room)],
    [room, chanceTo(what, room, room)],
  ];
  return [
    ...dish(run, hour, clear),
    ...axes(p, plain([0, 6, 12, 18, 24]), plain([0, 400, 800])),
    word("cellsIs", "cells", [p.x[0] + 0.12, p.y[1] + 0.12], SMALL, "left"),
    word("hoursIs", "hours", [p.x[1], p.y[0] - 0.66], SMALL, "right"),
    ...(k > 2
      ? [line(p, hourly(runOf(LIMITED)), "unchanged", HUE.before, 0.045)]
      : []),
    ...shown("holdsAt", from(step, 2), () => [
      lines(dashed(onPanel(p, 0, at), onPanel(p, HOURS, at)), 0.03, {
        key: "capacity",
      }),
    ]),
    line(p, upTo(run, hour), "cellsLine", HUE.cell),
    dots([[...onPanel(p, hour, countAt(run, hour)), 0.085]], HUE.cell, {
      key: "cellsNow",
    }),
    ...axes(
      q,
      plain([0, 200, 400, 600]),
      [
        [0, "0"],
        [0.5, "half"],
        [1, "all"],
      ],
      0,
      "shares",
    ),
    word(
      "byHowMany",
      "by how many there are",
      [q.x[1], q.y[0] - 0.68],
      SMALL,
      "right",
    ),
    word("eachTurn", "at each turn", [q.x[0], q.y[1] + 0.2], SMALL, "left"),
    line(q, rule("divide"), "birthsRule", HUE.births, 0.05),
    line(q, rule("die"), "deathsRule", HUE.deaths, 0.05),
    facets([box(3.1, -0.62, 3.5, -0.48)], HUE.births, { key: "birthsKey" }),
    word("birthsIs", "split", [3.62, -0.64], SMALL, "left"),
    facets([box(5.1, -0.62, 5.5, -0.48)], HUE.deaths, { key: "deathsKey" }),
    word("deathsIs", "die", [5.62, -0.64], SMALL, "left"),
    ...(measured.length === 0
      ? []
      : [
          dots(
            measured.map((m) => [...onPanel(q, m.n, m.divide), 0.07] as const),
            HUE.births,
            { key: "birthsCounted" },
          ),
          dots(
            measured.map((m) => [...onPanel(q, m.n, m.die), 0.07] as const),
            HUE.deaths,
            { key: "deathsCounted" },
          ),
        ]),
    ...shown("meet", from(step, 2), () => [
      lines(
        dashed(onPanel(q, at, 0), onPanel(q, at, chanceTo("die", at, room))),
        0.03,
        { key: "meetLine" },
      ),
      word(
        "meetIs",
        `K = ${at}`,
        [
          onPanel(q, at, 0)[0],
          onPanel(q, at, chanceTo("die", at, room))[1] + 0.3,
        ],
        SMALL,
      ),
    ]),
    note(
      "limitsNote",
      k < 3
        ? "The same cells with the same luck as before, in a dish where none could split at 600."
        : "Gray: the dish as it was. Only one thing is changed.",
    ),
  ];
};

// ----- "reindeer" -----------------------------------------------------------------------------------------

export const HERD_PANEL: Panel = {
  x: [-6.3, 1.4],
  y: [-2.15, 2.1],
  across: [1944, 1966],
  most: 6500,
};
/** The herd had it grown by the same share each year from 1944. */
export const herdAt = (year: number): number =>
  HERD[0][1] * libm.exp((year - HERD[0][0]) * libm.log(HERD_RATE));
const reindeer = (step: number): Element[] => {
  const p = HERD_PANEL;
  const rate = counted(1944, 1963).map((y) => [y, herdAt(y)] as const);
  const deer = (i: number): Vec => [
    2.5 + 0.48 * (i % 10),
    1.55 - 0.44 * Math.floor(i / 10),
  ];
  const calves = Math.min(from(step, 2), 1);
  const high = (n: number): number => lerp(-2.15, 1.5, n / 100);
  return [
    ...axes(
      p,
      [1944, 1950, 1957, 1963].map((y) => [y, `${y}`]),
      plain([0, 2000, 4000, 6000]),
    ),
    word("deerIs", "reindeer", [p.x[0], p.y[1] + 0.25], SMALL, "left"),
    line(p, rate, "herdGrowth", HUE.model, 0.045),
    lines(
      step < 1.5
        ? dashed(onPanel(p, ...HERD[2]), onPanel(p, ...HERD[3]))
        : dashed(onPanel(p, 1963.6, 6000), onPanel(p, 1964.2, 42)),
      0.045,
      { key: "herdCrash", stroke: HUE.deer },
    ),
    dots(
      HERD.map(([y, n]) => [...onPanel(p, y, n), 0.12] as const),
      HUE.deer,
      { key: "herdCounts" },
    ),
    ...HERD.map(([y, n], i) =>
      word(
        `herd${y}`,
        whole(n),
        [
          onPanel(p, y, n)[0] + [0.05, -0.2, -0.22, 0.1][i]!,
          onPanel(p, y, n)[1] + [0.22, 0.14, 0.02, 0.24][i]!,
        ],
        0.28,
        (["left", "right", "right", "left"] as const)[i],
      ),
    ),
    word(
      "growthIs",
      `line: ${HERD_RATE} times as many each year`,
      [-5.9, 0.9],
      SMALL,
      "left",
    ),
    ...shown("before", 1 - ramp(step, 1.05, 1.4), () => [
      dots(
        counted(0, 59).map((i) => [...deer(i), 0.16] as const),
        HUE.deer,
        { key: "sixThousand" },
      ),
      word("sixIs", "1963: each dot is 100", [2.34, 2.0], 0.28, "left"),
      dots([[2.5, -1.9, 0.16 * Math.sqrt(0.42)]], HUE.deer, {
        key: "fortyTwo",
      }),
      word(
        "fortyIs",
        "1966: 42, less than half a dot",
        [2.34, -1.45],
        0.28,
        "left",
      ),
    ]),
    ...shown("herdYoung", calves, () => [
      facets(
        [
          box(3.2, -2.15, 4.3, high(CALVES)),
          box(5.3, -2.15, 6.4, high(CALVES)),
        ],
        HUE.young,
        { key: "calvesBars" },
      ),
      lines(
        [
          [
            [2.8, -2.15],
            [6.9, -2.15],
          ],
        ],
        0.025,
        { key: "calvesBase" },
      ),
      word("calvesIs", "calves for every 100 cows", [4.8, 1.5], 0.28),
      ...[1957, 1963].flatMap((y, i) => [
        word(
          `calves${y}`,
          `about ${CALVES}`,
          [3.75 + 2.1 * i, high(CALVES) + 0.13],
          0.28,
        ),
        word(`calvesIn${y}`, `${y}`, [3.75 + 2.1 * i, -2.5], SMALL),
      ]),
    ]),
    note(
      "herdNote",
      step < 1.5
        ? "Only four counts were made. The line between them is worked out, and the fall is drawn straight."
        : "Miller and others 2005. Klein, who counted them, also came to think that the winter pushed a hungry herd over the edge.",
    ),
  ];
};

// ----- "ages" ---------------------------------------------------------------------------------------------

export const AGE_BARS = {
  x: -4.15,
  y: -2.55,
  each: 0.245,
  wide: 0.0205,
} as const;
export const YEARS_PANEL: Panel = {
  x: [0.9, 7.2],
  y: [-0.2, 2.15],
  across: [0, 100],
  most: 1700,
};
const ages = (step: number): Element[] => {
  const year = between(YEAR_STOPS, step);
  const people = agesAt(year);
  const p = YEARS_PANEL;
  const { births, deaths } = fiveYears(year);
  const B = AGE_BARS;
  const bars = (
    groups: readonly number[],
    key: string,
    fill: string,
  ): Element =>
    facets(
      groups.map((g) =>
        box(
          B.x - B.wide * people[g]!,
          B.y + B.each * g + 0.015,
          B.x + B.wide * people[g]!,
          B.y + B.each * (g + 1) - 0.015,
        ),
      ),
      fill,
      { key },
    );
  const parents: readonly number[] = PARENTS;
  const others = counted(0, GROUPS - 1).filter((g) => !parents.includes(g));
  const flow = [
    ["birthsNow", "born in the last 5 years", births, HUE.births, -1.3],
    ["deathsNow", "died in the last 5 years", deaths, HUE.deaths, -2.2],
  ] as const;
  return [
    group({ key: "ageShape" }, [
      bars(others, "otherAges", HUE.pale),
      bars(parents, "parentAges", HUE.young),
    ]),
    ...[0, 20, 40, 60, 80].map((a) =>
      word(
        `age${a}`,
        `${a}`,
        [-7.05, B.y + (B.each * a) / SPAN - 0.05],
        SMALL,
        "right",
      ),
    ),
    word("ageIs", "age", [-7.05, 2.42], SMALL, "right"),
    word(
      "parentsIs",
      "orange: parents, 20 to 34",
      [-7.35, -2.92],
      SMALL,
      "left",
    ),
    word("yearIs", `year ${Math.round(year)}`, [-1.3, -2.92], 0.28, "right"),
    ...axes(p, plain([0, 25, 50, 75, 100]), plain([0, 500, 1000, 1500])),
    word("peopleIs", "people", [p.x[0], p.y[1] + 0.25], SMALL, "left"),
    word("yearsIs", "years", [p.x[1], p.y[0] + 0.1], SMALL, "right"),
    line(
      p,
      [
        ...counted(0, 20)
          .map((i) => i * SPAN)
          .filter((y) => y < year)
          .map((y) => [y, crowdAt(y)] as const),
        [year, crowdAt(year)],
      ],
      "crowdLine",
      HUE.cell,
    ),
    dots([[...onPanel(p, year, crowdAt(year)), 0.09]], HUE.cell, {
      key: "crowdNow",
    }),
    word(
      "crowdIs",
      whole(crowdAt(year)),
      [
        onPanel(p, year, 0)[0] + (year > 80 ? 0 : 0.05),
        onPanel(p, year, crowdAt(year))[1] + 0.17,
      ],
      0.28,
      year > 80 ? "right" : "left",
    ),
    group(
      { key: "bornAndDied" },
      flow.map(([k, , n, fill, y]) =>
        facets([box(0.9, y - 0.3, 0.9 + 0.033 * n, y)], fill, { key: k }),
      ),
    ),
    ...flow.flatMap(([k, s, n, , y]) => [
      word(`${k}Is`, s, [0.9, y + 0.12], SMALL, "left"),
      word(`${k}N`, whole(n), [1.02 + 0.033 * n, y - 0.24], SMALL, "left"),
    ]),
    note(
      "agesNote",
      "Worked out five years at a time. Here everyone lives to at least 50. In real life it takes about 2.1 children to replace two parents.",
    ),
  ];
};

// ----- "people" -------------------------------------------------------------------------------------------

const WIDE_PANEL = { x: [-6.3, 7.1], y: [-2.15, 2.1] } as const;
export const WORLD_PANEL: Panel = {
  ...WIDE_PANEL,
  across: [1700, 2023],
  most: 8500,
};
export const RATE_PANEL: Panel = {
  ...WIDE_PANEL,
  across: [1950, 2023],
  most: 2.5,
};
export const SWEDEN_PANEL: Panel = {
  ...WIDE_PANEL,
  across: [1750, 2010],
  most: 42,
};
export const countryPanel = (i: number): Panel => ({
  x: [-6.6 + 3.65 * i, -3.75 + 3.65 * i],
  y: [-2.15, 1.75],
  across: [1950, 2023],
  most: 58,
});
export const MADE_PANEL: Panel = {
  x: [-6.3, 7.1],
  y: [0, 2.1],
  across: [1968, 2020],
  most: 6,
};
export const NEXT_PANEL: Panel = {
  ...WIDE_PANEL,
  across: [1950, 2100],
  most: 11000,
};
const billions = (l: readonly number[]): (readonly [number, string])[] =>
  l.map((b) => [b * 1000, b === 0 ? "0" : `${b} billion`]);
const years = (l: readonly number[]): (readonly [number, string])[] =>
  l.map((y) => [y, `${y}`]);
const MADE_HUES = ["#a0556b", "#c98a2b", "#7a5bb5", "#4b82b4", "#6f9a4a"];
const bothRates = (p: Panel, r: Rates, key: string): Element[] => {
  const pts = (l: readonly number[]): (readonly [number, number])[] =>
    l.map((n, i) => [r.years[i]!, n]);
  return [
    facets(
      r.years
        .slice(1)
        .map((_, i) => [
          onPanel(p, r.years[i]!, r.births[i]!),
          onPanel(p, r.years[i + 1]!, r.births[i + 1]!),
          onPanel(p, r.years[i + 1]!, r.deaths[i + 1]!),
          onPanel(p, r.years[i]!, r.deaths[i]!),
        ]),
      HUE.pale,
      { key: `${key}Gap` },
    ),
    line(p, pts(r.births), `${key}Births`, HUE.births),
    line(p, pts(r.deaths), `${key}Deaths`, HUE.deaths),
  ];
};
const people = (step: number): Element[] => {
  const last = LAST.people;
  const at = (k: number): number => only(step, k, last);
  const rateOf = (y: number): number => GROWTH_RATE[y - 1950]!;
  const top = GROWTH_RATE.indexOf(
    Math.max(...GROWTH_RATE) as (typeof GROWTH_RATE)[number],
  );
  return [
    ...shown("worldCount", at(0), () => [
      ...axes(
        WORLD_PANEL,
        years([1700, 1750, 1800, 1850, 1900, 1950, 2000]),
        billions([0, 2, 4, 6, 8]),
      ),
      line(WORLD_PANEL, WORLD, "worldLine", HUE.cell),
      dots(
        WORLD.map(([y, n]) => [...onPanel(WORLD_PANEL, y, n), 0.07] as const),
        HUE.cell,
        { key: "worldCounts" },
      ),
    ]),
    ...shown("growthRate", at(1), () => [
      ...axes(
        RATE_PANEL,
        years([1950, 1963, 1980, 2000, 2023]),
        [0, 1, 2].map((n) => [n, `${n}%`]),
      ),
      word("rateIs", "growth in a year", [-6.3, 2.35], SMALL, "left"),
      facets(
        [
          [
            onPanel(RATE_PANEL, 1950, 0),
            ...GROWTH_RATE.map((r, i) => onPanel(RATE_PANEL, 1950 + i, r)),
            onPanel(RATE_PANEL, 2023, 0),
          ],
        ],
        HUE.cell,
        { key: "rateArea" },
      ),
      word(
        "rateTop",
        `${fixed(rateOf(1950 + top))}%`,
        [
          onPanel(RATE_PANEL, 1950 + top, 0)[0],
          onPanel(RATE_PANEL, 0, rateOf(1950 + top))[1] + 0.12,
        ],
        0.28,
        "left",
      ),
      word(
        "rateEnd",
        `${fixed(rateOf(2023))}%`,
        [7.1, onPanel(RATE_PANEL, 0, rateOf(2023))[1] + 0.5],
        0.28,
        "right",
      ),
    ]),
    ...shown("sweden", at(2), () => [
      ...axes(
        SWEDEN_PANEL,
        years([1750, 1800, 1850, 1900, 1950, 2000]),
        plain([0, 10, 20, 30, 40]),
      ),
      word(
        "perThousand",
        "a year, for every 1,000 people",
        [-6.3, 2.35],
        SMALL,
        "left",
      ),
      ...bothRates(SWEDEN_PANEL, SWEDEN, "sweden"),
      word("swedenBirthsIs", "births", [-0.6, 1.4], 0.28, "left"),
      word("swedenDeathsIs", "deaths", [-0.9, -0.55], 0.28, "left"),
    ]),
    ...shown("countries", at(3), () =>
      COUNTRIES.flatMap((c, i) => {
        const p = countryPanel(i);
        return [
          ...axes(
            p,
            years([1950, 2023]),
            i === 0 ? plain([0, 20, 40]) : [],
            0,
            `axes${c.name}`,
          ),
          ...bothRates(p, c, c.name.toLowerCase()),
          word(`name${c.name}`, c.name, [(p.x[0] + p.x[1]) / 2, 2.1], 0.32),
        ];
      }),
    ),
    ...shown("projections", at(4), () => [
      lines(
        [
          [
            [-6.3, 2.2],
            [-6.3, -2.1],
          ],
          ...[-4, -2, 0, 2, 4].map((n): Vec[] => [
            [-6.38, onPanel(MADE_PANEL, 1968, n)[1]],
            [-6.3, onPanel(MADE_PANEL, 1968, n)[1]],
          ]),
        ],
        0.025,
        { key: "axes" },
      ),
      ...[-4, -2, 2, 4].map((n) =>
        word(
          `off${n}`,
          n < 0 ? `${-n} low` : `${n} high`,
          [-6.45, onPanel(MADE_PANEL, 1968, n)[1] - 0.09],
          SMALL,
          "right",
        ),
      ),
      word("offIs", "off by, in 100", [-6.3, 2.35], SMALL, "left"),
      line(
        MADE_PANEL,
        [
          [1968, 0],
          [2020, 0],
        ],
        "cameTrue",
        HUE.before,
        0.07,
      ),
      word("cameTrueIs", "right", [-6.45, -0.09], SMALL, "right"),
      ...years([1970, 1980, 1990, 2000, 2010, 2020]).map(([y, t]) =>
        word(`for${y}`, t, [onPanel(MADE_PANEL, y, 0)[0], -2.5], SMALL),
      ),
      word("forIs", "for the year", [-6.3, -2.85], SMALL, "left"),
      ...PROJECTED.flatMap((m, i) => {
        const pts = m.for.map(([y]) => [y, 100 * offBy(m.made, y)] as const);
        const [y, n] = pts.at(-1)!;
        return [
          line(MADE_PANEL, pts, `made${m.made}`, MADE_HUES[i]!, 0.05),
          dots(
            pts.map(([a, b]) => [...onPanel(MADE_PANEL, a, b), 0.08] as const),
            MADE_HUES[i]!,
            { key: `made${m.made}Dots` },
          ),
          word(
            `made${m.made}Is`,
            `made in ${m.made}`,
            [
              onPanel(MADE_PANEL, y, n)[0] + (y === 2020 ? 0.05 : 0.18),
              onPanel(MADE_PANEL, y, n)[1] +
                (y !== 2020 ? -0.09 : n > 0 ? 0.17 : -0.36),
            ],
            SMALL,
            y === 2020 ? "right" : "left",
          ),
        ];
      }),
    ]),
    ...shown("newestUN", at(5), () => [
      ...axes(
        NEXT_PANEL,
        years([1950, 1975, 2000, 2023, 2050, 2075, 2100]),
        billions([0, 2, 4, 6, 8, 10]),
      ),
      line(
        NEXT_PANEL,
        WORLD.filter(([y]) => y >= 1950),
        "countedLine",
        HUE.cell,
      ),
      lines(
        NEWEST.slice(1).flatMap(([y, n], i) =>
          dashed(
            onPanel(NEXT_PANEL, NEWEST[i]![0], NEWEST[i]![1]),
            onPanel(NEXT_PANEL, y, n),
          ),
        ),
        0.055,
        { key: "expectedLine", stroke: HUE.model },
      ),
      dots([[...onPanel(NEXT_PANEL, 2023, 8092), 0.09]], HUE.cell, {
        key: "lastCount",
      }),
      word("countedIs", "estimated from counts", [-2.2, 0.6], 0.28, "right"),
      word("expectedIs", "expected in 2024", [3.6, 1.15], 0.28, "left"),
    ]),
    ...shown("ratesKey", at(3), () => [
      facets([box(-6.6, -2.94, -6.1, -2.82)], HUE.births, {
        key: "allBirthsKey",
      }),
      word("allBirthsIs", "births", [-5.95, -2.96], SMALL, "left"),
      facets([box(-4.6, -2.94, -4.1, -2.82)], HUE.deaths, {
        key: "allDeathsKey",
      }),
      word("allDeathsIs", "deaths", [-3.95, -2.96], SMALL, "left"),
    ]),
    note(
      "peopleNote",
      step < 0.7
        ? "From the UN's estimates of 2024 and, before 1950, from historians' (Our World in Data)."
        : step < 2
          ? "The UN's estimates of 2024. The dip around 1960 is the famine in China, in which tens of millions died."
          : step < 3
            ? "The average of each ten years (Our World in Data). Sweden has counted births and deaths since 1749."
            : step < 4
              ? "The UN's estimates of 2024. People moving in and out of a country aren't counted here."
              : "The UN's own figures, by way of Our World in Data. They are revised about every two years.",
    ),
  ];
};

// ----- "equations" ----------------------------------------------------------------------------------------

export const EQ_PANEL: Panel = {
  x: [-6.3, 0.6],
  y: [-2.15, 2.1],
  across: [0, 9],
  most: 450,
};
export const S_PANEL: Panel = { ...EQ_PANEL, across: [0, HOURS] };
export const ADDED_PANEL: Panel = {
  x: [-6.3, 4.6],
  y: [-1.5, 2.1],
  across: [0, 425],
  most: 75,
};
/** The equations start from the count at this hour. */
export const START = 4;
const LEFT_OUT = [
  "Time. Food eaten today is missed later, and the young take years to have young of their own.",
  "Ages. A crowd of the old and a crowd of the young don't grow alike.",
  "Other kinds: what hunts them, what they eat, and what makes them ill.",
  "Weather and luck. A hard winter can matter more than how many there are.",
  "K itself. It is one number here, and in nature it moves.",
] as const;
const eq = (tex: string, key: string, at: Vec, size: number): Element =>
  math(tex, { key, at, size, align: "center", valign: "middle", fill: AXIS });
const beside = (
  p: Panel,
  run: Run,
  f: (t: number) => number,
  key: string,
): Element[] => [
  ...axes(
    p,
    plain(p.across[1] === 9 ? [0, 3, 6, 9] : [0, 6, 12, 18, 24]),
    plain([0, 200, 400]),
  ),
  word("cellsIs", "cells", [p.x[0], p.y[1] + 0.25], SMALL, "left"),
  word("hoursIs", "hours", [p.x[1], p.y[0] - 0.68], SMALL, "right"),
  dots(
    hourly(run)
      .filter(([h]) => Number.isInteger(h))
      .map(([h, n]) => [...onPanel(p, h, n), 0.085] as const),
    HUE.cell,
    { key: `${key}Cells` },
  ),
  line(
    p,
    Array.from({ length: 81 }, (_, i) => lerp(START, p.across[1], i / 80)).map(
      (t) => [t, f(t)] as const,
    ),
    `${key}Line`,
    HUE.model,
    0.055,
  ),
];
/** The two equations, started from the cells counted at hour 4. */
export const byExponential = (t: number): number =>
  countAt(runOf(FREE), START) * libm.exp(RATE * (t - START));
export const byLogistic = (t: number): number =>
  logistic(t - START, countAt(runOf(LIMITED), START), RATE, holds(ROOM));
const addedAt = (n: number): number => RATE * n * (1 - n / holds(ROOM));
const equations = (step: number): Element[] => {
  const last = LAST.equations;
  const a = ADDED_PANEL;
  const k = holds(ROOM);
  return [
    ...shown("exponential", only(step, 0, last), () => [
      ...beside(EQ_PANEL, runOf(FREE), byExponential, "exponential"),
      eq("\\frac{dN}{dt} = r N", "growthRule", [4.2, 1.55], 0.5),
      eq("N = N_0\\, e^{r t}", "growthSum", [4.2, 0.35], 0.46),
      eq(
        "\\frac{\\ln 2}{r} = 1 \\text{ hour}",
        "doublingRule",
        [4.2, -0.85],
        0.42,
      ),
      word(
        "rIs",
        `r: growth for each one, here ${fixed(RATE, 2)} an hour`,
        [1.5, -1.75],
        0.28,
        "left",
      ),
      word(
        "rToo",
        "ln 2 over r is the doubling time",
        [1.5, -2.18],
        0.28,
        "left",
      ),
    ]),
    ...shown("logistic", only(step, 1, last), () => [
      ...beside(S_PANEL, runOf(LIMITED), byLogistic, "logistic"),
      lines(dashed(onPanel(S_PANEL, 0, k), onPanel(S_PANEL, HOURS, k)), 0.03, {
        key: "capacity",
      }),
      eq(
        "\\frac{dN}{dt} = r N \\left(1 - \\frac{N}{K}\\right)",
        "logisticRule",
        [4.3, 1.1],
        0.5,
      ),
      word(
        "kIs",
        `K: the carrying capacity, here ${k}`,
        [1.5, -0.35],
        0.28,
        "left",
      ),
      word("kToo", "r: the same as before", [1.5, -0.8], 0.28, "left"),
      word(
        "kAlso",
        "The cells waver, since each has its own luck.",
        [1.5, -1.6],
        0.28,
        "left",
      ),
    ]),
    ...shown("added", only(step, 2, last), () => [
      lines(
        [
          [
            [a.x[0], a.y[1] + 0.1],
            [a.x[0], onPanel(a, 0, -25)[1]],
          ],
          [onPanel(a, 0, 0), onPanel(a, 425, 0)],
          ...[0, 20, 40, 60].map((n): Vec[] => [
            [a.x[0] - 0.08, onPanel(a, 0, n)[1]],
            [a.x[0], onPanel(a, 0, n)[1]],
          ]),
        ],
        0.025,
        { key: "axes" },
      ),
      ...[0, 20, 40, 60].map((n) =>
        word(
          `added${n}`,
          `${n}`,
          [a.x[0] - 0.15, onPanel(a, 0, n)[1] - 0.09],
          SMALL,
          "right",
        ),
      ),
      word(
        "addedIs",
        "added in an hour",
        [a.x[0], a.y[1] + 0.25],
        SMALL,
        "left",
      ),
      facets(
        counted(0, 16).map((i) => {
          const n = 12.5 + 25 * i;
          const [x, y] = onPanel(a, n, addedAt(n));
          const foot = onPanel(a, 0, 0)[1];
          return box(x - 0.2, Math.min(y, foot), x + 0.2, Math.max(y, foot));
        }),
        HUE.model,
        { key: "addedBars" },
      ),
      word(
        "halfK",
        `most at half of K, about ${Math.round(k / 2)}`,
        [onPanel(a, k / 2, 0)[0], onPanel(a, 0, addedAt(k / 2))[1] + 0.15],
        0.28,
      ),
      word(
        "atK",
        `K: ${k}`,
        [onPanel(a, k, 0)[0] + 0.2, onPanel(a, 0, 0)[1] + 0.35],
        0.28,
        "left",
      ),
      word(
        "byN",
        "by how many there are, 0 to 425",
        [a.x[0] + 0.15, onPanel(a, 0, 0)[1] - 0.38],
        SMALL,
        "left",
      ),
    ]),
    ...shown("leftOut", from(step, 3), () => [
      facets(
        LEFT_OUT.map((_, i) =>
          box(-7.3, 1.55 - 0.95 * i, 7.3, 2.25 - 0.95 * i),
        ),
        HUE.pale,
        { key: "missing" },
      ),
      ...LEFT_OUT.map((s, i) =>
        word(`out${i}`, s, [-7, 1.81 - 0.95 * i], 0.28, "left", INK),
      ),
    ]),
    note(
      "equationsNote",
      "The logistic equation is from Pierre Verhulst, 1838. Raymond Pearl and Lowell Reed found it again in 1920.",
    ),
  ];
};

// ----- "strategies" ---------------------------------------------------------------------------------------

/** The two as their own drawings build them (rigs/specs), without what is too fine to see here. */
export const BUILDS = {
  elephant: {
    legs: "long",
    head: "round",
    ears: "fan",
    feet: "toes",
    toes: 4,
    tail: "tuft",
    trunk: true,
    tusks: true,
    modeled: true,
    folds: true,
    gape: 24,
    proportions: {
      height: 1.75,
      length: 1.35,
      girth: 1.55,
      neck: 0.72,
      neckWidth: 1.9,
      head: 1.75,
      snout: 1,
      jaw: 1,
      tail: 1,
      tailWidth: 0.8,
      limbs: 2,
      taper: 0.05,
      withers: 0.02,
      croup: 0.05,
      sway: 0.1,
      belly: 0,
      arch: 0.1,
      ears: 0.78,
      eyes: 0.5,
      rise: 52,
      tilt: 8,
    },
    color: "#8d8983",
    accent: "#4a4744",
    walks: { lag: 0.19, down: 0.7 },
    runs: "singlefoot",
  },
  salmon: {
    body: "fusiform",
    tail: "truncate",
    dorsal: "single",
    adipose: true,
    markings: "spots",
    marks: 26,
    proportions: {
      length: 1.15,
      depth: 0.92,
      head: 0.95,
      mouth: 1.5,
      snout: 1.15,
      dorsal: 0.9,
      tail: 0.95,
    },
    color: "#c3ccd0",
    back: "#4f6670",
    belly: "#f2f2ee",
    fins: "#8a979e",
    accent: "#1f2428",
    fringe: "#2a3034",
    iris: "#cfd3c8",
  },
} as const;
const EGG = "#f2a274";
const PER_DOT = 10;
export const eggAt = (i: number): Vec => [
  -7.2 + 0.131 * (i % 50),
  0.45 - 0.16 * Math.floor(i / 50),
];
const OLD_IDEA = [
  [
    "The idea",
    "Where there is room, those with many young do best. Where it is crowded, those with few do.",
  ],
  [
    "The trouble",
    "By the early 1980s it was seen as out of date. Who dies, and at what age, explained more.",
  ],
  [
    "Now",
    "So that comes first, with food and crowding as part of it. Guppies in Trinidad are explained this way.",
  ],
] as const;
const strategies = (step: number): Element[] => {
  const both = 1 - ramp(step, 1.05, 1.35);
  const live = Math.min(from(step, 1), both);
  return [
    ...shown("salmon", both, () => [
      group(
        { key: "salmonFish", at: [-4.1, 1.6], scale: 0.95 },
        borrowed("population salmon", Fish, BUILDS.salmon),
      ),
    ]),
    ...shown("elephant", both, () => [
      group(
        { key: "mother", at: [2.9, 0.3], scale: 1.05 },
        borrowed("population elephant", Quadruped, BUILDS.elephant),
      ),
      group(
        { key: "calf", at: [5.9, -0.42], scale: 0.48 },
        borrowed("population calf", Quadruped, {
          ...BUILDS.elephant,
          tusks: false,
        }),
      ),
    ]),
    ...shown("eggs", both, () => [
      dots(
        counted(0, EGGS / PER_DOT - 1).map((i) => [...eggAt(i), 0.05] as const),
        EGG,
        { key: "eggDots" },
      ),
    ]),
    ...shown("youngIs", only(step, 0, LAST.strategies) * both, () => [
      word("eggsIs", `${whole(EGGS)} eggs`, [-3.95, -2.45], 0.28),
      word("calfIs", `one calf every ${CALF_EVERY} years`, [4.2, -2.45], 0.28),
    ]),
    ...shown("twoLive", live, () => [
      word(
        "salmonTwo",
        `2 in ${whole(EGGS)}: a fifth of one dot`,
        [-3.95, -2.45],
        0.28,
      ),
      dots(
        counted(2, CALVES_BY_50 - 1).map(
          (i) => [4.2 + 0.36 * (i - 4), -1.75, 0.12] as const,
        ),
        HUE.before,
        { key: "calvesLost" },
      ),
      dots(
        counted(0, 1).map((i) => [4.2 + 0.36 * (i - 4), -1.75, 0.12] as const),
        HUE.young,
        { key: "calvesLive" },
      ),
      word(
        "elephantTwo",
        `2 in about ${CALVES_BY_50}, if she lives to 50`,
        [4.2, -2.45],
        0.28,
      ),
    ]),
    ...shown("rAndK", from(step, 2), () => [
      facets(
        OLD_IDEA.map((_, i) =>
          box(-7.3, 0.95 - 1.45 * i, 7.3, 2.05 - 1.45 * i),
        ),
        HUE.pale,
        { key: "ideas" },
      ),
      ...OLD_IDEA.flatMap(([a, b], i) => [
        word(`idea${i}`, a, [-7.05, 1.55 - 1.45 * i], 0.32, "left", INK),
        word(`idea${i}Is`, b, [-7.05, 1.13 - 1.45 * i], 0.27, "left", INK),
      ]),
    ]),
    note(
      "strategiesNote",
      step < 1.5
        ? "Averages (NOAA Fisheries; Moss 2001). Not to scale: the fish is drawn far too large."
        : "After a review of 2002 (Reznick, Bryant and Bashey).",
    ),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface GrowthBuild {
  readonly shows: GrowthView;
  readonly step: number;
  /** How far through the 24 hours "limits" is, 0 to 100; as its step says unless given. */
  readonly time?: number | undefined;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step, time }: GrowthBuild): Element[] => {
  switch (shows) {
    case "doubling":
      return doubling(step);
    case "limits":
      return limits(step, time);
    case "reindeer":
      return reindeer(step);
    case "ages":
      return ages(step);
    case "people":
      return people(step);
    case "equations":
      return equations(step);
    default:
      return strategies(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "cells",
  "ifItWentOn",
  "herdCounts",
  "before",
  "herdYoung",
  "ageShape",
  "bornAndDied",
  "worldCount",
  "growthRate",
  "sweden",
  "countries",
  "ratesKey",
  "projections",
  "newestUN",
  "exponential",
  "logistic",
  "added",
  "leftOut",
  "salmon",
  "elephant",
  "eggs",
  "rAndK",
];
const INKED = [
  "older",
  "newest",
  "cards",
  "herdCounts",
  "sixThousand",
  "calvesBars",
  "otherAges",
  "parentAges",
  "birthsNow",
  "deathsNow",
  "worldCounts",
  "rateArea",
  "swedenGap",
  ...COUNTRIES.map((c) => `${c.name.toLowerCase()}Gap`),
  ...PROJECTED.map((m) => `made${m.made}Dots`),
  "allBirthsKey",
  "allDeathsKey",
  "lastCount",
  "exponentialCells",
  "logisticCells",
  "addedBars",
  "missing",
  "eggDots",
  "ideas",
];
export const drawGrowth = (b: GrowthBuild): Element[] => [
  group(
    { key: "populationGrowth", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const GROWTH_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function growthAnchors(b: GrowthBuild): Record<string, Vec> {
  const { shows, step } = b;
  switch (shows) {
    case "doubling": {
      const hour = between(HOUR_STOPS.doubling, step);
      return {
        firstCell: seatAt(0),
        ...(step < 3.3
          ? {
              lineEnd: onPanel(
                FREE_PANEL,
                hour,
                countAt(runOf(FREE), hour),
                ramp(step, 2.35, 2.9),
              ),
            }
          : {}),
      };
    }
    case "limits":
      return { firstCell: seatAt(0) };
    case "reindeer":
      return { herdPeak: onPanel(HERD_PANEL, ...HERD[2]) };
    case "ages":
      return { parents: [AGE_BARS.x, AGE_BARS.y + 5.5 * AGE_BARS.each] };
    default:
      return {};
  }
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: GrowthView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  cells: VIEW("doubling", ', the default, and with "limits"'),
  newest: VIEW("doubling", ', the default, after step 0, and with "limits"'),
  dish: VIEW("doubling", ', the default, and with "limits"'),
  countChart: VIEW("doubling", ", the default, before step 4"),
  logScale: VIEW("doubling", ", the default, at step 3"),
  ifItWentOn: VIEW("doubling", ", the default, at step 4"),
  birthsRule: VIEW("limits"),
  deathsRule: VIEW("limits"),
  holdsAt: VIEW("limits", " from step 2"),
  meet: VIEW("limits", " from step 2"),
  unchanged: VIEW("limits", " at steps 3 and 4"),
  herdCounts: VIEW("reindeer"),
  herdGrowth: VIEW("reindeer"),
  herdYoung: VIEW("reindeer", " at step 2"),
  ageShape: VIEW("ages"),
  parentAges: VIEW("ages"),
  crowdLine: VIEW("ages"),
  bornAndDied: VIEW("ages"),
  worldCount: VIEW("people", " at step 0"),
  growthRate: VIEW("people", " at step 1"),
  sweden: VIEW("people", " at step 2"),
  countries: VIEW("people", " at step 3"),
  projections: VIEW("people", " at step 4"),
  newestUN: VIEW("people", " at step 5"),
  exponential: VIEW("equations", " at step 0"),
  logistic: VIEW("equations", " at step 1"),
  added: VIEW("equations", " at step 2"),
  leftOut: VIEW("equations", " at step 3"),
  salmon: VIEW("strategies", " until step 1"),
  elephant: VIEW("strategies", " until step 1"),
  eggs: VIEW("strategies", " until step 1"),
  rAndK: VIEW("strategies", " at step 2"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "doubling" cells in a dish, each one drawn, and the same count on a log scale; "limits" the same cells where births and deaths meet, and overshoot; "reindeer" St. Matthew Island, and how well its story is known; "ages" why a crowd grows after births fall; "people" the world's numbers, the demographic transition and the UN's projections; "equations" the exponential and the logistic; "strategies" many young or few. */
  shows: z.enum(GROWTH_VIEWS).default("doubling"),
  /** "doubling": 0 one cell, 1 five hours, 2 nine hours, 3 a log scale, 4 if it went on. "limits": 0 plenty, 1 running short, 2 carrying capacity, 3 it moves, 4 overshoot. "reindeer": 0 the counts, 1 the story, 2 what is disputed. "ages": 0 four children each, 1 two, 2 after 30 years, 3 after 65, 4 the world. "people": 0 since 1700, 1 growth slowing, 2 Sweden, 3 four countries, 4 past projections, 5 the newest. "equations": 0 doubling, 1 the logistic, 2 fastest in the middle, 3 what is left out. "strategies": 0 many or few, 1 both hold steady, 2 r and K. The first unless given. */
  step: z.number().default(0),
  /** How far through its 24 hours "limits" is, 0 to 100: it plays them. Where its step stands unless given. */
  time: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): GrowthBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  if (p.time !== undefined && p.shows !== "limits") {
    throw new RenderError(
      `"time" goes with "shows": "limits", and not "${p.shows}", where "step" moves it on`,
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
    time: p.time === undefined ? undefined : clamp(p.time, 0, 100),
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const PopulationGrowth = component({
  describe:
    "How populations grow: cells doubling in a dish, carrying capacity, overshoot, a real reindeer crash, the shape of ages, the world's people and projections, and the equations.",
  props,
  presets: "asset",
  render: (p: Props) => drawGrowth(buildOf(p)),
  anchors: (p: Props) => growthAnchors(buildOf(p)),
  bounds: () => GROWTH_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawGrowth(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
