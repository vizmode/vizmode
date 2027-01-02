/**
 * The greenhouse effect and climate change (notebooks/assets.md, "The
 * greenhouse effect"), in seven views, by "shows":
 *
 * - "effect": sunlight in and heat out, without the gases, with them, and
 *   with more of them (0 to 5);
 * - "gases": what air is made of, and which of it takes up heat (0 to 3);
 * - "measured": carbon dioxide, temperature, the sea and the ice (0 to 4);
 * - "causes": how it is known to be people (0 to 3);
 * - "feedbacks": what warming brings with it, and how much in all (0 to 2);
 * - "paths": what is expected, by what is given off (0 to 2);
 * - "differs": weather, places, and what is unsure (0 to 2).
 *
 * The first view is one state of climate-model.ts, and the rest are drawn
 * from the records in climate-data.ts. CarbonCycle draws where the carbon
 * goes; this draws what carbon dioxide does to heat.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import type { Path } from "./climate-data.ts";
import {
  BAND,
  BOTH,
  C13,
  CO2,
  GAUGES,
  HADLEY,
  ICE,
  NASA,
  NATURAL,
  NOAA,
  PATHS,
  SATELLITE,
  SEPT_ICE,
  SUN,
} from "./climate-data.ts";
import type { Flows } from "./climate-model.ts";
import {
  BEFORE,
  TAKEN_IN,
  WAS,
  flows,
  settled,
  takenUp,
  warmth,
  waysOf,
} from "./climate-model.ts";
import { component, z } from "./component.ts";
import { AXIS, INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const CLIMATE_VIEWS = [
  "effect",
  "gases",
  "measured",
  "causes",
  "feedbacks",
  "paths",
  "differs",
] as const;
export type ClimateView = (typeof CLIMATE_VIEWS)[number];
export const LAST: Readonly<Record<ClimateView, number>> = {
  effect: 5,
  gases: 3,
  measured: 4,
  causes: 3,
  feedbacks: 2,
  paths: 2,
  differs: 2,
};

export const HUE = {
  sun: "#e8b33a",
  heat: "#c9503c",
  gas: "#8fb3d9",
  land: "#7f9f6a",
  pale: "#a9c0e6",
  co2: "#8a5fb0",
  sea: "#3f86b5",
  ice: "#7fb9cf",
  cool: "#4b82b4",
  before: "#9a9fa8",
  natural: "#5f9a6b",
  carbon: "#4a4a52",
  oxygen: "#d0453d",
  nitrogen: "#4b72c9",
  hydrogen: "#b9bec8",
} as const;
const SMALL = 0.25;

// ----- What was found -------------------------------------------------------------------------------------

/** Dry air by volume, in 10,000 parts. */
export const AIR = [
  { key: "nitrogen", name: "nitrogen", of: 7808, hue: "#a9b4cf" },
  { key: "oxygen", name: "oxygen", of: 2095, hue: "#d9b3b0" },
  { key: "argon", name: "argon", of: 93, hue: "#b9b06a" },
  { key: "carbonDioxide", name: "carbon dioxide", of: 4, hue: HUE.co2 },
] as const;
/** Each one's share of the greenhouse effect, in 100 (Schmidt and others 2010). */
export const SHARES = [
  { key: "vapor", name: "water vapor", of: 50, hue: HUE.sea },
  { key: "clouds", name: "clouds", of: 25, hue: HUE.gas },
  { key: "fromCo2", name: "carbon dioxide", of: 20, hue: HUE.co2 },
  { key: "others", name: "all others", of: 5, hue: HUE.before },
] as const;
/** How much more of each there was in 2019 than in 1750, in 100 (IPCC 2021). */
export const MORE = [
  { key: "moreCo2", name: "carbon dioxide", of: 47, hue: HUE.co2 },
  { key: "moreMethane", name: "methane", of: 156, hue: "#c07a3a" },
  { key: "moreNitrous", name: "nitrous oxide", of: 23, hue: HUE.cool },
] as const;
/** How the temperature changed from 1986 to 2022 at four heights, in °C: the low and the high of each. */
export const HEIGHTS = [
  { key: "upper", name: "25 to 50 km up", low: -2, high: -1 },
  { key: "lowerStratosphere", name: "about 17 km up", low: -0.75, high: -0.75 },
  { key: "lowerAir", name: "the lowest 8 km or so", low: 0.47, high: 0.47 },
  { key: "atGround", name: "at the ground", low: 0.72, high: 0.72 },
] as const;
/** What each feedback adds for each °C, in W/m²: the IPCC's best estimate and likely range. */
export const FEEDBACKS = [
  { key: "vaporAdds", name: "water vapor", of: 1.3, low: 1.2, high: 1.4 },
  { key: "cloudsAdd", name: "clouds", of: 0.42, low: 0.12, high: 0.72 },
  {
    key: "iceAdds",
    name: "less snow and ice",
    of: 0.35,
    low: 0.25,
    high: 0.45,
  },
] as const;
/** How much more heat leaves for each °C with nothing else changed. */
export const PLANCK = 3.22;
/** So how much carbon dioxide's doubling warms by itself. */
export const ALONE = 3.93 / PLANCK;
/** How much it warms in the end, in °C (IPCC 2021). */
export const IN_THE_END = {
  best: 3,
  likely: [2.5, 4],
  veryLikely: [2, 5],
} as const;
/** °C for each 1,000 billion metric tons of carbon dioxide (IPCC 2021). */
export const EACH_1000 = { best: 0.45, low: 0.27, high: 0.63 } as const;
/** Warming in 2011 to 2020 above 1850 to 1900, in °C (IPCC 2021). */
export const PLACES = [
  { key: "overOcean", name: "over the ocean", of: 0.88, hue: HUE.sea },
  { key: "wholeWorld", name: "the whole world", of: 1.09, hue: HUE.before },
  { key: "overLand", name: "over land", of: 1.59, hue: "#b98a4a" },
] as const;

/** The paths' names here, and their colors. */
const PATH_LOOK: Readonly<Record<string, { name: string; hue: string }>> = {
  ssp119: { name: "very low", hue: "#3f86b5" },
  ssp126: { name: "low", hue: "#4f9a8a" },
  ssp245: { name: "middle", hue: "#c99a2b" },
  ssp370: { name: "high", hue: "#c9703c" },
  ssp585: { name: "very high", hue: "#a0455b" },
};

// ----- The state of "effect" ------------------------------------------------------------------------------

/** The carbon dioxide each step has, 0 for none of the gases at all, and the ground's temperature. */
export const MOMENTS: readonly {
  readonly ppm: number;
  readonly ground: number;
}[] = [
  { ppm: 0, ground: warmth(TAKEN_IN) },
  { ppm: BEFORE, ground: WAS },
  { ppm: BEFORE, ground: WAS },
  { ppm: 2 * BEFORE, ground: WAS },
  { ppm: 2 * BEFORE, ground: settled(2 * BEFORE) },
  { ppm: 2 * BEFORE, ground: settled(2 * BEFORE) },
];
/** The share of the ground's heat the gases take up at a moment. */
export const shareAt = (ppm: number, ground: number): number =>
  ppm <= 0 ? 0 : takenUp(ppm, ground);
/** The flows at a step, or between two. */
export function effectAt(step: number): Flows & {
  readonly ppm: number;
  readonly share: number;
} {
  const i = Math.min(Math.floor(step), MOMENTS.length - 2);
  const [a, b] = [MOMENTS[i]!, MOMENTS[i + 1]!];
  const u = step - i;
  const ground = lerp(a.ground, b.ground, u);
  const share = lerp(shareAt(a.ppm, a.ground), shareAt(b.ppm, b.ground), u);
  return { ...flows(ground, share), ppm: lerp(a.ppm, b.ppm, u), share };
}
export const BITS = 24;
/** The ways of 24 bits of heat, as the gases were before industry. */
export const WAYS = waysOf(3, BITS, takenUp(BEFORE, WAS));

// ----- Words ----------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
const fixed = (n: number, d = 1): string => n.toFixed(d);
const whole = (n: number): string =>
  `${Math.round(n)}`.replace(/\B(?=(\d{3})+$)/g, ",");
const mean = (l: readonly number[]): number =>
  l.reduce((a, b) => a + b, 0) / l.length;
export const CO2_TO = 1959 + CO2.length - 1;
const GROUPS = [
  {
    key: "hadley",
    name: "UK Met Office",
    from: 1850,
    at: HADLEY,
    hue: "#3f86b5",
  },
  { key: "nasa", name: "NASA", from: 1880, at: NASA, hue: "#c9703c" },
  { key: "noaa", name: "NOAA", from: 1850, at: NOAA, hue: "#5f9a6b" },
] as const;
/** How warm the last ten years were, by the group that says least and the one that says most. */
export const LAST_TEN = GROUPS.map((g) => mean(g.at.slice(-10)));
/** What a view says. Each number is worked out from the model or the records. */
export function saidOf(shows: ClimateView): readonly Said[] {
  switch (shows) {
    case "effect": {
      const straight = WAYS.filter((w) => w.length === 2).length;
      const less = TAKEN_IN - effectAt(3).out;
      return [
        [
          "Sunlight in, heat out",
          "Sunlight warms the ground. Warm ground gives off heat as infrared light, which our eyes can't see.",
          `If all of it went straight to space, Earth would average about ${signed(MOMENTS[0]!.ground)} °C. It would be frozen.`,
        ],
        [
          "Some gases take the heat up",
          "Sunlight goes through them, but they take up most of the infrared, and give it off again up and down.",
          `What comes down warms the ground too. So it averages about ${WAS} °C, as it did before industry.`,
        ],
        [
          "No heat is trapped for good",
          `${BITS} bits of heat leave the ground, and each ends in space. ${straight} go straight there, drawn yellow.`,
          "The others are taken up, at each dark dot, and given off up or down by chance. Some come back to the ground.",
        ],
        [
          "More carbon dioxide: for a while, less gets out",
          `With twice as much, ${fixed(less, 0)} in ${TAKEN_IN} less gets out to space at first. As much sunlight comes in as before.`,
          "More comes in than goes out. So the ground and the sea begin to warm.",
        ],
        [
          "It warms until as much leaves as comes in",
          "Warmer ground gives off more heat. At last as much gets out as before, and the warming stops.",
          `That is at about ${fixed(settled(2 * BEFORE), 0)} °C, ${fixed(settled(2 * BEFORE) - WAS, 0)} warmer. It takes centuries, since the deep sea warms slowly.`,
        ],
        [
          "Three things it is not",
          "The name is a comparison, and not a very good one.",
          "These three are easy to mix up with it.",
        ],
      ];
    }
    case "gases":
      return [
        [
          "What air is made of",
          "One dot is one molecule, in 2,500 of dry air. Nearly all are nitrogen or oxygen.",
          "Only one is carbon dioxide. Water vapor comes on top of these, more in warm air and less in cold.",
        ],
        [
          "Why nitrogen and oxygen don't count",
          "To take up infrared, a molecule has to get lopsided in its electric charge as it shakes.",
          "Two atoms alike can only move apart and together, the same on both sides. Three or more can bend.",
        ],
        [
          "How much each one does",
          "Of the whole greenhouse effect, water vapor does about half, and carbon dioxide about a fifth.",
          "But how much water vapor there is depends on how warm it is. Carbon dioxide doesn't, so it sets the pace.",
        ],
        [
          "What people have added",
          "How much more of each there was in 2019 than in 1750, before industry.",
          "All three are higher than at any time in at least 800,000 years, by the air in old ice.",
        ],
      ];
    case "measured": {
      const [low, high] = [Math.min(...LAST_TEN), Math.max(...LAST_TEN)];
      return [
        [
          "Carbon dioxide, measured since 1958",
          `On Mauna Loa in Hawaii it was ${fixed(CO2[0]!, 0)} parts in a million in 1959, and ${fixed(CO2.at(-1)!, 0)} in ${CO2_TO}.`,
          "It is measured at many other places too, and they agree.",
        ],
        [
          "And for 800,000 years, from ice",
          "Old ice in Antarctica holds bubbles of old air. Carbon dioxide went up and down with the ice ages,",
          `between about ${Math.min(...ICE.map(([, v]) => v))} and ${Math.max(...ICE.map(([, v]) => v))} parts in a million. In ${CO2_TO} it was ${fixed(CO2.at(-1)!, 0)}.`,
        ],
        [
          "Temperature, by three groups",
          "Each works out the world's average in its own way, from thermometers on land, ships and buoys.",
          `They agree: 2015 to 2024 was ${fixed(low)} to ${fixed(high)} °C warmer than 1850 to 1900.`,
        ],
        [
          "The sea is rising",
          `By tide gauges and, since 1993, satellites: about ${fixed(SATELLITE.at(-1)![1], 0)} cm from 1900 to 2024, and faster lately.`,
          "Warm water takes more room, and ice on land melts into it. Floating ice adds almost nothing.",
        ],
        [
          "Arctic sea ice is shrinking",
          "How much is left each September, when there is least. It changes from year to year, and has gone down.",
          `The first ten years averaged ${fixed(mean(SEPT_ICE.slice(0, 10)))} million square km, and the last ten ${fixed(mean(SEPT_ICE.slice(-10)))}.`,
        ],
      ];
    }
    case "causes":
      return [
        [
          "The new carbon is from old plants",
          "Plants take up a little less of carbon's heavy kind, carbon-13. Coal, oil and gas were once plants or plankton.",
          "So as they burn, the share of carbon-13 in the air falls. It has, since about when industry began.",
        ],
        [
          "The air warms below and cools above",
          "A brighter sun would warm the air all the way up. More carbon dioxide warms it below and cools it high up.",
          "This is what was measured, from 1986 to 2022.",
        ],
        [
          "The sun hasn't brightened",
          "Above, what the sun sends. It goes up and down by about 1 part in 1,000, every 11 years or so.",
          "Since about 1960 it hasn't gone up overall. The temperature, below, has.",
        ],
        [
          "With natural causes alone, and with people's",
          "Green: what climate models give for the sun and volcanoes alone. Red: with what people do as well.",
          "Gray: what was measured. It follows the red. The IPCC calls it unequivocal that people have warmed the Earth.",
        ],
      ];
    case "feedbacks":
      return [
        [
          "Warming brings changes that warm more",
          "These are called feedbacks. None of them starts a warming, but each makes it larger.",
          "Water vapor is the largest: warmer air holds more of it, and it is a greenhouse gas itself.",
        ],
        [
          "How much each adds, and how sure that is",
          `Twice the carbon dioxide would warm by about ${fixed(ALONE)} °C by itself. These make it more.`,
          "Bars: the IPCC's best estimate, for each °C of warming. Lines: where it likely lies. Clouds are the least sure.",
        ],
        [
          "In all: about 3 °C for twice the carbon dioxide",
          `It is likely between ${IN_THE_END.likely[0]} and ${IN_THE_END.likely[1]}, and very likely between ${IN_THE_END.veryLikely[0]} and ${IN_THE_END.veryLikely[1]}. The IPCC said so in 2021.`,
          "It comes from four kinds of evidence: how it works, what was measured, past climates, and models.",
        ],
      ];
    case "paths":
      return [
        [
          "Five paths",
          "What the IPCC expected in 2021, for five different amounts given off. They are not forecasts:",
          "each says what would follow if people did that. Which one it will be isn't known.",
        ],
        [
          "What is given off from here on decides",
          "Each dot is one path: what it gives off from 2020 to 2100, and how warm 2081 to 2100 would be.",
          `The more in all, the warmer: about ${EACH_1000.best} °C for each 1,000 billion metric tons of carbon dioxide.`,
        ],
        [
          "For 20 years they hardly differ",
          "The paths part slowly, since the air keeps what is already there. By 2100 they are far apart.",
          "Where nothing more is added in all, the warming about stops. The sea goes on rising for centuries.",
        ],
      ];
    default:
      return [
        [
          "Weather isn't climate",
          "Each dot is one year, and the line is the average of 20 years. A cold year, or ten flat years,",
          "says little, and so does one hot one. Climate is what is left when the ups and downs are averaged out.",
        ],
        [
          "It doesn't warm the same everywhere",
          "Land warms faster than the sea. The Arctic has warmed nearly four times as fast as the world since 1979,",
          "partly because its snow and ice, which send sunlight back, are shrinking.",
        ],
        [
          "What is sure, and what is less so",
          "As the IPCC put it in 2021. To be unsure of one thing isn't to be unsure of all.",
          "And what people will do isn't a question of climate science at all.",
        ],
      ];
  }
}
const signed = (n: number): string =>
  n < 0 ? `−${Math.round(-n)}` : `${Math.round(n)}`;
/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.05, k + 0.35));
const from = (step: number, k: number): number => ramp(step, k - 0.35, k);
const written = (shows: ClimateView, step: number): Element[] =>
  saidOf(shows).flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
/** A line under a step, for as long as its own words are there. */
const notes = (
  shows: ClimateView,
  step: number,
  all: readonly string[],
): Element[] =>
  all.flatMap((s, i) =>
    shown(`note${i}`, only(step, i, LAST[shows]), () => [
      word("note", s, [-7.45, -3.28], SMALL, "left"),
    ]),
  );

// ----- Charts ---------------------------------------------------------------------------------------------

export interface Panel {
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
  /** What its ends across and up stand for. */
  readonly across: readonly [number, number];
  readonly up: readonly [number, number];
}
export const onPanel = (p: Panel, at: number, n: number): Vec => [
  lerp(p.x[0], p.x[1], (at - p.across[0]) / (p.across[1] - p.across[0])),
  lerp(p.y[0], p.y[1], (n - p.up[0]) / (p.up[1] - p.up[0])),
];
type Mark = readonly [at: number, said: string];
const axes = (
  p: Panel,
  across: readonly Mark[],
  up: readonly Mark[],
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
        const y = onPanel(p, 0, n)[1];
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
  ...up.map(([n, s], i) =>
    word(
      `${key}Up${i}`,
      s,
      [p.x[0] - 0.15, onPanel(p, 0, n)[1] - 0.09],
      SMALL,
      "right",
    ),
  ),
  ...across.map(([a, s], i) =>
    word(`${key}At${i}`, s, [onPanel(p, a, 0)[0], p.y[0] - 0.35], SMALL),
  ),
];
const plain = (l: readonly number[], unit = ""): Mark[] =>
  l.map((n) => [n, `${n < 0 ? `−${-n}` : n}${unit}`]);
type Pair = readonly [number, number];
const line = (
  p: Panel,
  pts: readonly Pair[],
  key: string,
  stroke: string,
  width = 0.05,
): Element =>
  lines([pts.map(([a, n]) => onPanel(p, a, n))], width, { key, stroke });
/** One number a year, from a year on. */
const yearly = (start: number, l: readonly number[]): Pair[] =>
  l.map((n, i) => [start + i, n]);
/** The ground between two lines. */
const between = (
  p: Panel,
  l: readonly (readonly [number, number, number])[],
  key: string,
  fill: string,
  opacity: number,
): Element =>
  facets(
    [
      [
        ...l.map(([a, low]) => onPanel(p, a, low)),
        ...l.toReversed().map(([a, , high]) => onPanel(p, a, high)),
      ],
    ],
    fill,
    { key, opacity },
  );
const CHART = { x: [-6.3, 7.1], y: [-2.35, 2.05] } as const;

// ----- "effect" -------------------------------------------------------------------------------------------

const SCENE = {
  x0: -7.35,
  x1: 3.5,
  ground: -2.3,
  gas: 0.35,
  top: 2.6,
} as const;
/** How wide a flow is drawn, for each W/m². */
export const WIDE = 0.0034;
/** An upright arrow from one height to another, so wide, its head as long as it can be. */
const flowArrow = (
  x: number,
  y0: number,
  y1: number,
  watts: number,
  fill: string,
  key: string,
): Element => {
  const w = WIDE * watts;
  const way = y1 > y0 ? 1 : -1;
  const head = Math.min(0.45, 0.3 + 0.35 * w, 0.6 * Math.abs(y1 - y0));
  const neck = y1 - way * head;
  const side = w / 2 + 0.13;
  return facets(
    [
      [
        [x - w / 2, y0],
        [x - w / 2, neck],
        [x - side, neck],
        [x, y1],
        [x + side, neck],
        [x + w / 2, neck],
        [x + w / 2, y0],
      ],
    ],
    fill,
    { key },
  );
};
/** Warm ground, redder as it is warmer. */
const thermometer = (ground: number): Element[] => {
  const [x, y0, y1] = [4.6, -1.6, 1.75];
  const at = (t: number): number => lerp(y0, y1, (t + 30) / 60);
  return [
    facets([box(x - 0.13, y0, x + 0.13, y1)], HUE.pale, { key: "tube" }),
    facets([box(x - 0.13, y0, x + 0.13, at(ground))], HUE.heat, {
      key: "mercury",
    }),
    dots([[x, y0 - 0.12, 0.27]], HUE.heat, { key: "bulb" }),
    lines(
      [-20, 0, 20].map((t): Vec[] => [
        [x - 0.3, at(t)],
        [x - 0.18, at(t)],
      ]),
      0.025,
      { key: "degrees" },
    ),
    ...[-20, 0, 20].map((t) =>
      word(`deg${t}`, signed(t), [x - 0.38, at(t) - 0.09], SMALL, "right"),
    ),
    word("groundIs", "the ground", [x, 2.25], SMALL),
    word("isNow", `${signed(ground)} °C`, [x, 1.9], 0.32),
  ];
};
/** What comes in and what goes out, side by side. */
const ledger = (f: Flows): Element[] => {
  const [y0, tall] = [-1.85, 3.3];
  const high = (n: number): number => y0 + (tall * n) / TAKEN_IN;
  return [
    facets([box(5.6, y0, 6.2, high(TAKEN_IN))], HUE.sun, { key: "comesIn" }),
    facets([box(6.55, y0, 7.15, high(f.out))], HUE.heat, { key: "goesOut" }),
    lines(
      [
        [
          [5.4, y0],
          [7.35, y0],
        ],
      ],
      0.025,
      { key: "ledgerBase" },
    ),
    word("inN", `${TAKEN_IN}`, [5.9, high(TAKEN_IN) + 0.1], 0.28),
    word("outN", `${Math.round(f.out)}`, [6.85, high(f.out) + 0.1], 0.28),
    word("inIs", "in", [5.9, y0 - 0.33], SMALL),
    word("outIs", "out", [6.85, y0 - 0.33], SMALL),
  ];
};
const NOTS = [
  [
    "Not a pane of glass",
    "A glass greenhouse stays warm mostly because its warm air can't blow away.",
    "These gases let the air move. What they hold back is infrared light.",
  ],
  [
    "Not a trap",
    "The heat isn't kept. It is held up on its way, and all of it gets out in the end.",
    "It is like a river behind a low dam: the water stands higher, and as much flows over.",
  ],
  [
    "Not the ozone hole",
    "Ozone high up takes up the sun's ultraviolet light. Some old spray and refrigerator gases thinned it.",
    "That lets in more ultraviolet. It isn't what warms the Earth, and it is slowly healing.",
  ],
] as const;
/** An arrow that carries more than this is wide enough for its number. */
const ROOMY = 135;
const scene = (step: number): Element[] => {
  const f = effectAt(step);
  const S = SCENE;
  const gas = ramp(f.share, 0, 0.3);
  const thick = f.ppm <= 0 ? 0 : lerp(0.3, 0.52, (f.ppm - 140) / 420);
  const flowsSeen = 1 - ramp(step, 1.05, 1.35) + ramp(step, 2.65, 2.95);
  return [
    facets([box(S.x0, -2.75, S.x1, S.ground)], HUE.land, { key: "ground" }),
    ...shown("gasLayer", gas, () => [
      facets([box(S.x0, S.gas - thick / 2, S.x1, S.gas + thick / 2)], HUE.gas, {
        key: "layer",
      }),
      dots(
        Array.from({ length: Math.round(f.ppm / 10) }, (_, i) => [
          lerp(S.x0 + 0.1, S.x1 - 0.1, hashed(i, 21)),
          S.gas + thick * 0.8 * (hashed(i, 22) - 0.5),
          0.035,
        ]),
        HUE.co2,
        { key: "gasDots" },
      ),
    ]),
    word(
      "groundName",
      "ground and sea",
      [S.x0 + 0.15, -2.62],
      SMALL,
      "left",
      INK,
    ),
    ...shown("flows", clamp(flowsSeen), () => [
      flowArrow(-5.9, S.top, S.ground, TAKEN_IN, HUE.sun, "sunlight"),
      word("sunN", `${TAKEN_IN}`, [-5.9, 1.55], 0.28, "center", INK),
      word("sunIs", "sunlight", [-6.45, 1.15], SMALL, "right"),
      word("sunToo", "taken in", [-6.45, 0.82], SMALL, "right"),
      ...(f.share < 0.02
        ? [
            flowArrow(-1.2, S.ground, S.top, f.up, HUE.heat, "fromGround"),
            word("upN", whole(f.up), [-1.2, -1.2], 0.28, "center", "#ffffff"),
          ]
        : [
            flowArrow(
              -3.3,
              S.ground,
              S.gas - thick / 2,
              f.up * f.share,
              HUE.heat,
              "fromGround",
            ),
            ...(f.up * f.share > ROOMY
              ? [
                  word(
                    "upN",
                    whole(f.up * f.share),
                    [-3.3, -1.75],
                    0.28,
                    "center",
                    "#ffffff",
                  ),
                ]
              : []),
            flowArrow(
              -1.55,
              S.ground,
              S.top,
              f.through,
              HUE.heat,
              "straightOut",
            ),
            word("throughN", whole(f.through), [-1.15, -1.75], 0.28, "left"),
            flowArrow(
              0.1,
              S.gas + thick / 2,
              S.top,
              f.back,
              HUE.heat,
              "upAgain",
            ),
            ...(f.back > ROOMY
              ? [
                  word(
                    "upAgainN",
                    whole(f.back),
                    [0.1, 1.15],
                    0.28,
                    "center",
                    "#ffffff",
                  ),
                ]
              : []),
            flowArrow(
              1.9,
              S.gas - thick / 2,
              S.ground,
              f.back,
              HUE.heat,
              "backAgain",
            ),
            ...(f.back > ROOMY
              ? [
                  word(
                    "downN",
                    whole(f.back),
                    [1.9, -0.55],
                    0.28,
                    "center",
                    "#ffffff",
                  ),
                ]
              : []),
            word("takenIs", "taken up", [-4.05, -1.3], SMALL, "right"),
            word("downIs", "back down", [2.3, -1.3], SMALL, "left"),
          ]),
      word(
        "heatIs",
        "infrared heat",
        [f.share < 0.02 ? -0.5 : 0.75, 2.25],
        SMALL,
        "left",
      ),
    ]),
    ...shown("ways", only(step, 2, LAST.effect), () => ways()),
    ...thermometer(f.ground),
    ...ledger(f),
  ];
};
/** Each bit's way, a column each: up, and back down where it is sent down. */
const ways = (): Element[] => {
  const S = SCENE;
  const each = (S.x1 - S.x0) / BITS;
  const y = { ground: S.ground, gas: S.gas, space: S.top } as const;
  const all = WAYS.map((w, i) => {
    // It moves over a little each time it turns back.
    const turns = w
      .slice(1, -1)
      .filter((at, k) => at !== w[k + 2] && w[k + 2] !== "space").length;
    const apart = Math.min(0.1, (each - 0.14) / Math.max(1, turns));
    let x = S.x0 + each * (i + 0.5) - (apart * turns) / 2;
    const pts: Vec[] = [[x, y.ground]];
    const taken: Vec[] = [];
    w.slice(1).forEach((at, k) => {
      pts.push([x, y[at]]);
      if (at === "gas") {
        taken.push([x, y.gas]);
      }
      const after = w[k + 2];
      if (after !== undefined && after !== "space") {
        x += apart;
        pts.push([x, y[at]]);
      }
    });
    return { pts, taken, straight: w.length === 2 };
  });
  return [
    lines(
      all.filter((a) => !a.straight).map((a) => a.pts),
      0.035,
      { key: "wayLines", stroke: HUE.heat },
    ),
    lines(
      all.filter((a) => a.straight).map((a) => a.pts),
      0.05,
      { key: "straightWays", stroke: HUE.sun },
    ),
    dots(
      all.flatMap((a) => a.taken.map(([x, v]) => [x, v, 0.055] as const)),
      INK,
      { key: "takenUp" },
    ),
    dots(
      all.map((a) => [a.pts.at(-1)![0], a.pts.at(-1)![1], 0.06] as const),
      HUE.heat,
      { key: "wayEnds" },
    ),
  ];
};
const effect = (step: number): Element[] => [
  ...shown("heatFlow", 1 - ramp(step, 4.05, 4.35), () => scene(step)),
  ...shown("nots", from(step, 5), () => [
    facets(
      NOTS.map((_, i) => box(-7.3, 0.95 - 1.55 * i, 7.3, 2.3 - 1.55 * i)),
      HUE.pale,
      { key: "cards" },
    ),
    ...NOTS.flatMap(([a, b, c], i) => [
      word(`not${i}`, a, [-7.05, 1.9 - 1.55 * i], 0.32, "left", INK),
      word(`not${i}Is`, b, [-7.05, 1.5 - 1.55 * i], 0.28, "left", INK),
      word(`not${i}Too`, c, [-7.05, 1.13 - 1.55 * i], 0.28, "left", INK),
    ]),
  ]),
  ...notes("effect", step, [
    "W for each square meter. Of 340 that arrive, clouds, snow and ground send 100 straight back, which isn't drawn.",
    "One layer stands for all the air. In the real one, wind and rain also carry heat up, and there are many layers.",
    "The gas takes up three parts in four, as in the last picture. Each way is by chance, and the same each time.",
    "Worked out with the IPCC's numbers of 2021. Twice as much as before industry would be 560 parts in a million.",
    "The IPCC's best estimate. It likely lies between 2.5 and 4 °C.",
    "The Geophysical Institute, Fairbanks; NASA; the UN's assessment of the ozone layer, 2022.",
  ]),
];

// ----- "gases" --------------------------------------------------------------------------------------------

/** One dot for each 4 of 10,000. */
export const PER_DOT = 4;
const ACROSS = 74;
export const airAt = (i: number): Vec => [
  -7.2 + 0.13 * (i % ACROSS),
  2.4 - 0.143 * Math.floor(i / ACROSS),
];
/** Which gas each dot is: the few are spread among the many. */
export const AIR_DOTS: readonly number[] = (() => {
  const counts = AIR.map((g) => Math.round(g.of / PER_DOT));
  const all = counts.flatMap((n, k) => Array.from({ length: n }, () => k));
  return all
    .map((k, i) => [hashed(i, 31), k] as const)
    .toSorted((a, b) => a[0] - b[0])
    .map(([, k]) => k);
})();
interface Atom {
  readonly at: Vec;
  readonly r: number;
  readonly hue: string;
}
const MOLECULES: readonly {
  readonly key: string;
  readonly name: string;
  readonly at: Vec;
  readonly atoms: readonly Atom[];
  /** Which atoms are joined, and how each moves. */
  readonly moves: readonly Vec[];
  readonly takes: boolean;
}[] = [
  {
    key: "n2",
    name: "nitrogen",
    at: [-5.6, 1.45],
    atoms: [
      { at: [-0.34, 0], r: 0.3, hue: HUE.nitrogen },
      { at: [0.34, 0], r: 0.3, hue: HUE.nitrogen },
    ],
    moves: [
      [-0.55, 0],
      [0.55, 0],
    ],
    takes: false,
  },
  {
    key: "o2",
    name: "oxygen",
    at: [-5.6, -1.0],
    atoms: [
      { at: [-0.34, 0], r: 0.29, hue: HUE.oxygen },
      { at: [0.34, 0], r: 0.29, hue: HUE.oxygen },
    ],
    moves: [
      [-0.55, 0],
      [0.55, 0],
    ],
    takes: false,
  },
  {
    key: "bendingCo2",
    name: "carbon dioxide",
    at: [0.3, 1.45],
    atoms: [
      { at: [-0.62, 0.12], r: 0.29, hue: HUE.oxygen },
      { at: [0, -0.1], r: 0.3, hue: HUE.carbon },
      { at: [0.62, 0.12], r: 0.29, hue: HUE.oxygen },
    ],
    moves: [
      [0, 0.6],
      [0, -0.6],
      [0, 0.6],
    ],
    takes: true,
  },
  {
    key: "vaporMolecule",
    name: "water",
    at: [4.9, 1.45],
    atoms: [
      { at: [-0.38, -0.24], r: 0.19, hue: HUE.hydrogen },
      { at: [0, 0.08], r: 0.3, hue: HUE.oxygen },
      { at: [0.38, -0.24], r: 0.19, hue: HUE.hydrogen },
    ],
    moves: [
      [-0.35, 0.35],
      [0, -0.6],
      [0.35, 0.35],
    ],
    takes: true,
  },
  {
    key: "methaneMolecule",
    name: "methane",
    at: [0.3, -1.0],
    atoms: [
      { at: [-0.44, 0.2], r: 0.19, hue: HUE.hydrogen },
      { at: [0.44, 0.2], r: 0.19, hue: HUE.hydrogen },
      { at: [-0.3, -0.36], r: 0.19, hue: HUE.hydrogen },
      { at: [0.3, -0.36], r: 0.19, hue: HUE.hydrogen },
      { at: [0, 0], r: 0.31, hue: HUE.carbon },
    ],
    moves: [
      [-0.2, 0.4],
      [0.2, 0.4],
      [-0.3, -0.3],
      [0.3, -0.3],
      [0, 0],
    ],
    takes: true,
  },
  {
    key: "nitrousMolecule",
    name: "nitrous oxide",
    at: [4.9, -1.0],
    atoms: [
      { at: [-0.62, 0.1], r: 0.29, hue: HUE.nitrogen },
      { at: [0, -0.1], r: 0.3, hue: HUE.nitrogen },
      { at: [0.62, 0.1], r: 0.29, hue: HUE.oxygen },
    ],
    moves: [
      [0, 0.6],
      [0, -0.6],
      [0, 0.6],
    ],
    takes: true,
  },
];
/** A small arrow from an atom's edge outward. */
const nudge = (at: Vec, r: number, [dx, dy]: Vec): Vec[] => {
  const long = Math.hypot(dx, dy);
  const [ux, uy] = [dx / long, dy / long];
  const a: Vec = [at[0] + ux * (r + 0.05), at[1] + uy * (r + 0.05)];
  const end = 0.4 * long + 0.1;
  const on = (d: number, side: number): Vec => [
    a[0] + ux * d - uy * side,
    a[1] + uy * d + ux * side,
  ];
  return [
    on(0, -0.03),
    on(end - 0.12, -0.03),
    on(end - 0.12, -0.1),
    on(end, 0),
    on(end - 0.12, 0.1),
    on(end - 0.12, 0.03),
    on(0, 0.03),
  ];
};
const molecule = (m: (typeof MOLECULES)[number]): Element[] => {
  const place = ([x, y]: Vec): Vec => [m.at[0] + 1.15 * x, m.at[1] + 1.15 * y];
  return [
    group({ key: m.key }, [
      ...m.atoms.map((a, i) =>
        dots([[...place(a.at), 1.15 * a.r]], a.hue, { key: `atom${i}` }),
      ),
      facets(
        m.moves.flatMap((v, i) =>
          v[0] === 0 && v[1] === 0
            ? []
            : [nudge(place(m.atoms[i]!.at), 1.15 * m.atoms[i]!.r, v)],
        ),
        HUE.before,
        { key: "moves" },
      ),
    ]),
    word(`${m.key}Is`, m.name, [m.at[0], m.at[1] - 1.18], 0.28),
  ];
};
const bars = (
  all: readonly {
    readonly key: string;
    readonly name: string;
    readonly of: number;
    readonly hue: string;
  }[],
  most: number,
  unit: string,
): Element[] => {
  const [x0, x1] = [-3.4, 5.2];
  const y = (i: number): number => 1.6 - 1.1 * i;
  return [
    ...all.map((b, i) =>
      facets(
        [box(x0, y(i) - 0.3, lerp(x0, x1, b.of / most), y(i) + 0.3)],
        b.hue,
        { key: b.key },
      ),
    ),
    ...all.flatMap((b, i) => [
      word(`${b.key}Is`, b.name, [x0 - 0.25, y(i) - 0.11], 0.32, "right"),
      word(
        `${b.key}N`,
        `${unit === "%" ? "" : "about "}${b.of}${unit === "%" ? "% more" : " in 100"}`,
        [lerp(x0, x1, b.of / most) + 0.18, y(i) - 0.1],
        0.28,
        "left",
      ),
    ]),
  ];
};
const gases = (step: number): Element[] => {
  const last = LAST.gases;
  return [
    ...shown("air", only(step, 0, last), () => [
      ...AIR.map((g, k) =>
        dots(
          AIR_DOTS.flatMap((d, i) =>
            d === k ? [[...airAt(i), k === 3 ? 0.1 : 0.05] as const] : [],
          ),
          g.hue,
          { key: g.key },
        ),
      ),
      ...AIR.flatMap((g, k) => [
        dots([[3.15, 1.9 - 0.75 * k, 0.1]], g.hue, { key: `${g.key}Key` }),
        word(
          `${g.key}Is`,
          `${g.name}: ${Math.round(g.of / PER_DOT)}`,
          [3.45, 1.8 - 0.75 * k],
          0.28,
          "left",
        ),
      ]),
    ]),
    ...shown("molecules", only(step, 1, last), () => [
      lines(
        [
          [
            [-3.2, 2.5],
            [-3.2, -2.5],
          ],
        ],
        0.025,
        { key: "parted" },
      ),
      word("theseDont", "take up none", [-5.6, -2.85], 0.28),
      word("theseDo", "take up infrared", [2.6, -2.85], 0.28),
      ...MOLECULES.flatMap(molecule),
    ]),
    ...shown("shares", only(step, 2, last), () => bars(SHARES, 50, "")),
    ...shown("added", only(step, 3, last), () => bars(MORE, 156, "%")),
    ...notes("gases", step, [
      "By volume. Carbon dioxide was 3 in 10,000 before industry, and is a little over 4 now.",
      "Atoms in the usual colors, and not to scale. Arrows: one of the ways each can shake.",
      "Schmidt and others 2010. Where two gases take up the same light, it is shared out between them.",
      "The IPCC, 2021.",
    ]),
  ];
};

// ----- "measured" -----------------------------------------------------------------------------------------

export const CO2_PANEL: Panel = {
  ...CHART,
  across: [1959, CO2_TO],
  up: [300, 440],
};
export const ICE_PANEL: Panel = {
  ...CHART,
  across: [-806, 20],
  up: [150, 440],
};
export const TEMP_PANEL: Panel = {
  ...CHART,
  across: [1850, 2024],
  up: [-0.5, 1.75],
};
export const SEA_PANEL: Panel = {
  ...CHART,
  across: [1880, 2024],
  up: [-5, 25],
};
export const SEPT_PANEL: Panel = {
  ...CHART,
  across: [1978.3, 1979 + SEPT_ICE.length - 0.3],
  up: [0, 8],
};
const YEARS = [1850, 1875, 1900, 1925, 1950, 1975, 2000, 2024] as const;
const measured = (step: number): Element[] => {
  const last = LAST.measured;
  const p = ICE_PANEL;
  const now: Vec = onPanel(p, 0, CO2.at(-1)!);
  return [
    ...shown("co2Since1958", only(step, 0, last), () => [
      ...axes(
        CO2_PANEL,
        plain([1960, 1970, 1980, 1990, 2000, 2010, 2020]),
        plain([300, 340, 380, 420]),
      ),
      word("ppmIs", "parts in a million", [-6.3, 2.3], SMALL, "left"),
      line(CO2_PANEL, yearly(1959, CO2), "co2Line", HUE.co2, 0.07),
      dots(
        [CO2[0]!, CO2.at(-1)!].map(
          (n, i) =>
            [...onPanel(CO2_PANEL, i === 0 ? 1959 : CO2_TO, n), 0.1] as const,
        ),
        HUE.co2,
        { key: "co2Ends" },
      ),
    ]),
    ...shown("co2FromIce", only(step, 1, last), () => [
      ...axes(
        p,
        [-800, -600, -400, -200, 0].map((a) => [
          a,
          a === 0 ? "now" : `${-a},000`,
        ]),
        plain([200, 300, 400]),
      ),
      word("ppmIs", "parts in a million", [-6.3, 2.3], SMALL, "left"),
      word("agoIs", "years ago", [4.5, -2.69], SMALL, "left"),
      line(
        p,
        ICE.toReversed().map(([a, v]) => [-a, v] as const),
        "iceLine",
        HUE.ice,
      ),
      lines([[onPanel(p, 0, 285), now]], 0.06, {
        key: "risen",
        stroke: HUE.co2,
      }),
      dots([[...now, 0.11]], HUE.co2, { key: "co2Now" }),
      word("nowIs", `${CO2_TO}`, [now[0] - 0.22, now[1] - 0.08], 0.28, "right"),
    ]),
    ...shown("warmed", only(step, 2, last), () => [
      ...axes(TEMP_PANEL, plain(YEARS), plain([0, 0.5, 1, 1.5])),
      word("degIs", "°C above 1850 to 1900", [-6.3, 2.3], SMALL, "left"),
      ...GROUPS.map((g) =>
        line(TEMP_PANEL, yearly(g.from, g.at), `${g.key}Line`, g.hue, 0.035),
      ),
      ...GROUPS.flatMap((g, i) => [
        facets([box(-5.7, 1.55 - 0.38 * i, -5.2, 1.65 - 0.38 * i)], g.hue, {
          key: `${g.key}Key`,
        }),
        word(`${g.key}Is`, g.name, [-5.05, 1.5 - 0.38 * i], SMALL, "left"),
      ]),
    ]),
    ...shown("seaLevel", only(step, 3, last), () => [
      ...axes(
        SEA_PANEL,
        plain([1880, 1900, 1920, 1940, 1960, 1980, 2000, 2024]),
        plain([0, 10, 20]),
      ),
      word("cmIs", "cm above 1900", [-6.3, 2.3], SMALL, "left"),
      line(SEA_PANEL, GAUGES, "gaugeLine", HUE.sea, 0.07),
      line(SEA_PANEL, SATELLITE, "satelliteLine", HUE.sun, 0.06),
      facets([box(-5.7, 1.35, -5.2, 1.45)], HUE.sea, { key: "gaugeKey" }),
      word("gaugeIs", "tide gauges", [-5.05, 1.3], SMALL, "left"),
      facets([box(-5.7, 0.97, -5.2, 1.07)], HUE.sun, { key: "satelliteKey" }),
      word("satelliteIs", "satellites", [-5.05, 0.92], SMALL, "left"),
    ]),
    ...shown("seaIce", only(step, 4, last), () => [
      ...axes(
        SEPT_PANEL,
        plain([1980, 1990, 2000, 2010, 2020]),
        plain([0, 2, 4, 6, 8]),
      ),
      word("areaIs", "million square km", [-6.3, 2.3], SMALL, "left"),
      facets(
        SEPT_ICE.map((n, i) => {
          const [x, y] = onPanel(SEPT_PANEL, 1979 + i, n);
          return box(
            Math.max(-6.28, x - 0.11),
            SEPT_PANEL.y[0],
            Math.min(7.1, x + 0.11),
            y,
          );
        }),
        HUE.ice,
        { key: "septemberBars" },
      ),
    ]),
    ...notes("measured", step, [
      `NOAA, the average of each year to ${CO2_TO}. The line starts at 300 and not at 0.`,
      "Bereiter and others 2015, by the US EPA, thinned; NOAA. The line starts at 150 and not at 0.",
      "HadCRUT5 (the UK), GISTEMP (NASA) and NOAA, each to 2024. They share many of the same thermometers.",
      "Church and White and UHSLC, by NOAA Climate.gov, to 2020; NOAA's satellites, 1993 to 2024.",
      `The US National Snow and Ice Data Center, each September to ${1979 + SEPT_ICE.length - 1}.`,
    ]),
  ];
};

// ----- "causes" -------------------------------------------------------------------------------------------

export const C13_PANEL: Panel = {
  ...CHART,
  across: [1690, 2000],
  up: [-8, -6.2],
};
export const SUN_PANEL: Panel = {
  x: [-6.3, 7.1],
  y: [0.55, 2.05],
  across: [1850, 2024],
  up: [1359, 1363],
};
export const UNDER_PANEL: Panel = {
  x: [-6.3, 7.1],
  y: [-2.35, -0.35],
  across: [1850, 2024],
  up: [-0.5, 1.6],
};
export const MODELS_PANEL: Panel = {
  ...CHART,
  across: [1850, 2024],
  up: [-0.6, 1.95],
};
/** The average of 11 years about each year, as long as the sun's own ups and downs. */
export const elevens = (l: readonly number[], start: number): Pair[] =>
  l.slice(5, -5).map((_, i) => [start + 5 + i, mean(l.slice(i, i + 11))]);
const HEIGHT_Y = [1.55, 0.4, -0.75, -1.9] as const;
const causes = (step: number): Element[] => {
  const last = LAST.causes;
  const mid = 1.4;
  const wide = (t: number): number => mid + 2.3 * t;
  return [
    ...shown("carbon13", only(step, 0, last), () => [
      ...axes(
        C13_PANEL,
        plain([1700, 1750, 1800, 1850, 1900, 1950, 2000]),
        plain([-6.5, -7, -7.5, -8]),
      ),
      word(
        "perMil",
        "carbon-13, parts in 1,000 from a standard",
        [-6.3, 2.3],
        SMALL,
        "left",
      ),
      dots(
        C13.map(([y, d]) => [...onPanel(C13_PANEL, y, d), 0.07] as const),
        HUE.co2,
        { key: "c13Dots" },
      ),
      word(
        "plantsAre",
        "coal and oil have about −25, far below this chart",
        [-5.7, -1.75],
        0.28,
        "left",
      ),
    ]),
    ...shown("heights", only(step, 1, last), () => [
      lines(
        [
          [
            [mid, 2.2],
            [mid, -2.5],
          ],
        ],
        0.025,
        { key: "noChange" },
      ),
      ...HEIGHTS.map((h, i) => {
        const y = HEIGHT_Y[i]!;
        const far = h.low < 0 ? h.low : h.high;
        return facets(
          [
            box(
              Math.min(mid, wide(far)),
              y - 0.3,
              Math.max(mid, wide(far)),
              y + 0.3,
            ),
          ],
          h.low < 0 ? HUE.cool : HUE.heat,
          { key: h.key },
        );
      }),
      // The highest is known only to lie between two numbers.
      lines(
        [
          [
            [wide(-1), HEIGHT_Y[0] - 0.42],
            [wide(-1), HEIGHT_Y[0] + 0.42],
          ],
        ],
        0.05,
        { key: "atLeast", stroke: AXIS },
      ),
      ...HEIGHTS.flatMap((h, i) => {
        const y = HEIGHT_Y[i]! - 0.1;
        const cools = h.low < 0;
        return [
          word(`${h.key}Is`, h.name, [-7.3, y], 0.28, "left"),
          word(
            `${h.key}N`,
            i === 0
              ? "1 to 2 °C cooler"
              : `${fixed(Math.abs(h.low))} °C ${cools ? "cooler, in part from lost ozone" : "warmer"}`,
            [cools ? mid + 0.2 : wide(h.high) + 0.2, y],
            0.28,
            "left",
          ),
        ];
      }),
    ]),
    ...shown("sunlightSent", only(step, 2, last), () => [
      ...axes(SUN_PANEL, [], plain([1360, 1362]), "sunAxes"),
      word(
        "sunIs",
        "sunlight at the top of the air, W/m²",
        [-6.3, 2.3],
        SMALL,
        "left",
      ),
      line(SUN_PANEL, yearly(1850, SUN), "sunLine", HUE.sun, 0.03),
      line(SUN_PANEL, elevens(SUN, 1850), "sunMean", "#b07a1c", 0.07),
      ...axes(UNDER_PANEL, plain(YEARS), plain([0, 1]), "tempAxes"),
      word(
        "degIs",
        "temperature, °C above 1850 to 1900",
        [-6.3, -0.1],
        SMALL,
        "left",
      ),
      line(UNDER_PANEL, yearly(1850, HADLEY), "tempLine", HUE.heat, 0.03),
      line(UNDER_PANEL, elevens(HADLEY, 1850), "tempMean", "#8f3326", 0.07),
      ...(
        [
          ["sunDot", SUN_PANEL, SUN, "#b07a1c"],
          ["warmDot", UNDER_PANEL, HADLEY, "#8f3326"],
        ] as const
      ).map(([key, panel, l, fill]) =>
        dots([[...onPanel(panel, ...elevens(l, 1850).at(-1)!), 0.1]], fill, {
          key,
        }),
      ),
    ]),
    ...shown("withAndWithout", only(step, 3, last), () => [
      ...axes(MODELS_PANEL, plain(YEARS), plain([-0.5, 0, 0.5, 1, 1.5])),
      word("degIs", "°C above 1850 to 1900", [-6.3, 2.3], SMALL, "left"),
      between(
        MODELS_PANEL,
        BAND.map(([y, , , low, high]) => [y, low, high]),
        "naturalBand",
        HUE.natural,
        0.3,
      ),
      between(
        MODELS_PANEL,
        BAND.map(([y, low, high]) => [y, low, high]),
        "bothBand",
        HUE.heat,
        0.3,
      ),
      line(MODELS_PANEL, yearly(1850, NATURAL), "naturalLine", HUE.natural),
      line(MODELS_PANEL, yearly(1850, BOTH), "bothLine", HUE.heat),
      line(MODELS_PANEL, yearly(1850, HADLEY), "seenLine", AXIS, 0.05),
      ...(
        [
          ["seen", "measured", AXIS],
          ["both", "with people", HUE.heat],
          ["natural", "natural causes alone", HUE.natural],
        ] as const
      ).flatMap(([k, s, fill], i) => [
        facets([box(-5.7, 1.55 - 0.38 * i, -5.2, 1.65 - 0.38 * i)], fill, {
          key: `${k}Key`,
        }),
        word(`${k}Is`, s, [-5.05, 1.5 - 0.38 * i], SMALL, "left"),
      ]),
    ]),
    ...notes("causes", step, [
      "Air from Law Dome, Antarctica, 1694 to 1993 (Rubino and others 2019). It still falls (NOAA).",
      "Satellites: Santer and others 2023, and the University of Alabama in Huntsville. Ground: HadCRUT5.",
      "Thin: each year. Thick: the average of 11. The US Naval Research Laboratory's record; HadCRUT5.",
      "Shaded: where 90 in 100 of the models lie, to 2019 (IPCC 2021). Measured: HadCRUT5, to 2024.",
    ]),
  ];
};

// ----- "feedbacks" ----------------------------------------------------------------------------------------

const LOOPS = [
  {
    key: "vaporLoop",
    said: [
      "it gets warmer",
      "the air holds more water vapor",
      "more heat is taken up",
    ],
  },
  {
    key: "iceLoop",
    said: [
      "it gets warmer",
      "snow and ice shrink",
      "less sunlight is sent back",
    ],
  },
] as const;
const rightward = (x0: number, x1: number, y: number): Vec[] => [
  [x0, y - 0.06],
  [x1 - 0.22, y - 0.06],
  [x1 - 0.22, y - 0.18],
  [x1, y],
  [x1 - 0.22, y + 0.18],
  [x1 - 0.22, y + 0.06],
  [x0, y + 0.06],
];
const CARD = [
  [-7.2, -4.2],
  [-3.2, 1.6],
  [2.6, 7.2],
] as const;
export const ADDS_PANEL = { x0: -2.6, each: 5.2 } as const;
const feedbacks = (step: number): Element[] => {
  const last = LAST.feedbacks;
  const A = ADDS_PANEL;
  const addX = (n: number): number => A.x0 + A.each * n;
  const R: Panel = { x: [-6.3, 6.3], y: [-1, 1], across: [0, 6], up: [0, 1] };
  const on = (t: number): number => onPanel(R, t, 0)[0];
  return [
    ...shown("loops", only(step, 0, last), () =>
      LOOPS.flatMap((l, k) => {
        const y = 1.45 - 2.5 * k;
        return [
          group({ key: l.key }, [
            facets(
              CARD.map(([a, b]) => box(a, y - 0.45, b, y + 0.45)),
              k === 0 ? HUE.gas : HUE.ice,
              { key: `${l.key}Cards` },
            ),
            facets(
              [
                rightward(-4.1, -3.3, y),
                rightward(1.7, 2.5, y),
                // And around to the beginning.
                [
                  [4.96, y - 0.5],
                  [4.96, y - 1.06],
                  [-5.64, y - 1.06],
                  [-5.64, y - 0.77],
                  [-5.52, y - 0.77],
                  [-5.7, y - 0.52],
                  [-5.88, y - 0.77],
                  [-5.76, y - 0.77],
                  [-5.76, y - 1.18],
                  [5.08, y - 1.18],
                  [5.08, y - 0.5],
                ],
              ],
              HUE.heat,
              { key: `${l.key}Arrows` },
            ),
          ]),
          ...l.said.map((s, i) =>
            word(
              `${l.key}${i}`,
              s,
              [(CARD[i]![0] + CARD[i]![1]) / 2, y - 0.1],
              0.28,
              "center",
              INK,
            ),
          ),
          word(`${l.key}On`, "which warms it more", [-0.4, y - 0.93], SMALL),
        ];
      }),
    ),
    ...shown("adds", only(step, 1, last), () => [
      ...FEEDBACKS.flatMap((f, i) => {
        const y = 1.3 - 1.25 * i;
        return [
          facets(
            [box(addX(0), y - 0.32, addX(f.of), y + 0.32)],
            [HUE.sea, HUE.gas, HUE.ice][i]!,
            {
              key: f.key,
            },
          ),
          lines(
            [
              [
                [addX(f.low), y - 0.48],
                [addX(f.high), y - 0.48],
              ],
              ...[f.low, f.high].map((n): Vec[] => [
                [addX(n), y - 0.57],
                [addX(n), y - 0.39],
              ]),
            ],
            0.045,
            { key: `${f.key}Range` },
          ),
          word(`${f.key}Is`, f.name, [addX(0) - 0.25, y - 0.11], 0.32, "right"),
          word(
            `${f.key}N`,
            `${f.of}`,
            [addX(Math.max(f.of, f.high)) + 0.2, y - 0.1],
            0.28,
            "left",
          ),
        ];
      }),
      word("wattsIs", "W/m² more for each °C", [addX(0), 2.05], SMALL, "left"),
      word(
        "planckIs",
        `Against them: warmer ground gives off ${PLANCK} more, which is what stops the warming.`,
        [-7.3, -2.6],
        0.28,
        "left",
      ),
    ]),
    ...shown("range", only(step, 2, last), () => [
      facets(
        [
          box(
            on(IN_THE_END.veryLikely[0]),
            -0.55,
            on(IN_THE_END.veryLikely[1]),
            0.55,
          ),
        ],
        HUE.pale,
        { key: "veryLikely" },
      ),
      facets(
        [box(on(IN_THE_END.likely[0]), -0.55, on(IN_THE_END.likely[1]), 0.55)],
        "#6d8fc7",
        { key: "likely" },
      ),
      facets(
        [
          box(
            on(IN_THE_END.best) - 0.05,
            -0.75,
            on(IN_THE_END.best) + 0.05,
            0.75,
          ),
        ],
        HUE.heat,
        {
          key: "best",
        },
      ),
      lines(
        [
          [
            [on(ALONE), -0.55],
            [on(ALONE), 0.55],
          ],
        ],
        0.06,
        { key: "alone" },
      ),
      lines(
        [
          [
            [on(0), -1.05],
            [on(6), -1.05],
          ],
          ...[0, 1, 2, 3, 4, 5, 6].map((n): Vec[] => [
            [on(n), -1.05],
            [on(n), -1.15],
          ]),
        ],
        0.025,
        { key: "axes" },
      ),
      ...[0, 1, 2, 3, 4, 5, 6].map((n) =>
        word(`deg${n}`, `${n} °C`, [on(n), -1.45], SMALL),
      ),
      word("bestIs", "best estimate", [on(3), 0.95], 0.28),
      word("likelyIs", "likely", [on(3.5), -0.1], 0.28, "center", "#ffffff"),
      word("veryIs", "very likely", [on(4.5), -0.1], 0.28, "center", INK),
      word("aloneIs", "carbon dioxide alone", [on(ALONE), 0.75], SMALL),
      word(
        "warmerIs",
        "how much warmer, in the end",
        [on(0), -1.95],
        SMALL,
        "left",
      ),
    ]),
    ...notes("feedbacks", step, [
      "Clouds change too. In all they likely add to the warming, but how much is less well known.",
      "The IPCC, 2021 (chapter 7). Likely: about 2 chances in 3. Water vapor here counts how fast air cools with height too.",
      "Likely: about 2 chances in 3. Very likely: 9 in 10. Before industry it was 280 parts in a million; twice is 560.",
    ]),
  ];
};

// ----- "paths" --------------------------------------------------------------------------------------------

export const PATHS_PANEL: Panel = {
  x: [-6.3, 5.1],
  y: [-2.35, 2.05],
  across: [1950, 2100],
  up: [-0.5, 6],
};
export const TONS_PANEL: Panel = {
  x: [-6.3, 6.6],
  y: [-2.1, 2.05],
  across: [0, 8000],
  up: [0, 5],
};
export const SOON_PANEL: Panel = {
  x: [-6.3, 5.1],
  y: [-2.35, 2.05],
  across: [2015, 2100],
  up: [0.8, 5],
};
/** How warm a path is over 2081 to 2100, from its middle. */
export const endOf = (p: Path): number =>
  mean(p.at.filter(([y]) => y >= 2081).map(([, m]) => m));
const paths = (step: number): Element[] => {
  const last = LAST.paths;
  const middle = (p: Path): Pair[] => p.at.map(([y, m]) => [y, m]);
  const named5 = (p: Panel, gap: number): Element[] => {
    let low = -Infinity;
    return PATHS.map((path) => {
      const y = Math.max(
        onPanel(p, 0, path.at.at(-1)![1])[1] - 0.09,
        low + gap,
      );
      low = y;
      return word(
        `${path.key}Is`,
        PATH_LOOK[path.key]!.name,
        [p.x[1] + 0.15, y],
        0.28,
        "left",
      );
    });
  };
  const five = (p: Panel): Element[] =>
    PATHS.flatMap((path) => {
      const hue = PATH_LOOK[path.key]!.hue;
      const all = middle(path);
      return [
        line(p, all, `${path.key}Line`, hue, 0.06),
        dots([[...onPanel(p, ...all.at(-1)!), 0.09]], hue, {
          key: `${path.key}End`,
        }),
      ];
    });
  return [
    ...shown("fivePaths", only(step, 0, last), () => [
      ...axes(
        PATHS_PANEL,
        plain([1950, 1975, 2000, 2025, 2050, 2075, 2100]),
        plain([0, 1, 2, 3, 4, 5]),
      ),
      word("degIs", "°C above 1850 to 1900", [-6.3, 2.3], SMALL, "left"),
      ...["ssp126", "ssp370"].map((k) =>
        between(
          PATHS_PANEL,
          PATHS.find((p) => p.key === k)!.at.map(([y, , a, b]) => [y, a, b]),
          `${k}Band`,
          PATH_LOOK[k]!.hue,
          0.25,
        ),
      ),
      line(PATHS_PANEL, yearly(1950, HADLEY.slice(100)), "soFar", AXIS, 0.05),
      ...five(PATHS_PANEL),
      ...named5(PATHS_PANEL, 0.36),
      word("soFarIs", "measured", [-3.6, -0.9], 0.28, "left"),
    ]),
    ...shown("byTons", only(step, 1, last), () => [
      ...axes(
        TONS_PANEL,
        [0, 2000, 4000, 6000, 8000].map((n) => [n, whole(n)]),
        plain([0, 1, 2, 3, 4, 5]),
      ),
      word("degIs", "°C above 1850 to 1900", [-6.3, 2.3], SMALL, "left"),
      word(
        "tonsIs",
        "billion metric tons of carbon dioxide given off in all, 2020 to 2100",
        [6.6, -2.85],
        SMALL,
        "right",
      ),
      ...PATHS.map((p) =>
        dots(
          [[...onPanel(TONS_PANEL, p.tons, endOf(p)), 0.15]],
          PATH_LOOK[p.key]!.hue,
          { key: `${p.key}Dot` },
        ),
      ),
      ...PATHS.map((p) =>
        word(
          `${p.key}Is`,
          PATH_LOOK[p.key]!.name,
          [
            onPanel(TONS_PANEL, p.tons, 0)[0] + 0.25,
            onPanel(TONS_PANEL, 0, endOf(p))[1] - 0.25,
          ],
          0.28,
          "left",
        ),
      ),
    ]),
    ...shown("soon", only(step, 2, last), () => [
      lines(
        [2020, 2040].map((y): Vec[] => [
          [onPanel(SOON_PANEL, y, 0)[0], -2.35],
          [onPanel(SOON_PANEL, y, 0)[0], 1.9],
        ]),
        0.025,
        { key: "twentyYears" },
      ),
      ...axes(
        SOON_PANEL,
        plain([2020, 2040, 2060, 2080, 2100]),
        plain([1, 2, 3, 4, 5]),
      ),
      word("degIs", "°C above 1850 to 1900", [-6.3, 2.3], SMALL, "left"),
      ...five(SOON_PANEL),
      ...named5(SOON_PANEL, 0.36),
      word(
        "twentyIs",
        "2020 to 2040",
        [onPanel(SOON_PANEL, 2030, 0)[0], 1.6],
        SMALL,
      ),
    ]),
    ...notes("paths", step, [
      "IPCC 2021, figure SPM.8. Shaded, for two paths: where 90 in 100 lie. Measured: HadCRUT5, to 2024.",
      `IPCC 2021. Likely ${EACH_1000.low} to ${EACH_1000.high} °C for each 1,000. Other gases count too, so the dots aren't quite in line.`,
      "IPCC 2021. The paths are named SSP1-1.9, SSP1-2.6, SSP2-4.5, SSP3-7.0 and SSP5-8.5 there.",
    ]),
  ];
};

// ----- "differs" ------------------------------------------------------------------------------------------

export const YEARS_PANEL: Panel = {
  ...CHART,
  across: [1850, 2024],
  up: [-0.5, 1.75],
};
/** The average of the 20 years about each year. */
export const twenties = (l: readonly number[], start: number): Pair[] =>
  l.slice(0, -19).map((_, i) => [start + i + 9.5, mean(l.slice(i, i + 20))]);
const SURE = [
  {
    key: "sure",
    hue: "#a3cba9",
    name: "Settled",
    said: [
      "It has warmed, and people have warmed it.",
      "More carbon dioxide warms it more.",
      "The sea rises for centuries after the warming stops.",
    ],
  },
  {
    key: "ranged",
    hue: HUE.sun,
    name: "Known within a range",
    said: [
      "How much it warms for twice the carbon dioxide.",
      "How much the sea rises by 2100.",
      "How much more often heat and heavy rain come.",
    ],
  },
  {
    key: "open",
    hue: HUE.pale,
    name: "Still open",
    said: [
      "How clouds change, and how much that adds.",
      "Whether ice in Antarctica could give way fast.",
      "What will change in one small place.",
    ],
  },
] as const;
const differs = (step: number): Element[] => {
  const last = LAST.differs;
  const high = (n: number): number => lerp(-2.2, 1.7, n / 1.8);
  return [
    ...shown("pointsAndMean", only(step, 0, last), () => [
      ...axes(YEARS_PANEL, plain(YEARS), plain([0, 0.5, 1, 1.5])),
      word("degIs", "°C above 1850 to 1900", [-6.3, 2.3], SMALL, "left"),
      dots(
        yearly(1850, HADLEY).map(
          ([y, n]) => [...onPanel(YEARS_PANEL, y, n), 0.06] as const,
        ),
        HUE.before,
        { key: "eachYear" },
      ),
      line(YEARS_PANEL, twenties(HADLEY, 1850), "twentyMean", HUE.heat, 0.09),
    ]),
    ...shown("places", only(step, 1, last), () => [
      ...PLACES.map((p, i) =>
        facets([box(-6.6 + 2.6 * i, -2.2, -5.0 + 2.6 * i, high(p.of))], p.hue, {
          key: p.key,
        }),
      ),
      lines(
        [
          [
            [-7, -2.2],
            [0.6, -2.2],
          ],
        ],
        0.025,
        { key: "placesBase" },
      ),
      ...PLACES.flatMap((p, i) => [
        word(
          `${p.key}N`,
          `${fixed(p.of)} °C`,
          [-5.8 + 2.6 * i, high(p.of) + 0.13],
          0.32,
        ),
        word(`${p.key}Is`, p.name, [-5.8 + 2.6 * i, -2.58], 0.28),
      ]),
      word("arcticTitle", "How fast, since 1979", [4.3, 1.9], 0.28),
      facets([box(2.6, -2.2, 3.7, -1.3)], HUE.before, { key: "worldPace" }),
      facets([box(4.9, -2.2, 6.0, -2.2 + 0.9 * 3.8)], HUE.ice, {
        key: "arcticPace",
      }),
      lines(
        [
          [
            [2.2, -2.2],
            [6.4, -2.2],
          ],
        ],
        0.025,
        { key: "paceBase" },
      ),
      word("worldPaceIs", "the world", [3.15, -2.58], 0.28),
      word("arcticPaceIs", "the Arctic", [5.45, -2.58], 0.28),
      word("arcticN", "nearly 4 times", [5.45, -2.2 + 0.9 * 3.8 + 0.13], 0.28),
    ]),
    ...shown("howSure", from(step, 2), () =>
      SURE.flatMap((s, i) => {
        const x = -7.3 + 4.93 * i;
        return [
          facets([box(x, -2.7, x + 4.73, 2.45)], s.hue, { key: s.key }),
          word(`${s.key}Is`, s.name, [x + 0.2, 1.95], 0.34, "left", INK),
          ...s.said.flatMap((t, k) =>
            wrapped(t).map((l, j) =>
              word(
                `${s.key}${k}Line${j}`,
                l,
                [x + 0.2, 1.25 - 1.3 * k - 0.38 * j],
                0.28,
                "left",
                INK,
              ),
            ),
          ),
        ];
      }),
    ),
    ...notes("differs", step, [
      "HadCRUT5, 1850 to 2024.",
      "2011 to 2020, above 1850 to 1900 (IPCC 2021). The Arctic, 1979 to 2021: Rantanen and others 2022.",
      "IPCC 2021.",
    ]),
  ];
};
/** A sentence in lines of up to 30 letters or so. */
const wrapped = (s: string): string[] => {
  const out: string[] = [""];
  for (const w of s.split(" ")) {
    const at = out.at(-1)!;
    if (at !== "" && at.length + w.length + 1 > 29) {
      out.push(w);
    } else {
      out[out.length - 1] = at === "" ? w : `${at} ${w}`;
    }
  }
  return out;
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface ClimateBuild {
  readonly shows: ClimateView;
  readonly step: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step }: ClimateBuild): Element[] => {
  switch (shows) {
    case "effect":
      return effect(step);
    case "gases":
      return gases(step);
    case "measured":
      return measured(step);
    case "causes":
      return causes(step);
    case "feedbacks":
      return feedbacks(step);
    case "paths":
      return paths(step);
    default:
      return differs(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "heatFlow",
  "nots",
  "air",
  "molecules",
  "shares",
  "added",
  "co2Since1958",
  "co2FromIce",
  "warmed",
  "seaLevel",
  "seaIce",
  "carbon13",
  "heights",
  "sunlightSent",
  "withAndWithout",
  "loops",
  "adds",
  "range",
  "fivePaths",
  "byTons",
  "soon",
  "pointsAndMean",
  "places",
  "howSure",
];
const INKED = [
  "ground",
  "layer",
  "cards",
  "comesIn",
  "goesOut",
  ...AIR.map((g) => `${g.key}Key`),
  ...[0, 1, 2, 3, 4].map((i) => `atom${i}`),
  ...SHARES.map((s) => s.key),
  ...MORE.map((s) => s.key),
  "co2Ends",
  "co2Now",
  ...GROUPS.map((g) => `${g.key}Key`),
  "gaugeKey",
  "satelliteKey",
  "septemberBars",
  "c13Dots",
  ...HEIGHTS.map((h) => h.key),
  "sunDot",
  "warmDot",
  "seenKey",
  "bothKey",
  "naturalKey",
  "vaporLoopCards",
  "iceLoopCards",
  ...FEEDBACKS.map((f) => f.key),
  "veryLikely",
  "likely",
  ...PATHS.map((p) => `${p.key}Dot`),
  ...PATHS.map((p) => `${p.key}End`),
  "eachYear",
  ...PLACES.map((p) => p.key),
  "worldPace",
  "arcticPace",
  ...SURE.map((s) => s.key),
];
export const drawClimate = (b: ClimateBuild): Element[] => [
  group(
    { key: "climate", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const CLIMATE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function climateAnchors({
  shows,
  step,
}: ClimateBuild): Record<string, Vec> {
  if (shows === "effect" && step < 4.3) {
    return {
      groundTop: [0, SCENE.ground],
      ...(step >= 0.5 ? { gasMiddle: [0, SCENE.gas] as Vec } : {}),
    };
  }
  if (shows === "measured" && step < 0.3) {
    return { latest: onPanel(CO2_PANEL, CO2_TO, CO2.at(-1)!) };
  }
  return {};
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: ClimateView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  heatFlow: VIEW("effect", ", the default, until step 4"),
  sunlight: VIEW("effect", ", the default, but at steps 2 and 5"),
  gasLayer: VIEW("effect", ", the default, from step 1 to 4"),
  fromGround: VIEW("effect", ", the default, but at steps 2 and 5"),
  backAgain: VIEW("effect", ", the default, at steps 1, 3 and 4"),
  ways: VIEW("effect", ", the default, at step 2"),
  nots: VIEW("effect", ", the default, at step 5"),
  air: VIEW("gases", " at step 0"),
  molecules: VIEW("gases", " at step 1"),
  shares: VIEW("gases", " at step 2"),
  added: VIEW("gases", " at step 3"),
  co2Since1958: VIEW("measured", " at step 0"),
  co2FromIce: VIEW("measured", " at step 1"),
  warmed: VIEW("measured", " at step 2"),
  seaLevel: VIEW("measured", " at step 3"),
  seaIce: VIEW("measured", " at step 4"),
  carbon13: VIEW("causes", " at step 0"),
  heights: VIEW("causes", " at step 1"),
  sunlightSent: VIEW("causes", " at step 2"),
  withAndWithout: VIEW("causes", " at step 3"),
  loops: VIEW("feedbacks", " at step 0"),
  adds: VIEW("feedbacks", " at step 1"),
  range: VIEW("feedbacks", " at step 2"),
  fivePaths: VIEW("paths", " at step 0"),
  byTons: VIEW("paths", " at step 1"),
  soon: VIEW("paths", " at step 2"),
  pointsAndMean: VIEW("differs", " at step 0"),
  places: VIEW("differs", " at step 1"),
  howSure: VIEW("differs", " at step 2"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "effect" sunlight in and heat out, with and without the gases; "gases" which gases, and why not nitrogen or oxygen; "measured" carbon dioxide, temperature, the sea and the ice; "causes" how it is known to be people; "feedbacks" what makes warming larger, and how much in all; "paths" the IPCC's five paths to 2100; "differs" weather and climate, places, and what is unsure. */
  shows: z.enum(CLIMATE_VIEWS).default("effect"),
  /** "effect": 0 no gases, 1 with them, 2 where heat goes, 3 twice the carbon dioxide, 4 settled again, 5 what it is not. "gases": 0 air, 1 molecules, 2 each one's share, 3 what was added. "measured": 0 carbon dioxide since 1958, 1 from ice, 2 temperature, 3 sea level, 4 sea ice. "causes": 0 carbon-13, 1 high air cools, 2 the sun, 3 natural causes alone. "feedbacks": 0 two loops, 1 how much each, 2 in all. "paths": 0 five paths, 1 by what is given off, 2 the next 20 years. "differs": 0 weather, 1 places, 2 how sure. The first unless given. */
  step: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ClimateBuild {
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
export const Climate = component({
  describe:
    "The greenhouse effect and climate change: sunlight in and heat out, which gases, what was measured, how it is known to be people, feedbacks, and the IPCC's five paths.",
  props,
  presets: "asset",
  render: (p: Props) => drawClimate(buildOf(p)),
  anchors: (p: Props) => climateAnchors(buildOf(p)),
  bounds: () => CLIMATE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawClimate(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
