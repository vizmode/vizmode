/**
 * GasExchange: the wall between the air in one alveolus of a lung and the
 * blood in a capillary behind it (notebooks/anatomy.md, "breathing at the
 * alveolus"). Red cells come along the capillary, oxygen goes in to them
 * and carbon dioxide comes out of the blood round them, and they turn
 * from blue to red as they fill.
 *
 * Sizes across the wall are true to one scale, micrometers by `UM`. So is
 * the gas: every dot is the same amount of it, `DOT`, in the air and in
 * the blood alike, and each that crosses is drawn going over. What drives
 * them is drawn by nothing, for there is nothing to draw.
 */

import { lined, part } from "./cell-draw.ts";
import {
  DEG,
  darker,
  dots,
  facets,
  ramp,
  ribbon,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

/** The places `exchange` rests at, by where the marked red cell is. */
export const EXCHANGE_STEPS: readonly string[] = [
  "come to the air, blue, with 6 of the 8 oxygens it can hold",
  "halfway, with 7",
  "past it, red and full",
];
const LAST = EXCHANGE_STEPS.length - 1;

// ----- What is measured, in micrometers -------------------------------------------

/** Scene units to a micrometer. */
export const UM = 1 / 6;
/** An alveolus is about 200 across, so its wall bows this much. */
const ALVEOLUS = 200;
/** The wall at its thin side, air to blood: three layers. */
export const WALL = 0.5;
/** The capillary's bore, and the wall at its other side, with fibers in it. */
export const BORE = 8;
const FAR = 2.2;
/** A red cell bent to go through, its height, and how thick it is. */
export const CELL = { tall: 6.8, rim: 2.5, middle: 2.2, bow: 1 } as const;
/** From one red cell to the next. */
const APART = 8.4;

// ----- What is counted ------------------------------------------------------------

/** What one dot is, in milliliters of gas to 100 of blood or of air. */
export const DOT = 2.5;
const dotsOf = (ml: number): number => Math.round(ml / DOT);
/** The gas in as much blood as goes with one red cell, coming and going. */
export const OXYGEN = { comes: dotsOf(15), goes: dotsOf(20) } as const;
export const DIOXIDE = { comes: dotsOf(52), goes: dotsOf(48) } as const;
/** And in as much air: 104 and 40 of the 760 millimeters of mercury. */
export const AIR = {
  oxygen: (100 * 104) / 760 / DOT,
  dioxide: (100 * 40) / 760 / DOT,
} as const;

/**
 * How fast the blood comes to what the air is at, over the length drawn:
 * what is left to cross falls off as exp(-RATE * x).
 */
const RATE = 2.2;
/** Where along the wall the k-th of n dots crosses, 0 to 1. */
export const crossesAt = (k: number, n: number): number =>
  -libm.log(1 - (k + 0.5) / n) / RATE;

// ----- Where things are -----------------------------------------------------------

const LONG = 7.6;
const HALF = LONG / 2;
const AIR_TALL = 1.62;
const STEP = APART * UM;
/** Where the marked cell is at 0, and how far one goes in a count. */
const FIRST = -3.3;
const SPEED = -FIRST;

const R = (ALVEOLUS / 2) * UM;
/** A place by how far along the wall it is and how high over its middle. */
const at = (x: number, y: number): Vec => {
  const a = x / R;
  return [(R - y) * libm.sin(a), R - (R - y) * libm.cos(a)];
};
const along = (y: number, x0 = -HALF, x1 = HALF, n = 24): Vec[] =>
  Array.from({ length: n + 1 }, (_, i) => at(lerp(x0, x1, i / n), y));
const band = (y0: number, y1: number): Vec[] => [
  ...along(y0),
  ...along(y1).reverse(),
];

const THIN = WALL * UM;
/** The thin wall's faces, and the blood's. */
const FACE = { air: THIN / 2, blood: -THIN / 2 } as const;
const FLOOR = FACE.blood - BORE * UM;
const UNDER = FLOOR - FAR * UM;
const MIDDLE = (FACE.blood + FLOOR) / 2;

const N = Math.ceil(LONG / STEP) + 5;
const CELLS = Array.from({ length: 2 * N + 1 }, (_, i) => i - N);

export const cellX = (i: number, t: number): number =>
  FIRST + SPEED * t + i * STEP;
const share = (x: number): number => (x + HALF) / LONG;

/** A dot on its way over: when it is in the wall, and how far it has gone. */
interface Crossing {
  readonly when: number;
  readonly wall: number;
}
/** When the k-th of the dots of red cell i, or of the blood behind it, crosses. */
function crossing(i: number, k: number, n: number, behind: number): Crossing {
  const wall = lerp(-HALF, HALF, crossesAt(k, n));
  return { wall, when: (wall - FIRST - i * STEP - behind) / SPEED };
}
/** How long one takes from the wall to its place, and through the air. */
const IN = 0.16;
const THROUGH = 0.62;

const TAKES = OXYGEN.goes - OXYGEN.comes;
const GIVES = DIOXIDE.comes - DIOXIDE.goes;
const BEHIND = -STEP / 2;

/** The oxygens red cell i holds at a count. */
export function holds(i: number, t: number): number {
  let n: number = OXYGEN.comes;
  for (let k = 0; k < TAKES; k++) {
    n += t >= crossing(i, k, TAKES, 0).when + IN ? 1 : 0;
  }
  return n;
}
/** How far from blue to red a cell has come, by where it is. */
export const redAt = (x: number): number =>
  (1 - libm.exp(-RATE * clamp(share(x)))) / (1 - libm.exp(-RATE));
/** The carbon dioxide in the blood behind red cell i. */
export function dioxideBehind(i: number, t: number): number {
  let n: number = DIOXIDE.comes;
  for (let k = 0; k < GIVES; k++) {
    n -= t > crossing(i, k, GIVES, BEHIND).when ? 1 : 0;
  }
  return n;
}

/** Where a red cell's oxygens sit in it, the last two nearest the air. */
const seat = (n: number): Vec => {
  const v = lerp(-0.66, 0.66, Math.floor(n / 2) / 3);
  return [bowAt(v) + (n % 2 === 0 ? -0.075 : 0.075), v * (CELL.tall / 2) * UM];
};
/** How far ahead a red cell's middle is of its rim, at a share of its height. */
function bowAt(v: number): number {
  return CELL.bow * UM * (0.5 - v * v);
}

/** Where the carbon dioxides lie between one red cell and the next. */
const SPOTS: readonly Vec[] = (() => {
  const across = 5;
  return Array.from({ length: DIOXIDE.comes }, (_, n): Vec => {
    const [i, j] = [n % across, Math.floor(n / across)];
    const high = (BORE * UM) / 2 - 0.1;
    // The first few lie under the thin wall, and are those that go.
    const y = high - (j / 4) * 2 * high;
    const free = STEP - CELL.rim * UM - 0.3;
    const x =
      ((i + (j % 2) * 0.5 + 0.2 + 0.7 * (hashed(n, 6) - 0.5)) / across - 0.5) *
      free;
    return [
      x + bowAt(clamp(y / ((CELL.tall / 2) * UM), -1, 1)) + BEHIND,
      y + (j === 0 || j === 4 ? 0 : 0.17 * (hashed(n, 4) - 0.5)),
    ];
  });
})();

/** A dot's wandering, in no direction more than another. */
const wander = (n: number, t: number, by: number): Vec => [
  by *
    libm.sin(2 * Math.PI * (hashed(n, 1) + t * lerp(0.7, 1.3, hashed(n, 2)))),
  by *
    libm.sin(2 * Math.PI * (hashed(n, 3) + t * lerp(0.7, 1.3, hashed(n, 5)))),
];

/** Smaller toward the edges of what is drawn, and gone at them. */
const within = (x: number, y = 0): number =>
  ramp(HALF - Math.abs(x), 0, 0.16) * (1 - ramp(y, AIR_TALL - 0.22, AIR_TALL));

/** One in the air on its way to the wall, or from it, `left` of the way. */
const inAir = (wall: number, left: number, n: number): Vec => {
  const [dx, dy] = wander(n, left, 0.11 * ramp(left, 0, 0.4));
  return [
    wall + dx + lerp(-0.5, 0.5, hashed(n, 7)) * left,
    lerp(0, AIR_TALL, left) + dy * ramp(left, 0.1, 0.5),
  ];
};

type Dot = readonly [number, number, number];
const RADIUS = { oxygen: 0.048, dioxide: 0.042 } as const;

interface Going {
  /** Where it is, along the wall and over its middle. */
  readonly at: Vec;
  /** In the air, where it is drawn smaller toward the edges of the view. */
  readonly air: boolean;
}

/** The k-th of the oxygens that go in to red cell i, or none yet. */
function takenAt(i: number, k: number, t: number): Going | undefined {
  const { when, wall } = crossing(i, k, TAKES, 0);
  const s = t - when;
  if (s < -THROUGH) {
    return undefined;
  }
  if (s < 0) {
    return { at: inAir(wall, -s / THROUGH, 8 * (i + N) + k), air: true };
  }
  const [x, y] = seat(OXYGEN.comes + k);
  const u = ramp(s, 0, IN);
  return {
    at: [lerp(wall, cellX(i, t) + x, u), lerp(0, MIDDLE + y, u)],
    air: false,
  };
}
/** The n-th of the carbon dioxides behind red cell i, or none any longer. */
function dioxideAt(i: number, n: number, t: number): Going | undefined {
  const [sx, sy] = SPOTS[n]!;
  const [dx, dy] = wander(n + 40 * (i + N), t, 0.02);
  const [x, y] = [cellX(i, t) + sx + dx, MIDDLE + sy + dy];
  if (n >= GIVES) {
    return { at: [x, y], air: false };
  }
  const { when, wall } = crossing(i, n, GIVES, BEHIND);
  const s = t - when;
  if (s > THROUGH) {
    return undefined;
  }
  if (s > 0) {
    return { at: inAir(wall, s / THROUGH, 900 + 8 * (i + N) + n), air: true };
  }
  const u = ramp(s, -IN, 0);
  return { at: [lerp(x, wall, u), lerp(y, 0, u)], air: false };
}

interface Gas {
  readonly air: Dot[];
  readonly blood: Dot[];
  /** Where those going over have just been. */
  readonly tails: Vec[][];
}
const gasOf = (): Gas => ({ air: [], blood: [], tails: [] });

/** Every dot of either gas at a count. */
function gases(t: number): { oxygen: Gas; dioxide: Gas } {
  const oxygen = gasOf();
  const dioxide = gasOf();
  const put = (to: Gas, g: Going | undefined, r: number): void => {
    if (g === undefined || Math.abs(g.at[0]) > HALF + 0.1) {
      return;
    }
    const k = g.air ? within(...g.at) : 1;
    if (k > 0.05) {
      (g.air ? to.air : to.blood).push([...at(...g.at), r * k]);
    }
  };
  const tail = (
    to: Gas,
    [from, until]: readonly [number, number],
    where: (t: number) => Going | undefined,
  ): void => {
    if (t <= from || t >= until) {
      return;
    }
    const past = [0, 0.03, 0.06, 0.09, 0.12].flatMap((d) => {
      if (t - d < from) {
        return [];
      }
      const g = where(t - d);
      return g === undefined || within(...g.at) < 0.9 ? [] : [at(...g.at)];
    });
    if (past.length > 2) {
      to.tails.push(past);
    }
  };
  // In the air, as many to a patch as its share of it comes to.
  const patch = STEP * BORE * UM;
  const many = (per: number): number =>
    Math.round((per * LONG * AIR_TALL) / patch);
  const scatter = (to: Gas, count: number, r: number, salt: number): void => {
    for (let n = 0; n < count; n++) {
      // Spread evenly by the two roots of the golden ratio's cubic.
      const u = (0.5 + n * 0.7548776662466927 + salt * 0.37) % 1;
      const v = (0.5 + n * 0.5698402909980532 + salt * 0.61) % 1;
      const [dx, dy] = wander(n + salt * 100, t, 0.07);
      put(
        to,
        {
          at: [
            lerp(-HALF, HALF, u) + dx,
            lerp(FACE.air + 0.16, AIR_TALL - 0.12, v) + dy,
          ],
          air: true,
        },
        r,
      );
    }
  };
  scatter(oxygen, many(AIR.oxygen), RADIUS.oxygen, 1);
  scatter(dioxide, many(AIR.dioxide), RADIUS.dioxide, 2);
  for (const i of CELLS) {
    if (Math.abs(cellX(i, t)) > LONG) {
      continue;
    }
    for (let n = 0; n < OXYGEN.comes; n++) {
      const [x, y] = seat(n);
      put(
        oxygen,
        { at: [cellX(i, t) + x, MIDDLE + y], air: false },
        RADIUS.oxygen,
      );
    }
    for (let k = 0; k < TAKES; k++) {
      put(oxygen, takenAt(i, k, t), RADIUS.oxygen);
      const { when } = crossing(i, k, TAKES, 0);
      tail(oxygen, [when - 0.34, when + 0.1], (s) => takenAt(i, k, s));
    }
    for (let n = 0; n < DIOXIDE.comes; n++) {
      put(dioxide, dioxideAt(i, n, t), RADIUS.dioxide);
      if (n < GIVES) {
        const { when } = crossing(i, n, GIVES, BEHIND);
        tail(dioxide, [when, when + 0.34], (s) => dioxideAt(i, n, s));
      }
    }
  }
  return { oxygen, dioxide };
}

// ----- The drawing ----------------------------------------------------------------

export const HUES = {
  poor: PALETTE.blue!,
  between: "#a05fb0",
  rich: PALETTE.red!,
  plasma: "#f7ecd2",
  lining: "#efc6ba",
  base: "#c99a62",
  capillary: "#e88f9a",
  fibers: "#f5e6de",
  fiber: "#cdb59f",
  oxygen: "#ffe36e",
  oxygenRim: "#8a6a12",
  tail: "#d9a91f",
  dioxide: "#2b9a8c",
  mark: "#23262c",
  bar: "#8a8f98",
} as const;

export interface GasExchangeBuild {
  readonly exchange: number;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}

interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** A red cell's color, by how far it has come from poor to rich. */
const bloodOf = (u: number): string =>
  u < 0.5
    ? mix(HUES.poor, HUES.between, 2 * u)
    : mix(HUES.between, HUES.rich, 2 * u - 1);

const tails = (g: Gas, color: string, r: number): Element =>
  strokes(g.tails, color, r, { key: "tails", opacity: 0.75 });

const yellow = (at: readonly Dot[]): Element[] => [
  dots(
    at.map(([x, y, r]) => [x, y, r * 1.28]),
    HUES.oxygenRim,
    { key: "rims" },
  ),
  dots(at, HUES.oxygen, { key: "fills" }),
];

/** A red cell side on, bent as the blood pushes it along. */
function cellLoop(x: number, k = 1): Vec[] {
  const tall = (CELL.tall / 2 - CELL.rim / 2) * UM;
  const line = Array.from({ length: 25 }, (_, n): Vec => {
    const v = lerp(-1, 1, n / 24);
    return at(x + bowAt(v), MIDDLE + v * tall);
  });
  return ribbon(
    line,
    (u) =>
      (lerp(CELL.middle, CELL.rim, libm.pow(Math.abs(2 * u - 1), 1.6)) / 2) *
        UM +
      (k - 1),
  );
}

function drawing(b: GasExchangeBuild): Drawing {
  const t = b.exchange;
  const { oxygen, dioxide } = gases(t);
  const seen = CELLS.filter((i) => Math.abs(cellX(i, t)) < HALF + 0.4);
  // What goes by in the blood is cut where the capillary is.
  const cut = (els: readonly Element[]): Element =>
    group({ key: "passing", clip: band(0, FLOOR) }, els);
  const layer = THIN / 3;
  const fibers = [0.2, 0.42, 0.64, 0.86].map((v, n) =>
    Array.from({ length: 13 }, (_, i): Vec => {
      const x = lerp(-HALF + 0.05, HALF - 0.05, i / 12);
      return at(
        x,
        lerp(FLOOR - layer, UNDER + layer, v) +
          0.018 * libm.sin(1.9 * x + 1.7 * n),
      );
    }),
  );
  const arrow = [0.35, 0.75, 1.15, 1.5].map((x) => at(x, UNDER - 0.24));
  const tip = arrow.at(-1)!;
  const way = libm.atan2(tip[1] - arrow[2]![1], tip[0] - arrow[2]![0]);
  const bar = 10 * UM;
  const left = -HALF + 0.3;
  const low = UNDER + 0.02;
  return {
    els: [
      ...part("thickSide", [
        facets([band(FLOOR, UNDER)], HUES.fibers, { key: "bed" }),
        strokes(fibers, HUES.fiber, 0.02),
        facets([band(UNDER + layer, UNDER)], HUES.lining),
        strokes([along(UNDER)], darker(HUES.lining, 0.22), 0.014),
      ]),
      ...part("plasma", [
        facets([band(FACE.blood, FLOOR)], HUES.plasma, { key: "stream" }),
      ]),
      ...part("capillaryWall", [
        facets(
          [band(FACE.blood + layer, FACE.blood), band(FLOOR, FLOOR - layer)],
          HUES.capillary,
        ),
        strokes(
          [along(FACE.blood), along(FLOOR)],
          darker(HUES.capillary, 0.2),
          0.012,
        ),
      ]),
      ...part("basementMembrane", [
        facets([band(FACE.air - layer, FACE.blood + layer)], HUES.base),
      ]),
      ...part("typeOneCells", [
        facets([band(FACE.air, FACE.air - layer)], HUES.lining),
        strokes([along(FACE.air)], darker(HUES.lining, 0.22), 0.014),
      ]),
      ...part("redCells", [
        cut(
          seen.flatMap((i) => {
            const x = cellX(i, t);
            const base = bloodOf(redAt(x));
            const loop = cellLoop(x);
            return [
              soft([loop], base, { key: `cell${i + N}` }),
              rings([loop], darker(base, 0.17), 0.026, { key: `edge${i + N}` }),
            ];
          }),
        ),
      ]),
      ...part("carbonDioxide", [
        cut([dots(dioxide.blood, HUES.dioxide)]),
        ...(dioxide.tails.length === 0
          ? []
          : [tails(dioxide, HUES.dioxide, RADIUS.dioxide)]),
        dots(dioxide.air, HUES.dioxide, { key: "free" }),
      ]),
      ...part("oxygen", [
        ...(oxygen.tails.length === 0
          ? []
          : [tails(oxygen, HUES.tail, RADIUS.oxygen)]),
        cut(yellow(oxygen.blood)),
        ...yellow(oxygen.air),
      ]),
      ...part("markedCell", [
        rings([cellLoop(cellX(0, t), 1.045)], HUES.mark, 0.04),
      ]),
      ...part("bloodFlow", [
        strokes([arrow], HUES.bar, 0.045),
        facets(
          [
            [
              spoke(tip, 0.15, way),
              spoke(tip, 0.1, way + 100 * DEG),
              spoke(tip, 0.1, way - 100 * DEG),
            ],
          ],
          HUES.bar,
        ),
      ]),
      ...(b.scaleBar
        ? part("scaleBar", [
            strokes(
              [
                [
                  [left, low],
                  [left + bar / 2, low],
                  [left + bar, low],
                ],
              ],
              HUES.bar,
              0.04,
            ),
            text("10 µm", {
              at: [left + bar / 2, low - 0.2],
              size: 0.22,
              fill: HUES.bar,
              align: "center",
            }),
          ])
        : []),
    ],
    anchors: {
      air: at(0.9, 0.95),
      wall: at(-0.35, 0),
      markedCell: at(cellX(0, t), MIDDLE),
      blood: at(0, MIDDLE),
    },
  };
}

export const drawGasExchange = (b: GasExchangeBuild): Element[] => [
  group(
    { key: "gasExchange", trueColor: true, scaleWidth: true },
    lined(
      drawing(b).els,
      b.outline,
      ["thickSide", "plasma"],
      ["bed", "stream"],
    ),
  ),
];

/** The layout box, the same at every count. */
export const gasExchangeBounds = (): readonly [
  number,
  number,
  number,
  number,
] => {
  const [x0] = at(-HALF, UNDER);
  return [x0 - 0.02, UNDER - 0.36, -x0 + 0.02, at(HALF, AIR_TALL)[1]];
};

// ----- The component --------------------------------------------------------------

const props = z.object({
  /** Gas exchange by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** The marked red cell's way past the air, 0 to 2. */
  exchange: z.number().default(0),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): GasExchangeBuild {
  if (p.exchange < 0 || p.exchange > LAST) {
    throw new RenderError(
      `"exchange" takes one red cell past the air, from 0 to ${LAST}, not ${p.exchange}`,
      "exchange",
    );
  }
  return {
    exchange: p.exchange,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

/** The build gas exchange's props make, for its tests. */
export const gasExchangeBuild = (
  given: Record<string, unknown>,
): GasExchangeBuild => buildOf(props.parse(given));

export const GasExchange = component({
  describe:
    "The wall between the air in a lung's alveolus and the blood behind it, to scale: red cells go by, oxygen goes in to them and carbon dioxide comes out, and they turn from blue to red.",
  props,
  presets: "asset",
  render: (p: Props) => drawGasExchange(buildOf(p)),
  anchors: (p: Props) => drawing(buildOf(p)).anchors,
  absent: (p: Props): Record<string, string> =>
    drawnKeys(drawing(buildOf(p)).els).has("scaleBar")
      ? {}
      : { scaleBar: `it is left out: give "scaleBar": true` },
  bounds: (p: Props) => gasExchangeBounds(),
});
