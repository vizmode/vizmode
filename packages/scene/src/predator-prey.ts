/**
 * How hares and the lynx that hunt them rise and fall together
 * (notebooks/assets.md, "Hares and lynx"), in five views, by "shows":
 *
 * - "cycle": one real turn of it, as counted at Kluane Lake in the Yukon,
 *   cause by cause (0 to 4);
 * - "lag": three turns, and why the lynx's peak comes later (0 to 2);
 * - "furs": the skins sold to the Hudson's Bay Company, and what they
 *   can't say (0 to 3);
 * - "model": Lotka and Volterra's two rules in words, as equations, and
 *   the loop they make (0 to 4);
 * - "fences": what happened to hares where hunters were kept out, where
 *   food was added, and where both were (0 to 4).
 *
 * The animals on the ground, the dots on the lines and the numbers beside
 * them come from one state, `kluaneAt`. The model's loop is worked out
 * from its two equations, and nothing in it is drawn by hand.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, math, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { asOne } from "./food-web.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { hashed, oval } from "./plant-geom.ts";
import { Quadruped } from "./quadruped.ts";
import { drawnKeys } from "./unseen.ts";

export const PREY_VIEWS = ["cycle", "lag", "furs", "model", "fences"] as const;
export type PreyView = (typeof PREY_VIEWS)[number];
export const LAST: Readonly<Record<PreyView, number>> = {
  cycle: 4,
  lag: 2,
  furs: 3,
  model: 4,
  fences: 4,
};

export const HUE = {
  hare: "#c07a3a",
  lynx: "#4b82b4",
  ground: "#a9b98a",
  tree: "#5d7f5a",
  trunk: "#7b5b3e",
  card: "#8f8577",
  fence: "#8a7f73",
  food: "#b98a4a",
  other: "#8d63c8",
} as const;

const SMALL = 0.25;
type Kind = "hares" | "lynx";
const HUES: Readonly<Record<Kind, string>> = {
  hares: HUE.hare,
  lynx: HUE.lynx,
};

// ----- What was counted -------------------------------------------------------------------------------

/** One count a year, from `from` on. */
export interface Counted {
  readonly from: number;
  readonly n: readonly number[];
}
/**
 * Snowshoe hares per square kilometer at Kluane Lake each spring, on
 * plots left alone; and lynx tracks on 100 km of trail a night, the
 * winter that ended that year (Krebs 2011, by the two tables it goes
 * with).
 */
export const KLUANE: Readonly<Record<Kind, Counted>> = {
  hares: {
    from: 1988,
    n: [
      52.2, 93.1, 151.4, 101.9, 29.5, 9.2, 6.5, 12.8, 51.5, 76.7, 193, 131.6,
      21.3, 3.3, 1.7, 11, 32.1, 37.1, 92.5, 77.7, 32.7, 29.5, 7.1, 7.1, 3.3,
      12.5, 21.2,
    ],
  },
  lynx: {
    from: 1988,
    n: [
      7.92, 13.85, 22.4, 53.89, 35.8, 13.78, 4.57, 10.52, 14.79, 27.25, 53.87,
      82.41, 72.68, 2.62, 2.89, 5.36, 6.38, 11.43, 21.59, 39.36, 16.24, 21.34,
      21.98, 15.97, 14.31, 18.72, 17.5,
    ],
  },
};
/**
 * Skins in the Hudson's Bay Company's trade, in thousands, from 1845 to
 * 1903 (the table "pelt" of Hyndman's tsibbledata). It runs on to 1935,
 * but after 1903 its hares are from questionnaires.
 */
export const FURS: Readonly<Record<Kind, Counted>> = {
  hares: {
    from: 1845,
    n: [
      19.58, 19.6, 19.61, 11.99, 28.04, 58, 74.6, 75.09, 88.48, 61.28, 74.67,
      88.06, 68.51, 32.189, 12.64, 21.49, 30.35, 2.18, 152.65, 148.36, 85.81,
      41.41, 14.75, 2.28, 5.91, 9.95, 10.44, 70.64, 50.12, 50.13, 101.25, 97.12,
      86.51, 72.17, 38.32, 10.11, 7.74, 9.67, 43.12, 52.21, 134.85, 134.86,
      103.79, 46.1, 15.03, 24.2, 41.65, 52.34, 53.78, 70.4, 85.81, 56.69, 16.59,
      6.16, 2.3, 12.82, 4.72, 4.73, 37.22,
    ],
  },
  lynx: {
    from: 1845,
    n: [
      30.09, 45.15, 49.15, 39.52, 21.23, 8.42, 5.56, 5.08, 10.17, 19.6, 32.91,
      34.38, 29.59, 21.3, 13.69, 7.65, 4.08, 4.09, 14.33, 38.22, 60.78, 70.77,
      72.77, 42.68, 16.39, 9.83, 5.8, 5.26, 18.91, 30.95, 31.18, 46.34, 45.77,
      44.15, 36.33, 12.03, 12.6, 18.34, 35.14, 43.77, 65.69, 79.35, 51.65,
      32.59, 22.45, 16.16, 14.12, 20.38, 33.33, 46, 51.41, 46.43, 33.68, 18.01,
      8.86, 7.13, 9.47, 14.86, 31.47,
    ],
  },
};

/** What was counted in a year, and between two years in between. */
export function countOf(c: Counted, year: number): number {
  const t = clamp((year - c.from) / (c.n.length - 1)) * (c.n.length - 1);
  const i = Math.min(Math.floor(t), c.n.length - 2);
  return lerp(c.n[i]!, c.n[i + 1]!, t - i);
}
/** The years the turn is stopped at: few of both, hares' peak, lynx's peak, few again, hares back. */
export const STOPS = [1994, 1998, 1999, 2001, 2006] as const;
export function kluaneAt(step: number): Record<Kind | "year", number> {
  const i = Math.min(Math.floor(step), STOPS.length - 2);
  const year = lerp(STOPS[i]!, STOPS[i + 1]!, step - i);
  return {
    year,
    hares: countOf(KLUANE.hares, year),
    lynx: countOf(KLUANE.lynx, year),
  };
}
/** An animal is drawn for every ten counted, or part of ten. */
export const EACH = 10;
export const drawnOf = (n: number): number => Math.ceil(n / EACH);

/** Each peak of the hares and the lynx's that followed it. */
export const KLUANE_PEAKS = [
  [1990, 1991],
  [1998, 1999],
  [2006, 2007],
] as const;
export const FUR_PEAKS = [
  [1853, 1856],
  [1863, 1867],
  [1875, 1876],
  [1886, 1886],
  [1895, 1895],
] as const;

/** How many times as many hares as on plots left alone, over the years of the peak and the fall (Krebs and others 1995). */
export const FENCES = [
  { key: "leftAlone", said: "left alone", times: 1, fence: false, food: false },
  {
    key: "fenced",
    said: "hunters kept out",
    times: 2,
    fence: true,
    food: false,
  },
  { key: "fed", said: "food added", times: 3, fence: false, food: true },
  { key: "both", said: "both", times: 11, fence: true, food: true },
] as const;

// ----- The model --------------------------------------------------------------------------------------

/** Hares and lynx, 1 being the number at which neither changes. */
export type Pair = readonly [hares: number, lynx: number];
/** Lotka and Volterra's two rules, with every rate at 1. */
export const change = ([h, l]: Pair): Pair => [h - h * l, h * l - l];
/** A step of the fourth-order Runge-Kutta method. */
function onward(p: Pair, dt: number): Pair {
  const by = (k: Pair, f: number): Pair => [p[0] + f * k[0], p[1] + f * k[1]];
  const a = change(p);
  const b = change(by(a, dt / 2));
  const c = change(by(b, dt / 2));
  const d = change(by(c, dt));
  return [
    p[0] + (dt / 6) * (a[0] + 2 * b[0] + 2 * c[0] + d[0]),
    p[1] + (dt / 6) * (a[1] + 2 * b[1] + 2 * c[1] + d[1]),
  ];
}
export interface Loop {
  /** How long once around takes, in the model's own time. */
  readonly lasts: number;
  /** Evenly spaced in time, the last where the first was. */
  readonly at: readonly Pair[];
}
export const POINTS = 240;
const FINE = 0.002;
/** Once around from as many of each, `start`, both few. */
export function loopFrom(start: number): Loop {
  let p: Pair = [start, start];
  let t = 0;
  // Hares lead, then lynx; both are as few again when lynx no longer do.
  let led = false;
  for (;;) {
    const next = onward(p, FINE);
    const [was, is] = [p[1] - p[0], next[1] - next[0]];
    led ||= is > 0;
    if (led && is <= 0) {
      t += (FINE * was) / (was - is);
      break;
    }
    p = next;
    t += FINE;
  }
  const at: Pair[] = [[start, start]];
  const within = 20;
  for (let i = 0; i < POINTS; i++) {
    let q = at[i]!;
    for (let k = 0; k < within; k++) {
      q = onward(q, t / (POINTS * within));
    }
    at.push(q);
  }
  return { lasts: t, at };
}
/** The loop that is followed, and two from other beginnings. */
export const STARTS = [0.3, 0.5, 0.2] as const;
const kept = new Map<number, Loop>();
export function loop(start: number): Loop {
  const l = kept.get(start) ?? loopFrom(start);
  kept.set(start, l);
  return l;
}
/** Where on a loop, `u` of the way around in time. */
export function along(l: Loop, u: number): Pair {
  const t = clamp(u) * POINTS;
  const i = Math.min(Math.floor(t), POINTS - 1);
  const [a, b] = [l.at[i]!, l.at[i + 1]!];
  return [lerp(a[0], b[0], t - i), lerp(a[1], b[1], t - i)];
}

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<Record<PreyView, readonly Said[]>> = {
  cycle: [
    [
      "Few hares, few lynx",
      "At Kluane Lake in the Yukon, people count both every year. In 1994 there were few of either.",
      "Hares eat twigs and plants. Lynx live mostly on hares.",
    ],
    [
      "More hares feed more lynx",
      "With few hunters around, and three or four litters a summer, there are about 30 times as many hares by 1998.",
      "Well-fed lynx raise more young, so their numbers climb too.",
    ],
    [
      "More lynx eat more hares",
      "By 1999 the hares are going down, and the lynx are still going up.",
      "Lynx are not alone: coyotes, owls and hawks hunt the same hares.",
    ],
    [
      "Fewer hares starve lynx",
      "By 2001 there is 1 hare for every 58 at the peak.",
      "Hungry lynx stop raising young. Many walk away to look for food, and many die.",
    ],
    [
      "Fewer lynx, and the hares come back",
      "With few hunters left, the hares climb again. This peak, in 2006, was half as high.",
      "Then it goes around again, about every ten years.",
    ],
  ],
  lag: [
    [
      "Lynx follow the hares",
      "The same place for 27 years. Both lines go up and down, but not at the same time.",
      "Look for each top of the upper line, and then for the next one below it.",
    ],
    [
      "The lynx peak comes later",
      "Three times the hares peaked, and each time the lynx did a year after.",
      "Being behind like this is called a lag. Other studies find one or two years.",
    ],
    [
      "Why the lynx are late",
      "When hares start to fall there are still plenty. In 1999 there were about 20 times as many as in 1994,",
      "enough for lynx to go on raising young for another winter. They fall once food is short.",
    ],
  ],
  furs: [
    [
      "The old record: furs",
      "The Hudson's Bay Company bought furs in Canada for centuries, and it kept its books.",
      "These are the skins of hares and lynx in its trade each year, in thousands.",
    ],
    [
      "These are skins, not animals",
      "A skin was counted when somebody trapped an animal and sold it. Nobody counted the living ones.",
      "Hungry lynx walk into traps more often, so the most skins can come after the most lynx.",
    ],
    [
      "Two lines from different places",
      "The hares and the lynx here were not from the same parts of Canada, which may be why the lag jumps around.",
      "Published versions don't agree either. After 1903 the hares come from questionnaires, so this stops there.",
    ],
    [
      "What the furs do show",
      "The books of lynx furs cover 206 years, and they rose and fell about every 9.6 years all the way.",
      "So the cycle is real and old. For which animal goes first, a count of the living is better.",
    ],
  ],
  model: [
    [
      "Two rules for hares and lynx",
      "A century ago Alfred Lotka and Vito Volterra each asked: what if there were only these two rules?",
      "That is a model: a made-up world, simple enough to work out.",
    ],
    [
      "The same rules as equations",
      "H is how many hares, L how many lynx. The left side is how fast each one changes.",
      "The letters a, b, c and d are fixed numbers: how fast each is born, eaten or dies.",
    ],
    [
      "Follow the dot",
      "Farther right is more hares, and higher up is more lynx. Start with few of both.",
      "While there are few lynx, hares go up. While there are few hares, lynx go down.",
    ],
    [
      "It goes around forever",
      "The dot ends where it began, so everything happens again. Nobody put the cycle in: it comes from the rules.",
      "The lynx peak after the hares here too.",
    ],
    [
      "What the model leaves out",
      "Its hares never run out of food. It has no owls or coyotes, no winter, and nowhere to walk away to.",
      "And every beginning has a loop of its own, small or large, that it never leaves. Real hares aren't like that.",
    ],
  ],
  fences: [
    [
      "Is it really the lynx?",
      "To find out, change one thing at a time. For eight years people did, on plots a kilometer square.",
      "The first was left alone, to compare with.",
    ],
    [
      "Keep the hunters out: twice as many",
      "An electric fence kept out lynx and coyotes. Hares could slip through, and owls and hawks fly over.",
      "As hares peaked and fell, there were twice as many inside.",
    ],
    [
      "Add food: three times as many",
      "Here hunters came and went, and the hares were given extra food all year.",
      "So food matters too. The simple story leaves it out.",
    ],
    [
      "Do both: 11 times as many",
      "Two times three is six, and this was 11.",
      "So food and hunters don't just add up. Each makes the other matter more.",
    ],
    [
      "How sure is it?",
      "That hunters matter: quite sure. Of every 100 hares that died, they took 95, and being chased may cut births.",
      "That it must be lynx: no. Hares cycle on an island without any. How much food matters is still debated.",
    ],
  ],
};

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const written = (shows: PreyView, step: number): Element[] =>
  SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");

// ----- The animals ------------------------------------------------------------------------------------

/** As their own drawings build them (rigs/specs), without what is too fine to see here. */
export const BUILDS = {
  hares: {
    legs: "short",
    head: "round",
    ears: "long",
    tail: "stub",
    feet: "paws",
    whiskers: true,
    modeled: true,
    teeth: "incisors",
    muzzleEnd: "pad",
    noseColor: "#a07a70",
    gape: 18,
    earTips: "#453c36",
    proportions: {
      height: 1.42,
      length: 0.82,
      girth: 1,
      neck: 0.78,
      neckWidth: 1,
      head: 0.9,
      snout: 0.5,
      jaw: 1.2,
      muzzle: 1.05,
      tail: 0.85,
      tailWidth: 1.15,
      limbs: 1.05,
      taper: 0.3,
      belly: -0.04,
      croup: 0.26,
      withers: -0.14,
      sway: -0.2,
      arch: 0,
      profile: 0.1,
      ears: 1,
      eyes: 1.2,
      rise: 50,
      tilt: 8,
      carriage: 60,
      hindFeet: 1.4,
    },
    accent: "#ddd5c8",
    color: "#8a6a4c",
    winterColor: "#f4f3ef",
    belly: "#f0ece4",
    gait: "hop",
    underside: "tapered",
  },
  lynx: {
    legs: "long",
    head: "round",
    ears: "pointy",
    tail: "brush",
    feet: "paws",
    whiskers: true,
    modeled: true,
    muzzleEnd: "pad",
    iris: "#c9a24a",
    gape: 36,
    earTips: "#4a423c",
    earTufts: true,
    cheekRuff: "#e4dccf",
    tailTip: "#4a423c",
    proportions: {
      height: 1.2,
      length: 1.02,
      girth: 1,
      neck: 0.85,
      neckWidth: 1,
      head: 0.98,
      snout: 0.42,
      jaw: 1.05,
      muzzle: 0.95,
      tail: 0.34,
      tailWidth: 1.1,
      limbs: 1.25,
      taper: 0.35,
      belly: 0,
      croup: 0.14,
      withers: -0.02,
      sway: 0,
      arch: 0.1,
      profile: -0.12,
      ears: 0.95,
      eyes: 1.05,
      rise: 48,
      tilt: 6,
      carriage: -10,
      flex: 1.1,
    },
    color: "#b3a58f",
    accent: "#5d5145",
    belly: "#ebe4d8",
    muzzleColor: "#efe8dc",
    walks: { lag: 0.25, down: 0.65 },
    underside: "tapered",
    runs: "rotary",
  },
} as const;
/** Each one's box as its own drawing has it: left, foot, right. */
const BOXES: Readonly<Record<Kind, readonly [number, number, number]>> = {
  hares: [-1.13, -0.73, 1.41],
  lynx: [-1.35, -1.11, 1.47],
};
/** A lynx's head and body are about twice a hare's, and so they are here. */
const SIZE: Readonly<Record<Kind, number>> = { hares: 0.28, lynx: 0.42 };
const FINE_PARTS = new Set(["whiskers", "toe0", "toe1", "lid"]);
const plainer = (all: readonly Element[]): Element[] =>
  all
    .filter((e) => e.key === undefined || !FINE_PARTS.has(e.key))
    .map((e) =>
      e.kind === "group" ? { ...e, children: plainer(e.children) } : e,
    );
/** An animal with its foot at a place and centered on it. */
const beast = (
  key: string,
  a: Kind,
  [x, y]: Vec,
  grown = 1,
  left = false,
): Element => {
  const s = SIZE[a] * grown;
  const [x0, foot, x1] = BOXES[a];
  const way = left ? -1 : 1;
  return group(
    {
      key,
      at: [x - (way * s * (x0 + x1)) / 2, y - s * foot],
      scale: left ? [-s, s] : s,
    },
    borrowed(`predator and prey ${a}`, Quadruped, BUILDS[a], (all) =>
      asOne(plainer(all)),
    ),
  );
};
/** How much of the `i`th animal is there when there are `n` counted. */
export const hereOf = (n: number, i: number): number =>
  clamp((n / EACH - i) / 0.12);

const spruce = (key: string, [x, y]: Vec, tall: number): Element =>
  group({ key }, [
    facets(
      [box(x - 0.03 * tall, y, x + 0.03 * tall, y + 0.2 * tall)],
      HUE.trunk,
      { key: "trunk" },
    ),
    facets(
      [0, 1, 2].map((i) => {
        const half = (0.24 - 0.055 * i) * tall;
        const foot = y + (0.14 + 0.24 * i) * tall;
        return [
          [x - half, foot],
          [x + half, foot],
          [x, foot + 0.38 * tall],
        ];
      }),
      HUE.tree,
      { key: "needles" },
    ),
  ]);

/** An animal standing on a scrap of ground beside its line. */
const sign = (key: string, a: Kind, at: Vec): Element =>
  group({ key }, [
    facets([oval([at[0], at[1]], 0.62, 0.1, 24)], HUE.ground, { key: "turf" }),
    beast("animal", a, at, a === "hares" ? 1.1 : 0.95),
  ]);

// ----- Charts -----------------------------------------------------------------------------------------

export interface Panel {
  readonly kind: Kind;
  readonly counted: Counted;
  readonly years: readonly [number, number];
  readonly x: readonly [number, number];
  /** Its foot and how tall `most` is. */
  readonly y: number;
  readonly tall: number;
  readonly most: number;
}
export const onPanel = (p: Panel, year: number, n: number): Vec => [
  lerp(p.x[0], p.x[1], (year - p.years[0]) / (p.years[1] - p.years[0])),
  p.y + (p.tall * n) / p.most,
];
/** A panel's line as far as a year. */
const upTo = (p: Panel, until: number): Vec[] => {
  const whole = p.counted.n.flatMap((n, i): Vec[] => {
    const year = p.counted.from + i;
    return year >= p.years[0] && year <= Math.min(until, p.years[1])
      ? [onPanel(p, year, n)]
      : [];
  });
  const end = Math.min(until, p.years[1]);
  return Number.isInteger(end)
    ? whole
    : [...whole, onPanel(p, end, countOf(p.counted, end))];
};
const panel = (
  p: Panel,
  until: number,
  marks: readonly number[],
): Element[] => {
  const line = upTo(p, until);
  return [
    lines(
      [
        [
          [p.x[0], p.y],
          [p.x[1], p.y],
        ],
      ],
      0.025,
      { key: `${p.kind}Base` },
    ),
    lines(
      marks.map((m) => [
        [p.x[0] - 0.08, onPanel(p, p.years[0], m)[1]],
        [p.x[0], onPanel(p, p.years[0], m)[1]],
      ]),
      0.025,
      { key: `${p.kind}Ticks` },
    ),
    ...marks.map((m) =>
      word(
        `${p.kind}${m}`,
        `${m}`,
        [p.x[0] - 0.15, onPanel(p, p.years[0], m)[1] - 0.09],
        SMALL,
        "right",
      ),
    ),
    ...(line.length > 1
      ? [lines([line], 0.055, { key: `${p.kind}Line`, stroke: HUES[p.kind] })]
      : []),
  ];
};
const yearsUnder = (p: Panel, years: readonly number[]): Element[] => [
  lines(
    years.map((y) => {
      const [x, y0] = onPanel(p, y, 0);
      return [
        [x, y0],
        [x, y0 - 0.08],
      ];
    }),
    0.025,
    { key: "yearTicks" },
  ),
  ...years.map((y) =>
    word(`y${y}`, `${y}`, [onPanel(p, y, 0)[0], p.y - 0.35], SMALL),
  ),
];
/** Short dashes from one place to another. */
const dashed = (a: Vec, b: Vec): Vec[][] => {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.round(long / 0.16));
  const at = (t: number): Vec => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
  return Array.from({ length: n }, (_, i) => [at(i / n), at((i + 0.55) / n)]);
};

// ----- One turn ---------------------------------------------------------------------------------------

const FIELD = { x0: -7.4, x1: 0.95, y0: -1.85, y1: 2.72 };
/** Rows of the ground, so many across, each nudged off its place. */
const seat = (
  i: number,
  across: number,
  x: readonly [number, number],
  y: readonly [number, number],
  down: number,
  salt: number,
): Vec => {
  const row = Math.floor(i / across);
  const col = i % across;
  return [
    lerp(x[0], x[1], (col + 0.5 + 0.22 * (hashed(i, salt) - 0.5)) / across) +
      (row % 2 === 0 ? -0.09 : 0.09),
    lerp(y[0], y[1], down === 1 ? 0 : row / (down - 1)),
  ];
};
/** Filled from the middle out, so that few of them don't stand in a corner. */
const HARE_ORDER = [
  12, 6, 8, 2, 14, 11, 7, 13, 1, 17, 3, 5, 18, 9, 16, 10, 0, 4, 15, 19,
];
const LYNX_ORDER = [4, 0, 8, 2, 6, 5, 3, 1, 7];
export const hareAt = (i: number): Vec =>
  seat(HARE_ORDER[i]!, 5, [-7.35, -2.9], [-1.7, 1.15], 4, 11);
export const lynxAt = (i: number): Vec =>
  seat(LYNX_ORDER[i]!, 3, [-2.62, 0.78], [-1.7, 0.95], 3, 12);
export const TURN: Readonly<Record<Kind, Panel>> = {
  hares: {
    kind: "hares",
    counted: KLUANE.hares,
    years: [1994, 2006],
    x: [2.05, 7.1],
    y: 0.85,
    tall: 1.3,
    most: 200,
  },
  lynx: {
    kind: "lynx",
    counted: KLUANE.lynx,
    years: [1994, 2006],
    x: [2.05, 7.1],
    y: -1.45,
    tall: 1.3,
    most: 100,
  },
};
const CAUSES = [
  "More hares feed more lynx",
  "More lynx eat more hares",
  "Fewer hares starve lynx",
  "Fewer lynx: hares return",
] as const;
const CAUSE_Y = -2.42;
const causes = (step: number): Element[] => {
  const wide = 3.4;
  const gap = (14.85 - 4 * wide) / 3;
  const left = (i: number): number => -7.4 + i * (wide + gap);
  return [
    group({ key: "causes" }, [
      ...CAUSES.flatMap((s, i) => {
        const on = only(step, i + 1, 4);
        const hue = i === 0 || i === 3 ? HUE.hare : HUE.lynx;
        return [
          facets(
            [box(left(i), CAUSE_Y - 0.25, left(i) + wide, CAUSE_Y + 0.25)],
            HUE.card,
            { key: `box${i}`, opacity: 0.16 },
          ),
          ...shown(`on${i}`, on, () => [
            lines(
              [
                [
                  ...box(
                    left(i),
                    CAUSE_Y - 0.25,
                    left(i) + wide,
                    CAUSE_Y + 0.25,
                  ),
                  [left(i), CAUSE_Y - 0.25],
                ],
              ],
              0.06,
              { key: "edge", stroke: hue },
            ),
          ]),
          word(`cause${i + 1}`, s, [left(i) + wide / 2, CAUSE_Y - 0.09], SMALL),
        ];
      }),
      lines(
        [
          ...[0, 1, 2].flatMap((i) => {
            const x = left(i) + wide;
            return [
              [
                [x + 0.05, CAUSE_Y],
                [x + gap - 0.07, CAUSE_Y],
              ],
              [
                [x + gap - 0.17, CAUSE_Y + 0.09],
                [x + gap - 0.06, CAUSE_Y],
                [x + gap - 0.17, CAUSE_Y - 0.09],
              ],
            ] as Vec[][];
          }),
          // And around again, from the last to the first.
          [
            [left(3) + wide / 2, CAUSE_Y - 0.28],
            [left(3) + wide / 2, CAUSE_Y - 0.48],
            [left(0) + wide / 2, CAUSE_Y - 0.48],
            [left(0) + wide / 2, CAUSE_Y - 0.31],
          ],
          [
            [left(0) + wide / 2 - 0.09, CAUSE_Y - 0.4],
            [left(0) + wide / 2, CAUSE_Y - 0.3],
            [left(0) + wide / 2 + 0.09, CAUSE_Y - 0.4],
          ],
        ],
        0.035,
        { key: "around" },
      ),
    ]),
  ];
};
/** A count in words, to a whole one, or to a tenth under ten. */
export const countSaid = (n: number): string =>
  n < 9.95 ? n.toFixed(1) : `${Math.round(n)}`;
const cycle = (step: number): Element[] => {
  const now = kluaneAt(step);
  const herd = (a: Kind, at: (i: number) => Vec, most: number): Element =>
    group(
      { key: a },
      Array.from({ length: most }, (_, i) => i)
        .filter((i) => hereOf(now[a], i) > 0.02)
        .toSorted((i, k) => at(k)[1] - at(i)[1])
        .map((i) =>
          beast(
            `${a}${i}`,
            a,
            at(i),
            hereOf(now[a], i),
            hashed(i, 13) > (a === "hares" ? 0.6 : 0.35),
          ),
        ),
    );
  return [
    group({ key: "forest" }, [
      facets([box(FIELD.x0, FIELD.y0, FIELD.x1, 1.95)], HUE.ground, {
        key: "ground",
        opacity: 0.55,
      }),
      ...Array.from({ length: 11 }, (_, i) =>
        spruce(
          `spruce${i}`,
          [
            lerp(FIELD.x0 + 0.35, FIELD.x1 - 0.35, i / 10),
            1.9 + 0.08 * hashed(i, 14),
          ],
          0.62 + 0.22 * hashed(i, 15),
        ),
      ),
    ]),
    herd("hares", hareAt, 20),
    herd("lynx", lynxAt, 9),
    ...(["hares", "lynx"] as const).flatMap((a) => {
      const p = TURN[a];
      const [x, y] = onPanel(p, now.year, now[a]);
      return [
        ...panel(p, now.year, a === "hares" ? [0, 100, 200] : [0, 50, 100]),
        dots([[x, y, 0.13]], HUES[a], { key: `${a}Here` }),
        dots([[p.x[0] - 0.42, p.y + p.tall + 0.33, 0.1]], HUES[a], {
          key: `${a}Dot`,
        }),
        word(
          `${a}Said`,
          a === "hares"
            ? `hares per square kilometer: ${countSaid(now[a])}`
            : `lynx tracks per 100 km a night: ${countSaid(now[a])}`,
          [p.x[0] - 0.22, p.y + p.tall + 0.25],
          SMALL,
          "left",
        ),
      ];
    }),
    ...yearsUnder(
      TURN.lynx,
      TURN.lynx.years.filter((y) => Math.abs(y - now.year) > 1.6),
    ),
    lines(
      [
        [
          [onPanel(TURN.lynx, now.year, 0)[0], TURN.lynx.y],
          [onPanel(TURN.lynx, now.year, 0)[0], TURN.lynx.y - 0.1],
        ],
      ],
      0.04,
      { key: "nowTick" },
    ),
    word(
      "year",
      `${Math.round(now.year)}`,
      [onPanel(TURN.lynx, now.year, 0)[0], TURN.lynx.y - 0.37],
      0.3,
    ),
    ...causes(step),
    note(
      "cycleNote",
      "One animal for every 10 counted, or part of 10: hares themselves, but only the tracks of lynx. So the two can't be compared.",
    ),
  ];
};

// ----- The lag ----------------------------------------------------------------------------------------

export const THREE: Readonly<Record<Kind, Panel>> = {
  hares: {
    kind: "hares",
    counted: KLUANE.hares,
    years: [1988, 2014],
    x: [-5.0, 7.1],
    y: 0.55,
    tall: 1.75,
    most: 200,
  },
  lynx: {
    kind: "lynx",
    counted: KLUANE.lynx,
    years: [1988, 2014],
    x: [-5.0, 7.1],
    y: -2.35,
    tall: 1.75,
    most: 100,
  },
};
const paired = (
  two: Readonly<Record<Kind, Panel>>,
  marks: Readonly<Record<Kind, readonly number[]>>,
  said: Readonly<Record<Kind, readonly string[]>>,
): Element[] =>
  (["hares", "lynx"] as const).flatMap((a) => [
    sign(`${a}Sign`, a, [-6.65, two[a].y + 0.95]),
    ...said[a].map((s, i) =>
      word(
        `${a}Said${i}`,
        s,
        [-7.45, two[a].y + 0.55 - 0.32 * i],
        SMALL,
        "left",
      ),
    ),
    ...panel(two[a], two[a].years[1], marks[a]),
  ]);
/** From each peak of the hares down to the lynx's, and the years between. */
const behind = (
  two: Readonly<Record<Kind, Panel>>,
  peaks: readonly (readonly [number, number])[],
  say: (years: number) => string,
): Element[] => {
  const mid = (two.hares.y + two.lynx.y + two.lynx.tall) / 2 + 0.02;
  const tops = peaks.map(([h, l]) => ({
    hare: onPanel(two.hares, h, countOf(two.hares.counted, h)),
    lynx: onPanel(two.lynx, l, countOf(two.lynx.counted, l)),
    years: l - h,
  }));
  return [
    lines(
      tops.flatMap(({ hare, lynx }) => [
        ...dashed([hare[0], hare[1] - 0.12], [hare[0], mid]),
        ...dashed([lynx[0], mid], [lynx[0], lynx[1] + 0.12]),
      ]),
      0.03,
      { key: "drops" },
    ),
    lines(
      tops.flatMap(({ hare, lynx }) =>
        lynx[0] > hare[0]
          ? [
              [
                [hare[0], mid],
                [lynx[0], mid],
              ] as Vec[],
            ]
          : [],
      ),
      0.07,
      { key: "lateBy", stroke: HUE.other },
    ),
    dots(
      tops.map(({ hare }) => [...hare, 0.1] as const),
      HUE.hare,
      { key: "harePeaks" },
    ),
    dots(
      tops.map(({ lynx }) => [...lynx, 0.1] as const),
      HUE.lynx,
      { key: "lynxPeaks" },
    ),
    ...tops.map(({ lynx, years }, i) =>
      word(`late${i}`, say(years), [lynx[0] + 0.14, mid - 0.09], SMALL, "left"),
    ),
  ];
};
const lag = (step: number): Element[] => [
  ...shown("stillPlenty", ramp(step, 1.4, 1.8), () => [
    facets(
      KLUANE_PEAKS.map(([h, l]) =>
        box(
          onPanel(THREE.hares, h, 0)[0],
          THREE.lynx.y,
          onPanel(THREE.hares, l, 0)[0],
          THREE.hares.y + THREE.hares.tall,
        ),
      ),
      HUE.other,
      { key: "between", opacity: 0.22 },
    ),
  ]),
  ...paired(
    THREE,
    { hares: [0, 100, 200], lynx: [0, 50, 100] },
    {
      hares: ["Hares per", "square km"],
      lynx: ["Lynx tracks per", "100 km a night"],
    },
  ),
  ...shown("lag", ramp(step, 0.4, 0.8), () =>
    behind(THREE, KLUANE_PEAKS, (n) => `${n} year`),
  ),
  ...shown("counts", ramp(step, 1.45, 1.8), () => {
    const at = (year: number): Vec =>
      onPanel(THREE.hares, year, countOf(KLUANE.hares, year));
    return [
      dots(
        [1994, 1999].map((y) => [...at(y), 0.085] as const),
        HUE.hare,
        { key: "compared" },
      ),
      word("c1994", "1994: 6.5", [at(1994)[0], at(1994)[1] + 0.28], SMALL),
      word(
        "c1999",
        "1999: 132",
        [at(1999)[0] + 0.16, at(1999)[1] + 0.06],
        SMALL,
        "left",
      ),
    ];
  }),
  ...yearsUnder(THREE.lynx, [1990, 1995, 2000, 2005, 2010, 2014]),
  note(
    "lagNote",
    "Kluane Lake, Yukon. Hares: caught and marked each spring. Lynx: their tracks in the snow of the winter before.",
  ),
];

// ----- The furs ---------------------------------------------------------------------------------------

export const TRADE: Readonly<Record<Kind, Panel>> = {
  hares: {
    ...THREE.hares,
    counted: FURS.hares,
    years: [1845, 1903],
    most: 160,
  },
  lynx: { ...THREE.lynx, counted: FURS.lynx, years: [1845, 1903], most: 80 },
};
const furs = (step: number): Element[] => [
  ...paired(
    TRADE,
    { hares: [0, 80, 160], lynx: [0, 40, 80] },
    {
      hares: ["Hare skins,", "thousands"],
      lynx: ["Lynx skins,", "thousands"],
    },
  ),
  ...shown("furLag", ramp(step, 1.4, 1.8) * (1 - ramp(step, 2.2, 2.45)), () =>
    behind(TRADE, FUR_PEAKS, (n) =>
      n === 0 ? "same year" : `${n} year${n === 1 ? "" : "s"}`,
    ),
  ),
  ...shown("tenYears", ramp(step, 2.5, 2.85), () => {
    const tops = [1847, ...FUR_PEAKS.map(([, l]) => l)].map((y) =>
      onPanel(TRADE.lynx, y, countOf(FURS.lynx, y)),
    );
    const y = TRADE.lynx.y + TRADE.lynx.tall + 0.35;
    return [
      dots(
        tops.map((t) => [...t, 0.1] as const),
        HUE.lynx,
        { key: "tops" },
      ),
      lines(
        [
          ...tops.map(([x, t]): Vec[] => [
            [x, t + 0.14],
            [x, y + 0.08],
          ]),
          ...tops.slice(1).map(([x], i): Vec[] => [
            [tops[i]![0] + 0.06, y],
            [x - 0.06, y],
          ]),
        ],
        0.03,
        { key: "spans" },
      ),
      ...[1847, ...FUR_PEAKS.map(([, l]) => l)]
        .slice(1)
        .map((year, i) =>
          word(
            `span${i}`,
            `${year - (i === 0 ? 1847 : FUR_PEAKS[i - 1]![1])} years`,
            [(tops[i]![0] + tops[i + 1]![0]) / 2, y + 0.2],
            SMALL,
          ),
        ),
    ];
  }),
  ...yearsUnder(TRADE.lynx, [1845, 1855, 1865, 1875, 1885, 1895, 1903]),
  note(
    "fursNote",
    "From one published table of the company's trade, 1845 to 1903. Others give other numbers for the same years.",
  ),
];

// ----- The model, drawn -------------------------------------------------------------------------------

export const PLANE = { x0: 1.75, y0: -2.35, side: 4.75, most: 4.2 };
export const onPlane = ([h, l]: Pair): Vec => [
  PLANE.x0 + (PLANE.side * h) / PLANE.most,
  PLANE.y0 + (PLANE.side * l) / PLANE.most,
];
/** Both against time, for once around. */
export const TIMES = { x0: -6.9, x1: -0.7, y0: -2.55, tall: 1.75 };
export const onTime = (u: number, n: number): Vec => [
  lerp(TIMES.x0, TIMES.x1, u),
  TIMES.y0 + (TIMES.tall * n) / PLANE.most,
];
/** How far around the dot is. */
export const aroundAt = (step: number): number => clamp(step - 2);
const card = (
  a: Kind,
  y: number,
  name: string,
  words: string,
  why: string,
  equation: string,
  step: number,
): Element =>
  group({ key: `${a}Rule`, at: [0, y] }, [
    facets([box(-3.45, 0, 3.45, 1.38)], HUES[a], {
      key: "card",
      opacity: 0.2,
    }),
    beast("animal", a, [-2.8, 0.42], a === "hares" ? 1.15 : 0.92),
    word("rule", name, [-2.05, 1.1], 0.24, "left"),
    ...shown("inWords", 1 - ramp(step, 0.35, 0.6), () => [
      word("born", words, [-2.05, 0.66], 0.24, "left"),
      word("eaten", why, [-2.05, 0.26], 0.24, "left"),
    ]),
    ...shown("inSymbols", ramp(step, 0.55, 0.9), () => [
      math(equation, {
        key: "equation",
        at: [0.6, 0.55],
        size: 0.37,
        align: "center",
        valign: "middle",
        fill: AXIS,
      }),
    ]),
  ]);
/** What each side of the loop is, where that is written, and when the dot gets there. */
const SIDES: readonly (readonly [string, Pair, number])[] = [
  ["hares up", [1.55, 0.42], 0.16],
  ["lynx up", [2.2, 1.65], 0.42],
  ["hares down", [1.45, 2.42], 0.5],
  ["lynx down", [0.95, 1.35], 0.62],
];
const model = (step: number): Element[] => {
  const over = ramp(step, 1.2, 1.8);
  const u = aroundAt(step);
  const main = loop(STARTS[0]);
  const here = along(main, u);
  const done = [
    ...main.at.slice(0, Math.floor(u * POINTS) + 1),
    ...(u < 1 ? [here] : []),
  ];
  const line = (k: 0 | 1): Vec[] =>
    done.map((p, i) => onTime(i === done.length - 1 ? u : i / POINTS, p[k]));
  const [px, py] = onPlane(here);
  const far = PLANE.x0 + PLANE.side;
  const high = PLANE.y0 + PLANE.side;
  return [
    group(
      {
        key: "rules",
        at: [lerp(0, -3.95, over), lerp(-1.75, -0.35, over)],
        scale: lerp(1.42, 1, over),
      },
      [
        card(
          "hares",
          1.55,
          "How hares change:",
          "+ young, more where there are more hares",
          "− eaten, more where hares meet more lynx",
          "\\frac{dH}{dt} = a H - b H L",
          step,
        ),
        card(
          "lynx",
          0,
          "How lynx change:",
          "+ young, more where lynx meet more hares",
          "− deaths, more where there are more lynx",
          "\\frac{dL}{dt} = c H L - d L",
          step,
        ),
      ],
    ),
    ...shown("plane", ramp(step, 1.45, 1.85), () => [
      lines(
        [
          [
            [PLANE.x0, high],
            [PLANE.x0, PLANE.y0],
            [far, PLANE.y0],
          ],
          [
            [PLANE.x0 - 0.08, high - 0.12],
            [PLANE.x0, high],
            [PLANE.x0 + 0.08, high - 0.12],
          ],
          [
            [far - 0.12, PLANE.y0 + 0.08],
            [far, PLANE.y0],
            [far - 0.12, PLANE.y0 - 0.08],
          ],
        ],
        0.03,
        { key: "axes" },
      ),
      word("moreHares", "more hares", [far, PLANE.y0 - 0.34], SMALL, "right"),
      word(
        "moreLynx",
        "more lynx",
        [PLANE.x0 + 0.2, high - 0.1],
        SMALL,
        "left",
      ),
      ...shown("others", ramp(step, 3.45, 3.8), () => [
        lines(
          [STARTS[1], STARTS[2]].map((s) => loop(s).at.map(onPlane)),
          0.045,
          { key: "otherLoops", stroke: HUE.other },
        ),
      ]),
      ...(done.length > 1
        ? [lines([done.map(onPlane)], 0.06, { key: "loop" })]
        : []),
      dots([[...onPlane([STARTS[0], STARTS[0]]), 0.09]], AXIS, {
        key: "start",
      }),
      dots([[px, py, 0.15]], HUE.food, { key: "now" }),
      ...shown("sides", 1 - ramp(step, 3.15, 3.4), () => [
        ...SIDES.flatMap(([s, at, from], i) =>
          shown(`side${i}`, ramp(u, from, from + 0.06), () => [
            word("way", s, onPlane(at), SMALL),
          ]),
        ),
      ]),
      lines(
        [
          [
            [TIMES.x0, TIMES.y0],
            [TIMES.x1, TIMES.y0],
          ],
        ],
        0.025,
        { key: "timeBase" },
      ),
      word("time", "time", [TIMES.x1, TIMES.y0 - 0.32], SMALL, "right"),
      ...(done.length > 1
        ? [
            lines([line(0)], 0.05, { key: "haresInTime", stroke: HUE.hare }),
            lines([line(1)], 0.05, { key: "lynxInTime", stroke: HUE.lynx }),
          ]
        : []),
      dots([[...onTime(u, here[0]), 0.1]], HUE.hare, { key: "haresNow" }),
      dots([[...onTime(u, here[1]), 0.1]], HUE.lynx, { key: "lynxNow" }),
      dots([[TIMES.x0 + 0.1, TIMES.y0 + 1.5, 0.09]], HUE.hare, {
        key: "haresDot",
      }),
      dots([[TIMES.x0 + 0.1, TIMES.y0 + 1.15, 0.09]], HUE.lynx, {
        key: "lynxDot",
      }),
      word(
        "haresKey",
        "hares",
        [TIMES.x0 + 0.3, TIMES.y0 + 1.41],
        SMALL,
        "left",
      ),
      word("lynxKey", "lynx", [TIMES.x0 + 0.3, TIMES.y0 + 1.06], SMALL, "left"),
    ]),
    note(
      "modelNote",
      step < 1.5
        ? "A model leaves things out on purpose. What this one leaves out comes at the end."
        : "Worked out from the two rules, with every rate set to 1. It is no forecast of any real place.",
    ),
  ];
};

// ----- The fences -------------------------------------------------------------------------------------

const YARD = { wide: 3.45, y0: -2.2, y1: 1.75, gap: 0.35 };
const yardAt = (i: number): number =>
  -7.4 + YARD.wide / 2 + i * (YARD.wide + YARD.gap);
/** Where the `k`th hare of a plot stands: three across, four deep. */
export const yardHare = (i: number, k: number): Vec => {
  const order = [4, 7, 3, 5, 1, 6, 8, 0, 2, 9, 10];
  const at = order[k]!;
  return [
    yardAt(i) + (at % 3) * 1.02 - 1.02 + (Math.floor(at / 3) % 2) * 0.1,
    lerp(YARD.y0 + 0.5, YARD.y1 - 0.8, Math.floor(at / 3) / 3),
  ];
};
const fences = (step: number): Element[] => [
  ...FENCES.flatMap(({ key, said, times, fence, food }, i) => {
    const here = i === 0 ? 1 : ramp(step, i - 0.5, i - 0.1);
    const x = yardAt(i);
    const [x0, x1] = [x - YARD.wide / 2, x + YARD.wide / 2];
    const posts = Array.from({ length: 8 }, (_, k) => lerp(x0, x1, k / 7));
    return [
      facets([box(x0, YARD.y0, x1, YARD.y1)], HUE.ground, {
        key: `${key}Ground`,
        opacity: lerp(0.2, 0.55, here),
      }),
      word(`${key}Name`, said, [x, YARD.y1 + 0.62], 0.28),
      ...shown(key, here, () => [
        ...(food
          ? [
              group({ key: "food" }, [
                dots(
                  Array.from({ length: 18 }, (_, k) => {
                    const row = k < 9 ? 0 : k < 15 ? 1 : 2;
                    const from = [0, 9, 15][row]!;
                    const n = [9, 6, 3][row]!;
                    return [
                      x + 1.32 + (k - from - (n - 1) / 2) * 0.075,
                      YARD.y1 - 0.72 + 0.075 * row,
                      0.05,
                    ] as const;
                  }),
                  HUE.food,
                  { key: "pellets" },
                ),
              ]),
            ]
          : []),
        ...(fence
          ? []
          : [beast("lynx", "lynx", [x - 0.85, YARD.y1 - 0.72], 0.92)]),
        ...Array.from({ length: times }, (_, k) => k)
          .toSorted((a, b) => yardHare(i, b)[1] - yardHare(i, a)[1])
          .map((k) =>
            beast(
              `hare${k}`,
              "hares",
              yardHare(i, k),
              1.12,
              hashed(k, 21) > 0.6,
            ),
          ),
        ...(fence
          ? [
              group({ key: "fence" }, [
                strokes(
                  [0.14, 0.28, 0.42].flatMap((h) => [
                    [
                      [x0, YARD.y0 + h],
                      [x1, YARD.y0 + h],
                    ] as Vec[],
                    [
                      [x0, YARD.y1 + h - 0.12],
                      [x1, YARD.y1 + h - 0.12],
                    ] as Vec[],
                  ]),
                  HUE.fence,
                  0.025,
                  { key: "wires" },
                ),
                facets(
                  posts.flatMap((p) => [
                    box(p - 0.03, YARD.y0 - 0.02, p + 0.03, YARD.y0 + 0.5),
                    box(p - 0.03, YARD.y1 - 0.14, p + 0.03, YARD.y1 + 0.38),
                  ]),
                  HUE.fence,
                  { key: "posts" },
                ),
              ]),
            ]
          : []),
        word(
          "times",
          times === 1 ? "call this 1" : `${times} times as many`,
          [x, YARD.y0 - 0.4],
          0.28,
        ),
      ]),
    ];
  }),
  note(
    "fencesNote",
    step < 0.4
      ? "Kluane Lake, Yukon. Each plot was 1 square kilometer."
      : "Averages over the years of the peak and the fall. Only one fence of each kind was built, so the numbers are rough.",
  ),
];

// ----- The whole ------------------------------------------------------------------------------------------

export interface PredatorPreyBuild {
  readonly shows: PreyView;
  readonly step: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step }: PredatorPreyBuild): Element[] => {
  switch (shows) {
    case "cycle":
      return cycle(step);
    case "lag":
      return lag(step);
    case "furs":
      return furs(step);
    case "model":
      return model(step);
    default:
      return fences(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "forest",
  "hares",
  "lynx",
  "haresSign",
  "lynxSign",
  "rules",
  ...FENCES.flatMap((f) => [`${f.key}Ground`, f.key]),
];
const INKED = [
  "ground",
  "needles",
  "turf",
  "card",
  ...FENCES.map((f) => `${f.key}Ground`),
  "pellets",
  "posts",
];
export const drawPredatorPrey = (b: PredatorPreyBuild): Element[] => [
  group(
    { key: "predatorPrey", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const PREY_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function preyAnchors({
  shows,
  step,
}: PredatorPreyBuild): Record<string, Vec> {
  const up = ([x, y]: Vec, by: number): Vec => [x, y + by];
  const ends = (
    two: Readonly<Record<Kind, Panel>>,
    year: number,
  ): Record<string, Vec> => ({
    haresLine: onPanel(two.hares, year, countOf(two.hares.counted, year)),
    lynxLine: onPanel(two.lynx, year, countOf(two.lynx.counted, year)),
  });
  switch (shows) {
    case "cycle":
      return {
        hares: up(hareAt(0), 0.25),
        lynx: up(lynxAt(0), 0.4),
        forest: [FIELD.x0 + 0.35, 2.3],
        causes: [-5.7, CAUSE_Y + 0.25],
        ...(step > 0 ? ends(TURN, kluaneAt(step).year) : {}),
      };
    case "lag":
      return {
        ...ends(THREE, 1998),
        ...(step >= 0.8
          ? {
              lag: [
                onPanel(THREE.hares, 1998.5, 0)[0],
                (THREE.hares.y + THREE.lynx.y + THREE.lynx.tall) / 2 + 0.02,
              ] as Vec,
            }
          : {}),
      };
    case "furs":
      return ends(TRADE, 1867);
    case "model":
      return {
        haresRule: step < 1.8 ? [4.6, 1.4] : [-0.5, 1.9],
        lynxRule: step < 1.8 ? [4.6, -0.8] : [-0.5, 0.3],
        ...(step >= 1.85
          ? { now: onPlane(along(loop(STARTS[0]), aroundAt(step))) }
          : {}),
        ...(step >= 2.9 ? { loop: onPlane([1, 3.1]) } : {}),
      };
    default:
      return Object.fromEntries(
        FENCES.flatMap(({ key }, i) =>
          i === 0 || step >= i - 0.1 ? [[key, up(yardHare(i, 0), 0.25)]] : [],
        ),
      );
  }
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: PreyView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  hares: VIEW("cycle", ", the default"),
  lynx: VIEW("cycle", ', the default, and in the open plots of "fences"'),
  forest: VIEW("cycle", ", the default"),
  causes: VIEW("cycle", ", the default"),
  haresLine: VIEW(
    "cycle",
    ', the default, after step 0, and with "lag" and "furs"',
  ),
  lynxLine: VIEW(
    "cycle",
    ', the default, after step 0, and with "lag" and "furs"',
  ),
  lag: VIEW("lag", " from step 1"),
  furLag: VIEW("furs", " at step 2"),
  tenYears: VIEW("furs", " at step 3"),
  haresRule: VIEW("model"),
  lynxRule: VIEW("model"),
  now: VIEW("model", " from step 2"),
  loop: VIEW("model", " after step 2"),
  others: VIEW("model", " at step 4"),
  leftAlone: VIEW("fences"),
  fenced: VIEW("fences", " from step 1"),
  fed: VIEW("fences", " from step 2"),
  both: VIEW("fences", " from step 3"),
  fence: VIEW("fences", " from step 1"),
  food: VIEW("fences", " from step 2"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "cycle" one real turn, cause by cause; "lag" three turns, and why the lynx come later; "furs" the Hudson's Bay Company's skins, and what they can't say; "model" Lotka and Volterra's two rules and the loop they make; "fences" the hares where hunters were kept out, where food was added, and both. */
  shows: z.enum(PREY_VIEWS).default("cycle"),
  /** "cycle": 0 few of both, 1 the hares' peak, 2 the lynx's, 3 few again, 4 the hares back. "lag": 0 the lines, 1 a year behind, 2 why. "furs": 0 the record, 1 skins, 2 places, 3 what it shows. "model": 0 the rules in words, 1 as equations, 2 the dot, 3 once around, 4 what is left out. "fences": 0 left alone, 1 hunters kept out, 2 food added, 3 both, 4 how sure. The first unless given. */
  step: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): PredatorPreyBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const PredatorPrey = component({
  describe:
    "Why hunters and hunted rise and fall together: snowshoe hares and lynx as counted, the lynx a year behind, old fur records, the Lotka-Volterra model, and fenced plots.",
  props,
  presets: "asset",
  render: (p: Props) => drawPredatorPrey(buildOf(p)),
  anchors: (p: Props) => preyAnchors(buildOf(p)),
  bounds: () => PREY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawPredatorPrey(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
