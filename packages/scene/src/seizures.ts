/**
 * What a seizure is, and epilepsy (notebooks/assets.md, "Seizures and
 * epilepsy"): what to do when someone has one, first and by default; many
 * nerve cells firing together; the kinds; that a seizure isn't always
 * epilepsy; who gets it and why; how it is found; what treatments do;
 * living with it; and, for whoever asks, how rare sudden death is.
 *
 * Nothing here flashes, because someone who watches may have seizures
 * from light. What moves only fades once from one state to the next, and
 * cells that fire are told from cells at rest by their color, which is as
 * bright (`HUE.firing`, `HUE.resting`).
 *
 * The cells are a small model (`RUN`): each fires now and then by itself,
 * and when enough of the cells linked to it fire. How many it takes comes
 * from one state, how strongly the cells hold each other back. The trace
 * is the count of the cells drawn that fire, moment by moment. Dots and
 * bars are as many, or as long, as the numbers beside them.
 */

import { type Spot, kneeling, lying } from "./cardiac-arrest.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { FROM_ABOVE } from "./stroke-shapes.ts";
import { drawnKeys } from "./unseen.ts";

export const SEIZURE_VIEWS = [
  "act",
  "fires",
  "kinds",
  "once",
  "who",
  "found",
  "treated",
  "living",
  "rare",
] as const;
export type SeizureView = (typeof SEIZURE_VIEWS)[number];
export const LAST: Readonly<Record<SeizureView, number>> = {
  act: 3,
  fires: 3,
  kinds: 2,
  once: 2,
  who: 2,
  found: 2,
  treated: 3,
  living: 2,
  rare: 1,
};
export interface SeizureBuild {
  readonly shows: SeizureView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

export const HUE = {
  said: "#8a8f98",
  urgent: "#c22f45",
  plea: "#e0455a",
  onUrgent: "#ffffff",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  soft: "#7d8fc4",
  mat: "#cdd6e8",
  clock: "#5f7f98",
  clockFace: "#dfe9f2",
  spoon: "#8b95a1",
  never: "#6b5a50",
  person: "#8494a8",
  far: "#6d7d92",
  /** A cell that fires, and one at rest: as bright, and told apart by color. */
  firing: "#e08a1e",
  resting: "#8ea3b8",
  held: "#4f7fb0",
  brain: "#ead9d2",
  brainLine: "#b79d94",
  trace: "#8a8f98",
  counted: "#5f7f98",
  maybe: "#74b0dc",
  epilepsy: "#7a5fb5",
  gain: "#3f8f86",
  harm: "#b3563c",
  without: "#8b95a1",
  track: "#d3d8de",
  none: "#aeb9c4",
  known: "#3f8f86",
  plain: "#6b8fb0",
} as const;
const BEHIND = { container: false } as const;
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, "left", fill),
  );
/** Straight lines in one color. */
const strokes = (
  all: readonly (readonly Vec[])[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element => lines(all, width, { ...extra, stroke });
const head = (says: string, at: Vec): Element =>
  word("head", says, at, 0.29, "left");
/** Said under every picture but the first, which says all of it. */
export const CALL =
  "A first seizure, one longer than 5 minutes, another soon after, or not waking up? Call the emergency number.";
const call = (): Element =>
  word("callNow", CALL, [-7.45, -3.31], 0.27, "left", HUE.plea);
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: slowly, over most of the step, so nothing flashes. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 0.9) / 0.8);
const EACH = 0.145;
/** Some of a hundred as ten rows of ten dots, the rest gray. */
function hundred(
  key: string,
  parts: readonly (readonly [key: string, n: number, fill: string])[],
  [x, y]: Vec,
): Element {
  let from = 0;
  const some = (k: string, n: number, hue: string): Element => {
    const first = from;
    from += n;
    return dots(
      Array.from(
        { length: n },
        (_, j) =>
          [
            x + EACH * ((first + j) % 10),
            y - EACH * Math.floor((first + j) / 10),
            0.06,
          ] as const,
      ),
      hue,
      { key: k, ...BEHIND },
    );
  };
  const all = parts.map(([k, n, fill]) => some(k, n, fill));
  return group({ key }, [...all, some("rest", 100 - from, HUE.none)]);
}
/** Part of a track that stands for the whole of a scale, its number after it. */
const gauge = (
  key: string,
  [x, y]: Vec,
  whole: number,
  share: number,
  fill: string,
  says: string,
): Element[] => [
  facets([box(x, y - 0.11, x + whole, y + 0.11)], HUE.track, {
    key: `${key}Of`,
    ...BEHIND,
  }),
  facets([box(x, y - 0.11, x + whole * share, y + 0.11)], fill, {
    key,
    ...BEHIND,
  }),
  word(`${key}Says`, says, [x + whole + 0.1, y - 0.09], 0.25, "left"),
];
/** A heading under a colored band, with lines under it. */
const listed = (
  key: string,
  heading: string,
  says: readonly string[],
  [x, y]: Vec,
  wide: number,
  fill: string,
  plain = 1,
  more: readonly Element[] = [],
): Element[] =>
  part(
    key,
    [
      facets([box(x, y + 0.33, x + wide, y + 0.4)], fill, {
        key: "band",
        ...BEHIND,
      }),
      head(heading, [x, y - 0.05]),
      ...small("says", says, [x, y - 0.43]),
      ...more,
    ],
    plain,
  );

// ----- What to do -------------------------------------------------------------------------------------------------

const CARD = { x: -7.45, w: 3.58, apart: 3.774, y0: -1.0, y1: 2.62 } as const;
const cardAt = (i: number): Box => [
  CARD.x + i * CARD.apart,
  CARD.y0,
  CARD.x + i * CARD.apart + CARD.w,
  CARD.y1,
];
export const CARDS = [
  {
    key: "keepSafe",
    name: "1  Keep them safe",
    says: [
      "Clear hard things away and",
      "cushion the head. Move",
      "them only if they are",
      "in danger.",
    ],
  },
  {
    key: "timeIt",
    name: "2  Time it",
    says: [
      "Look at a clock when it",
      "starts. Most stop by",
      "themselves. More than",
      "5 minutes: call.",
    ],
  },
  {
    key: "handsOff",
    name: "3  Nothing in mouth",
    says: [
      "Don't hold them down. Put",
      "nothing in the mouth, not",
      "even fingers. No food or",
      "drink until fully awake.",
    ],
  },
  {
    key: "onTheirSide",
    name: "4  Then on their side",
    says: [
      "When the shaking stops,",
      "roll them on their side.",
      "Stay, and talk calmly until",
      "they are fully awake.",
    ],
  },
] as const;
const SIZE = 0.68;
/** Someone on their side, from above, the mat they lie on turned a little, so it doesn't look like crawling: an arm out, a hand under the cheek, the upper knee bent. */
const onSide = ([x, y]: Vec, size: number): Element => {
  const [c, s] = [libm.cos(-0.24), libm.sin(-0.24)];
  const turned = ([px, py]: Vec): Vec => {
    const [u, v] = [(px - 1.35) * size, (py - 0.6) * size];
    return [x + u * c - v * s, y + u * s + v * c];
  };
  const limbs = (
    key: string,
    all: readonly (readonly Vec[])[],
    color: string,
    width: number,
  ): Element =>
    strokes(
      all.map((l) => l.map(turned)),
      color,
      width * size,
      { key },
    );
  return group({ key: "onSide" }, [
    facets([box(-0.35, -0.15, 3.1, 1.35).map(turned)], HUE.mat, {
      key: "mat",
      ...BEHIND,
    }),
    limbs(
      "under",
      [
        [
          [0.66, 0.86],
          [0.86, 0.12],
          [0.34, 0.1],
        ],
        [
          [1.5, 0.94],
          [2.2, 0.98],
          [2.86, 0.96],
        ],
      ],
      HUE.far,
      0.2,
    ),
    limbs(
      "back",
      [
        [
          [0.68, 0.92],
          [1.5, 0.92],
        ],
      ],
      HUE.person,
      0.42,
    ),
    limbs(
      "over",
      [
        [
          [0.66, 0.78],
          [0.5, 0.42],
          [0.12, 0.6],
        ],
        [
          [1.5, 0.82],
          [1.72, 0.1],
          [2.36, 0.14],
        ],
      ],
      HUE.person,
      0.2,
    ),
    dots([[...turned([0.14, 0.92]), 0.23 * size]], HUE.person, { key: "body" }),
  ]);
};
const ring = ([x, y]: Vec, r: number, from = 0, to = TAU): Vec[] =>
  Array.from({ length: 49 }, (_, i): Vec => {
    const a = lerp(from, to, i / 48);
    return [x + r * libm.sin(a), y + r * libm.cos(a)];
  });
/** A clock whose hands hold still, with its first five minutes marked. */
const clock = ([x, y]: Vec): Element[] => [
  dots([[x, y, 0.72]], HUE.clock, { key: "clockRim" }),
  dots([[x, y, 0.63]], HUE.clockFace, { key: "clockFace", ...BEHIND }),
  facets([[[x, y], ...ring([x, y], 0.55, 0, TAU / 12)]], HUE.firing, {
    key: "fiveMinutes",
    ...BEHIND,
  }),
  strokes(
    Array.from({ length: 12 }, (_, i): Vec[] => {
      const a = (i * TAU) / 12;
      return [0.5, 0.58].map((r): Vec => [
        x + r * libm.sin(a),
        y + r * libm.cos(a),
      ]);
    }),
    HUE.clock,
    0.03,
    { key: "ticks" },
  ),
  strokes(
    [
      [
        [x - 0.2, y + 0.24],
        [x, y],
        [x, y + 0.48],
      ],
    ],
    INK,
    0.055,
    { key: "hands" },
  ),
];
/** A spoon, struck out. */
const noSpoon = ([x, y]: Vec): Element[] => [
  strokes(
    [
      [
        [x - 0.36, y - 0.3],
        [x + 0.1, y + 0.09],
      ],
    ],
    HUE.spoon,
    0.08,
    { key: "handle" },
  ),
  facets(
    [
      ring([0, 0], 1).map(([u, v]): Vec => {
        const [a, b] = [u * 0.24, v * 0.15];
        return [x + 0.27 + a * 0.76 - b * 0.65, y + 0.23 + a * 0.65 + b * 0.76];
      }),
    ],
    HUE.spoon,
    { key: "bowl", ...BEHIND },
  ),
  strokes(
    [
      ring([x, y], 0.66),
      [
        [x - 0.47, y + 0.47],
        [x + 0.47, y - 0.47],
      ],
    ],
    HUE.never,
    0.09,
    { key: "struckOut" },
  ),
];
function cardArt(i: number, [x0, , x1]: Box): Element[] {
  const spot: Spot = { at: [x0 + 0.55, 0.62], size: SIZE };
  const middle: Vec = [(x0 + x1) / 2, 1.25];
  return i === 0
    ? [
        facets([box(x0 + 0.3, 0.58, x0 + 0.92, 0.72)], HUE.soft, {
          key: "cushion",
          ...BEHIND,
        }),
        lying("lies", { at: [x0 + 0.55, 0.68], size: SIZE }),
        kneeling("helps", spot, [0.34, 0.46], 1),
      ]
    : i === 1
      ? clock(middle)
      : i === 2
        ? noSpoon(middle)
        : [onSide([middle[0], 1.24], 0.62)];
}
// Only a card's picture waits for its step. Its words are always at full
// strength, for whoever needs a later one now.
const lit = (step: number, i: number): number =>
  lerp(0.38, 1, clamp(step - i + 1));
export const WHEN = [
  [
    "• it lasts more than 5 minutes",
    "• it is their first, or you don't know",
    "• another one follows soon after",
  ],
  [
    "• they don't wake up fully after it",
    "• they are hurt, or have trouble breathing",
    "• it happens in water",
  ],
  [
    "• they are pregnant",
    "• they have diabetes",
    "• it is different from their usual ones",
  ],
] as const;
function act({ step }: SeizureBuild): Element[] {
  return [
    word("title", "A seizure: what to do", [-7.45, 3.85], 0.42, "left"),
    group({ key: "now" }, [
      facets([box(-7.45, 2.82, 7.45, 3.48)], HUE.urgent, { key: "bar" }),
      word(
        "first",
        "Longer than 5 minutes, or a first seizure? Call the emergency number now.",
        [-7.25, 3.04],
        0.33,
        "left",
        HUE.onUrgent,
      ),
    ]),
    ...CARDS.map((c, i) => {
      const at = cardAt(i);
      return group({ key: c.key }, [
        facets([box(...at)], HUE.card, { key: "paper", ...BEHIND }),
        lines([[...box(...at), [at[0], at[1]]]], 0.03, {
          key: "paperRim",
          stroke: HUE.cardRim,
        }),
        word("name", c.name, [at[0] + 0.2, at[3] - 0.46], 0.32, "left", INK),
        group({ key: "art", opacity: lit(step, i) }, cardArt(i, at)),
        ...small("says", c.says, [at[0] + 0.2, 0.17], INK),
      ]);
    }),
    group({ key: "whenToCall" }, [
      word(
        "callIf",
        "Call the emergency number (911, 999, 112, or the one where you are) if:",
        [-7.45, -1.35],
        0.29,
        "left",
        HUE.plea,
      ),
      ...WHEN.flatMap((says, i) =>
        small(`when${i}x`, says, [-7.45 + 5 * i, -1.71]),
      ),
      word(
        "notBreathing",
        "The shaking has stopped and they aren't breathing normally? Call, and start CPR.",
        [-7.45, -2.74],
        0.25,
        "left",
        HUE.plea,
      ),
    ]),
    word(
      "stares",
      "Only staring, or confused and wandering? Stay with them, don't hold them, and guide them gently away from danger.",
      [-7.45, -3.03],
      0.25,
      "left",
      HUE.said,
    ),
    word(
      "source",
      "From the UK health service, MedlinePlus and the Epilepsy Society. If they have a plan for their seizures, follow it.",
      [-7.45, -3.33],
      0.24,
      "left",
      HUE.said,
    ),
  ];
}

// ----- Cells that fire together -----------------------------------------------------------------------------------

const GRID = { across: 14, rows: 8 } as const;
const TALL = Math.sqrt(3) / 2;
/** Where the cells are, one apart. */
const GRID_AT: readonly Vec[] = Array.from({ length: GRID.rows }, (_, r) =>
  Array.from({ length: GRID.across }, (_, c): Vec => [
    c + (r % 2) * 0.5,
    r * TALL,
  ]),
).flat();
/** Where a seizure begins here. */
const FOCUS: Vec = [3, 3.5 * TALL];
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** A number from 0 to 1 that is the same each time for the same `n`. */
const unit = (n: number): number => {
  let h = (n ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** The cells each cell is linked to: those beside it, and one or more a little farther off. */
export const LINKED: readonly (readonly number[])[] = (() => {
  const out = GRID_AT.map(
    (a, i) =>
      new Set(
        GRID_AT.flatMap((b, j) => (j !== i && far(a, b) < 1.01 ? [j] : [])),
      ),
  );
  GRID_AT.forEach((a, i) => {
    const off = GRID_AT.flatMap((b, j) =>
      far(a, b) > 1.5 && far(a, b) < 2.3 ? [j] : [],
    );
    const j = off[Math.floor(unit(i * 31) * off.length)]!;
    out[i]!.add(j);
    out[j]!.add(i);
  });
  return out.map((l) => [...l]);
})();
const STIRS = new Set(
  GRID_AT.flatMap((c, i) => (far(c, FOCUS) < 0.9 ? [i] : [])),
);
const MODEL = {
  ticks: 176,
  /** For how long a cell can't fire again. */
  tired: 6,
  /** How often the place where it begins stirs by itself. */
  stirs: 11,
  /** How often any cell fires by itself. */
  own: 0.012,
  /** How strongly a cell is held where the hold has failed. */
  failed: 0.1,
  /** When the seizure ends, and for how long hardly a cell fires after it. */
  ends: 132,
  quiet: 18,
} as const;
/** Over how wide a place around where it begins the hold has failed, by moment. */
const FAILS: readonly Vec[] = [
  [0, 0],
  [44, 0],
  [54, 3.2],
  [84, 3.2],
  [96, 14],
  [MODEL.ends, 14],
  [MODEL.ends + 2, 0],
  [MODEL.ticks, 0],
];
const failsAt = (t: number): number => {
  const i = Math.max(
    1,
    FAILS.findIndex(([at]) => t <= at),
  );
  const [[a, x], [b, y]] = [FAILS[i - 1]!, FAILS[i]!];
  return lerp(x, y, (t - a) / (b - a));
};
/** How strongly each cell is held back by the others, 0 to 1, at a moment. */
const holdOf = (cell: number, t: number): number => {
  const wide = failsAt(t);
  return wide > 0 && far(GRID_AT[cell]!, FOCUS) <= wide ? MODEL.failed : 1;
};
/** How strongly the cells hold each other back, all together. */
export const holdAt = (t: number): number =>
  GRID_AT.reduce((s, _, i) => s + holdOf(i, t), 0) / GRID_AT.length;
/** How many of the cells linked to a cell have to fire for it to fire too. */
export const needed = (hold: number): number => 10 * hold;
/** Which cells fire at each moment. */
export const RUN: readonly (readonly number[])[] = (() => {
  const out: number[][] = [];
  const rest = GRID_AT.map(() => 0);
  for (let t = 0; t < MODEL.ticks; t++) {
    const before = new Set(out[t - 1]);
    const quiet = t >= MODEL.ends && t < MODEL.ends + MODEL.quiet;
    const now = GRID_AT.flatMap((_, i) => {
      if (rest[i]! > 0 || quiet) {
        return [];
      }
      const from = LINKED[i]!.filter((j) => before.has(j)).length;
      return from >= needed(holdOf(i, t)) ||
        unit(t * 977 + i * 13) < MODEL.own ||
        (STIRS.has(i) && t % MODEL.stirs === 0)
        ? [i]
        : [];
    });
    const fired = new Set(now);
    rest.forEach((n, i) => {
      rest[i] = fired.has(i) ? MODEL.tired : Math.max(0, n - 1);
    });
    out.push(now);
  }
  return out;
})();
export const CELL_COUNT = GRID_AT.length;
/** The moment each step holds still at. */
export const MOMENTS = [16, 79, 117, 142] as const;
export const momentAt = (step: number): number => {
  const i = Math.min(Math.floor(step), MOMENTS.length - 2);
  return lerp(MOMENTS[i]!, MOMENTS[i + 1]!, eased(step - i, 0.05, 0.95));
};
const PITCH = 0.5;
const LINK = 0.026;
const cellAt = (i: number): Vec => [
  -7.2 + GRID_AT[i]![0] * PITCH,
  -0.78 + GRID_AT[i]![1] * PITCH,
];
export const TRACE = { x0: -7.3, x1: 7.3, y: -2.72, each: 0.0205 } as const;
const traceX = (t: number): number =>
  lerp(TRACE.x0, TRACE.x1, t / (MODEL.ticks - 1));
const firesAt = (t: number): number => {
  const i = Math.min(Math.floor(t), MODEL.ticks - 2);
  return lerp(RUN[i]!.length, RUN[i + 1]!.length, t - i);
};
export const traceAt = (t: number): Vec => [
  traceX(t),
  TRACE.y + TRACE.each * firesAt(t),
];
export const FIRES_SAID = [
  "Nerve cells signal by firing. Usually they take turns, and hold each other back.",
  "Where the hold is too weak, many cells fire together. That can start in one place.",
  "It can go on from cell to cell. What those cells usually do is lost, or happens unasked.",
  "Then it stops, most often by itself within minutes. Just why isn't fully known.",
] as const;
const FIRES_NOW = [
  ["A few cells here, a few there.", "The trace stays low and uneven."],
  [
    "Near one place the hold has failed,",
    "and the cells there set each other off.",
  ],
  ["The hold has failed all over.", "The trace climbs high, again and again."],
  ["Almost every cell is quiet.", "Tired and confused for a while is usual."],
] as const;
function fires({ step: t }: SeizureBuild): Element[] {
  const now = momentAt(t);
  const said = saidAt(t);
  const hold = holdAt(now);
  const upTo = Array.from({ length: Math.floor(now) + 1 }, (_, i) =>
    traceAt(i),
  );
  const links = LINKED.flatMap((l, i) =>
    l.flatMap((j) => (j > i ? [[cellAt(i), cellAt(j)]] : [])),
  );
  return [
    ...part("cellsFiring", [
      strokes(links, HUE.resting, LINK, { key: "links" }),
      dots(
        GRID_AT.map((_, i) => [...cellAt(i), 0.13] as const),
        HUE.resting,
        { key: "atRest", ...BEHIND },
      ),
      ...MOMENTS.flatMap((moment, i) => {
        // Each moment's cells come once and go once, as slowly as the step.
        const plain = eased(1 - Math.abs(t - i), 0, 1);
        if (plain <= 0.01) {
          return [];
        }
        const firing = RUN[moment]!;
        const before = new Set(RUN[moment - 1]);
        // The links that carried it: to a cell that fires, from those that
        // fired just before. They lie on links drawn at rest, as wide and
        // as bright, so only their color changes.
        const carried = firing.flatMap((c) => {
          const from = LINKED[c]!.filter((j) => before.has(j));
          return from.length < needed(holdOf(c, moment))
            ? []
            : from.map((j) => [cellAt(j), cellAt(c)]);
        });
        return [
          group(
            { key: `moment${i}`, ...(plain >= 0.99 ? {} : { opacity: plain }) },
            [
              ...(carried.length === 0
                ? []
                : [strokes(carried, HUE.firing, LINK, { key: "carriedBy" })]),
              ...(firing.length === 0
                ? []
                : [
                    dots(
                      firing.map((c) => [...cellAt(c), 0.13] as const),
                      HUE.firing,
                      { key: "firing", ...BEHIND },
                    ),
                  ]),
            ],
          ),
        ];
      }),
    ]),
    ...part("holdBack", [
      head("How strongly the cells hold each other back", [0.75, 2.3]),
      ...gauge(
        "hold",
        [0.75, 1.95],
        5.2,
        hold,
        HUE.held,
        ["strongly", "weaker", "hardly", "strongly"][said]!,
      ),
      ...small("now", FIRES_NOW[said]!, [0.75, 1.35]),
      word(
        "count",
        `${RUN[MOMENTS[said]!]!.length} of the ${CELL_COUNT} cells fire at this moment.`,
        [0.75, 0.55],
        0.25,
        "left",
      ),
      dots([[0.87, 0.14, 0.11]], HUE.firing, { key: "firingKey", ...BEHIND }),
      word("firingSays", "fires", [1.08, 0.05], 0.25, "left", HUE.said),
      dots([[2.27, 0.14, 0.11]], HUE.resting, { key: "restingKey", ...BEHIND }),
      word("restingSays", "doesn't", [2.48, 0.05], 0.25, "left", HUE.said),
      ...small(
        "model",
        [
          "A small model, far slower than life and holding",
          "still at each step. A few cells stand for very many.",
        ],
        [0.75, -0.42],
      ),
    ]),
    ...part("trace", [
      word(
        "traceSays",
        "How many of these cells fire, moment by moment. An EEG picks up a sum like this from the scalp.",
        [-7.45, -1.42],
        0.25,
        "left",
        HUE.said,
      ),
      lines(
        [
          [
            [TRACE.x0, TRACE.y - 0.06],
            [TRACE.x1, TRACE.y - 0.06],
          ],
        ],
        0.02,
        { key: "traceBase", stroke: HUE.trace },
      ),
      strokes([[...upTo, traceAt(now)]], HUE.trace, 0.035, { key: "sum" }),
      dots([[traceX(now), TRACE.y - 0.06, 0.08]], HUE.firing, {
        key: "here",
        ...BEHIND,
      }),
    ]),
    call(),
    ...titles("What a seizure is", FIRES_SAID[said]!),
  ];
}

// ----- Kinds ------------------------------------------------------------------------------------------------------

const HALVES = (["left", "right"] as const).map((side) => ({
  side,
  loops: FROM_ABOVE[side].d.map((l) => decodeLoop(l)),
}));
const K = 0.00262;
const aboveAt = ([x, y]: Vec, [px, py]: Vec): Vec => [
  x + (px - 500) * K,
  y - (py - 628) * K,
];
/** Where in the left half a seizure begins, in the figure's own numbers. */
const BEGINS_AT: Vec = [285, 640];
/** The brain from above, its front at the top, with what fires in it. */
function above(key: string, at: Vec, whole: number, place: number): Element {
  const loops = HALVES.map((h) => ({
    side: h.side,
    d: h.loops.map((l) => l.map((p) => aboveAt(at, p))),
  }));
  return group({ key }, [
    ...loops.map(({ side, d }) =>
      facets(d, HUE.brain, { key: `${side}Half`, ...BEHIND }),
    ),
    ...(whole <= 0.01
      ? []
      : [
          group({ key: "all", ...(whole >= 0.99 ? {} : { opacity: whole }) }, [
            facets(
              loops.flatMap(({ d }) => d),
              HUE.firing,
              { key: "bothFire", ...BEHIND },
            ),
          ]),
        ]),
    ...(place === 0
      ? []
      : [
          dots([[...aboveAt(at, BEGINS_AT), place * K]], HUE.firing, {
            key: "placeFires",
            ...BEHIND,
          }),
        ]),
    strokes(
      loops.flatMap(({ d }) => d.map((l) => [...l, l[0]!])),
      HUE.brainLine,
      0.016,
      { key: "folds" },
    ),
  ]);
}
/** How long an absence seizure took on average, in seconds, and in how many children (Sadleir and others 2006). */
export const STARE = { seconds: 9, children: 47 } as const;
export const KINDS_SAID = [
  "One that begins in one place: what it looks like depends on what that place does.",
  "One that begins on both sides at once: awareness is usually lost from the start.",
  "Not every seizure shakes. A stare that can't be broken can be one too.",
] as const;
function kinds({ step: t }: SeizureBuild): Element[] {
  return [
    ...listed(
      "onePlace",
      "In one place (focal)",
      [
        "The person may stay aware, or not:",
        "• an arm or a hand twitches",
        "• an odd smell, taste or feeling",
        "• confused, wandering, picking at",
        "   things or clothes",
        "It can go on to both sides.",
      ],
      [-7.45, 2.4],
      4.7,
      HUE.plain,
      1,
      [above("brainOne", [-5.5, -1.42], 0, 128)],
    ),
    ...listed(
      "bothSides",
      "On both sides (generalized)",
      [
        "• stiff, then shaking, in all limbs",
        "   (tonic-clonic)",
        "• a sudden jerk (myoclonic)",
        "• suddenly limp, and falls (atonic)",
        "• a stare (absence)",
      ],
      [-2.4, 2.4],
      4.7,
      HUE.plain,
      comes(t, 1),
      [above("brainBoth", [-0.45, -1.42], 1, 0)],
    ),
    ...listed(
      "stare",
      "A stare is easy to miss",
      [
        "Someone stops in the middle of",
        "something, stares, and doesn't",
        "answer. Then they go on, often not",
        "knowing that anything happened.",
        "In 47 children with new, untreated",
        "absence epilepsy it took 9 seconds",
        "on average (2006).",
        "It can look like daydreaming. But",
        "calling their name doesn't end it.",
      ],
      [2.65, 2.4],
      4.7,
      HUE.plain,
      comes(t, 2),
    ),
    call(),
    ...titles("Seizures look very different", KINDS_SAID[saidAt(t)]!),
  ];
}

// ----- Once isn't always epilepsy ---------------------------------------------------------------------------------

/** Of 100 people: a seizure at some point, up to (World Health Organization); epilepsy by the end of life, 1 in 26 (Hesdorffer and others 2011). */
export const IN_LIFE = { seizure: 10, epilepsy: 4, oneIn: 26 } as const;
/** Of 100: epilepsy after a seizure with a fever (Park and Yoo 2025); another within two years after one that nothing set off, from and to (Krumholz and others 2015). */
export const AFTER = { fever: 2, from: 21, to: 45 } as const;
export const ONCE_SAID = [
  "Anyone's brain can have one, if enough pushes it.",
  "Epilepsy is the tendency to have them again, with nothing setting them off at the time.",
  "After one seizure, many people never have another.",
] as const;
function once({ step: t }: SeizureBuild): Element[] {
  const square = (
    key: string,
    parts: readonly (readonly [string, number, string])[],
    heading: string,
    says: readonly string[],
    [x, y]: Vec,
  ): Element =>
    group({ key }, [
      head(heading, [x, y]),
      hundred("of100", parts, [x + 0.07, y - 0.42]),
      ...small("says", says, [x + 1.65, y - 0.5]),
    ]);
  return [
    ...listed(
      "setsOff",
      "What can set one off in anyone",
      [
        "• a fever, in a young child",
        "• low blood sugar, or too little salt",
        "   in the blood",
        "• stopping heavy drinking suddenly",
        "• a head injury or a stroke",
        "• an infection in the brain",
        "• some drugs",
      ],
      [-7.45, 2.4],
      4.7,
      HUE.plain,
    ),
    ...listed(
      "epilepsyIs",
      "Epilepsy",
      [
        "Seizures come back with nothing",
        "setting them off at the time. Doctors",
        "usually call it epilepsy after two,",
        "or after one if more are likely.",
      ],
      [-7.45, -0.95],
      4.7,
      HUE.epilepsy,
      comes(t, 1),
    ),
    ...part(
      "inLife",
      [
        square(
          "anySeizure",
          [["counted", IN_LIFE.seizure, HUE.counted]],
          "One seizure, at some point in life",
          [
            "up to 10 of 100",
            "people, worldwide",
            "(World Health",
            "Organization)",
          ],
          [-2.0, 2.35],
        ),
        square(
          "everEpilepsy",
          [["counted", IN_LIFE.epilepsy, HUE.epilepsy]],
          "Epilepsy, at some point in life",
          ["about 4 of 100: 1 in 26", "in Rochester,", "Minnesota (US, 2011)"],
          [2.95, 2.35],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "after",
      [
        square(
          "afterFever",
          [["counted", AFTER.fever, HUE.epilepsy]],
          "After one with a fever: epilepsy",
          [
            "about 2 of 100 later.",
            "130,248 children",
            "in South Korea,",
            "about 12 years (2025)",
          ],
          [-2.0, -0.4],
        ),
        square(
          "afterFirst",
          [
            ["counted", AFTER.from, HUE.counted],
            ["maybe", AFTER.to - AFTER.from, HUE.maybe],
          ],
          "After one with no trigger: another",
          [
            "21 to 45 of 100 within",
            "two years. Adults, by",
            "a US guideline that",
            "sums up studies (2015)",
          ],
          [2.95, -0.4],
        ),
      ],
      comes(t, 2),
    ),
    call(),
    ...titles("A seizure isn't always epilepsy", ONCE_SAID[saidAt(t)]!),
  ];
}

// ----- Who, and why -----------------------------------------------------------------------------------------------

/** First seizures with nothing setting them off, each year, of 100,000 people (Olafsson and others 2005). */
export const BY_AGE = [
  { key: "firstYear", name: "in the first year of life", n: 130 },
  { key: "allAges", name: "at all ages together", n: 57 },
  { key: "older", name: "at 65 and older", n: 110 },
] as const;
export const PER_100K = 0.022;
/** Of 100 people with epilepsy, for how many no cause is known (World Health Organization). */
export const UNKNOWN = 50;
export const WHO_SAID = [
  "Anyone can get it, at any age. It begins most often in the very young and the old.",
  "Sometimes a cause is found, in how the brain grew, or in what has happened to it.",
  "For about half of the people who have it, nobody knows why.",
] as const;
function who({ step: t }: SeizureBuild): Element[] {
  return [
    ...listed(
      "byAge",
      "First seizures in a year",
      [],
      [-7.45, 2.4],
      4.7,
      HUE.counted,
      1,
      [
        ...BY_AGE.flatMap(({ key, name, n }, i) => [
          word(
            `${key}Name`,
            name,
            [-7.45, 1.92 - i * 0.78],
            0.25,
            "left",
            HUE.said,
          ),
          facets(
            [box(-7.45, 1.5 - i * 0.78, -7.45 + n * PER_100K, 1.72 - i * 0.78)],
            HUE.counted,
            { key, ...BEHIND },
          ),
          word(
            `${key}Says`,
            String(n),
            [-7.35 + n * PER_100K, 1.52 - i * 0.78],
            0.25,
            "left",
          ),
        ]),
        ...small(
          "from",
          [
            "of 100,000 people a year, with nothing",
            "setting them off at the time: Iceland",
            "(2005).",
            "About 50 million people in the world",
            "have epilepsy (World Health",
            "Organization).",
          ],
          [-7.45, -0.55],
        ),
      ],
    ),
    ...listed(
      "causesKnown",
      "Causes that are known",
      [
        "• genes, sometimes in a family",
        "• how the brain grew before birth",
        "• too little oxygen or an injury at birth",
        "• a severe head injury",
        "• a stroke",
        "• an infection in the brain",
        "• a tumor in the brain",
        "About a quarter of cases could be",
        "prevented, by safe births, fewer head",
        "injuries, and fewer infections.",
      ],
      [-2.4, 2.4],
      4.7,
      HUE.known,
      comes(t, 1),
    ),
    ...listed(
      "notKnown",
      "And many that aren't",
      [],
      [2.65, 2.4],
      4.7,
      HUE.none,
      comes(t, 2),
      [
        hundred(
          "halfUnknown",
          [["counted", 100 - UNKNOWN, HUE.known]],
          [2.72, 1.85],
        ),
        ...small(
          "half",
          [
            "About 50 of 100 have",
            "a cause that is known,",
            "worldwide. For the",
            "others it isn't.",
          ],
          [4.35, 1.77],
        ),
        ...small(
          "nobody",
          [
            "Having it is nothing to be ashamed",
            "of, and nobody can catch it from",
            "someone else.",
          ],
          [2.65, -0.1],
        ),
      ],
    ),
    call(),
    ...titles("Who gets epilepsy, and why", WHO_SAID[saidAt(t)]!),
  ];
}

// ----- How it is found --------------------------------------------------------------------------------------------

/** Of 100 people with a first seizure that nothing set off, in how many a usual EEG showed signs: those who had more, and those who didn't (Bouma and others 2016). */
export const EEG = {
  adultsMore: 17,
  adultsNone: 5,
  childrenMore: 58,
  childrenNone: 30,
} as const;
/** Healthy young men whose EEG was taken, and how many of them had signs (Gregory and others 1993). */
export const HEALTHY = {
  men: 13658,
  signs: 69,
  followed: 43,
  later: 1,
} as const;
export const FOUND_SAID = [
  "No single test shows it. What someone saw is often the most important clue.",
  "An EEG between seizures misses many people who go on to have more.",
  "So an EEG helps, and it doesn't decide alone.",
] as const;
function found({ step: t }: SeizureBuild): Element[] {
  const W = 3.0;
  return [
    ...listed(
      "together",
      "What is put together",
      [
        "• the story: what happened before,",
        "   during and after, and how long it",
        "   took, best from someone who saw it",
        "• an EEG: small discs on the scalp pick",
        "   up the cells' signals together",
        "• a scan of the brain, to look for",
        "   a cause",
        "• tests of the heart and the blood:",
        "   fainting, low blood sugar and other",
        "   things can look like a seizure",
      ],
      [-7.45, 2.4],
      4.7,
      HUE.plain,
    ),
    ...part(
      "eegBetween",
      [
        facets([box(-2.0, 2.73, 7.45, 2.8)], HUE.counted, {
          key: "band",
          ...BEHIND,
        }),
        head(
          "After a first seizure, how many of 100 had signs on an EEG",
          [-2.0, 2.35],
        ),
        word("adults", "adults", [-2.0, 1.9], 0.25, "left"),
        word("children", "children", [2.95, 1.9], 0.25, "left"),
        ...(
          [
            ["adultsMore", -2.0, 1.56, "had more seizures"],
            ["adultsNone", -2.0, 0.86, "had no more"],
            ["childrenMore", 2.95, 1.56, "had more seizures"],
            ["childrenNone", 2.95, 0.86, "had no more"],
          ] as const
        ).flatMap(([key, x, y, name]) => [
          word(`${key}Name`, name, [x, y], 0.25, "left", HUE.said),
          ...gauge(
            key,
            [x, y - 0.24],
            W,
            EEG[key] / 100,
            key.endsWith("More") ? HUE.counted : HUE.without,
            String(EEG[key]),
          ),
        ]),
        ...small(
          "says",
          [
            "1,799 people in 15 studies, followed for at least a year (a 2016 review).",
          ],
          [-2.0, 0.17],
        ),
      ],
      comes(t, 1),
    ),
    ...listed(
      "can",
      "What an EEG can say",
      [
        "• if it shows signs, more seizures",
        "   are likely",
        "• often what kind it is, and where in",
        "   the brain it begins",
        "• during a seizure, far more",
      ],
      [-2.0, -0.65],
      4.55,
      HUE.known,
      comes(t, 2),
    ),
    ...listed(
      "cannot",
      "What it can't",
      [
        "• a normal EEG doesn't rule it out",
        "• signs alone aren't epilepsy: of",
        "   13,658 healthy young men 69 had",
        "   them. One of 43 followed for 5 to",
        "   29 years got epilepsy (UK, 1993)",
      ],
      [2.95, -0.65],
      4.5,
      HUE.none,
      comes(t, 2),
    ),
    call(),
    ...titles("How epilepsy is found", FOUND_SAID[saidAt(t)]!),
  ];
}

// ----- What treatments do -----------------------------------------------------------------------------------------

/** Of 100 people with newly found epilepsy, free of seizures for a year or longer at the end, and with the first medicine (Chen and others 2018); side effects, from and to (Krumholz and others 2015). */
export const MEDICINE = { free: 64, first: 51, from: 7, to: 31 } as const;
/** Of 100, a year free of seizures that impair awareness, and harmed by surgery (Wiebe and others 2001). */
export const SURGERY = {
  free: 58,
  freeWithout: 8,
  harm: 10,
  /** Of 100 children up to 18, in another trial (Dwivedi and others 2017). */
  children: { free: 77, harm: 33 },
} as const;
/** Of 100 children, more than half of the seizures gone after 3 months (Neal and others 2008), and how many of 73 stopped because they couldn't tolerate it. */
export const DIET = { half: 38, halfWithout: 6, stopped: 8 } as const;
/** How many times as many with strong stimulation as with weak (Panebianco and others 2022). */
export const NERVE = { half: 1.7, hoarse: 2.2, of: 3 } as const;
export const TREATED_SAID = [
  "With medicine, most people become free of seizures. Some don't.",
  "When medicines don't help and it begins in one place, surgery sometimes can.",
  "A strict diet, led by a hospital team, helps some children.",
  "A device that stimulates a nerve in the neck can make seizures fewer.",
] as const;
const GAUGE = 2.85;
function treated({ step: t }: SeizureBuild): Element[] {
  interface Bar {
    readonly key: string;
    readonly name: string;
    readonly share: number;
    readonly says: string;
    readonly fill: string;
  }
  const panel = (
    key: string,
    heading: string,
    [x, y]: Vec,
    gains: readonly Bar[],
    harms: readonly Bar[],
    says: readonly string[],
    plain: number,
    more: readonly Element[] = [],
  ): Element[] => {
    const side = (k: string, at: number, bars: readonly Bar[]): Element =>
      group(
        { key: k },
        bars.flatMap((b, i) => [
          word(
            `${b.key}Name`,
            b.name,
            [at, y - 0.5 - i * 0.62],
            0.25,
            "left",
            HUE.said,
          ),
          ...gauge(
            b.key,
            [at, y - 0.72 - i * 0.62],
            GAUGE,
            b.share,
            b.fill,
            b.says,
          ),
        ]),
      );
    return part(
      key,
      [
        facets([box(x, y + 0.33, x + 7.0, y + 0.4)], HUE.plain, {
          key: "band",
          ...BEHIND,
        }),
        head(heading, [x, y - 0.05]),
        side("gain", x, gains),
        side("harm", x + 3.65, harms),
        ...more,
        ...small("says", says, [x, y - 1.76]),
      ],
      plain,
    );
  };
  const of100 = (key: string, name: string, n: number, fill: string): Bar => ({
    key,
    name,
    share: n / 100,
    says: String(n),
    fill,
  });
  const [L, R, A, B] = [-7.45, 0.3, 2.4, -0.36];
  return [
    ...panel(
      "withMedicine",
      "Medicine, of 100 people",
      [L, A],
      [
        of100("free", "free of seizures for a year", MEDICINE.free, HUE.gain),
        of100("firstOne", "with the first one tried", MEDICINE.first, HUE.gain),
      ],
      [
        {
          key: "sideEffects",
          name: "side effects, 7 to 31",
          share: MEDICINE.to / 100,
          says: `${MEDICINE.to}`,
          fill: HUE.harm,
        },
      ],
      [
        "1,795 people in Glasgow, UK, over 30 years (2018).",
        "Side effects, mostly mild, can go again (US, 2015).",
      ],
      1,
    ),
    ...panel(
      "withSurgery",
      "Surgery, of 100 people",
      [R, A],
      [
        of100("freeAfter", "free of seizures*, a year", SURGERY.free, HUE.gain),
        of100(
          "freeWithout",
          "with medicine alone",
          SURGERY.freeWithout,
          HUE.without,
        ),
      ],
      [of100("surgeryHarm", "harmed by the surgery", SURGERY.harm, HUE.harm)],
      [
        "80 people (Canada, 2001). *Seizures that impair awareness.",
        `116 children (India, 2017): ${SURGERY.children.free} free, ${SURGERY.children.harm} seriously harmed.`,
      ],
      comes(t, 1),
    ),
    ...panel(
      "withDiet",
      "Ketogenic diet, of 100 children",
      [L, B],
      [
        of100("dietHalf", "more than half fewer", DIET.half, HUE.gain),
        of100("dietWithout", "without the diet", DIET.halfWithout, HUE.without),
      ],
      [
        of100(
          "dietStopped",
          "stopped: too hard on them",
          DIET.stopped,
          HUE.harm,
        ),
      ],
      [
        "145 children, 3 months (UK, 2008). Also common:",
        "constipation, vomiting, little energy, hunger.",
      ],
      comes(t, 2),
    ),
    ...panel(
      "withDevice",
      "Vagus nerve stimulation",
      [R, B],
      [
        {
          key: "nerveHalf",
          name: "at least half fewer",
          share: NERVE.half / NERVE.of,
          says: `${NERVE.half}`,
          fill: HUE.gain,
        },
      ],
      [
        {
          key: "hoarse",
          name: "a hoarse voice",
          share: NERVE.hoarse / NERVE.of,
          says: `${NERVE.hoarse}`,
          fill: HUE.harm,
        },
      ],
      [
        "Times as many as with weak stimulation; a full bar is 3.",
        "Up to 373 people in 4 trials (a 2022 review).",
      ],
      comes(t, 3),
    ),
    word(
      "notSuddenly",
      "Stopping or missing a medicine can bring seizures on. Changing it is always planned with a doctor.",
      [-7.45, -2.94],
      0.27,
      "left",
    ),
    call(),
    ...titles("What treatments do", TREATED_SAID[saidAt(t)]!),
  ];
}

// ----- Living with it ---------------------------------------------------------------------------------------------

/** Of 100 people with epilepsy, in how many light can set off a seizure, from and to (Fisher and others 2005). */
export const FROM_LIGHT = { from: 2, to: 14 } as const;
export const LIVING_SAID = [
  "Most of life goes on. A few things need some thought.",
  "Flashing light sets off seizures in only a few. Nothing in these pictures flashes.",
  "It is easier when the people around know what to do.",
] as const;
function living({ step: t }: SeizureBuild): Element[] {
  return [
    ...listed(
      "bathsAndPools",
      "Water",
      [
        "• a shower rather than a bath",
        "• never swimming alone",
        "Drowning was 15 to 19 times as",
        "common as in other people, in 51",
        "groups studied (2008). Deaths like",
        "these can be prevented.",
      ],
      [-7.45, 2.4],
      4.7,
      HUE.plain,
    ),
    ...listed(
      "atTheWheel",
      "Driving",
      [
        "After a seizure, driving has to stop",
        "for a while. When someone can drive",
        "again depends on the kind of seizure,",
        "on how long ago the last one was, and",
        "on the law, which differs from place",
        "to place.",
      ],
      [-2.4, 2.4],
      4.7,
      HUE.plain,
    ),
    ...listed(
      "bringsOn",
      "Sleep, and other things",
      [
        "These can bring a seizure on:",
        "• too little sleep",
        "• missed medicine",
        "• illness",
        "• alcohol",
        "• stress",
      ],
      [2.65, 2.4],
      4.7,
      HUE.plain,
    ),
    ...listed(
      "flashes",
      "Flashing light",
      [],
      [-7.45, -0.55],
      4.7,
      HUE.plain,
      comes(t, 1),
      [
        hundred(
          "lightOf100",
          [
            ["counted", FROM_LIGHT.from, HUE.counted],
            ["maybe", FROM_LIGHT.to - FROM_LIGHT.from, HUE.maybe],
          ],
          [-7.38, -1.08],
        ),
        ...small(
          "lightSays",
          [
            "sets off seizures in",
            "2 to 14 of 100 people",
            "with epilepsy, mostly",
            "children and young",
            "people (2005).",
          ],
          [-5.75, -1.15],
        ),
      ],
    ),
    ...listed(
      "peopleAround",
      "People who know",
      [
        "• friends, family, teachers and",
        "   coworkers who know what to do",
        "• a written plan for a seizure",
        "• a bracelet or card that says it",
      ],
      [-2.4, -0.55],
      4.7,
      HUE.known,
      comes(t, 2),
    ),
    ...listed(
      "goesOn",
      "What goes on",
      [
        "School, work, sports, friends, love and",
        "children. With the right treatment up",
        "to 70 of 100 people could live free of",
        "seizures (World Health Organization).",
        "Anxiety and depression are common,",
        "and can be treated too.",
      ],
      [2.65, -0.55],
      4.7,
      HUE.known,
      comes(t, 2),
    ),
    call(),
    ...titles("Living with epilepsy", LIVING_SAID[saidAt(t)]!),
  ];
}

// ----- Only for someone who asks ----------------------------------------------------------------------------------

/** In a year, one of this many people with epilepsy (Harden and others 2017). */
export const ONE_OF = { adults: 1000, children: 4500 } as const;
export const RARE_SAID = [
  "It is rare, and there is much that lowers the risk.",
  "In a year, 999 of 1,000 adults with epilepsy aren't affected.",
] as const;
/** Sudden death in epilepsy. No other view shows this, or says that it is here. */
function rare({ step: t }: SeizureBuild): Element[] {
  const [x, y] = [-7.38, 0.42];
  return [
    ...listed(
      "lowers",
      "What lowers the risk",
      [
        "Most of all, having few or no seizures with stiffness and shaking: the risk goes with how often those happen. So it helps",
        "to take medicine as planned, and to go back to the doctor when seizures go on. It is fine to ask a doctor about this.",
      ],
      [-7.45, 2.4],
      14.6,
      HUE.known,
    ),
    ...part(
      "inAYear",
      [
        head("A thousand adults with epilepsy, for a year", [-7.45, 0.8]),
        dots(
          Array.from(
            { length: ONE_OF.adults - 1 },
            (_, i) =>
              [
                x + EACH * (i % 50),
                y - EACH * Math.floor(i / 50),
                0.06,
              ] as const,
          ),
          HUE.known,
          { key: "notAffected", ...BEHIND },
        ),
        dots([[x + EACH * 49, y - EACH * 19, 0.06]], HUE.epilepsy, {
          key: "affected",
          ...BEHIND,
        }),
        ...small(
          "says",
          [
            "Sudden death in epilepsy (SUDEP) is when",
            "someone with epilepsy dies and no other cause",
            "is found. In a year it happens to about 1 of 1,000",
            "adults with epilepsy, and to about 1 of 4,500",
            "children, so 4,499 of them aren't affected.",
            "These are averages from a US guideline (2017).",
            "For someone whose seizures are under control",
            "the risk is lower still.",
          ],
          [0.55, 0.4],
        ),
      ],
      comes(t, 1),
    ),
    call(),
    ...titles("Sudden death in epilepsy", RARE_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<SeizureView, (b: SeizureBuild) => readonly Element[]>
> = { act, fires, kinds, once, who, found, treated, living, rare };
const SILHOUETTE: Readonly<Record<SeizureView, readonly string[]>> = {
  act: CARDS.map((c) => c.key),
  fires: ["cellsFiring"],
  kinds: ["onePlace"],
  once: ["setsOff"],
  who: ["byAge"],
  found: ["together"],
  treated: ["withMedicine"],
  living: ["bathsAndPools"],
  rare: ["lowers"],
};
const INKED = ["paper", "atRest", "leftHalf", "band"] as const;
export const drawSeizures = (b: SeizureBuild): Element[] => [
  group(
    { key: "seizuresDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const SEIZURE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function seizureAnchors(b: SeizureBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  const col = [-7.0, -2.0, 3.0] as const;
  switch (b.shows) {
    case "act":
      return {
        now: [0, 3.4],
        ...Object.fromEntries(
          CARDS.map(({ key }, i): [string, Vec] => [
            key,
            [cardAt(i)[0] + CARD.w / 2, CARD.y1 - 0.1],
          ]),
        ),
        whenToCall: [-7.3, -1.3],
      };
    case "fires":
      return {
        cellsFiring: cellAt(3 * GRID.across + 3),
        holdBack: [1.0, 1.95],
        trace: traceAt(momentAt(t)),
      };
    case "kinds":
      return {
        onePlace: aboveAt([-5.5, -1.42], BEGINS_AT),
        ...from(1, { bothSides: aboveAt([-0.45, -1.42], BEGINS_AT) }),
        ...from(2, { stare: [col[2], 2.76] }),
      };
    case "once":
      return {
        setsOff: [col[0], 2.76],
        ...from(1, { epilepsyIs: [col[0], -0.59], inLife: [-1.93, 1.93] }),
        ...from(2, { after: [-1.93, -0.82] }),
      };
    case "who":
      return {
        byAge: [-6.0, 1.61],
        ...from(1, { causesKnown: [col[1], 2.76] }),
        ...from(2, { notKnown: [2.72, 1.85] }),
      };
    case "found":
      return {
        together: [col[0], 2.76],
        ...from(1, { eegBetween: [-1.9, 1.32] }),
        ...from(2, { can: [-1.5, -0.29], cannot: [3.4, -0.29] }),
      };
    case "treated":
      return {
        withMedicine: [-7.0, 1.68],
        ...from(1, { withSurgery: [0.6, 1.68] }),
        ...from(2, { withDiet: [-7.0, -0.96] }),
        ...from(3, { withDevice: [0.6, -0.96] }),
      };
    case "living":
      return {
        bathsAndPools: [col[0], 2.76],
        atTheWheel: [col[1], 2.76],
        bringsOn: [col[2], 2.76],
        ...from(1, { flashes: [-7.38, -1.08] }),
        ...from(2, {
          peopleAround: [col[1], -0.19],
          goesOn: [col[2], -0.19],
        }),
      };
    default:
      return {
        lowers: [col[0], 2.76],
        ...from(1, { inAYear: [-7.38, 0.42] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("act")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  now: MAIN,
  ...Object.fromEntries(CARDS.map(({ key }) => [key, MAIN])),
  whenToCall: MAIN,
  cellsFiring: IN("fires"),
  holdBack: IN("fires"),
  trace: IN("fires"),
  onePlace: IN("kinds"),
  bothSides: `${IN("kinds")} from step 1`,
  stare: `${IN("kinds")} at step 2`,
  setsOff: IN("once"),
  epilepsyIs: `${IN("once")} from step 1`,
  inLife: `${IN("once")} from step 1`,
  after: `${IN("once")} at step 2`,
  byAge: IN("who"),
  causesKnown: `${IN("who")} from step 1`,
  notKnown: `${IN("who")} at step 2`,
  together: IN("found"),
  eegBetween: `${IN("found")} from step 1`,
  can: `${IN("found")} at step 2`,
  cannot: `${IN("found")} at step 2`,
  withMedicine: IN("treated"),
  withSurgery: `${IN("treated")} from step 1`,
  withDiet: `${IN("treated")} from step 2`,
  withDevice: `${IN("treated")} at step 3`,
  bathsAndPools: IN("living"),
  atTheWheel: IN("living"),
  bringsOn: IN("living"),
  flashes: `${IN("living")} from step 1`,
  peopleAround: `${IN("living")} at step 2`,
  goesOn: `${IN("living")} at step 2`,
  lowers: IN("rare"),
  inAYear: `${IN("rare")} at step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "act" what to do when someone has a seizure, and when to call the emergency number; "fires" what a seizure is, cells firing together as their hold on each other fails, with the trace summed from them; "kinds" beginning in one place or on both sides, and a stare; "once" that a seizure isn't always epilepsy; "who" who gets epilepsy, and why; "found" how it is found, and what an EEG can say; "treated" what medicine, surgery, diet and stimulation gain and harm; "living" water, driving, sleep, light, and the people around; "rare" sudden death in epilepsy, only for someone who asks about it. */
  shows: z.enum(SEIZURE_VIEWS).default("act"),
  /** "act": 0 to 3 lights the picture of each card, with every word there throughout. "fires": 0 taking turns, 1 together in one place, 2 all over, 3 it has stopped. "kinds": 0 in one place, 1 on both sides, 2 a stare. "once": 0 what can set one off, 1 epilepsy, 2 after a first one. "who": 0 by age, 1 causes, 2 how many aren't known. "found": 0 what is put together, 1 an EEG between seizures, 2 what it can and can't say. "treated": 0 medicine, 1 surgery, 2 diet, 3 stimulation. "living": 0 water, driving and sleep, 1 light, 2 people and what goes on. "rare": 0 what lowers the risk, 1 how many in a year. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SeizureBuild {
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

export const Seizures = component({
  describe:
    "What to do when someone has a seizure, what a seizure is, the kinds, and epilepsy: who gets it, how it is found, what treatments do, and living with it.",
  props,
  presets: "asset",
  render: (p: Props) => drawSeizures(buildOf(p)),
  anchors: (p: Props) => seizureAnchors(buildOf(p)),
  bounds: () => SEIZURE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSeizures(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
