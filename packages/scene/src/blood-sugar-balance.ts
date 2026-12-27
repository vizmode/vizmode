/**
 * How insulin and glucagon keep the sugar in the blood steady: the level
 * on a chart, and below it one blood vessel past the gut, the pancreas,
 * the liver, a muscle and the brain. "course" takes the body before a
 * meal, the meal's sugar coming in, the sugar stored, the level back,
 * the level starting to fall hours later, and the liver's sugar let out
 * (notebooks/assets.md, "How blood sugar is kept steady").
 *
 * The sugar is counted: a dot in the blood is 5 mg/dL of the level on
 * the chart, and a dot that leaves one place comes to another. Nothing
 * says what a hormone does at a count: each is worked out from the level
 * alone, a moment after it moves.
 */

import { lined } from "./cell-draw.ts";
import {
  closedAll,
  facets,
  ramp,
  stretch,
  strokes,
  tubes,
} from "./cell-geom.ts";
import { arrows, shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed, lengthOf, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 5;

/** The colors of the organs, and of sugar and the hormones, wherever they are drawn. */
export const HUE = {
  sugar: "#e58a0b",
  rim: "#fff1d2",
  insulin: "#a92f80",
  glucagon: "#1c7192",
  wall: "#c4424c",
  blood: "#f8ddd8",
  gut: "#e79aa0",
  lumen: "#fbe4df",
  pancreas: "#e6bf6a",
  liver: "#a4513d",
  liverPit: "#8a3f2f",
  muscle: "#c9564f",
  musclePit: "#aa423e",
  tendon: "#efe0c6",
  brain: "#e9b3a8",
  fold: "#b9756c",
  level: "#d9780a",
  usual: "#4f9d69",
} as const;

// ----- What happens on the way to each count -------------------------------------------------------------

/**
 * When, in each step, the hormone let out in the step before reaches the
 * organs, the sugar moves, and the hormones answer the level: one after
 * another, so that each cause is seen before what comes of it.
 */
const WHEN: readonly Readonly<
  Record<"lands" | "sugar" | "answers", readonly [number, number]>
>[] = [
  { lands: [0, 0.1], sugar: [0.05, 0.6], answers: [0.62, 0.98] },
  { lands: [0.02, 0.25], sugar: [0.25, 0.98], answers: [0.62, 0.98] },
  { lands: [0, 0.1], sugar: [0.02, 0.58], answers: [0.62, 0.98] },
  { lands: [0, 0.1], sugar: [0.02, 0.58], answers: [0.62, 0.98] },
  { lands: [0.02, 0.22], sugar: [0.22, 0.66], answers: [0.68, 0.98] },
];
const stepOf = (c: number): number => Math.min(Math.floor(c), LAST - 1);
/** How far through one part of its step a count is. */
const within = (c: number, of: "lands" | "sugar" | "answers"): number => {
  const i = stepOf(c);
  const [a, b] = WHEN[i]![of];
  return clamp((c - i - a) / (b - a));
};

// ----- The level ------------------------------------------------------------------------------------------------

/** The hour after the meal at each count, and the level then, in mg/dL. */
const HOURS = [-0.35, 0.85, 1.6, 2.5, 5, 7] as const;
const POINTS: readonly (readonly [number, number, number])[] = [
  // The hour, the level, and how fast it changes.
  [-1, 90, 0],
  [0, 90, 0],
  [0.85, 130, 0],
  [1.6, 110, -28],
  [2.5, 90, -9],
  [5, 80, 0],
  [7, 90, 0],
];
/** The level at an hour: a smooth line through the points. */
export const levelThen = (hour: number): number => {
  const i = clamp(
    POINTS.findLastIndex(([h]) => h <= hour),
    0,
    POINTS.length - 2,
  );
  const [[h0, y0, m0], [h1, y1, m1]] = [POINTS[i]!, POINTS[i + 1]!];
  const w = h1 - h0;
  const t = clamp((hour - h0) / w);
  const u = 1 - t;
  return (
    y0 * (1 + 2 * t) * u * u +
    m0 * w * t * u * u +
    y1 * t * t * (3 - 2 * t) -
    m1 * w * t * t * u
  );
};
const hourOf = (c: number): number => {
  const i = stepOf(c);
  return lerp(HOURS[i]!, HOURS[i + 1]!, within(c, "sugar"));
};
export const levelAt = (c: number): number => levelThen(hourOf(c));
/** The level the pancreas has answered: the level of a moment ago. */
const answered = (c: number): number => {
  const i = stepOf(c);
  return levelThen(lerp(HOURS[i]!, HOURS[i + 1]!, within(c, "answers")));
};

/** How much of each hormone there is at a level, against the most of it: never none. */
export const insulinFor = (level: number): number =>
  0.12 + 0.88 * ramp(level, 82, 112);
export const glucagonFor = (level: number): number =>
  0.12 + 0.88 * (1 - ramp(level, 79, 101));

// ----- Where things are -----------------------------------------------------------------------------------------

/** The vessel's walls, up and down the page, and its ends. */
const TOP = 0.35;
const FLOOR = -0.8;
const ENDS: readonly [number, number] = [-7.4, 7.4];
/** Where the hormones are carried: along the floor of the vessel. */
const LANE = -0.5;
const GATE = {
  pancreas: -5.6,
  gut: -3.5,
  liverIn: -0.25,
  liverOut: 0.25,
  muscle: 3.7,
  brain: 6.35,
} as const;
const INSULIN_DOCKS = {
  liver: [-1.38, -1.02, -0.66],
  muscle: [2.4, 2.76, 3.12],
} as const;
const GLUCAGON_DOCKS = [0.68, 1.04, 1.4] as const;
const DOCKED = FLOOR + 0.12;
/** A shape's points moved and drawn smaller. */
const put =
  (x: number, y: number, k: number, tall = k) =>
  ([a, b]: Vec): Vec => [x + a * k, y + b * tall];

const LIVER = through(
  [
    [-1.66, -0.98],
    [-1.5, -0.8],
    [0, -0.8],
    [1.5, -0.8],
    [1.74, -0.92],
    [1.72, -1.16],
    [1.42, -1.44],
    [0.98, -1.68],
    [0.7, -1.76],
    [0.5, -2.02],
    [0.1, -2.42],
    [-0.45, -2.74],
    [-1.05, -2.88],
    [-1.5, -2.72],
    [-1.72, -2.2],
    [-1.76, -1.5],
  ],
  8,
  true,
);
const BELLY = through(
  [
    [2.6, -3.35],
    [2.95, -3.05],
    [4.1, -3.05],
    [5.0, -3.05],
    [5.75, -3.4],
    [6.3, -4.3],
    [6.55, -5.35],
    [6.2, -5.3],
    [5.2, -5.1],
    [3.9, -4.85],
    [2.9, -4.3],
    [2.45, -3.75],
  ],
  8,
  true,
).map(put(0.436, 1.335, 0.664, 0.7));
/** The middle of the gut, from where the meal comes in to where the rest goes on. */
const GUT = through(
  [
    [-6.95, -5.62],
    [-6.2, -5.66],
    [-4.6, -5.6],
    [-3.5, -5.55],
    [-3.08, -5.18],
    [-3.45, -4.8],
    [-4.6, -4.76],
    [-5.9, -4.8],
    [-6.55, -4.5],
    [-6.35, -3.98],
    [-5.6, -3.88],
    [-4.6, -3.9],
    [-3.6, -3.92],
    [-2.95, -3.98],
  ],
  8,
).map(put(-0.06, 1.8, 0.65, 0.78));

// ----- The sugar -------------------------------------------------------------------------------------------------

type Place = "meal" | "gut" | "blood" | "liver" | "muscle" | "used";
/** The dots at first, and those that go from place to place on the way to each count. */
const FIRST: Readonly<Record<Place, number>> = {
  meal: 24,
  gut: 0,
  blood: 18,
  liver: 8,
  muscle: 7,
  used: 0,
};
/** How much a dot in the blood stands for, in mg/dL. */
export const PER_DOT = 5;
const MOVES: readonly (readonly (readonly [Place, Place, number])[])[] = [
  [
    ["meal", "blood", 10],
    ["meal", "gut", 14],
    ["blood", "used", 2],
  ],
  [
    ["gut", "blood", 8],
    ["blood", "liver", 8],
    ["blood", "muscle", 3],
    ["blood", "used", 1],
  ],
  [
    ["gut", "blood", 6],
    ["blood", "liver", 5],
    ["blood", "muscle", 3],
    ["blood", "used", 2],
  ],
  // The brain and the body take as much as they will in the next step.
  [
    ["liver", "blood", 2],
    ["blood", "used", 4],
  ],
  [
    ["liver", "blood", 6],
    ["blood", "used", 4],
  ],
];

const apart = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const insideOf = (loop: readonly Vec[], [x, y]: Vec): boolean =>
  loop.filter((a, i) => {
    const b = loop[(i + 1) % loop.length]!;
    return (
      a[1] > y !== b[1] > y &&
      x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
    );
  }).length %
    2 ===
  1;
/** Rows of places in a shape, a clear way in from its edge. */
const rows = (
  loop: readonly Vec[],
  gap: number,
  clear: number,
  [left, right]: readonly [number, number],
  top: number,
  many: number,
  leave: (p: Vec) => boolean = () => false,
): Vec[] =>
  Array.from({ length: 12 }, (_, r) =>
    Array.from({ length: 24 }, (__, i): Vec => [
      left + gap * (i + (r % 2) / 2),
      top - 0.866 * gap * r,
    ]),
  )
    .flat()
    .filter(
      (p) =>
        p[0] < right &&
        !leave(p) &&
        insideOf(loop, p) &&
        loop.every((q) => apart(p, q) > clear),
    )
    .slice(0, many);
const PITS = {
  liver: rows(LIVER, 0.345, 0.2, [-1.5, 1.6], -1.28, 24),
  muscle: rows(BELLY, 0.32, 0.18, [2.2, 4.8], -1.24, 14),
};
/** Places in the blood, each as far as may be from those before it, clear of the hormones' lane. */
const BLOOD: readonly Vec[] = (() => {
  const out: Vec[] = [];
  for (let i = 0; i < 26; i++) {
    let [best, far]: [Vec, number] = [[0, 0], -1];
    for (let k = 0; k < 240; k++) {
      const x = lerp(ENDS[0] + 0.3, ENDS[1] - 0.3, hashed(240 * i + k, 3));
      const low = x > -5.9 && x < 4.6 ? LANE + 0.31 : FLOOR + 0.2;
      const p: Vec = [x, lerp(low, TOP - 0.18, hashed(240 * i + k, 7))];
      const d = Math.min(9, ...out.map((o) => apart(o, p)));
      if (d > far) {
        [best, far] = [p, d];
      }
    }
    out.push(best);
  }
  return out;
})();
/** How far along the gut its way into the blood is. */
const TO_BLOOD = 0.87;
const GUT_GAP = 0.29 / lengthOf(GUT);
const inGut = (seat: number): number => TO_BLOOD - 0.02 - GUT_GAP * seat;
/** Where the sugar goes out of the vessel to a place. */
const outOf = (place: Place): number =>
  place === "liver"
    ? GATE.liverIn
    : place === "muscle"
      ? GATE.muscle
      : GATE.brain;

interface Stay {
  readonly place: Place;
  readonly seat: number;
}
const seatAt = ({ place, seat }: Stay): Vec =>
  place === "gut"
    ? stretch(GUT, 0, inGut(seat)).at(-1)!
    : place === "blood"
      ? BLOOD[seat]!
      : place === "liver"
        ? PITS.liver[seat]!
        : place === "muscle"
          ? PITS.muscle[seat]!
          : place === "meal"
            ? GUT[0]!
            : [GATE.brain, -1.9];
/** Where every dot is at each count. */
const STAYS: readonly (readonly Stay[])[] = (() => {
  let now: Stay[] = (Object.keys(FIRST) as Place[]).flatMap((place) =>
    Array.from({ length: FIRST[place] }, (_, seat) => ({ place, seat })),
  );
  const all = [now];
  for (const moves of MOVES) {
    const next = [...now];
    const gone = new Set<number>();
    const taken = (place: Place): Set<number> =>
      new Set(next.filter((s) => s.place === place).map((s) => s.seat));
    const held = (place: Place): number =>
      now.filter((s) => s.place === place).length;
    const bloodAfter =
      held("blood") +
      moves.reduce(
        (n, [a, b, k]) => n + (b === "blood" ? k : a === "blood" ? -k : 0),
        0,
      );
    // Out of the blood first, so that those that come in have a place.
    const order = moves.toSorted(
      ([a], [b]) => Number(b === "blood") - Number(a === "blood"),
    );
    for (const [from, to, many] of order) {
      const here = now
        .map((s, i) => ({ s, i }))
        .filter(({ s, i }) => s.place === from && !gone.has(i));
      const gate: Vec = [outOf(to), FLOOR];
      const ranked =
        from === "blood"
          ? here.toSorted(
              (a, b) =>
                Number(b.s.seat >= bloodAfter) -
                  Number(a.s.seat >= bloodAfter) ||
                apart(seatAt(a.s), gate) - apart(seatAt(b.s), gate),
            )
          : from === "liver"
            ? here.toSorted((a, b) => b.s.seat - a.s.seat)
            : here.toSorted((a, b) => a.s.seat - b.s.seat);
      const full = taken(to);
      for (const { i } of ranked.slice(0, many)) {
        gone.add(i);
        let seat = 0;
        while (to !== "used" && full.has(seat)) {
          seat++;
        }
        full.add(seat);
        next[i] = { place: to, seat };
      }
    }
    now = next;
    all.push(now);
  }
  return all;
})();
export const heldAt = (count: number, place: Place): number =>
  STAYS[count]!.filter((s) => s.place === place).length;

/** The way from one place to another, in two parts: up to the vessel's wall, and on. */
const wayOf = (a: Stay, b: Stay): [Vec[], Vec[]] => {
  const [from, to] = [seatAt(a), seatAt(b)];
  const mid = (TOP + FLOOR) / 2 + 0.15;
  if (a.place === "meal" || a.place === "gut") {
    const at = (s: Stay): number =>
      s.place === "gut" ? inGut(s.seat) : s.place === "meal" ? 0 : TO_BLOOD;
    const line = stretch(GUT, at(a), at(b));
    const wall: Vec = [GATE.gut, FLOOR];
    return b.place === "gut"
      ? [line, []]
      : [
          [...line, wall],
          [wall, [GATE.gut + 0.1, mid], to],
        ];
  }
  if (a.place === "liver") {
    const wall: Vec = [GATE.liverOut, FLOOR];
    return [
      [from, [GATE.liverOut, FLOOR - 0.3], wall],
      [wall, [GATE.liverOut, mid], to],
    ];
  }
  const gate = outOf(b.place);
  const wall: Vec = [gate, FLOOR];
  return [
    [from, [gate, mid], wall],
    [wall, [gate, FLOOR - 0.3], to],
  ];
};

interface Dot {
  readonly at: Vec;
  readonly r: number;
  readonly going: boolean;
  readonly place: Place;
}
const SUGAR = 0.12;
/** Every dot at a count and between: in its place, or on its way to the next. */
export const sugarAt = (c: number): Dot[] => {
  const i = stepOf(c);
  const t = within(c, "sugar");
  const movers = STAYS[i]!.flatMap((s, k) =>
    s === STAYS[i + 1]![k] ? [] : [k],
  );
  // Those that go the same way go one after another.
  const turnOf = new Map<number, number>();
  const wayKey = (k: number): string =>
    `${STAYS[i]![k]!.place} ${STAYS[i + 1]![k]!.place}`;
  for (const key of new Set(movers.map(wayKey))) {
    const same = movers.filter((k) => wayKey(k) === key);
    same.forEach((k, n) =>
      turnOf.set(k, same.length === 1 ? 0.3 : n / (same.length - 1)),
    );
  }
  return STAYS[i]!.map((a, k): Dot => {
    const b = STAYS[i + 1]![k]!;
    // The meal is eaten first, and then comes in as the chart rises.
    const [first, takes] = a.place === "meal" ? [0.2, 0.33] : [0, 0.45];
    const start = lerp(first, 1 - takes, turnOf.get(k) ?? 0);
    const u = a === b ? 0 : ramp(t, start, start + takes);
    const [near, on] = u > 0 && u < 1 ? wayOf(a, b) : [[], []];
    const way = [...near, ...on.slice(1)];
    // It is in the one place up to the vessel's wall, and past it in the other.
    const crosses =
      on.length === 0 ? 0 : lengthOf(near) / Math.max(1e-6, lengthOf(way));
    const place = u >= 1 || (u > 0 && u >= crosses) ? b.place : a.place;
    const hidden =
      a.place === "meal"
        ? clamp(u / 0.06)
        : b.place === "used"
          ? 1 - clamp((u - 0.86) / 0.13)
          : 1;
    const at =
      u <= 0 ? seatAt(a) : u >= 1 ? seatAt(b) : stretch(way, 0, u).at(-1)!;
    return {
      at,
      r:
        SUGAR *
        (a.place === "used" || (a.place === "meal" && u === 0) ? 0 : hidden),
      going: u > 0 && u < 1,
      place,
    };
  });
};

/** A ring of sugar: glucose is drawn with six sides. */
const hexagons = (
  at: readonly Dot[],
  more: number,
  fill: string,
  key: string,
): Element =>
  facets(
    at.map(({ at: [x, y], r }) =>
      [0, 1, 2, 3, 4, 5].map((i): Vec => {
        const a = (Math.PI / 3) * i + Math.PI / 6;
        return [x + (r + more) * libm.cos(a), y + (r + more) * libm.sin(a)];
      }),
    ),
    fill,
    { key },
  );
const sugarIn = (
  c: number,
  key: string,
  of: (d: Dot) => boolean,
): Element[] => {
  const those = sugarAt(c).filter((d) => d.r > 0.01 && of(d));
  return those.length === 0
    ? []
    : [
        group({ key }, [
          hexagons(those, 0.035, HUE.rim, "rims"),
          hexagons(those, 0, HUE.sugar, "dots"),
        ]),
      ];
};

// ----- The hormones --------------------------------------------------------------------------------------------

type Hormone = "insulin" | "glucagon";
interface Messenger {
  /** How much of its hormone there has to be for it to be in the blood. */
  readonly over: number;
  /** Where it waits in the blood, or where it goes at once. */
  readonly waits: number;
  /** Where it lands, if it does. */
  readonly lands?: number;
}
const MESSENGERS: Readonly<Record<Hormone, readonly Messenger[]>> = {
  insulin: [
    { over: 0, waits: 1.9 },
    { over: 0.13, waits: -4.9 },
    { over: 0.3, waits: -1.9, lands: INSULIN_DOCKS.muscle[2] },
    { over: 0.4, waits: -2.25, lands: INSULIN_DOCKS.muscle[1] },
    { over: 0.5, waits: -2.6, lands: INSULIN_DOCKS.muscle[0] },
    { over: 0.6, waits: -2.95, lands: INSULIN_DOCKS.liver[2] },
    { over: 0.72, waits: -4.05, lands: INSULIN_DOCKS.liver[1] },
    { over: 0.84, waits: -4.45, lands: INSULIN_DOCKS.liver[0] },
  ],
  glucagon: [
    { over: 0, waits: 4.35 },
    { over: 0.2, waits: GLUCAGON_DOCKS[0], lands: GLUCAGON_DOCKS[0] },
    { over: 0.58, waits: -2.3, lands: GLUCAGON_DOCKS[2] },
    { over: 0.68, waits: -2.9, lands: GLUCAGON_DOCKS[1] },
    { over: 0.78, waits: -4.1 },
    { over: 0.86, waits: -4.6 },
  ],
};
/** Those of a hormone that are in the blood: where, how large, and whether one has landed. */
export const messengersAt = (
  c: number,
  hormone: Hormone,
): { at: Vec; size: number; landed: boolean }[] => {
  const amount = hormone === "insulin" ? insulinFor : glucagonFor;
  const i = stepOf(c);
  const now = amount(answered(c));
  const rises = amount(levelThen(HOURS[i + 1]!)) > amount(levelThen(HOURS[i]!));
  return MESSENGERS[hormone].flatMap((m) => {
    const here = clamp((now - m.over) / 0.1);
    if (here <= 0) {
      return [];
    }
    const before = amount(levelThen(HOURS[i]!)) >= m.over + 0.1;
    const wait: Vec = [m.waits, m.waits === m.lands ? DOCKED : LANE];
    const out =
      rises && !before
        ? stretch(
            [
              [GATE.pancreas, -1.55],
              [GATE.pancreas, FLOOR],
              [GATE.pancreas + 0.15, LANE],
              wait,
            ],
            0,
            here,
          ).at(-1)!
        : wait;
    const u =
      m.lands === undefined || m.waits === m.lands
        ? Number(m.lands !== undefined && here >= 1)
        : !before
          ? 0
          : // What came into the blood in the step before lands in this one.
            i > 0 && amount(levelThen(HOURS[i - 1]!)) < m.over + 0.1
            ? within(c, "lands")
            : Number(i > 0);
    const lands = m.lands ?? m.waits;
    return [
      {
        at:
          u > 0 && m.waits !== m.lands
            ? stretch([wait, [lands, LANE], [lands, DOCKED]], 0, u).at(-1)!
            : out,
        size: rises && !before ? clamp(here / 0.12) : here,
        landed: u >= 1,
      },
    ];
  });
};
/** Each hormone has a shape of its own: insulin four sides, glucagon three. */
export const markOf = (hormone: Hormone, [x, y]: Vec, r: number): Vec[] =>
  hormone === "insulin"
    ? box(x - 0.88 * r, y - 0.88 * r, x + 0.88 * r, y + 0.88 * r)
    : [
        [x - 1.12 * r, y + 0.85 * r],
        [x, y - 1.15 * r],
        [x + 1.12 * r, y + 0.85 * r],
      ];
const MARK = 0.135;
const messengers = (c: number, hormone: Hormone): Element => {
  const those = messengersAt(c, hormone);
  const loops = (more: number): Vec[][] =>
    those.map(({ at, size }) => markOf(hormone, at, (MARK + more) * size));
  return group({ key: `${hormone}InBlood` }, [
    facets(loops(0.035), "#ffffff", { key: "rims" }),
    facets(loops(0), HUE[hormone], { key: "marks" }),
  ]);
};
/**
 * The places on an organ that take one hormone and not the other: an
 * outline, empty until the hormone lands and fills it, since a paler mark
 * would read as a little of the hormone.
 */
const docks = (
  hormone: Hormone,
  at: readonly number[],
  key: string,
): Element => {
  const seats = (r: number) =>
    closedAll(at.map((x) => markOf(hormone, [x, DOCKED], r)));
  return group({ key }, [
    path(seats(MARK + 0.015), {
      fill: null,
      stroke: "#ffffff",
      width: 0.04,
      key: "rims",
    }),
    path(seats(MARK - 0.02), {
      fill: null,
      stroke: HUE[hormone],
      width: 0.045,
      key: "cups",
    }),
  ]);
};

/** How much of each hormone the pancreas lets out, as two columns. */
const GAUGE: Readonly<Record<Hormone, number>> = {
  insulin: -6.55,
  glucagon: -4.95,
};
const COLUMN = { low: 0.98, high: 2.62, half: 0.38 } as const;
const gauge = (c: number, hormone: Hormone): Element => {
  const amount = (hormone === "insulin" ? insulinFor : glucagonFor)(
    answered(c),
  );
  const x = GAUGE[hormone];
  const { low, high, half } = COLUMN;
  return group({ key: `${hormone}Level` }, [
    facets([box(x - half, low, x + half, high)], HUE[hormone], {
      key: "column",
      opacity: 0.2,
    }),
    facets(
      [box(x - half, low, x + half, lerp(low, high, amount))],
      HUE[hormone],
      {
        key: "fill",
      },
    ),
    facets([markOf(hormone, [x, high + 0.36], 0.23)], HUE[hormone], {
      key: "mark",
    }),
    word("said", hormone, [x, low - 0.36], 0.3),
  ]);
};

// ----- The organs -------------------------------------------------------------------------------------------------

const vessel = (): Element[] => {
  const branch = (x: number, y0: number, y1: number, w: number): Vec[] =>
    box(x - w, y0, x + w, y1);
  const [a, b] = ENDS;
  const both = (more: number): Vec[][] => [
    box(a, FLOOR - more, b, TOP + more),
    branch(GATE.gut, -1.2, FLOOR, 0.2 + more),
    branch(GATE.pancreas, -1.6, FLOOR, 0.2 + more),
    branch(GATE.brain, -1.35, FLOOR, 0.2 + more),
  ];
  return [
    group({ key: "vessel" }, [
      ...both(0.08).map((l, i) => facets([l], HUE.wall, { key: `wall${i}` })),
      ...both(0).map((l, i) => facets([l], HUE.blood, { key: `inside${i}` })),
    ]),
  ];
};
const gut = (): Element =>
  group({ key: "gut" }, [
    ...tubes([GUT], 0.56, 0.1, { membrane: HUE.gut, lumen: HUE.lumen }).map(
      (e, i): Element => ({ ...e, key: ["wall", "lumen"][i]! }),
    ),
  ]);
const PANCREAS = through(
  [
    [-4.75, -1.0],
    [-4.35, -1.28],
    [-3.95, -1.1],
    [-3.72, -0.72],
    [-3.3, -0.62],
    [-2.9, -0.5],
    [-2.5, -0.42],
    [-2.05, -0.16],
    [-1.6, 0.1],
    [-1.22, 0.42],
    [-1.3, 0.72],
    [-1.7, 0.74],
    [-2.15, 0.6],
    [-2.6, 0.5],
    [-3.05, 0.42],
    [-3.5, 0.44],
    [-4.0, 0.36],
    [-4.5, 0.16],
    [-4.85, -0.2],
    [-4.95, -0.62],
  ],
  6,
  true,
)
  .map(put(-3.885, -1.805, 0.7, 0.75))
  .map((p, i): Vec => {
    // Its edge is made of small lobes.
    const s = 0.032 * libm.sin(i * 1.05);
    return [p[0] + s, p[1] + s];
  });
const ISLETS: readonly Vec[] = [
  [-4.3, -0.35],
  [-3.45, -0.1],
  [-2.65, 0.05],
  [-1.85, 0.4],
].map(([x, y]) => put(-3.885, -1.805, 0.7, 0.75)([x!, y!]));
export const pancreas = (): Element =>
  group({ key: "pancreas" }, [
    facets([PANCREAS], HUE.pancreas, { key: "body" }),
    facets(
      ISLETS.map((p) => oval(p, 0.21, 0.19, 24)),
      "#fdf3dc",
      { key: "islets" },
    ),
    facets(
      ISLETS.flatMap(([x, y]) =>
        (
          [
            [-0.09, 0.05],
            [0.03, 0.08],
            [-0.02, -0.07],
          ] as const
        ).map(([dx, dy]) => markOf("insulin", [x + dx, y + dy], 0.045)),
      ),
      HUE.insulin,
      { key: "insulinCells" },
    ),
    facets(
      ISLETS.map(([x, y]) => markOf("glucagon", [x + 0.11, y - 0.03], 0.05)),
      HUE.glucagon,
      { key: "glucagonCells" },
    ),
  ]);
const pits = (at: readonly Vec[], fill: string): Element =>
  facets(
    at.map((p) => oval(p, 0.14, 0.14, 18)),
    fill,
    { key: "pits" },
  );
/** The liver itself, with none of what it holds. */
export const liverAlone = (): Element[] => [
  facets([oval([0.3, -2.42], 0.15, 0.27, 24, -0.7)], "#6f9a4c", {
    key: "gallbladder",
  }),
  facets([LIVER], HUE.liver, { key: "body" }),
  strokes(
    [
      [
        [0.86, -0.82],
        [0.8, -1.3],
        [0.7, -1.74],
      ],
    ],
    HUE.liverPit,
    0.05,
    { key: "fold" },
  ),
];
const liver = (): Element =>
  group({ key: "liver" }, [
    ...liverAlone(),
    pits(PITS.liver, HUE.liverPit),
    docks("insulin", INSULIN_DOCKS.liver, "insulinDocks"),
    docks("glucagon", GLUCAGON_DOCKS, "glucagonDocks"),
  ]);
/** A muscle itself, with none of what it holds. */
export const muscleAlone = (): Element[] => {
  const M = put(0.436, 1.335, 0.664, 0.7);
  const strand = (u: number): Vec[] =>
    through(
      (
        [
          [lerp(2.62, 2.5, u), lerp(-3.45, -3.8, u)],
          [lerp(4.1, 3.4, u), lerp(-3.2, -4.45, u)],
          [lerp(5.6, 5.0, u), lerp(-3.45, -4.95, u)],
          [lerp(6.4, 6.2, u), lerp(-4.9, -5.2, u)],
        ] as Vec[]
      ).map(M),
    );
  return [
    facets(
      [
        through(
          [
            [2.75, -3.3],
            [2.35, -3.32],
            [2.28, -3.75],
            [2.6, -3.9],
          ],
          5,
          true,
        ).map(M),
        through(
          [
            [6.05, -4.9],
            [6.45, -4.9],
            [6.95, -5.95],
            [6.6, -6.02],
            [6.1, -5.4],
          ],
          5,
          true,
        ).map(M),
      ],
      HUE.tendon,
      { key: "tendons" },
    ),
    facets([BELLY], HUE.muscle, { key: "body" }),
    strokes([0.12, 0.37, 0.62, 0.87].map(strand), HUE.musclePit, 0.035, {
      key: "fibers",
    }),
  ];
};
const muscle = (): Element =>
  group({ key: "muscle" }, [
    ...muscleAlone(),
    pits(PITS.muscle, HUE.musclePit),
    docks("insulin", INSULIN_DOCKS.muscle, "insulinDocks"),
  ]);
export const brain = (): Element => {
  const B = put(2.84, -1.814, 0.71, 0.68);
  const on = (line: readonly Vec[]): Vec[] => line.map(B);
  return group({ key: "brain" }, [
    facets(
      [
        through(
          [
            [4.55, -0.55],
            [4.95, -0.6],
            [5.0, -1.2],
            [4.85, -1.62],
            [4.55, -1.6],
            [4.6, -1.1],
          ],
          6,
          true,
        ).map(B),
      ],
      "#d8a195",
      { key: "stem" },
    ),
    facets([oval([4.05, -0.72], 0.52, 0.36, 40, -0.15).map(B)], "#d8a195", {
      key: "cerebellum",
    }),
    strokes(
      [0.12, -0.02, -0.16].map((d): Vec[] =>
        on([
          [3.65, -0.72 + d],
          [4.05, -0.8 + d],
          [4.45, -0.76 + d],
        ]),
      ),
      HUE.fold,
      0.035,
      { key: "stripes" },
    ),
    facets(
      [
        through(
          [
            [3.45, -0.35],
            [3.32, 0.1],
            [3.55, 0.55],
            [4.0, 0.88],
            [4.55, 1.05],
            [5.15, 1.05],
            [5.75, 0.9],
            [6.25, 0.58],
            [6.5, 0.12],
            [6.42, -0.32],
            [6.05, -0.58],
            [5.6, -0.6],
            [5.25, -0.82],
            [4.75, -0.72],
            [4.4, -0.45],
            [3.9, -0.45],
          ],
          8,
          true,
        ).map(B),
      ],
      HUE.brain,
      { key: "cerebrum" },
    ),
    strokes(
      [
        on([
          [5.02, 1.02],
          [4.9, 0.6],
          [5.08, 0.25],
          [4.95, -0.05],
        ]),
        on([
          [6.1, -0.42],
          [5.5, -0.3],
          [4.95, -0.28],
          [4.5, -0.05],
        ]),
        on([
          [3.65, 0.35],
          [4.0, 0.3],
          [4.2, 0.55],
          [4.5, 0.6],
        ]),
        on([
          [3.55, -0.1],
          [3.95, -0.08],
          [4.15, 0.18],
          [4.5, 0.22],
        ]),
        on([
          [5.4, 0.85],
          [5.45, 0.5],
          [5.8, 0.4],
          [5.85, 0.1],
        ]),
        on([
          [6.3, 0.25],
          [6.0, 0.05],
          [5.6, 0.02],
          [5.4, 0.2],
        ]),
      ],
      HUE.fold,
      0.05,
      { key: "folds" },
    ),
  ]);
};

/** Which way the sugar goes at a count, by an arrow at each gate. */
const flows = (c: number): Element[] => {
  const i = stepOf(c);
  const t = within(c, "sugar");
  const on = (from: Place, to: Place): number => {
    const goes = (k: number): boolean =>
      k >= 0 &&
      MOVES[k]!.some(
        ([a, b]) => (a === "meal" ? "gut" : a) === from && b === to,
      );
    // Before the meal the liver lets out what is taken.
    const rest = from === "liver" && to === "blood";
    const [was, is] = [i === 0 ? rest : goes(i - 1), goes(i)];
    return lerp(Number(was), Number(is), ramp(t, 0, 0.12));
  };
  const arrow = (key: string, u: number, line: Vec[]): Element[] =>
    shown(key, u, () => arrows([line], "#8a4b00", 0.09));
  return [
    ...arrow("fromGut", on("gut", "blood"), [
      [GATE.gut, -1.15],
      [GATE.gut, -0.5],
    ]),
    ...arrow("intoLiver", on("blood", "liver"), [
      [GATE.liverIn, -0.5],
      [GATE.liverIn, -1.03],
    ]),
    ...arrow("outOfLiver", on("liver", "blood"), [
      [GATE.liverOut, -1.02],
      [GATE.liverOut, -0.5],
    ]),
    ...arrow("intoMuscle", on("blood", "muscle"), [
      [GATE.muscle, -0.5],
      [GATE.muscle, -1.02],
    ]),
    group({ key: "intoBrain" }, [
      ...sugarIn(c, "taken", (d) => d.place === "used"),
      ...arrows(
        [
          [
            [GATE.brain, -0.5],
            [GATE.brain, -1.15],
          ],
        ],
        "#8a4b00",
        0.09,
      ),
    ]),
  ];
};

// ----- The chart --------------------------------------------------------------------------------------------------

const PLOT = { left: -2.5, right: 7.3, low: 0.98, high: 3.15 } as const;
const RANGE: readonly [number, number] = [62, 146];
export const USUAL: readonly [number, number] = [70, 140];
const across = (hour: number): number =>
  lerp(PLOT.left, PLOT.right, (hour + 1) / 8.15);
const up = (level: number): number =>
  lerp(PLOT.low, PLOT.high, (level - RANGE[0]) / (RANGE[1] - RANGE[0]));
const chart = (c: number): Element[] => {
  const hour = hourOf(c);
  const line = Array.from({ length: 97 }, (_, i): Vec => {
    const h = lerp(-1, hour, i / 96);
    return [across(h), up(levelThen(h))];
  });
  const [low, high] = USUAL.map(up) as [number, number];
  const at = line.at(-1)!;
  return [
    group({ key: "usualRange" }, [
      facets([box(PLOT.left, low, PLOT.right, high)], HUE.usual, {
        key: "band",
        opacity: 0.24,
      }),
      word(
        "said",
        "usual range",
        [PLOT.right - 0.15, high - 0.36],
        0.3,
        "right",
      ),
    ]),
    group({ key: "axes" }, [
      strokes(
        [
          [
            [PLOT.left, PLOT.low],
            [PLOT.right, PLOT.low],
          ],
        ],
        "#8a8f94",
        0.04,
        {
          key: "hours",
        },
      ),
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((h) =>
        word(
          `hour${h}`,
          h === 0
            ? "a meal"
            : h === 1
              ? "1 hour"
              : h === 7
                ? "7 hours"
                : `${h}`,
          [h === 7 ? PLOT.right + 0.1 : across(h), PLOT.low - 0.35],
          0.27,
          h === 7 ? "right" : "center",
        ),
      ),
      ...USUAL.flatMap((mg, i) => [
        word(
          `mass${i}`,
          `${mg} mg/dL`,
          [PLOT.left - 0.15, up(mg) + 0.03],
          0.27,
          "right",
        ),
        word(
          `molar${i}`,
          `${["3.9", "7.8"][i]!} mmol/L`,
          [PLOT.left - 0.15, up(mg) - 0.3],
          0.27,
          "right",
        ),
      ]),
    ]),
    group({ key: "level" }, [
      strokes([line], HUE.level, 0.13, { key: "line" }),
      facets([oval(at, 0.25, 0.25, 32)], HUE.rim, { key: "rim" }),
      facets([oval(at, 0.2, 0.2, 32)], HUE.level, { key: "now" }),
    ]),
  ];
};

// ----- The words ------------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  [
    "before a meal, blood sugar is steady:",
    "the liver lets out what brain and body take",
  ],
  [
    "a meal: sugar comes in, the level rises,",
    "so the pancreas lets out more insulin",
  ],
  [
    "insulin tells the liver and muscle to store sugar,",
    "so the level comes down",
  ],
  ["the level is back, so insulin fades:", "its work turned it down"],
  [
    "hours later, more is taken than let out:",
    "the level starts to fall, so glucagon rises",
  ],
  [
    "glucagon tells the liver to let more sugar out:",
    "the level is back, so glucagon fades",
  ],
];
const LIVER_DOES = [
  "liver: lets sugar out",
  "liver",
  "liver: stores sugar",
  "liver: stores sugar",
  "liver: lets little out",
  "liver: lets sugar out",
];
const written = (c: number): Element[] => {
  // What is under way is said as soon as it begins.
  const now = Math.ceil(c - 0.05);
  return [
    word("title", SAID[now]![0], [-7.3, 3.94], 0.38, "left"),
    word("titleToo", SAID[now]![1], [-7.3, 3.47], 0.38, "left"),
    word("gutSaid", "gut", [-3.2, -3.28], 0.3),
    word("pancreasSaid", "pancreas", [-6.1, -3.28], 0.3),
    word("liverSaid", LIVER_DOES[now]!, [-0.1, -3.28], 0.3),
    word(
      "muscleSaid",
      now === 2 || now === 3
        ? "muscle: stores sugar"
        : now > 3
          ? "muscle: keeps its own"
          : "muscle",
      [3.5, -3.28],
      0.3,
    ),
    word("brainSaid", "brain", [6.4, -3.28], 0.3),
  ];
};

// ----- The drawing ----------------------------------------------------------------------------------------------

const drawing = (c: number): Element[] => [
  ...chart(c),
  ...vessel(),
  gut(),
  pancreas(),
  liver(),
  muscle(),
  brain(),
  ...flows(c),
  ...sugarIn(c, "mealSugar", (d) => d.place === "gut" || d.place === "meal"),
  ...sugarIn(c, "bloodSugar", (d) => d.place === "blood"),
  ...sugarIn(c, "liverStore", (d) => d.place === "liver"),
  ...sugarIn(c, "muscleStore", (d) => d.place === "muscle"),
  messengers(c, "insulin"),
  messengers(c, "glucagon"),
  gauge(c, "insulin"),
  gauge(c, "glucagon"),
  ...written(c),
];

export interface BloodSugarBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["vessel", "gut", "pancreas", "liver", "muscle", "brain"];
export const drawBloodSugar = (b: BloodSugarBuild): Element[] => [
  group(
    { key: "bloodSugarBalance", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, ["body", "cerebrum"]),
  ),
];
export const BLOOD_SUGAR_BOUNDS: readonly [number, number, number, number] = [
  -7.5, -3.38, 7.5, 4.25,
];
/** The gut's bend, nearest the pancreas. */
const GUT_BEND = GUT.filter(([, y]) => y > -2).reduce((a, b) =>
  b[0] < a[0] ? b : a,
);
/** A place of a store or the blood whose dot never leaves it. */
const STILL = STAYS[0]!.findIndex(
  (s, k) => s.place === "blood" && STAYS.every((at) => at[k] === s),
);
/** Where a label for each part ends. */
export function bloodSugarAnchors(b: BloodSugarBuild): Record<string, Vec> {
  const c = b.course;
  const meal = sugarAt(c).find((d) => d.place === "gut" && d.r > 0.1);
  return {
    level: [across(hourOf(c)), up(levelAt(c))],
    usualRange: [PLOT.left + 0.4, up(124)],
    insulinLevel: [GAUGE.insulin, COLUMN.low + 0.1],
    glucagonLevel: [GAUGE.glucagon, COLUMN.low + 0.1],
    vessel: [-6.4, TOP + 0.04],
    bloodSugar: seatAt(STAYS[0]![STILL]!),
    insulinInBlood: [MESSENGERS.insulin[0]!.waits, LANE],
    glucagonInBlood: [MESSENGERS.glucagon[0]!.waits, LANE],
    pancreas: [-6.75, -2.35],
    gut: [GUT_BEND[0] - 0.23, GUT_BEND[1]],
    ...(meal === undefined ? {} : { mealSugar: meal.at }),
    liver: [-1.2, -2.68],
    liverStore: PITS.liver[0]!,
    muscle: [4.55, -1.95],
    muscleStore: PITS.muscle[0]!,
    brain: [6.75, -1.62],
  };
}
/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  mealSugar: 'is drawn at "course" 1 and 2, the meal in the gut',
  fromGut: 'is drawn at "course" 1 to 3, the sugar of the meal coming in',
  intoLiver: 'is drawn at "course" 2 and 3, the liver storing sugar',
  intoMuscle: 'is drawn at "course" 2 and 3, the muscle storing sugar',
  outOfLiver: 'is drawn at "course" 0, 4 and 5, the liver letting sugar out',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): BloodSugarBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, before a meal, to ${LAST}, the liver's sugar let out, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const BloodSugarBalance = component({
  describe:
    "How insulin and glucagon keep blood sugar steady: the level on a chart, and the liver storing sugar and letting it out.",
  props,
  presets: "asset",
  render: (p: Props) => drawBloodSugar(buildOf(p)),
  anchors: (p: Props) => bloodSugarAnchors(buildOf(p)),
  bounds: () => BLOOD_SUGAR_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawBloodSugar({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
