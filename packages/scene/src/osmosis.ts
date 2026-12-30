/**
 * Osmosis (notebooks/assets.md, "Osmosis"), in five views, by "shows":
 *
 * - "crossing": water on both sides of a membrane, one molecule at a
 *   time: water alone (0), with sugar on one side (1), and one molecule
 *   followed (2);
 * - "balance": a U-tube whose level climbs (0) until the pressure stops
 *   it (1), what that pressure is for real sugar water (2), and what a
 *   harder push does (3);
 * - "beside": diffusion beside osmosis (0), and how they differ (1);
 * - "cells": a red blood cell and a plant cell in water less salty than
 *   inside, the same, and saltier: put in (0), after (1), named (2);
 * - "life": a wilting plant (0), salted cucumber (1), and why seawater
 *   doesn't help thirst (2).
 *
 * The first three are one simulation (osmosis-tank.ts), which "time",
 * 0 to 100, plays. Every number and level in them is counted from the
 * molecules drawn. The cells are Cell's own, by its "osmosis".
 */

import { dots, facets, putAll, ramp, soft } from "./cell-geom.ts";
import { lined, unnamed } from "./cell-draw.ts";
import { cellBuild, drawCell } from "./cell.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, math, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import type { Now, Run, TankSetup } from "./osmosis-tank.ts";
import { silhouetteOf } from "./anatomy.ts";
import { TICKS, nowOf, reachOf, restOf, runOf } from "./osmosis-tank.ts";
import { hashed, oval } from "./plant-geom.ts";
import { Plant } from "./plant.ts";
import { drawnKeys } from "./unseen.ts";

export const OSMOSIS_VIEWS = [
  "crossing",
  "balance",
  "beside",
  "cells",
  "life",
] as const;
export type OsmosisView = (typeof OSMOSIS_VIEWS)[number];
export const LAST: Readonly<Record<OsmosisView, number>> = {
  crossing: 2,
  balance: 3,
  beside: 1,
  cells: 2,
  life: 2,
};
/** The views "time" plays. */
export const PLAYED: readonly OsmosisView[] = ["crossing", "balance", "beside"];

export const HUE = {
  bath: "#d3e7f4",
  water: "#3d8bc9",
  solute: "#e08a2e",
  followed: "#c0392b",
  membrane: "#7d6a5a",
  glass: "#9aa3ab",
  cucumber: "#d9e8b4",
  rind: "#4f7f3a",
  seed: "#f3f1d6",
  salt: "#f7f5ef",
  urine: "#e3c34a",
  sea: "#5fa3c4",
  piston: "#8a8f98",
  pot: "#b5694a",
} as const;

const SMALL = 0.25;

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<Record<OsmosisView, readonly Said[]>> = {
  crossing: [
    [
      "Water crosses both ways, by chance",
      "This membrane has pores that let water through. Every molecule moves at random, and some meet a pore.",
      "With water alone on both sides, about as many cross each way, and the levels stay about even.",
    ],
    [
      "Now with sugar on one side",
      "Sugar is too big for the pores, and bounces back. It takes places where water would be,",
      "so less water meets the pores from its side, and more comes in than goes out. That is osmosis.",
    ],
    [
      "No molecule is pulled",
      "Here is the way one water molecule went. It wanders, and crosses whenever it happens to meet a pore.",
      "Salt or sugar doesn't call the water over. The flow is only what is left when you count them all.",
    ],
  ],
  balance: [
    [
      "The side with sugar rises",
      "The same thing in a U-shaped tube: pure water on the left, sugar water on the right.",
      "More water crosses to the right than comes back, so the right side climbs.",
    ],
    [
      "What stops it: pressure",
      "The taller side presses down harder, which makes it harder for water to come in there.",
      "In time, as many cross each way. They never stop crossing, but the level holds, give or take a few.",
    ],
    [
      "How hard is that push?",
      "The pressure that just stops it is the osmotic pressure. It goes by how many are dissolved, not by what.",
      "Even weak sugar water, 1%, pushes at about two thirds of an atmosphere.",
    ],
    [
      "Push harder, and it goes backward",
      "Press on the sugar side with more than that, and more water leaves it than comes in.",
      "This is reverse osmosis. It is one way to get fresh water out of salty water.",
    ],
  ],
  beside: [
    [
      "Diffusion and osmosis, side by side",
      "Both start the same, with sugar on the right. Only the pores differ: wide on the left, narrow on the right.",
      "Everything moves at random in both.",
    ],
    [
      "What is the same, and what is not",
      "Diffusion is anything spreading out by chance. Here the sugar spreads until it is about even.",
      "Osmosis is the net flow of water across a membrane that holds the dissolved ones back.",
    ],
  ],
  cells: [
    [
      "Cells put into three kinds of water",
      "A cell's membrane lets water through and holds most of what is dissolved, so it can gain or lose water.",
      "Inside, all of these are alike. The orange dots are what is dissolved outside.",
    ],
    [
      "The water moves, and the cells change",
      "On the left more water goes in than out; in the middle, as much each way; on the right, more goes out.",
      "A red cell has only its thin membrane. A plant cell has a stiff wall around that too.",
    ],
    [
      "What it is called, and how far it goes",
      "A red cell's membrane hardly stretches: too full, it bursts. The plant's wall pushes back, and the cell is firm.",
      "In salty water the red cell shrivels, and the plant cell's membrane comes away from its wall: plasmolysis.",
    ],
  ],
  life: [
    [
      "Why a dry plant wilts",
      "A soft stem and its leaves stand up because their cells are full and press on their walls: turgor.",
      "When the leaves lose more water than the roots bring, the cells go limp, and so does the plant.",
    ],
    [
      "Why salt makes a cucumber weep",
      "Salt dissolves in the wet surface, which is now far saltier than the cells beneath.",
      "More water leaves the cells than comes in, and the slice goes soft. Salting and pickling both use this.",
    ],
    [
      "Why seawater doesn't help thirst",
      "Seawater is about 3.5% salt. A person's kidneys can't make urine that salty, so to be rid of the salt",
      "the body must give more water than it drank. Its blood turns saltier too, so its cells lose water.",
    ],
  ],
};

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));

const written = (shows: OsmosisView, step: number): Element[] =>
  SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
const footer = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");

/** A straight arrow from `a` to `b`, its shaft `w` wide. */
const arrow = (
  a: Vec,
  b: Vec,
  w: number,
  fill: string,
  key: string,
): Element => {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const head = Math.min(2.1 * w, 0.6 * long);
  return facets(
    [
      putAll(
        [
          [0, -w / 2],
          [long - head, -w / 2],
          [long - head, -1.25 * w],
          [long, 0],
          [long - head, 1.25 * w],
          [long - head, w / 2],
          [0, w / 2],
        ],
        a,
        libm.atan2(b[1] - a[1], b[0] - a[0]),
      ),
    ],
    fill,
    { key },
  );
};

// ----- The molecules --------------------------------------------------------------------------------------

/** A tank wide open at the top, or a tube, and how big its molecules are drawn. */
interface Vessel {
  readonly setup: TankSetup;
  /** The middle of the membrane's foot. */
  readonly foot: Vec;
  readonly r: number;
  readonly R: number;
  /** Half how thick the membrane is. */
  readonly thick: number;
  /** How high the sides stand. */
  readonly high: number;
}
/** How far a molecule's middle stands off the membrane's when it touches it. */
const offOf = (v: Vessel): number => v.thick + v.r;

const TANK_PORES = [0.25, 0.75, 1.25, 1.75, 2.25, 2.75, 3.25, 3.75];
const CROSSING = {
  shape: "tank",
  span: 3.75,
  density: 10,
  pores: TANK_PORES,
  pore: 0.13,
  lift: 0.25,
} as const;
const crossingTank = (setup: TankSetup): Vessel => ({
  setup,
  foot: [-3.35, -2.72],
  r: 0.085,
  R: 0.165,
  thick: 0.07,
  high: 5.0,
});
export const PLAIN = crossingTank({
  ...CROSSING,
  water: [120, 120],
  solute: [0, 0],
  seed: 8,
});
export const SUGAR = crossingTank({
  ...CROSSING,
  water: [120, 76],
  solute: [0, 44],
  seed: 7,
});

const TUBE = {
  shape: "tube",
  span: 1,
  density: 24,
  pores: [0.18, 0.5, 0.82],
  pore: 0.105,
  lift: 0.23,
} as const;
const utube = (setup: TankSetup): Vessel => ({
  setup,
  foot: [-4.25, -2.72],
  r: 0.062,
  R: 0.12,
  thick: 0.1,
  high: 4.6,
});
export const RISING = utube({
  ...TUBE,
  water: [105, 65],
  solute: [0, 40],
  seed: 8,
});
export const PRESSED = utube({
  ...TUBE,
  water: [85, 85],
  solute: [0, 40],
  press: 0.8,
  seed: 2,
});

const PAIR = {
  shape: "tank",
  span: 2.75,
  density: 12,
  pores: [0.35, 0.95, 1.55, 2.15, 2.75],
  lift: 0.25,
  water: [70, 42],
  solute: [0, 28],
} as const;
const pairAt = (x: number, setup: TankSetup): Vessel => ({
  setup,
  foot: [x, -1.0],
  r: 0.08,
  R: 0.15,
  thick: 0.08,
  high: 3.5,
});
export const SPREADING = pairAt(-3.95, {
  ...PAIR,
  pore: 0.21,
  wide: true,
  seed: 4,
});
export const HELD = pairAt(3.95, { ...PAIR, pore: 0.12, seed: 1 });

/** The U-tube's middle line, from the membrane out: flat, around the bend and up. */
const FLAT = 0.95;
const BEND = 0.95;
const TURN = (Math.PI / 2) * BEND;
/** A point `s` along the tube from the membrane and `u` across it, from its outer side, on the right. */
const inTube = (s: number, u: number): Vec => {
  const w = TUBE.span;
  if (s <= FLAT) {
    return [s, u];
  }
  if (s <= FLAT + TURN) {
    const a = (s - FLAT) / BEND;
    const q = BEND + w / 2 - u;
    return [FLAT + q * libm.sin(a), BEND + w / 2 - q * libm.cos(a)];
  }
  return [FLAT + BEND + w / 2 - u, BEND + w / 2 + s - FLAT - TURN];
};
/** Where a molecule is drawn: `x` from the middle of the membrane, less than 0 on the left, and `y` along it. */
export const placeOf = (v: Vessel, [x, y]: Vec): Vec => {
  const [fx, fy] = v.foot;
  if (v.setup.shape === "tank") {
    return [fx + x, fy + v.r + y];
  }
  const m = v.r;
  const [px, py] = inTube(Math.abs(x), m + y * (1 - (2 * m) / TUBE.span));
  return [fx + (x < 0 ? -px : px), fy + py];
};
/** How high a side stands with so many in it: a tank's from its floor, a tube's up its arm. */
export const levelOf = (v: Vessel, n: number): number => {
  const far = reachOf(v.setup, n) + 2 * v.r;
  return v.setup.shape === "tank"
    ? v.foot[1] + far
    : v.foot[1] + BEND + TUBE.span / 2 + far + v.thick - FLAT - TURN;
};

export const playedAt = (v: Vessel, time: number): Now =>
  nowOf(runOf(v.setup), time, offOf(v));
export const manyOn = (n: Now, side: 0 | 1): number =>
  n.water[side] + n.solute[side];

/** What the glass holds, each side to its level. */
const liquid = (v: Vessel, n: Now): Element => {
  const [fx, fy] = v.foot;
  const sides = ([0, 1] as const).map((side): Vec[] => {
    const top = levelOf(v, n.held[side]);
    const way = side === 0 ? -1 : 1;
    if (v.setup.shape === "tank") {
      const x = fx + way * (v.setup.span + offOf(v) + v.r);
      return box(Math.min(fx, x), fy, Math.max(fx, x), top);
    }
    const up = top - (fy + BEND + TUBE.span / 2) + FLAT + TURN;
    const along = [
      ...Array.from({ length: 25 }, (_, i) => FLAT + (TURN * i) / 24),
      up,
    ];
    return [
      ...[0, ...along].map((s) => inTube(s, 0)),
      ...[0, ...along].toReversed().map((s) => inTube(s, TUBE.span)),
    ].map(([x, y]): Vec => [fx + way * x, fy + y]);
  });
  return facets(sides, HUE.bath, { key: "liquid" });
};
/** The glass that holds it. */
const glass = (v: Vessel): Element => {
  const [fx, fy] = v.foot;
  const top = fy + v.high;
  if (v.setup.shape === "tank") {
    const w = v.setup.span + offOf(v) + v.r;
    return lines(
      [
        [
          [fx - w, top],
          [fx - w, fy],
          [fx + w, fy],
          [fx + w, top],
        ],
      ],
      0.06,
      { key: "glass", stroke: HUE.glass },
    );
  }
  const up = v.high - BEND - TUBE.span / 2 + FLAT + TURN;
  const wall = (u: number): Vec[] => {
    const one = [
      ...Array.from({ length: 25 }, (_, i) => FLAT + (TURN * i) / 24),
      up,
    ].map((s) => inTube(s, u));
    return [
      ...one.toReversed().map(([x, y]): Vec => [fx - x, fy + y]),
      ...one.map(([x, y]): Vec => [fx + x, fy + y]),
    ];
  };
  return lines([wall(0), wall(TUBE.span)], 0.06, {
    key: "glass",
    stroke: HUE.glass,
  });
};
/** The membrane, open at its pores. */
const membrane = (v: Vessel): Element => {
  const [fx, fy] = v.foot;
  const { setup } = v;
  const tank = setup.shape === "tank";
  const long = tank ? v.high - 0.15 : TUBE.span;
  const at = (y: number): number =>
    tank ? v.r + y : v.r + y * (1 - (2 * v.r) / TUBE.span);
  const cuts = setup.pores
    .filter((p) => at(p) + setup.pore < long)
    .flatMap((p) => [at(p) - setup.pore, at(p) + setup.pore]);
  const ends = [0, ...cuts, long];
  return facets(
    Array.from({ length: ends.length / 2 }, (_, i) =>
      box(
        fx - v.thick,
        fy + Math.max(0, ends[2 * i]!),
        fx + v.thick,
        fy + Math.max(0.001, ends[2 * i + 1]!),
      ),
    ).filter(([a, , c]) => c![1] - a![1] > 0.005),
    HUE.membrane,
    { key: "poredWall" },
  );
};
const molecules = (v: Vessel, n: Now, run: Run): Element[] => {
  // A big one's middle keeps farther from the walls it touches.
  const more = v.R - v.r;
  const at = n.at.map(([x, y], i): Vec => {
    if (i < run.waters) {
      return placeOf(v, [x, y]);
    }
    const side = x < 0 ? 0 : 1;
    const { shape, wide } = v.setup;
    const long =
      shape === "tank" ? reachOf(v.setup, n.held[side]) : v.setup.span;
    const near = v.thick + v.R;
    const far =
      shape === "tank" ? v.setup.span + v.thick + v.r - more : Infinity;
    const off =
      (side === 0 ? -1 : 1) *
      Math.min(far, Math.max(wide === true ? 0 : near, Math.abs(x)));
    return placeOf(v, [off, Math.min(long - more, Math.max(more, y))]);
  });
  return [
    dots(
      at.slice(0, run.waters).map(([x, y]) => [x, y, v.r] as const),
      HUE.water,
      { key: "water" },
    ),
    ...(run.waters === run.many
      ? []
      : [
          dots(
            at.slice(run.waters).map(([x, y]) => [x, y, v.R] as const),
            HUE.solute,
            { key: "solute" },
          ),
        ]),
  ];
};
const vessel = (v: Vessel, n: Now): Element[] => [
  liquid(v, n),
  membrane(v),
  ...molecules(v, n, runOf(v.setup)),
  glass(v),
];

// ----- "crossing" -----------------------------------------------------------------------------------------

/**
 * The water molecule followed: the one that crosses most often, of those
 * never higher on the left than its level stands at its lowest, so that
 * no part of its way is left hanging over the water.
 */
export const followed = (run: Run): number => {
  const { setup, many, waters, across, along, left } = run;
  const low = reachOf(setup, Math.min(...left.slice(0, TICKS + 1)));
  let [best, most] = [0, -1];
  for (let i = 0; i < waters; i++) {
    let n = 0;
    let top = 0;
    for (let t = 0; t <= TICKS; t++) {
      const x = across[t * many + i]!;
      if (x < 0) {
        top = Math.max(top, along[t * many + i]!);
      }
      n += Number(t > 0 && x < 0 !== across[(t - 1) * many + i]! < 0);
    }
    if (top <= low && n > most) {
      [best, most] = [i, n];
    }
  }
  return best;
};
const wander = (v: Vessel, time: number): Element[] => {
  const run = runOf(v.setup);
  const i = followed(run);
  const steps = Math.floor((time / 100) * TICKS);
  const at = (t: number): Vec =>
    placeOf(v, nowOf(run, (100 * t) / TICKS, offOf(v), i).at[0]!);
  const way = Array.from({ length: Math.floor(steps / 3) + 1 }, (_, k) =>
    at(3 * k),
  );
  const now = placeOf(v, nowOf(run, time, offOf(v), i).at[0]!);
  return [
    lines([[...way, now]], 0.045, { key: "wayLine", stroke: HUE.followed }),
    dots([[now[0], now[1], 0.13]], HUE.followed, { key: "followedOne" }),
  ];
};

const COUNT_X = 1.45;
/** What has crossed, and what is on each side, counted. */
const tally = (n: Now): Element[] => {
  const net = n.toRight - n.toLeft;
  const x = COUNT_X;
  const row = (key: string, y: number, w: number, right: boolean): Element => {
    const [a, b]: [Vec, Vec] = [
      [x, y + 0.1],
      [x + 0.75, y + 0.1],
    ];
    return right
      ? arrow(a, b, w, HUE.water, key)
      : arrow(b, a, w, HUE.water, key);
  };
  const wide = (c: number): number =>
    0.08 + (0.12 * c) / Math.max(1, n.toRight, n.toLeft);
  return [
    word(
      "crossedSaid",
      "Water that has crossed so far",
      [x, 2.0],
      0.28,
      "left",
    ),
    row("rightArrow", 1.42, wide(n.toRight), true),
    word("toRight", `${n.toRight} to the right`, [x + 1.0, 1.42], 0.32, "left"),
    row("leftArrow", 0.86, wide(n.toLeft), false),
    word("toLeft", `${n.toLeft} to the left`, [x + 1.0, 0.86], 0.32, "left"),
    word(
      "net",
      net === 0
        ? "the same each way"
        : `${Math.abs(net)} more to the ${net > 0 ? "right" : "left"}`,
      [x + 1.0, 0.36],
      0.28,
      "left",
    ),
    word("nowSaid", "On each side now", [x, -0.42], 0.28, "left"),
    ...[
      ["left", 0],
      ["right", 1],
    ].map(([side, i]) =>
      word(
        `${side}Holds`,
        `${side}: ${n.water[i as 0 | 1]} water${n.solute[0] + n.solute[1] === 0 ? "" : `, ${n.solute[i as 0 | 1]} sugar`}`,
        [x, -0.86 - 0.42 * (i as number)],
        0.28,
        "left",
      ),
    ),
  ];
};
const crossing = (step: number, time: number): Element[] => {
  // One goes before the other comes, the glass staying.
  const plain = 1 - ramp(step, 0.15, 0.42);
  const sweet = ramp(step, 0.55, 0.85);
  const [a, b] = [playedAt(PLAIN, time), playedAt(SUGAR, time)];
  return [
    ...shown("waterAlone", plain, () => [...vessel(PLAIN, a), ...tally(a)]),
    ...shown("withSugar", sweet, () => [...vessel(SUGAR, b), ...tally(b)]),
    ...shown("followed", ramp(step, 1.45, 1.8), () => wander(SUGAR, time)),
    ...shown("sugarKey", sweet, () => [
      dots([[COUNT_X + 0.12, -2.02, 0.165]], HUE.solute, { key: "sugarDot" }),
      word("sugarIs", "sugar", [COUNT_X + 0.42, -2.1], SMALL, "left"),
    ]),
    dots([[COUNT_X + 1.62, -2.02, 0.085]], HUE.water, { key: "waterDot" }),
    word("waterIs", "water", [COUNT_X + 1.84, -2.1], SMALL, "left"),
    footer(
      "crossingSketch",
      step < 0.5
        ? "A model, counted as it runs. Real molecules are far smaller, faster and more, and real pores are narrower."
        : "A simple model. In real pores the membrane's push on the sugar drives water through as a stream, to the same balance.",
    ),
  ];
};

// ----- "balance" ------------------------------------------------------------------------------------------

const PLOT = { x0: 0.75, x1: 7.2, y0: -2.35, y1: 1.75 } as const;
/** The most the right side stands above the left on the chart, in the tube's units. */
const TALL = 2.9;
const LOW = -1.9;
export const plotted = (time: number, d: number): Vec => [
  lerp(PLOT.x0, PLOT.x1, time / 100),
  lerp(PLOT.y0, PLOT.y1, (d - LOW) / (TALL - LOW)),
];
/** How much higher the right side stands. */
export const higher = (v: Vessel, n: Now): number =>
  levelOf(v, n.held[1]) - levelOf(v, n.held[0]);
export const restHigher = (v: Vessel): number => {
  const { water, solute } = v.setup;
  const l = restOf(v.setup);
  return (
    levelOf(v, water[0] + water[1] - l + solute[1]) - levelOf(v, l + solute[0])
  );
};
const chart = (v: Vessel, time: number): Element[] => {
  const run = runOf(v.setup);
  const n = Math.floor(time);
  const heights = Array.from({ length: n + 1 }, (_, t): Vec =>
    plotted(t, higher(v, nowOf(run, t, offOf(v)))),
  );
  const now = plotted(time, higher(v, playedAt(v, time)));
  const rest = restHigher(v);
  const y = plotted(0, rest)[1];
  const dash = 0.16;
  return [
    lines(
      [
        [
          [PLOT.x0, PLOT.y1],
          [PLOT.x0, PLOT.y0],
        ],
        [plotted(0, 0), plotted(100, 0)],
      ],
      0.035,
      { key: "axes" },
    ),
    lines(
      Array.from({ length: 21 }, (_, i): Vec[] => {
        const x = PLOT.x0 + i * 2 * dash;
        return [
          [x, y],
          [Math.min(PLOT.x1, x + dash), y],
        ];
      }),
      0.03,
      { key: "restLine" },
    ),
    lines([[...heights, now]], 0.055, { key: "heightLine", stroke: HUE.water }),
    dots([[now[0], now[1], 0.1]], HUE.water, { key: "heightNow" }),
    word("timeIs", "time", [PLOT.x1, plotted(0, 0)[1] - 0.32], SMALL, "right"),
    word(
      "evenIs",
      "level",
      [PLOT.x0 - 0.1, plotted(0, 0)[1] - 0.08],
      SMALL,
      "right",
    ),
    word(
      "heightIs",
      "how much higher the right side stands",
      [PLOT.x0 - 0.1, PLOT.y1 + 0.22],
      SMALL,
      "left",
    ),
  ];
};
/** What crossed in the last fifth of the run, each way. */
export const lately = (v: Vessel, time: number): readonly [number, number] => {
  const [a, b] = [playedAt(v, Math.max(0, time - 25)), playedAt(v, time)];
  return [b.toRight - a.toRight, b.toLeft - a.toLeft];
};
/** Pfeffer's 1% sugar water, as van 't Hoff gave it, and the column of water that weighs as much, in meters. */
export const ATMOSPHERE = 101_325;
export const ONE_PERCENT = 2 / 3;
export const COLUMN = (ONE_PERCENT * ATMOSPHERE) / (1000 * 9.81);

const balance = (step: number, time: number): Element[] => {
  const press = ramp(step, 2.55, 2.85);
  const before = 1 - ramp(step, 2.15, 2.42);
  const real = ramp(step, 1.55, 1.85) * before;
  const [a, b] = [playedAt(RISING, time), playedAt(PRESSED, time)];
  const v = RISING;
  const [fx] = v.foot;
  const armX = FLAT + BEND;
  const top = levelOf(PRESSED, b.held[1]);
  const [r, l] = lately(RISING, time);
  return [
    ...shown("rising", before, () => [
      ...vessel(RISING, a),
      ...shown("heightMark", ramp(step, 0.45, 0.8), () => {
        const [lo, hi] = [levelOf(v, a.held[0]), levelOf(v, a.held[1])];
        const x = fx + armX + 0.78;
        return [
          lines(
            [
              [
                [fx - armX - 0.5, lo],
                [x + 0.1, lo],
              ],
              [
                [fx + armX + 0.5, hi],
                [x + 0.1, hi],
              ],
            ],
            0.025,
            { key: "levelLines" },
          ),
          ...(hi - lo > 0.3
            ? [arrow([x, hi], [x, lo + 0.02], 0.09, AXIS, "pressing")]
            : []),
        ];
      }),
    ]),
    ...shown("pressed", press, () => [
      ...vessel(PRESSED, b),
      facets(
        [
          box(fx + armX - 0.46, top, fx + armX + 0.46, top + 0.2),
          box(fx + armX - 0.07, top + 0.2, fx + armX + 0.07, top + 0.42),
        ],
        HUE.piston,
        { key: "piston" },
      ),
      arrow(
        [fx + armX, top + 1.02],
        [fx + armX, top + 0.47],
        0.18,
        HUE.piston,
        "push",
      ),
    ]),
    ...shown("riseChart", 1 - ramp(step, 1.15, 1.42), () => [
      ...chart(RISING, time),
      word(
        "restSaid",
        "Dashed: where as many should cross each way.",
        [PLOT.x0 + 0.15, plotted(0, -0.95)[1]],
        SMALL,
        "left",
      ),
      ...shown("lately", only(step, 1, 3), () => [
        word(
          "latelySaid",
          `In the last quarter of the run, ${r} crossed`,
          [PLOT.x0 + 0.15, plotted(0, -1.4)[1]],
          SMALL,
          "left",
        ),
        word(
          "latelyToo",
          `to the right, and ${l} to the left.`,
          [PLOT.x0 + 0.15, plotted(0, -1.75)[1]],
          SMALL,
          "left",
        ),
      ]),
    ]),
    ...shown("pressChart", press, () => [
      ...chart(PRESSED, time),
      word(
        "pressedSaid",
        "The right side falls. What",
        [PLOT.x1, plotted(0, 2.35)[1]],
        SMALL,
        "right",
      ),
      word(
        "pressedToo",
        "gathers on the left is water alone.",
        [PLOT.x1, plotted(0, 2.0)[1]],
        SMALL,
        "right",
      ),
    ]),
    ...shown("howHard", real, realPush),
    footer(
      "balanceSketch",
      step < 1.5
        ? "The tube and the chart are one run of the same model. In a real tube even weak sugar water climbs for meters."
        : step < 2.5
          ? "Measured by Wilhelm Pfeffer in 1877. The height is worked out from it, for a column of water."
          : "The same model with a push on the right. Making fresh water from seawater takes far more pressure.",
    ),
  ];
};
/** How high real sugar water would push a column of water, beside a person. */
const realPush = (): Element[] => {
  const [x, foot] = [1.05, -2.55];
  const m = 0.6;
  const tall = COLUMN * m;
  const person: Vec = [x + 1.1, foot];
  const [px, py] = person;
  const h = 1.7 * m;
  return [
    facets([box(x - 0.2, foot, x + 0.2, foot + tall)], HUE.water, {
      key: "column",
    }),
    lines(
      [
        [
          [x - 0.5, foot],
          [x + 1.6, foot],
        ],
      ],
      0.035,
      { key: "floor" },
    ),
    soft(
      [
        oval([px, py + 0.92 * h], 0.075 * h, 0.09 * h, 14),
        oval([px, py + 0.62 * h], 0.12 * h, 0.21 * h, 14),
        oval([px - 0.055 * h, py + 0.22 * h], 0.05 * h, 0.23 * h, 12),
        oval([px + 0.055 * h, py + 0.22 * h], 0.05 * h, 0.23 * h, 12),
      ],
      AXIS,
      { key: "person" },
    ),
    word(
      "columnIs",
      `about ${Math.round(COLUMN)} m of water`,
      [x + 0.4, foot + tall - 0.35],
      0.28,
      "left",
    ),
    math("\\Delta P = R\\,T\\,\\Delta c", {
      key: "vantHoff",
      at: [5.35, 0.35],
      size: 0.42,
      align: "center",
      valign: "middle",
      fill: AXIS,
    }),
    ...[
      "ΔP: the pressure that stops it",
      "Δc: how many more are dissolved",
      "R: a constant. T: how warm it is",
      "It holds for weak solutions.",
    ].map((s, i) => word(`law${i}`, s, [3.45, -0.4 - 0.4 * i], SMALL, "left")),
  ];
};

// ----- "beside" -------------------------------------------------------------------------------------------

const besideSaid = (v: Vessel, n: Now, k: string): Element[] => {
  const [x] = v.foot;
  const w = v.setup.span;
  return ([0, 1] as const).flatMap((side) => {
    const at: Vec = [x + (side === 0 ? -0.5 : 0.5) * (w + 0.2), -1.42];
    return [
      word(`${k}Sugar${side}`, `${n.solute[side]} sugar`, at, 0.28),
      word(
        `${k}Water${side}`,
        `${n.water[side]} water`,
        [at[0], at[1] - 0.38],
        0.28,
      ),
    ];
  });
};
const BESIDE: readonly (readonly [string, string, string])[] = [
  ["spreads", "The sugar spreads to both sides.", "Only the water can cross."],
  ["levels", "The levels end about even.", "The side with sugar ends higher."],
  ["needs", "It needs no membrane at all.", "It needs a membrane."],
];
const beside = (step: number, time: number): Element[] => {
  const [a, b] = [playedAt(SPREADING, time), playedAt(HELD, time)];
  const [xa, xb] = [SPREADING.foot[0], HELD.foot[0]];
  return [
    group({ key: "wideTank" }, vessel(SPREADING, a)),
    group({ key: "narrowTank" }, vessel(HELD, b)),
    word("diffusionIs", "Diffusion: wide pores", [xa, 2.64], 0.3),
    word("osmosisIs", "Osmosis: narrow pores", [xb, 2.64], 0.3),
    ...besideSaid(SPREADING, a, "a"),
    ...besideSaid(HELD, b, "b"),
    ...shown("differ", ramp(step, 0.4, 0.8), () =>
      BESIDE.flatMap(([k, one, two], i) => [
        word(`${k}A`, one, [xa, -2.2 - 0.33 * i], SMALL),
        word(`${k}B`, two, [xb, -2.2 - 0.33 * i], SMALL),
      ]),
    ),
    footer(
      "besideSketch",
      "Two runs of one model, counted as they go. Orange: sugar. Blue: water. Not to scale.",
    ),
  ];
};

// ----- "cells" --------------------------------------------------------------------------------------------

const RED = { form: "disk", size: 7.5 } as const;
const LEAF = { form: "walled", size: 50 } as const;
const COLUMNS = [-5.0, 0, 5.0] as const;
const BATH = { w: 4.7, y0: -2.92, y1: 2.12 } as const;
const RED_Y = 1.0;
const LEAF_Y = -1.62;
const RED_K = 0.92;
const LEAF_K = 1.0;
/** How many dissolved are drawn in each bath: few, as inside, and many. */
export const OUTSIDE = [8, 26, 64] as const;
/** How far apart they keep, so that they are spread and not in clumps. */
const APART = [1.15, 0.52, 0.27] as const;
const HEADS = [
  "Less salty than inside",
  "The same as inside",
  "Saltier than inside",
] as const;
const NAMES = ["hypotonic", "isotonic", "hypertonic"] as const;
/** What Cell's "osmosis" is for each cell in each water, by step. */
export const redAt = (k: number, step: number): number =>
  k === 0
    ? ramp(step, 0, 1) + ramp(step, 1, 2)
    : k === 2
      ? -ramp(step, 0, 1)
      : 0;
export const leafAt = (k: number, step: number): number =>
  -1 + (k === 0 ? 1 : k === 2 ? -1 : 0) * ramp(step, 0, 1);
const RED_SAID = [
  ["as in blood", "swells to a ball", "bursts"],
  ["as in blood", "keeps its shape", "keeps its shape"],
  ["as in blood", "shrinks, with spikes", "shriveled"],
] as const;
const LEAF_SAID = [
  ["a little limp", "firm", "firm (turgid)"],
  ["a little limp", "a little limp", "limp (flaccid)"],
  ["a little limp", "draws in from its wall", "plasmolyzed"],
] as const;
const cellIn = (
  key: string,
  build: Record<string, unknown>,
  osmosis: number,
  at: Vec,
  k: number,
): Element =>
  group(
    { key, at, scale: k },
    unnamed(drawCell(cellBuild({ ...build, osmosis }))),
  );
/** Places for what is dissolved around a pair of cells, clear of both and of the words. */
const outside = (k: number): (readonly [number, number, number])[] => {
  const out: [number, number, number][] = [];
  const x = COLUMNS[k]!;
  for (let i = 0; out.length < OUTSIDE[k]! && i < 4000; i++) {
    const p: Vec = [
      x + (hashed(i, 11 + k) - 0.5) * (BATH.w - 0.3),
      lerp(BATH.y0 + 0.15, BATH.y1 - 0.15, hashed(i, 21 + k)),
    ];
    const by = (cx: number, cy: number, rx: number, ry: number): boolean =>
      Math.hypot((p[0] - cx) / rx, (p[1] - cy) / ry) < 1;
    const words = (y: number): boolean =>
      Math.abs(p[1] - y) < 0.24 && Math.abs(p[0] - x) < 1.75;
    if (
      by(x, RED_Y, 1.25, 1.02) ||
      by(x, LEAF_Y, 1.62, 1.08) ||
      (Math.abs(p[0] - x) > 1.0 &&
        Math.abs(p[0] - x) < 2.2 &&
        (Math.abs(p[1] - RED_Y) < 0.42 || Math.abs(p[1] - LEAF_Y) < 0.42)) ||
      words(RED_Y - 1.2) ||
      words(LEAF_Y - 1.1) ||
      out.some(([a, b]) => Math.hypot(a - p[0], b - p[1]) < APART[k]!)
    ) {
      continue;
    }
    out.push([p[0], p[1], 0.07]);
  }
  return out;
};
/** Water going in and coming out, each arrow as wide as there is of it. */
const inAndOut = (key: string, c: Vec, rx: number, k: number): Element[] => {
  const [into, out] = [
    [0.19, 0.05],
    [0.11, 0.11],
    [0.05, 0.19],
  ][k] as [number, number];
  const [near, far] = [rx - 0.12, rx + 0.62];
  return [
    arrow([c[0] - far, c[1]], [c[0] - near, c[1]], into, HUE.water, `${key}In`),
    arrow([c[0] + near, c[1]], [c[0] + far, c[1]], out, HUE.water, `${key}Out`),
  ];
};
const cells = (step: number): Element[] => {
  // The flows are uneven only while the cells change.
  const u = ramp(step, 0.05, 0.6) * (1 - ramp(step, 1.1, 1.4));
  const at = step < 0.5 ? 0 : step < 1.5 ? 1 : 2;
  return [
    facets(
      COLUMNS.map((x) => box(x - BATH.w / 2, BATH.y0, x + BATH.w / 2, BATH.y1)),
      HUE.bath,
      { key: "baths" },
    ),
    ...COLUMNS.flatMap((x, k) => [
      dots(outside(k), HUE.solute, { key: `outside${k}` }),
      word(`head${k}`, HEADS[k]!, [x, 2.62], 0.3),
      ...shown(`named${k}`, ramp(step, 1.4, 1.8), () => [
        word("tonicity", NAMES[k]!, [x, 2.26], SMALL),
      ]),
      ...shown(`flow${k}`, u, () => [
        ...inAndOut(`red${k}`, [x, RED_Y], 1.16, k),
        ...inAndOut(`leaf${k}`, [x, LEAF_Y], 1.42, k),
      ]),
      cellIn(`redCell${k}`, RED, redAt(k, step), [x, RED_Y], RED_K),
      cellIn(`plantCell${k}`, LEAF, leafAt(k, step), [x, LEAF_Y], LEAF_K),
      word(
        `redSaid${k}`,
        RED_SAID[k]![at],
        [x, RED_Y - 1.28],
        SMALL,
        "center",
        "#2f2a26",
      ),
      word(
        `leafSaid${k}`,
        LEAF_SAID[k]![at],
        [x, LEAF_Y - 1.18],
        SMALL,
        "center",
        "#2f2a26",
      ),
    ]),
    footer(
      "cellsSketch",
      "Blood matches 0.9% salt. Red cells start to burst at about half that. The two cells aren't drawn to one scale.",
    ),
  ];
};

// ----- "life" ---------------------------------------------------------------------------------------------

/** A soft-stemmed plant in a pot, made up for this. */
const POTTED = {
  form: "herb",
  size: 40,
  stem: { width: 0.9, nodes: 7, color: "#7ba05a" },
  leaf: {
    kind: "simple",
    length: 13,
    width: 7,
    widest: 0.42,
    base: "rounded",
    apex: "acute",
    margin: "entire",
    venation: "pinnate",
    veins: 5,
    petiole: 4,
    arrangement: "spiral",
    color: "#4f8a42",
    under: "#8bb07a",
  },
  grow: 4,
} as const;
const pot = (x: number, y: number): Element =>
  facets(
    [
      [
        [x - 0.62, y],
        [x + 0.62, y],
        [x + 0.46, y - 0.85],
        [x - 0.46, y - 0.85],
      ],
      box(x - 0.7, y - 0.02, x + 0.7, y + 0.18),
    ],
    HUE.pot,
    { key: "pot" },
  );
const potted = (key: string, x: number, wilt: number): Element[] => [
  group({ key }, [
    group(
      { key: "plant", at: [x, -1.6], scale: 1.18 },
      borrowed(`osmosis ${wilt}`, Plant, { ...POTTED, wilt }),
    ),
    pot(x, -1.72),
  ]),
];
const wilting = (): Element[] => [
  ...potted("firmPlant", -6.0, 0),
  ...potted("wiltedPlant", 1.35, 1),
  cellIn("firmCell", LEAF, 0, [-2.5, 0.55], 1.55),
  cellIn("limpCell", LEAF, -1, [5.1, 0.55], 1.55),
  word("firmIs", "one of its cells, full:", [-2.5, -1.2], 0.28),
  word("firmToo", "it presses on its wall", [-2.5, -1.58], 0.28),
  word("limpIs", "one of its cells, limp:", [5.1, -1.2], 0.28),
  word("limpToo", "loose at its wall's corners", [5.1, -1.58], 0.28),
  word("watered", "watered", [-6.0, -2.95], 0.28),
  word("dry", "dry", [1.35, -2.95], 0.28),
  footer(
    "lifeSketch",
    "Wilting is water lost to the air, faster than the roots can bring it. Watered in time, the plant stands up again.",
  ),
];
const slice = (c: Vec, r: number, soggy: number): Element[] => {
  const round = (k: number, n = 28): Vec[] =>
    Array.from({ length: n }, (_, i): Vec => {
      const a = (2 * Math.PI * i) / n;
      const q = k * r * (1 - soggy * 0.018 * (1 + libm.sin(5 * a + 1)));
      return [
        c[0] + q * libm.cos(a) * (1 + 0.05 * soggy),
        c[1] + q * libm.sin(a) * (1 - 0.08 * soggy),
      ];
    });
  return [
    soft([round(1)], HUE.rind, { key: "rind" }),
    soft([round(0.92)], HUE.cucumber, { key: "flesh" }),
    soft(
      Array.from({ length: 9 }, (_, i) => {
        const a = (2 * Math.PI * (i + 0.3)) / 9;
        const q = r * 0.5 * (1 - 0.06 * soggy);
        return putAll(
          oval([0, 0], 0.15 * r, 0.055 * r, 12),
          [c[0] + q * libm.cos(a), c[1] + q * libm.sin(a)],
          a,
        );
      }),
      HUE.seed,
      { key: "seeds" },
    ),
  ];
};
const salting = (): Element[] => {
  const [a, b]: [Vec, Vec] = [
    [-5.4, 0.2],
    [1.5, 0.2],
  ];
  const drops = Array.from({ length: 13 }, (_, i) => {
    const t = 2 * Math.PI * hashed(i, 41);
    const q = 1.3 * Math.sqrt(hashed(i, 42));
    return [
      b[0] + q * libm.cos(t),
      b[1] + q * libm.sin(t),
      0.06 + 0.07 * hashed(i, 43),
    ] as const;
  });
  const grains = Array.from({ length: 34 }, (_, i) => {
    const t = 2 * Math.PI * hashed(i, 51);
    const q = 1.3 * Math.sqrt(hashed(i, 52));
    return oval(
      [b[0] + q * libm.cos(t), b[1] + q * libm.sin(t)],
      0.08,
      0.08,
      4,
      hashed(i, 53),
    );
  });
  return [
    group({ key: "freshSlice" }, slice(a, 1.6, 0)),
    soft([oval([b[0], b[1] - 1.3], 1.95, 0.42, 30)], HUE.water, {
      key: "puddle",
      opacity: 0.75,
    }),
    group({ key: "saltedSlice" }, [
      ...slice(b, 1.5, 1),
      dots(drops, HUE.water, { key: "drops" }),
      // Each grain has a lit side and a shaded one.
      facets(grains, HUE.salt, { key: "saltGrains" }),
      facets(
        grains.map((g) => g.slice(0, 3)),
        HUE.glass,
        { key: "saltShade" },
      ),
    ]),
    cellIn("firmCell", LEAF, 0, [-2.05, 0.35], 1.3),
    cellIn("drawnInCell", LEAF, -2, [5.35, 0.35], 1.3),
    word("freshIs", "a fresh slice", [a[0], -2.5], 0.28),
    word("saltedIs", "salted, a while later", [b[0], -2.5], 0.28),
    word("firmIs", "one of its cells, full", [-2.05, -1.35], 0.28),
    word("drawnIs", "one that has lost water", [5.35, -1.35], 0.28),
    footer(
      "lifeSketch",
      "A slice's cells are drawn as a leaf cell, which has the same kind of wall. The size of the drops is a sketch.",
    ),
  ];
};
/** A glass, filled to `full`. */
const tumbler = (
  x: number,
  y: number,
  full: number,
  fill: string,
  key: string,
): Element => {
  const [w, h, t] = [0.78, 2.6, 0.15];
  const at = (u: number): number => w - t + t * u;
  return group({ key }, [
    facets(
      [
        [
          [x - at(0), y],
          [x + at(0), y],
          [x + at(full), y + h * full],
          [x - at(full), y + h * full],
        ],
      ],
      fill,
      { key: "drink" },
    ),
    lines(
      [
        [
          [x - at(1), y + h],
          [x - at(0), y],
          [x + at(0), y],
          [x + at(1), y + h],
        ],
      ],
      0.05,
      { key: "tumbler", stroke: HUE.glass },
    ),
  ]);
};
const seawater = (): Element[] => {
  const y = -1.45;
  return [
    tumbler(-6.45, y, 0.86, HUE.sea, "seaGlass"),
    word("drunk", "a glass of", [-6.45, y - 0.42], 0.28),
    word("drunkToo", "seawater in", [-6.45, y - 0.78], 0.28),
    arrow([-5.35, y + 1.2], [-4.45, y + 1.2], 0.14, AXIS, "goesOn"),
    tumbler(-3.4, y, 0.86, HUE.urine, "firstGlass"),
    tumbler(-1.55, y, 0.42, HUE.urine, "moreGlass"),
    word("passed", "more than a glass of", [-2.48, y - 0.42], 0.28),
    word("passedToo", "urine out, to carry the salt", [-2.48, y - 0.78], 0.28),
    ...inSalt(),
    footer(
      "lifeSketch",
      "How much more water is a sketch. Seawater is never safe to drink, however thirsty you are.",
    ),
  ];
};
/** Salt in the blood around a cell at `c`, spread and clear of it. */
const saltyDots = (c: Vec): (readonly [number, number, number])[] => {
  const out: (readonly [number, number, number])[] = [];
  for (let i = 0; i < 900; i++) {
    const p: Vec = [
      lerp(1.15, 7.05, hashed(i, 61)),
      lerp(-1.6, 1.8, hashed(i, 62)),
    ];
    if (
      Math.hypot((p[0] - c[0]) / 2.2, (p[1] - c[1]) / 1.75) > 1 &&
      out.every(([x, y]) => Math.hypot(x - p[0], y - p[1]) > 0.27)
    ) {
      out.push([p[0], p[1], 0.055]);
    }
  }
  return out;
};
/** A body cell as the blood around it turns salty: water leaves it. */
const inSalt = (): Element[] => {
  const c: Vec = [4.1, 0.05];
  const cell = (k: number): Vec[] => oval(c, 1.42 * k, 1.12 * k, 26, 0.2);
  const ways = Array.from({ length: 6 }, (_, i) => (Math.PI * (2 * i + 1)) / 6);
  return [
    facets([box(1.0, -1.75, 7.2, 1.95)], "#eed6cf", { key: "saltyBlood" }),
    dots(saltyDots(c), HUE.solute, { key: "saltInBlood" }),
    group({ key: "bodyCell" }, [
      soft([cell(1)], "#f3e9e2", { key: "cellBefore", opacity: 0.75 }),
      soft([cell(0.8)], "#d99a8c", { key: "cellAfter" }),
      soft([oval([c[0] + 0.1, c[1]], 0.36, 0.34, 18)], "#9c5a63", {
        key: "cellNucleus",
      }),
    ]),
    group(
      { key: "waterLeaves" },
      ways.map((a, i) =>
        arrow(
          [c[0] + 1.18 * libm.cos(a), c[1] + 0.94 * libm.sin(a)],
          [c[0] + 2.0 * libm.cos(a), c[1] + 1.62 * libm.sin(a)],
          0.12,
          HUE.water,
          `leaves${i}`,
        ),
      ),
    ),
    word(
      "bodyIs",
      "In saltier blood, the body's cells lose water.",
      [4.1, -2.13],
      SMALL,
    ),
  ];
};
const life = (step: number): Element[] => [
  ...shown("wilting", only(step, 0, 2), wilting),
  ...shown("salting", only(step, 1, 2), salting),
  ...shown("seawater", only(step, 2, 2), seawater),
];

// ----- The whole ------------------------------------------------------------------------------------------

export interface OsmosisBuild {
  readonly shows: OsmosisView;
  readonly step: number;
  readonly time: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step, time }: OsmosisBuild): Element[] => {
  switch (shows) {
    case "crossing":
      return crossing(step, time);
    case "balance":
      return balance(step, time);
    case "beside":
      return beside(step, time);
    case "cells":
      return cells(step);
    default:
      return life(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = new Set([
  "liquid",
  "piston",
  "baths",
  "firmPlant",
  "wiltedPlant",
  "firmCell",
  "limpCell",
  "drawnInCell",
  "rind",
  "drink",
  "saltyBlood",
]);
const INKED = [
  "liquid",
  "poredWall",
  "solute",
  "piston",
  "baths",
  "pot",
  "rind",
  "drink",
  "saltyBlood",
  "cellAfter",
];
/** The solid things alone, each within the groups that place it. */
const solids = (els: readonly Element[]): Element[] =>
  els.flatMap((e): Element[] => {
    if (SOLID.has(e.key ?? "")) {
      return [e];
    }
    if (e.kind !== "group") {
      return [];
    }
    const children = solids(e.children);
    return children.length === 0 ? [] : [{ ...e, children }];
  });
export const drawOsmosis = (b: OsmosisBuild): Element[] => {
  const all = [...drawing(b), ...written(b.shows, b.step)];
  return [
    group(
      { key: "osmosis", trueColor: true, scaleWidth: true },
      lined(all, b.outline, [], INKED, (color) =>
        silhouetteOf(solids(all), color),
      ),
    ),
  ];
};
export const OSMOSIS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

const wet = (v: Vessel, n: Now, side: 0 | 1): Vec =>
  v.setup.shape === "tank"
    ? [
        v.foot[0] + (side === 0 ? -0.55 : 0.55) * v.setup.span,
        levelOf(v, n.held[side]) - 0.2,
      ]
    : [
        v.foot[0] + (side === 0 ? -1 : 1) * (FLAT + BEND),
        levelOf(v, n.held[side]) - 0.2,
      ];
/** Where a label for each part ends. */
export function osmosisAnchors(b: OsmosisBuild): Record<string, Vec> {
  const { shows, step, time } = b;
  switch (shows) {
    case "crossing": {
      const v = step < 0.5 ? PLAIN : SUGAR;
      const n = playedAt(v, time);
      const [fx, fy] = v.foot;
      return {
        poredWall: [fx, fy + v.high - 0.3],
        leftSide: wet(v, n, 0),
        rightSide: wet(v, n, 1),
        ...(step < 0.5
          ? {}
          : { solute: placeOf(v, n.at[runOf(v.setup).waters]!) }),
        water: placeOf(v, n.at[0]!),
      };
    }
    case "balance": {
      const v = step < 2.5 ? RISING : PRESSED;
      const n = playedAt(v, time);
      return {
        poredWall: [v.foot[0], v.foot[1] + 0.5],
        leftSide: wet(v, n, 0),
        rightSide: wet(v, n, 1),
      };
    }
    case "beside":
      return {
        wideTank: wet(SPREADING, playedAt(SPREADING, time), 0),
        narrowTank: wet(HELD, playedAt(HELD, time), 1),
      };
    case "cells":
      return Object.fromEntries(
        COLUMNS.flatMap((x, k): [string, Vec][] => [
          [`redCell${k}`, [x, RED_Y]],
          [`plantCell${k}`, [x, LEAF_Y]],
        ]),
      );
    default:
      return step < 0.5
        ? { firmPlant: [-6.0, -0.6], wiltedPlant: [1.35, -0.8] }
        : step < 1.5
          ? { freshSlice: [-5.4, 0.2], saltedSlice: [1.5, 0.2] }
          : { seaGlass: [-6.45, -0.6], bodyCell: [4.1, 0.05] };
  }
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: OsmosisView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const TANKS = ', and with "balance" and "beside"';
const DRAWN: Readonly<Record<string, string>> = {
  water: VIEW("crossing", TANKS),
  solute: VIEW("crossing", ` from step 1${TANKS}`),
  poredWall: VIEW("crossing", TANKS),
  followed: VIEW("crossing", " at step 2"),
  rising: VIEW("balance", " until step 2"),
  riseChart: VIEW("balance", " at steps 0 and 1"),
  howHard: VIEW("balance", " at step 2"),
  piston: VIEW("balance", " at step 3"),
  wideTank: VIEW("beside"),
  narrowTank: VIEW("beside"),
  redCell0: VIEW("cells"),
  redCell1: VIEW("cells"),
  redCell2: VIEW("cells"),
  plantCell0: VIEW("cells"),
  plantCell1: VIEW("cells"),
  plantCell2: VIEW("cells"),
  firmPlant: VIEW("life", " at step 0"),
  wiltedPlant: VIEW("life", " at step 0"),
  saltedSlice: VIEW("life", " at step 1"),
  freshSlice: VIEW("life", " at step 1"),
  seaGlass: VIEW("life", " at step 2"),
  bodyCell: VIEW("life", " at step 2"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "crossing" water going both ways through a membrane, one molecule at a time; "balance" a U-tube whose level climbs until its pressure stops it; "beside" diffusion beside osmosis; "cells" a red blood cell and a plant cell in three kinds of water; "life" wilting, salted food and seawater. */
  shows: z.enum(OSMOSIS_VIEWS).default("crossing"),
  /** "crossing": 0 water alone, 1 sugar on one side, 2 one molecule followed. "balance": 0 it climbs, 1 it stops, 2 how hard real sugar water pushes, 3 pushed back. "beside": 0 the two, 1 how they differ. "cells": 0 put in, 1 after, 2 named. "life": 0 a wilting plant, 1 salted cucumber, 2 seawater. The first unless given. */
  step: z.number().default(0),
  /** How much of the run has played, 0 to 100, with "crossing", "balance" and "beside". All of it unless given. */
  time: z.number().min(0).max(100).optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): OsmosisBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  if (p.time !== undefined && !PLAYED.includes(p.shows)) {
    throw new RenderError(
      `"time" plays "shows": "crossing", "balance" or "beside", and not "${p.shows}"`,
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
export const Osmosis = component({
  describe:
    "Osmosis: water crossing a membrane both ways by chance, a U-tube that climbs until pressure stops it, diffusion beside it, red and plant cells in salty and fresh water, and wilting.",
  props,
  presets: "asset",
  render: (p: Props) => drawOsmosis(buildOf(p)),
  anchors: (p: Props) => osmosisAnchors(buildOf(p)),
  bounds: () => OSMOSIS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawOsmosis(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
