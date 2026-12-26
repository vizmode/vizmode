/**
 * Ventilation–perfusion mismatch (notebooks/assets.md, "Ventilation–perfusion
 * mismatch"): the same air sacs with too little air for their blood, or too
 * little blood for their air; two parts of a lung whose blood joins; what
 * more oxygen in the air does; and the top and bottom of an upright lung.
 *
 * Nothing here is set by hand but how much air and how much blood a part
 * gets. How full of oxygen its blood leaves is worked out from them
 * (`leaving`), as the pressure at which the oxygen its air loses is the
 * oxygen its blood gains, on the hemoglobin curve that `HemoglobinOxygen`
 * draws. The dots, the colors, the gauges, the chart and the words all read
 * that one answer.
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  hoops,
  ribbon,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { mix, named, group } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { HUES } from "./gas-exchange.ts";
import type { Vec } from "./geometry.ts";
import { HALF, fullAt, pressureFor, tenseAt } from "./hemoglobin-oxygen.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const VQ_VIEWS = ["range", "mix", "oxygen", "upright"] as const;
export type VqView = (typeof VQ_VIEWS)[number];

export interface VqBuild {
  readonly shows: VqView;
  readonly spread: number;
  readonly air: number;
  readonly narrows: number;
  readonly oxygen: number;
  readonly outline?: string | undefined;
}

// ----- How full the blood leaves ------------------------------------------------------------------------

/** The share of hemoglobin's places that are full in the blood that comes to the lungs. */
export const ARRIVES = 0.75;
/** What a part has when it gets its usual air and its usual blood. */
export const USUAL_RATIO = 0.8;
/** Air at sea level, less the water it takes up on its way in, in mmHg. */
const DRY = 760 - 47;
/** The share of oxygen in air, in percent. */
export const IN_AIR = 21;
export const MOST_OXYGEN = 60;
/** What 15 grams of hemoglobin in 100 milliliters of blood hold when full, and what dissolves for each mmHg, in milliliters. */
const HELD = 15 * 1.34;
const DISSOLVED = 0.0031;
/** Millimeters of mercury times liters of warm, wet gas to one of milliliters as gas is counted, for each liter. */
const WARM = 0.863;
const AT_REST = tenseAt(HALF.rest);
export const shareAt = (pressure: number): number => fullAt(pressure, AT_REST);
/** The oxygen in 100 milliliters of blood, in milliliters. */
export const contentAt = (pressure: number): number =>
  HELD * shareAt(pressure) + DISSOLVED * pressure;
export const breathed = (percent: number): number => (DRY * percent) / 100;
const COMES = pressureFor(ARRIVES);

/** Where something that only rises crosses 0. */
const crossing = (low: number, high: number, f: (p: number) => number) => {
  let [a, b] = [low, high];
  for (let i = 0; i < 48; i++) {
    const m = (a + b) / 2;
    if (f(m) < 0) {
      a = m;
    } else {
      b = m;
    }
  }
  return (a + b) / 2;
};

export interface Share {
  /** Its air and its blood, 1 the usual. */
  readonly air: number;
  readonly blood: number;
}
export const ratioOf = ({ air, blood }: Share): number =>
  blood <= 0 ? Infinity : (USUAL_RATIO * air) / blood;
/** The oxygen pressure in a part's air sacs, and in the blood that leaves it. */
export function leaving(s: Share, percent: number = IN_AIR): number {
  const comes = breathed(percent);
  const ratio = ratioOf(s);
  return ratio === Infinity
    ? comes
    : crossing(
        COMES,
        comes,
        (p) =>
          10 * (contentAt(p) - contentAt(COMES)) - (ratio * (comes - p)) / WARM,
      );
}
/** The pressure in the blood of parts that have joined. */
export function joined(parts: readonly Share[], percent = IN_AIR): number {
  const all = parts.reduce((a, p) => a + p.blood, 0);
  const held =
    parts.reduce((a, p) => a + p.blood * contentAt(leaving(p, percent)), 0) /
    all;
  return crossing(COMES / 2, breathed(percent), (p) => contentAt(p) - held);
}
/** A share in percent, as the picture writes it. */
export const percent = (share: number): string => `${Math.round(100 * share)}%`;
const times = (n: number): string => `× ${Number(n.toFixed(2))}`;

// ----- One part of the lung -------------------------------------------------------------------------------

const HUE = {
  air: "#3f9c8f",
  airway: "#e3b7a6",
  airwayEdge: "#c48f7d",
  open: "#eef7f5",
  blocks: "#a9b58a",
  sac: "#f8e3da",
  sacEdge: "#d9a593",
  vessel: "#f1e2de",
  vesselEdge: "#c9a49d",
  stops: "#7a4a4a",
  lung: "#f3cfc8",
  bloodied: "#c96a68",
  gauge: "#e4e0dc",
  arrives: "#3f4650",
  ratio: "#8e76cc",
  chart: "#8d98a3",
  said: "#6f6a75",
} as const;
const BEHIND = { container: false } as const;

/** Blood's color by how full it is: blue as it comes, red when full. */
export const bloodAt = (share: number): string => {
  const t = clamp((share - ARRIVES) / (0.97 - ARRIVES));
  return t < 0.5
    ? mix(HUES.poor, HUES.between, 2 * t)
    : mix(HUES.between, HUES.rich, 2 * t - 1);
};

/** Dots of oxygen in the air sacs: one for each 10 mmHg. */
export const EACH_DOT = 10;
const shareOf = (n: number): number => n - Math.floor(n);
/** Seats that fill a circle evenly however many are taken. */
const seat = (i: number): Vec =>
  spoke(
    [0, 0],
    0.74 * Math.sqrt(shareOf(0.5 + i * 0.7548776662)),
    TAU * shareOf(i * 0.5698402911),
  );
const SCALLOP: readonly Vec[] = Array.from({ length: 96 }, (_, i) =>
  spoke([0, 0], 0.95 + 0.055 * libm.cos((9 * TAU * i) / 96), (TAU * i) / 96),
);
/** The capillary's middle line, under the sac from left to right. */
const UNDER: readonly Vec[] = through(
  [
    [-1.9, -0.72],
    [-1.5, -0.74],
    [-1.12, -0.86],
    ...[236, 253, 270, 287, 304].map((d) =>
      spoke([0, 0], 1.27, (TAU * d) / 360),
    ),
    [1.12, -0.86],
    [1.5, -0.74],
    [1.9, -0.72],
  ],
  5,
);
const WIDE = 0.42;
const TOP = 2.05;
/** How open the airway is at a height, half across. */
const openAt = (y: number, air: number): number => {
  const narrow = eased(y, 0.95, 1.35) * (1 - eased(y, 1.55, 1.95));
  return lerp(0.22, 0.22 * clamp(air), narrow);
};

interface Spot {
  readonly at: Vec;
  readonly k: number;
}
const onto =
  ({ at, k }: Spot) =>
  ([x, y]: Vec): Vec => [at[0] + x * k, at[1] + y * k];

/** One part: its airway above, its sac, and the blood going past under it. */
function lungPart(
  key: string,
  s: Spot,
  share: Share,
  oxygen: number = IN_AIR,
): Element[] {
  const to = onto(s);
  const { air, blood } = share;
  const pressure = leaving(share, oxygen);
  const full = shareAt(pressure);
  const many = pressure / EACH_DOT;
  const ys = Array.from({ length: 13 }, (_, i) => lerp(0.86, TOP, i / 12));
  const lumen = [
    ...ys.map((y): Vec => to([-openAt(y, air), y])),
    ...[...ys].reverse().map((y): Vec => to([openAt(y, air), y])),
  ];
  const wide = Math.max(0.5, WIDE * blood + 0.08);
  const line = UNDER.map(to);
  const [x0, x1] = [line[0]![0], line.at(-1)![0]];
  // In and out: as wide as there is air.
  const half = 0.17 * air;
  const [foot, tip] = [TOP + 0.02, TOP + 0.72];
  const head = 0.2 + 0.06 * air;
  const arrow: Vec[] = [
    [0, foot],
    [half + 0.12, foot + head],
    [half, foot + head],
    [half, tip - head],
    [half + 0.12, tip - head],
    [0, tip],
    [-half - 0.12, tip - head],
    [-half, tip - head],
    [-half, foot + head],
    [-half - 0.12, foot + head],
  ].map(([x, y]) => to([x!, y!]));
  const chevron = (x: number): Vec[] => {
    const h = 0.13 * Math.min(1, blood);
    return [
      [x - 0.07, -0.76 + h],
      [x + 0.07, -0.76],
      [x - 0.07, -0.76 - h],
    ].map(([a, b]) => to([a!, b!]));
  };
  return part(key, [
    group({ key: "airway" }, [
      facets(
        [box(...to([-0.32, 0.8]), ...to([0.32, TOP]))],
        air < 0.98 ? mix(HUE.airway, HUE.blocks, 0.5 * (1 - air)) : HUE.airway,
        { key: "wall" },
      ),
      facets([lumen], HUE.open, { key: "way", ...BEHIND }),
    ]),
    group({ key: "sac" }, [
      facets([SCALLOP.map(to)], HUE.sac, { key: "inside" }),
      strokes([[...SCALLOP, SCALLOP[0]!].map(to)], HUE.sacEdge, 0.035),
    ]),
    group({ key: "vessel" }, [
      facets([ribbon(line, () => (wide * s.k) / 2)], HUE.vesselEdge, {
        key: "wall",
      }),
      facets(
        [ribbon(line, () => ((wide - 0.05) * s.k) / 2)],
        HUE.vessel,
        BEHIND,
      ),
    ]),
    ...(blood > 0.005
      ? [
          group({ key: "blood" }, [
            facets(
              [ribbon(line, () => (WIDE * blood * s.k) / 2)],
              bloodAt(full),
              {
                key: "flow",
                ...BEHIND,
                fill: {
                  gradient: "linear",
                  from: [lerp(x0, x1, 0.2), 0],
                  to: [lerp(x0, x1, 0.8), 0],
                  stops: [0, 0.25, 0.5, 0.75, 1].map((t) =>
                    bloodAt(lerp(ARRIVES, full, t)),
                  ),
                },
              },
            ),
            lines(
              (blood < 0.4 ? [] : [-1.6, 1.6]).map((x) => chevron(x)),
              0.035,
              { stroke: "#ffffff", opacity: 0.85 },
            ),
          ]),
        ]
      : [
          group({ key: "stopped" }, [
            soft(
              [
                [
                  [-1.75, -0.9],
                  [-1.5, -0.96],
                  [-1.4, -0.76],
                  [-1.52, -0.58],
                  [-1.76, -0.56],
                  [-1.84, -0.74],
                ].map(([x, y]) => to([x!, y!])),
              ],
              HUE.stops,
              { key: "body" },
            ),
          ]),
        ]),
    group({ key: "oxygen" }, [
      dots(
        Array.from(
          { length: Math.round(many) },
          (_, i) => [...to(seat(i)), 0.075 * s.k] as const,
        ),
        HUES.oxygen,
        { key: "bits" },
      ),
      hoops(
        Array.from(
          { length: Math.round(many) },
          (_, i) => [...to(seat(i)), 0.075 * s.k] as const,
        ),
        HUES.oxygenRim,
        0.02,
      ),
    ]),
    ...(air > 0.02
      ? [group({ key: "breath" }, [facets([arrow], HUE.air, { key: "body" })])]
      : [
          group({ key: "blocked" }, [
            soft(
              [
                [
                  [-0.24, 1.2],
                  [0.02, 1.13],
                  [0.24, 1.22],
                  [0.25, 1.62],
                  [0, 1.72],
                  [-0.25, 1.6],
                ].map(([x, y]) => to([x!, y!])),
              ],
              HUE.blocks,
              { key: "body" },
            ),
          ]),
        ]),
  ]);
}

/** How full blood is: a bar from none to all, with a mark where it came in. */
const TALL = 0.24;
function gauge(
  key: string,
  [x, y]: Vec,
  wide: number,
  share: number,
): Element[] {
  return part(key, [
    facets([box(x, y, x + wide, y + TALL)], HUE.gauge, { key: "all" }),
    facets([box(x, y, x + wide * share, y + TALL)], bloodAt(share), {
      key: "full",
      ...BEHIND,
    }),
    lines(
      [
        [
          [x + wide * ARRIVES, y - 0.06],
          [x + wide * ARRIVES, y + TALL + 0.06],
        ],
      ],
      0.035,
      { stroke: HUE.arrives },
    ),
  ]);
}

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
const EXAMPLE = "The numbers are an example.";

// ----- From no air to no blood ------------------------------------------------------------------------------

/** The five parts at the ends of the range and between them. */
export const RANGE = [
  { key: "shunt", name: "Shunt", air: 0, blood: 1 },
  { key: "littleAir", name: "Low V/Q", air: 0.25, blood: 1 },
  { key: "matched", name: "Matched", air: 1, blood: 1 },
  { key: "littleBlood", name: "High V/Q", air: 1, blood: 0.25 },
  { key: "deadSpace", name: "Dead space", air: 1, blood: 0 },
] as const;
export const rangeAt = (spread: number): (Share & { key: string })[] => {
  const s = eased(spread, 0, 1);
  return RANGE.map((r) => ({
    key: r.key,
    air: lerp(1, r.air, s),
    blood: lerp(1, r.blood, s),
  }));
};
const STEP = 2.95;
const RANGE_K = 0.6;
const spotIn = (i: number): Spot => ({
  at: [(i - 2) * STEP, 0.34],
  k: RANGE_K,
});
const ratioSaid = (r: number): string =>
  r === Infinity ? "V/Q has no limit" : `V/Q ${Number(r.toFixed(1))}`;

function range(b: VqBuild): Element[] {
  const all = rangeAt(b.spread);
  const there = b.spread > 0.97;
  return [
    ...all.flatMap((r, i) => {
      const s = spotIn(i);
      const [x] = s.at;
      const full = shareAt(leaving(r));
      const wide = 1.7;
      return [
        ...lungPart(r.key, s, r),
        word(
          `${r.key}Said`,
          there ? RANGE[i]!.name : "Matched",
          [x, 2.72],
          0.31,
          "center",
        ),
        word(
          `${r.key}Ratio`,
          ratioSaid(ratioOf(r)),
          [x, 2.35],
          0.25,
          "center",
          HUE.ratio,
        ),
        ...(r.blood > 0.005
          ? [
              ...gauge(`${r.key}Gauge`, [x - wide / 2, -1.2], wide, full),
              word(
                `${r.key}Full`,
                `leaves ${percent(full)} full`,
                [x, -1.62],
                0.27,
                "center",
              ),
            ]
          : [
              word(
                `${r.key}Full`,
                "no blood leaves:",
                [x, -1.17],
                0.25,
                "center",
              ),
              word(
                `${r.key}Too`,
                "its air is wasted",
                [x, -1.52],
                0.25,
                "center",
              ),
            ]),
      ].filter(
        (e) =>
          there || !(i !== 2 && b.spread > 0.03 && e.key === `${r.key}Said`),
      );
    }),
    ...part("scale", [
      lines(
        [
          [
            [-6.9, -2.18],
            [6.9, -2.18],
          ],
          ...[-1, 1].map((d): Vec[] => [
            [d * 6.7, -2.1],
            [d * 6.9, -2.18],
            [d * 6.7, -2.26],
          ]),
        ],
        0.03,
        { stroke: HUE.said },
      ),
    ]),
    word(
      "tooLittleAir",
      "too little air for the blood",
      [-6.9, -2.62],
      0.28,
      "left",
    ),
    word(
      "tooLittleBlood",
      "too little blood for the air",
      [6.9, -2.62],
      0.28,
      "right",
    ),
    word("between", "Most mismatch is partial.", [0, -2.62], 0.28, "center"),
    word(
      "key",
      `Blood comes in ${percent(ARRIVES)} full of oxygen, the mark on each bar. ${EXAMPLE}`,
      [0, -3.1],
      0.24,
      "center",
      HUE.said,
    ),
    ...titles(
      "Blood picks up oxygen only where air and blood meet",
      "Too little of one for the other is ventilation–perfusion (V/Q) mismatch.",
    ),
  ];
}

// ----- Two parts whose blood joins --------------------------------------------------------------------------------

/** How much of a part's blood goes elsewhere when its arteries narrow: a share of 55 in 100 that fell to 33 (Defares, in Ariyaratnam 2013). */
export const TURNED_AWAY = 1 - 33 / 55;
/**
 * The two parts: the air one doesn't get goes to the other, and so with the
 * blood. Arteries narrow only where air is short, so matched parts stay so.
 */
export function pairOf(air: number, narrows: number): readonly [Share, Share] {
  const away = TURNED_AWAY * eased(narrows, 0, 1) * eased(1 - air, 0, 0.75);
  return [
    { air: 2 - air, blood: 1 + away },
    { air, blood: 1 - away },
  ];
}
const GOOD: Spot = { at: [-5.45, 0.5], k: 0.68 };
const POOR: Spot = { at: [-1.75, 0.5], k: 0.68 };
const JOIN: Vec = [-2.9, -2.05];
/** The chart: how full blood is at each oxygen pressure. */
const CHART = { x0: 2.35, x1: 7.15, y0: -1.85, y1: 2.05, most: 150 } as const;
export const onVqChart = (pressure: number, share: number): Vec => [
  lerp(CHART.x0, CHART.x1, pressure / CHART.most),
  lerp(CHART.y0, CHART.y1, share),
];

function joining(b: VqBuild): Element[] {
  const pair = pairOf(b.air, b.narrows);
  const [good, poor] = pair;
  const [pg, pp, pm] = [leaving(good), leaving(poor), joined(pair)];
  const [fg, fp, fm] = [pg, pp, pm].map(shareAt) as [number, number, number];
  const out = (s: Spot): Vec => onto(s)([1.9, -0.72]);
  const [og, op] = [out(GOOD), out(POOR)];
  const total = WIDE * GOOD.k * (good.blood + poor.blood);
  const [wg, wp] = [good, poor].map((p) => WIDE * GOOD.k * p.blood) as [
    number,
    number,
  ];
  // Side by side where they meet, so that together they are as wide as both.
  const [xg, xp] = [JOIN[0] - total / 2 + wg / 2, JOIN[0] + total / 2 - wp / 2];
  const veins = [
    through([
      og,
      [og[0] + 0.27, og[1] - 0.28],
      [og[0] + 0.36, og[1] - 0.75],
      [xg - 0.1, JOIN[1] + 0.62],
      [xg, JOIN[1] + 0.2],
      [xg, JOIN[1] - 0.1],
    ]),
    through([
      op,
      [op[0] + 0.27, op[1] - 0.28],
      [op[0] + 0.2, op[1] - 0.95],
      [op[0] - 0.55, op[1] - 1.42],
      [xp + 0.6, JOIN[1] + 0.52],
      [xp + 0.08, JOIN[1] + 0.2],
      [xp, JOIN[1] - 0.1],
    ]),
  ];
  const curve = Array.from({ length: 76 }, (_, i): Vec => {
    const p = (CHART.most * i) / 75;
    return onVqChart(p, shareAt(p));
  });
  const matched = b.air > 0.97;
  const point = (key: string, p: number, share: number): Element[] =>
    part(key, [
      dots([[...onVqChart(p, share), 0.12]], bloodAt(share), { key: "spot" }),
      hoops([[...onVqChart(p, share), 0.12]], HUE.arrives, 0.03),
    ]);
  const name = (key: string, s: Spot, said: string, p: Share): Element[] => [
    word(key, said, [s.at[0], 2.84], 0.29, "center"),
    word(
      `${key}Too`,
      `air ${times(p.air)}, blood ${times(p.blood)}`,
      [s.at[0], 2.5],
      0.23,
      "center",
      HUE.said,
    ),
  ];
  const [mx, my] = onVqChart(pm, fm);
  return [
    ...part("joined", [
      facets([ribbon(veins[0]!, () => wg / 2)], bloodAt(fg), {
        key: "fromGood",
        ...BEHIND,
      }),
      facets([ribbon(veins[1]!, () => wp / 2)], bloodAt(fp), {
        key: "fromPoor",
        ...BEHIND,
      }),
      facets(
        [
          box(
            JOIN[0] - total / 2,
            JOIN[1] - 0.42,
            JOIN[0] + total / 2,
            JOIN[1] - 0.1,
          ),
        ],
        bloodAt(fm),
        { key: "together", ...BEHIND },
      ),
    ]),
    ...lungPart("wellAired", GOOD, good),
    ...lungPart("poorlyAired", POOR, poor),
    ...name("wellAiredSaid", GOOD, matched ? "One part" : "Well aired", good),
    ...name(
      "poorlyAiredSaid",
      POOR,
      matched
        ? "Another part"
        : b.air < 0.02
          ? "No air (shunt)"
          : "Poorly aired",
      poor,
    ),
    ...gauge("wellAiredGauge", [-6.7, -1.05], 1.2, fg),
    word("wellAiredFull", percent(fg), [-5.42, -1.03], 0.29, "left"),
    ...gauge("poorlyAiredGauge", [-2.65, -1.05], 1.2, fp),
    word("poorlyAiredFull", percent(fp), [-1.37, -1.03], 0.29, "left"),
    ...gauge("togetherGauge", [JOIN[0] - 0.95, -2.68], 1.9, fm),
    word(
      "togetherFull",
      `together ${percent(fm)} full`,
      [JOIN[0] + 1.1, -2.66],
      0.31,
      "left",
    ),
    word(
      "example",
      `The mark on each bar is how full the blood came in. ${EXAMPLE}`,
      [-7.4, -3.1],
      0.24,
      "left",
      HUE.said,
    ),
    ...part("chart", [
      lines(
        [
          [
            [CHART.x0, CHART.y1],
            [CHART.x0, CHART.y0],
            [CHART.x1, CHART.y0],
          ],
          ...[0, 0.5, 1].map((s): Vec[] => [
            [CHART.x0 - 0.08, lerp(CHART.y0, CHART.y1, s)],
            [CHART.x0, lerp(CHART.y0, CHART.y1, s)],
          ]),
          ...[50, 100, 150].map((p): Vec[] => [
            onVqChart(p, 0),
            [onVqChart(p, 0)[0], CHART.y0 - 0.08],
          ]),
        ],
        0.03,
        { key: "axes" },
      ),
      ...[0, 0.5, 1].map((s) =>
        word(
          `y${100 * s}`,
          percent(s),
          [CHART.x0 - 0.15, lerp(CHART.y0, CHART.y1, s) - 0.08],
          0.22,
          "right",
        ),
      ),
      ...[50, 100, 150].map((p) =>
        word(
          `x${p}`,
          `${p}`,
          [onVqChart(p, 0)[0], CHART.y0 - 0.34],
          0.22,
          "center",
        ),
      ),
      strokes([curve], HUE.chart, 0.06, { key: "curve" }),
    ]),
    word(
      "chartSaid",
      "How full of oxygen blood gets",
      [CHART.x0 - 0.1, 2.62],
      0.29,
      "left",
    ),
    word(
      "chartToo",
      "oxygen pressure, mmHg",
      [CHART.x1, CHART.y0 - 0.7],
      0.23,
      "right",
    ),
    ...(matched
      ? []
      : [
          ...part("togetherLine", [
            lines(
              [
                [
                  [CHART.x0, my],
                  [mx, my],
                ],
              ],
              0.025,
              {
                key: "line",
                stroke: HUE.said,
                dash: [0.09, 0.07],
              },
            ),
          ]),
          ...point("poorlyAiredPoint", pp, fp),
          ...point("togetherPoint", pm, fm),
          word(
            "poorlyAiredHere",
            b.air < 0.02 ? "no air" : "poorly aired",
            [onVqChart(pp, fp)[0] + 0.2, onVqChart(pp, fp)[1] - 0.38],
            0.24,
            "left",
          ),
          word(
            "togetherHere",
            "together",
            [CHART.x0 + 0.12, my + 0.1],
            0.24,
            "left",
          ),
        ]),
    ...point("wellAiredPoint", pg, fg),
    word(
      "wellAiredHere",
      matched ? "both parts" : "well aired",
      [onVqChart(pg, fg)[0], onVqChart(pg, fg)[1] + 0.22],
      0.24,
      "center",
    ),
    ...titles(
      matched
        ? "Two parts of a lung, each with the air its blood needs"
        : b.narrows > 0.5
          ? "Sending blood away from a poorly aired part helps"
          : "Extra air in one part can't make up for too little in another",
      matched
        ? "Their blood leaves nearly full of oxygen, and joins."
        : b.narrows > 0.03
          ? "Small arteries can narrow where oxygen is low. How much they do in people is debated."
          : "The curve is nearly flat at the top: well-aired blood is almost full, so it gains little.",
    ),
  ];
}

// ----- More oxygen in the air ---------------------------------------------------------------------------------------

export const SOME: Share = { air: 0.25, blood: 1 };
export const NONE: Share = { air: 0, blood: 1 };
const HELPED_K = 0.8;
const HELPED = [
  { key: "partlyAired", share: SOME, at: [-5.75, 0.2] as Vec, x: -3.75 },
  { key: "notAired", share: NONE, at: [1.85, 0.2] as Vec, x: 3.85 },
] as const;

function richer(b: VqBuild): Element[] {
  const more = b.oxygen > IN_AIR + 0.5;
  return [
    ...HELPED.flatMap(({ key, share, at, x }) => {
      const [now, then] = [b.oxygen, IN_AIR].map((o) =>
        shareAt(leaving(share, o)),
      ) as [number, number];
      const wide = 2.5;
      return [
        ...lungPart(key, { at, k: HELPED_K }, share, b.oxygen),
        word(
          `${key}Said`,
          key === "partlyAired"
            ? "A little air gets in (low V/Q)"
            : "No air gets in (shunt)",
          [x, 2.45],
          0.31,
          "left",
        ),
        word(`${key}Before`, "breathing air", [x, 1.62], 0.25, "left"),
        ...gauge(`${key}Then`, [x, 1.22], wide, then),
        word(
          `${key}ThenFull`,
          percent(then),
          [x + wide + 0.12, 1.24],
          0.29,
          "left",
        ),
        ...(more
          ? [
              word(
                `${key}After`,
                `breathing ${Math.round(b.oxygen)}% oxygen`,
                [x, 0.52],
                0.25,
                "left",
              ),
              ...gauge(`${key}Now`, [x, 0.12], wide, now),
              word(
                `${key}NowFull`,
                percent(now),
                [x + wide + 0.12, 0.14],
                0.29,
                "left",
              ),
            ]
          : []),
      ];
    }),
    ...(more
      ? [
          word(
            "someToo",
            "More oxygen reaches the air sacs, and the blood.",
            [-7.4, -1.6],
            0.29,
            "left",
          ),
          word(
            "noneToo",
            "It can't reach the blood that passes here.",
            [0.25, -1.6],
            0.29,
            "left",
          ),
        ]
      : []),
    word(
      "key",
      "The bars show how full of oxygen the blood leaves. The mark is how full it came in.",
      [-7.4, -2.6],
      0.26,
      "left",
      HUE.said,
    ),
    word(
      "example",
      `Air is ${IN_AIR}% oxygen. ${EXAMPLE}`,
      [-7.4, -3.0],
      0.26,
      "left",
      HUE.said,
    ),
    ...titles(
      "Extra oxygen helps where some air still gets in",
      "It does much less for blood that passes no air at all, called a shunt.",
    ),
  ];
}

// ----- An upright lung --------------------------------------------------------------------------------------------------

export const LEVELS = 5;
/** Air and blood at a height in the lung, from 0, its foot, to 1, its top, as shares of the most air. */
export const uprightAt = (u: number): Share => ({
  air: lerp(1, 0.42, u),
  blood: lerp(1.15, 0.2, u),
});
const LUNG_Y = { low: -2.55, high: 2.3 } as const;
const levelY = (i: number): number =>
  lerp(LUNG_Y.low, LUNG_Y.high, (i + 0.5) / LEVELS);
const LUNG: readonly Vec[] = through(
  [
    [0.42, 1.2],
    [0.62, 2.0],
    [1.15, 2.32],
    [1.7, 1.95],
    [2.2, 0.9],
    [2.5, -0.5],
    [2.62, -2.05],
    [2.45, -2.55],
    [1.75, -2.0],
    [0.95, -1.78],
    [0.45, -1.95],
    [0.36, -1.1],
    [0.55, -0.1],
  ],
  6,
  true,
);
const LUNGS_X = -4.95;
const COLUMNS = {
  airBars: { x: -0.95, most: 1.15 },
  bloodBars: { x: 1.95, most: 1.15 },
  vqBars: { x: 4.85, most: 2 },
} as const;
const BAR = 2.3;

function upright(): Element[] {
  const bars = (
    key: keyof typeof COLUMNS,
    fill: string,
    of: (s: Share) => number,
  ) =>
    part(key, [
      facets(
        Array.from({ length: LEVELS }, (_, i) => {
          const { x, most } = COLUMNS[key];
          const y = levelY(i);
          const n = of(uprightAt(i / (LEVELS - 1)));
          return box(x, y - 0.24, x + (BAR * n) / most, y + 0.24);
        }),
        fill,
        { key: "bars" },
      ),
    ]);
  const heading = (key: keyof typeof COLUMNS, said: string): Element =>
    word(`${key}Said`, said, [COLUMNS[key].x, 2.68], 0.31, "left");
  return [
    ...part("airTube", [
      facets(
        [
          box(LUNGS_X - 0.17, 0.75, LUNGS_X + 0.17, 2.75),
          [
            [LUNGS_X, 1.1],
            [LUNGS_X - 0.85, 0.55],
            [LUNGS_X - 0.75, 0.33],
            [LUNGS_X, 0.75],
            [LUNGS_X + 0.75, 0.33],
            [LUNGS_X + 0.85, 0.55],
          ],
        ],
        HUE.airwayEdge,
        { key: "body" },
      ),
    ]),
    ...part("uprightLungs", [
      facets(
        [-1, 1].map((s) =>
          LUNG.map(([x, y]): Vec => [LUNGS_X + 0.95 * s * x, y]),
        ),
        HUE.lung,
        {
          key: "both",
          fill: {
            gradient: "linear",
            from: [0, LUNG_Y.low],
            to: [0, LUNG_Y.high],
            stops: Array.from({ length: 5 }, (_, i) =>
              mix(HUE.lung, HUE.bloodied, uprightAt(i / 4).blood / 1.15),
            ),
          },
        },
      ),
    ]),
    ...part("levels", [
      lines(
        Array.from({ length: LEVELS - 1 }, (_, i): Vec[] => {
          const y = lerp(LUNG_Y.low, LUNG_Y.high, (i + 1) / LEVELS);
          return [
            [LUNGS_X - 2.65, y],
            [7.35, y],
          ];
        }),
        0.018,
        { key: "line", stroke: HUE.said, dash: [0.06, 0.1], opacity: 0.7 },
      ),
    ]),
    ...bars("airBars", HUE.air, (s) => s.air),
    ...bars("bloodBars", HUES.rich, (s) => s.blood),
    ...bars("vqBars", HUE.ratio, ratioOf),
    heading("airBars", "Air"),
    heading("bloodBars", "Blood"),
    heading("vqBars", "Air for blood (V/Q)"),
    word("topSaid", "top", [-1.2, levelY(LEVELS - 1) - 0.09], 0.27, "right"),
    word("footSaid", "bottom", [-1.2, levelY(0) - 0.09], 0.27, "right"),
    word(
      "example",
      "How long the bars are is an example. It is which way they change that matters.",
      [-7.4, -3.1],
      0.26,
      "left",
      HUE.said,
    ),
    ...titles(
      "In an upright lung, the top has more air for its blood",
      "This is normal. Air and blood are both greater toward the bottom, blood more so.",
    ),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<VqView, (b: VqBuild) => Element[]>> = {
  range,
  mix: joining,
  oxygen: richer,
  upright,
};
export const drawVentilationPerfusion = (b: VqBuild): Element[] => [
  group(
    { key: "ventilationPerfusion", trueColor: true, scaleWidth: true },
    lined(
      VIEW[b.shows](b),
      b.outline,
      [
        ...RANGE.map((r) => r.key),
        "wellAired",
        "poorlyAired",
        "joined",
        "partlyAired",
        "notAired",
        "uprightLungs",
        "airTube",
      ],
      ["wall", "inside", "full", "both", "bars"],
    ),
  ),
];
export const VQ_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function ventilationPerfusionAnchors(b: VqBuild): Record<string, Vec> {
  const here = drawnKeys(
    drawVentilationPerfusion({ ...b, outline: undefined }),
  );
  const sac = (s: Spot): Vec => onto(s)([0.55, 0.78]);
  const pair = pairOf(b.air, b.narrows);
  const spot = (p: number): Vec => onVqChart(p, shareAt(p));
  const all: Record<VqView, Record<string, Vec>> = {
    range: Object.fromEntries(
      RANGE.map((r, i) => [r.key, sac(spotIn(i))] as const),
    ),
    mix: {
      wellAired: sac(GOOD),
      poorlyAired: sac(POOR),
      joined: [JOIN[0], JOIN[1] - 0.2],
      chart: spot(100),
      wellAiredPoint: spot(leaving(pair[0])),
      poorlyAiredPoint: spot(leaving(pair[1])),
      togetherPoint: spot(joined(pair)),
    },
    oxygen: Object.fromEntries(
      HELPED.map((h) => [h.key, sac({ at: h.at, k: HELPED_K })] as const),
    ),
    upright: {
      uprightLungs: [LUNGS_X - 1.5, 0],
      airBars: [COLUMNS.airBars.x + 0.6, levelY(2)],
      bloodBars: [COLUMNS.bloodBars.x + 0.6, levelY(2)],
      vqBars: [COLUMNS.vqBars.x + 0.6, levelY(2)],
    },
  };
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([k]) => here.has(k)),
  );
}

const IN = (shows: string, when = ""): string =>
  `is drawn with "shows": "${shows}"${when}`;
const DRAWN: Readonly<Record<string, string>> = {
  shunt: IN("range"),
  littleAir: IN("range"),
  matched: IN("range"),
  littleBlood: IN("range"),
  deadSpace: IN("range"),
  wellAired: IN("mix"),
  poorlyAired: IN("mix"),
  joined: IN("mix"),
  chart: IN("mix"),
  wellAiredPoint: IN("mix"),
  poorlyAiredPoint: IN("mix", ', once "air" is less than 1'),
  togetherPoint: IN("mix", ', once "air" is less than 1'),
  partlyAired: IN("oxygen"),
  notAired: IN("oxygen"),
  uprightLungs: IN("upright"),
  airBars: IN("upright"),
  bloodBars: IN("upright"),
  vqBars: IN("upright"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "range" five parts, from blood with no air to air with no blood; "mix" two parts whose blood joins; "oxygen" more oxygen in the air; "upright" the top and bottom of a lung. */
  shows: z.enum(VQ_VIEWS).default("range"),
  /** "range": 0 all five matched, 1 spread from shunt to dead space. */
  spread: z.number().default(1),
  /** "mix": the poorly aired part's share of its usual air, 0 none, 1 all. */
  air: z.number().default(0.25),
  /** "mix": 0 its small arteries wide, 1 narrowed, so blood goes elsewhere. */
  narrows: z.number().default(0),
  /** "oxygen": the percent of oxygen breathed, 21 to 60. */
  oxygen: z.number().default(40),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): VqBuild {
  const ranges = [
    ["spread", 0, 1, "all matched", "from shunt to dead space"],
    ["air", 0, 1, "no air", "its usual air"],
    ["narrows", 0, 1, "its arteries wide", "narrowed"],
    ["oxygen", IN_AIR, MOST_OXYGEN, "air", "the most drawn"],
  ] as const;
  for (const [key, least, most, from, to] of ranges) {
    if (p[key] < least || p[key] > most) {
      throw new RenderError(
        `"${key}" goes from ${least}, ${from}, to ${most}, ${to}, and not ${p[key]}`,
        key,
      );
    }
  }
  return {
    shows: p.shows,
    spread: p.spread,
    air: p.air,
    narrows: p.narrows,
    oxygen: p.oxygen,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const VentilationPerfusion = component({
  describe:
    "Ventilation–perfusion (V/Q) mismatch: parts of a lung with too little air for their blood, or too little blood for their air; what leaves each, and joined; extra oxygen; an upright lung.",
  props,
  presets: "asset",
  render: (p: Props) => drawVentilationPerfusion(buildOf(p)),
  anchors: (p: Props) => ventilationPerfusionAnchors(buildOf(p)),
  bounds: () => VQ_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawVentilationPerfusion({ ...p, outline: undefined }),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
