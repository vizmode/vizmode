/**
 * COPD, with emphysema and chronic bronchitis (notebooks/assets.md,
 * "COPD"): a small airway narrowed and the walls of the air sacs around it
 * lost; a healthy chest and one with COPD breathing side by side; who
 * gets it; how it is found and missed, and how asthma differs; what
 * stopping smoking does; what helps, each gain beside its harm; a
 * flare-up, and when to get help; how it goes; and, in a view of its own,
 * how long people live.
 *
 * "shows" picks the picture, and "step" goes through it.
 *
 * `breathAt` is the one account of a breath, and both chests, their
 * columns and their small airways are drawn from it. `patchAt` is the one
 * account of the sacs: the wall it has left is the surface that is told.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, ramp } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { LUNG } from "./pneumonia.ts";
import { drawnKeys } from "./unseen.ts";

export const COPD_VIEWS = [
  "sacs",
  "breath",
  "who",
  "found",
  "quitting",
  "helps",
  "flare",
  "help",
  "goes",
  "years",
] as const;
export type CopdView = (typeof COPD_VIEWS)[number];
export const LAST: Readonly<Record<CopdView, number>> = {
  sacs: 2,
  breath: 4,
  who: 1,
  found: 1,
  quitting: 2,
  helps: 3,
  flare: 1,
  help: 2,
  goes: 1,
  years: 0,
};
export interface CopdBuild {
  readonly shows: CopdView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What is measured --------------------------------------------------------------------------

/** What is left, of 100 in smokers whose lungs worked normally, in mild and in moderate COPD (Koo 2018). */
export const LEFT = [
  { key: "surfaceMild", name: "surface for oxygen, mild COPD", n: 67 },
  { key: "surfaceModerate", name: "surface for oxygen, moderate COPD", n: 55 },
  { key: "endsMild", name: "smallest airways, mild COPD", n: 60 },
  { key: "endsModerate", name: "smallest airways, moderate COPD", n: 57 },
] as const;
/**
 * Liters in the lungs: full, and after a quiet breath out. In COPD the
 * averages of 30 people, and in the healthy lung what is expected of
 * people of their age and size, 7.2 and 4.5 liters over 1.19 and 1.37
 * (Niérat 2017). Hurrying, how much more stays in: 0.37 in 105 people with
 * COPD (O'Donnell 2001), 0.06 in 21 without (Ofir 2008). How deep each
 * breath is, is an example.
 */
export const LITERS = {
  healthy: { full: 6.1, rest: 3.3, quiet: 0.5, hurried: 1.6, more: 0.06 },
  copd: { full: 7.2, rest: 4.5, quiet: 0.5, hurried: 1.4, more: 0.37 },
} as const;
/** Of 100 people with moderate or worse COPD, how many never smoked (Lamprecht 2011). */
export const NEVER = 23;
/** Of 100 people who smoke, about how many get it (Merck Manual). */
export const OF_SMOKERS = 15;
/** Of 100 people whose test shows it, how many had not been told (Lamprecht 2015). */
export const MISSED = 81;
/** How many milliliters a year the breath of one second falls, in men who quit and who went on (Anthonisen 2002). */
export const FALLS = { years: 11, quit: 30.2, smoking: 66.1 } as const;
/** Of 100, after those years, how many had less than 60% of the breath expected. */
export const LOW = [
  { key: "lowQuit", name: "stopped and stayed stopped", n: 10 },
  { key: "lowSmoking", name: "went on smoking", n: 38 },
] as const;
/** What each does for 100 people, and what it can do wrong. */
export const HELPS = [
  {
    key: "stopping",
    name: "Stopping smoking",
    gain: 28,
    what: "fewer with badly reduced breath in 11 years (Anthonisen 2002)",
    harm: 13,
    said: "gained more than 22 pounds in a year (Aubin 2012)",
  },
  {
    key: "opener",
    name: "A daily inhaler that opens the airways",
    gain: 6,
    what: "fewer with a flare-up in a year, than with a placebo (Karner 2014)",
    harm: 2,
    said: "more with a dry mouth, than with a placebo (Halpin 2015)",
  },
  {
    key: "steroid",
    name: "An inhaler with a steroid in it as well",
    gain: 28,
    what: "fewer flare-ups a year, than with a placebo (Calverley 2007)",
    harm: 7,
    said: "more with pneumonia in 3 years",
  },
  {
    key: "pneumococcal",
    name: "A vaccine against pneumococcal pneumonia",
    gain: 12,
    what: "fewer with a flare-up, than without it (Walters 2017)",
    harm: undefined,
    said: "mild side effects, not counted this way",
  },
  {
    key: "flu",
    name: "A flu vaccine",
    gain: 37,
    what: "fewer flare-ups, than with a placebo; 180 people (Kopsaftis 2018)",
    harm: undefined,
    said: "more sore arms, mild and short, not counted this way",
  },
] as const;
/** Points better on a scale of daily life with lung disease, 0 to 100, where 4 is the least that matters. */
export const DAILY = [
  { key: "rehab", name: "pulmonary rehabilitation (McCarthy 2015)", n: 6.9 },
  {
    key: "opens",
    name: "a daily inhaler that opens the airways (Karner 2014)",
    n: 2.9,
  },
] as const;
export const MATTERS = 4;
/** Of 100 people at each stage, how many had two flare-ups or more in a year (Hurst 2010). */
export const OFTEN = [
  { key: "moderate", name: "moderate", n: 22 },
  { key: "severe", name: "severe", n: 33 },
  { key: "verySevere", name: "very severe", n: 47 },
] as const;
/** Two ways to the same illness: how fast the breath fell, in milliliters a year (Lange 2015). */
export const PATHS = [
  { key: "fast", name: "began normal, and fell fast", n: 53 },
  { key: "slow", name: "began low, and fell at a usual pace", n: 27 },
] as const;
/** Years fewer than someone alike with no lung disease, in men of 65 (Shavelle 2009). */
export const YEARS = [
  { key: "never", name: "never smoked", moderate: 0.7, severe: 1.3 },
  { key: "former", name: "used to smoke", moderate: 1.4, severe: 5.6 },
  { key: "now", name: "smoke now", moderate: 2.2, severe: 5.8 },
] as const;

// ----- The air sacs ------------------------------------------------------------------------------------

const SIDE = 0.27;
const PATCH = 1.78;
const PIPE = 0.5;
interface Wall {
  readonly a: Vec;
  readonly b: Vec;
  readonly long: number;
  /** The share of all the wall that is lost before this piece, and with it. */
  readonly from: number;
  readonly to: number;
}
const gone = (x: number, y: number): number =>
  Math.min(
    Math.hypot(x - 0.85, y - 0.5) / 0.95,
    Math.hypot(x + 0.95, y - 0.95) / 0.75,
    Math.hypot(x + 0.35, y + 1.2) / 0.8,
  );
/** The walls of the sacs around one small airway, in the order they are lost. */
const WALLS: readonly Wall[] = (() => {
  const found = new Map<string, [Vec, Vec]>();
  const met = new Map<string, Vec>();
  const wide = SIDE * Math.sqrt(3);
  for (let r = -6; r <= 6; r++) {
    for (let c = -6; c <= 6; c++) {
      const at: Vec = [wide * (c + (Math.abs(r) % 2) / 2), SIDE * 1.5 * r];
      if (Math.hypot(...at) > PATCH) {
        continue;
      }
      const corner = (i: number): Vec => {
        const a = ((i + 0.5) / 6) * TAU;
        return [at[0] + SIDE * libm.cos(a), at[1] + SIDE * libm.sin(a)];
      };
      for (let i = 0; i < 6; i++) {
        const [a, b] = [corner(i), corner(i + 1)];
        const key = `${Math.round((a[0] + b[0]) * 50)},${Math.round((a[1] + b[1]) * 50)}`;
        const [ra, rb] = [Math.hypot(...a), Math.hypot(...b)];
        if (ra > PIPE + 0.08 && rb > PIPE + 0.08) {
          found.set(key, [a, b]);
        } else if (ra > PIPE + 0.08 || rb > PIPE + 0.08) {
          // A wall that ran into the airway is held to it instead.
          const out = ra > rb ? a : b;
          met.set(`${Math.round(out[0] * 50)},${Math.round(out[1] * 50)}`, out);
        }
      }
    }
  }
  for (const [key, out] of met) {
    const r = Math.hypot(...out);
    found.set(`held${key}`, [out, [(out[0] * PIPE) / r, (out[1] * PIPE) / r]]);
  }
  const all = [...found.values()]
    .map(([a, b]) => ({
      a,
      b,
      long: Math.hypot(a[0] - b[0], a[1] - b[1]),
      order: gone((a[0] + b[0]) / 2, (a[1] + b[1]) / 2),
    }))
    .toSorted((p, q) => p.order - q.order);
  const total = all.reduce((n, w) => n + w.long, 0);
  let sum = 0;
  return all.map(({ a, b, long }) => {
    const from = sum / total;
    sum += long;
    return { a, b, long, from, to: sum / total };
  });
})();
export interface Patch {
  /** How much of the wall is left, of 1. */
  readonly wall: number;
  /** How far the airway is narrowed, 0 to 1. */
  readonly narrowed: number;
}
/** The airway's wall, in and out, and the mucus in it. */
const PIPES = { open: 0.38, narrow: 0.23, mucus: 0.13 } as const;
/** How wide the airway is for air, of what it is when healthy. */
export const openOf = ({ narrowed }: Patch): number => {
  const r = lerp(PIPES.open, PIPES.narrow, narrowed);
  const m = PIPES.mucus * narrowed;
  return (r * r - m * m) / (PIPES.open * PIPES.open);
};
export const patchAt = (step: number): Patch => ({
  narrowed: ramp(step, 0.1, 0.95),
  wall: 1 - ((100 - LEFT[1].n) / 100) * ramp(step, 1.05, 1.95),
});
/** What is left of each wall: one that is going is drawn shorter. */
export const wallsOf = ({ wall }: Patch): (readonly [Vec, Vec])[] =>
  WALLS.flatMap((w) => {
    const left = clamp((w.to - (1 - wall)) / (w.to - w.from));
    return left <= 0.001
      ? []
      : [
          [
            w.a,
            [lerp(w.a[0], w.b[0], left), lerp(w.a[1], w.b[1], left)],
          ] as const,
        ];
  });

// ----- A breath ----------------------------------------------------------------------------------------------

export type Who = keyof typeof LITERS;
export interface Breath {
  /** Liters in the lungs now. */
  readonly now: number;
  /** How open the small airways are, 0 to 1. */
  readonly open: number;
  /** Liters that stay in after a breath out, above what a healthy lung keeps. */
  readonly extra: number;
}
/** One breath in and out, then one while hurrying: 0 out, 1 in, 2 out, 3 in, 4 out. */
export function breathAt(who: Who, step: number): Breath {
  const l = LITERS[who];
  const levels = [
    l.rest,
    l.rest + l.quiet,
    l.rest,
    l.rest + l.more * 0.5 + l.hurried,
    l.rest + l.more,
  ];
  const i = Math.min(3, Math.floor(step));
  const t = ramp(step - i, 0.06, 0.94);
  const out = i % 2 === 1;
  const now = lerp(levels[i]!, levels[i + 1]!, t);
  // Breathing in pulls the small airways open; out, they are held by the walls around them.
  const wide = out ? 1 - t : t;
  return {
    now,
    open: who === "healthy" ? 0.82 + 0.18 * wide : 0.06 + 0.5 * wide,
    extra: l.rest - LITERS.healthy.rest + l.more * ramp(step, 3.1, 3.94),
  };
}

// ----- Colors and words -------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  plea: "#e0455a",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  track: "#d7dce2",
  air: "#dcecf4",
  wall: "#c9605e",
  pipe: "#e39a8d",
  pipeEdge: "#9c4b45",
  mucus: "#b9b04a",
  chest: "#ecc9ac",
  chestEdge: "#b98a68",
  lung: "#e08e8c",
  lungEdge: "#a4504f",
  healthy: "#1c8f86",
  copd: "#b8701d",
  trapped: "#d1483f",
  bead: "#5b9fc4",
  never: "#2f73c4",
  ever: "#9aa3ad",
  missed: "#b8701d",
  told: "#1c8f86",
  quit: "#1c8f86",
  smoking: "#d1483f",
  later: "#2f73c4",
  less: "#1c8f86",
  more: "#d1483f",
  now: "#c22f45",
  soon: "#b8701d",
  see: "#2f73a8",
  ember: "#e0662f",
  smoke: "#9aa3ad",
  wood: "#8b6a45",
  gene: "#8a63b8",
} as const;

const BEHIND = { container: false } as const;
type Side = "left" | "center" | "right";
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.42, "left"),
  word("subtitle", line, [-7.45, 3.37], 0.29, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  color: string = HUE.said,
  size = 0.25,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.38], size, align, color),
  );
const FIRST =
  "Can't get words out, lips blue or gray, suddenly confused, or chest pain? Call the emergency number now.";
const goNow = (): Element =>
  word("goNow", FIRST, [-7.45, -3.31], 0.28, "left", HUE.plea);
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with step `n`. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : ramp(step, n - 0.6, n - 0.1);
/** How plain something is that is there only at step `n`. */
const turn = (step: number, n: number): number =>
  (n === 0 ? 1 : ramp(step, n - 0.6, n - 0.15)) *
  (1 - ramp(step, n + 0.05, n + 0.42));
const bar = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element => facets([box(x0, y0, x1, y1)], fill, { key, ...extra });
const paper = (
  [x0, y0, x1, y1]: Box,
  rim: string = HUE.cardRim,
  width = 0.03,
): Element[] => [
  bar("paper", [x0, y0, x1, y1], HUE.card, BEHIND),
  lines([[...box(x0, y0, x1, y1), [x0, y0]]], width, {
    key: "paperRim",
    stroke: rim,
  }),
];
const rim = (
  key: string,
  loop: readonly Vec[],
  stroke: string,
  width = 0.025,
): Element =>
  path(P.polyline(loop, true), {
    key,
    fill: null,
    stroke,
    width,
    join: "round",
  });
/** A row of bars, each named just above, clear of the one before, and numbered at its end. */
const barRows = (
  rows: readonly {
    readonly key: string;
    readonly name: string;
    readonly n: number;
    readonly hue: string;
    readonly said: string;
  }[],
  [x, y]: Vec,
  per: number,
  apart: number,
  whole?: number,
): Element[] =>
  rows.flatMap((r, i) => {
    const at = y - i * apart;
    return [
      word(`${r.key}Name`, r.name, [x, at + 0.19], 0.27, "left"),
      ...(whole === undefined
        ? []
        : [
            bar(
              `${r.key}Whole`,
              [x, at - 0.24, x + whole * per, at + 0.08],
              HUE.track,
              BEHIND,
            ),
          ]),
      bar(r.key, [x, at - 0.24, x + r.n * per, at + 0.08], r.hue),
      word(
        `${r.key}N`,
        r.said,
        [x + (whole ?? r.n) * per + 0.14, at - 0.17],
        0.27,
        "left",
        r.hue,
      ),
    ];
  });

const curve = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(P.polyline(line), {
    key,
    fill: null,
    stroke,
    width,
    cap: "round",
    join: "round",
    ...extra,
  });
/** A hundred people, in rows of twenty, the first `n` in a color of their own. */
const hundred = (
  [key, rest]: readonly [string, string],
  n: number,
  [hue, other]: readonly [string, string],
  [x, y]: Vec,
): Element[] => {
  const at = (i: number): [number, number, number] => [
    x + (i % 20) * 0.34,
    y - Math.floor(i / 20) * 0.34,
    0.125,
  ];
  const all = Array.from({ length: 100 }, (_, i) => at(i));
  return [
    dots(all.slice(0, n), hue, { key }),
    dots(all.slice(n), other, { key: rest }),
  ];
};

// ----- "sacs" --------------------------------------------------------------------------------------------

const SACS_SAID = [
  "A small airway deep in the lung, cut across, with air sacs around it. Their thin walls hold it open.",
  "Chronic bronchitis: the airway's wall swells and mucus fills it, so the air has a narrower way through.",
  "Emphysema: walls between the sacs are lost. Less surface for oxygen, and less to hold the airway open.",
] as const;
function patch(key: string, at: Vec, p: Patch): Element[] {
  const to = ([x, y]: Vec): Vec => [at[0] + x, at[1] + y];
  const r = lerp(PIPES.open, PIPES.narrow, p.narrowed);
  return [
    group({ key }, [
      facets([oval(at, PATCH + 0.2, PATCH + 0.2, 72)], HUE.air, {
        key: "body",
      }),
      lines(
        wallsOf(p).map((w) => w.map(to)),
        0.055,
        { key: "walls", stroke: HUE.wall },
      ),
      facets([oval(at, PIPE, PIPE, 48)], HUE.pipe, { key: "pipe", ...BEHIND }),
      rim("pipeRim", oval(at, PIPE, PIPE, 48), HUE.pipeEdge, 0.025),
      facets([oval(at, r, r, 40)], HUE.air, { key: "way", ...BEHIND }),
      ...(p.narrowed > 0.05
        ? [
            facets(
              [
                oval(
                  to([0.06, -0.08]),
                  PIPES.mucus * p.narrowed,
                  PIPES.mucus * p.narrowed,
                  28,
                ),
              ],
              HUE.mucus,
              { key: "mucus", ...BEHIND },
            ),
          ]
        : []),
    ]),
  ];
}
function sacs({ step }: CopdBuild): Element[] {
  const now = patchAt(step);
  const whole = patchAt(0);
  const per = 3.4;
  const row = (
    key: string,
    x: number,
    y: number,
    share: number,
    hue: string,
  ) => [
    bar(`${key}Whole`, [x, y - 0.13, x + per, y + 0.13], HUE.track, BEHIND),
    bar(key, [x, y - 0.13, x + per * share, y + 0.13], hue),
  ];
  return [
    word("healthyName", "healthy", [-5.55, 2.72], 0.28, "center", HUE.healthy),
    word("copdName", "with COPD", [-1.15, 2.72], 0.28, "center", HUE.copd),
    ...patch("healthyPatch", [-5.55, 0.62], whole),
    ...patch("copdPatch", [-1.15, 0.62], now),
    group({ key: "wallLeft" }, [
      word(
        "name",
        "wall for oxygen, in the picture",
        [-7.25, -1.62],
        0.25,
        "left",
      ),
      ...row("healthyWall", -7.25, -1.88, 1, HUE.healthy),
      ...row("copdWall", -2.85, -1.88, now.wall, HUE.copd),
      word(
        "copdWallN",
        `${Math.round(100 * now.wall)} of 100`,
        [-2.85, -1.62],
        0.25,
        "left",
        HUE.copd,
      ),
    ]),
    group({ key: "wayLeft" }, [
      word("name", "room for air in the airway", [-7.25, -2.32], 0.25, "left"),
      ...row("healthyWay", -7.25, -2.58, 1, HUE.healthy),
      ...row("copdWay", -2.85, -2.58, openOf(now), HUE.copd),
      word(
        "copdWayN",
        `${Math.round(100 * openOf(now))} of 100`,
        [-2.85, -2.32],
        0.25,
        "left",
        HUE.copd,
      ),
    ]),
    group({ key: "measured" }, [
      word(
        "name",
        "What was measured in real lungs, of 100",
        [1.55, 2.62],
        0.29,
        "left",
      ),
      ...barRows(
        LEFT.map((l, i) => ({
          ...l,
          hue: i < 2 ? HUE.copd : HUE.later,
          said: `${l.n}`,
        })),
        [1.55, 1.88],
        0.048,
        0.81,
        100,
      ),
      ...small(
        "whom",
        [
          "34 people who had lung surgery (Koo 2018). 100 is",
          "smokers with normal lung function. Even in mild",
          "COPD, much is already lost.",
        ],
        [1.55, -1.1],
      ),
      ...small(
        "both",
        [
          "Many people have both. Chronic bronchitis is",
          "a cough with mucus for months, two years",
          "running (Merck Manual).",
        ],
        [1.55, -2.23],
        "left",
        HUE.copd,
      ),
    ]),
    ...titles("COPD: two things at once", SACS_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "breath" ------------------------------------------------------------------------------------------

const BREATH_SAID = [
  "Two chests after a quiet breath out. With COPD, more air is still in the lungs than should be.",
  "Breathing in pulls the small airways open, so air gets in, even with COPD.",
  "Breathing out is the hard part: with the walls around them lost, small airways fall shut and trap air.",
  "Hurrying, each breath is deeper and quicker. With COPD it starts from a chest that is already too full.",
  "The next breath comes before the last one is out, so still more stays in, and breathing gets harder.",
] as const;
const AREA = areaOf(LUNG) * 2;
export function areaOf(l: readonly Vec[]): number {
  return (
    Math.abs(
      l.reduce((n, [x, y], i) => {
        const [u, v] = l[(i + 1) % l.length]!;
        return n + x * v - u * y;
      }, 0),
    ) / 2
  );
}
/** How large a lung is drawn for its liters: as area, to one scale for both. */
const SQUARE = 0.44;
export const sizeFor = (liters: number): number =>
  Math.sqrt((liters * SQUARE) / (AREA / 2));
const TOP = 1.95;
const COLUMN = { y: -1.15, per: 0.395, wide: 0.42 } as const;
const CHEST: readonly Vec[] = [
  [0.5, 3.15],
  [0.62, 2.78],
  [1.5, 2.6],
  [2.35, 1.95],
  [2.78, 0.7],
  [2.98, -0.8],
  [3.02, -2.3],
  [2.9, -3.0],
];
function chestOf(who: Who, x: number, step: number): Element[] {
  const l = LITERS[who];
  const b = breathAt(who, step);
  const k = sizeFor(b.now);
  const hue = HUE[who];
  const to = ([u, v]: Vec): Vec => [x + u * k, TOP - (2.32 - v) * k];
  const half = through(CHEST, 5).map(to);
  const wall = [
    ...half,
    ...through(CHEST, 5)
      .toReversed()
      .map(([u, v]): Vec => to([-u, v])),
  ];
  const lung = (d: 1 | -1): Vec[] => LUNG.map(([u, v]): Vec => to([d * u, v]));
  const at = (liters: number): number => COLUMN.y + liters * COLUMN.per;
  const c = x + 2.0;
  const usual = LITERS.healthy.rest;
  // A small airway, its walls as far apart as it is open, and the sac it ends in.
  const [ax, ay] = [x + 4.5, 0.75];
  const gap = 0.05 + 0.25 * b.open;
  const side = (d: 1 | -1): Vec[] =>
    through(
      [
        [ax + d * 0.34, ay + 1.0],
        [ax + d * lerp(gap, 0.32, 0.5), ay + 0.5],
        [ax + d * gap, ay],
        [ax + d * lerp(gap, 0.32, 0.5), ay - 0.45],
        [ax + d * 0.3, ay - 0.78],
      ],
      6,
    );
  const sac = 0.52 + 0.1 * ((b.now - l.rest) / l.hurried);
  const many = Math.round(b.now * 3);
  return [
    group({ key: `${who}Chest` }, [
      facets([wall], HUE.chest, { key: "body" }),
      rim("chestRim", wall, HUE.chestEdge, 0.025),
      facets([lung(1), lung(-1)], HUE.lung, { key: "lungs", ...BEHIND }),
      rim("lungRim", lung(1), HUE.lungEdge, 0.022),
      rim("lungRimToo", lung(-1), HUE.lungEdge, 0.022),
      word(
        "name",
        who === "healthy" ? "healthy" : "with COPD",
        [x, 2.66],
        0.28,
        "center",
        hue,
      ),
    ]),
    group({ key: `${who}Liters` }, [
      bar("full", [c, at(0), c + COLUMN.wide, at(l.full)], HUE.track, BEHIND),
      bar("inNow", [c, at(0), c + COLUMN.wide, at(b.now)], hue),
      ...(b.extra > 0.02
        ? [
            bar(
              "extra",
              [c, at(usual), c + COLUMN.wide, at(usual + b.extra)],
              HUE.trapped,
            ),
          ]
        : []),
      word(
        "fullN",
        `${l.full.toFixed(1)} full`,
        [c + 0.52, at(l.full) - 0.18],
        0.25,
        "left",
      ),
      word(
        "nowN",
        `${b.now.toFixed(1)} now`,
        [c + 0.52, at(b.now) - 0.3],
        0.27,
        "left",
        hue,
      ),
      word(
        "extraN",
        `extra air that stays in: ${b.extra.toFixed(1)} liters`,
        [x + 0.45, -1.55],
        0.27,
        "center",
        b.extra > 0.5 ? HUE.trapped : hue,
      ),
    ]),
    group({ key: `${who}Airway` }, [
      facets([oval([ax, ay - 1.18], sac, sac * 0.86, 36)], HUE.air, {
        key: "sac",
      }),
      rim(
        "sacRim",
        oval([ax, ay - 1.18], sac, sac * 0.86, 36),
        HUE.wall,
        0.045,
      ),
      facets([[...side(1), ...side(-1).toReversed()]], HUE.air, {
        key: "way",
        ...BEHIND,
      }),
      curve("wallOne", side(1), HUE.pipe, 0.1),
      curve("wallTwo", side(-1), HUE.pipe, 0.1),
      dots(
        Array.from({ length: many }, (_, i): [number, number, number] => {
          const r = Math.sqrt(hashed(i, 3)) * (sac - 0.14);
          const a = hashed(i, 7) * TAU;
          return [
            ax + r * libm.cos(a),
            ay - 1.18 + 0.86 * r * libm.sin(a),
            0.04,
          ];
        }),
        HUE.bead,
        { key: "air", ...BEHIND },
      ),
      word("name", "a small airway", [ax, -1.55], 0.25, "center"),
    ]),
  ];
}
function breath({ step }: CopdBuild): Element[] {
  return [
    ...chestOf("healthy", -5.55, step),
    ...chestOf("copd", 2.05, step),
    ...small(
      "note",
      [
        "Liters of air, and the lungs' sizes, to one scale. With COPD: averages of 30 people; healthy: what is expected at their age",
        "and size (Niérat 2017). Hurrying: 105 people with COPD (O'Donnell 2001), and 21 without (Ofir 2008). How deep a breath is, is",
        "an example. Over the years, trapped air can make the chest round: a barrel chest (Merck Manual).",
      ],
      [-7.45, -2.08],
      "left",
      HUE.said,
      0.24,
    ),
    ...titles("Why breathing out is the hard part", BREATH_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "who" -----------------------------------------------------------------------------------------------

/** A small picture for each thing that can bring it on, about one unit wide. */
const ICONS: Readonly<Record<string, (c: Vec) => Element[]>> = {
  tobacco: ([x, y]) => [
    bar(
      "tobaccoStick",
      [x - 0.4, y - 0.16, x + 0.2, y - 0.02],
      "#e9e2d2",
      BEHIND,
    ),
    bar(
      "tobaccoEnd",
      [x + 0.2, y - 0.16, x + 0.34, y - 0.02],
      HUE.ember,
      BEHIND,
    ),
    curve(
      "tobaccoSmoke",
      through(
        [
          [x + 0.3, y + 0.05],
          [x + 0.2, y + 0.16],
          [x + 0.34, y + 0.26],
          [x + 0.24, y + 0.38],
        ],
        6,
      ),
      HUE.smoke,
      0.05,
    ),
  ],
  fire: ([x, y]) => [
    facets(
      [
        through(
          [
            [x - 0.18, y - 0.16],
            [x - 0.12, y + 0.06],
            [x, y + 0.2],
            [x + 0.12, y + 0.04],
            [x + 0.18, y - 0.16],
          ],
          5,
          true,
        ),
      ],
      HUE.ember,
      { key: "fireFlame", ...BEHIND },
    ),
    lines(
      [
        [
          [x - 0.34, y - 0.28],
          [x + 0.34, y - 0.14],
        ],
        [
          [x - 0.34, y - 0.14],
          [x + 0.34, y - 0.28],
        ],
      ],
      0.08,
      { key: "fireWood", stroke: HUE.wood },
    ),
    curve(
      "firePot",
      [
        [x - 0.34, y + 0.38],
        [x - 0.3, y + 0.24],
        [x + 0.3, y + 0.24],
        [x + 0.34, y + 0.38],
      ],
      "#6f7f8a",
      0.06,
    ),
  ],
  dust: ([x, y]) => [
    dots(
      Array.from({ length: 22 }, (_, i): [number, number, number] => [
        x + 0.8 * (hashed(i, 11) - 0.5),
        y + 0.05 + 0.6 * (hashed(i, 5) - 0.5),
        0.025 + 0.03 * hashed(i, 9),
      ]),
      HUE.wood,
      { key: "dustGrains", ...BEHIND },
    ),
  ],
  haze: ([x, y]) => [
    facets(
      [
        box(x - 0.34, y - 0.28, x - 0.1, y + 0.12),
        box(x - 0.04, y - 0.28, x + 0.14, y + 0.3),
        box(x + 0.2, y - 0.28, x + 0.38, y),
      ],
      "#6f7f8a",
      { key: "hazeCity", ...BEHIND },
    ),
    lines(
      [
        [
          [x - 0.45, y + 0.02],
          [x + 0.45, y + 0.02],
        ],
        [
          [x - 0.38, y + 0.2],
          [x + 0.42, y + 0.2],
        ],
      ],
      0.06,
      { key: "hazeAir", stroke: HUE.smoke },
    ),
  ],
  child: ([x, y]) => [
    facets(
      [-1, 1].map((d) =>
        LUNG.map(([u, v]): Vec => [x + d * u * 0.13, y + 0.02 + v * 0.13]),
      ),
      HUE.lung,
      { key: "childLungs", ...BEHIND },
    ),
  ],
  gene: ([x, y]) => [
    ...[0, 1].map((j) =>
      curve(
        `geneStrand${j}`,
        Array.from({ length: 21 }, (_, i): Vec => [
          x - 0.42 + i * 0.042,
          y + 0.04 + 0.17 * libm.sin(i * 0.47 + j * Math.PI),
        ]),
        HUE.gene,
        0.055,
      ),
    ),
  ],
};
const CAUSES = [
  { key: "tobacco", name: "Tobacco smoke", says: "the most common cause" },
  {
    key: "fire",
    name: "Smoke from cooking and heating fires",
    says: "a main cause where homes burn wood, dung or coal",
  },
  {
    key: "dust",
    name: "Dust and fumes at work",
    says: "years of breathing them in",
  },
  {
    key: "haze",
    name: "Polluted air",
    says: "outdoors, and other people's smoke",
  },
  {
    key: "child",
    name: "Lungs that grew less",
    says: "born early, asthma, or bad chest infections as a child",
  },
  {
    key: "gene",
    name: "Alpha-1 antitrypsin deficiency",
    says: "inherited, and rare; a blood test finds it",
  },
] as const;
const WHO_SAID = [
  "Smoking is the most common cause, and not the only one. Nearly a quarter here never smoked.",
  "Most people who smoke don't get it. Some lungs are harmed more easily, and no one chooses theirs.",
] as const;
function who({ step }: CopdBuild): Element[] {
  return [
    ...part(
      "people",
      [
        word(
          "name",
          "Of 100 people with moderate or worse COPD",
          [-7.45, 2.6],
          0.29,
          "left",
        ),
        ...hundred(
          ["neverSmoked", "smoked"],
          NEVER,
          [HUE.never, HUE.ever],
          [-7.25, 2.05],
        ),
        word(
          "neverName",
          `${NEVER} never smoked`,
          [-7.45, -0.02],
          0.3,
          "left",
          HUE.never,
        ),
        ...small(
          "whom",
          [
            "People tested in 14 countries (Lamprecht 2011).",
            "A review of other studies put it at 25 to 45 of",
            "100 (Salvi 2009).",
          ],
          [-7.45, -0.45],
          "left",
          HUE.said,
          0.26,
        ),
        ...small(
          "blame",
          [
            "It is an illness, and not a punishment. Whoever has",
            "it deserves the same care, whatever brought it on.",
          ],
          [-7.45, -1.85],
          "left",
          HUE.healthy,
          0.26,
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "smokers",
      [
        word("name", "Of 100 people who smoke", [-7.45, 2.6], 0.29, "left"),
        ...hundred(
          ["getIt", "spared"],
          OF_SMOKERS,
          [HUE.copd, HUE.ever],
          [-7.25, 2.05],
        ),
        word(
          "getName",
          `about ${OF_SMOKERS} get COPD`,
          [-7.45, -0.02],
          0.3,
          "left",
          HUE.copd,
        ),
        ...small(
          "whom",
          [
            "By the Merck Manual. That makes no one safe: smoking",
            "harms the heart and much else too.",
          ],
          [-7.45, -0.45],
          "left",
          HUE.said,
          0.26,
        ),
        ...small(
          "shield",
          [
            "Alpha-1 antitrypsin is a protein that shields the air",
            "sacs. About 1 in 1,500 to 3,500 people of European",
            "descent lack it (MedlinePlus), and can get emphysema",
            "by early middle age, even if they never smoked.",
          ],
          [-7.45, -1.45],
          "left",
          HUE.gene,
          0.26,
        ),
      ],
      turn(step, 1),
    ),
    group({ key: "causes" }, [
      word(
        "name",
        "What can bring it on, often several together",
        [0.3, 2.6],
        0.29,
        "left",
      ),
      ...CAUSES.flatMap((c, i) => {
        const y = 1.95 - i * 0.8;
        return [
          ...ICONS[c.key]!([0.8, y - 0.08]),
          word(
            `${c.key}Name`,
            c.name,
            [1.5, y],
            0.28,
            "left",
            i === 5 ? HUE.gene : HUE.copd,
          ),
          word(`${c.key}Says`, c.says, [1.5, y - 0.34], 0.25, "left"),
        ];
      }),
    ]),
    ...titles("Who gets COPD", WHO_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "found" -----------------------------------------------------------------------------------------------

const FOUND_SAID = [
  "Most people who have it have never been told. Being short of breath is easily put down to age.",
  "Both cause coughing, wheezing and short breath, and some people have both. A test helps tell them apart.",
] as const;
const APART = [
  [
    "when it starts",
    "mostly from midlife on",
    "often in childhood, at any age",
  ],
  ["how it goes", "builds up over years", "comes and goes"],
  [
    "what is narrowed",
    "small airways, and walls are lost",
    "airways, in a lung that is whole",
  ],
  [
    "after an inhaler",
    "better, and still narrowed",
    "in most people, open again",
  ],
  [
    "between times",
    "some breathlessness stays",
    "often none, when well treated",
  ],
] as const;
function found({ step }: CopdBuild): Element[] {
  const cols = [-7.15, -4.1, 1.9] as const;
  return [
    ...part(
      "missed",
      [
        word(
          "name",
          "Of 100 people whose test showed it",
          [-7.45, 2.6],
          0.29,
          "left",
        ),
        ...hundred(
          ["unaware", "told"],
          MISSED,
          [HUE.missed, HUE.told],
          [-7.25, 2.05],
        ),
        word(
          "unawareName",
          `${MISSED} had never been told`,
          [-7.45, -0.02],
          0.3,
          "left",
          HUE.missed,
        ),
        word(
          "toldName",
          `${100 - MISSED} had`,
          [-3.1, -0.02],
          0.3,
          "left",
          HUE.told,
        ),
        ...small(
          "whom",
          [
            "30,874 people aged 40 and over were tested in 27",
            "countries (Lamprecht 2015). Only 26 of 100 had",
            "ever had a breathing test before.",
          ],
          [-7.45, -0.5],
          "left",
          HUE.said,
          0.26,
        ),
        word("testName", "How it is found", [0.4, 2.6], 0.3, "left", HUE.told),
        ...small(
          "test",
          [
            "Spirometry: one hard, long breath out into a tube.",
            "How much comes out in the first second, of all that",
            "comes out, shows whether the airways are narrowed.",
            "Spirometry is drawn in full in its own drawing.",
          ],
          [0.4, 2.17],
          "left",
          HUE.said,
          0.26,
        ),
        word(
          "wrongName",
          "It is missed the other way, too",
          [0.4, 0.4],
          0.3,
          "left",
          HUE.missed,
        ),
        ...small(
          "wrong",
          [
            "Of people told they had COPD, 30 to 60 of 100 turned",
            "out not to, in several studies (Diab 2018). So the",
            "test matters both ways.",
          ],
          [0.4, -0.03],
          "left",
          HUE.said,
          0.26,
        ),
        word(
          "worthName",
          "Why finding it matters",
          [0.4, -1.35],
          0.3,
          "left",
          HUE.told,
        ),
        ...small(
          "worth",
          [
            "It can be slowed, and much of what it does can be",
            "eased, at any stage.",
          ],
          [0.4, -1.78],
          "left",
          HUE.said,
          0.26,
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "asthmaBeside",
      [
        bar(
          "ownColumn",
          [cols[1] - 0.25, -2.1, cols[2] - 0.45, 2.95],
          HUE.card,
          BEHIND,
        ),
        bar(
          "otherColumn",
          [cols[2] - 0.25, -2.1, 7.45, 2.95],
          HUE.card,
          BEHIND,
        ),
        word("copdHead", "COPD", [cols[1], 2.5], 0.32, "left", HUE.copd),
        word("asthmaHead", "Asthma", [cols[2], 2.5], 0.32, "left", HUE.later),
        ...APART.flatMap(([what, own, other], i) => {
          const y = 1.75 - i * 0.84;
          return [
            word(`what${i}`, what, [cols[0], y], 0.27, "left"),
            word(`own${i}`, own, [cols[1], y], 0.28, "left", INK),
            word(`other${i}`, other, [cols[2], y], 0.28, "left", INK),
          ];
        }),
        ...small(
          "whom",
          [
            "By the World Health Organization, the NHS and the Merck Manual. Asthma has a drawing of its own, of an airway's wall.",
          ],
          [-7.45, -2.6],
        ),
      ],
      turn(step, 1),
    ),
    ...titles(
      saidAt(step) === 1
        ? "COPD beside asthma"
        : "How it is found, and how often it is missed",
      FOUND_SAID[saidAt(step)]!,
    ),
    goNow(),
  ];
}

// ----- "quitting" ---------------------------------------------------------------------------------------------

/** The sketch: what is left of the breath of one second at each age, in someone who never smoked. */
const usualAt = (age: number): number => {
  const u = (age - 25) / 50;
  return 100 - 12 * u - 13 * u * u;
};
/** And in someone easily harmed, who smokes. */
const harmedAt = (age: number): number => {
  const u = (age - 25) / 50;
  return usualAt(age) - 66 * u * u;
};
/** What is lost stays lost, and from the day of stopping it falls as it does in those who never smoked. */
export const sketchAt = (age: number, stops: number): number =>
  age <= stops
    ? harmedAt(age)
    : harmedAt(stops) + usualAt(age) - usualAt(stops);
export const STOPS = [45, 60] as const;
const QUIT_SAID = [
  "Breath falls a little with age in everyone. In most people who never smoke, it never matters.",
  "In someone whose lungs are easily harmed, smoking makes it fall faster, and what is lost stays lost.",
  "Stopping, at any age, slows the fall to what it is in those who never smoked. It is never too late.",
] as const;
function quitting({ step }: CopdBuild): Element[] {
  const [x0, x1, y0, y1] = [-6.9, -1.15, -1.42, 2.1];
  const on = (age: number, v: number): Vec => [
    lerp(x0, x1, (age - 25) / 50),
    lerp(y0, y1, v / 100),
  ];
  const line = (from: number, f: (a: number) => number): Vec[] =>
    Array.from({ length: 41 }, (_, i): Vec => {
      const a = lerp(from, 75, i / 40);
      return on(a, f(a));
    });
  const [s1, s2] = [comes(step, 1), comes(step, 2)];
  const [lx, ly, lw, lh] = [1.35, 2.1, 5.2, 2.0];
  const fell = (rate: number): Vec[] => [
    [lx, ly],
    [lx + lw, ly - (lh * rate * FALLS.years) / 800],
  ];
  return [
    group({ key: "sketch" }, [
      word(
        "name",
        "A sketch of a classic curve, from 1977",
        [-7.45, 2.6],
        0.29,
        "left",
      ),
      lines(
        [
          [
            [x0, y1 + 0.1],
            [x0, y0],
            [x1, y0],
          ],
        ],
        0.025,
        { key: "axis", stroke: HUE.said },
      ),
      ...[25, 50, 75].map((a) =>
        word(
          `age${a}`,
          a === 25 ? "age 25" : `${a}`,
          [on(a, 0)[0], y0 - 0.33],
          0.25,
          "center",
        ),
      ),
      word(
        "breathName",
        "how much air comes out in one second",
        [x0 + 0.12, y0 + 0.12],
        0.24,
        "left",
      ),
      curve("usualLine", line(25, usualAt), HUE.healthy, 0.07),
      word(
        "usualName",
        "never smoked",
        [x1 - 1.2, on(60, usualAt(60))[1] + 0.3],
        0.26,
        "center",
        HUE.healthy,
      ),
      ...(s1 > 0.02
        ? [
            group({ key: "goesOn", opacity: s1 }, [
              curve("line", line(25, harmedAt), HUE.smoking, 0.07),
              word(
                "name",
                "goes on smoking",
                [x1 - 2.0, on(75, 21)[1] + 0.02],
                0.26,
                "right",
                HUE.smoking,
              ),
            ]),
          ]
        : []),
      ...(s2 > 0.02
        ? STOPS.map((stop) =>
            group({ key: `stops${stop}`, opacity: s2 }, [
              curve(
                "line",
                line(stop, (a) => sketchAt(a, stop)),
                HUE.later,
                0.06,
              ),
              dots([[...on(stop, harmedAt(stop)), 0.1]], HUE.later, {
                key: "here",
              }),
              word(
                "name",
                `stops at ${stop}`,
                [x1 + 0.08, on(75, sketchAt(75, stop))[1] - 0.06],
                0.26,
                "left",
                HUE.later,
              ),
            ]),
          )
        : []),
    ]),
    ...small(
      "about",
      [
        "After Charles Fletcher and Richard Peto, of London working",
        "men: its shape, and not its numbers. Stopping is hard, and",
        "several kinds of help at once work best (Merck Manual).",
      ],
      [-7.45, -2.18],
    ),
    group({ key: "trial" }, [
      word(
        "name",
        "Measured since, in men, over 11 years",
        [0.5, 2.6],
        0.29,
        "left",
      ),
      lines(
        [
          [
            [lx, ly + 0.05],
            [lx, ly - lh],
            [lx + lw, ly - lh],
          ],
        ],
        0.025,
        { key: "axis", stroke: HUE.said },
      ),
      curve("quitLine", fell(FALLS.quit), HUE.quit, 0.07),
      curve("smokingLine", fell(FALLS.smoking), HUE.smoking, 0.07),
      word(
        "quitName",
        `stopped: lost ${Math.round((FALLS.quit * FALLS.years) / 10) * 10} milliliters`,
        [lx + lw, ly + 0.02],
        0.26,
        "right",
        HUE.quit,
      ),
      word(
        "smokingName",
        `went on: ${Math.round((FALLS.smoking * FALLS.years) / 10) * 10}`,
        [lx + 1.75, ly - 1.45],
        0.26,
        "left",
        HUE.smoking,
      ),
      word(
        "lowName",
        "Of 100, with badly reduced breath by then",
        [0.5, -0.3],
        0.28,
        "left",
      ),
      ...barRows(
        LOW.map((l, i) => ({
          ...l,
          hue: i === 0 ? HUE.quit : HUE.smoking,
          said: `${l.n}`,
        })),
        [0.5, -1.02],
        0.06,
        0.86,
        100,
      ),
      ...small(
        "whom",
        [
          "Women and men in the US and Canada, all with early",
          "narrowing (the Lung Health Study, Anthonisen 2002).",
        ],
        [0.5, -2.45],
      ),
    ]),
    ...titles("What stopping smoking does", QUIT_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "helps" -------------------------------------------------------------------------------------------------

const HELPS_SAID = [
  "What each did for 100 people. They were counted in different people and ways, so don't rank them.",
  "The same, with what each can do wrong beside it, at the same size.",
  "Rehabilitation is exercise with a team that knows lungs. It does more for daily life than most people expect.",
  "Extra oxygen helps people whose blood is very low in it. For those a little low, a large trial found no gain.",
] as const;
const HELPS_PER = 0.062;
function helps({ step }: CopdBuild): Element[] {
  const first = 1 - ramp(step, 1.05, 1.42);
  const [gx, hx] = [0.95, 4.5];
  const harm = comes(step, 1) * first;
  const [dx, dper] = [-7.45, 0.72];
  return [
    ...part(
      "gains",
      [
        word("gainName", "of 100 people", [gx, 2.7], 0.26, "left", HUE.less),
        ...HELPS.flatMap((h, i) => {
          const y = 2.24 - i * 1.04;
          return [
            word(`${h.key}Name`, h.name, [-7.45, y], 0.28, "left"),
            word(
              `${h.key}What`,
              h.what,
              [-7.45, y - 0.28],
              0.24,
              "left",
              HUE.less,
            ),
            bar(
              h.key,
              [gx, y - 0.24, gx + h.gain * HELPS_PER, y + 0.12],
              HUE.less,
            ),
            word(
              `${h.key}N`,
              `${h.gain}`,
              [gx + h.gain * HELPS_PER + 0.12, y - 0.16],
              0.27,
              "left",
              HUE.less,
            ),
          ];
        }),
      ],
      first,
    ),
    ...part(
      "harms",
      [
        word("harmName", "and the harm", [hx, 2.7], 0.26, "left", HUE.more),
        ...HELPS.flatMap((h, i) => {
          const y = 2.24 - i * 1.04;
          return [
            word(
              `${h.key}Harm`,
              `${h.harm === undefined ? "" : `${h.harm} `}${h.said}`,
              [-7.45, y - 0.53],
              0.24,
              "left",
              HUE.more,
            ),
            ...(h.harm === undefined
              ? [
                  word(
                    `${h.key}HarmN`,
                    "not counted",
                    [hx, y - 0.16],
                    0.25,
                    "left",
                  ),
                ]
              : [
                  bar(
                    `${h.key}More`,
                    [hx, y - 0.24, hx + h.harm * HELPS_PER, y + 0.12],
                    HUE.more,
                  ),
                  word(
                    `${h.key}HarmN`,
                    `${h.harm}`,
                    [hx + h.harm * HELPS_PER + 0.12, y - 0.16],
                    0.27,
                    "left",
                    HUE.more,
                  ),
                ]),
          ];
        }),
      ],
      harm,
    ),
    ...part(
      "rehabilitation",
      [
        word(
          "name",
          "How much better daily life with it is, in points of 100",
          [-7.45, 2.55],
          0.29,
          "left",
        ),
        ...barRows(
          DAILY.map((d, i) => ({
            ...d,
            hue: i === 0 ? HUE.less : HUE.later,
            said: d.n.toFixed(1),
          })),
          [dx, 1.7],
          dper,
          1.0,
        ),
        lines(
          [
            [
              [dx + MATTERS * dper, 1.76],
              [dx + MATTERS * dper, 1.34],
            ],
            [
              [dx + MATTERS * dper, 0.76],
              [dx + MATTERS * dper, 0.34],
            ],
          ],
          0.05,
          { key: "matters", stroke: HUE.said },
        ),
        word(
          "mattersName",
          "4 is the least that matters to people",
          [dx + 0.1, 0.0],
          0.25,
          "left",
        ),
        ...small(
          "whom",
          [
            "65 trials of 3,822 people, compared with usual care, and 22",
            "trials of 23,309 with a placebo. What an inhaler does comes on",
            "top of this, and not instead.",
          ],
          [-7.45, -0.5],
        ),
        word(
          "walkName",
          "What else it did",
          [0.6, 2.55],
          0.3,
          "left",
          HUE.less,
        ),
        ...small(
          "walk",
          [
            "People walked 44 meters (144 feet) farther in 6 minutes,",
            "and were less short of breath and less tired.",
            "After a flare-up, fewer had to go back into the hospital:",
            "the odds were about half (Weber 2026, 1,229 people).",
          ],
          [0.6, 2.13],
        ),
        word(
          "lungsName",
          "What it doesn't do",
          [0.6, 0.35],
          0.3,
          "left",
          HUE.copd,
        ),
        ...small(
          "lungs",
          [
            "It doesn't mend the lungs. It makes muscles, and",
            "confidence, do more with the breath there is, and it",
            "fades if the exercise stops (Merck Manual).",
          ],
          [0.6, -0.07],
        ),
        word(
          "harmsName",
          "What can go wrong",
          [0.6, -1.4],
          0.3,
          "left",
          HUE.more,
        ),
        ...small(
          "harms",
          ["The reviews that could be read give no count of harms."],
          [0.6, -1.82],
        ),
      ],
      turn(step, 2),
    ),
    ...part(
      "richerAir",
      [
        word(
          "name",
          "Very low oxygen in the blood",
          [-7.45, 2.5],
          0.32,
          "left",
          HUE.less,
        ),
        ...small(
          "low",
          [
            "With oxygen for most of the day, people lived longer than",
            "with it at night only, or with none: two trials of 203 and",
            "87 people who were very ill (1980 and 1981).",
          ],
          [-7.45, 2.05],
          "left",
          HUE.said,
          0.27,
        ),
        word(
          "littleName",
          "A little low, or low only when moving",
          [-7.45, 0.45],
          0.32,
          "left",
          HUE.copd,
        ),
        ...small(
          "little",
          [
            "In 738 people it made no difference to how long they",
            "lived, how often they were in the hospital, how far they",
            "walked, or how well they felt (the Long-Term Oxygen",
            "Treatment Trial, 2016).",
          ],
          [-7.45, 0.0],
          "left",
          HUE.said,
          0.27,
        ),
        word(
          "harmsName",
          "What oxygen at home can do wrong",
          [0.6, 2.5],
          0.32,
          "left",
          HUE.more,
        ),
        ...barRows(
          [
            {
              key: "trips",
              name: "trips over the equipment",
              n: 23,
              hue: HUE.more,
              said: "23",
            },
            {
              key: "burns",
              name: "fires and burns",
              n: 6,
              hue: HUE.more,
              said: "6",
            },
          ],
          [0.6, 1.65],
          0.14,
          0.95,
        ),
        ...small(
          "counted",
          [
            "Among the 368 who had it, over 1 to 6 years (2016).",
            "Oxygen feeds fire, so no flame or cigarette near it.",
          ],
          [0.6, 0.0],
          "left",
          HUE.said,
          0.27,
        ),
        ...small(
          "air",
          [
            "Being short of breath and being low in oxygen are",
            "different things. A test tells which it is.",
          ],
          [0.6, -1.15],
          "left",
          HUE.less,
          0.27,
        ),
      ],
      ramp(step, 2.4, 2.85),
    ),
    ...small(
      "note",
      [
        "Averages of trials, and not anyone's own odds. What to try is up to each person, with whoever takes care of them.",
      ],
      [-7.45, -2.86],
    ),
    ...titles(
      "What helps, and what each can do wrong",
      HELPS_SAID[saidAt(step)]!,
    ),
    goNow(),
  ];
}

// ----- "flare" -------------------------------------------------------------------------------------------------

const FLARE_SAID = [
  "A flare-up: for days or weeks, more short of breath, more coughing, and more mucus, often yellow or green.",
  "Most of it passes in a week or two, and for some it takes much longer. Treating it early matters.",
] as const;
/** Of 100 flare-ups, how many had the breath back to what it was by then (Seemungal 2000). */
export const BACK = [
  { key: "week5", name: "in 5 weeks", n: 75 },
  { key: "week13", name: "in 13 weeks", n: 93 },
] as const;
function flare({ step }: CopdBuild): Element[] {
  const swell = 0.35 + 0.65 * ramp(step, 0, 0.3) * (1 - ramp(step, 0.4, 0.95));
  const pipes = [
    { key: "usualWay", x: -6.3, name: "on a usual day", n: 0.35 },
    {
      key: "flareWay",
      x: -3.3,
      name: step > 0.6 ? "afterward" : "in a flare-up",
      n: step > 0.6 ? swell : 1,
    },
  ];
  return [
    group({ key: "narrower" }, [
      word("name", "A small airway with COPD", [-7.45, 2.55], 0.29, "left"),
      ...pipes.flatMap(({ key, x, name, n }) => {
        const at: Vec = [x, 1.05];
        const r = lerp(0.72, 0.42, n);
        return [
          facets([oval(at, 1.02, 1.02, 56)], HUE.pipe, { key }),
          rim(`${key}Rim`, oval(at, 1.02, 1.02, 56), HUE.pipeEdge, 0.03),
          facets([oval(at, r, r, 44)], HUE.air, {
            key: `${key}Air`,
            ...BEHIND,
          }),
          facets(
            [
              oval(
                [x + 0.06, 1.05 - r * 0.38],
                r * 0.66 * n + 0.05,
                r * 0.5 * n + 0.04,
                32,
              ),
            ],
            HUE.mucus,
            { key: `${key}Mucus`, ...BEHIND },
          ),
          word(`${key}Name`, name, [x, -0.35], 0.27, "center"),
        ];
      }),
      ...small(
        "sets",
        [
          "What sets one off: most often a cold, flu or another",
          "chest infection, and also smoke, polluted air, or very",
          "cold or hot weather (NHS). In one group, 64 of 100",
          "followed a cold (Seemungal 2001, 83 people).",
        ],
        [-7.45, -0.95],
        "left",
        HUE.said,
        0.26,
      ),
    ]),
    ...part(
      "lasts",
      [
        word(
          "backName",
          "Of 100 flare-ups, breath back to what it was",
          [0.4, 2.55],
          0.29,
          "left",
        ),
        ...barRows(
          BACK.map((b) => ({ ...b, hue: HUE.healthy, said: `${b.n}` })),
          [0.4, 1.7],
          0.056,
          0.95,
          100,
        ),
        ...small(
          "whom",
          [
            "504 flare-ups in 101 people with moderate to severe COPD",
            "(Seemungal 2000). For half, they felt as usual in a week.",
          ],
          [0.4, 0.15],
        ),
        word(
          "earlyName",
          "What is done",
          [0.4, -0.8],
          0.3,
          "left",
          HUE.healthy,
        ),
        ...small(
          "early",
          [
            "More of the inhaler that opens the airways, and sometimes",
            "a short course of steroids or antibiotics. Some people keep",
            "these at home, agreed with whoever treats them (NHS).",
          ],
          [0.4, -1.22],
        ),
      ],
      1,
    ),
    ...titles("What a flare-up is", FLARE_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "help" ----------------------------------------------------------------------------------------------------

const TIERS = [
  {
    key: "rightAway",
    name: "1  Call the emergency number now",
    hue: HUE.now,
    says: [
      "Gasping, choking, or too short of breath to get words out",
      "Lips, nails or skin turning pale, blue or gray (on brown or black skin, look at the palms)",
      "Suddenly confused, or hard to keep awake",
      "A tight or heavy chest, pain that spreads to the arms, neck or jaw, or a very fast heartbeat",
    ],
  },
  {
    key: "sameDay",
    name: "2  Medical help today",
    hue: HUE.soon,
    says: [
      "More short of breath than usual, or the usual treatment isn't helping as it does",
      "A fever, or mucus that is thicker, has changed color, or has blood in it",
      "Pain or swelling in one leg, or a heart that skips or flutters",
    ],
  },
  {
    key: "doctor",
    name: "3  A doctor",
    hue: HUE.see,
    says: [
      "Out of breath doing things that used to be easy, whether or not you ever smoked",
      "A cough for 3 weeks or more, or chest infections that keep coming back",
    ],
  },
] as const;
const TIER_Y = [
  [0.94, 2.92],
  [-0.8, 0.84],
  [-2.18, -0.9],
] as const;
function help({ step }: CopdBuild): Element[] {
  return [
    ...TIERS.map((t, i) => {
      const [y0, y1] = TIER_Y[i]!;
      const on = clamp(1 - Math.abs(step - i));
      return group({ key: t.key }, [
        ...paper(
          [-7.45, y0, 7.45, y1],
          mix(HUE.cardRim, t.hue, on),
          lerp(0.03, 0.08, on),
        ),
        bar("stripe", [-7.45, y0, -7.2, y1], t.hue, BEHIND),
        word("name", t.name, [-6.95, y1 - 0.4], 0.32, "left", t.hue),
        ...t.says.map((s, j) =>
          word(`says${j}`, s, [-6.55, y1 - 0.79 - j * 0.35], 0.27, "left", INK),
        ),
      ]);
    }),
    ...small(
      "note",
      [
        "By the lists of the NHS, the National Heart, Lung, and Blood Institute and the Cleveland Clinic, the more urgent level where they differ.",
      ],
      [-7.45, -2.6],
      "left",
      HUE.said,
      0.24,
    ),
    ...titles(
      "When to get help with COPD",
      "The most urgent first. Don't drive yourself, and never feel you are bothering anyone.",
    ),
    goNow(),
  ];
}

// ----- "goes" ------------------------------------------------------------------------------------------------------

const GOES_SAID = [
  "It can't be cured, and it can be slowed. How it goes differs widely from one person to the next.",
  "There is more than one way to it, and more than one way through it. Falling fast isn't the rule.",
] as const;
function goes({ step }: CopdBuild): Element[] {
  const [x0, x1, y1, y0] = [0.9, 6.9, 2.05, -0.55];
  const fall = (top: number, rate: number): Vec[] => [
    [x0, top],
    [x1, top - (rate * 22) / 620],
  ];
  return [
    group({ key: "honestly" }, [
      word(
        "stays",
        "What can't be undone",
        [-7.45, 2.5],
        0.32,
        "left",
        HUE.copd,
      ),
      ...small(
        "staysSays",
        [
          "Walls of air sacs that are lost don't grow back, and",
          "no treatment brings them back.",
        ],
        [-7.45, 2.07],
        "left",
        HUE.said,
        0.27,
      ),
      word(
        "slows",
        "What can be changed",
        [-7.45, 0.95],
        0.32,
        "left",
        HUE.healthy,
      ),
      ...small(
        "slowsSays",
        [
          "How fast it goes, how often it flares up, how far a",
          "person can walk, and how breathless they feel. What a",
          "person cares about can often still be done, in another",
          "way or with help.",
        ],
        [-7.45, 0.52],
        "left",
        HUE.said,
        0.27,
      ),
      word("mind", "How it feels", [-7.45, -1.35], 0.32, "left", HUE.later),
      ...small(
        "mindSays",
        [
          "Low mood and worry are common with it, and can be",
          "treated. It is worth telling someone.",
        ],
        [-7.45, -1.78],
        "left",
        HUE.said,
        0.27,
      ),
    ]),
    ...part(
      "flaresOften",
      [
        word(
          "name",
          "Of 100 people, two flare-ups or more in a year",
          [0.5, 2.55],
          0.29,
          "left",
        ),
        ...barRows(
          OFTEN.map((o) => ({
            ...o,
            name: `${o.name} COPD`,
            hue: HUE.copd,
            said: `${o.n}`,
          })),
          [0.5, 1.75],
          0.055,
          0.9,
          100,
        ),
        ...small(
          "whom",
          [
            "2,138 people (Hurst 2010). Even with very severe COPD,",
            "about half had one or none. What best told who would have",
            "them was having had them before.",
          ],
          [0.5, -0.65],
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "twoWays",
      [
        word(
          "name",
          "Two ways to COPD, over about 22 years",
          [0.5, 2.55],
          0.29,
          "left",
        ),
        lines(
          [
            [
              [x0, y1 + 0.1],
              [x0, y0],
              [x1, y0],
            ],
          ],
          0.025,
          { key: "axis", stroke: HUE.said },
        ),
        curve("fast", fall(y1, PATHS[0].n), HUE.smoking, 0.07),
        curve("slow", fall(y1 - 1.0, PATHS[1].n), HUE.later, 0.07),
        dots([[...fall(y1, PATHS[0].n).at(-1)!, 0.1]], HUE.smoking, {
          key: "fastEnd",
        }),
        dots([[...fall(y1 - 1.0, PATHS[1].n).at(-1)!, 0.1]], HUE.later, {
          key: "slowEnd",
        }),
        word(
          "fastName",
          `${PATHS[0].name}: ${PATHS[0].n}`,
          [x0 + 1.3, y1 - 0.08],
          0.26,
          "left",
          HUE.smoking,
        ),
        word(
          "slowName",
          `${PATHS[1].name}: ${PATHS[1].n}`,
          [x0 + 0.2, y1 - 2.25],
          0.26,
          "left",
          HUE.later,
        ),
        ...small(
          "whom",
          [
            "Milliliters of breath lost a year. About half of 332 people",
            "with COPD went each way (Lange 2015). Where each line",
            "starts is a sketch. So for many, it began with lungs that",
            "never grew as large, long before.",
          ],
          [0.5, -1.0],
        ),
      ],
      turn(step, 1),
    ),
    ...small(
      "note",
      ["Averages of groups, and not anyone's own course."],
      [-7.45, -2.82],
    ),
    ...titles("How COPD goes", GOES_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "years" -----------------------------------------------------------------------------------------------------

function years(): Element[] {
  const [x, per] = [-4.6, 1.15];
  return [
    group({ key: "yearsFewer" }, [
      word(
        "name",
        "Years fewer than men alike with no lung disease, at 65",
        [-7.45, 2.55],
        0.29,
        "left",
      ),
      ...YEARS.flatMap((r, i) => {
        const y = 1.6 - i * 1.15;
        return [
          word(`${r.key}Name`, r.name, [-7.45, y - 0.08], 0.28, "left"),
          bar(
            `${r.key}Moderate`,
            [x, y + 0.03, x + r.moderate * per, y + 0.35],
            HUE.later,
          ),
          word(
            `${r.key}ModerateN`,
            `${r.moderate.toFixed(1)}  moderate COPD`,
            [x + r.moderate * per + 0.13, y + 0.1],
            0.25,
            "left",
            HUE.later,
          ),
          bar(
            `${r.key}Severe`,
            [x, y - 0.37, x + r.severe * per, y - 0.05],
            HUE.copd,
          ),
          word(
            `${r.key}SevereN`,
            `${r.severe.toFixed(1)}  severe`,
            [x + r.severe * per + 0.13, y - 0.3],
            0.25,
            "left",
            HUE.copd,
          ),
        ];
      }),
      ...small(
        "whom",
        [
          "US adults first seen from 1988 to 1994, and followed (Shavelle 2009). Smoking now takes another",
          "3.5 years by itself. The summary gives men only.",
        ],
        [-7.45, -1.75],
      ),
    ]),
    group({ key: "averages" }, [
      word("name", "How to read this", [3.75, 2.55], 0.3, "left", HUE.healthy),
      ...small(
        "says",
        [
          "These are averages of many",
          "people. They can't say how",
          "long any one person has.",
          "Among those who stopped or",
          "never smoked, moderate COPD",
          "took a year or so.",
        ],
        [3.75, 2.12],
        "left",
        HUE.said,
        0.26,
      ),
    ]),
    ...small(
      "note",
      [
        "Whoever knows a person's lungs and health can say more than any average. It is fine not to want to know.",
      ],
      [-7.45, -2.75],
    ),
    ...titles(
      "How long people live with COPD",
      "Only for someone who asks. COPD took far fewer years from those who never smoked.",
    ),
    goNow(),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<CopdView, (b: CopdBuild) => readonly Element[]>> = {
  sacs,
  breath,
  who,
  found,
  quitting,
  helps,
  flare,
  help,
  goes,
  years,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<CopdView, readonly string[]>> = {
  sacs: ["healthyPatch", "copdPatch"],
  breath: ["healthyChest", "copdChest", "healthyAirway", "copdAirway"],
  who: ["people", "smokers"],
  found: ["missed", "asthmaBeside"],
  quitting: ["sketch", "trial"],
  helps: ["gains", "harms", "rehabilitation", "richerAir"],
  flare: ["narrower"],
  help: TIERS.map((t) => t.key),
  goes: ["flaresOften", "twoWays"],
  years: ["yearsFewer"],
};
const INKED = [
  "body",
  "paper",
  "sac",
  "neverSmoked",
  "smoked",
  "getIt",
  "spared",
  "unaware",
  "told",
  "ownColumn",
  "otherColumn",
  "usualWay",
  "flareWay",
  "fastEnd",
  "slowEnd",
  "trips",
  "burns",
  ...LOW.map((l) => l.key),
  ...HELPS.flatMap((h) => [h.key, `${h.key}More`]),
  ...DAILY.map((d) => d.key),
  ...OFTEN.map((o) => o.key),
  ...YEARS.flatMap((y) => [`${y.key}Moderate`, `${y.key}Severe`]),
];
export const drawCopd = (b: CopdBuild): Element[] => [
  group(
    { key: "copdDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const COPD_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function copdAnchors(b: CopdBuild): Record<string, Vec> {
  const all: Readonly<Record<CopdView, Record<string, Vec>>> = {
    sacs: {
      healthyPatch: [-5.55, 0.62],
      copdPatch: [-1.15, 0.62],
      wallLeft: [-2.85, -1.88],
      wayLeft: [-2.85, -2.58],
      measured: [1.65, 1.85],
    },
    breath: {
      healthyChest: [-5.55, 0.4],
      copdChest: [2.05, 0.4],
      healthyLiters: [-3.34, -0.6],
      copdLiters: [4.26, -0.6],
      healthyAirway: [-1.05, 0.75],
      copdAirway: [6.55, 0.75],
    },
    who: {
      people: [-7.25, 2.05],
      smokers: [-7.25, 2.05],
      causes: [0.8, 1.95],
    },
    found: { missed: [-7.25, 2.05], asthmaBeside: [1.9, 2.6] },
    quitting: {
      sketch: [-6.9, 2.1],
      goesOn: [-3.9, 0.4],
      trial: [1.0, 2.1],
    },
    helps: {
      gains: [1.0, 2.1],
      harms: [4.55, 2.1],
      rehabilitation: [-7.35, 1.7],
      richerAir: [-7.4, 2.6],
    },
    flare: { narrower: [-3.3, 1.05], lasts: [0.5, 1.7] },
    help: Object.fromEntries(
      TIERS.map((t, i): [string, Vec] => [t.key, [-7.3, TIER_Y[i]![1] - 0.4]]),
    ),
    goes: {
      honestly: [-7.4, 2.6],
      flaresOften: [0.6, 1.75],
      twoWays: [0.9, 2.05],
    },
    years: { yearsFewer: [-4.5, 1.7], averages: [4.15, 2.6] },
  };
  const here = drawnKeys(drawCopd({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: CopdView): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  healthyPatch: `${IN("sacs")}, the default`,
  copdPatch: `${IN("sacs")}, the default`,
  wallLeft: `${IN("sacs")}, the default`,
  wayLeft: `${IN("sacs")}, the default`,
  measured: `${IN("sacs")}, the default`,
  healthyChest: IN("breath"),
  copdChest: IN("breath"),
  healthyLiters: IN("breath"),
  copdLiters: IN("breath"),
  healthyAirway: IN("breath"),
  copdAirway: IN("breath"),
  people: `${IN("who")} at step 0`,
  smokers: `${IN("who")} at step 1`,
  causes: IN("who"),
  missed: `${IN("found")} at step 0`,
  asthmaBeside: `${IN("found")} at step 1`,
  sketch: IN("quitting"),
  goesOn: `${IN("quitting")} at step 1`,
  trial: IN("quitting"),
  gains: `${IN("helps")} at step 0`,
  harms: `${IN("helps")} at step 1`,
  rehabilitation: `${IN("helps")} at step 2`,
  richerAir: `${IN("helps")} at step 3`,
  narrower: IN("flare"),
  lasts: IN("flare"),
  rightAway: IN("help"),
  sameDay: IN("help"),
  doctor: IN("help"),
  honestly: IN("goes"),
  flaresOften: `${IN("goes")} at step 0`,
  twoWays: `${IN("goes")} at step 1`,
  yearsFewer: IN("years"),
  averages: IN("years"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "sacs" a small airway and the air sacs around it, healthy and with COPD; "breath" two chests breathing side by side; "who" who gets it, and from what; "found" how it is found and missed, and asthma beside it; "quitting" what stopping smoking does; "helps" each gain beside its harm, rehabilitation, and oxygen; "flare" a flare-up; "help" when to get help, the most urgent first; "goes" how it goes; "years" how long people live, only for someone who asks. */
  shows: z.enum(COPD_VIEWS).default("sacs"),
  /** "sacs": 0 healthy, 1 the airway narrowed, 2 walls lost. "breath": 0 out, 1 in, 2 out, 3 in while hurrying, 4 out. "who": 0 how many never smoked, 1 how many smokers get it. "found": 0 missed, 1 asthma beside it. "quitting": 0 never smoked, 1 goes on, 2 stops. "helps": 0 the gains, 1 the harms beside them, 2 rehabilitation, 3 oxygen. "flare": 0 in one, 1 after. "help": 0 an emergency, 1 today, 2 a doctor. "goes": 0 how often it flares up, 1 two ways to it. "years": 0. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): CopdBuild {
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

export const Copd = component({
  describe:
    "COPD, emphysema and chronic bronchitis: narrowed airways and lost air sacs, trapped breath, who gets it, how it is found, stopping smoking, what helps and harms, flare-ups, and when to get help.",
  props,
  presets: "asset",
  render: (p: Props) => drawCopd(buildOf(p)),
  anchors: (p: Props) => copdAnchors(buildOf(p)),
  bounds: () => COPD_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawCopd(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
