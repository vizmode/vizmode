/**
 * How old the Earth is, and its story (notebooks/assets.md, "How old the
 * Earth is"): the lead in meteorites, whose slope is an age; Kelvin's
 * sum, and what it left out; all of time as squares, opened twice; the
 * story on one globe; the continents carried back by a published model;
 * the names of the ages; and the Sun to come.
 *
 * One number moves each. What can be worked out is: the age from
 * Patterson's own numbers, Kelvin's from his, the Sun's light from a
 * formula, and where each continent was from its turns.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, soft } from "./cell-geom.ts";
import { component, random, z } from "./component.ts";
import { INK, box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { PIECES, type Piece } from "./earth-history-shapes.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  comes,
  fill,
  head,
  into,
  listed,
  pen,
  saidAt,
  small,
  titles,
} from "./plates.ts";
import {
  type Point3,
  aroundSmaller,
  clipToDisc,
  fromUnit,
  toUnit,
  viewFrom,
} from "./sphere.ts";
import { drawnKeys } from "./unseen.ts";

export const EARTH_VIEWS = [
  "age",
  "guesses",
  "squares",
  "story",
  "continents",
  "names",
  "next",
] as const;
export type EarthView = (typeof EARTH_VIEWS)[number];
export const LAST: Readonly<Record<EarthView, number>> = {
  age: 3,
  guesses: 2,
  squares: 2,
  story: 8,
  continents: 4,
  names: 2,
  next: 2,
};
export interface EarthHistoryBuild {
  readonly shows: EarthView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

export const HUE = {
  said: "#8a8f98",
  line: "#7b8490",
  paper: "#f3f1ec",
  meteorite: "#8a6d5c",
  earthLead: "#2f7fc4",
  rock: "#b9a590",
  rockToo: "#8f7b69",
  zircon: "#d9a9a0",
  zirconRim: "#a9655c",
  melt: "#d8432b",
  crust: "#7c3a30",
  water: "#8cc0dd",
  land: "#b9a66f",
  green: "#7f9a5c",
  ice: "#f4f8fa",
  iceRim: "#c3d3dc",
  air: "#bcd9ea",
  moon: "#c9c7c2",
  kelvin: "#c56a2d",
  true: "#2f8a6b",
  people: "#e08a2e",
  writing: "#c22f45",
  life: "#2f7fc4",
  sun: "#e0a63a",
  ocean: "#4f93bd",
} as const;
/** The great ages, oldest first: when each ends, in millions of years ago, and its color. */
export const EONS = [
  { key: "hadean", name: "Hadean", to: 4031, hue: "#b5533f" },
  { key: "archean", name: "Archean", to: 2500, hue: "#c98a6b" },
  { key: "proterozoic", name: "Proterozoic", to: 538.8, hue: "#d3b27c" },
] as const;
export const ERAS = [
  {
    key: "paleozoic",
    name: "Paleozoic",
    from: 538.8,
    to: 251.902,
    hue: "#7fa37a",
  },
  { key: "mesozoic", name: "Mesozoic", from: 251.902, to: 66, hue: "#5f9fb5" },
  { key: "cenozoic", name: "Cenozoic", from: 66, to: 0, hue: "#d9b93f" },
] as const;
export const PERIODS = [
  ["Cambrian", 538.8],
  ["Ordovician", 486.85],
  ["Silurian", 443.1],
  ["Devonian", 419.62],
  ["Carboniferous", 358.86],
  ["Permian", 298.9],
  ["Triassic", 251.902],
  ["Jurassic", 201.4],
  ["Cretaceous", 143.1],
  ["Paleogene", 66],
  ["Neogene", 23.04],
  ["Quaternary", 2.58],
] as const;
export const AGE = 4540;
/** Which age a time falls in, by its color. */
export const hueOf = (ma: number): string =>
  EONS.find((e) => ma > e.to)?.hue ??
  ERAS.find((e) => ma > e.to)?.hue ??
  ERAS[2].hue;
const BEHIND = { container: false } as const;
type Square = readonly [x0: number, y0: number, x1: number, y1: number];
/** Words that leave are gone before others come in their place. */
const gone = (g: number): number => clamp(1 - g * 2.2);
const here = (g: number): number => clamp(g * 2.2 - 1.2);

// ----- How old, and how anyone knows ------------------------------------------------------------------------------

/** The lead Patterson measured in 1956: each as lead-206 and lead-207 to one of lead-204. */
export const LEAD = [
  ["nuevoLaredo", 50.28, 34.86],
  ["forestCity", 19.27, 15.95],
  ["modoc", 19.48, 15.76],
  ["henbury", 9.55, 10.38],
  ["canyonDiablo", 9.46, 10.34],
] as const;
const MIDDLE: Vec = [
  LEAD.reduce((a, [, x]) => a + x, 0) / LEAD.length,
  LEAD.reduce((a, [, , y]) => a + y, 0) / LEAD.length,
];
/** Lead from mud of the deep sea, for the Earth's. */
export const SEA_LEAD = [19.0, 15.5] as const;
/** How fast uranium-238 and -235 change, as measured since, by year. */
export const DECAY = {
  u238: 1.55125e-10,
  u235: 9.8485e-10,
  ratio: 137.88,
} as const;
/** The slope of the line that lead falls on in things so many years old. */
export const slopeAt = (years: number): number =>
  (libm.exp(DECAY.u235 * years) - 1) /
  (libm.exp(DECAY.u238 * years) - 1) /
  DECAY.ratio;
/** The best line through the meteorites: its slope, and where it is. */
export const SLOPE = (() => {
  const [mx, my] = MIDDLE;
  return (
    LEAD.reduce((a, [, x, y]) => a + (x - mx) * (y - my), 0) /
    LEAD.reduce((a, [, x]) => a + (x - mx) * (x - mx), 0)
  );
})();
export const onLine = (x: number): number =>
  MIDDLE[1] + SLOPE * (x - MIDDLE[0]);
const CHART = { x: -6.85, y: -1.95, perX: 0.118, perY: 0.145, y0: 8 } as const;
export const leadAt = (a: number, b: number): Vec => [
  CHART.x + a * CHART.perX,
  CHART.y + (b - CHART.y0) * CHART.perY,
];
export const AGE_SAID = [
  "The oldest rock found on Earth is 4.03 billion years old. The Earth is older.",
  "The oldest grains are 4.4 billion years old. Their rock is gone, and they remain.",
  "Meteorites were left over when the planets formed. Their lead gives one age: 4.55 billion years.",
  "The Earth's lead falls on the same line. So the Earth is as old: 4.54 billion years.",
] as const;
function age({ step: t }: EarthHistoryBuild): Element[] {
  const chart = here(comes(t, 2));
  const found = gone(comes(t, 2));
  const line = (years: number, to: number): Vec[] => {
    const [, a, b] = LEAD[4];
    return [leadAt(a, b), leadAt(to, b + slopeAt(years) * (to - a))];
  };
  const next = random(5);
  const bands = Array.from({ length: 9 }, (_, i): Vec[] => {
    const y = 2.25 - i * 0.235;
    const w = 0.03 + 0.05 * next();
    const at = (u: number, up: number): Vec => [
      -7.25 + u * 5.9,
      y + up + 0.07 * libm.sin(5 * u + i * 0.5) + 0.03 * libm.sin(13 * u + i),
    ];
    const us = Array.from({ length: 31 }, (_, k) => k / 30);
    return [
      ...us.map((u) => at(u, w)),
      ...us.toReversed().map((u) => at(u, -w)),
    ];
  });
  const Z: Vec = [-3.15, -1.55];
  const grain = (k: number): Vec[] =>
    (
      [
        [-1.25, 0],
        [-0.8, 0.42],
        [0.75, 0.42],
        [1.25, 0.05],
        [0.8, -0.42],
        [-0.75, -0.42],
      ] as const
    ).map(([u, v]): Vec => [Z[0] + u * k, Z[1] + v * k]);
  return [
    ...part(
      "oldestRock",
      [
        fill("rockSlab", [box(-7.25, 0.05, -1.35, 2.5)], HUE.rock),
        facets(bands, HUE.rockToo, { key: "rockBands", ...BEHIND }),
        word(
          "rockSays",
          "Gneiss from Acasta, in the north of Canada",
          [-7.25, -0.3],
          0.25,
          "left",
        ),
      ],
      found,
    ),
    ...part(
      "oldestGrain",
      [
        facets([grain(1)], HUE.zircon, { key: "zirconShape" }),
        pen(
          [0.78, 0.54, 0.3].map((k) => [...grain(k), grain(k)[0]!]),
          HUE.zirconRim,
          0.025,
          "zirconRings",
        ),
        word(
          "grainSays",
          "A grain of zircon from Jack Hills, in Australia, much enlarged",
          [-7.25, -2.35],
          0.25,
          "left",
        ),
      ],
      found * comes(t, 1),
    ),
    ...part(
      "leadChart",
      [
        fill("chartPaper", [box(CHART.x, CHART.y, -0.35, 2.3)], HUE.paper),
        pen([line(4e9, 54), line(5e9, 40.3)], HUE.iceRim, 0.03, "otherAges"),
        word("fourSays", "4 billion", [-1.35, 1.0], 0.25, "center", INK),
        word("fiveSays", "5 billion", [-3.1, 1.95], 0.25, "center", INK),
        pen(
          [[leadAt(6, onLine(6)), leadAt(54, onLine(54))]],
          HUE.kelvin,
          0.05,
          "ageLine",
        ),
        dots(
          LEAD.map(([, a, b]) => [...leadAt(a, b), 0.11] as const),
          HUE.meteorite,
          { key: "meteorites", ...BEHIND },
        ),
        ...part(
          "earthLead",
          [
            dots([[...leadAt(...SEA_LEAD), 0.11]], HUE.earthLead, {
              key: "seaMud",
              ...BEHIND,
            }),
            word(
              "earthSays",
              "the Earth",
              [leadAt(...SEA_LEAD)[0] + 0.2, leadAt(...SEA_LEAD)[1] - 0.35],
              0.25,
              "left",
              INK,
            ),
          ],
          comes(t, 3),
        ),
        word(
          "acrossSays",
          "lead made by uranium-238 →",
          [-0.35, CHART.y - 0.35],
          0.25,
          "right",
        ),
        word(
          "upSays",
          "↑ lead made by uranium-235",
          [CHART.x, 2.42],
          0.25,
          "left",
        ),
        ...small(
          "slopeSays",
          [
            "Brown: five meteorites. The older things are,",
            "the steeper the line that they fall on.",
          ],
          [CHART.x, -2.7],
        ),
      ],
      chart,
    ),
    ...listed(
      "gneissTells",
      "At least 4.03 billion years",
      [
        "The oldest rock found. But most early",
        "rock was worn away or melted again.",
      ],
      [0.35, 2.35],
      7.0,
      HUE.rockToo,
    ),
    ...listed(
      "zirconTells",
      "At least 4.4 billion years",
      [
        "The oldest grains, washed out of a rock that is",
        "lost. Dated by the uranium locked in them.",
      ],
      [0.35, 1.01],
      7.0,
      HUE.zirconRim,
      comes(t, 1),
    ),
    ...listed(
      "meteoritesTell",
      "4.55 billion, give or take 0.07",
      [
        "Clair Patterson measured lead in meteorites, in 1956.",
        "Uranium makes two kinds of lead, at two speeds, and how",
        "far each has come tells the time since they formed.",
      ],
      [0.35, -0.33],
      7.0,
      HUE.meteorite,
      comes(t, 2),
    ),
    ...listed(
      "earthTells",
      "The Earth: 4.54 billion",
      [
        "Worked out since, with better numbers. It may date the",
        "stuff the Earth gathered from. Its first grains: 4.567.",
      ],
      [0.35, -2.01],
      7.0,
      HUE.earthLead,
      comes(t, 3),
    ),
    ...titles("How old is the Earth?", AGE_SAID[saidAt(t)]!),
  ];
}

// ----- The guesses before -----------------------------------------------------------------------------------------

/** What Kelvin had, in 1863: how hot melted rock is, how fast heat goes through rock, and how fast it gets hotter on the way down. */
export const KELVIN = {
  hot: 3900,
  spread: 1.2e-6,
  /** 1 degree Fahrenheit in 50 feet, in degrees Celsius a meter. */
  slope: 5 / 9 / (50 * 0.3048),
  from: 24,
  to: 400,
} as const;
const YEAR = 365.25 * 86400;
/** How long a ball of rock that only conducts takes to cool so far, in millions of years. */
export const kelvinAge = (slope: number = KELVIN.slope): number =>
  (KELVIN.hot * KELVIN.hot) /
  (Math.PI * KELVIN.spread * slope * slope) /
  YEAR /
  1e6;
/** The error function, to about a part in a million (Abramowitz and Stegun 7.1.26). */
export function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * x);
  return (
    1 -
    t *
      (0.254829592 +
        t *
          (-0.284496736 +
            t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) *
      libm.exp(-x * x)
  );
}
/** How hot such a ball is, so many kilometers down after so many million years. */
export const heatAt = (km: number, ma: number): number =>
  KELVIN.hot *
  erf((km * 1000) / (2 * Math.sqrt(KELVIN.spread * ma * 1e6 * YEAR)));
const DOWN = { x: -6.6, y: 2.05, perC: 5.0 / 4000, perKm: 4.0 / 200 } as const;
export const downAt = (celsius: number, km: number): Vec => [
  DOWN.x + celsius * DOWN.perC,
  DOWN.y - km * DOWN.perKm,
];
export const GUESSES_SAID = [
  "Lord Kelvin asked how long a melted Earth takes to cool. His answer: about 100 million years.",
  "His sum was right, and his picture wrong. The rock inside creeps, and brings heat up as it goes.",
  "Then uranium gave a clock that doesn't depend on heat at all.",
] as const;
export const GUESSES = [
  {
    key: "kelvinSaid",
    n: 0,
    when: "1863, Kelvin",
    from: 24,
    to: 400,
    says: "24 to 400 million years",
  },
  {
    key: "perrySaid",
    n: 1,
    when: "1895, Perry",
    from: 0,
    to: 2000,
    says: "any age up to 2 billion fits",
  },
  {
    key: "rocksSaid",
    n: 2,
    when: "then rocks, by uranium",
    from: 0,
    to: 2000,
    says: "at least 2 billion",
  },
  {
    key: "pattersonSaid",
    n: 2,
    when: "1956, Patterson",
    from: 0,
    to: 4550,
    says: "4.55 billion",
  },
] as const;
const SPAN = { x: 1.95, perMa: 3.6 / 4550 } as const;
function guesses({ step: t }: EarthHistoryBuild): Element[] {
  const curve = (ma: number): Vec[] =>
    Array.from({ length: 61 }, (_, i): Vec => {
      const km = (i / 60) * 200;
      return downAt(heatAt(km, ma), km);
    });
  // What a creeping inside gives: a stiff lid, and under it nearly one heat.
  const creeping: Vec[] = Array.from({ length: 61 }, (_, i): Vec => {
    const km = (i / 60) * 200;
    return downAt(1400 * Math.min(1, km / 90) + 0.4 * Math.max(0, km - 90), km);
  });
  return [
    ...part("heatChart", [
      fill(
        "heatPaper",
        [box(DOWN.x, DOWN.y - 4, DOWN.x + 5, DOWN.y)],
        HUE.paper,
      ),
      pen([curve(kelvinAge())], HUE.kelvin, 0.06, "afterKelvin"),
      word("topSays", "the ground", [DOWN.x, 2.17], 0.25, "left"),
      word("hotSays", "3,900 °C →", [DOWN.x + 5, 2.17], 0.25, "right"),
      word("deepSays", "200 km down", [DOWN.x, DOWN.y - 4.32], 0.25, "left"),
    ]),
    ...part(
      "tooFlat",
      [pen([curve(AGE)], HUE.line, 0.04, "afterAll")],
      comes(t, 1),
    ),
    ...part(
      "creepingInside",
      [pen([creeping], HUE.true, 0.06, "asItIs")],
      comes(t, 1),
    ),
    ...part("kelvinSum", [
      head("What he knew", [-0.95, 2.35]),
      ...small(
        "says",
        [
          "In mines it gets hotter by about 1 °F every 50 feet, 36 °C a km.",
          "A melted ball starts steeper, and flattens as its skin cools.",
          "To cool to that slope takes some 96 million years.",
        ],
        [-0.95, 1.97],
      ),
    ]),
    ...part(
      "whatHeMissed",
      [
        head("What he didn't", [-0.95, 0.85]),
        ...small(
          "says",
          [
            "John Perry, once his helper, saw it in 1895: if the inside can flow,",
            "heat keeps coming, and the slope stays steep for billions of years.",
            "Radioactive heat, often named, would hardly have changed his sum.",
          ],
          [-0.95, 0.47],
        ),
      ],
      comes(t, 1),
    ),
    ...part("howFarOff", [
      ...GUESSES.flatMap(({ key, n, when, from, to, says }, i) => {
        const y = -0.95 - i * 0.5;
        return part(
          key,
          [
            word("when", when, [-0.95, y - 0.08], 0.25, "left"),
            fill(
              "guessBar",
              [
                box(
                  SPAN.x + from * SPAN.perMa,
                  y - 0.1,
                  SPAN.x + to * SPAN.perMa,
                  y + 0.14,
                ),
              ],
              i === 0 ? HUE.kelvin : i === 1 ? HUE.true : HUE.meteorite,
            ),
            word(
              "guessSays",
              says,
              [
                i === 3
                  ? SPAN.x + to * SPAN.perMa - 0.12
                  : SPAN.x + to * SPAN.perMa + 0.14,
                y - 0.07,
              ],
              0.25,
              i === 3 ? "right" : "left",
              ...(i === 3 ? ["#ffffff"] : []),
            ),
          ],
          comes(t, n),
        );
      }),
    ]),
    ...(
      [
        ["kelvinKey", HUE.kelvin, "after 96 million years, by Kelvin's sum", 0],
        [
          "stillKey",
          HUE.line,
          "after 4.5 billion, if nothing moved: 5 °C a km, far too little",
          1,
        ],
        [
          "creepKey",
          HUE.true,
          "as it is, drawn by hand: a stiff lid over rock that creeps",
          1,
        ],
      ] as const
    ).flatMap(([key, hue, says, n], i) =>
      part(
        key,
        [
          fill(
            "swatch",
            [box(-7.45, -2.58 - i * 0.34, -7.1, -2.52 - i * 0.34)],
            hue,
          ),
          word("is", says, [-6.95, -2.64 - i * 0.34], 0.25, "left"),
        ],
        comes(t, n),
      ),
    ),
    ...titles("The guesses before", GUESSES_SAID[saidAt(t)]!),
  ];
}

// ----- All of time, in squares ------------------------------------------------------------------------------------

export const FRAME: Square = [-7.45, -2.85, -2.0, 2.6];
const WIDE = FRAME[2] - FRAME[0];
const TALL = FRAME[3] - FRAME[1];
/** How many squares there are in each picture, and how many to a row. */
export const LEVELS = [
  { n: AGE, across: 68 },
  { n: 1000, across: 32 },
  { n: 1000, across: 32 },
] as const;
/** How much of a picture one of its squares is, across. */
export const SHARE = [1 / 68, 1 / 32] as const;
/** People like us, in thousands of years (Hublin and others 2017); since writing began; and a long life in years. */
export const SPANS = { people: 315, writing: 5.4, life: 80 } as const;
/** Where a square is in its picture, whose own corners are at 0 and 1. */
export function cellOf(level: number, i: number): Square {
  const { across } = LEVELS[level]!;
  const [c, r] = [i % across, Math.floor(i / across)];
  return [c / across, 1 - (r + 1) / across, (c + 1) / across, 1 - r / across];
}
export const SQUARES_SAID = [
  "All of the Earth's time. Each square is a million years, and there are 4,540.",
  "The last square, opened. Inside are a thousand squares, of a thousand years each.",
  "The last of those, opened. Each square is now one year, and a long life is 80.",
] as const;
function squares({ step: t }: EarthHistoryBuild): Element[] {
  const z = Math.min(2, into(t, 1) + into(t, 2));
  /** Where a picture's corners are when the frame shows so deep. */
  const sheet = (level: number): Square => {
    let sq: Square = [0, 0, 1, 1];
    // The frame holds picture `f` and is on its way into its last square.
    const f = Math.min(1, Math.floor(z));
    const go = z - f;
    if (level < f) {
      return [0, 0, 0, 0];
    }
    const last = cellOf(f, LEVELS[f]!.n - 1);
    const s = libm.pow(SHARE[f]!, go);
    const k = SHARE[f]!;
    const fix: Vec = [last[0] / (1 - k), last[1] / (1 - k)];
    const put = ([a, b, c, d]: Square): Square => [
      (a - fix[0]) / s + fix[0],
      (b - fix[1]) / s + fix[1],
      (c - fix[0]) / s + fix[0],
      (d - fix[1]) / s + fix[1],
    ];
    for (let l = level; l > f; l--) {
      const at = cellOf(l - 1, LEVELS[l - 1]!.n - 1);
      const [w, h] = [at[2] - at[0], at[3] - at[1]];
      sq = [
        at[0] + sq[0] * w,
        at[1] + sq[1] * h,
        at[0] + sq[2] * w,
        at[1] + sq[3] * h,
      ];
    }
    return put(sq);
  };
  /** How plainly the squares inside a picture's last one are drawn. */
  const plainAt = (level: number): number => {
    const at = sheet(level);
    return level === 0
      ? at[2] > at[0]
        ? 1
        : 0
      : clamp((((at[2] - at[0]) * WIDE) / LEVELS[level]!.across - 0.05) / 0.07);
  };
  const opened = (level: number): number => plainAt(level + 1);
  const lastOf = (level: number): Element[] => {
    const left = level < 2 ? opened(level) : 0;
    if (left <= 0 || left >= 0.99) {
      return [];
    }
    const at = sheet(level);
    const c = cellOf(level, LEVELS[level]!.n - 1);
    const [w, h] = [at[2] - at[0], at[3] - at[1]];
    const pad = 0.09 / LEVELS[level]!.across;
    return part(
      "lastSquare",
      [
        facets(
          [
            box(
              FRAME[0] + Math.max(0, at[0] + (c[0] + pad) * w) * WIDE,
              FRAME[1] + Math.max(0, at[1] + (c[1] + pad) * h) * TALL,
              FRAME[0] + Math.min(1, at[0] + (c[2] - pad) * w) * WIDE,
              FRAME[1] + Math.min(1, at[1] + (c[3] - pad) * h) * TALL,
            ),
          ],
          level === 0 ? ERAS[2].hue : HUE.writing,
          { key: "lastShape", ...BEHIND },
        ),
      ],
      1 - left,
    );
  };
  const shown = [0, 1, 2].flatMap((level) => {
    const at = sheet(level);
    const [w, h] = [at[2] - at[0], at[3] - at[1]];
    // A picture is drawn once its squares can be told apart.
    const { n, across } = LEVELS[level]!;
    const plain = plainAt(level);
    if (w <= 0 || plain <= 0.01) {
      return [];
    }
    const by = new Map<string, Vec[][]>();
    for (let i = 0; i < n; i++) {
      const c = cellOf(level, i);
      const pad = 0.09 / across;
      const x0 = Math.max(0, at[0] + (c[0] + pad) * w);
      const x1 = Math.min(1, at[0] + (c[2] - pad) * w);
      const y0 = Math.max(0, at[1] + (c[1] + pad) * h);
      const y1 = Math.min(1, at[1] + (c[3] - pad) * h);
      if (x1 <= x0 || y1 <= y0) {
        continue;
      }
      const ago = n - i;
      // The last square gives way to what is in it.
      if (ago === 1 && level < 2 && opened(level) > 0) {
        continue;
      }
      const hue =
        level === 0
          ? hueOf(ago - 0.5)
          : level === 1
            ? ago <= Math.round(SPANS.writing)
              ? HUE.writing
              : ago <= SPANS.people
                ? HUE.people
                : ERAS[2].hue
            : ago <= SPANS.life
              ? HUE.life
              : HUE.writing;
      by.set(hue, [
        ...(by.get(hue) ?? []),
        box(
          FRAME[0] + x0 * WIDE,
          FRAME[1] + y0 * TALL,
          FRAME[0] + x1 * WIDE,
          FRAME[1] + y1 * TALL,
        ),
      ]);
    }
    return part(
      (["millions", "thousands", "years"] as const)[level]!,
      [
        ...[...by].map(([hue, all], i) =>
          facets(all, hue, { key: `hue${i}`, ...BEHIND }),
        ),
        ...lastOf(level),
      ],
      plain,
    );
  });
  const X = -1.45;
  const keys = (rows: readonly (readonly [string, string])[], y: number) =>
    rows.flatMap(([hue, says], i) => [
      fill(
        `swatch${i}`,
        [box(X, y - i * 0.4 - 0.05, X + 0.32, y - i * 0.4 + 0.15)],
        hue,
      ),
      word(`is${i}`, says, [X + 0.48, y - i * 0.4 - 0.04], 0.25, "left"),
    ]);
  return [
    ...part("squareFrame", [
      pen(
        [[...box(...FRAME), [FRAME[0], FRAME[1]]]],
        HUE.iceRim,
        0.02,
        "frameLine",
      ),
    ]),
    ...shown,
    ...part(
      "millionsSay",
      [
        head("A square is a million years", [X, 2.2]),
        ...keys(
          [
            [EONS[0].hue, "the young Earth: 509 squares"],
            [EONS[1].hue, "Archean, the first sure life: 1,531"],
            [EONS[2].hue, "Proterozoic, mostly microbes: 1,961"],
            [ERAS[0].hue, "Paleozoic, shells, fish, forests: 287"],
            [ERAS[1].hue, "Mesozoic, the dinosaurs' time: 186"],
            [ERAS[2].hue, "Cenozoic, since then: 66"],
          ],
          1.72,
        ),
        ...small(
          "says",
          [
            "Read it like a page: the oldest square is at",
            "the top left, and today the last at the bottom.",
          ],
          [X, -0.95],
        ),
      ],
      gone(comes(t, 1)),
    ),
    ...part(
      "thousandsSay",
      [
        head("A square is a thousand years", [X, 2.2]),
        ...keys(
          [
            [HUE.people, "people like us: some 315 squares"],
            [HUE.writing, "since the first writing: about 5"],
            [ERAS[2].hue, "the rest of the last million years"],
          ],
          1.72,
        ),
        ...small(
          "says",
          [
            "The oldest bones much like ours are about",
            "315,000 years old. The first writing known",
            "is about 5,400 years old.",
          ],
          [X, 0.2],
        ),
      ],
      here(comes(t, 1)) * gone(comes(t, 2)),
    ),
    ...part(
      "yearsSay",
      [
        head("A square is a year", [X, 2.2]),
        ...keys(
          [
            [HUE.life, "a long life: 80 squares"],
            [HUE.writing, "the rest of the last thousand years"],
          ],
          1.72,
        ),
        ...small(
          "says",
          [
            "In the first picture this whole page is a",
            "thousandth of the last square, and a life",
            "is 1 part in 12,500 of it: too small to draw.",
          ],
          [X, 0.6],
        ),
      ],
      here(comes(t, 2)),
    ),
    ...titles("All of time, in squares", SQUARES_SAID[saidAt(t)]!),
  ];
}

// ----- Where the continents were ----------------------------------------------------------------------------------

export const LANDS = {
  africa: { name: "Africa", hue: "#d0a24c" },
  south: { name: "South America", hue: "#7f9a5c" },
  north: { name: "North America", hue: "#c27a5a" },
  eurasia: { name: "Europe and Asia", hue: "#8f86b8" },
  india: { name: "India", hue: "#c76f8d" },
  australia: { name: "Australia", hue: "#c9b53f" },
  antarctica: { name: "Antarctica", hue: "#9fb4bd" },
} as const satisfies Record<Piece["land"], { name: string; hue: string }>;
type Turn = readonly [w: number, x: number, y: number, z: number];
const turnAt = (p: Piece, i: number): Turn => {
  if (i === 0) {
    return [1, 0, 0, 0];
  }
  const [x, y, z] = p.turns.slice((i - 1) * 3, i * 3).map((v) => v / 10000) as [
    number,
    number,
    number,
  ];
  return [Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)), x, y, z];
};
/** The turn that carries a piece from where it is to where it was, between the model's by the shorter way. */
export function turnBack(p: Piece, ma: number): Turn {
  const u = Math.min(p.turns.length / 3, ma / 50);
  const i = Math.min(Math.floor(u), p.turns.length / 3 - 1);
  const [a, b] = [turnAt(p, i), turnAt(p, i + 1)];
  const near =
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = a.map((v, k) => lerp(v, b[k]! * near, u - i));
  const n = Math.hypot(...q);
  return q.map((v) => v / n) as unknown as Turn;
}
const turned = ([w, x, y, z]: Turn, [a, b, c]: Point3): Point3 => {
  const [i, j, k] = [
    2 * (y * c - z * b),
    2 * (z * a - x * c),
    2 * (x * b - y * a),
  ];
  return [
    a + w * i + (y * k - z * j),
    b + w * j + (z * i - x * k),
    c + w * k + (x * j - y * i),
  ];
};
let units: (readonly Point3[])[] | undefined;
const rings = (): (readonly Point3[])[] =>
  (units ??= PIECES.map((p) =>
    decodeLoop(p.ring).map(([x, y]) => toUnit(x / 5, y / 5)),
  ));
/** A place of a piece as it was, in longitude and latitude. */
export const placeThen = (i: number, at: Point3, ma: number): Vec =>
  fromUnit(turned(turnBack(PIECES[i]!, ma), at));
/** The land on a globe seen from over a place, so many million years ago. */
export function landThen(
  ma: number,
  over: Vec,
  [cx, cy]: Vec,
  r: number,
): Record<Piece["land"], Vec[][]> {
  const view = viewFrom(over[0], over[1]);
  const out = Object.fromEntries(
    Object.keys(LANDS).map((k) => [k, [] as Vec[][]]),
  ) as Record<Piece["land"], Vec[][]>;
  const all = rings();
  for (const [i, p] of PIECES.entries()) {
    if (p.from > 0 && ma > p.from + 1e-9) {
      continue;
    }
    if (p.from === 0 && ma > 0) {
      continue;
    }
    const q = turnBack(p, ma);
    const flat = new Float64Array(
      all[i]!.flatMap((u) => [...fromUnit(turned(q, u))]),
    );
    for (const loop of clipToDisc([aroundSmaller(flat)], view)) {
      out[p.land].push(loop.map(([x, y]): Vec => [cx + x * r, cy + y * r]));
    }
  }
  return out;
}
/** When each step is, in millions of years ago. */
export const WHEN = [500, 300, 200, 100, 0] as const;
export const whenAt = (step: number): number => {
  const i = Math.min(WHEN.length - 2, Math.floor(step));
  return lerp(WHEN[i]!, WHEN[i + 1]!, into(step, i + 1));
};
export const CONTINENTS_SAID = [
  "500 million years ago the lands were apart, and the south was mostly one.",
  "300 million years ago they had met. Nearly all land was one: Pangaea.",
  "200 million years ago it was about to break up.",
  "100 million years ago the Atlantic was opening, and India was on its way north.",
  "Today. They still move, by a few centimeters a year.",
] as const;
const GLOBES = [
  { key: "oneSide", at: [-5.1, 0.1] as Vec, over: [0, 0] as Vec },
  { key: "otherSide", at: [-0.25, 0.1] as Vec, over: [180, 0] as Vec },
] as const;
const ROUND = 2.33;
const circle = ([x, y]: Vec, r: number): Vec[] =>
  Array.from({ length: 96 }, (_, i): Vec => {
    const a = (i * Math.PI) / 48;
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });
function continents({ step: t }: EarthHistoryBuild): Element[] {
  const ma = whenAt(t);
  const X = 2.6;
  return [
    ...GLOBES.flatMap(({ key, at, over }) => {
      const land = landThen(ma, over, at, ROUND);
      return part(key, [
        fill("seaDisc", [circle(at, ROUND)], HUE.water),
        ...(Object.keys(LANDS) as Piece["land"][]).flatMap((k) =>
          land[k].length === 0
            ? []
            : [facets(land[k], LANDS[k].hue, { key: k, ...BEHIND })],
        ),
        word(
          "sideSays",
          key === "oneSide" ? "one side" : "the other side",
          [at[0], at[1] - ROUND - 0.32],
          0.25,
          "center",
          HUE.said,
        ),
      ]);
    }),
    ...part("whenNow", [
      word(
        "ago",
        ma < 0.5 ? "today" : `${Math.round(ma)} million years ago`,
        [X, 2.2],
        0.34,
        "left",
      ),
    ]),
    ...part(
      "landKey",
      (Object.keys(LANDS) as Piece["land"][]).flatMap((k, i) => [
        fill(
          `${k}Swatch`,
          [box(X, 1.55 - i * 0.35, X + 0.32, 1.75 - i * 0.35)],
          LANDS[k].hue,
        ),
        word(
          `${k}Says`,
          LANDS[k].name,
          [X + 0.48, 1.57 - i * 0.35],
          0.25,
          "left",
        ),
      ]),
    ),
    ...small(
      "howKnown",
      [
        "Worked out from magnetism in rock,",
        "matching rocks and fossils, and the",
        "ages of the sea floor.",
        "The further back, the less sure: how",
        "far east or west a land lay is then",
        "partly a guess.",
      ],
      [X, -1.05],
    ),
    ...small(
      "credit",
      [
        "Today's coasts, carried back: the shores then were elsewhere. Plate model: Merdith and others (2021), CC BY 4.0.",
      ],
      [-7.45, -3.25],
    ),
    ...titles("How the continents have moved", CONTINENTS_SAID[saidAt(t)]!),
  ];
}

// ----- The story --------------------------------------------------------------------------------------------------

export const STORY = [
  {
    key: "meltedBall",
    name: "A ball of melted rock",
    from: 4567,
    to: 4500,
    when: "From 4.57 billion years ago, for tens of millions of years",
    says: [
      "Dust and rocks around the young Sun struck and stuck together.",
      "The blows melted them, and the iron sank to the middle.",
    ],
    sure: [
      "The first solid grains are dated well, to 4.567 billion years.",
      "How long the Earth took to gather is less sure.",
    ],
  },
  {
    key: "moonBirth",
    name: "The Moon",
    from: 4510,
    to: 4350,
    when: "Between 4.51 and 4.35 billion years ago",
    says: [
      "Most likely a body about as large as Mars struck the Earth, and",
      "what was thrown out gathered into the Moon.",
    ],
    sure: [
      "Moon rocks are so like the Earth's that most agree on a blow.",
      "When it came is debated: some grains say 4.51, many rocks 4.35.",
    ],
  },
  {
    key: "firstOceans",
    name: "The first oceans",
    from: 4400,
    to: 3700,
    when: "Perhaps by 4.4 billion years ago, surely by 3.7",
    says: [
      "As the Earth cooled, steam from its rocks could rain down, and",
      "water gathered in the low places.",
    ],
    sure: [
      "Grains of 4.3 and 4.4 billion years carry a hint of water.",
      "Rock laid down in the sea is known from about 3.7.",
    ],
  },
  {
    key: "firstLife",
    name: "The first life",
    from: 4100,
    to: 3480,
    when: "By 3.48 billion years ago, perhaps long before",
    says: [
      "Microbes built mounds, layer on layer, in shallow water. For",
      "most of the Earth's time nothing larger lived.",
    ],
    sure: [
      "Mounds in Australia, 3.48 billion years old, convince most.",
      "Signs from 3.7, 3.77 and 4.1 billion are debated.",
    ],
  },
  {
    key: "oxygenComes",
    name: "Oxygen in the air",
    from: 2430,
    to: 2220,
    when: "From about 2.43 billion years ago",
    says: [
      "Microbes that live on light give off oxygen. In time some of it",
      "stayed in the air, and changed the land, the sea and life.",
    ],
    sure: [
      "It came and went for some 200 million years before it stayed.",
      "There was still far less than today.",
    ],
  },
  {
    key: "snowballEarth",
    name: "Snowball Earth",
    from: 717,
    to: 635,
    when: "717 to 659, and about 645 to 635 million years ago",
    says: [
      "Twice the ice came down to the sea even near the equator. Gas",
      "from volcanoes built up in the air, and warmed it again.",
    ],
    sure: [
      "Marks of ice in warm places are found all over the world.",
      "How much open water was left is debated.",
    ],
  },
  {
    key: "animalsSpread",
    name: "Animals everywhere",
    from: 538.8,
    to: 500,
    when: "From about 539 million years ago",
    says: [
      "Within some tens of millions of years most of the great groups",
      "of animals are in the rocks, many with shells and legs.",
    ],
    sure: [
      "Soft animals lived before, and left few traces.",
      "The land, on the globe, was still bare.",
    ],
  },
  {
    key: "oneLand",
    name: "One land: Pangaea",
    from: 320,
    to: 200,
    when: "About 300 to 200 million years ago",
    says: [
      "The continents had met, and nearly all land was one. Then it",
      "came apart, and the Atlantic opened in between.",
    ],
    sure: [
      "Coasts, rocks, fossils and magnetism all agree.",
      "There were such lands before it, far less well known.",
    ],
  },
  {
    key: "iceAges",
    name: "The ice ages",
    from: 2.6,
    to: 0,
    when: "The past 2.6 million years",
    says: [
      "Ice sheets came and went in the north, lately about every",
      "100,000 years. They were last at their largest from 26,500 to",
      "about 19,000 years ago, as drawn here.",
    ],
    sure: ["For the past 11,500 years we have lived in a warm spell."],
  },
] as const;
const BALL: Vec = [-5.25, 0.35];
const SIZE = 1.95;
const STRIP = { x: -7.45, y: -2.4, per: 14.9 / 4567 } as const;
export const stripAt = (ma: number): number =>
  STRIP.x + (4567 - ma) * STRIP.per;
/** What the last three globes show: a time, and the place they are seen from over. */
function seen(t: number): { readonly ma: number; readonly over: Vec } {
  const [a, b] = [into(t, 7), into(t, 8)];
  return {
    ma: lerp(lerp(500, 250, a), 0, b),
    over: [lerp(lerp(140, 0, a), -40, b), lerp(lerp(-10, 5, a), 48, b)],
  };
}
/** How far south the ice came at its largest, drawn by hand. */
const ICE: readonly Vec[] = [
  [-128, 49],
  [-105, 48],
  [-88, 41],
  [-72, 41],
  [-56, 48],
  [-40, 60],
  [-22, 63],
  [-8, 53],
  [8, 53],
  [22, 53],
  [38, 58],
  [55, 67],
  [85, 73],
  [120, 78],
  [175, 78],
  [-160, 72],
  [-145, 62],
];
function story({ step: t }: EarthHistoryBuild): Element[] {
  const now = saidAt(t);
  const s = STORY[now]!;
  const turn = now === 0 ? 1 : clamp((into(t, now) - 0.35) / 0.5);
  const spot = (u: number, v: number): Vec => [
    BALL[0] + u * SIZE,
    BALL[1] + v * SIZE,
  ];
  const melted = 1 - into(t, 2);
  const sea = into(t, 2);
  const moon = into(t, 1);
  const islands = comes(t, 2) * (1 - comes(t, 6));
  const cold = comes(t, 5) * (1 - comes(t, 6));
  const maps = comes(t, 6);
  const next = random(17);
  const crust = Array.from({ length: 16 }, () => {
    const [a, d, r] = [
      next() * 2 * Math.PI,
      Math.sqrt(next()) * 0.78,
      0.07 + 0.1 * next(),
    ];
    return Array.from({ length: 9 }, (_, i): Vec => {
      const b = (i / 9) * 2 * Math.PI;
      const k = r * (0.75 + 0.5 * next());
      return spot(
        d * libm.cos(a) + k * libm.cos(b),
        d * libm.sin(a) + k * libm.sin(b),
      );
    });
  });
  const ring = Array.from({ length: 70 }, () => {
    const [a, d] = [next() * 2 * Math.PI, 1.1 + 0.1 * next()];
    return { a, d, r: 0.018 + 0.03 * next() };
  });
  const M: Vec = [BALL[0] + 1.78, BALL[1] + 1.92];
  const { ma, over } = seen(Math.max(6, t));
  const land = maps > 0.01 ? landThen(ma, over, BALL, SIZE) : undefined;
  const iced = comes(t, 8);
  const sheet = (() => {
    if (iced <= 0.01) {
      return [];
    }
    const r = new Float64Array(
      ICE.flatMap((p, i) => {
        // The short way around, a few degrees at a time.
        const q = ICE[(i + 1) % ICE.length]!;
        const d = ((q[0] - p[0] + 540) % 360) - 180;
        return Array.from({ length: 6 }, (_, k) => [
          p[0] + (d * k) / 6,
          lerp(p[1], q[1], k / 6) + 1.1 * libm.sin(k * 2.1 + i),
        ]).flat();
      }),
    );
    return clipToDisc([aroundSmaller(r)], viewFrom(over[0], over[1])).map((l) =>
      l.map(([x, y]): Vec => [BALL[0] + x * SIZE, BALL[1] + y * SIZE]),
    );
  })();
  const said = (i: number): Element[] => {
    const e = STORY[i]!;
    return [
      word("whenSays", e.when, [-2.55, 2.2], 0.29, "left", HUE.kelvin),
      ...small("says", e.says, [-2.55, 1.6]),
      head("How sure?", [-2.55, 0.2]),
      ...small("sure", e.sure, [-2.55, -0.2]),
    ];
  };
  return [
    ...part("theEarth", [
      ...part(
        "airRim",
        [fill("airDisc", [circle(BALL, SIZE + 0.13)], HUE.air)],
        comes(t, 4),
      ),
      fill("globeDisc", [circle(BALL, SIZE)], HUE.melt),
      ...part(
        "crustPatches",
        [soft(crust, HUE.crust, { key: "crustShapes", ...BEHIND })],
        melted,
      ),
      ...part(
        "oceans",
        [fill("seaDisc", [circle(BALL, SIZE)], HUE.water)],
        sea,
      ),
      ...part(
        "firstIslands",
        [
          soft(
            (
              [
                [-0.45, 0.35, 0.2],
                [0.25, 0.1, 0.15],
                [0.5, -0.42, 0.18],
                [-0.3, -0.5, 0.12],
                [0.15, 0.62, 0.1],
              ] as const
            ).map(([u, v, r], k) =>
              Array.from({ length: 8 }, (_, i): Vec => {
                const a = (i / 8) * 2 * Math.PI;
                const d = r * (0.8 + 0.35 * libm.sin(3 * a + k * 2));
                return spot(u + d * libm.cos(a) * 1.3, v + d * libm.sin(a));
              }),
            ),
            HUE.land,
            { key: "islandShapes", ...BEHIND },
          ),
        ],
        islands,
      ),
      ...(land === undefined
        ? []
        : part(
            "landThen",
            [
              fill("seaDisc", [circle(BALL, SIZE)], HUE.water),
              facets(Object.values(land).flat(), HUE.land, {
                key: "landShapes",
                ...BEHIND,
              }),
            ],
            maps,
          )),
      ...part(
        "allIce",
        [
          fill("iceDisc", [circle(BALL, SIZE)], HUE.ice),
          pen(
            [
              [
                spot(-0.7, 0.3),
                spot(-0.35, 0.18),
                spot(-0.1, 0.36),
                spot(0.3, 0.22),
              ],
              [
                spot(-0.2, -0.35),
                spot(0.15, -0.2),
                spot(0.5, -0.4),
                spot(0.78, -0.25),
              ],
              [spot(-0.55, -0.6), spot(-0.3, -0.52), spot(-0.05, -0.68)],
            ],
            HUE.iceRim,
            0.04,
            "iceCracks",
          ),
        ],
        cold,
      ),
      ...part(
        "iceSheets",
        sheet.length === 0
          ? []
          : [facets(sheet, HUE.ice, { key: "sheetShape", ...BEHIND })],
        iced,
      ),
    ]),
    ...part(
      "flungOut",
      [
        dots(
          ring.map(({ a, d, r }) => {
            const from: Vec = [
              BALL[0] + SIZE * d * 0.98 * libm.cos(a),
              BALL[1] + SIZE * d * 0.94 * libm.sin(a),
            ];
            const g = clamp(moon * 1.5 - 0.6);
            return [lerp(from[0], M[0], g), lerp(from[1], M[1], g), r] as const;
          }),
          HUE.melt,
          { key: "bitsOut", ...BEHIND },
        ),
      ],
      Math.min(clamp(moon * 4), clamp((0.99 - moon) * 6)),
    ),
    ...part(
      "youngMoon",
      [dots([[...M, 0.27]], HUE.moon, { key: "moonDisc", ...BEHIND })],
      clamp(moon * 3 - 2) * (1 - comes(t, 2)),
    ),
    ...part(
      "mounds",
      [
        fill("moundGround", [box(-3.95, -1.62, -2.75, -1.45)], HUE.land),
        ...[0, 1, 2].map((k) =>
          facets(
            [-3.72, -3.35, -2.98].map((x, i) => {
              const r = (0.2 - 0.02 * i) * (1 - k * 0.28);
              return [
                ...Array.from({ length: 15 }, (_, j): Vec => {
                  const a = (j / 14) * Math.PI;
                  return [x + r * libm.cos(a), -1.46 + 1.5 * r * libm.sin(a)];
                }),
              ];
            }),
            k === 1 ? HUE.land : HUE.green,
            { key: `moundLayer${k}`, ...BEHIND },
          ),
        ),
      ],
      comes(t, 3) * (1 - comes(t, 4)),
    ),
    ...(turn < 0.99
      ? part("storyWas", said(Math.max(0, now - 1)), clamp(1 - turn * 2))
      : []),
    ...part(s.key, said(now), now === 0 ? 1 : clamp(turn * 2 - 1)),
    ...part("timeStrip", [
      ...[...EONS, { key: "phanerozoic", to: 0, hue: ERAS[0].hue }].map(
        (e, i) =>
          fill(
            `${e.key}Strip`,
            [
              box(
                stripAt(i === 0 ? 4567 : EONS[i - 1]!.to),
                STRIP.y - 0.1,
                stripAt(e.to),
                STRIP.y + 0.14,
              ),
            ],
            e.hue,
          ),
      ),
      ...[4, 3, 2, 1].map((n) =>
        word(
          `at${n}`,
          `${n} billion`,
          [stripAt(n * 1000), STRIP.y - 0.5],
          0.25,
          "center",
        ),
      ),
      word("atNow", "today", [7.45, STRIP.y - 0.5], 0.25, "right"),
    ]),
    ...part("whereWeAre", [
      (() => {
        const was = STORY[Math.max(0, now - 1)]!;
        const g = now === 0 ? 1 : into(t, now);
        const a = lerp(stripAt(was.from), stripAt(s.from), g);
        const b = lerp(stripAt(was.to), stripAt(s.to), g);
        return fill(
          "rangeMark",
          [
            box(
              Math.min(a, 7.38),
              STRIP.y + 0.2,
              Math.max(b, Math.min(a, 7.38) + 0.07),
              STRIP.y + 0.32,
            ),
          ],
          HUE.kelvin,
        );
      })(),
    ]),
    ...small(
      "scale",
      [
        "The globes are drawn simply, by hand until there are maps to go by. The bar shows all of the Earth's time, to scale.",
      ],
      [-7.45, -3.27],
    ),
    ...titles("The Earth's story", `${now + 1} of ${STORY.length}. ${s.name}.`),
  ];
}

// ----- The names of the ages --------------------------------------------------------------------------------------

export const NAMES_SAID = [
  "The Earth's time has four great parts. The last, with plenty of fossils, is only the last eighth.",
  "That last part, opened: three eras. Each border is where life changed.",
  "And twelve periods. Their borders too are mostly where living things changed.",
] as const;
const WHOLE = { x: -7.45, y: 2.1, per: 14.9 / AGE } as const;
const LATE = { x: -7.45, y: 0.55, per: 14.9 / 538.8 } as const;
export const wholeAt = (ma: number): number => WHOLE.x + (AGE - ma) * WHOLE.per;
export const lateAt = (ma: number): number => LATE.x + (538.8 - ma) * LATE.per;
function names({ step: t }: EarthHistoryBuild): Element[] {
  const eras = comes(t, 1);
  const periods = comes(t, 2);
  return [
    ...part("greatParts", [
      ...EONS.map((e, i) =>
        fill(
          `${e.key}Bar`,
          [
            box(
              wholeAt(i === 0 ? AGE : EONS[i - 1]!.to),
              WHOLE.y,
              wholeAt(e.to),
              WHOLE.y + 0.55,
            ),
          ],
          e.hue,
        ),
      ),
      ...ERAS.map((e) =>
        fill(
          `${e.key}Bar`,
          [box(wholeAt(e.from), WHOLE.y, wholeAt(e.to), WHOLE.y + 0.55)],
          e.hue,
        ),
      ),
      ...EONS.map((e, i) =>
        word(
          `${e.key}Name`,
          e.name,
          [
            (wholeAt(i === 0 ? AGE : EONS[i - 1]!.to) + wholeAt(e.to)) / 2,
            WHOLE.y + 0.19,
          ],
          0.25,
          "center",
          INK,
        ),
      ),
      word("lastName", "Phanerozoic", [7.45, WHOLE.y - 0.32], 0.25, "right"),
      ...(
        [
          ["4,540", AGE, "left"],
          ["4,031", 4031, "center"],
          ["2,500", 2500, "center"],
          ["539 million years ago", 538.8, "right"],
        ] as const
      )
        .map(([says, ma, align], i) =>
          word(`from${i}`, says, [wholeAt(ma), WHOLE.y - 0.32], 0.25, align),
        )
        .filter((_, i) => i !== 1 || true),
    ]),
    ...part(
      "opened",
      [
        pen(
          [
            [
              [wholeAt(538.8), WHOLE.y - 0.45],
              [-7.45, LATE.y + 0.62],
            ],
            [
              [7.45, WHOLE.y - 0.45],
              [7.45, LATE.y + 0.62],
            ],
          ],
          HUE.iceRim,
          0.03,
          "opensOut",
        ),
      ],
      eras,
    ),
    ...part(
      "threeEras",
      [
        ...ERAS.map((e) =>
          fill(
            `${e.key}Era`,
            [box(lateAt(e.from), LATE.y, lateAt(e.to), LATE.y + 0.55)],
            e.hue,
          ),
        ),
        ...ERAS.map((e) =>
          word(
            `${e.key}EraName`,
            e.name,
            [(lateAt(e.from) + lateAt(e.to)) / 2, LATE.y + 0.19],
            0.25,
            "center",
            INK,
          ),
        ),
      ],
      eras,
    ),
    ...part(
      "twelvePeriods",
      PERIODS.flatMap(([name, from], i) => {
        const to = PERIODS[i + 1]?.[1] ?? 0;
        const e = ERAS.find((x) => from <= x.from && from > x.to)!;
        const mid = (lateAt(from) + lateAt(to)) / 2;
        const row = i === 11 ? 2 : i % 2;
        const x = i === 11 ? 7.45 : i === 10 ? 7.28 : mid;
        return [
          fill(
            `${name}Box`,
            [
              box(
                lateAt(from) + 0.015,
                LATE.y - 0.32,
                Math.max(lateAt(to) - 0.015, lateAt(from) + 0.05),
                LATE.y - 0.06,
              ),
            ],
            e.hue,
          ),
          pen(
            [
              [
                [i === 9 ? mid - 0.14 : mid, LATE.y - 0.36],
                [i === 9 ? mid - 0.14 : mid, LATE.y - 0.5 - row * 0.3],
              ],
            ],
            HUE.line,
            0.02,
            `${name}Lead`,
          ),
          word(
            `${name}Name`,
            name,
            [x, LATE.y - 0.74 - row * 0.3],
            0.25,
            i >= 10 ? "right" : "center",
          ),
        ];
      }),
      periods,
    ),
    ...listed(
      "animalBorder",
      "539: animals",
      [
        "The border is the first burrow of a",
        "certain kind. Soon after come shells,",
        "legs and eyes, in rock everywhere.",
      ],
      [-7.45, -1.5],
      4.7,
      ERAS[0].hue,
      eras,
    ),
    ...listed(
      "greatLoss",
      "252: the greatest loss",
      [
        "Most kinds of life in the sea died",
        "out, in the worst of the five great",
        "extinctions. New kinds took over.",
      ],
      [-2.4, -1.5],
      4.7,
      ERAS[1].hue,
      eras,
    ),
    ...listed(
      "dinosaurBorder",
      "66: the last great dinosaurs",
      [
        "A thin layer of clay marks where an",
        "asteroid struck. Above it there are no",
        "dinosaurs but birds.",
      ],
      [2.65, -1.5],
      4.7,
      ERAS[2].hue,
      eras,
    ),
    ...small(
      "roundNumbers",
      [
        "Older borders are mostly round numbers, as there are few fossils to go by. Some dates still shift when measured again.",
      ],
      [-7.45, -3.25],
    ),
    ...titles("The names of the ages", NAMES_SAID[saidAt(t)]!),
  ];
}

// ----- What comes next --------------------------------------------------------------------------------------------

/** The Sun's light so many billion years from now, as a share of today's (Gough 1981). */
export const sunAt = (gyr: number): number =>
  1 / (1 + 0.4 * (1 - (4.57 + gyr) / 4.57));
/** When the Sun is so much brighter than today, in billions of years. */
export const whenSun = (share: number): number =>
  4.57 * (1 - (1 / share - 1) / 0.4) - 4.57;
/** At how much light two models lose the oceans: Leconte and others (2013), Wolf and Toon (2015). */
export const LOSES = [1.1, 1.19] as const;
/** When the air is thought to lose its oxygen, in billions of years (Ozaki and Reinhard 2021). */
export const OXYGEN = { mean: 1.08, give: 0.14 } as const;
const SUN = { x: -7.0, y: -2.05, perG: 1.02, perL: 7.0, l0: 0.6 } as const;
export const sunPoint = (gyr: number, light: number = sunAt(gyr)): Vec => [
  SUN.x + (gyr + 4.57) * SUN.perG,
  SUN.y + (light - SUN.l0) * SUN.perL,
];
export const NEXT_SAID = [
  "The Sun slowly brightens. It gave about 70 parts of today's 100 when the Earth was young.",
  "In 1 to 2 billion years it may be bright enough for the oceans to be lost.",
  "In about 5 billion years the Sun swells into a giant. That ends its steady life.",
] as const;
function next({ step: t }: EarthHistoryBuild): Element[] {
  const [a, b] = LOSES.map(whenSun) as [number, number];
  const X = 1.75;
  return [
    ...part("sunChart", [
      fill("sunPaper", [box(SUN.x, SUN.y, sunPoint(2.6)[0], 2.45)], HUE.paper),
      pen(
        [
          Array.from({ length: 41 }, (_, i) =>
            sunPoint(-4.57 + (i / 40) * 4.57),
          ),
        ],
        HUE.sun,
        0.09,
        "sunSoFar",
      ),
      dots([[...sunPoint(0), 0.13]], HUE.sun, { key: "sunNow", ...BEHIND }),
      word(
        "nowSays",
        "today",
        [sunPoint(0)[0], sunPoint(0)[1] + 0.25],
        0.25,
        "right",
        INK,
      ),
      ...[-4, -2, 0, 2].map((g) =>
        word(
          `gyr${g}`,
          g === 0 ? "now" : g < 0 ? `${-g} billion ago` : `in ${g}`,
          [sunPoint(g)[0], SUN.y - 0.34],
          0.25,
          "center",
        ),
      ),
      word("lightSays", "↑ the Sun's light", [SUN.x, 2.57], 0.25, "left"),
    ]),
    ...part(
      "oceanRange",
      [
        fill(
          "rangeBand",
          [box(sunPoint(a)[0], SUN.y, sunPoint(b)[0], 2.45)],
          HUE.water,
        ),
        pen(
          [Array.from({ length: 31 }, (_, i) => sunPoint((i / 30) * 2.2))],
          HUE.sun,
          0.05,
          "sunToCome",
        ),
        word(
          "rangeSays",
          "oceans lost, perhaps",
          [(sunPoint(a)[0] + sunPoint(b)[0]) / 2, 2.57],
          0.25,
          "center",
        ),
      ],
      comes(t, 1),
    ),
    ...listed(
      "sunSoFarSays",
      "It brightens very slowly",
      [
        "By about 1 part in 100 in 100 million years, as it",
        "uses up the hydrogen in its middle. The young",
        "Earth had oceans all the same: most likely its air",
        "held more of the heat.",
      ],
      [X, 2.35],
      5.7,
      HUE.sun,
    ),
    ...listed(
      "oceansLast",
      "How long oceans can last",
      [
        "One model loses them when the Sun is brighter",
        "by 10 parts in 100, another by 19: in 1 to 2 billion",
        "years. Oxygen may leave the air before that,",
        "in about 1 billion, give or take 0.14.",
      ],
      [X, 0.33],
      5.7,
      HUE.ocean,
      comes(t, 1),
    ),
    ...listed(
      "sunGiant",
      "And the Sun",
      [
        "It is not quite halfway through its life. As a giant",
        "it takes in the nearest planets, perhaps the Earth.",
      ],
      [X, -1.69],
      5.7,
      HUE.kelvin,
      comes(t, 2),
    ),
    word(
      "notSoon",
      "None of this is near. A billion years is about 3,000 times as long as there have been people.",
      [-7.45, -3.25],
      0.27,
      "left",
    ),
    ...titles("What comes next", NEXT_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<EarthView, (b: EarthHistoryBuild) => readonly Element[]>
> = { age, guesses, squares, story, continents, names, next };
const SILHOUETTE: Readonly<Record<EarthView, readonly string[]>> = {
  age: ["oldestRock", "leadChart"],
  guesses: ["heatChart"],
  squares: ["millions", "thousands", "years"],
  story: ["theEarth"],
  continents: ["oneSide", "otherSide"],
  names: ["greatParts"],
  next: ["sunChart"],
};
const INKED = [
  "rockSlab",
  "chartPaper",
  "heatPaper",
  "hue0",
  "globeDisc",
  "seaDisc",
  "hadeanBar",
  "sunPaper",
] as const;
export const drawEarthHistory = (b: EarthHistoryBuild): Element[] => [
  group(
    { key: "earthHistoryDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const EARTH_HISTORY_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

const joined = (
  all: readonly Readonly<Record<string, Vec>>[],
): Record<string, Vec> =>
  Object.fromEntries(all.flatMap((one) => Object.entries(one)));
/** Where a label for each part ends. */
export function earthHistoryAnchors(b: EarthHistoryBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "age":
      return {
        ...(comes(t, 2) < 0.2 ? { oldestRock: [-4, 1.2] as Vec } : {}),
        ...(comes(t, 1) > 0.3 && comes(t, 2) < 0.2
          ? { oldestGrain: [-3.15, -1.55] as Vec }
          : {}),
        ...(comes(t, 2) > 0.8 ? { leadChart: leadAt(50.28, 34.86) } : {}),
        gneissTells: [0.5, 2.72],
        ...from(1, { zirconTells: [0.5, 1.38] }),
        ...from(2, { meteoritesTell: [0.5, 0.04] }),
        ...from(3, { earthTells: [0.5, -1.64] }),
      };
    case "guesses":
      return {
        heatChart: downAt(heatAt(60, kelvinAge()), 60),
        kelvinSum: [-0.9, 2.45],
        ...from(1, {
          creepingInside: downAt(700, 45),
          whatHeMissed: [-0.9, 0.95],
        }),
      };
    case "squares":
      return joined([
        from(0, t < 0.05 ? { millions: [-5, 1] } : {}),
        Math.abs(t - 1) < 0.05 ? { thousands: [-5, 1] } : {},
        t > 1.95 ? { years: [-5, 1] } : {},
      ]);
    case "story":
      return {
        theEarth: [BALL[0] - 0.4, BALL[1]],
        whereWeAre: (() => {
          const now = saidAt(t);
          const was = STORY[Math.max(0, now - 1)]!;
          const g = now === 0 ? 1 : into(t, now);
          return [
            lerp(stripAt(was.from), stripAt(STORY[now]!.from), g) + 0.03,
            STRIP.y + 0.26,
          ] as Vec;
        })(),
        timeStrip: [stripAt(3000), STRIP.y],
      };
    case "continents":
      return {
        oneSide: [GLOBES[0].at[0], GLOBES[0].at[1]],
        otherSide: [GLOBES[1].at[0], GLOBES[1].at[1]],
        landKey: [2.75, 1.65],
      };
    case "names":
      return {
        greatParts: [wholeAt(1500), WHOLE.y + 0.4],
        ...from(1, {
          threeEras: [lateAt(450), LATE.y + 0.4],
          animalBorder: [-7.3, -1.13],
          greatLoss: [-2.25, -1.13],
          dinosaurBorder: [2.8, -1.13],
        }),
        ...from(2, { twelvePeriods: [lateAt(330), LATE.y - 0.2] }),
      };
    default:
      return {
        sunChart: sunPoint(-2),
        ...from(1, {
          oceanRange: [sunPoint(whenSun(1.15))[0], 1],
          oceansLast: [1.9, 0.7],
        }),
        ...from(2, { sunGiant: [1.9, -1.32] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("age")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  oldestRock: `${MAIN}, at step 0`,
  oldestGrain: `${MAIN}, at step 1`,
  leadChart: `${MAIN}, from step 2`,
  earthLead: `${MAIN}, at step 3`,
  gneissTells: MAIN,
  zirconTells: `${MAIN}, from step 1`,
  meteoritesTell: `${MAIN}, from step 2`,
  earthTells: `${MAIN}, at step 3`,
  heatChart: IN("guesses"),
  kelvinSum: IN("guesses"),
  tooFlat: `${IN("guesses")} from step 1`,
  creepingInside: `${IN("guesses")} from step 1`,
  whatHeMissed: `${IN("guesses")} from step 1`,
  howFarOff: IN("guesses"),
  millions: `${IN("squares")} at step 0`,
  thousands: `${IN("squares")} at step 1`,
  years: `${IN("squares")} at step 2`,
  millionsSay: `${IN("squares")} at step 0`,
  thousandsSay: `${IN("squares")} at step 1`,
  yearsSay: `${IN("squares")} at step 2`,
  theEarth: IN("story"),
  timeStrip: IN("story"),
  whereWeAre: IN("story"),
  youngMoon: `${IN("story")} at step 1`,
  mounds: `${IN("story")} at step 3`,
  ...Object.fromEntries(
    STORY.map(({ key }, i) => [key, `${IN("story")} at step ${i}`]),
  ),
  oceans: `${IN("story")} from step 2`,
  allIce: `${IN("story")} at step 5`,
  landThen: `${IN("story")} from step 6`,
  iceSheets: `${IN("story")} at step 8`,
  oneSide: IN("continents"),
  otherSide: IN("continents"),
  whenNow: IN("continents"),
  landKey: IN("continents"),
  greatParts: IN("names"),
  threeEras: `${IN("names")} from step 1`,
  twelvePeriods: `${IN("names")} at step 2`,
  animalBorder: `${IN("names")} from step 1`,
  greatLoss: `${IN("names")} from step 1`,
  dinosaurBorder: `${IN("names")} from step 1`,
  sunChart: IN("next"),
  sunSoFarSays: IN("next"),
  oceanRange: `${IN("next")} from step 1`,
  oceansLast: `${IN("next")} from step 1`,
  sunGiant: `${IN("next")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "age" how old the Earth is, by the oldest rock, the oldest grains, and the lead in meteorites; "guesses" what Kelvin worked out, and what he didn't know; "squares" all of time as squares of a million years, the last one opened, and its last; "story" the Earth's story on one globe, each date with how sure it is; "continents" where they were, by a published model; "names" the ages by name, and why their borders are where they are; "next" the brightening Sun, and how long oceans can last. */
  shows: z.enum(EARTH_VIEWS).default("age"),
  /** "age": 0 rock, 1 grains, 2 meteorites, 3 the Earth. "guesses": 0 Kelvin, 1 what he missed, 2 uranium. "squares": 0 millions of years, 1 thousands, 2 years. "story": 0 melted, 1 the Moon, 2 oceans, 3 life, 4 oxygen, 5 snowball Earth, 6 animals, 7 Pangaea, 8 ice ages. "continents": 0 500 million years ago, 1 300, 2 200, 3 100, 4 today. "names": 0 four great parts, 1 eras, 2 periods. "next": 0 the Sun so far, 1 the oceans, 2 the Sun's end. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): EarthHistoryBuild {
  const last = LAST[p.shows];
  const step = p.step ?? last;
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const EarthHistory = component({
  describe:
    "How old the Earth is and how anyone knows, all of time in squares, the Earth's story, where the continents were, the names of the ages, and what comes next.",
  props,
  presets: "asset",
  render: (p: Props) => drawEarthHistory(buildOf(p)),
  anchors: (p: Props) => earthHistoryAnchors(buildOf(p)),
  bounds: () => EARTH_HISTORY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawEarthHistory(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
