/**
 * What a concussion is (notebooks/assets.md, "What a concussion is"): the
 * knock, what happens in nerve cells after it and for how long, how it can
 * feel, when to get help, how long it lasts, why a second knock soon after
 * is a worry, what is known of many over years, and why a scan usually
 * looks the same.
 *
 * In "knock" one number moves everything. `headAt` turns the head, and the
 * skull, the fluid, the brain and the nerve fibers are all placed by it;
 * the brain follows late, its middle later than its rim, and that is what
 * bends it.
 */

import { lined } from "./cell-draw.ts";
import { TAU, dots, facets, hoops, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const CONCUSSION_VIEWS = [
  "knock",
  "cells",
  "days",
  "signs",
  "help",
  "recovery",
  "again",
  "years",
  "scan",
] as const;
export type ConcussionView = (typeof CONCUSSION_VIEWS)[number];
export const LAST: Readonly<Record<ConcussionView, number>> = {
  knock: 3,
  cells: 2,
  days: 2,
  signs: 2,
  help: 2,
  recovery: 2,
  again: 2,
  years: 2,
  scan: 2,
};
export interface ConcussionBuild {
  readonly shows: ConcussionView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What was measured ------------------------------------------------------------------

/** Of 100 high school athletes with a concussion, those who passed out: 4.6, of 544 (Meehan and others 2010). */
export const PASSED_OUT = 5;
/** Of the same 100, those whose symptoms were gone within a week, and those whose lasted over a month (Meehan and others 2010). */
export const ATHLETES = { week: 83, month: 2 } as const;
/** Of 100 children seen at emergency departments, those who still had three or more symptoms after 28 days (Zemek and others 2016). */
export const CHILDREN = 31;
/** Of 100 adults seen at trauma centers, those with limits in daily life after a year: with a mild brain injury, and with an injury elsewhere (Nelson and others 2019). */
export const ADULTS = { hurt: 53, elsewhere: 38 } as const;
/** College football players with a second concussion in the same season, and how many of those came within 10 days (Guskiewicz 2003; McCrea 2020). */
export const SECOND = {
  before: { all: 12, soon: 11 },
  after: { all: 27, soon: 1 },
} as const;
/** Days between two knocks in mice, and whether they then did worse at learning (Longhi and others 2005). */
export const APART = [
  { days: 3, worse: true },
  { days: 5, worse: true },
  { days: 7, worse: false },
] as const;
/** Reported cases of sudden swelling put down to a second knock, and those two reviewers judged probable (McCrory and Berkovic 1998). */
export const SWELLING = { reported: 17, probable: 5 } as const;
/** Donated brains of football players, and those with CTE (Mez and others 2017). */
export const DONATED = { all: 202, cte: 177 } as const;
/** Studies of former athletes in one review (Iverson and others 2023). */
export const REVIEWED = { amateur: 10, professional: 18 } as const;
/** Of 100 adults seen in hospital for a minor head injury, those with an important injury on a CT scan (Stiell and others 2001). */
export const ON_CT = 8;
/**
 * What was found, day by day. Sugar use in rats was measured over ten
 * days; the people only on the days given.
 */
export const DAYS = {
  /** Rats: more sugar used at first, less from 6 hours to 5 days, then usual (Yoshino and others 1991). */
  sugar: { less: 0.25, usual: 5, last: 10 },
  /** Football players' blood flow (Meier and others 2015). */
  flow: [
    { day: 1, low: true },
    { day: 7, low: true },
    { day: 30, low: false },
  ],
  /** Athletes' N-acetylaspartate, a sign of the cells' energy (Vagnozzi and others 2010). */
  marker: [
    { day: 3, low: 1 },
    { day: 15, low: 0.66 },
    { day: 22, low: 0.33 },
    { day: 30, low: 0 },
  ],
  /** When the same athletes said their symptoms were gone. */
  felt: { from: 3, to: 15 },
} as const;

// ----- Colors and words -----------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  head: "#a9a398",
  bone: "#dccfa9",
  fluid: "#86c5e4",
  brain: "#dc9c98",
  tag: "#8d4a50",
  ball: "#6d7480",
  hurt: "#c5386c",
  salt: "#7646ad",
  energy: "#e06a10",
  lamp: "#c99a06",
  blood: "#a83240",
  usual: "#137f7b",
  low: "#4f5fc9",
  pale: "#b5afa4",
  inside: "#f2e4c4",
  outside: "#d9ecf4",
  film: "#22262e",
  filmBone: "#f4f2ec",
  filmBrain: "#8b919b",
  filmDark: "#3a404b",
} as const;
const BEHIND = { container: false } as const;

const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
type Side = "left" | "center" | "right";
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
/** The same, on a card. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: Side = "left",
  size = 0.25,
): Element[] => small(key, says, at, align, size, INK);
const titled = (
  step: number,
  all: readonly string[],
  title: string,
): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word(
    "subtitle",
    all[Math.min(all.length - 1, Math.round(step))]!,
    [-7.45, 3.35],
    0.28,
    "left",
  ),
];
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** The other way: gone before what comes at this step begins to show. */
const leaves = (step: number, n: number): number =>
  clamp(1 - (step - n + 1) * 5);
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const block = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(shut(box(x0, y0, x1, y1)), { key, fill, stroke: null, ...extra });
const paper = ([x0, y0, x1, y1]: Box): Element[] => [
  block("paper", [x0, y0, x1, y1], HUE.card, BEHIND),
  path(shut(box(x0, y0, x1, y1)), {
    key: "paperRim",
    fill: null,
    stroke: HUE.cardRim,
    width: 0.03,
  }),
];
/** A line with a head. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.06,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.08 + width * 1.4;
  const [u, v] = [((b[0] - a[0]) / d) * head, ((b[1] - a[1]) / d) * head];
  return lines(
    [
      line,
      [
        [b[0] - u - v * 0.75, b[1] - v + u * 0.75],
        b,
        [b[0] - u + v * 0.75, b[1] - v - u * 0.75],
      ],
    ],
    width,
    { key, stroke },
  );
};
const rows = (n: number, wide: number, [x, y]: Vec, apart: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * apart,
    y - Math.floor(i / wide) * apart,
  ]);
const beads = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          fill,
          { key, ...BEHIND },
        ),
      ];
const hollow = (
  key: string,
  at: readonly Vec[],
  r: number,
  stroke: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        hoops(
          at.map(([x, y]) => [x, y, r * 0.84] as const),
          stroke,
          r * 0.32,
          { key },
        ),
      ];
/** A hundred beads: so many filled, so many more ringed, and the rest pale. */
const hundred = (
  key: string,
  at: Vec,
  apart: number,
  full: number,
  ringed = 0,
  fill: string = HUE.hurt,
): Element => {
  const all = rows(100, 10, at, apart);
  const r = apart * 0.38;
  return group({ key }, [
    ...beads("rest", all.slice(full + ringed), r, HUE.pale),
    ...hollow("some", all.slice(full, full + ringed), r, fill),
    ...beads("counted", all.slice(0, full), r, fill),
  ]);
};
const round = ([x, y]: Vec, r: number, squash = 1, n = 26): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const a = (i / n) * TAU;
    return [x + r * libm.cos(a), y + r * squash * libm.sin(a)];
  });

const RAD = Math.PI / 180;
/** Where something is at a step, between the values given at some of them, eased. */
const keyed = (
  at: readonly number[],
  values: readonly number[],
  t: number,
): number => {
  const i = at.findLastIndex((a) => a <= t);
  if (i < 0) {
    return values[0]!;
  }
  if (i === at.length - 1) {
    return values[i]!;
  }
  const u = (t - at[i]!) / (at[i + 1]! - at[i]!);
  return lerp(values[i]!, values[i + 1]!, u * u * (3 - 2 * u));
};
const turned = ([x, y]: Vec, degrees: number, [cx, cy]: Vec = [0, 0]): Vec => {
  const [c, s] = [libm.cos(degrees * RAD), libm.sin(degrees * RAD)];
  const [dx, dy] = [x - cx, y - cy];
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
};

// ----- The head, cut from the side ---------------------------------------------------------

/** The head facing right, in units of its own, the middle of the brain at 0. */
const FACE: readonly Vec[] = [
  [0.8, -2.95],
  [0.9, -2.72],
  [1.45, -2.68],
  [2.0, -2.58],
  [2.22, -2.28],
  [2.22, -1.95],
  [2.34, -1.72],
  [2.2, -1.5],
  [2.32, -1.28],
  [2.8, -1.02],
  [2.62, -0.62],
  [2.38, -0.1],
  [2.46, 0.3],
  [2.4, 1.0],
  [1.9, 1.82],
  [1.0, 2.3],
  [-0.2, 2.4],
  [-1.5, 2.08],
  [-2.32, 1.2],
  [-2.48, 0.1],
  [-2.25, -0.95],
  [-1.7, -1.75],
  [-1.42, -2.45],
  [-1.4, -2.95],
];
const HOLLOW: readonly Vec[] = [
  [1.92, 0.0],
  [1.86, 0.7],
  [1.36, 1.34],
  [0.45, 1.68],
  [-0.55, 1.65],
  [-1.5, 1.22],
  [-1.95, 0.4],
  [-1.92, -0.5],
  [-1.62, -1.2],
  [-0.95, -1.58],
  [-0.25, -1.48],
  [0.3, -1.14],
  [1.1, -1.04],
  [1.65, -0.64],
];
const CEREBRUM: readonly Vec[] = [
  [1.68, 0.0],
  [1.62, 0.6],
  [1.18, 1.12],
  [0.4, 1.43],
  [-0.5, 1.4],
  [-1.28, 1.03],
  [-1.7, 0.35],
  [-1.68, -0.35],
  [-1.3, -0.72],
  [-0.5, -0.7],
  [0.1, -0.84],
  [0.9, -0.8],
  [1.36, -0.46],
];
const CEREBELLUM = round([-0.95, -0.98], 0.52, 0.66, 16);
/** The skull's outside is so far out from its inside. */
const BONE = 0.2;
const outward = ([x, y]: Vec, by: number): Vec => {
  const d = Math.hypot(x, y) || 1;
  return [x + (x / d) * by, y + (y / d) * by];
};

/** The one number's work: how far the head is turned back, how far the brain has slid in its fluid, and how far its middle is turned against its rim. */
export const headAt = (
  step: number,
): { turn: number; slide: number; twist: number } => ({
  turn: keyed([0, 0.5, 1, 2, 3], [0, 0, 11, -5, 0], step),
  slide: keyed([0, 0.5, 1, 2, 3], [0, 0, 0.13, -0.12, 0], step),
  twist: keyed([0, 0.5, 1, 2, 3], [0, 0, -30, 26, 0], step),
});
const HEAD = { at: [-4.35, 0.35] as Vec, k: 0.98 } as const;
const NECK: Vec = [-0.3, -3.0];
/** A place on the head, on the page. */
const onHead = (p: Vec, step: number): Vec => {
  const [x, y] = turned(p, headAt(step).turn, NECK);
  return [HEAD.at[0] + x * HEAD.k, HEAD.at[1] + y * HEAD.k];
};
/** A place in the brain: slid with it, and turned the more the deeper it is. */
export const inBrain = ([x, y]: Vec, step: number): Vec => {
  const { slide, twist } = headAt(step);
  const deep = clamp(1 - Math.hypot(x / 1.7, y / 1.42));
  const [u, v] = turned([x, y], twist * deep * (2 - deep));
  return [u + slide, v];
};
export const skullHollow = (step: number): Vec[] =>
  through(HOLLOW, 5, true).map((p) => onHead(p, step));
export const brainRim = (step: number): Vec[] =>
  [...through(CEREBRUM, 5, true), ...CEREBELLUM].map((p) =>
    onHead(inBrain(p, step), step),
  );

const within = ([x, y]: Vec, loop: readonly Vec[]): boolean => {
  let inside = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [a, b] = [loop[i]!, loop[j]!];
    if (
      a[1] > y !== b[1] > y &&
      x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]
    ) {
      inside = !inside;
    }
  }
  return inside;
};
/** Straight lines across the brain at rest, which bend as it does. */
const TAGS: readonly (readonly Vec[])[] = (() => {
  const rim = through(CEREBRUM, 5, true);
  const kept = (line: Vec[]): Vec[] =>
    line.filter((p) => within(outward(p, 0.07), rim));
  const at = Array.from({ length: 41 }, (_, i) => -2 + i * 0.1);
  return [
    ...[-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2].map((x) =>
      kept(at.map((y): Vec => [x, y])),
    ),
    ...[-0.4, 0, 0.4, 0.8].map((y) => kept(at.map((x): Vec => [x, y]))),
  ].filter((l) => l.length > 2);
})();
const SQUARE: Vec = [0.42, 0.38];
const EYE: Vec = [2.2, -0.74];

const STRUCK: Vec = [2.44, 0.75];
const BALL = 0.42;
/** The ball: it comes to the forehead, touches it half a step in, and is thrown back. */
const ballAt = (step: number): Vec => {
  const [x, y] = onHead(STRUCK, 0);
  return [x + BALL + keyed([0, 0.5, 1, 2], [1.75, 0, 0.85, 2.0], step), y];
};

const KNOCK_SAID = [
  "The brain sits in fluid inside the skull. A hard knock to the head or the body can shake it.",
  "A knock moves the skull first. The brain follows late, so it presses to one side and bends.",
  "The head swings back, and the brain is late again. Its nerve fibers are stretched and twisted.",
  "Afterward it looks as it did before. What has changed is too small to see here.",
] as const;
const FIBER_CARD: Box = [1.55, -2.1, 7.4, 2.75];
const FIBERS_SAID = [
  ["at rest"],
  ["stretched one way"],
  ["and then the other"],
  [
    "Left wavy for a while, when stretched fast.",
    "Seen in nerve cells in a dish.",
  ],
] as const;
/** A nerve fiber on the card: straight at rest, drawn out and bowed by the same twist, and wavy after. */
export const fiberLine = (i: number, step: number): Vec[] => {
  const { twist } = headAt(step);
  const wave = 0.085 * comes(step, 3);
  return Array.from({ length: 41 }, (_, n): Vec => {
    const u = n / 40;
    const bow = 4 * u * (1 - u);
    return [
      1.95 + u * 5.05,
      1.55 -
        i * 0.48 +
        bow * twist * 0.016 +
        wave * bow * libm.sin(u * 40 + i * 1.3),
    ];
  });
};
const legend = (
  key: string,
  x: number,
  y: number,
  fill: string,
  says: string,
): Element[] => [
  block(`${key}Swatch`, [x, y - 0.02, x + 0.3, y + 0.16], fill, BEHIND),
  ...small(key, [says], [x + 0.42, y]),
];
function knock({ step: t }: ConcussionBuild): Element[] {
  const put = (l: readonly Vec[]): Vec[] => l.map((p) => onHead(p, t));
  const bent = (l: readonly Vec[]): Vec[] =>
    l.map((p) => onHead(inBrain(p, t), t));
  const { twist } = headAt(t);
  const thin = 0.075 * (1 - 0.35 * Math.min(1, Math.abs(twist) / 30));
  const at = Math.min(3, Math.round(t));
  const near = 1 - clamp(Math.abs(t - at) * 5 - 1.5);
  const sq = 0.17;
  return [
    group({ key: "person" }, [
      soft([put(FACE)], HUE.head, { key: "face" }),
      dots([[...onHead(EYE, t), 0.065]], INK, { key: "eye", ...BEHIND }),
      facets(
        [
          put(
            through(
              HOLLOW.map((p) => outward(p, BONE)),
              5,
              true,
            ),
          ),
        ],
        HUE.bone,
        { key: "bone", ...BEHIND },
      ),
      facets([skullHollow(t)], HUE.fluid, { key: "cushion", ...BEHIND }),
      strokes(
        [
          [
            onHead(inBrain([-0.25, -0.7], t), t),
            ...put([
              [-0.28, -1.5],
              [-0.42, -2.3],
              [-0.45, -2.85],
            ]),
          ],
        ],
        HUE.brain,
        0.34,
        { key: "stem" },
      ),
      group({ key: "bends" }, [
        facets(
          [bent(CEREBELLUM), bent(through(CEREBRUM, 5, true))],
          HUE.brain,
          { key: "lobes", ...BEHIND },
        ),
        lines(TAGS.map(bent), 0.028, { key: "tags", stroke: HUE.tag }),
        lines(
          [
            [
              ...bent([
                [SQUARE[0] - sq, SQUARE[1] - sq],
                [SQUARE[0] + sq, SQUARE[1] - sq],
                [SQUARE[0] + sq, SQUARE[1] + sq],
                [SQUARE[0] - sq, SQUARE[1] + sq],
                [SQUARE[0] - sq, SQUARE[1] - sq],
              ]),
            ],
          ],
          0.06,
          { key: "square", stroke: INK },
        ),
      ]),
    ]),
    ...lit("ball", clamp((1.75 - t) * 3), [
      dots([[...ballAt(t), BALL]], HUE.ball, { key: "round" }),
    ]),
    group({ key: "fibers" }, [
      ...paper(FIBER_CARD),
      ...on(
        "fibersName",
        ["Nerve fibers in the small square"],
        [1.8, 2.4],
        "left",
        0.28,
      ),
      lines(
        Array.from({ length: 5 }, (_, i) => fiberLine(i, t)),
        thin,
        { key: "fiber", stroke: HUE.tag },
      ),
      ...lit("now", near, on("fibersNow", FIBERS_SAID[at]!, [1.8, -1.36])),
    ]),
    ...legend("skull", -7.4, -3.1, HUE.bone, "skull"),
    ...legend("fluidName", -5.9, -3.1, HUE.fluid, "fluid"),
    ...legend(
      "lobesName",
      -4.4,
      -3.1,
      HUE.brain,
      "brain, with lines that show it bend",
    ),
    ...small(
      "larger",
      ["Drawn larger and slower than life."],
      [7.4, -3.1],
      "right",
    ),
    ...titled(t, KNOCK_SAID, "Concussion: what a knock does"),
  ];
}

// ----- In the nerve cells ----------------------------------------------------------------------

const AXON = { x0: -7.3, x1: 1.9, half: 0.95, y: 0.2 } as const;
const GATES = [-6.0, -3.6, -1.2, 1.2] as const;
/** How many of the potassium dots are outside at a step. */
const OUT = [3, 20, 7] as const;
const SALTS = 28;
export const saltsOut = (step: number): number => keyed([0, 1, 2], OUT, step);
/** Where a potassium dot is: at home inside, or out through the nearest gate. */
const saltAt = (i: number, step: number): Vec => {
  const home: Vec = [
    AXON.x0 + 0.5 + ((i * 0.618) % 1) * 8.2,
    AXON.y + 0.12 + (hashed(i, 3) - 0.5) * 1.1,
  ];
  const gate = GATES[i % GATES.length]!;
  const side = i % 8 < 4 ? 1 : -1;
  const way: Vec[] = [
    home,
    [gate, AXON.y + side * 0.55],
    [gate, AXON.y + side * 1.3],
    [
      Math.min(1.7, gate + (hashed(i, 5) - 0.5) * 1.9),
      AXON.y + side * (1.42 + hashed(i, 7) * 0.62),
    ],
  ];
  const gone = clamp(saltsOut(step) - i);
  const u = gone * (way.length - 1);
  const n = Math.min(way.length - 2, Math.floor(u));
  const [a, b] = [way[n]!, way[n + 1]!];
  return [lerp(a[0], b[0], u - n), lerp(a[1], b[1], u - n)];
};
const CELLS_SAID = [
  "A nerve fiber keeps most of its potassium, a salt, inside.",
  "After a knock, potassium pours out through the fiber's own gates. Seen in rats.",
  "Pumps put it back, which takes energy, just when less blood comes to bring it.",
] as const;
const USE_CARD: Box = [2.5, 0.35, 7.4, 2.75];
const FLOW_CARD: Box = [2.5, -2.75, 7.4, 0.1];
/** Sugar used in part of a rat's brain just after, against the usual: 30 to 47 in 100 more (Yoshino and others 1991). */
export const USED = { usual: 1, after: 1.385 } as const;
function cells({ step: t }: ConcussionBuild): Element[] {
  const gate = (side: number) =>
    GATES.map((x): Vec[] => [
      [x - 0.17, AXON.y + side * AXON.half],
      [x + 0.17, AXON.y + side * AXON.half],
    ]);
  const wall = (side: number): Vec[][] => {
    const y = AXON.y + side * AXON.half;
    const ends = [
      AXON.x0,
      ...GATES.flatMap((x) => [x - 0.17, x + 0.17]),
      AXON.x1,
    ];
    return Array.from({ length: ends.length / 2 }, (_, i): Vec[] => [
      [ends[i * 2]!, y],
      [ends[i * 2 + 1]!, y],
    ]);
  };
  const pumping = comes(t, 2);
  const tube = (y: number, n: number, key: string): Element[] => [
    block(`${key}Tube`, [4.1, y - 0.2, 7.1, y + 0.2], "#ecc4c0", BEHIND),
    ...beads(
      `${key}Cells`,
      Array.from({ length: n }, (_, i): Vec => [
        4.3 + (i + 0.2) * (2.75 / n),
        y + (i % 2 === 0 ? 0.06 : -0.06),
      ]),
      0.1,
      HUE.blood,
    ),
  ];
  return [
    group({ key: "nerveCell" }, [
      block("outside", [AXON.x0, -2.1, AXON.x1, 2.5], HUE.outside, BEHIND),
      block(
        "inside",
        [AXON.x0, AXON.y - AXON.half, AXON.x1, AXON.y + AXON.half],
        HUE.inside,
        BEHIND,
      ),
      lines([...wall(1), ...wall(-1)], 0.11, { key: "wall", stroke: HUE.tag }),
      lines([...gate(1), ...gate(-1)], 0.05, {
        key: "gates",
        stroke: HUE.usual,
      }),
      ...on("inName", ["inside"], [AXON.x0 + 0.15, AXON.y - 0.78]),
      ...on("outName", ["outside"], [AXON.x0 + 0.15, 2.28]),
    ]),
    group({ key: "salt" }, [
      dots(
        Array.from(
          { length: SALTS },
          (_, i) => [...saltAt(i, t), 0.085] as const,
        ),
        HUE.salt,
        { key: "potassium", ...BEHIND },
      ),
    ]),
    dots([[-7.2, -2.48, 0.085]], HUE.salt, { key: "saltKey" }),
    ...small("saltName", ["potassium"], [-7.0, -2.55]),
    ...lit(
      "pours",
      Math.min(comes(t, 1), leaves(t, 2)),
      GATES.flatMap((x, i) =>
        [1, -1].map((side) =>
          arrow(
            `out${i}${side}`,
            [
              [x, AXON.y + side * 0.62],
              [x, AXON.y + side * 1.42],
            ],
            HUE.salt,
            0.06,
          ),
        ),
      ),
    ),
    ...lit("pumps", pumping, [
      soft(
        GATES.slice(0, 3).map((x) =>
          round([x + 1.2, AXON.y + AXON.half], 0.24, 1.15),
        ),
        HUE.usual,
        { key: "pump" },
      ),
      ...GATES.slice(0, 3).map((x, i) =>
        arrow(
          `in${i}`,
          [
            [x + 1.2, AXON.y + 1.55],
            [x + 1.2, AXON.y + 0.42],
          ],
          HUE.salt,
          0.06,
        ),
      ),
      dots([[-5.0, -2.48, 0.12]], HUE.usual, { key: "pumpKey" }),
      ...small("pumpName", ["a pump, putting it back"], [-4.75, -2.55]),
    ]),
    ...lit("needs", comes(t, 2), [
      ...paper(USE_CARD),
      ...on("needsName", ["Sugar the cells use"], [2.75, 2.42], "left", 0.28),
      ...on("needsUsual", ["usual"], [2.75, 1.85]),
      block("barUsual", [4.1, 1.72, 4.1 + USED.usual * 2, 1.98], HUE.pale),
      ...on("needsAfter", ["just after"], [2.75, 1.4]),
      block("bar", [4.1, 1.27, 4.1 + USED.after * 2, 1.53], HUE.energy),
      ...on("needsIn", ["30 to 47% more, in rats"], [2.75, 0.75]),
    ]),
    ...lit("arrives", comes(t, 2), [
      ...paper(FLOW_CARD),
      ...on("arrivesName", ["Blood that comes"], [2.75, -0.23], "left", 0.28),
      ...on("arrivesUsual", ["usual"], [2.75, -0.8]),
      ...tube(-0.8, 9, "usual"),
      ...on("arrivesAfter", ["1 to 2", "days later"], [2.75, -1.28]),
      ...tube(-1.45, 6, "later"),
      ...on(
        "arrivesIn",
        [
          "Less in places, in 24 athletes.",
          "How much less is only an example.",
        ],
        [2.75, -2.08],
      ),
    ]),
    ...titled(t, CELLS_SAID, "Concussion: in the nerve cells"),
  ];
}

// ----- Day by day ----------------------------------------------------------------------------------

/** A day on the page. */
export const dayAt = (day: number): number => -2.6 + day * 0.32;
const ROW = { sugar: 1.85, flow: 0.75, marker: -0.35, felt: -1.45 } as const;
const DAYS_SAID = [
  "In rats, the brain used less sugar than usual for up to 5 days.",
  "In athletes, blood flow and a sign of the cells' energy took weeks to come back.",
  "The 40 athletes felt well by day 15, before that sign was back to usual.",
] as const;
function days({ step: t }: ConcussionBuild): Element[] {
  const row = (key: string, y: number, says: readonly string[]): Element[] => [
    ...small(key, says, [-7.4, y + 0.18]),
    lines(
      [
        [
          [dayAt(0), y],
          [dayAt(30), y],
        ],
      ],
      0.02,
      {
        key: `${key}Line`,
        stroke: HUE.pale,
      },
    ),
  ];
  const s = DAYS.sugar;
  const y = ROW.sugar;
  const seen = (
    key: string,
    at: number,
    found: readonly { day: number; low: number | boolean }[],
  ): Element[] => {
    const of = (which: (low: number) => boolean): Vec[] =>
      found
        .filter((f) => which(Number(f.low)))
        .map((f): Vec => [dayAt(f.day), at]);
    return [
      ...beads(
        `${key}Under`,
        of((l) => l > 0 && l < 1),
        0.17,
        HUE.card,
      ),
      ...beads(
        `${key}Low`,
        of((l) => l === 1),
        0.17,
        HUE.low,
      ),
      ...hollow(
        `${key}Back`,
        of((l) => l > 0 && l < 1),
        0.17,
        HUE.low,
      ),
      ...beads(
        `${key}Usual`,
        of((l) => l === 0),
        0.17,
        HUE.usual,
      ),
    ];
  };
  return [
    group({ key: "sugar" }, [
      ...row("sugarName", y, ["Sugar the brain uses,", "in rats"]),
      block(
        "more",
        [dayAt(0), y - 0.17, dayAt(s.less), y + 0.17],
        HUE.energy,
        BEHIND,
      ),
      block(
        "less",
        [dayAt(s.less), y - 0.17, dayAt(s.usual), y + 0.17],
        HUE.low,
        BEHIND,
      ),
      block(
        "again",
        [dayAt(s.usual), y - 0.17, dayAt(s.last), y + 0.17],
        HUE.usual,
        BEHIND,
      ),
    ]),
    ...lit("flow", comes(t, 1), [
      ...row("flowName", ROW.flow, [
        "Blood flow in the brain,",
        "in football players",
      ]),
      ...seen("flow", ROW.flow, DAYS.flow),
    ]),
    ...lit("marker", comes(t, 1), [
      ...row("markerName", ROW.marker, [
        "A sign of the cells' energy,",
        "in 40 athletes",
      ]),
      ...seen("marker", ROW.marker, DAYS.marker),
    ]),
    ...lit("felt", comes(t, 2), [
      ...row("feltName", ROW.felt, ["Symptoms,", "in the same 40"]),
      facets(
        [
          [
            [dayAt(0), ROW.felt - 0.17],
            [dayAt(DAYS.felt.from), ROW.felt - 0.17],
            [dayAt(DAYS.felt.to), ROW.felt],
            [dayAt(DAYS.felt.from), ROW.felt + 0.17],
            [dayAt(0), ROW.felt + 0.17],
          ],
        ],
        HUE.hurt,
        { key: "fading", ...BEHIND },
      ),
    ]),
    lines(
      [
        [
          [dayAt(0), -2.05],
          [dayAt(30), -2.05],
        ],
        ...[0, 5, 10, 15, 20, 25, 30].map((d): Vec[] => [
          [dayAt(d), -2.05],
          [dayAt(d), -2.15],
        ]),
      ],
      0.025,
      { key: "axis", stroke: HUE.said },
    ),
    ...[0, 5, 10, 15, 20, 25, 30].map((d) =>
      word(`day${d}`, `${d}`, [dayAt(d), -2.36], 0.25),
    ),
    ...small("daysName", ["days after the knock"], [-7.4, -2.36]),
    ...legend("keyMore", -7.4, -3.0, HUE.energy, "more than usual"),
    ...legend("keyLess", -4.65, -3.0, HUE.low, "less"),
    ...lit("keyBack", comes(t, 1), [
      ...hollow("keyBackRing", [[-2.95, -2.93]], 0.12, HUE.low),
      ...small("keyBackName", ["on its way back"], [-2.72, -3.0]),
    ]),
    ...legend("keyUsual", -0.35, -3.0, HUE.usual, "back to usual"),
    ...lit(
      "keyFelt",
      comes(t, 2),
      legend("keyHurt", 2.3, -3.0, HUE.hurt, "symptoms, going by day 3 to 15"),
    ),
    ...titled(t, DAYS_SAID, "Concussion: the days after"),
  ];
}

// ----- How it can feel, and show ------------------------------------------------------------------

/** A small head, facing right. */
const smallHead = (key: string, [x, y]: Vec, k: number): Element =>
  group({ key }, [
    soft([FACE.map(([a, b]): Vec => [x + a * k, y + b * k])], HUE.head, {
      key: "face",
    }),
  ]);
const spiral = ([x, y]: Vec, r: number): Vec[] =>
  Array.from({ length: 22 }, (_, i): Vec => {
    const a = (i / 21) * TAU * 2;
    return [x + (i / 21) * r * libm.cos(a), y + (i / 21) * r * libm.sin(a)];
  });
const rays = ([x, y]: Vec, r0: number, r1: number, n = 8): Vec[][] =>
  Array.from({ length: n }, (_, i): Vec[] => {
    const a = (i / n) * TAU;
    return [
      [x + r0 * libm.cos(a), y + r0 * libm.sin(a)],
      [x + r1 * libm.cos(a), y + r1 * libm.sin(a)],
    ];
  });
type Mark = (at: Vec) => Element[];
const pen = (all: readonly (readonly Vec[])[], width = 0.06): Element =>
  strokes(all, HUE.hurt, width, { key: "mark" });
const openEye = ([x, y]: Vec): Element =>
  dots([[x + 0.66, y - 0.14, 0.055]], INK, { key: "eye", ...BEHIND });
const shutEye = ([x, y]: Vec): Element =>
  strokes(
    [
      [
        [x + 0.52, y - 0.13],
        [x + 0.63, y - 0.19],
        [x + 0.74, y - 0.13],
      ],
    ],
    INK,
    0.04,
    { key: "eye" },
  );
/** How it can feel or show, each a small head and its mark (MedlinePlus). */
const SIGNS: readonly { key: string; says: string; mark: Mark }[] = [
  {
    key: "headache",
    says: "headache",
    mark: (p) => [
      openEye(p),
      pen(rays([p[0] - 0.05, p[1] + 0.25], 0.14, 0.36)),
    ],
  },
  {
    key: "sickness",
    says: "feeling sick",
    mark: (p) => [
      shutEye(p),
      pen(
        [0, 0.17].map((d): Vec[] =>
          [0, 1, 2, 3, 4].map((i): Vec => [
            p[0] + 0.98 + i * 0.12,
            p[1] - 0.55 - d + (i % 2 === 0 ? 0.04 : -0.04),
          ]),
        ),
        0.05,
      ),
    ],
  },
  {
    key: "dizziness",
    says: "dizziness",
    mark: (p) => [
      openEye(p),
      pen([spiral([p[0] - 0.05, p[1] + 0.22], 0.36)], 0.05),
    ],
  },
  {
    key: "light",
    says: "light that hurts",
    mark: (p) => [
      shutEye(p),
      dots([[p[0] + 1.55, p[1] + 0.35, 0.13]], HUE.lamp, {
        key: "lamp",
        ...BEHIND,
      }),
      strokes(rays([p[0] + 1.55, p[1] + 0.35], 0.2, 0.32), HUE.lamp, 0.045, {
        key: "rays",
      }),
    ],
  },
  {
    key: "fog",
    says: "foggy thinking",
    mark: (p) => [
      openEye(p),
      pen(
        [0.42, 0.22, 0.02].map((d, i): Vec[] =>
          [0, 1, 2, 3, 4].map((n): Vec => [
            p[0] - 0.55 + i * 0.08 + n * 0.22,
            p[1] + d + (n % 2 === 0 ? 0.035 : -0.035),
          ]),
        ),
        0.055,
      ),
    ],
  },
  {
    key: "tiredness",
    says: "being very tired",
    mark: (p) => [
      shutEye(p),
      ...[0, 1].map((i) =>
        lines(
          [
            [
              [p[0] + 1.2 + i * 0.36, p[1] + 0.42 + i * 0.3],
              [p[0] + 1.42 + i * 0.36, p[1] + 0.42 + i * 0.3],
              [p[0] + 1.2 + i * 0.36, p[1] + 0.18 + i * 0.3],
              [p[0] + 1.42 + i * 0.36, p[1] + 0.18 + i * 0.3],
            ],
          ],
          0.05,
          { key: `z${i}`, stroke: HUE.hurt },
        ),
      ),
    ],
  },
  {
    key: "gap",
    says: "not recalling it",
    mark: (p) => [
      openEye(p),
      hoops([[p[0] - 0.05, p[1] + 0.25, 0.27]], HUE.hurt, 0.05, {
        key: "mark",
      }),
      soft([round([p[0] - 0.05, p[1] + 0.25], 0.2)], HUE.card, {
        key: "missing",
        ...BEHIND,
      }),
    ],
  },
  {
    key: "upset",
    says: "being easily upset",
    mark: (p) => [
      openEye(p),
      pen(
        [
          [
            [p[0] + 0.5, p[1] + 0.06],
            [p[0] + 0.8, p[1] - 0.03],
          ],
          [
            [p[0] + 0.5, p[1] - 0.76],
            [p[0] + 0.6, p[1] - 0.66],
            [p[0] + 0.72, p[1] - 0.65],
          ],
        ],
        0.05,
      ),
    ],
  },
];
const signAt = (i: number): Vec => [
  -5.95 + (i % 4) * 3.75,
  1.75 - Math.floor(i / 4) * 2.95,
];
const SIGNS_SAID = [
  "It can feel and show in many ways, and it differs from person to person.",
  "Most people don't pass out. Of 544 high school athletes with a concussion, about 5 in 100 did.",
  "It doesn't always show at once: some symptoms start days or weeks later.",
] as const;
function signs({ step: t }: ConcussionBuild): Element[] {
  const first = leaves(t, 1);
  return [
    ...lit(
      "feelings",
      first,
      SIGNS.flatMap(({ key, says, mark }, i) => {
        const at = signAt(i);
        return [
          group({ key }, [smallHead("of", at, 0.36), ...mark(at)]),
          ...small(`${key}Name`, [says], [at[0], at[1] - 1.5], "center"),
        ];
      }),
    ),
    ...lit("awake", comes(t, 1), [
      hundred("passed", [-7.15, 2.45], 0.42, PASSED_OUT),
      ...small(
        "passedName",
        ["About 5 of 100 passed out.", "The others stayed awake."],
        [-7.3, -2.2],
      ),
    ]),
    ...lit("later", comes(t, 2), [
      smallHead("early", [0.0, 0.9], 0.5),
      dots([[0.0 + 0.95, 0.9 - 0.2, 0.07]], INK, {
        key: "earlyEye",
        ...BEHIND,
      }),
      arrow(
        "wait",
        [
          [1.75, 0.9],
          [3.35, 0.9],
        ],
        HUE.said,
      ),
      smallHead("late", [5.0, 0.9], 0.5),
      dots([[5.0 + 0.95, 0.9 - 0.2, 0.07]], INK, { key: "lateEye", ...BEHIND }),
      pen(rays([4.95, 1.25], 0.2, 0.5), 0.08),
      ...small(
        "earlyName",
        ["just after:", "it can seem fine"],
        [-0.05, -1.15],
        "center",
      ),
      ...small(
        "lateName",
        ["days or weeks later:", "symptoms can start"],
        [4.95, -1.15],
        "center",
      ),
    ]),
    ...titled(t, SIGNS_SAID, "Concussion: how it can feel and show"),
  ];
}

// ----- When to get help -----------------------------------------------------------------------------

/** After a knock to the head, any one of these: the NHS's list, and three more that MedlinePlus gives. */
const URGENT: readonly (readonly string[])[] = [
  [
    "knocked out, and hasn't woken up",
    "can't stay awake, or keep their eyes open",
    "a seizure",
    "a fall from over 1 meter (3 feet) or 5 stairs",
    "a knock at high speed, as in a car crash",
    "trouble seeing or hearing",
    "new numbness or weakness anywhere",
    "trouble walking, balancing, speaking,",
    "understanding or writing",
  ],
  [
    "clear fluid from the ears or nose",
    "blood from the ears, or a bruise behind them",
    "a black eye, though the eye wasn't hit",
    "something in the wound, or a dent in the head",
    "acting differently: irritable, distracted,",
    "or not interested in things",
    "throwing up again and again*",
    "pupils of different sizes*",
    "confusion that doesn't go away*",
  ],
];
const CHILD_TOO = [
  "under 1: also call an ambulance for a bruise,",
  "swelling or large cut on the head",
  "under 5: get advice by phone",
] as const;
const SOON = [
  ["throwing up", "dizziness", "other worrying signs"],
  [
    "blood that is thinned by an",
    "illness or a medicine",
    "alcohol or drugs at the time",
  ],
] as const;
/** Lines that go on from the one above. */
const GOES_ON = new Set<string>([
  CHILD_TOO[1],
  SOON[1][1],
  "understanding or writing",
  "or not interested in things",
]);
const HELP_SAID = [
  "Any one of these after a knock to the head is an emergency.",
  "For a baby or a young child, act on these as well.",
  "And these need medical advice soon.",
] as const;
const URGENT_CARD: Box = [-7.4, -0.95, 7.4, 2.95];
const CHILD_CARD: Box = [-7.4, -2.85, -0.15, -1.1];
const SOON_CARD: Box = [0.1, -2.85, 7.4, -1.1];
function help({ step: t }: ConcussionBuild): Element[] {
  const listed = (
    key: string,
    says: readonly string[],
    [x, y]: Vec,
  ): Element[] => [
    ...says.map((s, i) =>
      word(`${key}${i}`, s, [x + 0.25, y - i * 0.34], 0.25, "left", INK),
    ),
    ...beads(
      `${key}Dots`,
      says.flatMap((s, i): Vec[] =>
        GOES_ON.has(s) ? [] : [[x, y + 0.07 - i * 0.34]],
      ),
      0.06,
      HUE.hurt,
    ),
  ];
  return [
    group({ key: "emergency" }, [
      ...paper(URGENT_CARD),
      ...on("urgentName", ["Call an ambulance"], [-7.15, 2.62], "left", 0.3),
      ...listed("urgent", URGENT[0]!, [-7.05, 2.12]),
      ...listed("more", URGENT[1]!, [0.45, 2.12]),
    ]),
    ...lit("child", comes(t, 1), [
      ...paper(CHILD_CARD),
      ...on(
        "childName",
        ["A baby or young child"],
        [-7.15, -1.4],
        "left",
        0.28,
      ),
      ...listed("under", CHILD_TOO, [-7.05, -1.83]),
    ]),
    ...lit("soon", comes(t, 2), [
      ...paper(SOON_CARD),
      ...on(
        "soonName",
        ["Get medical advice soon"],
        [0.35, -1.4],
        "left",
        0.28,
      ),
      ...listed("sick", SOON[0], [0.45, -1.83]),
      ...listed("thin", SOON[1], [3.7, -1.83]),
    ]),
    ...small(
      "whose",
      [
        "From the NHS, the UK's health service. * From MedlinePlus, the US National Library of Medicine.",
      ],
      [-7.4, -3.2],
    ),
    ...titled(t, HELP_SAID, "After a knock to the head: when to get help"),
  ];
}

// ----- Three cards -----------------------------------------------------------------------------------

const CARDS = { x: -7.4, w: 4.76, apart: 5.02, y0: -3.2, y1: 2.85 } as const;
const cardBox = (i: number): Box => [
  CARDS.x + i * CARDS.apart,
  CARDS.y0,
  CARDS.x + i * CARDS.apart + CARDS.w,
  CARDS.y1,
];
const inCard = (i: number): number => CARDS.x + i * CARDS.apart + 0.25;
const card = (
  key: string,
  i: number,
  t: number,
  name: string,
  els: readonly Element[],
): Element[] =>
  lit(key, comes(t, i), [
    ...paper(cardBox(i)),
    ...on(`${key}Name`, [name], [inCard(i), 2.5], "left", 0.3),
    ...els,
  ]);

const RECOVERY_SAID = [
  "Most high school athletes in one US study felt well within a week.",
  "Of children seen at emergency departments in Canada, about a third still had symptoms at 4 weeks.",
  "Of adults seen at US trauma centers, half still had limits after a year. So did many hurt elsewhere.",
] as const;
function recovery({ step: t }: ConcussionBuild): Element[] {
  const [a, b, c] = [inCard(0), inCard(1), inCard(2)];
  const athletes = rows(100, 10, [a + 0.15, 1.85], 0.31);
  const r = 0.31 * 0.38;
  return [
    ...card("athletes", 0, t, "High school athletes", [
      ...beads("counted", athletes.slice(0, ATHLETES.week), r, HUE.usual),
      ...beads(
        "between",
        athletes.slice(ATHLETES.week, 100 - ATHLETES.month),
        r,
        HUE.pale,
      ),
      ...beads("longer", athletes.slice(100 - ATHLETES.month), r, HUE.hurt),
      ...on(
        "athletesSaid",
        ["83 of 100: gone within a week.", "1 or 2: longer than a month."],
        [a, -1.5],
      ),
      ...on(
        "athletesWho",
        ["Of 544, all with a concussion", "from sport."],
        [a, -2.4],
      ),
    ]),
    ...card("children", 1, t, "Children, age 5 to 17", [
      hundred("still", [b + 0.15, 1.85], 0.31, CHILDREN),
      ...on(
        "childrenSaid",
        ["31 of 100 still had 3 or more", "symptoms after 4 weeks."],
        [b, -1.5],
      ),
      ...on(
        "childrenWho",
        ["Of 2,584 seen at emergency", "departments."],
        [b, -2.4],
      ),
    ]),
    ...card("adults", 2, t, "Adults, after a year", [
      hundred("hurt", [c + 0.12, 1.55], 0.2, ADULTS.hurt),
      hundred("elsewhere", [c + 2.42, 1.55], 0.2, ADULTS.elsewhere),
      ...on("adultsHurt", ["mild brain injury"], [c, 1.98]),
      ...on("adultsElse", ["other injury"], [c + 2.3, 1.98]),
      ...on("adults53", ["53 of 100"], [c, -0.75]),
      ...on("adults38", ["38 of 100"], [c + 2.3, -0.75]),
      ...on(
        "adultsSaid",
        [
          "still had limits in daily life, so some",
          "of it may not come from the head.",
        ],
        [c, -1.5],
      ),
      ...on("adultsWho", ["Of 1,453 seen at trauma centers."], [c, -2.4]),
    ]),
    ...titled(t, RECOVERY_SAID, "Concussion: how long it takes"),
  ];
}

const AGAIN_SAID = [
  "In mice, a second knock within 5 days did more harm. After 7 days it didn't.",
  "In college football, second concussions soon after the first grew rare once players waited longer.",
  "Very rarely, the brain swells suddenly. Experts disagree on whether a second knock is the cause.",
] as const;
function again({ step: t }: ConcussionBuild): Element[] {
  const [a, b, c] = [inCard(0), inCard(1), inCard(2)];
  const bolt = (key: string, [x, y]: Vec): Element =>
    group({ key }, [
      strokes(rays([x, y], 0.07, 0.2, 7), HUE.ball, 0.055, { key: "burst" }),
    ]);
  return [
    ...card("mice", 0, t, "In mice", [
      ...APART.flatMap(({ days: d, worse }, i) => {
        const y = 1.55 - i * 1.1;
        const to = a + 0.2 + d * 0.38;
        return [
          group({ key: `apart${d}` }, [
            lines(
              [
                [
                  [a + 0.2, y],
                  [to, y],
                ],
              ],
              0.05,
              { key: "gap", stroke: HUE.pale },
            ),
            bolt("one", [a + 0.2, y]),
            bolt("two", [to, y]),
            dots([[a + 3.85, y, 0.17]], worse ? HUE.hurt : HUE.usual, {
              key: "after",
              ...BEHIND,
            }),
            ...on("gapSaid", [`${d} days apart`], [a, y - 0.48]),
          ]),
        ];
      }),
      dots([[a + 0.12, -1.65, 0.12]], HUE.hurt, { key: "worseKey", ...BEHIND }),
      ...on("worseSaid", ["learned worse than after one"], [a + 0.35, -1.72]),
      dots([[a + 0.12, -2.05, 0.12]], HUE.usual, { key: "sameKey", ...BEHIND }),
      ...on("sameSaid", ["learned as well as others"], [a + 0.35, -2.12]),
      ...on("miceNot", ["People may not be the same."], [a, -2.75]),
    ]),
    ...card("players", 1, t, "In college football players", [
      ...on(
        "before",
        ["1999 to 2001:", "11 of 12 came within 10 days"],
        [b, 1.95],
      ),
      ...beads(
        "beforeSoon",
        rows(12, 12, [b + 0.15, 1.1], 0.35).slice(0, SECOND.before.soon),
        0.13,
        HUE.hurt,
      ),
      ...beads(
        "beforeLate",
        rows(12, 12, [b + 0.15, 1.1], 0.35).slice(SECOND.before.soon),
        0.13,
        HUE.pale,
      ),
      ...on(
        "after",
        ["2014 to 2017: 1 of about 27,", "worked out from 3.7%"],
        [b, 0.4],
      ),
      ...beads(
        "afterSoon",
        rows(27, 9, [b + 0.15, -0.45], 0.35).slice(0, SECOND.after.soon),
        0.13,
        HUE.hurt,
      ),
      ...beads(
        "afterLate",
        rows(27, 9, [b + 0.15, -0.45], 0.35).slice(SECOND.after.soon),
        0.13,
        HUE.pale,
      ),
      ...on(
        "waited",
        [
          "Each dot is a second concussion in",
          "one season. Players waited about 3",
          "days before playing at first, and",
          "about 12 later.",
        ],
        [b, -1.7],
      ),
    ]),
    ...card("swelling", 2, t, "Sudden swelling", [
      ...on("swellSaid", ["17 cases had been reported", "by 1998"], [c, 1.95]),
      ...beads(
        "likely",
        rows(17, 9, [c + 0.15, 1.05], 0.4).slice(0, SWELLING.probable),
        0.15,
        HUE.hurt,
      ),
      ...hollow(
        "reported",
        rows(17, 9, [c + 0.15, 1.05], 0.4).slice(SWELLING.probable),
        0.15,
        HUE.hurt,
      ),
      ...on(
        "swellFive",
        ["Two reviewers judged 5 of them", "probable."],
        [c, 0.05],
      ),
      ...on(
        "swellNot",
        [
          "Often called second impact",
          "syndrome. It can kill. Too few cases",
          "are known to say how often it",
          "happens, or if one knock could do it.",
        ],
        [c, -1.0],
      ),
    ]),
    ...titled(t, AGAIN_SAID, "Concussion: a second knock too soon"),
  ];
}

const YEARS_SAID = [
  "CTE is a disease of the brain, found so far only after death, in people who had many knocks.",
  "Studies that compare former athletes with other people find less, and many are weak.",
  "Much isn't known. The donated brains were of people who had played for years.",
] as const;
function years({ step: t }: ConcussionBuild): Element[] {
  const [a, b, c] = [inCard(0), inCard(1), inCard(2)];
  const brains = rows(DONATED.all, 17, [a + 0.13, 2.0], 0.252);
  return [
    ...card("donated", 0, t, "202 donated brains", [
      ...beads("counted", brains.slice(0, DONATED.cte), 0.095, HUE.hurt),
      ...beads("without", brains.slice(DONATED.cte), 0.095, HUE.pale),
      ...on(
        "donatedSaid",
        [
          "177 had CTE. They had played",
          "American football for 15 years,",
          "on average.",
        ],
        [a, -1.35],
      ),
      ...on(
        "donatedNot",
        [
          "They were donated for research, so",
          "they can't show how common it is.",
        ],
        [a, -2.55],
      ),
    ]),
    ...card("reviewed", 1, t, "28 studies compared", [
      ...on("amateurs", ["10 of former amateurs"], [b, 1.95]),
      ...beads(
        "amateur",
        rows(REVIEWED.amateur, 10, [b + 0.15, 1.5], 0.42),
        0.15,
        HUE.usual,
      ),
      ...on(
        "amateursSaid",
        ["No good evidence of more", "illness of the brain or mind."],
        [b, 1.0],
      ),
      ...on("professionals", ["18 of former professionals"], [b, -0.1]),
      ...hollow(
        "professional",
        rows(REVIEWED.professional, 10, [b + 0.15, -0.55], 0.42),
        0.15,
        HUE.said,
      ),
      ...on(
        "professionalsSaid",
        [
          "Some found more dementia or ALS,",
          "a disease of nerves that move",
          "muscles. Better studies are needed.",
        ],
        [b, -1.6],
      ),
    ]),
    ...card("unknown", 2, t, "What they can't say", [
      ...[
        "how common CTE is",
        "how many knocks are too many",
        "who will get it, and who won't",
      ].flatMap((s, i) => [
        ...hollow(`ask${i}`, [[c + 0.2, 1.82 - i * 0.85]], 0.17, HUE.said),
        ...on(`askSaid${i}`, [s], [c + 0.55, 1.75 - i * 0.85]),
      ]),
    ]),
    ...titled(t, YEARS_SAID, "Many knocks over years"),
  ];
}

// ----- On a scan ---------------------------------------------------------------------------------------

const SLICE = { w: 1.12, h: 1.36 } as const;
const slice = (
  key: string,
  [x, y]: Vec,
  found: "nothing" | "bleeding" | "a break",
): Element => {
  const oval = (r: number, n = 40): Vec[] =>
    Array.from({ length: n }, (_, i): Vec => {
      const a = (i / n) * TAU;
      return [x + SLICE.w * r * libm.cos(a), y + SLICE.h * r * libm.sin(a)];
    });
  return group({ key }, [
    block("film", [x - 1.4, y - 1.6, x + 1.4, y + 1.6], HUE.film),
    facets([oval(1)], HUE.filmBone, { key: "bone", ...BEHIND }),
    facets([oval(0.88)], HUE.filmBrain, { key: "tissue", ...BEHIND }),
    strokes(
      [
        [
          [x, y + SLICE.h * 0.84],
          [x, y + 0.45],
        ],
        [
          [x, y - SLICE.h * 0.84],
          [x, y - 0.55],
        ],
      ],
      HUE.filmDark,
      0.035,
      { key: "middle" },
    ),
    soft(
      [-1, 1].map((s): Vec[] => [
        [x + s * 0.06, y + 0.05],
        [x + s * 0.14, y + 0.4],
        [x + s * 0.32, y + 0.5],
        [x + s * 0.2, y + 0.1],
        [x + s * 0.3, y - 0.4],
        [x + s * 0.14, y - 0.3],
      ]),
      HUE.filmDark,
      { key: "spaces", ...BEHIND },
    ),
    ...(found === "bleeding"
      ? [
          soft(
            [
              [
                ...Array.from({ length: 9 }, (_, i): Vec => {
                  const a = -0.55 + (i / 8) * 1.1;
                  return [
                    x + SLICE.w * 0.88 * libm.cos(a),
                    y + SLICE.h * 0.88 * libm.sin(a),
                  ];
                }),
                [x + 0.62, y + 0.3],
                [x + 0.55, y],
                [x + 0.62, y - 0.3],
              ],
            ],
            "#ffffff",
            { key: "blood", ...BEHIND },
          ),
        ]
      : []),
    ...(found === "a break"
      ? [
          facets(
            [
              [
                [x + 0.79, y + 0.98],
                [x + 0.9, y + 0.83],
                [x + 0.76, y + 0.72],
                [x + 0.66, y + 0.88],
              ],
            ],
            HUE.film,
            { key: "crack", ...BEHIND },
          ),
        ]
      : []),
  ]);
};
const SCAN_SAID = [
  "On an ordinary scan, a concussion usually doesn't show: the changes are in cells, too small to see.",
  "A scan is for finding other harm, such as bleeding or a break in the skull.",
  "Most scans find none of this. A study in Canada looked at 3,121 adults with a minor head injury.",
] as const;
const SLICES = { y: 1.15 } as const;
function scan({ step: t }: ConcussionBuild): Element[] {
  const under = (key: string, says: readonly string[], x: number): Element[] =>
    small(key, says, [x, SLICES.y - 1.9], "center");
  return [
    group({ key: "alike" }, [
      slice("beforeScan", [-5.95, SLICES.y], "nothing"),
      slice("afterScan", [-2.85, SLICES.y], "nothing"),
      ...under("beforeName", ["no concussion"], -5.95),
      ...under("afterName", ["concussion"], -2.85),
    ]),
    ...lit("bleeding", comes(t, 1), [
      slice("bleedScan", [1.75, SLICES.y], "bleeding"),
      ...under("bleedName", ["bleeding, white here"], 1.75),
    ]),
    ...lit("crack", comes(t, 1), [
      slice("crackScan", [4.95, SLICES.y], "a break"),
      ...under("crackName", ["a break in the skull"], 4.95),
    ]),
    ...lit("found", comes(t, 2), [
      ...beads(
        "counted",
        rows(100, 25, [-7.2, -1.65], 0.33).slice(0, ON_CT),
        0.125,
        HUE.hurt,
      ),
      ...beads(
        "rest",
        rows(100, 25, [-7.2, -1.65], 0.33).slice(ON_CT),
        0.125,
        HUE.pale,
      ),
      ...small(
        "foundSaid",
        ["8 of 100 had an important", "injury on the scan."],
        [1.6, -1.75],
      ),
    ]),
    ...small(
      "sketch",
      ["The scans are drawings, not photographs."],
      [-7.4, -3.2],
    ),
    ...titled(t, SCAN_SAID, "Concussion: why a scan looks the same"),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<ConcussionView, (b: ConcussionBuild) => readonly Element[]>
> = { knock, cells, days, signs, help, recovery, again, years, scan };
const SILHOUETTE: Readonly<Record<ConcussionView, readonly string[]>> = {
  knock: ["person", "fibers"],
  cells: ["nerveCell", "needs", "arrives"],
  days: ["sugar", "flow", "marker", "felt"],
  signs: ["feelings", "awake", "later"],
  help: ["emergency", "child", "soon"],
  recovery: ["athletes", "children", "adults"],
  again: ["mice", "players", "swelling"],
  years: ["donated", "reviewed", "unknown"],
  scan: ["alike", "bleeding", "crack"],
};
const INKED = [
  "paper",
  "bone",
  "lobes",
  "inside",
  "less",
  "face",
  "counted",
  "tissue",
];
export const drawConcussion = (b: ConcussionBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const CONCUSSION_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function concussionAnchors(b: ConcussionBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  const topOf = ([x0, , x1, y1]: Box): Vec => [(x0 + x1) / 2, y1];
  switch (b.shows) {
    case "knock":
      return {
        person: onHead([-1.5, 2.08], t),
        bone: onHead(outward(HOLLOW[5]!, BONE / 2), t),
        cushion: onHead(outward(CEREBRUM[3]!, 0.12), t),
        bends: onHead(inBrain([-0.5, 0.9], t), t),
        ...(t < 1.6 ? { ball: ballAt(t) } : {}),
        fibers: topOf(FIBER_CARD),
      };
    case "cells":
      return {
        nerveCell: [-2.4, AXON.y + AXON.half],
        salt: saltAt(0, t),
        ...from(2, {
          pumps: [GATES[1] + 1.2, AXON.y + AXON.half],
          needs: topOf(USE_CARD),
          arrives: topOf(FLOW_CARD),
        }),
      };
    case "days":
      return {
        sugar: [dayAt(2.5), ROW.sugar + 0.17],
        ...from(1, {
          flow: [dayAt(7), ROW.flow + 0.17],
          marker: [dayAt(15), ROW.marker + 0.17],
        }),
        ...from(2, { felt: [dayAt(3), ROW.felt + 0.17] }),
      };
    case "signs":
      return {
        ...(t < 0.19 ? { feelings: signAt(0) } : {}),
        ...from(1, { awake: [-7.15, 2.45] }),
        ...from(2, { later: [2.55, 0.9] }),
      };
    case "help":
      return {
        emergency: topOf(URGENT_CARD),
        ...from(1, { child: topOf(CHILD_CARD) }),
        ...from(2, { soon: topOf(SOON_CARD) }),
      };
    case "scan":
      return {
        alike: [-4.4, SLICES.y],
        ...from(1, {
          bleeding: [2.6, SLICES.y],
          crack: [5.7, SLICES.y + 0.85],
        }),
        ...from(2, { found: [-7.2, -1.65] }),
      };
    default: {
      const names = SILHOUETTE[b.shows];
      return Object.assign(
        {},
        ...names.map((n, i) => from(i, { [n]: topOf(cardBox(i)) })),
      ) as Record<string, Vec>;
    }
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  person: `${WITH("knock")}, the default`,
  bone: `${WITH("knock")}, the default`,
  cushion: `${WITH("knock")}, the default`,
  bends: `${WITH("knock")}, the default`,
  ball: `${WITH("knock")} at step 0 and 1`,
  fibers: `${WITH("knock")}, the default`,
  nerveCell: WITH("cells"),
  salt: WITH("cells"),
  pumps: `${WITH("cells")} at step 2`,
  needs: `${WITH("cells")} at step 2`,
  arrives: `${WITH("cells")} at step 2`,
  sugar: WITH("days"),
  flow: `${WITH("days")} from step 1`,
  marker: `${WITH("days")} from step 1`,
  felt: `${WITH("days")} at step 2`,
  feelings: `${WITH("signs")} at step 0`,
  awake: `${WITH("signs")} from step 1`,
  later: `${WITH("signs")} at step 2`,
  emergency: WITH("help"),
  child: `${WITH("help")} from step 1`,
  soon: `${WITH("help")} at step 2`,
  athletes: WITH("recovery"),
  children: `${WITH("recovery")} from step 1`,
  adults: `${WITH("recovery")} at step 2`,
  mice: WITH("again"),
  players: `${WITH("again")} from step 1`,
  swelling: `${WITH("again")} at step 2`,
  donated: WITH("years"),
  reviewed: `${WITH("years")} from step 1`,
  unknown: `${WITH("years")} at step 2`,
  alike: WITH("scan"),
  bleeding: `${WITH("scan")} from step 1`,
  crack: `${WITH("scan")} from step 1`,
  found: `${WITH("scan")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "knock" what a knock does to the head, the skull and the brain; "cells" what happens in the nerve cells; "days" how long that lasts; "signs" how it can feel and show; "help" when to get help; "recovery" how long it takes to feel well; "again" a second knock too soon; "years" many knocks over years; "scan" why a scan looks the same. */
  shows: z.enum(CONCUSSION_VIEWS).default("knock"),
  /** "knock": 0 at rest, 1 the skull moves first, 2 it swings back and the brain twists, 3 at rest again; anywhere between, the moment between. "cells": 0 before, 1 potassium out, 2 the pumps, more energy and less blood. "days": 0 in rats, 1 in athletes, 2 what they felt. "signs": 0 how it feels, 1 how many pass out, 2 that it can start later. "help": 0 an emergency, 1 young children, 2 advice soon. "recovery": 0 athletes, 1 children, 2 adults. "again": 0 mice, 1 players, 2 sudden swelling. "years": 0 donated brains, 1 studies compared, 2 what isn't known. "scan": 0 nothing to see, 1 what a scan finds, 2 how often. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ConcussionBuild {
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
export const Concussion = component({
  describe:
    "What a concussion is: the knock that shakes the brain, what happens in nerve cells after it, how it can feel, when to get help, how long it takes, and why a second knock soon after is a worry.",
  props,
  presets: "asset",
  render: (p: Props) => drawConcussion(buildOf(p)),
  anchors: (p: Props) => concussionAnchors(buildOf(p)),
  bounds: () => CONCUSSION_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawConcussion(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
