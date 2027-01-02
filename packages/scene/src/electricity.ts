/**
 * Electricity (notebooks/assets.md, "Electricity"), in eight views, by
 * "shows":
 *
 * - "moves": what moves in a wire, how slowly, and why a lamp lights at
 *   once (0 to 3);
 * - "ohm": voltage, current and resistance beside a loop of water, and
 *   where that picture fails (0 to 3);
 * - "battery": what goes on in a zinc and copper cell, until it runs out
 *   (0 to 3);
 * - "circuits": one bulb, two in a row, two side by side, and one taken out
 *   (0 to 4);
 * - "usedUp": that current isn't used up by a bulb, and what is (0 to 2);
 * - "static": a balloon, a wall and a spark (0 to 3);
 * - "grid": from the power station to a lamp (0 to 2);
 * - "safety": what to do about a fallen wire or a shock (0).
 *
 * Every number is worked out in electric-model.ts. "time", 0 to 100, moves
 * the electrons: as fast for each current as it should be against the
 * others. Nothing flashes: a bulb comes on as slowly as the step moves, and
 * alternating current is drawn slowly and says so. Circuit draws schematics
 * an author lays out; this is the lesson.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import {
  TINT,
  balloon,
  battery,
  beads,
  bulb,
  dial,
  electrons,
  home,
  hung,
  insideWire,
  knife,
  scattered,
  streetPole,
  tower,
  towerWires,
  wire,
} from "./electric-art.ts";
import {
  ATOMS,
  CELL,
  HERTZ,
  IN_AN_HOUR,
  LINE,
  OHMS,
  SENDING,
  SENT,
  SPARK,
  SWING,
  VOLTS,
  atLeast,
  cellAt,
  lit,
  lost,
} from "./electric-model.ts";
import type { Kind } from "./electric-model.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import { cos, sin } from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import { country, openSky, patch } from "./storm-cloud.ts";
import { drawnKeys } from "./unseen.ts";

export const ELECTRIC_VIEWS = [
  "moves",
  "ohm",
  "battery",
  "circuits",
  "usedUp",
  "static",
  "grid",
  "safety",
] as const;
export type ElectricView = (typeof ELECTRIC_VIEWS)[number];
/** The last step of each view. */
export const LAST: Readonly<Record<ElectricView, number>> = {
  moves: 3,
  ohm: 3,
  battery: 3,
  circuits: 4,
  usedUp: 2,
  static: 3,
  grid: 2,
  safety: 0,
};
export const HUE = {
  urgent: "#c22f45",
  onUrgent: "#ffffff",
  card: "#f2ece0",
  cardRim: "#d9cdb5",
  water: "#4f9ad1",
  waterLit: "#a9d3f0",
  pipe: "#7e8b98",
  zinc: "#9aa4ae",
  sulfate: "#d9b13b",
  warm: "#d2622f",
  cool: "#3f86b5",
  good: "#a3cba9",
  amber: "#e7b43a",
} as const;
const SMALL = 0.25;
const SAID = 0.28;

// ----- Words ----------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
const fixed = (n: number, d: number): string => n.toFixed(d);
/** A number with no zeros it doesn't need. */
const plain = (n: number): string => `${Math.round(n * 1000) / 1000}`;
const whole = (n: number): string =>
  `${Math.round(n)}`.replace(/\B(?=(\d{3})+$)/g, ",");
const one = lit("one").bulbs[0]!;
const inRow = lit("row").bulbs[0]!;

/** What a view says. Each number is worked out from the model. */
export function saidOf(shows: ElectricView): readonly Said[] {
  switch (shows) {
    case "moves":
      return [
        [
          "Metal is full of electrons that can move",
          "In copper, each atom lets go of one electron. They fly about in every direction, among atoms that stay in place.",
          "A wire isn't an empty pipe that a battery fills. The electrons are already there.",
        ],
        [
          "In a circuit, they all drift one way",
          "A battery pushes on all of them at once. On top of their flying about, they drift along together.",
          "That drift of charge is an electric current.",
        ],
        [
          "The drift is very slow",
          `In the cord of a 60-watt lamp, electrons drift about ${fixed(IN_AN_HOUR, 0)} cm (${fixed(IN_AN_HOUR / 2.54, 0)} inches) in an hour.`,
          "So many of them move that this is enough.",
        ],
        [
          "Yet the lamp lights at once",
          "The push goes along the wire at nearly the speed of light. All the electrons start together, as a bicycle chain does.",
          `Over 3 meters (10 feet), light itself takes ${fixed(atLeast(3), 0)} billionths of a second.`,
        ],
      ];
    case "ohm":
      return [
        [
          "Voltage pushes, resistance holds back, current flows",
          "Water makes a good first picture. A pump pushes as a battery does, and a narrow pipe holds back as a bulb does.",
          "Voltage is the push, in volts. Resistance is in ohms. Current is how much flows, in amperes, or amps.",
        ],
        [
          "Twice the voltage gives twice the current",
          "Push twice as hard, and twice as much flows.",
          "Ohm's law: current is voltage divided by resistance.",
        ],
        [
          "Twice the resistance gives half the current",
          "Hold back twice as hard, and half as much flows.",
          "That goes for any wire or part whose resistance stays the same. A real bulb's goes up as it gets hot.",
        ],
        [
          "Where the picture of water fails",
          "It is good for flow and push in one loop. It misleads about these.",
          "",
        ],
      ];
    case "battery":
      return [
        [
          "Two metals, and water with salts in it",
          "This is a real cell, a zinc plate and a copper plate. The wall between them lets some particles through.",
          "Zinc gives up electrons more easily than copper does. That difference is the cell's push.",
        ],
        [
          "Zinc lets electrons go",
          "A zinc atom leaves the plate for the water, and leaves two electrons behind.",
          "They can't go through the water. The wire is their way out, and the bulb is on it.",
        ],
        [
          "Copper takes them in",
          "On the other plate, two electrons join a copper particle from the water, and it becomes solid copper.",
          "To keep the charges even, sulfate goes through the wall. Without that, it would all stop at once.",
        ],
        [
          "It runs out when its chemicals are used up",
          "No zinc is left to give electrons, or no copper in the water to take them.",
          "A dead battery isn't out of electrons. It has as many as before. It is out of push.",
        ],
      ];
    case "circuits":
      return [
        [
          "A gap stops everything",
          "The switch is open, so there is no way around. Nothing flows anywhere, and the bulb is dark.",
          "",
        ],
        [
          "Close it, and current flows all the way around",
          `${VOLTS} volts push through ${OHMS} ohms. Ohm's law gives ${plain(one.amperes)} amps.`,
          `The bulb takes ${plain(one.watts)} watts, its volts times its amps.`,
        ],
        [
          "Two in a row share the push",
          `There is one way around, through both, so ${2 * OHMS} ohms hold the current back. Only ${plain(inRow.amperes)} amps flow.`,
          `Each bulb gets half the volts and half the amps, so a quarter of the power: ${plain(inRow.watts)} watts. This is a series circuit.`,
        ],
        [
          "Two side by side each get the full push",
          `Each has its own way around, and gets all ${VOLTS} volts. Both are as bright as one alone.`,
          `The battery gives twice the current, ${plain(lit("side").all)} amp, and runs out twice as fast. This is a parallel circuit.`,
        ],
        [
          "Take one bulb out",
          "In a row, that leaves a gap in the only way around, and both go dark.",
          "Side by side, the other stays as bright as it was. The lamps in a home are wired this way.",
        ],
      ];
    case "usedUp":
      return [
        [
          "Does a bulb use up current?",
          "One meter is before the bulb, and one after it. Many people expect the second to show less.",
          "What do you think?",
        ],
        [
          "It doesn't. Both show the same",
          "Every electron that goes into the bulb comes out again. None is used up, and none piles up.",
          "The current is the same all the way around a single loop.",
        ],
        [
          "What the bulb takes is energy",
          `The battery lifts each bit of charge by ${VOLTS} volts. In the bulb it drops by ${VOLTS} volts, and that becomes heat and light.`,
          "So what differs from one side to the other is the voltage, and not the current.",
        ],
      ];
    case "static":
      return [
        [
          "Everything has charge, in even amounts",
          "A balloon and a wool cloth each have as many electrons as positive charges. In all, neither is charged.",
          "",
        ],
        [
          "Rubbing moves electrons across",
          "The balloon takes electrons from the wool. With too many, it is negative. With too few, the wool is positive.",
          "No charge was made. It only moved, and on rubber it stays where it is: static electricity.",
        ],
        [
          "It sticks to a wall that isn't charged",
          "The balloon pushes the wall's electrons back a little. So the wall's positive charge is nearer to it.",
          "What is nearer pulls harder, and the balloon stays. In damp air the charge leaks away sooner.",
        ],
        [
          "A spark is charge that jumps",
          `When the push is strong enough, it breaks through the air: about ${whole(SPARK)} volts for each cm.`,
          "Lightning is the same thing between a cloud and the ground, over kilometers.",
        ],
      ];
    case "grid":
      return [
        [
          "From the power station to your lamp",
          "A generator pushes the current. Transformers raise the voltage for the long way, and lower it again near homes.",
          "All of it is one job: to get energy from there to here.",
        ],
        [
          "High voltage wastes less",
          "Ten times the voltage needs a tenth of the current for the same power. A wire's heat goes by current squared.",
          `So a hundredth is lost: ${plain(lost(SENDING[1]).share * 100)}% here, and not ${plain(lost(SENDING[0]).share * 100)}%.`,
        ],
        [
          "The current goes back and forth",
          `In a US home the push changes direction all the time, there and back ${HERTZ} times a second.`,
          `In a lamp's cord an electron moves about ${fixed(SWING / 1000, 4)} mm, and back. Yet energy gets to the lamp all along.`,
        ],
      ];
    default:
      return [
        [
          "Staying safe around electricity",
          "You can't tell by looking whether a wire is live.",
          "",
        ],
      ];
  }
}

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.05, k + 0.35));
const from = (step: number, k: number): number => ramp(step, k - 0.35, k);
/** How clear a scene is that ends after step `k`, or begins at it: one is gone before the next comes. */
const leaves = (step: number, k: number): number =>
  1 - ramp(step, k + 0.25, k + 0.48);
const comes = (step: number, k: number): number =>
  ramp(step, k - 0.48, k - 0.25);
const written = (shows: ElectricView, step: number): Element[] =>
  saidOf(shows).flatMap(([title, first, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word(
        "said",
        first,
        [-7.45, shows === "safety" ? 2.36 : 3.46],
        SAID,
        "left",
      ),
      ...(two === ""
        ? []
        : [word("saidToo", two, [-7.45, 3.09], SAID, "left")]),
    ]),
  );
/** A line under a step, for as long as its own words are there. */
const notes = (
  shows: ElectricView,
  step: number,
  all: readonly string[],
): Element[] =>
  all.flatMap((s, i) =>
    shown(`note${i}`, only(step, i, LAST[shows]), () => [
      word("note", s, [-7.45, -3.33], SMALL, "left"),
    ]),
  );

// ----- Shapes ---------------------------------------------------------------------------------------------

/** A straight arrow. */
const arrow = (
  key: string,
  [ax, ay]: Vec,
  [bx, by]: Vec,
  wide: number,
  fill: string,
): Element => {
  const long = Math.hypot(bx - ax, by - ay);
  const [dx, dy] = [(bx - ax) / long, (by - ay) / long];
  const head = Math.min(0.6 * long, 2.1 * wide);
  const at = (t: number, s: number): Vec => [
    ax + dx * t - dy * s,
    ay + dy * t + dx * s,
  ];
  const h = wide / 2;
  return facets(
    [
      [
        at(0, h),
        at(long - head, h),
        at(long - head, 2.1 * h),
        at(long, 0),
        at(long - head, -2.1 * h),
        at(long - head, -h),
        at(0, -h),
      ],
    ],
    fill,
    { key },
  );
};
/** A line's length up to each of its points. */
const sumsOf = (l: readonly Vec[]): number[] => {
  const out = [0];
  for (let i = 1; i < l.length; i++) {
    out.push(
      out[i - 1]! +
        Math.hypot(l[i]![0] - l[i - 1]![0], l[i]![1] - l[i - 1]![1]),
    );
  }
  return out;
};
/** A point so far along a line. */
const alongIt = (
  l: readonly Vec[],
  sums: readonly number[],
  far: number,
): Vec => {
  const i = Math.max(
    1,
    Math.min(
      l.length - 1,
      sums.findIndex((s) => s >= far - 1e-9),
    ),
  );
  const long = sums[i]! - sums[i - 1]!;
  const t = long < 1e-9 ? 0 : clamp((far - sums[i - 1]!) / long);
  return [lerp(l[i - 1]![0], l[i]![0], t), lerp(l[i - 1]![1], l[i]![1], t)];
};
const wrap = (x: number, by: number): number => ((x % by) + by) % by;

/** How far apart electrons stand on a wire. */
export const APART = 0.42;
/** How far those of half an amp go in the whole of "time". */
export const RUN = 12 * APART;

// ----- A circuit ------------------------------------------------------------------------------------------

export interface Board {
  /** Its lower left corner, how wide and how tall. */
  readonly at: Vec;
  readonly w: number;
  /** With bulbs side by side, so many times APART: the two ways then differ by whole steps, and their electrons meet again evenly. */
  readonly h: number;
  /** How tall its bulbs are. */
  readonly k: number;
  readonly kind: Kind;
  /** The second bulb is out of its socket. */
  readonly out?: boolean;
  /** How far the switch is shut, and whether there is one. */
  readonly shut?: number;
  readonly volts?: number;
  readonly ohms?: number;
  /** The watts that count as full brightness. */
  readonly full?: number;
  readonly time: number;
}
/** Where a board's bulbs stand, in order. */
export const standsOf = (b: Board): Vec[] => {
  const [x, y] = b.at;
  const top = y + b.h;
  const mid = x + b.w / 2;
  if (b.kind === "one") {
    return [[mid, top]];
  }
  return b.kind === "row"
    ? [
        [x + 0.36 * b.w, top],
        [x + 0.72 * b.w, top],
      ]
    : [
        [mid, top],
        [mid, y + 0.5 * b.h],
      ];
};
/** How closed a switch must be before current flows, and how it then grows. */
const flowing = (shut: number): number => ramp(shut, 0.72, 1);
/** A board's electrons, from its law: as many everywhere, as fast as the current. */
export function onBoard(b: Board): Vec[] {
  const [x, y] = b.at;
  const on = flowing(b.shut ?? 1);
  const law = lit(b.kind, b.out, b.volts, b.ohms);
  const [l, r, top] = [x, x + b.w, y + b.h];
  const mid = y + 0.5 * b.h;
  const cell = x + b.w / 2;
  // From the minus end, up the left, across, and down to the plus end.
  const way = (across: number): Vec[] => [
    [cell, y],
    [l, y],
    [l, across],
    [r, across],
    [r, y],
    [cell, y],
  ];
  const gone = (b.time / 100) * RUN * on;
  if (b.kind !== "side") {
    const line = way(top);
    const sums = sumsOf(line);
    const shift = wrap((gone * law.all) / 0.5, APART);
    const n = Math.floor((sums.at(-1)! - shift) / APART);
    return Array.from({ length: n + 1 }, (_, i) =>
      alongIt(line, sums, shift + i * APART),
    );
  }
  // Each bulb has a stream of its own. Where they share a wire each is
  // spread twice as far apart and goes twice as fast.
  const out: Vec[] = [];
  const both = law.bulbs.every((u) => u.amperes > 0);
  for (const [k, u] of law.bulbs.entries()) {
    const line = way(k === 0 ? top : mid);
    const sums = sumsOf(line);
    const shared = both ? 2 : 1;
    // The stream's own time for each stretch, and where it is by then.
    const fork: [number, number] = [
      b.w / 2 + 0.5 * b.h,
      sums.at(-1)! - (b.w / 2 + 0.5 * b.h),
    ];
    const clock = (far: number): number =>
      Math.min(far, fork[0]) / shared +
      clamp(far - fork[0], 0, fork[1] - fork[0]) +
      Math.max(0, far - fork[1]) / shared;
    const back = (t: number): number => {
      const t0 = fork[0] / shared;
      const t1 = t0 + fork[1] - fork[0];
      return t < t0
        ? t * shared
        : t < t1
          ? fork[0] + t - t0
          : fork[1] + (t - t1) * shared;
    };
    const all = clock(sums.at(-1)!);
    const moves = u.amperes > 0;
    const shift = wrap(
      (moves ? (gone * u.amperes) / 0.5 : 0) + (k * APART) / 2,
      APART,
    );
    for (let t = shift; t <= all; t += APART) {
      const far = back(t);
      // A branch that is cut keeps its own electrons, and they stand still.
      if (moves || (far > fork[0] + 0.25 && far < fork[1] - 0.25)) {
        out.push(alongIt(line, sums, far));
      }
    }
  }
  return out;
}
const socket = (key: string, [x, y]: Vec, k: number): Element[] => [
  path(P.rect(x - 0.26 * k, y - 0.1, 0.52 * k, 0.2, 0.06), {
    fill: linear([0, y + 0.1], [0, y - 0.1], ["#6b7682", "#3f474f"]),
    stroke: null,
    key,
  }),
];
/** The gap in a board's top wire that its switch bridges. */
const gapOf = (b: Board): readonly [number, number] => [
  b.at[0] + 0.14 * b.w,
  b.at[0] + 0.3 * b.w,
];
/** A circuit as it lies on a table: its wires, electrons, battery, switch and bulbs. */
const board = (key: string, b: Board): Element[] => {
  const [x, y] = b.at;
  const on = flowing(b.shut ?? 1);
  const law = lit(b.kind, b.out, b.volts, b.ohms);
  const full = b.full ?? one.watts;
  const [l, r, top] = [x, x + b.w, y + b.h];
  const long = Math.min(2.1, 0.46 * b.w);
  const [g0, g1] = gapOf(b);
  const { shut } = b;
  const open = shut !== undefined;
  return [
    group({ key }, [
      ...wire("wires", [
        ...(open
          ? [
              [
                [x + b.w / 2, y],
                [l, y],
                [l, top],
                [g0, top],
              ] as const,
              [
                [g1, top],
                [r, top],
                [r, y],
                [x + b.w / 2, y],
              ] as const,
            ]
          : [
              [
                [x + b.w / 2, y],
                [l, y],
                [l, top],
                [r, top],
                [r, y],
                [x + b.w / 2, y],
              ] as const,
            ]),
        ...(b.kind === "side"
          ? [
              [
                [l, y + 0.5 * b.h],
                [r, y + 0.5 * b.h],
              ] as const,
            ]
          : []),
      ]),
      ...electrons(
        "flow",
        onBoard(b).filter(
          ([ex, ey]) =>
            !open || ey < top - 0.1 || ex < g0 - 0.06 || ex > g1 + 0.06,
        ),
        0.075,
      ),
      ...(open
        ? knife("switch", [(g0 + g1) / 2, top + 0.03], g1 - g0, shut)
        : []),
      ...battery("cell", [x + b.w / 2, y], long, 0.36 * long),
      ...standsOf(b).flatMap((s, i) => {
        const gone = b.out === true && i === 1;
        const share = (law.bulbs[i]!.watts / full) * on;
        return [
          ...socket(`socket${i + 1}`, s, b.k),
          // One that is out hangs over its socket, dark.
          ...bulb(
            `bulb${i + 1}`,
            [s[0], s[1] + 0.06 + (gone ? (b.kind === "row" ? 0.42 : 0.2) : 0)],
            b.k,
            gone ? 0 : share,
          ),
        ];
      }),
    ]),
  ];
};

// ----- "circuits" -----------------------------------------------------------------------------------------

/** How far the switch of the first circuit is shut at a step. */
export const shutAt = (step: number): number => ramp(step, 0.1, 1);
const ONE = { at: [-3.4, -1.9], w: 6.8, h: 2.6, k: 1.75 } as const;
const circuits = (step: number, time: number): Element[] => {
  const value = (key: string, s: string, at: Vec): Element =>
    word(key, s, at, 0.32, "left");
  return [
    ...shown("single", leaves(step, 1), () => [
      ...board("first", { ...ONE, kind: "one", shut: shutAt(step), time }),
      word("volts", `${VOLTS} volts`, [0, -2.72], SAID),
      ...shown("firstValue", from(step, 1), () => [
        value("firstWatts", `${plain(one.watts)} watts`, [0.95, 1.55]),
        value("firstAmps", `${plain(one.amperes)} amps`, [3.7, -0.7]),
      ]),
    ]),
    ...shown("inARow", comes(step, 2) * leaves(step, 2), () => [
      ...board("row", { ...ONE, kind: "row", time }),
      word("volts", `${VOLTS} volts`, [0, -2.72], SAID),
      value("rowWatts1", plain(inRow.watts), [-0.35, 1.75]),
      value("rowWatts2", `${plain(inRow.watts)} watts each`, [2.1, 1.75]),
      value("rowAmps", `${plain(inRow.amperes)} amps`, [3.7, -0.7]),
    ]),
    ...shown("sideBySide", comes(step, 3) * leaves(step, 3), () => [
      ...board("side", {
        at: [-3.4, -2.05],
        w: 6.8,
        h: 8 * APART,
        k: 1.3,
        kind: "side",
        time,
      }),
      word("volts", `${VOLTS} volts`, [0, -2.84], SAID),
      value("sideWatts1", `${plain(one.watts)} watts`, [0.75, 2.05]),
      value("sideWatts2", `${plain(one.watts)} watts`, [0.75, 0.3]),
      value("sideAmps", `${plain(one.amperes)} amps`, [3.7, 0.5]),
      value("allAmps", `${plain(lit("side").all)} amp`, [3.7, -1.3]),
    ]),
    ...shown("takenOut", comes(step, 4), () => [
      ...board("rowOut", {
        at: [-6.9, -1.9],
        w: 5.6,
        h: 2.6,
        k: 1.5,
        kind: "row",
        out: true,
        time,
      }),
      ...board("sideOut", {
        at: [1.3, -1.9],
        w: 5.6,
        h: 7 * APART,
        k: 1.1,
        kind: "side",
        out: true,
        time,
      }),
      word("rowIs", "in a row: both dark", [-4.1, -2.78], 0.32),
      word("sideIs", "side by side: the other stays lit", [4.1, -2.78], 0.32),
    ]),
    ...notes("circuits", step, [
      "Blue dots: electrons, far fewer and larger than in a real wire. Build this with batteries, never from a wall outlet.",
      "By custom, current is said to go from plus to minus. Electrons go the other way.",
      "Worked out as if a bulb's resistance stayed the same. A real one's is lower when it is cooler, so these would be a bit brighter.",
      `${OHMS} ohms each. The wires' own resistance is so small that it is left out.`,
      "The electrons in the cut wires are still there, and stand still.",
    ]),
  ];
};

// ----- "usedUp" -------------------------------------------------------------------------------------------

const METERED = { at: [-7.0, -1.9], w: 6.6, h: 2.5, k: 1.6 } as const;
/** The chart of volts along the way around. */
export const LIFT = { x: [1.0, 7.2], y: [-1.9, 1.5] } as const;
export const liftAt = (share: number, volts: number): Vec => [
  lerp(LIFT.x[0], LIFT.x[1], share),
  lerp(LIFT.y[0], LIFT.y[1], volts / VOLTS),
];
/** Volts along the way: lifted in the battery, and dropped in the bulb. */
export const HILL: readonly (readonly [share: number, volts: number])[] = [
  [0, 0],
  [0.18, VOLTS],
  [0.5, VOLTS],
  [0.68, 0],
  [1, 0],
];
const usedUp = (step: number, time: number): Element[] => {
  const shut = 1;
  const [x, y] = METERED.at;
  const top = y + METERED.h;
  const meters: Vec[] = [
    [x + 0.16 * METERED.w, top + 0.1],
    [x + 0.84 * METERED.w, top + 0.1],
  ];
  const known = ramp(step, 0.45, 1);
  return [
    ...board("loop", { ...METERED, kind: "one", time }),
    ...meters.flatMap((m, i) => [
      ...dial(`meter${i + 1}`, m, 0.62, 0.5 * shut * known),
      ...shown(`asks${i + 1}`, 1 - ramp(step, 0.05, 0.4), () => [
        word("ask", "?", [m[0], m[1] + 0.82], 0.5),
      ]),
      ...shown(`reads${i + 1}`, from(step, 1), () => [
        word("amps", `${plain(one.amperes)} amps`, [m[0], m[1] + 0.84], 0.32),
      ]),
    ]),
    ...shown("guesses", 1 - ramp(step, 1.1, 1.4), () =>
      [
        "more before the bulb",
        "the same on both sides",
        "more after the bulb",
      ].flatMap((s, i) => {
        const at = 1.15 - 1.15 * i;
        const right = i === 1 ? known : 0;
        return [
          facets(
            [box(1.3, at - 0.42, 7.0, at + 0.42)],
            mix(HUE.card, HUE.good, right),
            { key: `guess${i}` },
          ),
          word(`guessIs${i}`, s, [1.65, at - 0.1], 0.32, "left", INK),
        ];
      }),
    ),
    ...shown("hill", ramp(step, 1.55, 1.9), () => [
      lines(
        [
          [
            [LIFT.x[0], LIFT.y[1] + 0.25],
            [LIFT.x[0], LIFT.y[0]],
            [LIFT.x[1], LIFT.y[0]],
          ],
        ],
        0.025,
        { key: "axes" },
      ),
      patch(
        [HILL.map(([t, v]) => liftAt(t, v))],
        linear([0, LIFT.y[1]], [0, LIFT.y[0]], ["#f0b36a", "#f0b36a33"]),
        { key: "height" },
      ),
      lines([HILL.map(([t, v]) => liftAt(t, v))], 0.08, {
        key: "voltsLine",
        stroke: HUE.warm,
      }),
      word(
        "sixIs",
        `${VOLTS} volts`,
        [LIFT.x[0] + 0.05, LIFT.y[1] + 0.4],
        SMALL,
        "left",
      ),
      word("liftIs", "battery", [liftAt(0.09, 0)[0], LIFT.y[0] - 0.38], SMALL),
      word("wireIs", "wire", [liftAt(0.34, 0)[0], LIFT.y[0] - 0.38], SMALL),
      word("dropIs", "bulb", [liftAt(0.59, 0)[0], LIFT.y[0] - 0.38], SMALL),
      word("backIs", "wire", [liftAt(0.84, 0)[0], LIFT.y[0] - 0.38], SMALL),
    ]),
    ...notes("usedUp", step, [
      "A meter on a loop shows how much charge goes by in a second.",
      `${VOLTS} volts and ${OHMS} ohms. An amp is about 6 billion billion electrons in a second.`,
      `${plain(one.watts)} watts: ${VOLTS} volts times ${plain(one.amperes)} amps, which is ${plain(one.watts)} joules of energy in each second.`,
    ]),
  ];
};

// ----- "moves" --------------------------------------------------------------------------------------------

const PIPE = { x0: -7.35, x1: 7.35, y: 1.25, tall: 2.5 } as const;
const IONS: readonly Vec[] = Array.from({ length: 51 }, (_, i): Vec => [
  -6.95 + 0.85 * (i % 17) + (Math.floor(i / 17) === 1 ? 0.3 : 0),
  PIPE.y + 0.78 - 0.78 * Math.floor(i / 17),
]);
/** As many free electrons as atoms, as in copper. */
const FREE_ONES = scattered(IONS.length, [0, -1, 1, 1], 21);
/** How far along the drift has carried them at a step and a time. */
export const carriedAt = (step: number, time: number): number =>
  ramp(step, 0.3, 1) * (0.9 + time / 20);
const inWire = (step: number, time: number): Vec[] =>
  FREE_ONES.map(([u, v], i) => {
    const wide = PIPE.x1 - PIPE.x0 - 0.3;
    const a = 2 * Math.PI * hashed(i, 31) + time * (0.1 + 0.1 * hashed(i, 32));
    return [
      PIPE.x0 +
        0.15 +
        wrap(u * wide + carriedAt(step, time) + 0.1 * cos(a), wide),
      PIPE.y + 0.44 * PIPE.tall * v * 0.94 + 0.05 * sin(a),
    ];
  });
const moves = (step: number, time: number): Element[] => {
  const hour = ramp(step, 1.6, 2);
  const cord: Vec[] = [
    [-5.6, -1.6],
    [-3.4, -1.6],
    [-2.6, -1.95],
    [-0.8, -1.95],
    [0.2, -1.6],
    [2.0, -1.6],
    [3.9, -1.6],
  ];
  return [
    ...insideWire("metal", PIPE.x0, PIPE.x1, PIPE.y, PIPE.tall, IONS, 0.27),
    ...electrons("free", inWire(step, time), 0.105, true),
    ...shown("keys", 1 - ramp(step, 1.15, 1.45), () => [
      ...beads(
        "atomDot",
        [[-6.9, -0.75, 0.2]],
        "#9c5a2e",
        "#cc8450",
        "#f6cda9",
      ),
      word(
        "atomIs",
        "a copper atom that has let one electron go",
        [-6.5, -0.85],
        SAID,
        "left",
      ),
      ...electrons("electronDot", [[-6.9, -1.45]], 0.13, true),
      word(
        "electronIs",
        "an electron, free to move: one for each atom",
        [-6.5, -1.55],
        SAID,
        "left",
      ),
      ...shown("drifting", from(step, 1), () => [
        arrow("driftArrow", [2.7, -1.15], [6.6, -1.15], 0.2, TINT.electron),
        word("driftIs", "the drift", [4.65, -1.75], SAID),
      ]),
    ]),
    ...shown("anHour", ramp(step, 1.55, 1.85) * leaves(step, 2), () => {
      // A ruler, a cm to a tick, as long as an hour's drift.
      const cm = 11 / 20;
      const x = (n: number): number => -5.5 + cm * n;
      const far = hour * IN_AN_HOUR;
      return [
        patch(
          [box(x(-0.5), -2.0, x(20.5), -1.15)],
          linear([0, -1.15], [0, -2.0], ["#f3e3b8", "#d9bf80"]),
          { key: "ruler" },
        ),
        lines(
          Array.from({ length: 21 }, (_, n): Vec[] => [
            [x(n), -1.15],
            [x(n), n % 5 === 0 ? -1.45 : -1.32],
          ]),
          0.025,
          { key: "ticks", stroke: INK },
        ),
        ...[0, 5, 10, 15, 20].map((n) =>
          word(`cm${n}`, `${n}`, [x(n), -1.78], SMALL, "center", INK),
        ),
        word("cmIs", "cm", [x(20) + 0.5, -1.72], SAID, "left"),
        ...wire(
          "shortWire",
          [
            [
              [x(-0.5), -0.75],
              [x(20.5), -0.75],
            ],
          ],
          0.2,
        ),
        ...electrons("oneOfThem", [[x(far), -0.75]], 0.17, true),
        word("hourIs", "one electron, after an hour", [x(10), -2.5], SAID),
      ];
    }),
    ...shown("atOnce", comes(step, 3), () => {
      const on = ramp(step, 2.75, 3);
      return [
        ...wire("longCord", [cord], 0.2),
        ...electrons(
          "allAlong",
          (() => {
            const sums = sumsOf(cord);
            return Array.from({ length: 22 }, (_, i) =>
              alongIt(cord, sums, 0.2 + i * 0.43),
            );
          })(),
          0.09,
        ),
        ...knife("wallSwitch", [-6.2, -1.63], 1.0, ramp(step, 2.55, 2.8)),
        ...socket("lampSocket", [4.15, -1.6], 1.35),
        ...bulb("lamp", [4.15, -1.54], 1.35, 0.8 * on),
        word("togetherIs", "all of them start together", [-0.5, -2.55], SAID),
      ];
    }),
    ...notes("moves", step, [
      "Atoms and electrons aren't to scale. In copper there are about 84 billion billion free electrons in a cubic millimeter.",
      "The minus end of the battery is at the left. Current is said to go the other way, from plus to minus, by custom.",
      "Half an amp in copper cord of 18 gauge, 0.83 square mm. Worked out from copper's density and its charge.",
      "In a cable the push goes somewhat slower than light does in empty space.",
    ]),
  ];
};

// ----- "ohm" ----------------------------------------------------------------------------------------------

/** What the two loops show at a step: volts and ohms. */
export const settingAt = (
  step: number,
): { readonly volts: number; readonly ohms: number } => ({
  volts: lerp(VOLTS, 2 * VOLTS, ramp(step, 0.3, 1)),
  ohms: lerp(OHMS, 2 * OHMS, ramp(step, 1.3, 2)),
});
const WATER = { x0: -6.9, x1: -1.1, y0: -1.3, y1: 1.5 } as const;
const waterLoop = (
  share: number,
  tight: number,
  push: number,
  time: number,
): Element[] => {
  const { x0, x1, y0, y1 } = WATER;
  const mid = (x0 + x1) / 2;
  const loop: Vec[] = [
    [mid, y0],
    [x0, y0],
    [x0, y1],
    [x1, y1],
    [x1, y0],
    [mid, y0],
  ];
  const sums = sumsOf(loop);
  const pipe = (w: number, color: string, key: string): Element =>
    path(P.polyline(loop, true), {
      fill: null,
      stroke: color,
      width: w,
      join: "round",
      key,
    });
  const neck = lerp(0.3, 0.13, tight);
  const gone = (time / 100) * RUN * (share / 0.5);
  const turn = (time / 100) * 3 * share * 2;
  return [
    group({ key: "waterLoop" }, [
      pipe(0.56, "#66727e", "pipeDark"),
      pipe(0.5, "#aab6c1", "pipe"),
      pipe(0.36, HUE.water, "water"),
      // The narrow part, which holds the water back.
      patch(
        [box(mid - 0.95, y1 - 0.34, mid + 0.95, y1 + 0.34)],
        linear([0, y1 + 0.34], [0, y1 - 0.34], ["#c7d0d8", "#7e8b98"]),
        { key: "narrowPart" },
      ),
      patch(
        [box(mid - 0.95, y1 - neck / 2, mid + 0.95, y1 + neck / 2)],
        HUE.water,
        { key: "narrowWater" },
      ),
      dots(
        Array.from(
          { length: Math.floor((sums.at(-1)! - 0.01) / 0.55) },
          (_, i) => {
            const [px, py] = alongIt(
              loop,
              sums,
              wrap(gone + i * 0.55, sums.at(-1)!),
            );
            const inNeck = py > y1 - 0.1 && Math.abs(px - mid) < 1;
            return [px, py, inNeck ? 0.06 : 0.085] as const;
          },
        ),
        HUE.waterLit,
        { key: "waterDots" },
      ),
      dots([[mid, y0, 0.66]], "#56626e", { key: "pump" }),
      dots([[mid, y0, 0.56]], "#8d9aa6", { key: "pumpFace" }),
      path(
        [0, 1, 2, 3].flatMap((k) => {
          const a = (k * Math.PI) / 2 - turn;
          return P.smooth([
            [mid, y0],
            [mid + 0.26 * cos(a + 0.35), y0 + 0.26 * sin(a + 0.35)],
            [mid + 0.48 * cos(a), y0 + 0.48 * sin(a)],
          ]);
        }),
        {
          fill: null,
          stroke: "#eef2f5",
          width: 0.09,
          cap: "round",
          key: "blades",
        },
      ),
      arrow(
        "pumpPush",
        [mid - 0.85, y0 + 0.62],
        [mid - 0.85 - 1.5 * push, y0 + 0.62],
        0.22,
        HUE.warm,
      ),
    ]),
  ];
};
const FAILS: readonly (readonly [string, string, string])[] = [
  [
    "Cut a pipe, and water runs out.",
    "Cut a wire, and nothing runs out: current needs a whole loop, and the electrons stay in the metal.",
    "cut",
  ],
  [
    "Water brings its push from the pump to each place in turn.",
    "In a wire the push is there everywhere, nearly at once, while the electrons themselves only creep.",
    "push",
  ],
  [
    "A pipe and its water are two things.",
    "A wire's electrons are part of its metal. It is always full, and as a whole it has no charge.",
    "full",
  ],
];
const ohm = (step: number, time: number): Element[] => {
  const { volts, ohms } = settingAt(step);
  const amps = volts / ohms;
  return [
    ...shown("besideWater", leaves(step, 2), () => [
      ...waterLoop(amps, (ohms - OHMS) / OHMS, volts / (2 * VOLTS), time),
      ...board("loop", {
        at: [1.1, -1.3],
        w: 5.8,
        h: 2.4,
        k: 1.55,
        kind: "one",
        volts,
        ohms,
        full: (4 * VOLTS * VOLTS) / OHMS,
        time,
      }),
      word("pumpIs", "the pump pushes", [-4.0, -2.28], SAID),
      word("neckIs", "the narrow pipe holds back", [-4.0, 2.05], SAID),
      word(
        "voltsIs",
        `${plain(Math.round(volts * 10) / 10)} volts push`,
        [4.0, -2.0],
        SAID,
      ),
      word(
        "ohmsIs",
        `${Math.round(ohms)} ohms hold back`,
        [4.75, 1.75],
        SAID,
        "left",
      ),
      word(
        "law",
        `${plain(Math.round(volts * 10) / 10)} volts ÷ ${Math.round(ohms)} ohms = ${plain(Math.round(amps * 100) / 100)} amp${Math.round(amps * 100) === 100 ? "" : "s"}`,
        [4.0, -2.62],
        0.36,
      ),
    ]),
    ...shown("whereItFails", comes(step, 3), () =>
      FAILS.flatMap(([water, wireToo], i) => {
        const y = 2.0 - 1.62 * i;
        return [
          facets([box(-7.35, y - 0.72, 7.35, y + 0.68)], HUE.card, {
            key: `fail${i}`,
          }),
          dots([[-6.95, y + 0.3, 0.14]], HUE.water, { key: `waterDrop${i}` }),
          word(`water${i}`, water, [-6.6, y + 0.2], SAID, "left", INK),
          ...electrons(`wireDot${i}`, [[-6.95, y - 0.3]], 0.14, true),
          word(`wire${i}`, wireToo, [-6.6, y - 0.4], SAID, "left", INK),
        ];
      }),
    ),
    ...notes("ohm", step, [
      `Water and electrons move here as fast as their currents. At ${plain(one.amperes)} amps, real electrons would only creep.`,
      "Brightness goes by power, volts times amps, so twice the volts makes the bulb four times as bright.",
      "More length or less thickness makes a wire's resistance higher. Copper's is low, and a bulb's filament is long and very thin.",
      "HyperPhysics, Georgia State University, on what is wrong with the water circuit.",
    ]),
  ];
};

// ----- "battery" ------------------------------------------------------------------------------------------

const JAR = { x0: -6.9, x1: 1.4, y0: -2.6, y1: 0.55, wall: -2.8 } as const;
const PLATES = { zinc: -5.9, copper: 0.35, wide: 0.42, top: 1.0 } as const;
const WIRE_Y = 1.42;
/** How much of the cell is used at a step. */
export const usedAt = (step: number): number =>
  0.25 * ramp(step, 0.4, 1) +
  0.25 * ramp(step, 1.2, 2) +
  0.5 * ramp(step, 2.1, 2.95);
/** A place in a grid on a plate's face. */
const onPlate = (x: number, side: 1 | -1, i: number): Vec => [
  x + side * (0.5 * PLATES.wide + 0.13 + 0.25 * (i % 2)),
  0.15 - 0.42 * Math.floor(i / 2),
];
/** Places spread evenly in a box, in rows of four, each a little off its own: two kinds take turns. */
const spread = (x0: number, x1: number, kind: 0 | 1, seed: number): Vec[] =>
  Array.from({ length: ATOMS }, (_, i): Vec => {
    const k = 2 * i + kind;
    const [column, row] = [k % 4, Math.floor(k / 4)];
    return [
      lerp(x0, x1, (column + 0.3 + 0.4 * hashed(k, seed)) / 4),
      lerp(0.25, -2.35, (row + 0.3 + 0.4 * hashed(k, seed + 1)) / 6),
    ];
  });
const inLeft = spread(-4.85, -3.0, 0, 41);
const saltLeft = spread(-4.85, -3.0, 1, 41);
const inRight = spread(-2.6, -0.6, 0, 51);
const saltRight = spread(-2.6, -0.6, 1, 51);
/** How far particle `i` has gone when `gone` of them have: 0 at home, 1 there. */
const gone1 = (gone: number, i: number): number => ramp(gone, i, i + 1);
const between = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
const batteryView = (step: number): Element[] => {
  const used = usedAt(step);
  const cell = cellAt(used);
  const gone = ATOMS - cell.zinc;
  const shut = ramp(step, 0.05, 0.4);
  const glow = 0.75 * ramp(step, 0.4, 0.9) * (1 - ramp(step, 2.55, 2.95));
  const blue = mix("#dce9f0", "#4fa6de", cell.copper / ATOMS);
  const all = Array.from({ length: ATOMS }, (_, i) => i);
  const wireWay: Vec[] = [
    [PLATES.zinc + 0.15, PLATES.top],
    [PLATES.zinc + 0.15, WIRE_Y],
    [PLATES.copper, WIRE_Y],
    [PLATES.copper, PLATES.top],
  ];
  const sums = sumsOf(wireWay);
  const shift = wrap(cell.electrons * APART, APART);
  const gap: [number, number] = [-5.25, -4.25];
  // The zinc wears away toward its face, and the copper grows behind its own.
  const plate = (
    x0: number,
    x1: number,
    dark: string,
    mid: string,
    light: string,
    key: string,
  ): Element =>
    path(P.rect(x0, JAR.y0 + 0.25, x1 - x0, PLATES.top - JAR.y0 - 0.25, 0.03), {
      fill: linear(
        [x0, 0],
        [x1, 0],
        [
          [0, mid],
          [0.3, light],
          [0.6, mid],
          [1, dark],
        ],
      ),
      stroke: null,
      key,
      container: false,
    });
  const r = 0.115;
  const signs = (key: string, at: readonly Vec[], plus: boolean): Element[] =>
    at.length === 0
      ? []
      : [
          path(
            at.flatMap(([x, y]) => [
              ...P.polyline([
                [x - 0.055, y],
                [x + 0.055, y],
              ]),
              ...(plus
                ? P.polyline([
                    [x, y - 0.055],
                    [x, y + 0.055],
                  ])
                : []),
            ]),
            { fill: null, stroke: "#ffffff", width: 0.03, cap: "round", key },
          ),
        ];
  const zincAt = all.map((i) =>
    between(onPlate(PLATES.zinc, 1, i), inLeft[i]!, gone1(gone, i)),
  );
  const copperAt = all.map((i) =>
    between(inRight[i]!, onPlate(PLATES.copper, -1, i), gone1(gone, i)),
  );
  const saltAt = all.map((i) =>
    between(saltRight[i]!, saltLeft[i]!, gone1(gone, i)),
  );
  const bead = (at: readonly Vec[]): (readonly [number, number, number])[] =>
    at.map(([x, y]) => [x, y, r] as const);
  const key = (
    k: string,
    y: number,
    dot: Element[],
    name: string,
  ): Element[] => [...dot, word(`${k}Is`, name, [2.45, y - 0.1], SAID, "left")];
  return [
    group({ key: "zincCopperCell" }, [
      patch(
        [box(JAR.x0, JAR.y0, JAR.wall, JAR.y1)],
        linear([0, JAR.y1], [0, JAR.y0], ["#e3edf2", "#c4d5df"]),
        { key: "zincWater", container: false },
      ),
      patch(
        [box(JAR.wall, JAR.y0, JAR.x1, JAR.y1)],
        linear([0, JAR.y1], [0, JAR.y0], [blue, mix(blue, "#2d6f9c", 0.25)]),
        { key: "copperWater", container: false },
      ),
      plate(
        PLATES.zinc + lerp(-0.5, 0.3, used) * PLATES.wide,
        PLATES.zinc + 0.5 * PLATES.wide,
        "#6e7882",
        "#a5afb9",
        "#dfe5ea",
        "zincPlate",
      ),
      plate(
        PLATES.copper - 0.5 * PLATES.wide,
        PLATES.copper + lerp(0.5, 1.1, used) * PLATES.wide,
        "#8a4d27",
        "#c47a45",
        "#f0b98a",
        "copperPlate",
      ),
      lines(
        Array.from({ length: 12 }, (_, i): Vec[] => [
          [JAR.wall, JAR.y0 + 0.1 + 0.265 * i],
          [JAR.wall, JAR.y0 + 0.24 + 0.265 * i],
        ]),
        0.12,
        { key: "wall", stroke: "#8c8271" },
      ),
      ...beads("sulfates", bead(saltAt), "#9c7c1d", HUE.sulfate, "#f6e3a1"),
      ...signs("sulfateSigns", saltAt, false),
      ...beads("zincParticles", bead(zincAt), "#5f6973", "#98a3ad", "#e8edf1"),
      ...signs(
        "zincSigns",
        zincAt.filter((_, i) => gone1(gone, i) > 0.5),
        true,
      ),
      ...beads(
        "copperParticles",
        bead(copperAt),
        "#8a4d27",
        "#c9793f",
        "#f6cda9",
      ),
      ...signs(
        "copperSigns",
        copperAt.filter((_, i) => gone1(gone, i) < 0.5),
        true,
      ),
      ...wire("cellWire", [
        [wireWay[0]!, wireWay[1]!, [gap[0], WIRE_Y]],
        [[gap[1], WIRE_Y], wireWay[2]!, wireWay[3]!],
      ]),
      ...electrons(
        "throughWire",
        Array.from(
          { length: Math.floor((sums.at(-1)! - shift) / APART) + 1 },
          (_, i) => alongIt(wireWay, sums, shift + i * APART),
        ).filter(
          ([x, y]) =>
            y < WIRE_Y - 0.05 || x < gap[0] - 0.06 || x > gap[1] + 0.06,
        ),
        0.085,
      ),
      ...knife(
        "cellSwitch",
        [(gap[0] + gap[1]) / 2, WIRE_Y + 0.03],
        gap[1] - gap[0],
        shut,
      ),
      ...socket("cellSocket", [JAR.wall, WIRE_Y], 1.2),
      ...bulb("cellBulb", [JAR.wall, WIRE_Y + 0.06], 1.3, glow),
      // The jar's glass.
      lines(
        [
          [
            [JAR.x0, JAR.y1 + 0.45],
            [JAR.x0, JAR.y0],
            [JAR.x1, JAR.y0],
            [JAR.x1, JAR.y1 + 0.45],
          ],
        ],
        0.07,
        { key: "glass", stroke: "#9fb0bd" },
      ),
      word("zincIs", "zinc", [PLATES.zinc - 0.62, 0.78], SAID),
      word("copperIs", "copper", [PLATES.copper + 0.1, 1.72], SAID),
    ]),
    ...key(
      "zinc",
      2.0,
      beads("zincKey", [[2.15, 2.0, 0.15]], "#5f6973", "#98a3ad", "#e8edf1"),
      "zinc",
    ),
    ...key(
      "copper",
      1.5,
      beads("copperKey", [[2.15, 1.5, 0.15]], "#8a4d27", "#c9793f", "#f6cda9"),
      "copper",
    ),
    ...key(
      "salt",
      1.0,
      beads(
        "sulfateKey",
        [[2.15, 1.0, 0.15]],
        "#9c7c1d",
        HUE.sulfate,
        "#f6e3a1",
      ),
      "sulfate, from the salts",
    ),
    ...key(
      "electron",
      0.5,
      electrons("electronKey", [[2.15, 0.5]], 0.13, true),
      "electrons",
    ),
    word("zincLeft", `${Math.round(cell.zinc)}`, [2.95, -0.45], 0.42, "right"),
    word("zincLeftIs", "zinc atoms left", [3.2, -0.42], SAID, "left"),
    word(
      "copperLeft",
      `${Math.round(cell.copper)}`,
      [2.95, -1.1],
      0.42,
      "right",
    ),
    word(
      "copperLeftIs",
      "copper particles in the water",
      [3.2, -1.07],
      SAID,
      "left",
    ),
    word("through", `${2 * Math.round(gone)}`, [2.95, -1.75], 0.42, "right"),
    word(
      "throughIs",
      "electrons gone through the wire",
      [3.2, -1.72],
      SAID,
      "left",
    ),
    word(
      "pushIs",
      `${plain(Math.round(CELL * 10) / 10)} volts when fresh`,
      [2.15, -2.45],
      SAID,
      "left",
    ),
    ...notes("battery", step, [
      "Zinc sulfate and copper sulfate in water. A flashlight battery has zinc too, with other chemicals and a paste in place of water.",
      "Charged particles like these are called ions. A plus is short of electrons: each zinc one, by two.",
      "Each zinc atom gives two electrons and each copper particle takes two, so the numbers always match.",
      "A rechargeable battery can be driven backward by a charger, which puts its chemicals back. Never try that with others.",
    ]),
  ];
};

// ----- "static" -------------------------------------------------------------------------------------------

/** Pairs of charge drawn on the balloon and on the wool, and electrons that rubbing moves. */
export const PAIRS = 9;
export const RUBBED = 6;
const spots = (at: Vec, rx: number, ry: number): Vec[] =>
  Array.from({ length: PAIRS }, (_, i): Vec => [
    at[0] + rx * ((i % 3) - 1) * (Math.floor(i / 3) === 1 ? 1 : 0.8),
    at[1] + ry * (1 - Math.floor(i / 3)),
  ]);
const plusses = (key: string, at: readonly Vec[], r = 0.13): Element[] =>
  at.length === 0
    ? []
    : [
        group({ key }, [
          dots(
            at.map(([x, y]) => [x, y, r] as const),
            "#a63a29",
            { key: "dark" },
          ),
          dots(
            at.map(([x, y]) => [x - 0.08 * r, y + 0.08 * r, 0.84 * r] as const),
            TINT.plus,
            { key: "mid" },
          ),
          path(
            at.flatMap(([x, y]) => [
              ...P.polyline([
                [x - 0.45 * r, y],
                [x + 0.45 * r, y],
              ]),
              ...P.polyline([
                [x, y - 0.45 * r],
                [x, y + 0.45 * r],
              ]),
            ]),
            {
              fill: null,
              stroke: "#ffffff",
              width: 0.25 * r,
              cap: "round",
              key: "signs",
            },
          ),
        ]),
      ];
/** Where the balloon and the cloth are at a step. */
export const balloonAt = (step: number): Vec => [
  lerp(-3.4, 2.32, ramp(step, 1.45, 2)),
  0.35,
];
const clothAt = (step: number): Vec => [
  lerp(3.4, -1.55, ramp(step, 0.1, 0.4) * (1 - ramp(step, 0.68, 1))),
  0.1 + 0.28 * sin(ramp(step, 0.38, 0.72) * 4 * Math.PI),
];
/** Where the spark jumps from and to, and its way. */
const GAP = { a: -1.0, b: 1.0, y: 0.35 } as const;
const SPARK_WAY: readonly Vec[] = [
  [GAP.a, GAP.y],
  [-0.66, 0.52],
  [-0.42, 0.24],
  [-0.05, 0.5],
  [0.26, 0.22],
  [0.58, 0.46],
  [GAP.b, GAP.y],
];
const soFar = (l: readonly Vec[], u: number): Vec[] => {
  const at = clamp(u) * (l.length - 1);
  const i = Math.min(l.length - 2, Math.floor(at));
  return [...l.slice(0, i + 1), between(l[i]!, l[i + 1]!, at - i)];
};
/** Electrons drawn on the charged ball, and how many the spark carries. */
export const ON_BALL = 12;
const staticView = (step: number): Element[] => {
  const b = balloonAt(step);
  const cloth = clothAt(step);
  const moved = ramp(step, 0.4, 0.7);
  const near = ramp(step, 1.75, 2);
  const r = 1.45;
  const onBalloon = spots(b, 0.62, 0.62);
  const onCloth = spots(cloth, 0.85, 0.62);
  const own = onBalloon.map(([x, y]): Vec => [x + 0.17, y - 0.17]);
  const theirs = onCloth.map(([x, y], i): Vec => {
    const there: Vec = [
      b[0] + 1.05 * cos(0.9 * i - 2.3),
      b[1] + 1.05 * sin(0.9 * i - 2.3),
    ];
    return i < RUBBED
      ? between([x + 0.17, y - 0.17], there, moved)
      : [x + 0.17, y - 0.17];
  });
  const spark = ramp(step, 2.72, 2.95);
  const ball = (key: string, x: number): Element[] => [
    patch(
      [box(x - 0.09, -2.1, x + 0.09, -0.3)],
      linear([x - 0.09, 0], [x + 0.09, 0], ["#e9eef2", "#9aa7b2"]),
      { key: `${key}Stand` },
    ),
    patch([box(x - 0.75, -2.3, x + 0.75, -2.08)], "#8a7a5c", {
      key: `${key}Foot`,
    }),
    path(P.circle(x, GAP.y, 1.15), {
      fill: radial(
        [x, GAP.y],
        1.15,
        [
          [0, "#f3e2b0"],
          [0.55, "#cfae62"],
          [1, "#85662a"],
        ],
        { focus: [x - 0.42, GAP.y + 0.5] },
      ),
      stroke: null,
      key,
    }),
  ];
  return [
    ...shown("balloonAndWool", leaves(step, 2), () => [
      ...shown("wall", ramp(step, 1.42, 1.72), () => [
        patch(
          [box(3.72, -2.3, 6.9, 2.6)],
          linear([3.72, 0], [6.9, 0], ["#e9dcc2", "#d3c19c"]),
          { key: "plaster" },
        ),
        ...plusses(
          "wallPlus",
          Array.from({ length: 12 }, (_, i): Vec => [
            4.15 + 0.95 * (i % 3),
            1.75 - 0.95 * Math.floor(i / 3),
          ]),
        ),
        ...electrons(
          "wallElectrons",
          Array.from({ length: 12 }, (_, i): Vec => [
            4.32 + 0.3 * near + 0.95 * (i % 3),
            1.58 - 0.95 * Math.floor(i / 3),
          ]),
          0.12,
          true,
        ),
        word("wallIs", "a wall", [5.3, -2.0], SAID, "center", INK),
      ]),
      ...shown("wool", 1 - ramp(step, 1.1, 1.4), () => [
        path(
          P.smooth(
            Array.from({ length: 16 }, (_, i): Vec => {
              const a = (i * Math.PI) / 8;
              const k = 1 + 0.06 * (i % 2 === 0 ? 1 : -1);
              return [
                cloth[0] + 1.6 * k * cos(a),
                cloth[1] + 1.15 * k * sin(a),
              ];
            }),
            true,
          ),
          {
            fill: linear(
              [0, cloth[1] + 1.2],
              [0, cloth[1] - 1.2],
              ["#d9dde3", "#aab1bb"],
            ),
            stroke: null,
            key: "cloth",
          },
        ),
        ...plusses("woolPlus", onCloth),
        ...electrons("woolElectrons", theirs.slice(RUBBED), 0.12, true),
        word("woolIs", "wool", [cloth[0], cloth[1] - 1.6], SAID),
        ...shown("tooFew", ramp(step, 0.7, 1), () => [
          word(
            "tooFewIs",
            `${RUBBED} too few: positive`,
            [cloth[0], 1.75],
            SAID,
          ),
        ]),
      ]),
      ...balloon("balloon", b, r),
      ...shown(
        "tooMany",
        ramp(step, 0.7, 1) * (1 - ramp(step, 1.1, 1.4)),
        () => [
          word("tooManyIs", `${RUBBED} too many: negative`, [b[0], 2.15], SAID),
        ],
      ),
      ...plusses("balloonPlus", onBalloon),
      ...electrons("balloonElectrons", own, 0.12, true),
      ...electrons("rubbedOff", theirs.slice(0, RUBBED), 0.12, true),
    ]),
    ...shown("sparkGap", comes(step, 3), () => [
      ...ball("chargedBall", GAP.a - 1.15),
      ...ball("otherBall", GAP.b + 1.15),
      ...(spark > 0.01
        ? [
            path(P.polyline(soFar(SPARK_WAY, spark)), {
              fill: null,
              stroke: "#8f6bd1",
              width: 0.1,
              cap: "round",
              join: "round",
              key: "spark",
            }),
          ]
        : []),
      ...electrons(
        "onTheBalls",
        Array.from({ length: ON_BALL }, (_, i): Vec => {
          const jumps = i % 2 === 1;
          const a = (i * 2 * Math.PI) / ON_BALL;
          const home1: Vec = [
            GAP.a - 1.15 + 0.85 * cos(a),
            GAP.y + 0.85 * sin(a),
          ];
          const there: Vec = [
            GAP.b + 1.15 + 0.85 * cos(a),
            GAP.y + 0.85 * sin(a),
          ];
          return jumps ? between(home1, there, ramp(step, 2.86, 3)) : home1;
        }),
        0.13,
        true,
      ),
      lines(
        [
          [
            [GAP.a, -0.95],
            [GAP.b, -0.95],
          ],
          [
            [GAP.a, -1.05],
            [GAP.a, -0.85],
          ],
          [
            [GAP.b, -1.05],
            [GAP.b, -0.85],
          ],
        ],
        0.03,
        { key: "gapMark" },
      ),
      word("gapIs", `1 cm: about ${whole(SPARK)} volts`, [0, -1.45], SAID),
      word("chargedIs", "had too many electrons", [GAP.a - 1.15, 1.85], SAID),
      word("otherIs", "had no charge", [GAP.b + 1.15, 1.85], SAID),
    ]),
    ...notes("static", step, [
      "Only a few charges are drawn. Real things hold far more of each than could be counted.",
      "Hair and fur do as wool does. The positive charges stay where they are, in the middle of atoms.",
      "Inside the wall each electron stays with its own atom. It only shifts a little.",
      "HyperPhysics: 3.4 million volts for each meter. The storms drawing has lightning. This spark is drawn once and stays.",
    ]),
  ];
};

// ----- "grid" ---------------------------------------------------------------------------------------------

const GROUND = -2.3;
const TOWERS = [-3.35, -0.35, 2.65] as const;
const transformer = (key: string, [x, y]: Vec, k: number): Element[] => [
  group({ key }, [
    patch(
      [box(x - 0.42 * k, y, x + 0.42 * k, y + 0.75 * k)],
      linear([x - 0.42 * k, 0], [x + 0.42 * k, 0], ["#b9c3cb", "#76828d"]),
      { key: "tank" },
    ),
    lines(
      [0, 1, 2, 3].map((i): Vec[] => [
        [x + (-0.27 + 0.18 * i) * k, y + 0.1 * k],
        [x + (-0.27 + 0.18 * i) * k, y + 0.62 * k],
      ]),
      0.045 * k,
      { key: "fins", stroke: "#5f6b76" },
    ),
    lines(
      [-0.24, 0, 0.24].map((d): Vec[] => [
        [x + d * k, y + 0.75 * k],
        [x + d * k, y + 1.02 * k],
      ]),
      0.07 * k,
      { key: "posts", stroke: "#8d4f2b" },
    ),
  ]),
];
/** A wave's height, from -1 to 1, so many cycles on. */
const waveAt = (cycles: number): number => sin(2 * Math.PI * cycles);
/** How many slow cycles "time" plays. */
export const CYCLES = 3;
const grid = (step: number, time: number): Element[] => {
  const shift = (time / 100) * CYCLES;
  const landscape = (): Element[] => {
    const tall = 3.3;
    const arms = TOWERS.map((x) => towerWires([x, GROUND], tall));
    const up: Vec = [-5.05, GROUND + 1.0];
    const down: Vec = [4.45, GROUND + 0.9];
    return [
      openSky([-7.35, GROUND, 7.35, 2.8]),
      ...country([-7.35, -2.62, 7.35, GROUND]),
      patch(
        [box(-7.1, GROUND, -5.95, GROUND + 1.0)],
        linear([-7.1, 0], [-5.95, 0], ["#dfe3e7", "#a7b0b8"]),
        { key: "stationWalls" },
      ),
      patch(
        [
          [
            [-7.1, GROUND + 1.0],
            [-6.72, GROUND + 1.35],
            [-6.72, GROUND + 1.0],
            [-6.34, GROUND + 1.35],
            [-6.34, GROUND + 1.0],
            [-5.95, GROUND + 1.35],
            [-5.95, GROUND + 1.0],
          ],
        ],
        "#8a95a0",
        { key: "stationRoof" },
      ),
      patch([box(-6.9, GROUND + 0.45, -6.15, GROUND + 0.75)], "#5b6b7a", {
        key: "stationWindows",
      }),
      ...TOWERS.flatMap((x, i) => tower(`tower${i + 1}`, [x, GROUND], tall)),
      ...transformer("raises", [-5.05, GROUND], 1),
      ...transformer("lowers", [4.45, GROUND], 0.9),
      lines(
        [
          [
            [-5.95, GROUND + 0.9],
            [-5.4, GROUND + 1.0],
          ],
          ...[0, 1, 2, 3].flatMap((k) => [
            hung([up[0] + 0.08 * k, up[1]], arms[0]![k]!, 0.1),
            hung(arms[0]![k]!, arms[1]![k]!, 0.22),
            hung(arms[1]![k]!, arms[2]![k]!, 0.22),
            hung(arms[2]![k]!, [down[0] - 0.1 * k, down[1]], 0.1),
          ]),
          hung([4.75, GROUND + 0.9], [5.75, GROUND + 0.95], 0.08),
        ],
        0.022,
        { key: "powerLines", stroke: "#4a555f" },
      ),
      ...home("home", [6.45, GROUND], 1.35, 1),
      word("madeIs", "power station", [-7.2, -0.62], SAID, "left", INK),
      word("madeAt", "5,000 to 34,500 volts", [-7.2, 1.15], SAID, "left", INK),
      word(
        "sentAt",
        "sent at 69,000 to 765,000 volts",
        [-0.35, 2.15],
        0.32,
        "center",
        INK,
      ),
      word("homeAt", "120 volts at home", [7.2, 0.0], SAID, "right", INK),
      word("raisesIs", "raises voltage", [-5.05, -2.55], SMALL, "center", INK),
      word("lowersIs", "lowers it", [4.45, -2.55], SMALL, "center", INK),
    ];
  };
  return [
    ...shown("longWay", leaves(step, 0), landscape),
    ...shown("losses", comes(step, 1) * leaves(step, 1), () =>
      SENDING.flatMap((volts, i) => {
        const y = 1.35 - 2.4 * i;
        const { amperes, share } = lost(volts);
        const [x0, x1] = [-4.2, 6.8];
        const cutAt = lerp(x1, x0, share);
        return [
          word(
            `at${i}`,
            `${whole(volts)} volts`,
            [-7.3, y + 0.12],
            0.34,
            "left",
          ),
          word(
            `amps${i}`,
            `${whole(amperes)} amps`,
            [-7.3, y - 0.36],
            SAID,
            "left",
          ),
          facets([box(x0, y - 0.5, cutAt, y + 0.5)], HUE.amber, {
            key: `arrives${i}`,
          }),
          facets([box(cutAt, y - 0.5, x1, y + 0.5)], HUE.warm, {
            key: `lost${i}`,
          }),
          word(
            `arrivesIs${i}`,
            `${plain((1 - share) * 100)}% arrives`,
            [x0 + 0.25, y - 0.1],
            0.32,
            "left",
            INK,
          ),
          word(
            `lostIs${i}`,
            `${plain(share * 100)}% is lost as heat`,
            [x1, y - 0.95],
            SAID,
            "right",
          ),
        ];
      }),
    ),
    ...shown("backAndForth", comes(step, 2), () => {
      const [x0, x1, y] = [-7.1, 3.0, 1.25];
      const at = (t: number): Vec => [
        lerp(x0, x1, t),
        y + 1.0 * waveAt(2.5 * t),
      ];
      const now = wrap(shift, 2.5) / 2.5;
      const swing = 0.16 * -cos(2 * Math.PI * shift);
      const ways: Vec[] = [
        [-7.1, -1.55],
        [4.55, -1.55],
      ];
      return [
        lines(
          [
            [
              [x0, y],
              [x1, y],
            ],
          ],
          0.025,
          { key: "noPush" },
        ),
        strokes(
          [Array.from({ length: 76 }, (_, i) => at(i / 75))],
          HUE.warm,
          0.07,
          { key: "wave" },
        ),
        dots([[...at(now), 0.13]], HUE.warm, { key: "waveNow" }),
        word("oneWay", "pushes one way", [x0 + 0.05, y + 1.25], SMALL, "left"),
        word(
          "otherWay",
          "pushes the other way",
          [x0 + 2.0, y - 1.38],
          SMALL,
          "left",
        ),
        ...wire("lampWire", [ways], 0.24),
        ...electrons(
          "swinging",
          Array.from({ length: 24 }, (_, i): Vec => [
            -6.75 + 0.45 * i + swing,
            -1.55,
          ]),
          0.11,
          true,
        ),
        ...socket("acSocket", [5.1, -1.6], 1.9),
        ...bulb("acLamp", [5.1, -1.53], 2.3, 0.8),
        word("steadyIs", "its glow hardly changes", [5.1, -2.35], SAID),
        word(
          "slowIs",
          "drawn far too slow, and the swing far too wide",
          [-1.3, -2.35],
          SAID,
        ),
      ];
    }),
    ...shown("rightNow", 1, () => [
      facets([box(-7.35, -3.08, 7.35, -2.68)], HUE.urgent, { key: "bar" }),
      word(
        "urgent",
        "Stay far away from a fallen power line, and from anything it touches.",
        [-7.15, -2.98],
        0.32,
        "left",
        HUE.onUrgent,
      ),
    ]),
    ...notes("grid", step, [
      "US Department of Energy, 2015, for voltages in the US. In other countries they differ.",
      `A made-up line: ${whole(SENT / 1e6)} million watts sent through ${LINE} ohms. Transformers need alternating current, which is one reason it is used.`,
      "Worked out for half an amp in lamp cord. Batteries give direct current, which always goes one way.",
    ]),
  ];
};

// ----- "safety" -------------------------------------------------------------------------------------------

export const FIRST =
  "A fallen wire, or someone being shocked? Don't touch. Call for emergency help.";
export const CARDS: readonly {
  readonly key: string;
  readonly name: string;
  readonly says: readonly string[];
}[] = [
  {
    key: "wireDown",
    name: "A wire is down",
    says: [
      "Stay at least 35 feet (11 m)",
      "from it, and from anything",
      "it touches.",
      "If it touches your car, stay",
      "in the car and call for help.",
    ],
  },
  {
    key: "beingShocked",
    name: "Someone is being shocked",
    says: [
      "Don't touch them: you could",
      "be shocked too.",
      "If you safely can, pull the",
      "plug or turn off the breaker.",
      "Near a power line, stay back",
      "until its power is off.",
    ],
  },
  {
    key: "atHome",
    name: "At home",
    says: [
      "Don't use anything electric",
      "when you are wet, or while",
      "you touch a faucet.",
      "Keep cords out of small",
      "children's reach, and put",
      "covers on outlets.",
    ],
  },
];
const CARD = { x: -7.35, w: 4.75, apart: 4.98, y0: -2.95, y1: 2.0 } as const;
const safety = (step: number): Element[] => {
  const art: readonly ((x: number) => Element[])[] = [
    (x) => [
      ...streetPole("streetPole", [x + 1.0, 0.42], 1.05),
      strokes(
        [
          [
            [x + 1.315, 1.36],
            [x + 1.5, 0.98],
            [x + 1.62, 0.6],
            [x + 1.95, 0.46],
            [x + 2.4, 0.49],
            [x + 2.85, 0.45],
          ],
        ],
        "#3b444c",
        0.05,
        { key: "fallenWire" },
      ),
      lines(
        [
          [
            [x + 0.3, 0.42],
            [x + 4.45, 0.42],
          ],
        ],
        0.04,
        { key: "level" },
      ),
      lines(
        [
          [
            [x + 3.0, 0.68],
            [x + 4.35, 0.68],
          ],
          [
            [x + 3.0, 0.58],
            [x + 3.0, 0.78],
          ],
          [
            [x + 4.35, 0.58],
            [x + 4.35, 0.78],
          ],
        ],
        0.03,
        { key: "keepBack", stroke: HUE.urgent },
      ),
      word("farIs", "35 feet", [x + 3.68, 0.86], SMALL, "center", INK),
    ],
    (x) => [
      path(P.rect(x + 1.55, 0.42, 1.65, 1.0, 0.08), {
        fill: linear([0, 1.42], [0, 0.42], ["#d8dee3", "#9fa9b3"]),
        stroke: null,
        key: "breakerBox",
      }),
      path(
        [0, 1, 2].flatMap((i) =>
          P.rect(x + 1.72 + 0.48 * i, 0.62, 0.34, 0.6, 0.04),
        ),
        { fill: "#4a525b", stroke: null, key: "breakers" },
      ),
      path(
        [0, 1, 2].flatMap((i) =>
          P.rect(x + 1.77 + 0.48 * i, 0.65, 0.24, 0.24, 0.03),
        ),
        { fill: "#eef2f5", stroke: null, key: "breakersOff" },
      ),
      word("offIs", "off", [x + 3.6, 0.82], SAID, "center", INK),
    ],
    (x) => [
      path(P.rect(x + 1.75, 0.42, 1.15, 1.02, 0.1), {
        fill: "#fbf9f3",
        stroke: null,
        key: "outlet",
      }),
      path(
        [
          ...P.rect(x + 2.08, 0.84, 0.09, 0.28),
          ...P.rect(x + 2.48, 0.84, 0.09, 0.28),
          ...P.circle(x + 2.325, 0.66, 0.075),
        ],
        { fill: "#4a525b", stroke: null, key: "holes" },
      ),
    ],
  ];
  return [
    group({ key: "rightNow" }, [
      facets([box(-7.35, 2.78, 7.35, 3.44)], HUE.urgent, { key: "bar" }),
      word("first", FIRST, [-7.15, 3.0], 0.33, "left", HUE.onUrgent),
    ]),
    ...CARDS.flatMap(({ key, name, says }, i) => {
      const x = CARD.x + i * CARD.apart;
      return [
        group({ key }, [
          facets([box(x, CARD.y0, x + CARD.w, CARD.y1)], HUE.card, {
            key: "paper",
          }),
          word("name", name, [x + 0.22, CARD.y1 - 0.42], 0.32, "left", INK),
          ...art[i]!(x),
          ...says.map((s, l) =>
            word(`line${l}`, s, [x + 0.22, -0.08 - 0.46 * l], 0.3, "left", INK),
          ),
        ]),
      ];
    }),
    ...notes("safety", step, [
      "American Red Cross, Electrical Safety Foundation and MedlinePlus. Elsewhere, go by your own country's advice.",
    ]),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface ElectricBuild {
  readonly shows: ElectricView;
  readonly step: number;
  /** 0 to 100: moves the electrons. */
  readonly time: number;
  readonly outline?: string | undefined;
}
const VIEWS: Readonly<
  Record<ElectricView, (step: number, time: number) => Element[]>
> = {
  moves,
  ohm,
  battery: batteryView,
  circuits,
  usedUp,
  static: staticView,
  grid,
  safety,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "metal",
  "besideWater",
  "whereItFails",
  "zincCopperCell",
  "single",
  "inARow",
  "sideBySide",
  "takenOut",
  "loop",
  "balloonAndWool",
  "sparkGap",
  "longWay",
  "losses",
  "backAndForth",
  ...CARDS.map((c) => c.key),
];
const INKED = [
  "can",
  "screw",
  "pumpFace",
  "narrowPart",
  "zincPlate",
  "copperPlate",
  "zincWater",
  "copperWater",
  "metal",
  "rubber",
  "chargedBall",
  "otherBall",
  "tank",
  "walls",
  "roof",
  "stationWalls",
  "paper",
  "face",
  ...FAILS.map((_, i) => `fail${i}`),
  ...SENDING.map((_, i) => `arrives${i}`),
];
export const drawElectricity = (b: ElectricBuild): Element[] => [
  group(
    { key: "electricity", trueColor: true, scaleWidth: true },
    lined(
      [...VIEWS[b.shows](b.step, b.time), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const ELECTRIC_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.5, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function electricAnchors({
  shows,
  step,
}: ElectricBuild): Record<string, Vec> {
  if (shows === "circuits" && step < 1.3) {
    return { onlyBulb: [0, ONE.at[1] + ONE.h + 1.2] };
  }
  if (shows === "battery") {
    return { betweenThem: [JAR.wall, -1] };
  }
  return {};
}

const VIEW = (v: ElectricView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  metal: VIEW("moves", ", the default"),
  free: VIEW("moves", ", the default"),
  driftArrow: VIEW("moves", ", the default, at step 1"),
  anHour: VIEW("moves", ", the default, at step 2"),
  atOnce: VIEW("moves", ", the default, at step 3"),
  waterLoop: VIEW("ohm", " to step 2"),
  whereItFails: VIEW("ohm", " at step 3"),
  zincCopperCell: VIEW("battery"),
  zincPlate: VIEW("battery"),
  copperPlate: VIEW("battery"),
  wall: VIEW("battery") + ', or "static" at step 2',
  sulfates: VIEW("battery"),
  single: VIEW("circuits", " at steps 0 and 1"),
  switch: VIEW("circuits", " at steps 0 and 1"),
  inARow: VIEW("circuits", " at step 2"),
  sideBySide: VIEW("circuits", " at step 3"),
  takenOut: VIEW("circuits", " at step 4"),
  meter1: VIEW("usedUp"),
  meter2: VIEW("usedUp"),
  guesses: VIEW("usedUp", " to step 1"),
  hill: VIEW("usedUp", " at step 2"),
  balloon: VIEW("static", " to step 2"),
  wool: VIEW("static", " at steps 0 and 1"),
  rubbedOff: VIEW("static", " to step 2"),
  spark: VIEW("static", " at step 3"),
  longWay: VIEW("grid", " at step 0"),
  losses: VIEW("grid", " at step 1"),
  backAndForth: VIEW("grid", " at step 2"),
  wireDown: VIEW("safety"),
  beingShocked: VIEW("safety"),
  atHome: VIEW("safety"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "moves" electrons in a wire, how slowly they drift, and why a lamp lights at once; "ohm" voltage, current and resistance, beside water; "battery" inside a zinc and copper cell; "circuits" a switch, bulbs in a row and side by side; "usedUp" the same current on both sides of a bulb; "static" a balloon, a wall and a spark; "grid" from the power station to a lamp; "safety" what to do. */
  shows: z.enum(ELECTRIC_VIEWS).default("moves"),
  /** "moves": 0 electrons in metal, 1 the drift, 2 an hour's drift, 3 all at once. "ohm": 0 both loops, 1 twice the volts, 2 twice the ohms, 3 where water fails. "battery": 0 fresh, 1 zinc gives, 2 copper takes, 3 run out. "circuits": 0 open, 1 closed, 2 in a row, 3 side by side, 4 one taken out of each. "usedUp": 0 the question, 1 the same, 2 what is used. "static": 0 even, 1 rubbed, 2 on a wall, 3 a spark. "grid": 0 the way, 1 why high voltage, 2 back and forth. "safety": 0. The first unless given. */
  step: z.number().default(0),
  /** 0 to 100: moves the electrons and the water, each as fast as its current. In "grid" at step 2, three slow swings. */
  time: z.number().min(0).max(100).default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ElectricBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" ${last === 0 ? "is only 0" : `goes from 0 to ${last}`}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    time: p.time,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Electricity = component({
  describe:
    "How electricity works: current, voltage, batteries, circuits, static and the grid.",
  props,
  presets: "asset",
  render: (p: Props) => drawElectricity(buildOf(p)),
  anchors: (p: Props) => electricAnchors(buildOf(p)),
  bounds: () => ELECTRIC_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawElectricity(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
