/**
 * Why there are seasons (notebooks/assets.md, "Seasons"), in nine views,
 * by "shows":
 *
 * - "mistake": that summer is when Earth is nearest the Sun (0 to 2);
 * - "tilt": Earth on its orbit, its axis leaning one way all year, and
 *   then an axis that doesn't lean (0 to 1);
 * - "slant": one beam of sunlight on the ground at noon;
 * - "daylight": long days and short ones;
 * - "warmth": a day's sunlight, a year's at five places, and how warm each
 *   place is (0 to 2);
 * - "sky": the Sun's path for someone standing at a place;
 * - "lag": why the hottest weeks come after the longest day;
 * - "wet": wet and dry seasons near the equator;
 * - "scale": how small Earth is beside its distance from the Sun.
 *
 * One number, "day", moves everything: Earth on its orbit, the light on
 * it, the beam, the clock, the Sun's path and the line on every chart.
 * All of it is worked out in earth-sun.ts, and nothing is a table but
 * what was measured at the places.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, text } from "./draw.ts";
import type { Almanac, Globe } from "./earth-sun.ts";
import {
  AU,
  LEAN,
  SPACE,
  almanac,
  axisOf,
  besideSun,
  daylight,
  globe,
  latitudeLine,
  noonHeight,
  noonOf,
  onOrbit,
  orbitAngle,
  orbitPoint,
  seenAt,
  spread,
  sunDisc,
  sunStands,
  sunlight,
} from "./earth-sun.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";

import { drawnKeys } from "./unseen.ts";

export const SEASON_VIEWS = [
  "mistake",
  "tilt",
  "slant",
  "daylight",
  "warmth",
  "sky",
  "lag",
  "wet",
  "scale",
] as const;
export type SeasonView = (typeof SEASON_VIEWS)[number];
export const LAST: Readonly<Record<SeasonView, number>> = {
  mistake: 2,
  tilt: 1,
  slant: 0,
  daylight: 0,
  warmth: 2,
  sky: 0,
  lag: 0,
  wet: 0,
  scale: 0,
};

export const HUE = {
  sky: "#a9d2ee",
  beam: "#ffe08a",
  ray: "#f2a024",
  ground: "#9a7b55",
  lit: "#ffd24a",
  dark: "#1c2b45",
  day: "#ffd766",
  grass: "#7fa65a",
  june: "#d9772b",
  december: "#3f86c4",
  equinox: "#5a9e5e",
  rain: "#3f86c4",
  belt: "#f4f7fa",
  warm: "#d9772b",
  plate: "#8f8577",
  person: "#8f8577",
} as const;
const INK = "#22333d";
const SMALL = 0.25;
const RAD = Math.PI / 180;

// ----- What was measured ------------------------------------------------------------------------------

export const PLACE_NAMES = [
  "utqiagvik",
  "minneapolis",
  "singapore",
  "dunedin",
  "davis",
] as const;
export type PlaceName = (typeof PLACE_NAMES)[number];
export interface Place {
  readonly said: string;
  readonly where: string;
  readonly lat: number;
  readonly color: string;
  /** Each month's sunlight above the air, in kilowatt-hours on a square meter a day (NASA POWER, 2001 to 2025). */
  readonly light: readonly number[];
  /** Each month's average temperature, in degrees Celsius. */
  readonly warmth: readonly number[];
}
/**
 * Temperatures: Utqiagvik and Minneapolis, US normals, 1991 to 2020;
 * Singapore, 1991 to 2020, and Dunedin, 1981 to 2010, the middle of the
 * average high and low (World Meteorological Organization); Davis, 1991
 * to 2020, averaged from the monthly means of READER.
 */
export const PLACES: Readonly<Record<PlaceName, Place>> = {
  utqiagvik: {
    said: "Utqiagvik, Alaska",
    where: "71° north",
    lat: 71.3,
    color: "#3f86c4",
    light: [
      0.005, 0.6691, 2.9952, 6.4306, 9.9182, 11.7792, 10.7462, 7.4921, 4.0001,
      1.2554, 0.0595, 0,
    ],
    warmth: [
      -24.2, -24.4, -23.6, -15.6, -5.2, 2.2, 5.4, 4.3, 0.9, -6, -14.6, -21.3,
    ],
  },
  minneapolis: {
    said: "Minneapolis",
    where: "45° north",
    lat: 45,
    color: "#3f9a62",
    light: [
      3.337, 4.8809, 7.0498, 9.2542, 10.8701, 11.5502, 11.1442, 9.7507, 7.7242,
      5.5034, 3.695, 2.8788,
    ],
    warmth: [
      -8.8, -6.3, 0.7, 8.4, 15.3, 20.9, 23.5, 22.1, 17.5, 9.7, 1.6, -5.6,
    ],
  },
  singapore: {
    said: "Singapore",
    where: "1° north",
    lat: 1.35,
    color: "#d08a1e",
    light: [
      9.8849, 10.2802, 10.4618, 10.2274, 9.751, 9.4334, 9.5354, 9.941, 10.2708,
      10.2509, 9.936, 9.7051,
    ],
    warmth: [
      27.5, 28.1, 28.6, 28.9, 29, 28.8, 28.4, 28.4, 28.4, 28.4, 27.9, 27.4,
    ],
  },
  dunedin: {
    said: "Dunedin, New Zealand",
    where: "46° south",
    lat: -45.9,
    color: "#c0566f",
    light: [
      11.8351, 10.1314, 7.7357, 5.2838, 3.4831, 2.6969, 3.0317, 4.446, 6.6353,
      9.1147, 11.2262, 12.2801,
    ],
    warmth: [15.2, 15, 13.8, 11.8, 9.3, 7.3, 6.5, 7.7, 9.6, 10.9, 12.4, 13.9],
  },
  davis: {
    said: "Davis, Antarctica",
    where: "69° south",
    lat: -68.6,
    color: "#8a6fc0",
    light: [
      11.1686, 7.9243, 4.357, 1.5528, 0.1987, 0, 0.0456, 0.8806, 3.1075, 6.4738,
      10.0687, 12.2633,
    ],
    warmth: [
      0.9, -2.2, -8, -13.5, -16, -15.7, -17.1, -17.1, -15.7, -11.8, -4.2, 0,
    ],
  },
};

/** Minneapolis's average temperature on every fifth day from 3 January (US normals, 1991 to 2020). */
export const DAILY: readonly number[] = [
  -8.2, -8.6, -8.9, -9.1, -9.1, -8.9, -8.4, -7.8, -7.0, -6.0, -4.9, -3.7, -2.4,
  -1.1, 0.2, 1.5, 2.8, 4.0, 5.3, 6.5, 7.8, 9.0, 10.2, 11.4, 12.6, 13.7, 14.8,
  15.8, 16.7, 17.7, 18.7, 19.6, 20.4, 21.3, 22.1, 22.7, 23.2, 23.5, 23.7, 23.7,
  23.6, 23.4, 23.2, 22.9, 22.6, 22.2, 21.8, 21.2, 20.6, 19.8, 18.9, 17.8, 16.6,
  15.3, 14.0, 12.7, 11.3, 9.9, 8.7, 7.3, 6.0, 4.7, 3.3, 1.9, 0.6, -0.8, -2.1,
  -3.3, -4.4, -5.4, -6.3, -7.0, -7.7,
];

/** Rain by month, in millimeters (World Meteorological Organization): Bamako 1950 to 2000, Darwin 1981 to 2010. */
export const RAIN = {
  bamako: {
    said: "Bamako, Mali",
    where: "12.5° north",
    lat: 12.53,
    lon: -8,
    rain: [
      0.6, 0.7, 2.1, 19.7, 54.1, 132.1, 224.1, 290.2, 195.9, 66.1, 5.2, 0.5,
    ],
  },
  darwin: {
    said: "Darwin, Australia",
    where: "12.4° south",
    lat: -12.42,
    lon: 130.9,
    rain: [
      465.5, 373.1, 335.4, 107.5, 24.7, 2.3, 1.2, 5.8, 17.4, 65.4, 136.8, 276.4,
    ],
  },
} as const;

/** People asked, and how many gave the scientific cause (Atwood and Atwood 1996). */
export const ASKED = { all: 49, right: 1 } as const;
/** How wide the Sun and Earth are, in kilometers (NASA). */
export const WIDE = { sun: 2 * 695_700, earth: 2 * 6371 } as const;

// ----- The calendar -----------------------------------------------------------------------------------

const MONTHS = [
  ["January", 31],
  ["February", 28],
  ["March", 31],
  ["April", 30],
  ["May", 31],
  ["June", 30],
  ["July", 31],
  ["August", 31],
  ["September", 30],
  ["October", 31],
  ["November", 30],
  ["December", 31],
] as const;
/** The days that the year turns on, as days of the year. */
export const TURNS = {
  march: 79,
  june: 172,
  september: 266,
  december: 355,
} as const;
const NEAREST = 3;
const FARTHEST = 187;

/** A day of any year, as one of 365. */
export const inYear = (day: number): number =>
  day - 365 * Math.floor((day - 0.5) / 365);
export function dated(day: number): string {
  let left = Math.min(365, Math.max(1, Math.round(inYear(day))));
  for (const [name, days] of MONTHS) {
    if (left <= days) {
      return `${name} ${left}`;
    }
    left -= days;
  }
  return "";
}
/** The middle of each month, as a day. */
const MIDDLES = MONTHS.map(
  (_, i) =>
    MONTHS.slice(0, i).reduce((sum, m) => sum + m[1], 0) +
    (MONTHS[i]![1] + 1) / 2,
);
/** What the months' averages come to on a day: a smooth line through the middle of each. */
export function onDay(all: readonly number[], day: number): number {
  const d = inYear(day);
  const i = MIDDLES.findIndex((m) => m > d);
  const b = i < 0 ? 0 : i;
  const a = (b + 11) % 12;
  const from = MIDDLES[a]! - (MIDDLES[a]! > d ? 365 : 0);
  const to = MIDDLES[b]! + (MIDDLES[b]! < d ? 365 : 0);
  const t = (d - from) / (to - from);
  const [before, v, next, after] = [
    all[(a + 11) % 12]!,
    all[a]!,
    all[b]!,
    all[(b + 1) % 12]!,
  ];
  const [s0, s1] = [(next - before) / 2, (after - v) / 2];
  const u = 1 - t;
  return (
    v * u * u * (1 + 2 * t) +
    next * t * t * (3 - 2 * t) +
    s0 * t * u * u -
    s1 * t * t * u
  );
}
/** Minneapolis's temperature on a day, from the daily normals. */
export function dailyAt(day: number): number {
  const at = (inYear(day) - 3) / 5;
  const i = Math.floor(at);
  const of = (k: number): number => DAILY[(k + 73) % 73]!;
  return lerp(of(i), of(i + 1), at - i);
}

// ----- Small parts ------------------------------------------------------------------------------------

export const hoursSaid = (hours: number): string => {
  const min = Math.round(hours * 60);
  return min >= 1440
    ? "24 hours"
    : min <= 0
      ? "none"
      : `${Math.floor(min / 60)} h ${min % 60} min`;
};
/**
 * A number to one place. The font draws a point so close to the 7 before
 * it, and to the 1 after it, that it is lost, so it is kept from making a
 * pair with either.
 */
const tenths = (v: number): string =>
  v.toFixed(1).replace(".", "\u200c.\u200c");
const clock = (hour: number): string => {
  const min = Math.round(hour * 60) % 1440;
  if (min % 720 === 0) {
    return min === 0 ? "midnight" : "noon";
  }
  const h = Math.floor(min / 60);
  return `${h % 12 || 12}:${String(min % 60).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};
const degrees = (v: number): string => {
  const s = Math.abs(v).toFixed(0);
  return `${v < 0 && s !== "0" ? "-" : ""}${s}`;
};

interface Chart {
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
  /** What its bottom and top stand for. */
  readonly from: number;
  readonly to: number;
}
const chartX = (c: Pick<Chart, "x0" | "x1">, day: number): number =>
  lerp(c.x0, c.x1, (inYear(day) - 0.5) / 365);
const chartY = (c: Chart, v: number): number =>
  lerp(c.y0, c.y1, (v - c.from) / (c.to - c.from));
/** A curve through the year, from what it is on each day. */
const curve = (c: Chart, of: (day: number) => number, per = 5): Vec[] =>
  Array.from({ length: Math.round(365 / per) + 1 }, (_, i): Vec => {
    const day = Math.min(365.4, 0.6 + i * per);
    return [chartX(c, day), chartY(c, of(day))];
  });

const MONTH_TALL = 0.36;
/** The months in a row, the day's own lit, with a mark on the day. */
function months(
  x0: number,
  x1: number,
  top: number,
  day: number,
  up = 0,
): Element {
  const wide = (x1 - x0) / 12;
  const d = Math.round(inYear(day));
  const now = MIDDLES.findIndex((m, i) => d <= m + MONTHS[i]![1] / 2);
  const starts = MONTHS.map((_, i) =>
    lerp(x0, x1, MONTHS.slice(0, i).reduce((sum, m) => sum + m[1], 0) / 365),
  );
  const ends = (i: number): number => starts[i + 1] ?? x1;
  const x = chartX({ x0, x1 }, day);
  return group({ key: "months" }, [
    facets(
      MONTHS.map((_, i) =>
        box(starts[i]! + 0.015, top - MONTH_TALL, ends(i) - 0.015, top),
      ),
      HUE.plate,
      { key: "row", opacity: 0.22 },
    ),
    facets(
      [box(starts[now]! + 0.015, top - MONTH_TALL, ends(now) - 0.015, top)],
      HUE.lit,
      { key: "now", opacity: 0.75 },
    ),
    ...MONTHS.map(([name], i) =>
      word(
        `m${i}`,
        wide > 0.75 ? name.slice(0, 3) : name.slice(0, 1),
        [(starts[i]! + ends(i)) / 2, top - 0.27],
        SMALL,
        "center",
        i === now ? INK : undefined,
      ),
    ),
    facets(
      [
        [
          [x - 0.1, top + 0.15],
          [x + 0.1, top + 0.15],
          [x, top + 0.01],
        ],
      ],
      AXIS,
      { key: "today" },
    ),
    ...(up > 0
      ? [
          lines(
            [
              [
                [x, top + 0.15],
                [x, top + up],
              ],
            ],
            0.03,
            { key: "line", stroke: AXIS, opacity: 0.6 },
          ),
        ]
      : []),
  ]);
}
const STRIP = -2.6;

/** A globe's axis, behind it. */
const axis = (g: Globe, reach = 1.38): Element[] => {
  const [n, s] = axisOf(g, reach);
  return [lines([[s, n]], 0.05, { key: "axis", stroke: AXIS })];
};
/** A place's circle on the globe: yellow by day, blue by night, thin behind. */
const circleOf = (g: Globe, lat: number, w = 1): Element[] => {
  const l = latitudeLine(g, lat);
  const run = (key: string, all: Vec[][], color: string, wide: number) =>
    all.length === 0
      ? []
      : [
          lines(all, wide, {
            key,
            stroke: color,
          }),
        ];
  return [
    ...run("nightArc", l.night, "#7fa9d8", 0.06 * w),
    ...run("dayArc", l.day, HUE.day, 0.085 * w),
  ];
};

// ----- The words --------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<Record<SeasonView, readonly Said[]>> = {
  mistake: [
    [
      "Why is summer warm? The usual guess",
      "“Earth is nearer the Sun in summer.” It sounds right: it's warmer close to a fire.",
      "It's wrong. It was also the most common wrong answer among people training to be teachers.",
    ],
    [
      "Earth is nearest the Sun in early January",
      "The orbit is almost a circle: 147 million kilometers from the Sun in January, 152 million in July.",
      "That changes the sunlight by about 7%. It's too little, and the wrong way around for the north.",
    ],
    [
      "When it's summer in the north, it's winter in the south",
      "Minneapolis and Dunedin are about as far from the equator, one north and one south. They take turns.",
      "Both are on the same Earth, as far from the Sun as each other. So distance can't be the reason.",
    ],
  ],
  tilt: [
    [
      "The reason: Earth's axis leans, the same way all year",
      "It leans 23.4 degrees. In June the north half leans toward the Sun, and in December the south half does.",
      "The axis doesn't tip back and forth. Only Earth's place on its orbit changes.",
    ],
    [
      "What if the axis stood straight up?",
      "Every day would be like a day in March: the same height of Sun at noon, and about 12 hours of light.",
      "There would still be hot places and cold ones, but almost no summer or winter.",
    ],
  ],
  slant: [
    [
      "First, the lean changes how steeply sunlight lands",
      "When the Sun is high, a beam lights a small patch of ground. When it's low, the same beam is spread thin.",
      "Each bit of ground then gets less of it, and warms less.",
    ],
  ],
  daylight: [
    [
      "Second, the lean makes days longer or shorter",
      "As Earth turns, a place goes around its circle once a day, through the light and through the dark.",
      "When its half leans toward the Sun, more of the circle is in the light.",
    ],
  ],
  warmth: [
    [
      "Both together: how much sunlight a day brings",
      "Draw a box as wide as the day is long, and as tall as the light is strong. Its size is the day's sunlight.",
      "In summer the box is wider and taller at once.",
    ],
    [
      "A year of sunlight, from near one pole to near the other",
      "Near the equator it hardly changes. In the middle, summer days bring four or five times what winter days do.",
      "Near a pole there is none in midwinter, and more than at the equator in midsummer, when the Sun never sets.",
    ],
    [
      "How warm it was, measured at the same five places",
      "The warmth follows the sunlight, a few weeks late, and the north and the south take turns.",
      "Sunlight isn't all of it. Dunedin is by the sea, where summer and winter differ much less than far inland.",
    ],
  ],
  sky: [
    [
      "The Sun's path across the sky, from where you stand",
      "Away from the equator, the path is long and high in summer, and short and low in winter.",
      "The Sun rises due east and sets due west only around the two equinoxes.",
    ],
  ],
  lag: [
    [
      "Why the hottest weeks come after the longest day",
      "After June 21 the sunlight is already shrinking, but for a few weeks more heat still comes in than goes out.",
      "So the ground and the air go on warming. In winter it's the same the other way around.",
    ],
  ],
  wet: [
    [
      "Near the equator: wet and dry seasons, more than hot and cold",
      "Where warm, wet air rises, it makes a belt of storms around the Earth. It swings north, then south.",
      "So Bamako has its rain around August, and Darwin, as far south, has its rain around January.",
    ],
  ],
  scale: [
    [
      "How far, and how small",
      "None of the other pictures is to scale. This one is: the Sun, and how far away Earth is.",
      "Earth is 109 times smaller across than that dot. It's in the middle of the ring, too small to see.",
    ],
  ],
};
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const written = ({ shows, step, day }: SeasonsBuild): Element[] => [
  ...SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  ),
  ...(shows === "scale"
    ? []
    : [word("date", dated(day), [7.45, 3.88], 0.36, "right")]),
];
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");

// ----- The mistake ------------------------------------------------------------------------------------

const ABOVE: Vec = [-4.15, 0.2];
const ABOVE_R = 2;
const SIDE: Chart = {
  x0: 0.75,
  x1: 7.35,
  y0: -2.3,
  y1: 2.35,
  from: 0,
  to: 170,
};
const TEMPS: Chart = { ...SIDE, from: -30, to: 30 };
/** A year's line for each place, its name over it, and where it is today. */
const placeCurve = (
  c: Chart,
  name: PlaceName,
  of: (day: number) => number,
  day: number,
): Element =>
  group({ key: name }, [
    lines([curve(c, of)], 0.07, { key: "line", stroke: PLACES[name].color }),
    dots([[chartX(c, day), chartY(c, of(day)), 0.11]], PLACES[name].color, {
      key: "now",
    }),
  ]);
const ticks = (c: Chart, at: readonly number[], unit = ""): Element[] => [
  lines(
    at.map((v) => [
      [c.x0, chartY(c, v)],
      [c.x1, chartY(c, v)],
    ]),
    0.02,
    { key: "grid", opacity: 0.35 },
  ),
  ...at.map((v) =>
    word(
      `tick${v}`,
      `${v}${unit}`,
      [c.x0 - 0.12, chartY(c, v) - 0.09],
      SMALL,
      "right",
    ),
  ),
];

/** The orbit as it is, to its own scale: a circle to the eye, the Sun a little off its middle. */
const fromAbove = (a: Almanac): Element[] => {
  const place = (d: number): Vec => {
    const at = almanac(d);
    const [x, y] = orbitPoint(orbitAngle(at), ABOVE_R * at.distance, 90);
    return [ABOVE[0] + x, ABOVE[1] + y];
  };
  const [x, y] = orbitPoint(orbitAngle(a), ABOVE_R * a.distance, 90);
  const at: Vec = [ABOVE[0] + x, ABOVE[1] + y];
  return [
    group({ key: "orbit" }, [
      strokes(
        [Array.from({ length: 74 }, (_, i) => place(1 + i * 5))],
        HUE.plate,
        0.04,
        { key: "way" },
      ),
      dots(
        [NEAREST, FARTHEST].map((d) => [...place(d), 0.07] as const),
        HUE.ray,
        { key: "marks" },
      ),
    ]),
    word(
      "nearest",
      "nearest",
      [-1.72, place(NEAREST)[1] - 0.09],
      SMALL,
      "left",
    ),
    word(
      "farthest",
      "farthest",
      [-7.45, place(FARTHEST)[1] - 0.48],
      SMALL,
      "left",
    ),
    lines([[ABOVE, at]], 0.04, { key: "distance", stroke: HUE.ray }),
    sunDisc("sun", ABOVE, 0.3),
    globe({ key: "earth", at, r: 0.3, ...onOrbit(a, 90) }),
    word(
      "farNow",
      `${tenths(a.distance * AU)} million km`,
      [ABOVE[0], -2.6],
      0.28,
    ),
  ];
};
const mistake = ({ step, day }: SeasonsBuild): Element[] => {
  const a = almanac(day);
  return [
    ...fromAbove(a),
    ...shown("asked", only(step, 0, 2), () => [
      dots(
        Array.from({ length: ASKED.all - ASKED.right }, (_, i) => {
          const k = i + ASKED.right;
          return [
            0.5 + 0.56 * (k % 7),
            1.95 - 0.56 * Math.floor(k / 7),
            0.2,
          ] as const;
        }),
        HUE.person,
        { key: "people" },
      ),
      dots([[0.5, 1.95, 0.2]], HUE.ray, { key: "right" }),
      ...[
        "49 people training to",
        "teach were asked",
        "what causes seasons.",
      ].map((s, i) => word(`who${i}`, s, [4.4, 1.85 - 0.36 * i], 0.28, "left")),
      dots([[4.55, 0.43, 0.13]], HUE.ray, { key: "one" }),
      word("gave", "1 had it right", [4.85, 0.34], 0.28, "left"),
      ...["The most common", "wrong answer was", "Earth's distance."].map(
        (s, i) => word(`most${i}`, s, [4.4, -0.41 - 0.36 * i], 0.28, "left"),
      ),
    ]),
    ...shown("distances", only(step, 1, 2), () => [
      ...ticks(SIDE, [0, 50, 100, 150]),
      word(
        "axisSaid",
        "million kilometers to the Sun",
        [0.75, 2.52],
        SMALL,
        "left",
      ),
      lines([curve(SIDE, (d) => almanac(d).distance * AU)], 0.08, {
        key: "far",
        stroke: HUE.ray,
      }),
      dots(
        [[chartX(SIDE, day), chartY(SIDE, a.distance * AU), 0.12]],
        HUE.ray,
        { key: "farToday" },
      ),
      months(SIDE.x0, SIDE.x1, STRIP + 0.28, day, 4.5),
    ]),
    ...shown("opposite", only(step, 2, 2), () => [
      ...ticks(TEMPS, [-20, -10, 0, 10, 20], "°"),
      word("axisSaid", "average temperature, °C", [0.75, 2.52], SMALL, "left"),
      ...(["minneapolis", "dunedin"] as const).map((n) =>
        placeCurve(TEMPS, n, (d) => onDay(PLACES[n].warmth, d), day),
      ),
      word(
        "northSaid",
        "Minneapolis",
        [5.95, 2.52],
        0.28,
        "right",
        PLACES.minneapolis.color,
      ),
      word(
        "southSaid",
        "Dunedin",
        [7.35, 2.52],
        0.28,
        "right",
        PLACES.dunedin.color,
      ),
      months(SIDE.x0, SIDE.x1, STRIP + 0.28, day, 4.5),
    ]),
    note(
      "mistakeNote",
      [
        "Atwood and Atwood 1996. The orbit's shape is true; the Sun and Earth are drawn far too big.",
        "The chart is drawn from zero. Distances worked out from the US Naval Observatory's formula.",
        "Averages by month: US normals 1991 to 2020; World Meteorological Organization, Dunedin, 1981 to 2010.",
      ][Math.min(2, Math.round(step))]!,
    ),
  ];
};

// ----- The tilt ---------------------------------------------------------------------------------------

const ORBIT: Vec = [0, 0.05];
const ORBIT_R = 5.2;
/** How far above the orbit's plane it is seen from. */
const OVER = 17.5;
const EARTH_R = 0.62;
const onRing = (a: Almanac): Vec => {
  const [x, y] = orbitPoint(orbitAngle(a), ORBIT_R * a.distance, OVER);
  return [ORBIT[0] + x, ORBIT[1] + y];
};
/** Where each still Earth's date is written, from its middle. */
const DATES = {
  june: ["June 21", [-0.75, -0.09], "right"],
  september: ["September 23", [1.1, -0.3], "left"],
  december: ["December 21", [0.75, -0.09], "left"],
  march: ["March 20", [1.1, 0.12], "left"],
} as const;
/** The north's season by the month, and the south's half a year away. */
export function seasonOf(day: number, south = false): string {
  const d = inYear(day + (south ? 182 : 0));
  return d < 59.5 || d >= 334.5
    ? "winter"
    : d < 151.5
      ? "spring"
      : d < 243.5
        ? "summer"
        : "fall";
}
const tilt = ({ step, day }: SeasonsBuild): Element[] => {
  const lean = LEAN * (1 - step);
  const a = almanac(day, lean);
  const at = onRing(a);
  const body = (key: string, b: Almanac, r: number): Element => {
    const g: Globe = {
      key: "globe",
      at: onRing(b),
      r,
      ...onOrbit(b, OVER, lean),
    };
    const tip = axisOf(g, 1.64)[0];
    return group({ key }, [
      ...axis(g, 1.42),
      globe(g),
      ...(key === "earth" ? circleOf(g, 0, 0.55) : []),
      ...(key === "earth"
        ? [
            text("N", {
              key: "n",
              at: [tip[0], tip[1] - 0.06],
              size: SMALL,
              fill: AXIS,
              align: "center",
              halo: true,
            }),
          ]
        : []),
    ]);
  };
  return [
    group({ key: "orbit" }, [
      strokes(
        [
          Array.from({ length: 74 }, (_, i) =>
            onRing(almanac(1 + i * 5, lean)),
          ),
        ],
        HUE.plate,
        0.04,
        { key: "way" },
      ),
    ]),
    sunDisc("sun", ORBIT, 0.45, false),
    ...(["march", "june", "december", "september"] as const).flatMap((k) => {
      const b = almanac(TURNS[k], lean);
      const p = onRing(b);
      const apart = Math.hypot(p[0] - at[0], p[1] - at[1]);
      const [said, by, align] = DATES[k];
      return [
        ...shown(`${k}Earth`, 0.45 * ramp(apart, 0.9, 2.2), () => [
          body("still", b, EARTH_R),
        ]),
        // Earth goes by the two at the front and the back: each makes way.
        ...shown(
          `${k}Date`,
          align === "left" && k !== "december"
            ? ramp(
                Math.hypot(p[0] + by[0] + 0.7 - at[0], p[1] - at[1]),
                1.7,
                2.3,
              )
            : 1,
          () => [
            word(`${k}Said`, said, [p[0] + by[0], p[1] + by[1]], SMALL, align),
          ],
        ),
      ];
    }),
    body("earth", a, EARTH_R),
    ...shown("halves", only(step, 0, 1), () => [
      word("north", `North: ${seasonOf(day)}`, [-7.2, 2.3], 0.34, "left"),
      word(
        "south",
        `South: ${seasonOf(day, true)}`,
        [-7.2, 1.86],
        0.34,
        "left",
      ),
    ]),
    months(-7.2, 7.2, STRIP, day),
    note(
      "tiltNote",
      "Seen from a little above, so the circle looks flat. Not to scale. The north's summer is taken as June to August.",
    ),
  ];
};

// ----- The slant --------------------------------------------------------------------------------------

const GLOBE: Vec = [-4.75, 0.2];
const GLOBE_R = 1.72;
/** The globe beside a chart: the Sun to its left, a place's circle, and the place. */
const beside = (a: Almanac, p: Place, hour: number): Element[] => {
  const g: Globe = { key: "globe", at: GLOBE, r: GLOBE_R, ...besideSun(a) };
  const spot = seenAt(g, noonOf(g) + (hour - 12) * 15, p.lat);
  return [
    group({ key: "earth" }, [
      ...axis(g, 1.3),
      globe({ ...g, longitude: 15 }),
      ...circleOf(g, p.lat),
      dots([[...spot.at, 0.12]], spot.near ? "#ffffff" : "#c9d3dc", {
        key: "rim",
      }),
      dots([[...spot.at, 0.085]], p.color, { key: "spot" }),
    ]),
  ];
};
const CLOSE = { x0: -1.35, x1: 7.45, y0: -2.05, y1: 2.72 } as const;
const GROUND = -1.35;
const BEAM = 1.1;
const LANDS = 1.9;
/** A shape with straight sides, cut to a box. */
function cut(
  loop: readonly Vec[],
  [x0, y0, x1, y1]: readonly [number, number, number, number],
): Vec[] {
  const sides: readonly (readonly [0 | 1, number, number])[] = [
    [0, x0, 1],
    [0, x1, -1],
    [1, y0, 1],
    [1, y1, -1],
  ];
  return sides.reduce<Vec[]>(
    (all, [axisAt, limit, way]) =>
      all.flatMap((p, i): Vec[] => {
        const q = all[(i + 1) % all.length]!;
        const [a, b] = [way * (p[axisAt] - limit), way * (q[axisAt] - limit)];
        const t = a / (a - b);
        const on: Vec = [lerp(p[0], q[0], t), lerp(p[1], q[1], t)];
        return a >= 0 ? (b >= 0 ? [q] : [on]) : b >= 0 ? [on, q] : [];
      }),
    [...loop],
  );
}
const slant = ({ day, place }: SeasonsBuild): Element[] => {
  const p = PLACES[place];
  const a = almanac(day);
  const h = noonHeight(p.lat, a.declination);
  const up = h > 0.4;
  const wide = BEAM * Math.min(200, spread(Math.max(h, 0.3)));
  const [c, s] = [libm.cos(h * RAD), libm.sin(h * RAD)];
  // Each ray, from the ground back up to the Sun, on the left.
  const ray = (t: number): Vec[] => {
    const x = LANDS + (t - 0.5) * wide;
    const far = Math.min(
      (CLOSE.y1 - GROUND) / s,
      (x - CLOSE.x0) / Math.max(c, 1e-6),
    );
    // One that lands past the right comes in from there.
    const near = Math.max(0, (x - CLOSE.x1) / Math.max(c, 1e-6));
    return far <= near
      ? []
      : [near, far].map((d): Vec => [x - d * c, GROUND + d * s]);
  };
  const light = cut(
    [-30, 30].flatMap((d): Vec[] => {
      const along = (x: number): Vec => [x - d * c, GROUND + d * s];
      const [a, b] = [along(LANDS - wide / 2), along(LANDS + wide / 2)];
      return d < 0 ? [a, b] : [b, a];
    }),
    [CLOSE.x0, GROUND, CLOSE.x1, CLOSE.y1],
  );
  const arc = Array.from({ length: 13 }, (_, i): Vec => {
    const t = Math.PI - (i / 12) * h * RAD;
    return [LANDS + 0.95 * libm.cos(t), GROUND + 0.95 * libm.sin(t)];
  });
  const times = spread(h);
  return [
    group({ key: "sunbeams" }, [
      lines(
        Array.from({ length: 7 }, (_, i): Vec[] => {
          const y = GLOBE[1] + (i - 3) * 0.5;
          const reach = Math.sqrt(GLOBE_R * GLOBE_R - (i - 3) * (i - 3) * 0.25);
          return [
            [-7.45, y],
            [GLOBE[0] - reach - 0.12, y],
          ];
        }),
        0.05,
        { key: "level", stroke: HUE.ray },
      ),
    ]),
    ...beside(a, p, 12),
    facets(
      [box(CLOSE.x0, CLOSE.y0, CLOSE.x1, CLOSE.y1)],
      up ? HUE.sky : HUE.dark,
      {
        key: "closeSky",
      },
    ),
    group({ key: "beam" }, [
      ...(up
        ? [
            facets([light], HUE.beam, {
              key: "light",
              opacity: 0.85,
            }),
            lines(
              Array.from({ length: 9 }, (_, i) => ray((i + 0.5) / 9)).filter(
                (l) => l.length > 0,
              ),
              0.04,
              { key: "rays", stroke: HUE.ray },
            ),
          ]
        : []),
      facets([box(CLOSE.x0, CLOSE.y0, CLOSE.x1, GROUND)], HUE.ground, {
        key: "soil",
      }),
      ...(up
        ? [
            facets(
              [
                box(
                  Math.max(CLOSE.x0, LANDS - wide / 2),
                  GROUND - 0.16,
                  Math.min(CLOSE.x1, LANDS + wide / 2),
                  GROUND,
                ),
              ],
              mix(HUE.ground, "#fff1a8", clamp(0.25 + 0.75 * s)),
              { key: "patch" },
            ),
            lines([arc], 0.045, { key: "angle", stroke: INK }),
          ]
        : []),
    ]),
    word(
      "placeSaid",
      `${p.said}, ${p.where}, at noon`,
      [3.05, -1.85],
      0.28,
      "center",
      "#ffffff",
    ),
    ...(up
      ? [
          word(
            "heightSaid",
            `Sun ${degrees(h)}° high`,
            [7.25, 2.25],
            0.34,
            "right",
            INK,
          ),
          word(
            "spreadSaid",
            "1 square meter of sunbeam",
            [7.25, 1.83],
            SMALL,
            "right",
            INK,
          ),
          word(
            "spreadNow",
            `covers ${times < 20 ? tenths(times) : times.toFixed(0)} square meters`,
            [7.25, 1.5],
            SMALL,
            "right",
            INK,
          ),
        ]
      : [
          word(
            "heightSaid",
            "The Sun doesn't rise today",
            [3.05, 0.4],
            0.34,
            "center",
            "#ffffff",
          ),
        ]),
    months(-7.2, 7.2, STRIP, day),
    note(
      "slantNote",
      "Worked out from the Sun's height. Low light also crosses more air, which takes some of it: that isn't drawn.",
    ),
  ];
};

// ----- The day ----------------------------------------------------------------------------------------

const DAY: Chart = { x0: 0.35, x1: 7.35, y0: -2.3, y1: 2.35, from: 0, to: 24 };
const daylong = ({ day, place, hour }: SeasonsBuild): Element[] => {
  const p = PLACES[place];
  const a = almanac(day);
  const half = (d: number): number =>
    daylight(p.lat, almanac(d).declination) / 2;
  const long = daylight(p.lat, a.declination);
  const [x, y] = [chartX(DAY, day), (v: number): number => chartY(DAY, v)];
  return [
    ...beside(a, p, hour),
    word("placeSaid", `${p.said}, ${p.where}`, [GLOBE[0], -2.35], 0.28),
    facets([box(DAY.x0, DAY.y0, DAY.x1, DAY.y1)], HUE.dark, { key: "dark" }),
    facets(
      [
        [
          ...curve(DAY, (d) => 12 + half(d), 2),
          ...curve(DAY, (d) => 12 - half(d), 2).toReversed(),
        ],
      ],
      HUE.day,
      { key: "light" },
    ),
    ...(long > 0.05
      ? [
          lines(
            [
              [
                [x, y(12 - long / 2)],
                [x, y(12 + long / 2)],
              ],
            ],
            0.11,
            { key: "todayLight", stroke: HUE.ray },
          ),
        ]
      : []),
    ...[
      [0, "midnight"],
      [6, "6 am"],
      [12, "noon"],
      [18, "6 pm"],
      [24, "midnight"],
    ].map(([v, s], i) =>
      word(
        `hour${i}`,
        String(s),
        [DAY.x0 - 0.12, y(Number(v)) - 0.09 + (v === 0 ? 0.08 : 0)],
        SMALL,
        "right",
      ),
    ),
    word(
      "longSaid",
      long >= 24
        ? "The Sun doesn't set today"
        : long <= 0
          ? "The Sun doesn't rise today"
          : `From sunrise to sunset: ${hoursSaid(long)}`,
      [DAY.x0, 2.52],
      0.28,
      "left",
    ),
    months(DAY.x0, DAY.x1, STRIP + 0.28, day),
    note(
      "dayNote",
      "By the Sun's own time: noon is when it's highest. Sunrise is when its top edge shows, as almanacs count it.",
    ),
  ];
};

// ----- The warmth -------------------------------------------------------------------------------------

/** How strong the light is, on average, while the Sun is up: watts on a square meter of ground. */
export const strength = (lat: number, a: Almanac): number => {
  const hours = daylight(lat, a.declination, 0);
  return hours < 0.01 ? 0 : (1000 * sunlight(lat, a)) / hours;
};
const AREA: Chart = {
  x0: -6.65,
  x1: -0.95,
  y0: -2.0,
  y1: 1.9,
  from: 0,
  to: 1000,
};
const YEAR: Chart = { x0: 0.75, x1: 7.35, y0: -2.3, y1: 2.2, from: 0, to: 14 };
const FIVE: Chart = {
  x0: -6.75,
  x1: 2.35,
  y0: -2.18,
  y1: 2.2,
  from: 0,
  to: 14,
};
const FIVE_WARM: Chart = { ...FIVE, from: -30, to: 32 };
const warmth = ({ step, day, place }: SeasonsBuild): Element[] => {
  const p = PLACES[place];
  const a = almanac(day);
  const boxOn = (b: Almanac): Vec[] => {
    const hours = daylight(p.lat, b.declination, 0);
    return box(
      AREA.x0,
      AREA.y0,
      lerp(AREA.x0, AREA.x1, hours / 24),
      chartY(AREA, strength(p.lat, b)),
    );
  };
  const five = (
    c: Chart,
    of: (q: Place) => (d: number) => number,
    unit: (v: number) => string,
  ): Element[] => [
    ...PLACE_NAMES.map((n) => placeCurve(c, n, of(PLACES[n]), day)),
    ...PLACE_NAMES.flatMap((n, i) => {
      const q = PLACES[n];
      const y = 1.75 - 0.86 * i;
      return [
        dots([[2.85, y + 0.1, 0.11]], q.color, { key: `dot${i}` }),
        word(`name${i}`, q.said, [3.1, y], 0.28, "left"),
        word(`lat${i}`, q.where, [3.1, y - 0.34], SMALL, "left"),
        word(`value${i}`, unit(of(q)(day)), [7.35, y], 0.28, "right"),
      ];
    }),
    months(c.x0, c.x1, STRIP + 0.28, day, 4.45),
  ];
  return [
    ...shown("boxes", only(step, 0, 2), () => [
      facets([boxOn(a)], HUE.day, { key: "todayBox" }),
      ...(["june", "december"] as const).map((k) =>
        lines([[...boxOn(almanac(TURNS[k])), [AREA.x0, AREA.y0]]], 0.045, {
          key: `${k}Box`,
          stroke: HUE[k],
        }),
      ),
      lines(
        [
          [
            [AREA.x0, AREA.y1 + 0.1],
            [AREA.x0, AREA.y0],
            [AREA.x1, AREA.y0],
          ],
        ],
        0.04,
        { key: "sides" },
      ),
      ...[0, 6, 12, 18, 24].map((v) =>
        word(
          `h${v}`,
          String(v),
          [lerp(AREA.x0, AREA.x1, v / 24), AREA.y0 - 0.3],
          SMALL,
        ),
      ),
      word(
        "wide",
        "hours with the Sun up",
        [(AREA.x0 + AREA.x1) / 2, AREA.y0 - 0.64],
        SMALL,
      ),
      word(
        "tall",
        "how strong the light is, in watts on a square meter",
        [-7.45, 2.52],
        SMALL,
        "left",
      ),
      ...[500, 1000].map((v) =>
        word(
          `w${v}`,
          String(v),
          [AREA.x0 - 0.1, chartY(AREA, v) - 0.09],
          SMALL,
          "right",
        ),
      ),
      word("juneSaid", "June 21", [-1.0, 1.55], SMALL, "right", HUE.june),
      word(
        "decemberSaid",
        "December 21",
        [-1.0, 1.2],
        SMALL,
        "right",
        HUE.december,
      ),
      ...ticks(YEAR, [0, 5, 10]),
      word(
        "yearSaid",
        `${p.said}: kilowatt-hours a day`,
        [0.75, 2.52],
        SMALL,
        "left",
      ),
      placeCurve(YEAR, place, (d) => sunlight(p.lat, almanac(d)), day),
      word("sumSaid", tenths(sunlight(p.lat, a)), [7.35, 2.5], 0.34, "right"),
      months(YEAR.x0, YEAR.x1, STRIP + 0.28, day, 4.45),
    ]),
    ...shown("sunlight", only(step, 1, 2), () => [
      ...ticks(FIVE, [0, 5, 10]),
      word(
        "yearSaid",
        "kilowatt-hours on a square meter in a day",
        [-6.75, 2.52],
        SMALL,
        "left",
      ),
      ...five(FIVE, (q) => (d) => sunlight(q.lat, almanac(d)), tenths),
      ...PLACE_NAMES.map((n) =>
        hoops(
          PLACES[n].light.map(
            (v, i) =>
              [chartX(FIVE, MIDDLES[i]!), chartY(FIVE, v), 0.085] as const,
          ),
          PLACES[n].color,
          0.035,
          { key: `${n}Measured` },
        ),
      ),
    ]),
    ...shown("temperatures", only(step, 2, 2), () => [
      ...ticks(FIVE_WARM, [-20, -10, 0, 10, 20, 30], "°"),
      word("yearSaid", "average temperature, °C", [-6.75, 2.52], SMALL, "left"),
      ...five(
        FIVE_WARM,
        (q) => (d) => onDay(q.warmth, d),
        (v) => `${degrees(v)}°`,
      ),
    ]),
    note(
      "warmthNote",
      [
        "Light above the air, on level ground. Air and clouds take away a good part before it lands.",
        "Lines: worked out from the lean and the distance. Rings: each month from NASA's satellite record, 2001 to 2025.",
        "US normals; World Meteorological Organization; British Antarctic Survey. 1991 to 2020, and Dunedin 1981 to 2010.",
      ][Math.min(2, Math.round(step))]!,
    ),
  ];
};

// ----- The sky ----------------------------------------------------------------------------------------

const STAND: Vec = [-3.4, -1.2];
const DOME = 3.3;
/** The dome is seen from the east, a little south and a little above. */
const FROM = { turn: 14, over: 17 };
/** A direction in the sky, as it is seen on the dome: south to the left, north to the right, east in front. */
function onDome(
  altitude: number,
  azimuth: number,
): { at: Vec; front: boolean } {
  const [ca, sa] = [libm.cos(altitude * RAD), libm.sin(altitude * RAD)];
  const north = ca * libm.cos((azimuth + FROM.turn) * RAD);
  const east = ca * libm.sin((azimuth + FROM.turn) * RAD);
  const [c, s] = [libm.cos(FROM.over * RAD), libm.sin(FROM.over * RAD)];
  return {
    at: [STAND[0] + DOME * north, STAND[1] + DOME * (sa * c - east * s)],
    front: east * c + sa * s > 0,
  };
}
/** The Sun's path over the horizon on a day, by the hour. */
const pathOf = (lat: number, declination: number): Vec[] => {
  const half = daylight(lat, declination, 0) / 2;
  const n = 60;
  return half < 0.02
    ? []
    : Array.from({ length: n + 1 }, (_, i) => {
        const s = sunStands(lat, declination, 12 - half + (2 * half * i) / n);
        return onDome(Math.max(0, s.altitude), s.azimuth).at;
      });
};
const sky = ({ day, place, hour }: SeasonsBuild): Element[] => {
  const p = PLACES[place];
  const a = almanac(day);
  const now = sunStands(p.lat, a.declination, hour);
  const long = daylight(p.lat, a.declination);
  const ring = Array.from({ length: 73 }, (_, i) => onDome(0, i * 5).at);
  const today = pathOf(p.lat, a.declination);
  const top = Array.from({ length: 41 }, (_, i): Vec => {
    const t = (i / 40) * Math.PI;
    return [STAND[0] + DOME * libm.cos(t), STAND[1] + DOME * libm.sin(t)];
  });
  const sunAt = onDome(now.altitude, now.azimuth).at;
  const seen = now.altitude > -0.9;
  const comesUp = sunStands(p.lat, a.declination, 12 - long / 2).azimuth;
  const risen =
    comesUp < 67.5 ? "northeast" : comesUp > 112.5 ? "southeast" : "east";
  const rows: readonly (readonly [string, string])[] = [
    [
      "Sunrise",
      long >= 24
        ? "already up"
        : long <= 0
          ? "none today"
          : `${clock(12 - long / 2)}, in the ${risen}`,
    ],
    [
      "At noon",
      long <= 0
        ? "below the horizon"
        : `${degrees(noonHeight(p.lat, a.declination))}° high, in the ${
            p.lat > a.declination ? "south" : "north"
          }`,
    ],
    [
      "Sunset",
      long >= 24 || long <= 0
        ? "none today"
        : `${clock(12 + long / 2)}, in the ${risen.replace("east", "west")}`,
    ],
    [
      "Daylight",
      long >= 24
        ? "24 hours: the midnight Sun"
        : long <= 0
          ? "none: the polar night"
          : hoursSaid(long),
    ],
  ];
  return [
    facets([top], mix(HUE.dark, HUE.sky, clamp((now.altitude + 8) / 14)), {
      key: "dome",
    }),
    facets([ring], HUE.grass, { key: "horizon" }),
    ...(["june", "march", "december"] as const).flatMap((k) => {
      const l = pathOf(p.lat, almanac(TURNS[k]).declination);
      return l.length === 0
        ? []
        : [
            lines([l], 0.05, {
              key: `${k}Path`,
              stroke: k === "march" ? HUE.equinox : HUE[k],
            }),
          ];
    }),
    ...(today.length === 0
      ? []
      : [lines([today], 0.1, { key: "path", stroke: SPACE.sun })]),
    group({ key: "person" }, [
      lines(
        [
          [
            [STAND[0], STAND[1]],
            [STAND[0], STAND[1] + 0.26],
          ],
        ],
        0.13,
        { key: "body", stroke: INK },
      ),
      dots([[STAND[0], STAND[1] + 0.42, 0.085]], INK, { key: "head" }),
    ]),
    ...(
      [
        ["south", "S", 180, [-0.28, -0.1]],
        ["north", "N", 0, [0.28, -0.1]],
        ["east", "E", 90, [0, -0.27]],
      ] as const
    ).map(([k, s, az, by]) => {
      const q = onDome(0, az).at;
      return word(k, s, [q[0] + by[0], q[1] + by[1]], SMALL);
    }),
    ...(seen ? [sunDisc("sun", sunAt, 0.2, false)] : []),
    word("placeSaid", `${p.said}, ${p.where}`, [1.3, 2.3], 0.34, "left"),
    ...rows.flatMap(([k, v], i) => [
      word(`row${i}`, k, [1.3, 1.65 - 0.46 * i], 0.28, "left"),
      word(`value${i}`, v, [2.85, 1.65 - 0.46 * i], 0.28, "left"),
    ]),
    ...(
      [
        ["june", "June 21"],
        ["equinox", "March 20 and September 23"],
        ["december", "December 21"],
      ] as const
    ).flatMap(([k, s], i) => [
      lines(
        [
          [
            [1.3, -0.52 - 0.42 * i],
            [1.9, -0.52 - 0.42 * i],
          ],
        ],
        0.06,
        { key: `${k}Key`, stroke: HUE[k] },
      ),
      word(`${k}Said`, s, [2.1, -0.61 - 0.42 * i], SMALL, "left"),
    ]),
    lines(
      [
        [
          [1.3, -1.78],
          [1.9, -1.78],
        ],
      ],
      0.1,
      { key: "todayKey", stroke: SPACE.sun },
    ),
    word(
      "todaySaid",
      `today, with the Sun at ${clock(hour)}`,
      [2.1, -1.87],
      SMALL,
      "left",
    ),
    months(-7.2, 7.2, STRIP, day),
    note(
      "skyNote",
      "By the Sun's own time: noon is when it's highest. A clock on the wall can differ by an hour or more.",
    ),
  ];
};

// ----- The lag ----------------------------------------------------------------------------------------

const UPPER: Chart = {
  x0: -6.75,
  x1: 1.9,
  y0: 0.35,
  y1: 2.35,
  from: 2,
  to: 12,
};
const LOWER: Chart = {
  x0: -6.75,
  x1: 1.9,
  y0: -2.25,
  y1: -0.25,
  from: -12,
  to: 26,
};
/** The middle of the days that share the highest daily average, 10 to 21 July. */
export const HOTTEST = 196.5;
/** How fast it is warming on a day, in degrees a day, over ten days. */
export const warming = (day: number): number =>
  (dailyAt(day + 5) - dailyAt(day - 5)) / 10;
const lag = ({ day }: SeasonsBuild): Element[] => {
  const p = PLACES.minneapolis;
  const gain = warming(day);
  // What goes out is what comes in, less what is kept: kept is how fast it warms.
  const arrives = 0.55 + 0.1 * sunlight(p.lat, almanac(day));
  const leaves = Math.max(0.1, arrives - 2.6 * gain);
  const arrow = (
    key: string,
    x: number,
    size: number,
    down: boolean,
    color: string,
  ): Element => {
    const [w, tip, tail] = [
      0.3 * size + 0.1,
      down ? -0.75 : 1.55,
      down ? 1.55 : -0.75,
    ];
    const neck = tip + (down ? 0.42 : -0.42);
    return facets(
      [
        [
          [x - w / 2, tail],
          [x - w / 2, neck],
          [x - w / 2 - 0.2, neck],
          [x, tip],
          [x + w / 2 + 0.2, neck],
          [x + w / 2, neck],
          [x + w / 2, tail],
        ],
      ],
      color,
      { key },
    );
  };
  const [longest, hottest] = [
    chartX(UPPER, TURNS.june),
    chartX(UPPER, HOTTEST),
  ];
  return [
    facets([box(longest, LOWER.y0, hottest, UPPER.y1)], HUE.lit, {
      key: "between",
      opacity: 0.4,
    }),
    word("sunSaid", "sunlight each day", [-6.75, 2.5], SMALL, "left"),
    lines([curve(UPPER, (d) => sunlight(p.lat, almanac(d)))], 0.08, {
      key: "sunlight",
      stroke: HUE.ray,
    }),
    word("warmSaid", "average temperature", [-6.75, -0.02], SMALL, "left"),
    lines([curve(LOWER, dailyAt)], 0.08, {
      key: "temperature",
      stroke: HUE.warm,
    }),
    lines(
      [
        [
          [longest, LOWER.y0],
          [longest, UPPER.y1],
        ],
        [
          [hottest, LOWER.y0],
          [hottest, UPPER.y1],
        ],
      ],
      0.035,
      { key: "peaks" },
    ),
    word("longestSaid", "longest day", [longest - 0.12, 2.5], SMALL, "right"),
    word(
      "hottestSaid",
      "hottest days, 3 to 4 weeks later",
      [hottest - 0.3, 2.5],
      SMALL,
      "left",
    ),
    dots(
      [
        [
          chartX(UPPER, day),
          chartY(UPPER, sunlight(p.lat, almanac(day))),
          0.11,
        ],
      ],
      HUE.ray,
      { key: "sunNow" },
    ),
    dots([[chartX(LOWER, day), chartY(LOWER, dailyAt(day)), 0.11]], HUE.warm, {
      key: "warmNow",
    }),
    months(UPPER.x0, UPPER.x1, STRIP + 0.28, day, 2.07),
    lines(
      [
        [
          [chartX(UPPER, day), UPPER.y0],
          [chartX(UPPER, day), UPPER.y1],
        ],
      ],
      0.03,
      { key: "todayAbove", opacity: 0.6 },
    ),
    group({ key: "balance" }, [
      facets([box(3.1, -1.55, 7.35, -0.95)], HUE.ground, { key: "soil" }),
      arrow("heatIn", 4.15, arrives, true, HUE.ray),
      arrow("heatOut", 6.25, leaves, false, HUE.warm),
      word("inSaid", "sunlight in", [4.15, 1.75], 0.28),
      word("outSaid", "heat out", [6.25, 1.75], 0.28),
      word(
        "balanceSaid",
        gain > 0.03
          ? "More in than out: warming"
          : gain < -0.03
            ? "More out than in: cooling"
            : "About even: it stays as it is",
        [5.22, -1.98],
        0.28,
      ),
      word(
        "warmNowSaid",
        `${degrees(dailyAt(day))} °C, usually`,
        [5.22, -1.34],
        0.28,
        "center",
        "#ffffff",
      ),
    ]),
    note(
      "lagNote",
      "Minneapolis, US normals 1991 to 2020. Arrows are a sketch. In the south, with more sea, about 6 weeks (Trenberth 1983).",
    ),
  ];
};

// ----- Wet and dry ------------------------------------------------------------------------------------

/** Where the belt of storms is on a day, as a latitude: a sketch, after the rain at the two places. */
export const beltAt = (day: number): number =>
  1 + 11.5 * libm.cos((2 * Math.PI * (inYear(day) - 218)) / 365);
const wet = ({ day }: SeasonsBuild): Element[] => {
  const g: Globe = {
    key: "globe",
    at: [-4.75, 0.15],
    r: 2.15,
    tilt: 0,
    latitude: 0,
    sun: [0, 0, 1],
    longitude: 61,
    night: 0,
  };
  const at = beltAt(day);
  const edge = (lat: number, back: boolean): Vec[] =>
    Array.from({ length: 31 }, (_, i) => {
      const lon = -90 + 6 * (back ? 30 - i : i);
      const ripple =
        1.5 * libm.sin(lon * 0.13 + (back ? 1.2 : 0)) +
        0.9 * libm.sin(lon * 0.31 + (back ? 0 : 2));
      return seenAt(g, Math.min(89.9, Math.max(-89.9, lon)), lat + ripple).at;
    });
  const rain = (name: keyof typeof RAIN, y0: number, y1: number): Element[] => {
    const q = RAIN[name];
    const c: Chart = { x0: 0.75, x1: 7.35, y0, y1, from: 0, to: 480 };
    const now = Math.round(inYear(day));
    let start = 0;
    const bars = q.rain.map((v, i) => {
      const from = start;
      start += MONTHS[i]![1];
      return {
        on: now > from && now <= start,
        loop: box(
          lerp(c.x0, c.x1, from / 365) + 0.05,
          y0,
          lerp(c.x0, c.x1, start / 365) - 0.05,
          chartY(c, v),
        ),
      };
    });
    return [
      facets(
        bars.filter((b) => !b.on).map((b) => b.loop),
        HUE.rain,
        { key: `${name}Rain`, opacity: 0.6 },
      ),
      facets(
        bars.filter((b) => b.on).map((b) => b.loop),
        HUE.rain,
        { key: `${name}Now` },
      ),
      lines(
        [
          [
            [c.x0, y0],
            [c.x1, y0],
          ],
        ],
        0.03,
        { key: `${name}Ground` },
      ),
      word(
        `${name}Said`,
        `${q.said}, ${q.where}`,
        name === "bamako" ? [0.75, y1 - 0.2] : [7.35, y1 - 0.2],
        0.28,
        name === "bamako" ? "left" : "right",
      ),
    ];
  };
  return [
    group({ key: "earth" }, [
      globe(g),
      lines([[...latitudeLine({ ...g, sun: [0, 0, 1] }, 0).day.flat()]], 0.03, {
        key: "equator",
        stroke: "#ffffff",
        opacity: 0.7,
      }),
    ]),
    facets([[...edge(at + 4.5, false), ...edge(at - 4.5, true)]], HUE.belt, {
      key: "belt",
      opacity: 0.9,
    }),
    dots(
      Object.values(RAIN).map(
        (q) => [...seenAt(g, q.lon - 61, q.lat).at, 0.12] as const,
      ),
      HUE.ray,
      { key: "towns" },
    ),
    word("bamakoAt", "Bamako", [-7.45, 1.7], SMALL, "left"),
    word("darwinAt", "Darwin", [-2.55, -0.72], SMALL, "left"),
    word(
      "beltSaid",
      "the pale band: the belt of storms",
      [-4.75, -2.37],
      SMALL,
    ),
    ...rain("bamako", 0.25, 2.55),
    ...rain("darwin", -2.28, 0.02),
    months(0.75, 7.35, STRIP + 0.28, day),
    note(
      "wetNote",
      "Rain by month, to one scale (most: 466 mm). World Meteorological Organization. The belt is a sketch.",
    ),
  ];
};

// ----- The scale --------------------------------------------------------------------------------------

/** Scene units to a million kilometers in the line across the top. */
const PER = 13.3 / AU;
const FAR_Y = 1.55;
const scale = (): Element[] => {
  const sun = (WIDE.sun / 1e6) * PER;
  const big = 4;
  const small = (big * WIDE.earth) / WIDE.sun;
  const middle: Vec = [-3.6, -4.35];
  const cap = Array.from({ length: 41 }, (_, i): Vec => {
    const from = libm.asin((-3.0 - middle[1]) / big);
    const t = lerp(from, Math.PI - from, i / 40);
    return [middle[0] + big * libm.cos(t), middle[1] + big * libm.sin(t)];
  });
  const [x0, x1] = [-6.7, -6.7 + 13.3];
  return [
    lines(
      [
        [
          [x0 + 0.2, FAR_Y],
          [x1 - 0.3, FAR_Y],
        ],
      ],
      0.025,
      { key: "distance" },
    ),
    dots([[x0, FAR_Y, sun / 2]], HUE.ray, { key: "sun" }),
    dots([[x1, FAR_Y, ((WIDE.earth / 1e6) * PER) / 2]], SPACE.ocean, {
      key: "earth",
    }),
    hoops([[x1, FAR_Y, 0.24]], HUE.december, 0.05, { key: "ring" }),
    word("sunSaid", "the Sun", [x0, FAR_Y + 0.32], 0.28),
    word("earthSaid", "Earth", [x1, FAR_Y + 0.42], 0.28),
    word(
      "farSaid",
      "about 150 million kilometers: light takes a little over 8 minutes",
      [0, FAR_Y + 0.2],
      0.28,
    ),
    facets([cap], HUE.lit, { key: "bigSun" }),
    dots([[1.7, -1.2, small]], SPACE.ocean, { key: "smallEarth" }),
    word(
      "bigSaid",
      "the top of the Sun, magnified",
      [middle[0], -1.9],
      0.28,
      "center",
      INK,
    ),
    word(
      "smallSaid",
      "Earth, magnified just as much",
      [1.95, -1.29],
      0.28,
      "left",
    ),
    word(
      "acrossSaid",
      "109 Earths would fit in a row across the Sun",
      [1.55, -1.9],
      0.28,
      "left",
    ),
    note(
      "scaleNote",
      "NASA's Sun and Earth fact sheets. Above, one scale for the sizes and the distance; below, one for both sizes.",
    ),
  ];
};

// ----- The whole --------------------------------------------------------------------------------------

export interface SeasonsBuild {
  readonly shows: SeasonView;
  readonly step: number;
  readonly day: number;
  readonly place: PlaceName;
  readonly hour: number;
  readonly outline?: string | undefined;
}
const DRAW: Readonly<Record<SeasonView, (b: SeasonsBuild) => Element[]>> = {
  mistake,
  tilt,
  slant,
  daylight: daylong,
  warmth,
  sky,
  lag,
  wet,
  scale,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "sun",
  "earth",
  "closeSky",
  "dark",
  "boxes",
  "sunlight",
  "temperatures",
  "dome",
  "horizon",
  "balance",
  "bigSun",
];
const INKED = [
  "ocean",
  "land",
  "closeSky",
  "light",
  "todayBox",
  "dome",
  "horizon",
  "soil",
  "heatIn",
  "heatOut",
  "bigSun",
  "now",
];
export const drawSeasons = (b: SeasonsBuild): Element[] => [
  group(
    { key: "seasons", trueColor: true, scaleWidth: true },
    lined([...DRAW[b.shows](b), ...written(b)], b.outline, SOLID, INKED),
  ),
];
export const SEASONS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** The north end of Earth's axis, where the orbit is drawn. */
export function seasonsAnchors({
  shows,
  step,
  day,
}: SeasonsBuild): Record<string, Vec> {
  if (shows !== "tilt") {
    return {};
  }
  const lean = LEAN * (1 - step);
  const a = almanac(day, lean);
  const g = { at: onRing(a), r: EARTH_R, ...onOrbit(a, OVER, lean) };
  return { northEnd: axisOf(g, 1.42)[0] };
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: SeasonView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  earth: VIEW(
    "tilt",
    ', the default, and with "mistake", "slant", "daylight", "wet" and "scale"',
  ),
  sun: VIEW(
    "tilt",
    ', the default, and with "mistake", "scale" and, when it is up, "sky"',
  ),
  orbit: VIEW("tilt", ', the default, and with "mistake"'),
  asked: VIEW("mistake", " at step 0"),
  distances: VIEW("mistake", " at step 1"),
  opposite: VIEW("mistake", " at step 2"),
  beam: VIEW("slant"),
  light: VIEW("daylight", ', and with "slant" when the Sun is up'),
  boxes: VIEW("warmth", " at step 0"),
  sunlight: VIEW("warmth", ' at step 1, and with "lag"'),
  temperatures: VIEW("warmth", " at step 2"),
  dome: VIEW("sky"),
  path: VIEW("sky", ", when the Sun comes up that day"),
  person: VIEW("sky"),
  temperature: VIEW("lag"),
  balance: VIEW("lag"),
  belt: VIEW("wet"),
  ring: VIEW("scale"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "mistake" that distance makes summer; "tilt" Earth on its orbit, its axis leaning one way; "slant" a beam on the ground at noon; "daylight" long days and short; "warmth" both together, at five places; "sky" the Sun's path from where you stand; "lag" why the hottest weeks come late; "wet" wet and dry seasons; "scale" how small Earth is beside the distance. */
  shows: z.enum(SEASON_VIEWS).default("tilt"),
  /** "mistake": 0 the guess, 1 the distance, 2 opposite seasons. "tilt": 0 as it is, 1 an axis that doesn't lean. "warmth": 0 a day, 1 a year's sunlight at five places, 2 how warm they are. The others have one picture. */
  step: z.number().default(0),
  /** The day of the year, 1 to 365, and on into a second year, to 730: 79 is 20 March, 172 is 21 June, 266 is 23 September, 355 is 21 December. It moves everything. */
  day: z.number().min(1).max(730).default(172),
  /** Where, for "slant", "daylight", "warmth" and "sky": utqiagvik (71° north), minneapolis (45° north), singapore (1° north), dunedin (46° south) or davis (69° south). */
  place: z.enum(PLACE_NAMES).default("minneapolis"),
  /** The hour by the Sun, 0 to 24, for "sky" and "daylight". */
  hour: z.number().min(0).max(24).default(12),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SeasonsBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      last === 0
        ? `"shows": "${p.shows}" has one picture, so "step" is 0, and not ${p.step}: move "day"`
        : `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    day: p.day,
    place: p.place,
    hour: p.hour,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Seasons = component({
  describe:
    "Why there are seasons: Earth going around the Sun with its axis leaning one way, moved by the day of the year, with the day's length, the Sun's height and path, and how warm five places are.",
  props,
  presets: "asset",
  render: (p: Props) => drawSeasons(buildOf(p)),
  anchors: (p: Props) => seasonsAnchors(buildOf(p)),
  bounds: () => SEASONS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSeasons(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
