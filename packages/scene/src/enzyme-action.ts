/**
 * How enzymes work (notebooks/assets.md, "How enzymes work"), in six
 * views, by "shows":
 *
 * - "cycle": one enzyme, hexokinase, takes a sugar in, closes around it,
 *   changes it, lets it go and is there for the next (0 to 4);
 * - "energy": the hill a reaction climbs, alone (0) and with an enzyme
 *   (1), and what the enzyme leaves as it was (2);
 * - "speed": twenty enzymes beside the curve of speed against substrate
 *   (0), what is read off it (1) and its equation (2);
 * - "inhibitors": the same picture and curve with none (0), and with one
 *   that binds the empty enzyme (1), either (2) or the loaded one (3);
 * - "conditions": the speed as it warms (0 to 3), and with acid (4);
 * - "control": a chain of enzymes that its own end product slows (0 to 3).
 *
 * One function, `shares`, says how many of the enzymes are empty, busy or
 * stopped at an amount of substrate. The curve, the enzymes in the box and
 * the count of what they make are all drawn from it. The heights of the
 * energy view and the curve of the warming are worked out from what was
 * measured, given here beside its source.
 */

import { lined } from "./cell-draw.ts";
import {
  DEG,
  add,
  dots,
  facets,
  mid,
  put,
  putAll,
  ramp,
  strokes,
} from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, math, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const ENZYME_VIEWS = [
  "cycle",
  "energy",
  "speed",
  "inhibitors",
  "conditions",
  "control",
] as const;
export type EnzymeView = (typeof ENZYME_VIEWS)[number];
export const LAST: Readonly<Record<EnzymeView, number>> = {
  cycle: 4,
  energy: 2,
  speed: 2,
  inhibitors: 3,
  conditions: 4,
  control: 3,
};

export const HUE = {
  body: "#5fa596",
  lobe: "#86c2b3",

  glucose: "#e8a33a",
  fructose: "#d0648a",
  phosphate: "#cf4a38",
  carrier: "#5b7fc4",
  other: "#8d63c8",
  alone: "#c0703c",
  cold: "#5aa7d6",
  strand: "#a98a5b",
  threonine: "#c58a2b",
  isoleucine: "#8d63c8",
  between: "#9aa3ab",
} as const;

const SMALL = 0.25;

// ----- What was measured ------------------------------------------------------------------------------

/** Sucrose at half the top speed of invertase, in mM (Michaelis and Menten 1913). */
export const KM = 16.7;
/** Fructose that takes up as many of the empty enzymes as are left, in mM (the same). */
export const K_FRUCTOSE = 58;
/** Sucrose, in mM, and how fast it was split at the start, as the light it turned (the same, Table I). */
export const MEASURED: readonly (readonly [number, number])[] = [
  [5.2, 0.866],
  [10.4, 1.466],
  [20.8, 2.114],
  [41.6, 2.666],
  [83.3, 3.236],
  [167, 3.636],
  [333, 3.636],
];
/** How many sucrose one busy invertase splits in a second (Wolfenden and Yuan 2008, Table 2). */
export const TURNS = 10_000;

/** How the enzymes are shared out, each a part of one. */
export interface Shares {
  readonly empty: number;
  readonly busy: number;
  /** Stopped by an inhibitor, with no substrate, and with it. */
  readonly stopped: number;
  readonly stoppedLoaded: number;
}
/**
 * The enzymes at `s` mM of substrate. `a` is how many times fewer are
 * left empty by an inhibitor that binds the empty enzyme, and `b` how
 * many times fewer busy by one that binds the loaded one: 1 for none.
 */
export function shares(s: number, a = 1, b = 1): Shares {
  const all = a * KM + b * s;
  return {
    empty: KM / all,
    busy: s / all,
    stopped: ((a - 1) * KM) / all,
    stoppedLoaded: ((b - 1) * s) / all,
  };
}
/** The speed, as a part of the top speed without an inhibitor: the busy ones alone make anything. */
export const speedAt = (s: number, a = 1, b = 1): number =>
  shares(s, a, b).busy;

/** The top speed in the units of `MEASURED`, by least squares with Km as they gave it. */
export const TOP_1913 =
  MEASURED.reduce((t, [s, v]) => t + v * speedAt(s), 0) /
  MEASURED.reduce((t, [s]) => t + speedAt(s) * speedAt(s), 0);

/**
 * Splitting sucrose with water at 25 °C, in kJ a mole. `alone`: the hill
 * without an enzyme (31.4 kcal, Wolfenden and Yuan 2008). `end`: where it
 * ends (Goldberg and others 1989). With invertase the hill and how much
 * lower the held sucrose lies are worked out from its speed and its Km.
 */
const R = 8.314e-3;
const ROOM = 298.15;
/** Boltzmann's constant over Planck's, a second and a kelvin. */
const KT_H = 2.083662e10;
/** The hill that goes with a speed of `k` a second, in kJ a mole. */
export const hillOf = (k: number): number =>
  R * ROOM * libm.log((KT_H * ROOM) / k);
export const ENERGY = {
  alone: 31.4 * 4.184,
  held: R * ROOM * libm.log(0.025),
  hill: hillOf(TURNS),
  end: -26.5,
} as const;
export const ENERGY_TOP = ENERGY.held + ENERGY.hill;

/** A pig's amylase: how its speed grows with warmth, and where and how sharply it unfolds (Feller 2013, Tables 3 and 4), in kJ a mole and °C. */
export const PIG = { climb: 11.1 * 4.184, melts: 66, unfolds: 319 * 4.184 };
export const foldedAt = (c: number): number =>
  1 /
  (1 +
    libm.exp(
      (PIG.unfolds / R) * (1 / (PIG.melts + 273.15) - 1 / (c + 273.15)),
    ));
const raw = (c: number): number =>
  (c + 273.15) * libm.exp(-PIG.climb / (R * (c + 273.15))) * foldedAt(c);
const WARMEST = 90;
/** Where it is fastest, to a tenth of a degree. */
export const BEST = Array.from(
  { length: WARMEST * 10 },
  (_, i) => i / 10,
).reduce((a, b) => (raw(b) > raw(a) ? b : a));
export const warmSpeed = (c: number): number => raw(c) / raw(BEST);

/** Threonine deaminase (Eisenstein 1991): threonine at half speed, in mM, and how steep, alone and with isoleucine. */
export const DEAMINASE = {
  alone: { half: 8, steep: 2.3 },
  held: { half: 74, steep: 3.9 },
} as const;
export const chainSpeed = (
  mM: number,
  { half, steep }: { half: number; steep: number },
): number => {
  const x = libm.pow(mM / half, steep);
  return x / (1 + x);
};

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<Record<EnzymeView, readonly Said[]>> = {
  cycle: [
    [
      "How enzymes work: a pocket that fits",
      "An enzyme speeds up one kind of change; most are proteins. Its pocket, the active site, is open and waiting.",
      "What it works on is its substrate. This enzyme, hexokinase, has two: glucose, a sugar, and ATP.",
    ],
    [
      "1. It closes around the glucose",
      "The glucose goes into the pocket, and one half of the enzyme turns by 12° and shuts over it.",
      "Closed, the parts that do the work are in place. A fit made by the binding is called an induced fit.",
    ],
    [
      "2. The change is made",
      "ATP comes in beside the glucose. Its end phosphate, held close and in line, passes to the glucose.",
      "The enzyme holds the two just where they can react. It gives nothing of its own.",
    ],
    [
      "3. It lets them go",
      "The enzyme opens. What leaves are the products: glucose 6-phosphate and ADP.",
      "The pocket is empty again, and the enzyme is as it was.",
    ],
    [
      "4. The same enzyme, ready again",
      "The enzyme is not used up. It takes the next glucose, and the next: that is what makes it a catalyst.",
      "So a few enzymes can change a great many molecules.",
    ],
  ],
  energy: [
    [
      "The hill in the way: activation energy",
      "Sucrose and water would end lower down, as glucose and fructose. But first the sucrose must be strained",
      "nearly to breaking. That climb is the activation energy, and few molecules ever have enough to make it.",
    ],
    [
      "An enzyme gives a lower way over",
      "Invertase, from yeast, holds the sucrose in a way that makes breaking it easier, so the hill is far lower.",
      "Many more molecules get over it each second. The enzyme adds no energy of its own.",
    ],
    [
      "What an enzyme doesn't change",
      "The start and the end are where they were. So the mix it settles at, the equilibrium, is the same.",
      "The way back is made easier by just as much. An enzyme changes how soon, not how far.",
    ],
  ],
  speed: [
    [
      "More sugar, more speed, up to a limit",
      "With little sucrose, most invertase waits empty. With more, more of it is busy, and the speed goes up.",
      "Once nearly all of it is busy, more sucrose hardly helps.",
    ],
    [
      "Two numbers to read off the curve",
      "The top speed, Vmax, is with every enzyme busy: the curve nears it and never quite gets there.",
      "Km is how much substrate gives half of it, with half of the enzymes busy.",
    ],
    [
      "The Michaelis-Menten equation",
      "Speed is top speed times the share of enzymes that are busy. The curve and the box both come from this.",
      "It holds at the start, with little product yet, far more sucrose than enzyme, and a steady share busy.",
    ],
  ],
  inhibitors: [
    [
      "What slows an enzyme: inhibitors",
      "An inhibitor binds to an enzyme and slows it. First, the enzyme with none.",
      "What matters is which enzyme it can bind: the empty one, the busy one, or both.",
    ],
    [
      "Competitive: it takes the pocket",
      "Fructose fits invertase's pocket too. While it is there, sucrose can't get in.",
      "Enough sucrose crowds it out: the same top speed, but it takes more to get there, so Km goes up.",
    ],
    [
      "Noncompetitive: it binds elsewhere",
      "This one binds at another place, whether the pocket is empty or full, and the enzyme stops.",
      "More sucrose can't push it off: the top speed falls. The enzymes left work as before, so Km stays.",
    ],
    [
      "Uncompetitive: only once it is loaded",
      "This one binds only an enzyme that already holds its sucrose, and it is rather rare.",
      "The top speed falls, and Km falls with it, as the sucrose is held where it is.",
    ],
  ],
  conditions: [
    [
      "Cold: folded, but slow",
      "Amylase, which cuts starch, here a pig's. In the cold its molecules and the starch move slowly.",
      "It is not harmed: warm it, and it works again.",
    ],
    [
      "Warmer: faster",
      "At 37 °C, near a pig's own warmth, it is several times as fast as in the cold.",
      "More molecules now have the energy to get over the hill.",
    ],
    [
      "The fastest, and close to trouble",
      "Two things pull against each other: warmth speeds the work, and starts to shake the enzyme loose.",
      "Just past its best, it falls fast. And a hot enzyme lasts less long than a warm one.",
    ],
    [
      "Too hot: it unfolds",
      "The chain comes loose and the pocket is gone. It is denatured, and many don't fold up again.",
      "It isn't cut or killed: it is a protein that has lost its shape.",
    ],
    [
      "How acid: each enzyme has its own best pH",
      "Acid changes the charges on an enzyme, in its pocket and in the folds that hold it in shape.",
      "So each works best at some pH, often near that of the place where it does its work.",
    ],
  ],
  control: [
    [
      "How a cell slows its own enzymes",
      "In the bacterium E. coli, five enzymes in a row turn threonine into isoleucine, a building block of proteins.",
      "With little isoleucine around, the first enzyme runs, and the rest have work.",
    ],
    [
      "The end product piles up",
      "The cell makes more isoleucine than it is using, so it builds up.",
      "To go on would waste threonine.",
    ],
    [
      "The end product stops the first enzyme",
      "Isoleucine binds to the first enzyme, not in its pocket but at places of its own, and changes its shape.",
      "That is feedback inhibition, and binding at another place is called allosteric.",
    ],
    [
      "Used up, it lets go",
      "As the cell uses its isoleucine, what was bound comes off, and the first enzyme runs again.",
      "So the cell makes about as much as it uses.",
    ],
  ],
};

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));

const written = (shows: EnzymeView, step: number): Element[] =>
  SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );

// ----- Molecules --------------------------------------------------------------------------------------

const hexagon = (c: Vec, r: number, turn = 0): Vec[] => oval(c, r, r, 6, turn);

/** One small enzyme, its pocket open the way it faces. */
const mini = (c: Vec, r: number, face: number): Vec[] => {
  const open = 38 * DEG;
  const round = Array.from({ length: 23 }, (_, i): Vec => {
    const t = lerp(open, 2 * Math.PI - open, i / 22);
    return [r * libm.cos(t), r * libm.sin(t)];
  });
  const cup: Vec[] = [
    [0.52 * r, -0.4 * r],
    [0.2 * r, -0.3 * r],
    [0.08 * r, 0],
    [0.2 * r, 0.3 * r],
    [0.52 * r, 0.4 * r],
  ];
  return putAll([...round, ...cup], c, face);
};

/** Sucrose, a glucose and a fructose joined, lying across `turn`. */
const sucrose = (
  at: readonly (readonly [Vec, number, number])[],
  r: number,
  key: string,
): Element[] => {
  const beads = (side: number): (readonly [number, number, number])[] =>
    at.map(([c, turn, k]) => {
      const [x, y] = put([side * r * 0.86, 0], c, turn, k);
      return [x, y, r * k] as const;
    });
  return at.length === 0
    ? []
    : [
        group({ key }, [
          dots(beads(-1), HUE.glucose, { key: "glucoseHalf" }),
          dots(beads(1), HUE.fructose, { key: "fructoseHalf" }),
        ]),
      ];
};

// ----- "cycle" ----------------------------------------------------------------------------------------

/** How far the small half turns, in degrees (Bennett and Steitz 1978). */
export const TURNS_BY = 12;
const HINGE: Vec = [-0.2, 0.1];
const POCKET: Vec = [1.9, 0];
const BIG = through(
  [
    [-0.3, 0.06],
    [0.6, 0],
    [1.2, -0.04],
    [1.46, -0.34],
    [1.9, -0.5],
    [2.32, -0.38],
    [2.62, -0.28],
    [3.5, -0.3],
    [4.25, -0.34],
    [4.62, -0.8],
    [4.35, -1.65],
    [3.3, -2.25],
    [1.8, -2.4],
    [0.2, -2.1],
    [-0.95, -1.3],
    [-1.2, -0.4],
    [-0.9, 0.15],
  ],
  9,
  true,
);
const LITTLE = through(
  [
    [-0.6, 0.0],
    [0.6, 0.02],
    [1.2, 0.06],
    [1.46, 0.34],
    [1.9, 0.5],
    [2.32, 0.38],
    [2.62, 0.28],
    [3.4, 0.3],
    [4.0, 0.42],
    [4.15, 0.95],
    [3.6, 1.6],
    [2.5, 1.95],
    [1.2, 1.9],
    [0.1, 1.45],
    [-0.65, 0.75],
  ],
  9,
  true,
);
const littleAt = (open: number): Vec[] => {
  const a = TURNS_BY * DEG * open;
  return LITTLE.map(([x, y]) =>
    add(put([x - HINGE[0], y - HINGE[1]], [0, 0], a), HINGE),
  );
};
/** How far open the enzyme is, 1 as it waits and 0 shut. */
export const openAt = (step: number): number =>
  1 - ramp(step, 0.5, 0.95) + ramp(step, 2.05, 2.4);

const CYCLE_AT: Vec = [-5.75, -0.5];
const CYCLE_K = 0.98;
const placed = (p: Vec): Vec => put(p, CYCLE_AT, 0, CYCLE_K);
const placedAll = (l: readonly Vec[]): Vec[] => l.map(placed);

const way = (stops: readonly (readonly [number, Vec])[], t: number): Vec => {
  const i = stops.findIndex(([at]) => t < at);
  if (i === 0) {
    return stops[0]![1];
  }
  if (i < 0) {
    return stops.at(-1)![1];
  }
  const [[t0, a], [t1, b]] = [stops[i - 1]!, stops[i]!];
  return mid(a, b, ramp(t, t0, t1));
};

const GLUCOSE_WAITS: Vec = [5.5, 1.15];
const CARRIER_WAITS: Vec = [5.2, -1.45];
/** Where the glucose is, by its middle, and the ATP, by its end phosphate. */
const glucoseAt = (step: number): Vec =>
  way(
    [
      [0, GLUCOSE_WAITS],
      [0.25, [3.6, 0.42]],
      [0.6, POCKET],
      [2.4, POCKET],
      [2.7, [3.7, 0.4]],
      [3, [5.35, 1.15]],
      [3.6, [6.6, 2.1]],
    ],
    step,
  );
const carrierAt = (step: number): Vec =>
  way(
    [
      [1, CARRIER_WAITS],
      [1.3, [4.6, -0.1]],
      [1.6, [2.86, 0]],
      [2.4, [2.86, 0]],
      [2.65, [4.5, -0.1]],
      [3, [5.0, -1.45]],
      [3.6, [6.2, -2.1]],
    ],
    step,
  );
const passedAt = (step: number): number => ramp(step, 1.7, 1.95);

const BEADS = [0.32, 0.64];
/** The carrier from its end phosphate: its other two, and what they hang from. */
const carrier = (at: Vec, whole: boolean): Element[] => [
  group({ key: "carrierBody" }, [
    facets(
      [
        placedAll(oval(add(at, [1.0, 0]), 0.21, 0.21, 5, 0.3)),
        placedAll(oval(add(at, [1.4, 0.02]), 0.24, 0.24, 6)),
      ],
      HUE.carrier,
      { key: "bodyFill" },
    ),
  ]),
  dots(
    (whole ? [0, ...BEADS] : BEADS).map((x) => {
      const [px, py] = placed(add(at, [x, 0]));
      return [px, py, 0.15 * CYCLE_K] as const;
    }),
    HUE.phosphate,
    { key: "phosphates" },
  ),
];
const sugar = (at: Vec): Element =>
  facets([placedAll(hexagon(at, 0.37, Math.PI / 6))], HUE.glucose, {
    key: "ring",
  });

const cycle = (step: number): Element[] => {
  const open = openAt(step);
  const passed = passedAt(step);
  const g = glucoseAt(step);
  const c = carrierAt(step);
  const gone = ramp(step, 3.15, 3.6);
  const next = ramp(step, 3.6, 3.9);
  const loose = passed < 0.5;
  const moving = mid(c, add(g, [0.5, 0]), passed);
  const [mx, my] = placed(moving);
  const said = (
    key: string,
    s: string,
    at: Vec,
    by: Vec,
    align: "left" | "center" | "right",
  ): Element => word(key, s, add(placed(at), by), SMALL, align);
  return [
    group({ key: "enzyme" }, [
      facets([placedAll(littleAt(open))], HUE.lobe, { key: "smallHalf" }),
      facets([placedAll(BIG)], HUE.body, { key: "bigHalf" }),
    ]),
    ...shown("substrates", 1 - gone, () => [
      group({ key: loose ? "glucose" : "glucosePhosphate" }, [
        sugar(g),
        ...(passed > 0
          ? [dots([[mx, my, 0.15 * CYCLE_K]], HUE.phosphate, { key: "passed" })]
          : []),
      ]),
      group({ key: loose ? "atp" : "adp" }, carrier(c, passed === 0)),
    ]),
    ...shown("nextOnes", next, () => [
      group({ key: "nextGlucose" }, [sugar(GLUCOSE_WAITS)]),
      group({ key: "nextAtp" }, carrier(CARRIER_WAITS, true)),
      said(
        "nextGlucoseSaid",
        "the next glucose",
        GLUCOSE_WAITS,
        [0, 0.52],
        "center",
      ),
      said("nextAtpSaid", "ATP", CARRIER_WAITS, [0.65, -0.5], "center"),
    ]),
    ...shown("startSaid", 1 - ramp(step, 0.05, 0.25), () => [
      said("glucoseSaid", "glucose", GLUCOSE_WAITS, [0, 0.52], "center"),
    ]),
    ...shown("atpWaits", 1 - ramp(step, 1.02, 1.15), () => [
      said("atpSaid", "ATP", CARRIER_WAITS, [0.65, -0.5], "center"),
    ]),
    ...shown(
      "pocketSaid",
      1 - ramp(step, 0.02, 0.16) + ramp(step, 3.7, 3.95),
      () => [
        word("activeSite", "active site", placed([2.5, 0.06]), SMALL, "left"),
      ],
    ),
    ...shown(
      "productsSaid",
      ramp(step, 2.9, 3) * (1 - ramp(step, 3.03, 3.18)),
      () => [
        said(
          "g6pSaid",
          "glucose 6-phosphate",
          [5.35, 1.15],
          [0.1, 0.52],
          "center",
        ),
        said("adpSaid", "ADP", [5.0, -1.45], [0.8, -0.5], "center"),
      ],
    ),
    word("enzymeSaid", "hexokinase, a yeast's", [-1.8, -2.82], SMALL, "left"),
    ...beliefs(open),
  ];
};

/** Beside the enzyme: a stiff pocket, and what is seen. */
const PANEL = 2.0;
const beliefs = (open: number): Element[] => {
  const stiff: Vec = [2.75, 1.3];
  const r = 0.62;
  const key = 0.24;
  const deep = 0.12;
  const lip = libm.asin(key / r);
  // Round from one lip to the other, then in along a pocket of the key's own shape.
  const lock: Vec[] = [
    ...Array.from({ length: 31 }, (_, i): Vec => {
      const t = lerp(lip, 2 * Math.PI - lip, i / 30);
      return [r * libm.cos(t), r * libm.sin(t)];
    }),
    [deep, -key],
    [deep - 0.866 * key, -key / 2],
    [deep - 0.866 * key, key / 2],
    [deep, key],
  ].map((p) => add(p as Vec, stiff));
  const c: Vec = [2.25, -1.25];
  const k = 0.3;
  const at = (l: readonly Vec[]): Vec[] => putAll(l, c, 0, k);
  const hinge = put(HINGE, c, 0, k);
  const arm = (a: number): Vec => add(hinge, put([1.75, 0.16], [0, 0], a));
  return [
    group({ key: "lockAndKey" }, [
      facets([lock], HUE.body, { key: "stiffBody" }),
      facets(
        [hexagon([stiff[0] + 0.9, stiff[1]], 0.22, Math.PI / 6)],
        HUE.glucose,
        {
          key: "keyRing",
        },
      ),
    ]),
    word(
      "lockHead",
      "Lock and key: a stiff pocket",
      [PANEL, 2.3],
      0.28,
      "left",
    ),
    word(
      "lockSaid",
      "It says why few things fit,",
      [4.15, 1.42],
      SMALL,
      "left",
    ),
    word(
      "lockSaidToo",
      "but not that enzymes move.",
      [4.15, 1.08],
      SMALL,
      "left",
    ),
    word(
      "fitHead",
      "Induced fit: it closes as it binds",
      [PANEL, 0.1],
      0.28,
      "left",
    ),
    group({ key: "inducedFit" }, [
      facets([at(littleAt(1))], HUE.lobe, { key: "ghost", opacity: 0.4 }),
      facets([at(littleAt(open))], HUE.lobe, { key: "smallCopy" }),
      facets([at(BIG)], HUE.body, { key: "bigCopy" }),
      lines(
        [
          [hinge, arm(0)],
          [hinge, arm(TURNS_BY * DEG)],
        ],
        0.025,
        {
          key: "angle",
        },
      ),
    ]),
    word("angleSaid", "12°", [4.15, -0.92], 0.28, "left"),
    word("fitSaid", "Seen in crystals with and", [4.15, -1.36], SMALL, "left"),
    word(
      "fitSaidToo",
      "without glucose. Parts of",
      [4.15, -1.7],
      SMALL,
      "left",
    ),
    word(
      "fitSaidMore",
      "it move by up to 0.8 nm.",
      [4.15, -2.04],
      SMALL,
      "left",
    ),
    word(
      "cycleSketch",
      "The turn is as measured. The outline and the molecules are simplified, and not to scale.",
      [-7.45, -3.28],
      SMALL,
      "left",
    ),
  ];
};

// ----- "energy" ---------------------------------------------------------------------------------------

const HILL = { x0: -6.2, x1: 1.5, y0: -2.62, low: -40, high: 140, top: 2.35 };
const kJ = (e: number): number =>
  lerp(HILL.y0, HILL.top, (e - HILL.low) / (HILL.high - HILL.low));
const along = (u: number): number => lerp(HILL.x0, HILL.x1, u);
const smooth = (t: number): number => ramp(t, 0, 1);
/** Through levels, flat at each. */
const route = (
  stops: readonly (readonly [number, number])[],
  u: number,
): number => {
  const i = Math.max(
    1,
    stops.findIndex(([at]) => u <= at),
  );
  const [[u0, a], [u1, b]] = [stops[i - 1]!, stops[i]!];
  return lerp(a, b, smooth((u - u0) / (u1 - u0)));
};
const LEVEL = { from: 0.17, held: 0.32, top: 0.5, to: 0.8 };
export const aloneAt = (u: number): number =>
  u <= LEVEL.from
    ? 0
    : u >= LEVEL.to
      ? ENERGY.end
      : route(
          [
            [LEVEL.from, 0],
            [LEVEL.top, ENERGY.alone],
            [LEVEL.to, ENERGY.end],
          ],
          u,
        );
export const helpedAt = (u: number): number =>
  u <= LEVEL.from
    ? 0
    : u >= LEVEL.to
      ? ENERGY.end
      : route(
          [
            [LEVEL.from, 0],
            [LEVEL.held, ENERGY.held],
            [LEVEL.top, ENERGY_TOP],
            [LEVEL.to, ENERGY.end],
          ],
          u,
        );
const curveOf = (f: (u: number) => number, to = 1): Vec[] =>
  Array.from({ length: 73 }, (_, i): Vec => {
    const u = (i / 72) * to;
    return [along(u), kJ(f(u))];
  });
const measure = (
  x: number,
  a: number,
  b: number,
  key: string,
  color: string,
): Element =>
  lines(
    [
      [
        [x, a],
        [x, b],
      ],
      [
        [x - 0.1, a],
        [x + 0.1, a],
      ],
      [
        [x - 0.1, b],
        [x + 0.1, b],
      ],
    ],
    0.03,
    { key, stroke: color },
  );

const energy = (step: number): Element[] => {
  const helped = ramp(step, 0.1, 0.8);
  const settled = ramp(step, 1.3, 1.8);
  const [start, end] = [kJ(0), kJ(ENERGY.end)];
  const peak = along(LEVEL.top);
  return [
    lines(
      [
        [
          [HILL.x0, HILL.top + 0.05],
          [HILL.x0, HILL.y0],
          [HILL.x1, HILL.y0],
        ],
        ...[0, 50, 100].map((e): Vec[] => [
          [HILL.x0 - 0.1, kJ(e)],
          [HILL.x0, kJ(e)],
        ]),
      ],
      0.025,
      { key: "axes" },
    ),
    ...[0, 50, 100].map((e) =>
      word(`e${e}`, `${e}`, [HILL.x0 - 0.2, kJ(e) - 0.08], SMALL, "right"),
    ),
    word(
      "energySaid",
      "free energy, kJ a mole",
      [HILL.x0 + 0.15, 2.5],
      SMALL,
      "left",
    ),
    word(
      "waySaid",
      "the way from sucrose to its two halves",
      [along(0.5), -2.98],
      SMALL,
    ),
    ...shown("levels", settled, () => [
      lines(
        [
          [
            [along(0), start],
            [along(1), start],
          ],
          [
            [along(0.62), end],
            [along(1), end],
          ],
        ],
        0.03,
        { key: "levelLines", dash: [0.12, 0.1] },
      ),
      measure(along(0.915), start, end, "dropMeasure", AXIS),
    ]),
    group({ key: "alone" }, [
      strokes([curveOf(aloneAt)], HUE.alone, 0.07, { key: "aloneLine" }),
    ]),
    ...shown("withEnzyme", helped, () => [
      strokes([curveOf(helpedAt)], HUE.body, 0.07, { key: "enzymeLine" }),
      measure(
        peak - 0.42,
        kJ(ENERGY.held),
        kJ(ENERGY_TOP),
        "enzymeHill",
        HUE.body,
      ),
      facets(
        [mini([along(LEVEL.held), kJ(ENERGY.held) - 0.36], 0.27, Math.PI / 2)],
        HUE.body,
        {
          key: "holder",
        },
      ),
      ...sucrose(
        [[[along(LEVEL.held), kJ(ENERGY.held) - 0.28], 0, 1]],
        0.1,
        "heldSucrose",
      ),
      word("hillHelped", "50", [peak - 0.3, kJ(8)], SMALL, "left"),
    ]),
    measure(peak + 0.42, start, kJ(ENERGY.alone), "aloneHill", HUE.alone),
    word("hillAlone", "131", [peak + 0.3, kJ(84)], SMALL, "right"),
    ...sucrose([[[along(0.075), start + 0.32], 0, 1]], 0.15, "sucrose"),
    group({ key: "halves" }, [
      dots([[along(0.86), end + 0.28, 0.15]], HUE.glucose, {
        key: "glucoseFree",
      }),
      dots([[along(0.97), end + 0.28, 0.15]], HUE.fructose, {
        key: "fructoseFree",
      }),
    ]),
    ...numbers(helped, settled),
    word(
      "energySketch",
      "The heights are from measurements, at 25 °C. The shapes between them are drawn, and really have more bumps.",
      [-7.45, -3.28],
      SMALL,
      "left",
    ),
  ];
};
const numbers = (helped: number, settled: number): Element[] => {
  const x = 2.75;
  const line = (key: string, s: string, y: number, size = 0.26): Element =>
    word(key, s, [x, y], size, "left");
  const swatch = (y: number, color: string, key: string): Element =>
    lines(
      [
        [
          [x - 0.6, y + 0.09],
          [x - 0.2, y + 0.09],
        ],
      ],
      0.07,
      { key, stroke: color },
    );
  return [
    swatch(2.0, HUE.alone, "aloneKey"),
    line("aloneName", "On its own", 2.0, 0.3),
    line("aloneSaid", "Half of the sucrose would be split", 1.6),
    line("aloneToo", "in about 440 years.", 1.25),
    ...shown("helpedSaid", helped, () => [
      swatch(0.5, HUE.body, "enzymeKey"),
      line("helpedName", "With invertase", 0.5, 0.3),
      line("helpedOne", "Each enzyme splits about 10,000", 0.1),
      line("helpedToo", "a second.", -0.25),
    ]),
    ...shown("sameSaid", settled, () => [
      line("sameName", "Either way", -1.0, 0.3),
      line("sameOne", "It ends 26.5 lower than it began,", -1.4),
      line("sameToo", "so nearly all of it is split.", -1.75),
    ]),
  ];
};

// ----- "speed" and "inhibitors" ------------------------------------------------------------------------

/** How many enzymes are drawn. */
export const ENZYMES = 20;
export const MOST = 100;
const TANK = { x0: -7.4, x1: -1.55, y0: -2.3, y1: 2.78 };
const COLUMNS = 5;
const RADIUS = 0.34;
/** Each enzyme's place and the way it faces, all more or less up. */
const PLACES: readonly (readonly [Vec, number])[] = Array.from(
  { length: ENZYMES },
  (_, i) => {
    const [cx, cy] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    const w = (TANK.x1 - TANK.x0) / COLUMNS;
    const h = (TANK.y1 - TANK.y0) / (ENZYMES / COLUMNS);
    return [
      [
        TANK.x0 + w * (cx + 0.5) + 0.14 * (hashed(i, 1) - 0.5),
        TANK.y0 + h * (cy + 0.37) + 0.06 * (hashed(i, 2) - 0.5),
      ],
      Math.PI / 2 + 1.1 * (hashed(i, 3) - 0.5),
    ];
  },
);
/** Which is busy first, second and so on, so that they are not in a row. */
const ORDER = PLACES.map((_, i) => i).toSorted(
  (a, b) => hashed(a, 9) - hashed(b, 9),
);
const pocketOf = (i: number, far = 0.2): Vec => {
  const [c, face] = PLACES[i]!;
  return put([far, 0], c, face);
};
const madeBeside = (i: number, side: number): Vec => {
  const [c, face] = PLACES[i]!;
  return put([0.66, side * 0.17], c, face);
};
const LOOSE = 50;
/** Where sucrose floats, clear of every enzyme and of what each lets go. */
const FLOATS: readonly (readonly [Vec, number])[] = (() => {
  const out: [Vec, number][] = [];
  const far = (p: Vec, q: Vec): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
  for (let k = 0; out.length < LOOSE && k < 9000; k++) {
    const p: Vec = [
      lerp(TANK.x0 + 0.22, TANK.x1 - 0.22, hashed(k, 21)),
      lerp(TANK.y0 + 0.2, TANK.y1 - 0.2, hashed(k, 22)),
    ];
    if (
      PLACES.every(
        ([c], i) => far(p, c) > 0.57 && far(p, pocketOf(i, 0.66)) > 0.4,
      ) &&
      out.every(([q]) => far(p, q) > 0.3)
    ) {
      out.push([p, hashed(k, 23) * Math.PI]);
    }
  }
  return out;
})();

/** How much of the stretch from `a` to `b` lies between `i` and `i + 1`. */
const within = (i: number, a: number, b: number): number =>
  ramp(clamp(Math.min(b, i + 1) - Math.max(a, i)), 0.35, 0.65);

/** Each inhibitor's own two numbers, by step; the first is measured and the others an example. */
export const TWICE = 2;
export const pushAt = (step: number): { a: number; b: number } => ({
  a: lerp(1, TWICE, ramp(step, 0.1, 0.9) - ramp(step, 2.1, 2.9)),
  b: lerp(1, TWICE, ramp(step, 1.1, 1.9)),
});

const tank = (s: number, a: number, b: number, step: number): Element[] => {
  const now = shares(s, a, b);
  const n = {
    busy: now.busy * ENZYMES,
    loaded: (now.busy + now.stoppedLoaded) * ENZYMES,
    held: (now.busy + now.stoppedLoaded + now.stopped) * ENZYMES,
  };
  // In the pocket for the first kind, elsewhere for the others.
  const moved = ramp(step, 1.1, 1.6);
  const bodies: Vec[][] = [];
  const idle: Vec[][] = [];
  const inPocket: [Vec, number, number][] = [];
  const made: [Vec, number][] = [];
  const makes: {
    sugars: [number, number, number][];
    others: [number, number, number][];
  } = {
    sugars: [],
    others: [],
  };
  const rivals: [number, number, number][] = [];
  const stoppers: Vec[][] = [];
  ORDER.forEach((i, k) => {
    const [c, face] = PLACES[i]!;
    const busy = within(k, 0, n.busy);
    const loaded = within(k, 0, n.loaded);
    const held = within(k, n.busy, n.held);
    (busy >= 0.5 ? bodies : idle).push(mini(c, RADIUS, face));
    if (loaded > 0.02) {
      inPocket.push([
        pocketOf(i, lerp(0.5, 0.2, smooth(loaded))),
        face + Math.PI / 2,
        smooth(Math.min(1, loaded * 2)),
      ]);
    }
    if (busy > 0.02) {
      const r = 0.085 * smooth(busy);
      const [g, f] = [madeBeside(i, 1), madeBeside(i, -1)];
      makes.sugars.push([g[0], g[1], r]);
      makes.others.push([f[0], f[1], r]);
      made.push([g, busy]);
    }
    if (held > 0.02) {
      const grown = smooth(Math.min(1, held * 2));
      if (moved < 0.99) {
        const p = pocketOf(i, 0.2);
        rivals.push([p[0], p[1], 0.115 * grown * (1 - moved)]);
      }
      if (moved > 0.01) {
        stoppers.push(
          oval(
            pocketOf(i, -0.3),
            0.14 * grown * moved,
            0.14 * grown * moved,
            4,
            face,
          ),
        );
      }
    }
  });
  const free = clamp(s / (MOST / LOOSE), 0, FLOATS.length);
  const floating = FLOATS.flatMap(([p, turn], i): [Vec, number, number][] => {
    const u = ramp(clamp(free - i), 0.35, 0.65);

    return u > 0.02 ? [[p, turn, smooth(u)]] : [];
  });
  const all = (key: string, els: Element[], on: boolean): Element[] =>
    on ? [group({ key }, els)] : [];
  return [
    facets([box(TANK.x0, TANK.y0, TANK.x1, TANK.y1)], AXIS, {
      key: "tank",
      opacity: 0.12,
    }),
    ...sucrose(floating, 0.095, "sucrose"),
    ...all(
      "waiting",
      [facets(idle, HUE.lobe, { key: "waitingBody" })],
      idle.length > 0,
    ),
    ...all(
      "working",
      [facets(bodies, HUE.body, { key: "workingBody" })],
      bodies.length > 0,
    ),
    ...sucrose(inPocket, 0.095, "inPocket"),
    ...all(
      "madeNow",
      [
        dots(makes.sugars, HUE.glucose, { key: "glucoseMade" }),
        dots(makes.others, HUE.fructose, { key: "fructoseMade" }),
      ],
      made.length > 0,
    ),
    ...all(
      "rival",
      [dots(rivals, HUE.fructose, { key: "rivalDots" })],
      rivals.some(([, , r]) => r > 0.005),
    ),
    ...all(
      "stopper",
      [facets(stoppers, HUE.other, { key: "stopperShapes" })],
      stoppers.length > 0,
    ),
  ];
};

const thousands = (x: number): string => {
  const k = Math.round(x / 1000);
  return k === 0 ? "0" : `${k},000`;
};
export const BUSY_SAID = (busy: number): string =>
  `${Math.round(busy * ENZYMES)} of ${ENZYMES} enzymes busy`;
export const MADE_SAID = (busy: number): string =>
  `${thousands(busy * ENZYMES * TURNS)} sucrose split a second`;

const PLOT = { x0: 0.75, x1: 7.2, y0: -2.2, y1: 2.1 };
export const plotted = (s: number, v: number): Vec => [
  lerp(PLOT.x0, PLOT.x1, s / MOST),
  lerp(PLOT.y0, PLOT.y1, v),
];
const speedCurve = (a: number, b: number): Vec[] =>
  Array.from({ length: 61 }, (_, i): Vec => {
    // Closer together where it bends most.
    const s = MOST * (i / 60) * (i / 60);
    return plotted(s, speedAt(s, a, b));
  });

const axes = (): Element[] => [
  lines(
    [
      [
        [PLOT.x0, PLOT.y1 + 0.1],
        [PLOT.x0, PLOT.y0],
        [PLOT.x1, PLOT.y0],
      ],
      ...[20, 40, 60, 80, 100].map((s): Vec[] => [
        plotted(s, 0),
        add(plotted(s, 0), [0, -0.1]),
      ]),
      ...[0.5, 1].map((v): Vec[] => [
        add(plotted(0, v), [-0.1, 0]),
        plotted(0, v),
      ]),
    ],
    0.025,
    { key: "axes" },
  ),
  ...[0, 20, 40, 60, 80, 100].map((s) =>
    word(`s${s}`, `${s}`, add(plotted(s, 0), [0, -0.4]), SMALL),
  ),
  ...[50, 100].map((v) =>
    word(
      `v${v}`,
      `${v}%`,
      add(plotted(0, v / 100), [-0.18, -0.08]),
      SMALL,
      "right",
    ),
  ),
  word(
    "speedAxis",
    "speed, as a share of the top speed",
    [PLOT.x0 - 0.75, 2.5],
    SMALL,
    "left",
  ),
  word("sugarAxis", "sucrose, mM", [(PLOT.x0 + PLOT.x1) / 2, -2.94], SMALL),
];
const dashed = (
  all: readonly (readonly Vec[])[],
  key: string,
  color: string = AXIS,
): Element => lines(all, 0.03, { key, dash: [0.12, 0.1], stroke: color });

const counted = (s: number, a: number, b: number): Element[] => {
  const now = speedAt(s, a, b);
  return [
    word("busySaid", BUSY_SAID(now), [(TANK.x0 + TANK.x1) / 2, -2.62], 0.28),
    word("madeSaid", MADE_SAID(now), [(TANK.x0 + TANK.x1) / 2, -2.95], 0.28),
  ];
};
const marker = (s: number, a: number, b: number): Element[] => {
  const at = plotted(s, speedAt(s, a, b));
  return [
    lines([[plotted(s, 0), add(plotted(s, 0), [0, 0.16])]], 0.07, {
      key: "amount",
      stroke: HUE.body,
    }),
    group({ key: "here" }, [
      dots([[at[0], at[1], 0.14]], HUE.body, { key: "hereDot" }),
    ]),
  ];
};

const speed = (step: number, s: number): Element[] => {
  const read = ramp(step, 0.3, 0.8);
  const x = 2.05;
  const note = (key: string, t: string, y: number): Element =>
    word(key, t, [x, y], SMALL, "left");
  return [
    ...tank(s, 1, 1, 0),
    ...counted(s, 1, 1),
    ...axes(),
    ...shown("readOff", read, () => [
      dashed([[plotted(0, 1), plotted(MOST, 1)]], "topLine"),
      dashed([[plotted(0, 0.5), plotted(KM, 0.5), plotted(KM, 0)]], "halfLine"),
      word("topSaid", "top speed, Vmax", [PLOT.x1, 2.27], SMALL, "right"),
      word(
        "kmSaid",
        "Km: 16.7 mM of sucrose, at half speed",
        [x, -1.9],
        SMALL,
        "left",
      ),
    ]),
    group({ key: "curve" }, [
      strokes([speedCurve(1, 1)], HUE.body, 0.06, { key: "curveLine" }),
    ]),
    group({ key: "measured" }, [
      dots(
        MEASURED.filter(([m]) => m <= MOST).map(([m, v]) => {
          const [px, py] = plotted(m, v / TOP_1913);
          return [px, py, 0.085] as const;
        }),
        HUE.alone,
        { key: "measuredDots" },
      ),
    ]),
    ...marker(s, 1, 1),
    ...shown("dotsSaid", 1 - ramp(step, 1.2, 1.5), () => [
      note("dotsOne", "Small dots: measured by Leonor", -0.55),
      note("dotsTwo", "Michaelis and Maud Menten in 1913", -0.9),
      note("dotsThree", "(two more lie off to the right).", -1.25),
    ]),
    ...shown("writtenOut", ramp(step, 1.45, 1.8), () => [
      math("v = \\frac{V_{\\max}\\,[S]}{K_m + [S]}", {
        key: "michaelisMenten",
        at: [4.6, -0.55],
        size: 0.42,
        align: "center",
        valign: "middle",
        fill: AXIS,
      }),
      note("vSaid", "v: the speed. [S]: how much substrate.", -1.5),
    ]),
    word(
      "tankSketch",
      "Dark enzymes are busy. Two beads together are a sucrose; apart, the glucose and fructose it is split into. Not to scale.",
      [-7.45, -3.28],
      SMALL,
      "left",
    ),
  ];
};

const TABLE: readonly (readonly [string, string])[] = [
  ["Top speed: 100%", "Km: 16.7 mM"],
  ["Top speed: the same", "Km: twice as much"],
  ["Top speed: half", "Km: the same"],
  ["Top speed: half", "Km: half as much"],
];
const WHICH: readonly (readonly [string, string])[] = [
  ["No inhibitor", "The curve as measured."],
  ["58 mM of fructose", "As measured in 1913."],
  ["An example inhibitor", "Made up, to show the kind."],
  ["An example inhibitor", "Made up, to show the kind."],
];
const inhibitors = (step: number, s: number): Element[] => {
  const { a, b } = pushAt(step);
  const some = ramp(step, 0.1, 0.4);
  const half = plotted((a / b) * KM, 0.5 / b);
  const key = (k: number): Element[] =>
    shown(`kind${k}`, only(step, k, 3), () => [
      word("which", WHICH[k]![0], [3.6, -0.95], 0.28, "left"),
      ...(k === 0
        ? []
        : [
            k === 1
              ? dots([[3.38, -0.86, 0.115]], HUE.fructose, {
                  key: "whichShape",
                })
              : facets([oval([3.38, -0.86], 0.14, 0.14, 4)], HUE.other, {
                  key: "whichShape",
                }),
          ]),
      word("whence", WHICH[k]![1], [3.6, -1.27], SMALL, "left"),
      word("topIs", TABLE[k]![0], [3.6, -1.62], SMALL, "left"),
      word("kmIs", TABLE[k]![1], [3.6, -1.95], SMALL, "left"),
    ]);
  return [
    ...tank(s, a, b, step),
    ...counted(s, a, b),
    ...axes(),
    dashed([[plotted(0, 1 / b), plotted(MOST, 1 / b)]], "topLine"),
    dashed([[half, [half[0], PLOT.y0]]], "halfLine"),
    ...shown("without", some, () => [
      strokes([speedCurve(1, 1)], AXIS, 0.045, {
        key: "withoutLine",
        opacity: 0.6,
      }),
      word(
        "withoutSaid",
        "without",
        [PLOT.x1, plotted(0, 0.93)[1]],
        SMALL,
        "right",
      ),
    ]),
    group({ key: "curve" }, [
      strokes([speedCurve(a, b)], HUE.body, 0.06, { key: "curveLine" }),
    ]),
    dots([[half[0], half[1], 0.08]], AXIS, { key: "halfDot" }),
    ...marker(s, a, b),
    ...[0, 1, 2, 3].flatMap(key),
    word(
      "inhibitorSketch",
      "Dark enzymes are busy. Dashed: the top speed, and the sucrose that gives half of it, the Km.",
      [-7.45, -3.28],
      SMALL,
      "left",
    ),
  ];
};

// ----- "conditions" -------------------------------------------------------------------------------------

export const WARMTHS = [5, 37, BEST, 75, 37] as const;
export const warmthAt = (step: number): number =>
  way(
    WARMTHS.map((c, i) => [i, [c, 0]] as const),
    step,
  )[0];
const WARM = { x0: -6.65, x1: -0.75, y0: -2.2, y1: 1.45 };
const warmPoint = (c: number, v: number): Vec => [
  lerp(WARM.x0, WARM.x1, c / WARMEST),
  lerp(WARM.y0, WARM.y1, v),
];
const ACID = { x0: 1.1, x1: 7.2, from: 1, to: 10 };
const acidAt = (ph: number): number =>
  lerp(ACID.x0, ACID.x1, (ph - ACID.from) / (ACID.to - ACID.from));
/** Human pepsin's speed by pH, of its best (C J F and others 2026). */
export const PEPSIN: readonly (readonly [number, number])[] = [
  [2, 1],
  [3, 0.8],
  [4, 0.46],
];
/** Where invertase keeps more than half its speed and is best (Mohandesi 2016), and trypsin is best (Perutka 2018). */
export const INVERTASE_PH = { from: 3, best: 4.8, to: 6.5 };
export const TRYPSIN_PH = { from: 8, to: 9 };
/** The Antarctic bacterium's amylase, in °C (Sočan 2020). */
export const COLD_BEST = { from: 25, to: 30 };

const strand = (c: Vec, r: number): Vec[] =>
  Array.from({ length: 15 }, (_, i): Vec => {
    const t = i / 14;
    return [
      c[0] + r * lerp(-1.05, 1.05, t) + 0.3 * r * libm.sin(t * 13),
      c[1] + r * (0.75 * libm.sin(t * 11 + 0.5) - 0.25 * libm.cos(t * 19)),
    ];
  });
const warm = (step: number): Element[] => {
  const c = warmthAt(step);
  const folded = foldedAt(c);
  const at = warmPoint(c, warmSpeed(c));
  const [whole, loose]: [Vec[][], Vec[][]] = [[], []];
  Array.from({ length: 10 }, (_, i) => {
    const p: Vec = [-6.45 + 0.5 * i, 2.35];
    (folded * 10 - i >= 0.5 ? whole : loose).push(
      folded * 10 - i >= 0.5 ? mini(p, 0.2, Math.PI / 2) : strand(p, 0.2),
    );
  });
  const curve = Array.from({ length: 91 }, (_, i) =>
    warmPoint(i, warmSpeed(i)),
  );
  return [
    ...(whole.length > 0
      ? [
          group({ key: "folded" }, [
            facets(whole, HUE.body, { key: "foldedBody" }),
          ]),
        ]
      : []),
    ...(loose.length > 0
      ? [
          group({ key: "unfolded" }, [
            strokes(loose, HUE.strand, 0.05, { key: "looseChain" }),
          ]),
        ]
      : []),
    word(
      "foldedSaid",
      `${Math.round(folded * 10)} of 10 folded`,
      [-1.6, 2.27],
      SMALL,
      "left",
    ),
    facets(
      [
        box(
          warmPoint(COLD_BEST.from, 0)[0],
          WARM.y0,
          warmPoint(COLD_BEST.to, 0)[0],
          warmPoint(0, 0.62)[1],
        ),
      ],
      HUE.cold,
      { key: "coldLoving", opacity: 0.45 },
    ),
    ...["An Antarctic", "bacterium's is best", "at 25 to 30 °C"].map((s, i) =>
      word(`cold${i}`, s, [warmPoint(27.5, 0)[0], 1.0 - 0.32 * i], SMALL),
    ),
    lines(
      [
        [
          [WARM.x0, WARM.y1 + 0.1],
          [WARM.x0, WARM.y0],
          [WARM.x1, WARM.y0],
        ],
        ...[0, 20, 40, 60, 80].map((t): Vec[] => [
          warmPoint(t, 0),
          add(warmPoint(t, 0), [0, -0.1]),
        ]),
      ],
      0.025,
      { key: "warmAxes" },
    ),
    ...[0, 20, 40, 60, 80].map((t) =>
      word(`t${t}`, `${t}`, add(warmPoint(t, 0), [0, -0.4]), SMALL),
    ),
    word("warmAxis", "°C", [WARM.x1 + 0.05, WARM.y0 - 0.4], SMALL),
    group({ key: "warmCurve" }, [
      strokes([curve], HUE.body, 0.06, { key: "warmLine" }),
    ]),
    word(
      "pigSaid",
      `a pig's: best near ${Math.round(BEST)} °C`,
      [warmPoint(BEST, 0)[0], 1.65],
      SMALL,
    ),
    lines([[warmPoint(c, 0), at]], 0.035, {
      key: "warmDrop",
      stroke: HUE.body,
    }),
    group({ key: "warmHere" }, [
      dots([[at[0], at[1], 0.14]], HUE.body, { key: "warmDot" }),
    ]),
    word(
      "warmSaid",
      "How fast amylase works, by warmth",
      [(WARM.x0 + WARM.x1) / 2, -2.94],
      SMALL,
    ),
  ];
};
const ROWS = { pepsin: 1.35, invertase: -0.1, trypsin: -1.55 } as const;
const ROW = 0.75;
const acid = (): Element[] => {
  const base = (y: number): Vec[] => [
    [ACID.x0, y],
    [ACID.x1, y],
  ];
  const bar = (ph: number, v: number, y: number, w = 0.2): Vec[] =>
    box(acidAt(ph) - w, y, acidAt(ph) + w, y + ROW * v);
  const { from, best, to } = INVERTASE_PH;
  const y = ROWS.invertase;
  return [
    group({ key: "pepsin" }, [
      facets(
        PEPSIN.map(([ph, v]) => bar(ph, v, ROWS.pepsin)),
        HUE.phosphate,
        {
          key: "pepsinBars",
        },
      ),
    ]),
    group({ key: "invertase" }, [
      facets(
        [
          [
            [acidAt(from), y],
            [acidAt(to), y],
            [acidAt(to), y + ROW * 0.5],
            [acidAt(best), y + ROW],
            [acidAt(from), y + ROW * 0.5],
          ],
        ],
        HUE.body,
        { key: "invertaseSpan" },
      ),
    ]),
    group({ key: "trypsin" }, [
      facets(
        [
          box(
            acidAt(TRYPSIN_PH.from),
            ROWS.trypsin,
            acidAt(TRYPSIN_PH.to),
            ROWS.trypsin + ROW,
          ),
        ],
        HUE.carrier,
        { key: "trypsinSpan" },
      ),
    ]),
    lines(
      [
        ...Object.values(ROWS).map(base),
        ...[2, 4, 6, 8, 10].map((ph): Vec[] => [
          [acidAt(ph), -2.2],
          [acidAt(ph), -2.3],
        ]),
        [
          [ACID.x0, -2.2],
          [ACID.x1, -2.2],
        ],
      ],
      0.025,
      { key: "acidAxes" },
    ),
    ...[2, 4, 6, 8, 10].map((ph) =>
      word(`ph${ph}`, `${ph}`, [acidAt(ph), -2.6], SMALL),
    ),
    word("acidSaid", "acid", [ACID.x0, -2.94], SMALL, "left"),
    word("phSaid", "pH", [(ACID.x0 + ACID.x1) / 2, -2.94], SMALL),
    word("alkaliSaid", "alkaline", [ACID.x1, -2.94], SMALL, "right"),
    word(
      "pepsinSaid",
      "pepsin, in the stomach: best near 2",
      [ACID.x1, ROWS.pepsin + 0.9],
      SMALL,
      "right",
    ),
    word(
      "invertaseSaid",
      "invertase, a yeast's: best at 4.8",
      [ACID.x1, ROWS.invertase + 0.9],
      SMALL,
      "right",
    ),
    word(
      "trypsinSaid",
      "trypsin, in the gut: best at 8 to 9",
      [ACID.x0, ROWS.trypsin + 0.9],
      SMALL,
      "left",
    ),
  ];
};
const conditions = (step: number): Element[] => [
  ...warm(step),
  ...acid(),
  word(
    "conditionsSketch",
    "The curve is worked out from measured numbers. On the right, height is the share of its best speed; pH 7 is neutral.",
    [-7.45, -3.28],
    SMALL,
    "left",
  ),
];

// ----- "control" ----------------------------------------------------------------------------------------

/** The isoleucines in a full pile. */
const PILED = 18;
/** How much isoleucine there is, and how many of the first enzyme's four places it fills. */
export const pileAt = (step: number): number =>
  lerp(4 / PILED, 1, ramp(step, 0.1, 0.9)) -
  (15 / PILED) * ramp(step, 2.15, 2.7);
export const filledAt = (step: number): number =>
  ramp(step, 1.35, 1.85) - ramp(step, 2.45, 2.85);
/** Threonine in the picture, in mM: where the enzyme alone is at half speed. */
export const THREONINE = 8;
export const firstSpeed = (step: number): number =>
  lerp(
    chainSpeed(THREONINE, DEAMINASE.alone),
    chainSpeed(THREONINE, DEAMINASE.held),
    filledAt(step),
  );
const FIRST: Vec = [-4.3, -0.5];
const CHAIN_X = [-1.75, -0.1, 1.55, 3.2] as const;
const CHAIN_Y = -0.5;
const PILE: Vec = [6.0, -0.5];

const pileSpots: readonly Vec[] = Array.from({ length: PILED }, (_, i): Vec => {
  const [cx, cy] = [i % 3, Math.floor(i / 3)];
  return [
    PILE[0] + 0.42 * (cx - 1) + 0.06 * (hashed(i, 5) - 0.5),
    PILE[1] - 0.95 + 0.4 * cy + 0.06 * (hashed(i, 6) - 0.5),
  ];
});
const quarter = (k: number): Vec =>
  put([0.62, 0], FIRST, Math.PI / 4 + (k * Math.PI) / 2);
const siteOf = (k: number, far: number): Vec =>
  put([far, 0], FIRST, Math.PI / 4 + (k * Math.PI) / 2);

const control = (step: number): Element[] => {
  const pile = pileAt(step);
  const filled = filledAt(step);
  const now = firstSpeed(step);
  const run = now / chainSpeed(THREONINE, DEAMINASE.alone);
  const back: Vec[] = [
    [PILE[0], 1.05],
    [PILE[0], 2.05],
    [FIRST[0], 2.05],
    [FIRST[0], 1.2],
  ];
  const arrow = (a: Vec, b: Vec): Vec[][] => [
    [a, b],
    [add(b, [-0.12, 0.1]), b, add(b, [-0.12, -0.1])],
  ];
  const gaps: [number, number][] = [
    [-3.1, -2.25],
    [-1.25, -0.6],
    [0.4, 1.05],
    [2.05, 2.7],
    [3.7, 4.95],
  ];
  return [
    group({ key: "threonine" }, [
      dots(
        [-7.0, -6.55, -7.0, -6.55, -6.78].map(
          (x, i) => [x, CHAIN_Y + 0.62 - 0.32 * i, 0.15] as const,
        ),
        HUE.threonine,
        { key: "threonineDots" },
      ),
    ]),
    lines(arrow([-6.2, CHAIN_Y], [-5.6, CHAIN_Y]), 0.04, { key: "inArrow" }),
    ...shown("flow", 0.25 + 0.75 * run, () => [
      lines(
        gaps.flatMap(([a, b]) => arrow([a, CHAIN_Y], [b, CHAIN_Y])),
        0.04,
        {
          key: "flowArrows",
        },
      ),
    ]),
    ...shown("between", run, () => [
      dots(
        gaps
          .slice(0, 4)
          .map(([a, b]) => [(a + b) / 2, CHAIN_Y + 0.32, 0.12] as const),
        HUE.between,
        { key: "betweenDots" },
      ),
    ]),
    group({ key: "firstEnzyme" }, [
      facets(
        [0, 1, 2, 3].map((k) =>
          oval(
            quarter(k),
            lerp(0.6, 0.5, filled),
            lerp(0.6, 0.64, filled),
            28,
            Math.PI / 4 + (k * Math.PI) / 2,
          ),
        ),
        mix(HUE.body, HUE.between, filled * 0.6),
        { key: "firstBody" },
      ),
    ]),
    group({ key: "otherEnzymes" }, [
      facets(
        CHAIN_X.map((x) => mini([x, CHAIN_Y], 0.38, Math.PI)),
        HUE.body,
        {
          key: "otherBodies",
        },
      ),
    ]),
    ...(filled > 0.02
      ? [
          group({ key: "bound" }, [
            dots(
              [0, 1, 2, 3].map((k) => {
                const u = clamp(filled * 4 - k);
                const [x, y] = siteOf(k, lerp(1.7, 1.2, smooth(u)));
                return [x, y, 0.15 * smooth(u)] as const;
              }),
              HUE.isoleucine,
              { key: "boundDots" },
            ),
          ]),
        ]
      : []),
    group({ key: "isoleucine" }, [
      dots(
        pileSpots.flatMap(([x, y], i) => {
          const u = clamp(pile * PILED - i);
          return u > 0.02 ? [[x, y, 0.15 * smooth(u)] as const] : [];
        }),
        HUE.isoleucine,
        { key: "isoleucineDots" },
      ),
    ]),
    ...shown("feedback", 0.25 + 0.75 * ramp(filled, 0, 0.5), () => [
      lines([back], 0.05, {
        key: "feedbackLine",
        stroke: HUE.isoleucine,
      }),
      lines(
        [
          [
            [-4.55, 1.2],
            [-4.05, 1.2],
          ],
        ],
        0.07,
        {
          key: "feedbackBar",
          stroke: HUE.isoleucine,
        },
      ),
    ]),
    word("feedbackSaid", "feedback", [0.7, 2.25], SMALL),
    word("threonineSaid", "threonine", [-6.7, -1.75], SMALL),
    word("firstSaid", "first enzyme: threonine deaminase", [-4.3, -2.2], SMALL),
    word("othersSaid", "four more enzymes", [0.7, -1.3], SMALL),
    word("isoleucineSaid", "isoleucine", [PILE[0], -1.95], SMALL),
    word(
      "firstSpeedSaid",
      now < 0.01
        ? "It works at under 1% of its top speed"
        : `It works at ${Math.round(now * 100)}% of its top speed`,
      [-4.3, -2.6],
      SMALL,
    ),
    word(
      "firstWhen",
      `with 8 mM of threonine${filled >= 0.5 ? ", and isoleucine bound." : ", and no isoleucine bound."}`,
      [-4.3, -2.92],
      SMALL,
    ),
    word(
      "curveSaid",
      "Its curve is S-shaped, so the",
      [1.4, -2.2],
      SMALL,
      "left",
    ),
    word(
      "curveToo",
      "Michaelis-Menten equation doesn't fit it.",
      [1.4, -2.55],
      SMALL,
      "left",
    ),
    word(
      "controlSketch",
      "How many molecules are drawn is a sketch. The two speeds are from measurements on the enzyme alone.",
      [-7.45, -3.28],
      SMALL,
      "left",
    ),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface EnzymeActionBuild {
  readonly shows: EnzymeView;
  readonly step: number;
  readonly substrate: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step, substrate }: EnzymeActionBuild): Element[] => {
  switch (shows) {
    case "cycle":
      return cycle(step);
    case "energy":
      return energy(step);
    case "speed":
      return speed(step, substrate);
    case "inhibitors":
      return inhibitors(step, substrate);
    case "conditions":
      return conditions(step);
    default:
      return control(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "enzyme",
  "substrates",
  "waiting",
  "working",
  "folded",
  "firstEnzyme",
  "otherEnzymes",
  "sucrose",
  "pepsin",
  "invertase",
  "trypsin",
];
const INKED = [
  "bigHalf",
  "smallHalf",
  "ring",
  "waitingBody",
  "workingBody",
  "foldedBody",
  "firstBody",
  "otherBodies",
  "holder",
  "glucoseHalf",
  "invertaseSpan",
  "pepsinBars",
  "trypsinSpan",
];
export const drawEnzymeAction = (b: EnzymeActionBuild): Element[] => [
  group(
    { key: "enzymeAction", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const ENZYME_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function enzymeAnchors(b: EnzymeActionBuild): Record<string, Vec> {
  const { shows, step, substrate: s } = b;
  switch (shows) {
    case "cycle":
      return {
        bigHalf: placed([1.6, -1.6]),
        smallHalf: placed([0.6, 1.2]),
        activeSite: placed([1.35, -0.42]),
        lockAndKey: [2.4, 1.3],
        inducedFit: [2.6, -1.65],
      };
    case "energy":
      return {
        alone: [along(LEVEL.top), kJ(ENERGY.alone)],
        ...(step >= 0.8
          ? { withEnzyme: [along(LEVEL.top), kJ(ENERGY_TOP)] as Vec }
          : {}),
        halves: [along(0.86), kJ(ENERGY.end) + 0.28],
      };
    case "speed":
    case "inhibitors": {
      const { a, b: up } = shows === "speed" ? { a: 1, b: 1 } : pushAt(step);
      const busy = Math.round(speedAt(s, a, up) * ENZYMES);
      const back = (i: number): Vec => pocketOf(i, -0.12);
      return {
        here: plotted(s, speedAt(s, a, up)),
        curve: plotted(70, speedAt(70, a, up)),
        ...(busy > 0 ? { working: back(ORDER[0]!) } : {}),
        ...(busy < ENZYMES ? { waiting: back(ORDER.at(-1)!) } : {}),
      };
    }
    case "conditions":
      return {
        warmCurve: warmPoint(50, warmSpeed(50)),
        coldLoving: warmPoint(27.5, 0.4),
        pepsin: [acidAt(2), ROWS.pepsin + 0.4],
        invertase: [acidAt(4.8), ROWS.invertase + 0.3],
        trypsin: [acidAt(8.5), ROWS.trypsin + 0.4],
      };
    default:
      return {
        threonine: [-6.78, CHAIN_Y + 0.62 - 1.28],
        firstEnzyme: FIRST,
        otherEnzymes: [CHAIN_X[1] + 0.15, CHAIN_Y],
        isoleucine: pileSpots[1]!,
      };
  }
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: EnzymeView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  bigHalf: VIEW("cycle", ", the default"),
  smallHalf: VIEW("cycle", ", the default"),
  activeSite: VIEW("cycle", ", the default, at steps 0 and 4"),
  glucose: VIEW("cycle", " until step 2"),
  atp: VIEW("cycle", " until step 2"),
  glucosePhosphate: VIEW("cycle", " at steps 2 and 3"),
  adp: VIEW("cycle", " at steps 2 and 3"),
  nextGlucose: VIEW("cycle", " at step 4"),
  lockAndKey: VIEW("cycle", ", the default"),
  inducedFit: VIEW("cycle", ", the default"),
  alone: VIEW("energy"),
  withEnzyme: VIEW("energy", " from step 1"),
  levels: VIEW("energy", " at step 2"),
  halves: VIEW("energy"),
  curve: VIEW("speed", ', and with "inhibitors"'),
  measured: VIEW("speed"),
  here: VIEW("speed", ', and with "inhibitors"'),
  working: VIEW("speed", ', and with "inhibitors", with enough "substrate"'),
  waiting: VIEW("speed", ', and with "inhibitors"'),
  readOff: VIEW("speed", " from step 1"),
  writtenOut: VIEW("speed", " at step 2"),
  rival: VIEW("inhibitors", " at step 1"),
  stopper: VIEW("inhibitors", " at steps 2 and 3"),
  warmCurve: VIEW("conditions"),
  coldLoving: VIEW("conditions"),
  folded: VIEW("conditions", " until step 2"),
  unfolded: VIEW("conditions", " at step 3"),
  pepsin: VIEW("conditions"),
  invertase: VIEW("conditions"),
  trypsin: VIEW("conditions"),
  threonine: VIEW("control"),
  firstEnzyme: VIEW("control"),
  otherEnzymes: VIEW("control"),
  isoleucine: VIEW("control"),
  bound: VIEW("control", " at step 2"),
  feedback: VIEW("control"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "cycle" one enzyme closes around its substrate, changes it and is ready again; "energy" the hill with and without an enzyme; "speed" twenty enzymes beside the curve of speed against substrate; "inhibitors" the same with each kind of inhibitor; "conditions" warmth and pH; "control" an end product that slows the first enzyme of its chain. */
  shows: z.enum(ENZYME_VIEWS).default("cycle"),
  /** "cycle": 0 open, 1 closed around the glucose, 2 the change, 3 products leave, 4 ready again. "energy": 0 alone, 1 with the enzyme, 2 what stays the same. "speed": 0 the curve, 1 Vmax and Km, 2 the equation. "inhibitors": 0 none, 1 competitive, 2 noncompetitive, 3 uncompetitive. "conditions": 0 cold, 1 37 °C, 2 the fastest, 3 unfolded, 4 pH. "control": 0 running, 1 the product piles up, 2 it stops the first enzyme, 3 it lets go. The first unless given. */
  step: z.number().default(0),
  /** How much sucrose, 0 to 100 mM, with "speed" and "inhibitors": it moves the enzymes, the count and the point on the curve together. 16.7, the Km, unless given. */
  substrate: z.number().min(0).max(MOST).optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): EnzymeActionBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  if (
    p.substrate !== undefined &&
    p.shows !== "speed" &&
    p.shows !== "inhibitors"
  ) {
    throw new RenderError(
      `"substrate" goes with "shows": "speed" or "inhibitors", and not "${p.shows}"`,
      "substrate",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    substrate: p.substrate ?? KM,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const EnzymeAction = component({
  describe:
    "How enzymes work: a pocket that closes around its substrate, a lower hill to climb, speed against substrate with Vmax and Km, inhibitors, warmth and pH, and feedback in a cell.",
  props,
  presets: "asset",
  render: (p: Props) => drawEnzymeAction(buildOf(p)),
  anchors: (p: Props) => enzymeAnchors(buildOf(p)),
  bounds: () => ENZYME_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawEnzymeAction(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
