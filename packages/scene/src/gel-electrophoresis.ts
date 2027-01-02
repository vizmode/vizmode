/**
 * Gel electrophoresis (notebooks/assets.md, "Gel electrophoresis"): how
 * DNA is sorted by length and read, in five views, by "shows":
 *
 * - "run": pieces of three lengths going through a mesh, and the bands
 *   they make (0 to 2);
 * - "read": a ladder of known sizes, a piece of unknown size read off it,
 *   and what brightness says (0 to 4);
 * - "uses": a PCR checked, a plasmid cut, and proteins (0 to 3);
 * - "profile": a DNA profile, then and now, and what a match means
 *   (0 to 3);
 * - "wrong": what a gel looks like when something went wrong (0 to 4).
 *
 * In "run" every piece is a chain that is worked out move by move, the
 * same every time, and each band is where its pieces are. In the other
 * views every band stands where a piece of its size was measured on one
 * real gel, `RAN`, and its brightness is how much DNA is in it.
 */

import { lined } from "./cell-draw.ts";
import { TAU, dots, facets, ramp, spoke, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const GEL_VIEWS = ["run", "read", "uses", "profile", "wrong"] as const;
export type GelView = (typeof GEL_VIEWS)[number];
export const LAST: Readonly<Record<GelView, number>> = {
  run: 2,
  read: 4,
  uses: 3,
  profile: 3,
  wrong: 4,
};

export const HUE = {
  slab: "#2c3b58",
  glow: "#dcebff",
  mesh: "#8fa6b8",
  jelly: "#7fa6c4",
  short: "#d9822b",
  middle: "#3d9a7d",
  long: "#7a5cc0",
  dna: "#5b6fb5",
  plus: "#c2453a",
  minus: "#3f6fc4",
  read: "#d9822b",
  plate: "#8f8577",
  match: "#4f9a63",
} as const;
const SMALL = 0.25;
/** Words written on a gel. */
const ON_SLAB = "#dfe6f2";

// ----- What was measured ------------------------------------------------------------------------------

/**
 * How far pieces of known size ran on one 1% agarose gel, as a share of
 * the way, longest first. Read here off the marks of Figure 6 of Henrici
 * and others (2017), the New England Biolabs 2-log ladder.
 */
export const RAN = [
  [10_000, 0.278],
  [8000, 0.288],
  [6000, 0.31],
  [5000, 0.327],
  [4000, 0.347],
  [3000, 0.387],
  [2000, 0.453],
  [1500, 0.516],
  [1200, 0.575],
  [1000, 0.628],
  [900, 0.651],
  [800, 0.685],
  [700, 0.726],
  [600, 0.766],
  [500, 0.819],
  [400, 0.875],
  [300, 0.936],
] as const;
/** A piece from another lane of the same gel: how far it ran, and the size its makers give it. */
export const UNKNOWN = { ran: 0.701, size: 750 } as const;
/** The bands of the ladder that are made brighter, as landmarks. */
export const LANDMARKS: readonly number[] = [3000, 1000, 500];

/** How far a piece of a size runs: between two that were measured, by the logarithm of its size. */
export function runOf(size: number): number {
  const i = clamp(
    RAN.findIndex(([s]) => s <= size),
    1,
    RAN.length - 1,
  );
  const [[a, ra], [b, rb]] = [RAN[i - 1]!, RAN[i]!];
  return lerp(ra, rb, libm.log(a / size) / libm.log(a / b));
}
/** The size that runs so far, read back the same way. */
export function sizeAt(ran: number): number {
  const i = clamp(
    RAN.findIndex(([, r]) => r >= ran),
    1,
    RAN.length - 1,
  );
  const [[a, ra], [b, rb]] = [RAN[i - 1]!, RAN[i]!];
  return a * libm.pow(b / a, (ran - ra) / (rb - ra));
}

/** The pieces a ring of 10,000 pairs, pPSU1, is cut into by EcoRV, in order around it (Henrici and others 2017). */
export const CUT = [5000, 500, 1000, 1500, 2000] as const;
export const RING = 10_000;
/** Three pieces copied by PCR, in a teaching article (Lee and others 2012). */
export const COPIED = [765, 880, 1022] as const;

/**
 * How many repeats three people have at five places of their DNA: A, B
 * and C of NIST's Standard Reference Material 2391d.
 */
export const PLACES = [
  { at: "D8S1179", a: [12, 13], b: [12, 15], c: [12, 15] },
  { at: "D3S1358", a: [17, 17], b: [15, 17], c: [14, 18] },
  { at: "D5S818", a: [10, 11], b: [12, 12], c: [13, 15] },
  { at: "D13S317", a: [9, 12], b: [11, 11], c: [12, 14] },
  { at: "D21S11", a: [29, 30], b: [28, 29], c: [29, 31] },
] as const;

// ----- Pieces going through a mesh --------------------------------------------------------------------

export type Length = "short" | "middle" | "long";
/** How many links each length has, and how many pieces of it there are. */
export const LINKS: Readonly<Record<Length, number>> = {
  short: 4,
  middle: 8,
  long: 16,
};
export const PIECES = 8;
const LENGTHS = ["short", "middle", "long"] as const;
/** How far to each side of the lane's middle a link may go. */
const WALL = 20;
/** How often a move against the pull happens, for one with it. */
const AGAINST = 0.7;
/** Turns of the run, and how many moments of it are kept: many early, when it is looked at closely. */
const EARLY = 420;
const WHOLE = 6000;
const MOMENTS = [90, 210] as const;

/** A link's place: across, and down from the well, in holes of the mesh. */
export type Hole = readonly [across: number, down: number];
export interface Piece {
  readonly length: Length;
  /** Each kept moment's links, end to end. */
  readonly at: readonly (readonly Hole[])[];
}

/** Numbers from 0 to 1 that look drawn by chance, the same every time. */
function chances(seed: number): () => number {
  let s = seed;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4_294_967_296;
  };
}
/**
 * A chain in a mesh, as Rubinstein's and Duke's models have it: links in
 * the mesh's holes, each in the same hole as the next or in one beside
 * it. An end may move into any hole around it. A link between two others
 * only follows them, so a chain goes through the mesh lengthwise and can
 * hang on a strand by its middle. Moves down, with the pull, are more
 * likely than moves up.
 */
function follow(length: Length, start: Hole, chance: () => number): Piece {
  const n = LINKS[length];
  // Slanting coordinates: a step in either is one hole across and one down.
  const chain = Array.from({ length: n }, (_, k): [number, number] => [
    (start[1] + start[0]) / 2 + (k % 2),
    (start[1] - start[0]) / 2,
  ]);
  const same = (a: readonly number[], b: readonly number[]): boolean =>
    a[0] === b[0] && a[1] === b[1];
  const kept: Hole[][] = [];
  const keep = (): void => {
    kept.push(chain.map(([i, j]): Hole => [i - j, i + j]));
  };
  keep();
  for (let t = 1; t <= WHOLE; t++) {
    for (let q = 0; q < n; q++) {
      const k = Math.floor(chance() * n);
      const me = chain[k]!;
      let to: readonly [number, number];
      if (k === 0 || k === n - 1) {
        const beside = chain[k === 0 ? 1 : n - 2]!;
        if (same(me, beside)) {
          const way = Math.floor(chance() * 4);
          to = [
            me[0] + (way === 0 ? 1 : way === 1 ? -1 : 0),
            me[1] + (way === 2 ? 1 : way === 3 ? -1 : 0),
          ];
        } else {
          to = beside;
        }
      } else {
        const [a, b] = [chain[k - 1]!, chain[k + 1]!];
        if (same(a, b) || (!same(me, a) && !same(me, b))) {
          continue;
        }
        to = same(me, a) ? b : a;
      }
      const down = to[0] + to[1] - me[0] - me[1];
      if (
        Math.abs(to[0] - to[1]) > WALL ||
        to[0] + to[1] < 0 ||
        (down < 0 && chance() > AGAINST)
      ) {
        continue;
      }
      chain[k] = [to[0], to[1]];
    }
    const early = t <= EARLY;
    const every = early
      ? EARLY / MOMENTS[0]
      : (WHOLE - EARLY) / (MOMENTS[1] - 0);
    const since = early ? t : t - EARLY;
    if (Math.floor(since / every) > Math.floor((since - 1) / every)) {
      keep();
    }
  }
  return { length, at: kept };
}
let ran: readonly Piece[] | undefined;
/** Every piece of the run, worked out once. */
export function pieces(): readonly Piece[] {
  if (ran === undefined) {
    const chance = chances(20_261_229);
    ran = LENGTHS.flatMap((length, l) =>
      Array.from({ length: PIECES }, (_, i) =>
        follow(length, [2 * ((3 * i + l) % 19) - 18, 0], chance),
      ),
    );
  }
  return ran;
}
/** Where in the kept moments a step is: the close look by 1, the end by 2. */
export const momentOf = (step: number): number =>
  step <= 1
    ? MOMENTS[0] * clamp(step)
    : MOMENTS[0] + MOMENTS[1] * clamp(step - 1);
/** A piece's links at a moment, on their way between two kept ones. */
export function linksAt(p: Piece, moment: number): Hole[] {
  const i = Math.min(Math.floor(moment), p.at.length - 2);
  const [a, b] = [p.at[i]!, p.at[i + 1]!];
  return a.map(([x, y], k): Hole => [
    lerp(x, b[k]![0], moment - i),
    lerp(y, b[k]![1], moment - i),
  ]);
}
const mean = (all: readonly number[]): number =>
  all.reduce((sum, v) => sum + v, 0) / all.length;
/** How far down a piece is: the middle of its links. */
export const downOf = (p: Piece, moment: number): number =>
  mean(linksAt(p, moment).map(([, y]) => y));
/** How far down pieces of a length are, all together. */
export const meanDown = (length: Length, moment: number): number =>
  mean(
    pieces()
      .filter((p) => p.length === length)
      .map((p) => downOf(p, moment)),
  );

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<Record<GelView, readonly Said[]>> = {
  run: [
    [
      "DNA is pulled through a gel",
      "DNA carries negative charge all along it, so it is pulled toward the positive end.",
      "The gel is a jelly made from seaweed, with a mesh of fine strands inside. Pieces start in a well at the top.",
    ],
    [
      "Short pieces slip through, long ones snag",
      "The power is on. Every piece has to find its way through the holes of the mesh, end first.",
      "A long one often hangs over a strand by its middle, and gets no farther until one end slides around.",
    ],
    [
      "So they sort themselves by length",
      "Pieces of one length end up at about the same place, and many together make a band. Nobody put it there.",
      "The long ones are close to the middle ones. In real gels too, very long pieces bunch up at the top.",
    ],
  ],
  read: [
    [
      "A ladder shows the sizes",
      "The DNA glows, with a dye that holds on to it. In this lane every size is known, so it is called a ladder.",
      "The bars are the pieces, drawn to length. Size is counted in base pairs, the rungs of DNA.",
    ],
    [
      "How long is this one?",
      "The second lane has one band, and nobody told you its size.",
      "It ran a little farther than 800 and not as far as 700, so it is between them.",
    ],
    [
      "Join the ends to make a curve",
      "The curve gives a size for any distance. But the short pieces are squeezed together at one side.",
      "It is nearly upright at the bottom and nearly flat at the top, which makes it hard to read.",
    ],
    [
      "Even steps for even ratios",
      "Now each step across is ten times the last, and most of the curve is close to a straight line.",
      "So distance goes with the logarithm of size. Above about 2,000 it bends, and big sizes are hard to tell apart.",
    ],
    [
      "Bright means more DNA, not longer DNA",
      "This lane has the same number of each piece. The longest has the most DNA in it, so it glows the most.",
      "In the ladder three bands are made bright on purpose. How long a piece is shows only in how far it ran.",
    ],
  ],
  uses: [
    [
      "Did the PCR work?",
      "PCR copies one stretch of DNA. Three stretches were copied here, of 765, 880 and 1,022 base pairs.",
      "One band at the size you expect is a good sign. Whether its letters are right takes sequencing to know.",
    ],
    [
      "A plasmid is a ring of DNA",
      "This one, pPSU1, has 10,000 base pairs. A restriction enzyme cuts wherever it finds its own short word.",
      "The enzyme EcoRV finds its word in five places, so the ring falls into five pieces.",
    ],
    [
      "The pieces add up to the ring",
      "5,000 + 2,000 + 1,500 + 1,000 + 500 = 10,000. If they do, no piece is missing.",
      "Left whole, a ring runs by its shape and not only its size, so labs often cut a ring before they size it.",
    ],
    [
      "Proteins can be sorted too",
      "They are first coated so that all of them carry negative charge, and then small ones run farther here too.",
      "To find one protein among thousands, the next step is a Western blot, which has a drawing of its own.",
    ],
  ],
  profile: [
    [
      "The first case, in 1985",
      "DNA fingerprints began as bands on a gel. The first case kept a boy from being sent out of Britain.",
      "A child gets every band from the mother or the father, so bands can show whose child someone is.",
    ],
    [
      "Now a machine counts repeats",
      "At some places in DNA a short word is repeated over and over, and people differ in how many times.",
      "These are STRs. A machine sorts copies of them in a thin tube and draws a peak for each size it finds.",
    ],
    [
      "One place can match by chance",
      "A sample is compared with two people. At the first place both of them match it.",
      "At the others only one does. Real tests compare about 20 places, so that chance can hardly do it.",
    ],
    [
      "What a match does and doesn't mean",
      "If the DNA came from somebody else, unrelated, a full profile would match by chance once in a billion, or less.",
      "That isn't the chance of guilt. A match doesn't say how or when DNA got there, and identical twins match too.",
    ],
  ],
  wrong: [
    [
      "A gel that worked",
      "Sharp, straight bands, spread down the gel. The ladder is all there.",
      "Look at the ladder first. It tells you whether the gel ran well, before you ask about your own lanes.",
    ],
    [
      "Too much voltage",
      "The gel gets hot, and hottest in the middle, so the middle lanes run ahead and the bands curve like a smile.",
      "They are blurred, too. The sizes can't be trusted.",
    ],
    [
      "It ran for too long",
      "The short pieces went out at the far end, into the liquid around the gel, and are gone.",
      "No band at the bottom doesn't mean there was no short DNA. The ladder's short sizes are missing too.",
    ],
    [
      "A smear",
      "The ladder is sharp, so the gel ran well. The trouble is in the second lane's own DNA.",
      "It is broken into pieces of every length, or there is far too much of it.",
    ],
    [
      "No band",
      "The ladder shows, so the gel and the dye worked. The second lane has no DNA, or too little to see.",
      "If the ladder were missing too, the trouble would be with the run or the dye.",
    ],
  ],
};

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const written = (shows: GelView, step: number): Element[] =>
  SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");
/** A count with its thousands parted. */
export const inWords = (n: number): string =>
  n < 1000
    ? `${n}`
    : `${Math.floor(n / 1000)},${`${n % 1000}`.padStart(3, "0")}`;

// ----- A gel, face on ---------------------------------------------------------------------------------

export interface Slab {
  readonly x: readonly [number, number];
  /** Where the wells are, and how far down a run of 1 is. */
  readonly top: number;
  readonly run: number;
  /** Its foot. */
  readonly foot: number;
}
export const downAt = (s: Slab, r: number): number => s.top - s.run * r;
export interface Band {
  readonly ran: number;
  /** How much DNA is in it: 1 is as bright as they are drawn. */
  readonly much: number;
}
/** How a gel's bands may look: curved, blurred, run on. */
interface Look {
  readonly curl?: number;
  readonly blur?: number;
}
const WIDE = 0.62;
/** One band: a bright bar with a dimmer one around it, in one group. */
const band = (
  key: string,
  s: Slab,
  x: number,
  { ran: r, much }: Band,
  look: Look = {},
): Element[] => {
  const y = downAt(s, r);
  const { curl = 0, blur = 0 } = look;
  if (y < s.foot + 0.04) {
    return [];
  }
  const [mid, half] = [(s.x[0] + s.x[1]) / 2, (s.x[1] - s.x[0]) / 2];
  // Hotter in the middle, where it runs ahead: up toward the edges.
  const lift = (at: number): number => {
    const t = (at - mid) / half;
    return curl * t * t * s.run * r * 0.16;
  };
  const bar = (w: number, h: number): Vec[] => {
    const xs = Array.from({ length: 9 }, (_, i) =>
      lerp(x - w / 2, x + w / 2, i / 8),
    );
    return [
      ...xs.map((at): Vec => [at, y + lift(at) - h / 2]),
      ...xs.toReversed().map((at): Vec => [at, y + lift(at) + h / 2]),
    ];
  };
  const bright = lerp(0.3, 1, clamp(much));
  return [
    group({ key }, [
      facets([bar(WIDE + 0.05, 0.13 + 0.16 * blur)], HUE.glow, {
        key: "halo",
        opacity: 0.28 * bright,
      }),
      facets([bar(WIDE, 0.055 + 0.06 * blur)], HUE.glow, {
        key: "band",
        opacity: bright * (1 - 0.45 * blur),
      }),
    ]),
  ];
};
/** The slab with a well over each lane. */
const slab = (key: string, s: Slab, lanes: readonly number[]): Element =>
  group({ key }, [
    facets([box(s.x[0], s.foot, s.x[1], s.top + 0.28)], HUE.slab, {
      key: "gelSlab",
    }),
    facets(
      lanes.map((x) =>
        box(x - WIDE / 2, s.top - 0.05, x + WIDE / 2, s.top + 0.07),
      ),
      "#16203a",
      { key: "wells" },
    ),
  ]);
const muchOf = (size: number): number => (LANDMARKS.includes(size) ? 1 : 0.45);
const ladder = (
  s: Slab,
  x: number,
  look: Look = {},
  on = 1,
  key = "ladder",
): Element =>
  group(
    { key },
    RAN.flatMap(([size, r]) =>
      band(`b${size}`, s, x, { ran: r * on, much: muchOf(size) }, look),
    ),
  );
/** The ladder's sizes that have room for a number. */
const NAMED = [10_000, 3000, 2000, 1500, 1000, 800, 500, 300];
const sizes = (
  s: Slab,
  x: number,
  of: readonly number[] = NAMED,
  on = 1,
): Element[] =>
  of.map((size) =>
    word(
      `size${size}`,
      inWords(size),
      [x, downAt(s, runOf(size) * on) - 0.09],
      SMALL,
      "right",
    ),
  );
/** The two ends' signs, over the wells and under the foot. */
const ends = (x: number, y: readonly [number, number]): Element[] => [
  dots([[x, y[0], 0.17]], HUE.minus, { key: "minusEnd" }),
  dots([[x, y[1], 0.17]], HUE.plus, { key: "plusEnd" }),
  lines(
    [
      [
        [x - 0.09, y[0]],
        [x + 0.09, y[0]],
      ],
      [
        [x - 0.09, y[1]],
        [x + 0.09, y[1]],
      ],
      [
        [x, y[1] - 0.09],
        [x, y[1] + 0.09],
      ],
    ],
    0.045,
    { key: "signs", stroke: "#ffffff" },
  ),
];

// ----- The run ----------------------------------------------------------------------------------------

const COLOR: Readonly<Record<Length, string>> = {
  short: HUE.short,
  middle: HUE.middle,
  long: HUE.long,
};
/** The close look: so many holes down, at this size. */
export const LOOK = { x: -4.95, top: 2.7, foot: -2.75, hole: 0.121 };
const DOWN = (LOOK.top - LOOK.foot) / LOOK.hole;
/** The whole lane beside it, and how many holes down it goes. */
export const LANE = { x: 0.35, wide: 1.5, top: 2.45, foot: -2.75, holes: 480 };
export const laneY = (down: number): number =>
  lerp(LANE.top, LANE.foot, down / LANE.holes);
/** The first hole the close look shows: the top at first, then it goes along with the long pieces. */
export const lookFrom = (step: number): number =>
  step <= 1
    ? 0
    : ramp(step, 1, 1.25) *
      Math.max(0, meanDown("long", momentOf(step)) - DOWN / 2);
const inLook = (from: number, [x, y]: Hole): Vec => [
  LOOK.x + x * LOOK.hole,
  LOOK.top - 0.12 - (y - from) * LOOK.hole,
];
const run = (step: number): Element[] => {
  const moment = momentOf(step);
  const from = lookFrom(step);
  const all = pieces().map((p) => ({ p, links: linksAt(p, moment) }));
  const half = (WALL + 1.6) * LOOK.hole;
  const sides = [LOOK.x - half, LOOK.x + half] as const;
  const first = Math.ceil(from) - (Math.ceil(from) % 2);
  // A strand of the mesh is seen end on between every four holes.
  const strands = Array.from({ length: Math.ceil(DOWN) + 1 }, (_, r) => {
    const y = first + r;
    return Array.from({ length: WALL + 1 }, (_, c): Hole => [
      2 * c - WALL + (y % 2 === 0 ? 1 : 0),
      y,
    ]);
  }).flat();
  const seen = ([, y]: Hole): boolean =>
    y >= from - 0.4 && y <= from + DOWN - 1.6;
  const meanOf = (l: Length): number => meanDown(l, moment);
  return [
    group({ key: "gel" }, [
      facets([box(sides[0], LOOK.foot, sides[1], LOOK.top)], HUE.jelly, {
        key: "jelly",
        opacity: 0.22,
      }),
      dots(
        strands.filter(seen).map((h) => [...inLook(from, h), 0.026] as const),
        HUE.mesh,
        { key: "mesh" },
      ),
    ]),
    ...LENGTHS.map((l) =>
      group(
        { key: `${l}Pieces` },
        all
          .filter(({ p, links }) => p.length === l && links.every(seen))
          .map(({ links }, i) =>
            strokes(
              [
                links.map(([x, y], k) =>
                  inLook(from, [
                    x + 0.9 * (hashed(k, 31) - 0.5),
                    y + 0.9 * (hashed(k, 32) - 0.5),
                  ]),
                ),
              ],
              COLOR[l],
              0.062,
              {
                key: `piece${i}`,
              },
            ),
          ),
      ),
    ),
    group({ key: "lane" }, [
      facets(
        [
          box(
            LANE.x - LANE.wide / 2,
            LANE.foot,
            LANE.x + LANE.wide / 2,
            LANE.top + 0.25,
          ),
        ],
        HUE.jelly,
        { key: "jelly", opacity: 0.22 },
      ),
      facets(
        [box(LANE.x - 0.55, LANE.top, LANE.x + 0.55, LANE.top + 0.14)],
        HUE.mesh,
        { key: "well" },
      ),
      // What the close look shows of it.
      facets(
        [
          box(
            LANE.x - LANE.wide / 2 + 0.03,
            laneY(from + DOWN),
            LANE.x + LANE.wide / 2 - 0.03,
            laneY(from),
          ),
        ],
        HUE.plate,
        { key: "window", opacity: 0.35 },
      ),
    ]),
    ...LENGTHS.map((l) =>
      group(
        { key: `${l}Band` },
        all
          .filter(({ p }) => p.length === l)
          .map(({ links }, i) => {
            const y = laneY(mean(links.map((h) => h[1])));
            return facets(
              [box(LANE.x - 0.5, y - 0.035, LANE.x + 0.5, y + 0.035)],
              COLOR[l],
              { key: `line${i}`, opacity: 0.5 },
            );
          }),
      ),
    ),
    lines(
      [
        [
          [sides[1], LOOK.top],
          [LANE.x - LANE.wide / 2 + 0.03, laneY(from)],
        ],
        [
          [sides[1], LOOK.foot],
          [LANE.x - LANE.wide / 2 + 0.03, laneY(from + DOWN)],
        ],
      ],
      0.025,
      { key: "magnified" },
    ),
    group(
      { key: "ends" },
      ends(LANE.x + 1.05, [LANE.top + 0.05, LANE.foot + 0.08]),
    ),
    ...shown("charge", only(step, 0, 2), () => {
      const [x0, x1, y] = [2.35, 7.1, 1.05];
      const n = 48;
      const wave = (s: 1 | -1): Vec[] =>
        Array.from({ length: n + 1 }, (_, i): Vec => [
          lerp(x0, x1, i / n),
          y + s * 0.42 * libm.cos((i / n) * 2 * TAU),
        ]);
      const minuses = Array.from({ length: 24 }, (_, i) => 2 * i + 1).filter(
        (i) => Math.abs(wave(1)[i]![1] - y) > 0.2,
      );
      return [
        lines(
          Array.from({ length: 24 }, (_, i): Vec[] => {
            const x = lerp(x0, x1, (i + 0.5) / 24);
            const h = 0.42 * libm.cos(((i + 0.5) / 24) * 2 * TAU);
            return [
              [x, y - h],
              [x, y + h],
            ];
          }),
          0.035,
          { key: "rungs" },
        ),
        strokes([wave(1), wave(-1)], HUE.dna, 0.07, { key: "strands" }),
        dots(
          minuses.flatMap((i) =>
            ([1, -1] as const).map((s) => {
              const [x, h] = wave(s)[i]!;
              return [x, h + (h > y ? 0.2 : -0.2), 0.1] as const;
            }),
          ),
          HUE.minus,
          { key: "minuses" },
        ),
        lines(
          minuses.flatMap((i) =>
            ([1, -1] as const).map((s): Vec[] => {
              const [x, h] = wave(s)[i]!;
              const at = h + (h > y ? 0.2 : -0.2);
              return [
                [x - 0.055, at],
                [x + 0.055, at],
              ];
            }),
          ),
          0.03,
          { key: "minusSigns", stroke: "#ffffff" },
        ),
        word("chargeSaid", "Both of its backbones carry a", [4.72, 0.02], 0.28),
        word(
          "chargeToo",
          "negative charge at every rung.",
          [4.72, -0.36],
          0.28,
        ),
        word(
          "lengthsSaid",
          "Three lengths start together:",
          [4.72, -1.15],
          0.28,
        ),
      ];
    }),
    ...shown("key", 1 - ramp(step, 1.35, 1.6), () =>
      LENGTHS.flatMap((l, i) => [
        strokes(
          [
            Array.from({ length: 5 }, (_, k): Vec => [
              3.35 + 0.08 * LINKS[l] * (k / 4),
              -1.62 - 0.42 * i + (k % 2 === 0 ? 0.03 : -0.03),
            ]),
          ],
          COLOR[l],
          0.062,
          { key: `${l}Key` },
        ),
        word(
          `${l}Said`,
          `${l}, ${LINKS[l]} links`,
          [4.85, -1.71 - 0.42 * i],
          SMALL,
          "left",
        ),
      ]),
    ),
    ...shown("hooked", only(step, 1, 2), () => [
      strokes(
        [
          [
            [3.35, 0.05],
            [3.4, 0.85],
            [3.62, 1.5],
            [3.95, 1.72],
            [4.28, 1.5],
            [4.42, 0.7],
            [4.55, -0.35],
          ],
        ],
        HUE.long,
        0.09,
        { key: "hook" },
      ),
      dots([[3.95, 1.5, 0.12]], HUE.mesh, { key: "strand" }),
      word("hookSaid", "hung over", [4.95, 1.35], 0.28, "left"),
      word("hookToo", "a strand", [4.95, 0.99], 0.28, "left"),
    ]),
    ...shown("bandNames", ramp(step, 1.7, 1.95), () =>
      LENGTHS.map((l) =>
        word(
          `${l}Name`,
          l,
          [LANE.x + 0.95, laneY(meanOf(l)) - 0.09],
          SMALL,
          "left",
        ),
      ),
    ),
    ...shown("far", ramp(step, 1.65, 1.95), () => {
      const full = 480;
      return [
        word(
          "farSaid",
          "how far each went, on average",
          [3.0, 1.75],
          0.28,
          "left",
        ),
        ...LENGTHS.flatMap((l, i) => {
          const y = 0.75 - 1.15 * i;
          const d = meanOf(l);
          return [
            facets(
              [box(3.0, y - 0.2, 3.0 + (3.6 * d) / full, y + 0.2)],
              COLOR[l],
              { key: `${l}Bar` },
            ),
            word(
              `${l}Far`,
              `${l}, ${LINKS[l]} links: ${Math.round(d)} holes`,
              [3.0, y + 0.33],
              SMALL,
              "left",
            ),
          ];
        }),
      ];
    }),
    note(
      "runNote",
      "A model, and the same every time. A real gel has millions of holes, so its bands are far sharper.",
    ),
  ];
};

// ----- Reading ----------------------------------------------------------------------------------------

export const GEL: Slab = { x: [-6.3, -3.7], top: 2.3, run: 4.95, foot: -2.75 };
const FIRST = -5.65;
const SECOND = -4.4;
/** The chart beside it, whose height is the gel's own. */
export const CHART = { x0: -2.6, x1: 6.9 };
/** Where a size is across: in even steps at 0, by its logarithm at 1. */
export function acrossAt(size: number, logs: number): number {
  const wide = CHART.x1 - CHART.x0;
  const even = CHART.x0 + (wide * size) / 10_000;
  return logs === 0
    ? even
    : lerp(even, CHART.x0 + (wide * libm.log10(size / 100)) / 2, logs);
}
export const logsAt = (step: number): number => ramp(step, 2.15, 2.85);
const EVEN = [0, 2000, 4000, 6000, 8000, 10_000];
const TENS = [100, 1000, 10_000];
const read = (step: number): Element[] => {
  const logs = logsAt(step);
  const chart = 1 - ramp(step, 3.3, 3.6);
  const y0 = GEL.foot + 0.1;
  const point = (size: number, r: number): Vec => [
    acrossAt(size, logs),
    downAt(GEL, r),
  ];
  const curve = RAN.map(([size, r]) => point(size, r));
  const found = sizeAt(UNKNOWN.ran);
  const at = point(found, UNKNOWN.ran);
  return [
    slab("gel", GEL, [FIRST, SECOND]),
    ladder(GEL, FIRST),
    ...sizes(GEL, GEL.x[0] - 0.12),
    ...shown("unknown", ramp(step, 0.5, 0.85) * chart, () =>
      band("mystery", GEL, SECOND, { ran: UNKNOWN.ran, much: 0.8 }),
    ),
    ...shown("bars", 1 - ramp(step, 2.05, 2.3), () => [
      facets(
        RAN.map(([size, r]) => {
          const y = downAt(GEL, r);
          return box(CHART.x0, y - 0.022, acrossAt(size, 0), y + 0.022);
        }),
        HUE.dna,
        { key: "lengths" },
      ),
    ]),
    ...shown("barNames", 1 - ramp(step, 1.15, 1.4), () => [
      word(
        "tenThousand",
        "10,000 base pairs",
        [CHART.x1, downAt(GEL, RAN[0][1]) + 0.2],
        SMALL,
        "right",
      ),
      word(
        "threeHundred",
        "300 base pairs",
        [acrossAt(300, 0) + 0.15, downAt(GEL, RAN.at(-1)![1]) - 0.09],
        SMALL,
        "left",
      ),
    ]),
    ...shown("chart", ramp(step, 1.45, 1.8) * chart, () => [
      lines(
        [
          [
            [CHART.x0, GEL.top - 0.75],
            [CHART.x0, y0],
            [CHART.x1, y0],
          ],
        ],
        0.03,
        { key: "axes" },
      ),
      lines([curve], 0.045, { key: "curve", stroke: HUE.dna }),
      dots(
        curve.map(([x, y]) => [x, y, 0.075] as const),
        HUE.dna,
        { key: "points" },
      ),
      word(
        "acrossSaid",
        "size in base pairs",
        [CHART.x1, y0 + 0.14],
        SMALL,
        "right",
      ),
      word(
        "downSaid",
        "down: how far it ran",
        [CHART.x0 + 0.1, GEL.top - 0.68],
        SMALL,
        "left",
      ),
    ]),
    ...shown(
      "evenSteps",
      ramp(step, 1.45, 1.8) * (1 - ramp(step, 2.1, 2.35)),
      () => [
        ...EVEN.map((v) =>
          word(`e${v}`, inWords(v), [acrossAt(v, 0), y0 - 0.33], SMALL),
        ),
      ],
    ),
    ...shown("tenSteps", ramp(step, 2.65, 2.9) * chart, () => [
      ...TENS.map((v) =>
        word(`t${v}`, inWords(v), [acrossAt(v, 1), y0 - 0.33], SMALL),
      ),
    ]),
    ...shown("reading", ramp(step, 2.7, 2.95) * chart, () => [
      lines(
        [
          [[GEL.x[1], at[1]], at],
          [at, [at[0], y0]],
        ],
        0.045,
        { key: "readOff", stroke: HUE.read },
      ),
      dots([[...at, 0.12]], HUE.read, { key: "readAt" }),
      word(
        "readSaid",
        `Read off: about ${Math.round(found / 10) * 10}.`,
        [3.35, 1.45],
        0.28,
        "left",
      ),
      word(
        "readToo",
        `Its makers say ${UNKNOWN.size}.`,
        [3.35, 1.08],
        0.28,
        "left",
      ),
    ]),
    ...shown("brightness", ramp(step, 3.5, 3.85), () => [
      group(
        { key: "equalCopies" },
        CUT.flatMap((size) =>
          band(`c${size}`, GEL, SECOND, {
            ran: runOf(size),
            much: size / 5000,
          }),
        ),
      ),
      ...CUT.flatMap((size) => {
        const y = downAt(GEL, runOf(size));
        return [
          facets(
            [box(-2.2, y - 0.07, -2.2 + (6.2 * size) / 5000, y + 0.07)],
            HUE.dna,
            { key: `piece${size}` },
          ),
          word(
            `piece${size}Said`,
            size === 5000 ? "5,000: ten times 500" : inWords(size),
            [-2.2 + (6.2 * size) / 5000 + 0.15, y - 0.09],
            SMALL,
            "left",
          ),
        ];
      }),
      word(
        "copiesSaid",
        "one copy of each piece, to length",
        [-2.2, 1.35],
        SMALL,
        "left",
      ),
    ]),
    note(
      "readNote",
      step < 3.45
        ? "Every distance was measured on one real gel of 1% agarose (Henrici and others 2017)."
        : "A band's glow is drawn by how much DNA is in it. In a real picture very bright bands all look alike.",
    ),
  ];
};

// ----- Uses -------------------------------------------------------------------------------------------

const USES: Slab = { x: [-6.3, -1.6], top: 2.3, run: 4.95, foot: -2.75 };
const laneOf = (i: number): number => -5.65 + 1.15 * i;
const RINGED = { c: [3.0, 0.0] as Vec, r: 1.7 };
/** Where around the ring each piece begins and ends, from the top. */
export const ARCS: readonly (readonly [number, number])[] = CUT.map((_, i) => {
  const before = CUT.slice(0, i).reduce((sum: number, v) => sum + v, 0);
  return [before / RING, (before + CUT[i]!) / RING];
});
const PIECE_HUES = ["#5b6fb5", "#c9772e", "#3d9a7d", "#8e4fb0", "#b8506a"];
const ring = (step: number): Element[] => {
  const apart = ramp(step, 1.35, 1.8);
  const uncut = 1 - ramp(step, 1.05, 1.35);
  return [
    ...CUT.map((size, i) => {
      const [a, b] = ARCS[i]!;
      const mid = TAU / 4 - ((a + b) / 2) * TAU;
      const c = spoke(RINGED.c, 0.42 * apart, mid);
      const n = 6 + Math.round((b - a) * 60);
      return strokes(
        [
          Array.from({ length: n + 1 }, (_, k) =>
            spoke(
              c,
              RINGED.r,
              TAU / 4 - lerp(a + 0.004 * apart, b - 0.004 * apart, k / n) * TAU,
            ),
          ),
        ],
        uncut > 0.5 ? HUE.dna : PIECE_HUES[i]!,
        0.13,
        { key: `arc${size}` },
      );
    }),
    ...shown("cuts", only(step, 1, 3), () => [
      lines(
        ARCS.map(([a]) => {
          const t = TAU / 4 - a * TAU;
          return [
            spoke(RINGED.c, RINGED.r - 0.22, t),
            spoke(RINGED.c, RINGED.r + 0.22, t),
          ];
        }),
        0.05,
        { key: "cutMarks", stroke: HUE.plus },
      ),
      word("ringSaid", "pPSU1", [RINGED.c[0], 0.12], 0.3),
      word("ringToo", "10,000 base pairs", [RINGED.c[0], -0.28], SMALL),
      word("cutsSaid", "red: where EcoRV cuts", [RINGED.c[0], -2.4], SMALL),
    ]),
    ...shown("pieceSizes", ramp(step, 1.6, 1.9), () =>
      CUT.map((size, i) => {
        const [a, b] = ARCS[i]!;
        const t = TAU / 4 - ((a + b) / 2) * TAU;
        const at = spoke(RINGED.c, RINGED.r + 0.42 + 0.5, t);
        return word(
          `arcSaid${size}`,
          inWords(size),
          [at[0], at[1] - 0.09],
          SMALL,
        );
      }),
    ),
  ];
};
const uses = (step: number): Element[] => {
  const pcr = 1 - ramp(step, 0.35, 0.65);
  const cut = ramp(step, 0.5, 0.85) * (1 - ramp(step, 2.3, 2.6));
  const proteins = ramp(step, 2.5, 2.85);
  const fell = ramp(step, 1.55, 1.95);
  return [
    ...shown("gelPart", 1 - ramp(step, 2.3, 2.6), () => [
      slab("gel", USES, [0, 1, 2, 3].map(laneOf)),
      ladder(USES, laneOf(0)),
      ...sizes(USES, USES.x[0] - 0.12),
    ]),
    ...shown("pcrLanes", pcr, () => [
      ...COPIED.flatMap((size, i) =>
        band(`p${size}`, USES, laneOf(i + 1), { ran: runOf(size), much: 0.8 }),
      ),
      ...COPIED.flatMap((size, i) => {
        const y = 1.2 - 1.15 * i;
        return [
          facets(
            [box(-0.4, y - 0.09, -0.4 + size * 0.0045, y + 0.09)],
            HUE.dna,
            { key: `copy${size}` },
          ),
          word(
            `copy${size}Said`,
            `lane ${i + 2}: ${inWords(size)} base pairs`,
            [-0.4, y + 0.24],
            0.28,
            "left",
          ),
        ];
      }),
    ]),
    ...shown("cutPart", cut, () => [
      group({ key: "plasmid" }, ring(step)),
      ...shown("cutLane", fell, () => [
        ...CUT.flatMap((size) =>
          band(`k${size}`, USES, laneOf(1), {
            ran: runOf(size),
            much: size / 5000,
          }),
        ),
      ]),
    ]),
    ...shown("proteinPart", proteins, () => {
      const chain = (
        key: string,
        x: number,
        folds: number,
        hue: string,
      ): Element =>
        group({ key }, [
          strokes(
            [
              Array.from({ length: folds * 2 + 1 }, (_, k): Vec => [
                x + 0.2 * k,
                -0.2 + (k % 2 === 0 ? 0.16 : -0.16),
              ]),
            ],
            hue,
            0.13,
            { key: "chain" },
          ),
          dots(
            Array.from(
              { length: folds * 2 + 1 },
              (_, k) =>
                [
                  x + 0.2 * k,
                  -0.2 + (k % 2 === 0 ? 0.42 : -0.42),
                  0.1,
                ] as const,
            ),
            HUE.minus,
            { key: "coat" },
          ),
        ]);
      return [
        facets([box(-7.2, -2.0, 7.2, 1.9)], HUE.jelly, {
          key: "plate",
          opacity: 0.2,
        }),
        chain("bigProtein", -6.4, 11, HUE.long),
        chain("middleProtein", -0.6, 6, HUE.middle),
        chain("smallProtein", 4.4, 3, HUE.short),
        word("proteinSaid", "a big protein", [-4.2, 0.75], 0.28),
        word("proteinToo", "a middle-sized one", [0.6, 0.75], 0.28),
        word("proteinThree", "a small one", [5.0, 0.75], 0.28),
        lines(
          [
            [
              [-6.4, -1.35],
              [6.3, -1.35],
            ],
            [
              [6.1, -1.24],
              [6.32, -1.35],
              [6.1, -1.46],
            ],
          ],
          0.04,
          { key: "way" },
        ),
        word(
          "waySaid",
          "the way they run, toward the positive end",
          [0, -1.75],
          SMALL,
        ),
      ];
    }),
    note(
      "usesNote",
      step < 0.5
        ? "Sizes from a teaching article (Lee and others 2012), drawn where such pieces ran on the ladder's own gel."
        : step < 2.45
          ? "Sizes from Henrici and others (2017). Each band's glow is drawn by how much DNA is in it."
          : "A sketch. Blue dots: the negative charge of the coat.",
    ),
  ];
};

// ----- A DNA profile ----------------------------------------------------------------------------------

const THEN: Slab = { x: [-7.2, -2.7], top: 2.3, run: 4.95, foot: -2.75 };
/** The sketch's bands: which of them the child shares with each parent. */
export const FAMILY = {
  mother: [0.24, 0.33, 0.45, 0.52, 0.66, 0.79, 0.88],
  child: [0.24, 0.29, 0.45, 0.58, 0.66, 0.72, 0.88],
  father: [0.29, 0.39, 0.49, 0.58, 0.72, 0.84],
} as const;
const PEAKS = { x0: 0.2, x1: 6.8, y0: -2.05 };
/** Where a count of repeats is on the peaks' axis. */
export const peakX = (n: number): number =>
  lerp(PEAKS.x0, PEAKS.x1, (n - 11) / 9);
const peak = (x: number, y: number, tall: number, w = 0.17): Vec[] => [
  [x - 3 * w, y],
  [x - 1.4 * w, y + 0.03 * tall],
  [x - 0.7 * w, y + 0.45 * tall],
  [x, y + tall],
  [x + 0.7 * w, y + 0.45 * tall],
  [x + 1.4 * w, y + 0.03 * tall],
  [x + 3 * w, y],
];
const ROW = { top: 1.55, tall: 0.78 };
const COLS = { place: -7.2, sample: -3.1, b: 0.7, c: 4.5 };
const profile = (step: number): Element[] => {
  const then = 1 - ramp(step, 0.35, 0.65);
  const count = only(step, 1, 3);
  const table = ramp(step, 1.55, 1.9);
  const mine = PLACES[1].c;
  return [
    ...shown("thenPart", then, () => [
      slab("gel", THEN, [-6.45, -4.95, -3.45]),
      ...(["mother", "child", "father"] as const).flatMap((who, i) => [
        group(
          { key: who },
          FAMILY[who].flatMap((r, k) =>
            band(`f${k}`, THEN, -6.45 + 1.5 * i, { ran: r, much: 0.75 }),
          ),
        ),
        word(
          `${who}Said`,
          who,
          [-6.45 + 1.5 * i, THEN.foot - 0.3 + 0.52],
          SMALL,
          "center",
          ON_SLAB,
        ),
      ]),
      ...FAMILY.child.map((r, k) => {
        const from = FAMILY.mother.some((m) => m === r);
        const y = downAt(THEN, r);
        return lines(
          [
            from
              ? [
                  [-6.1, y],
                  [-5.3, y],
                ]
              : [
                  [-4.6, y],
                  [-3.8, y],
                ],
          ],
          0.04,
          { key: `shared${k}`, stroke: from ? HUE.read : HUE.match },
        );
      }),
      word(
        "sharedSaid",
        "orange: also in the mother's lane",
        [-2.0, 0.9],
        0.28,
        "left",
      ),
      word(
        "sharedToo",
        "green: also in the father's",
        [-2.0, 0.5],
        0.28,
        "left",
      ),
      word(
        "oddSaid",
        "Every band of the child's is in one or the other.",
        [-2.0, -0.2],
        0.28,
        "left",
      ),
    ]),
    ...shown("countPart", count, () => [
      ...mine.flatMap((n, i) => {
        const y = 1.9 - 1.15 * i;
        return [
          lines(
            [
              [
                [-7.2, y],
                [-6.2, y],
              ],
              [
                [-6.2 + 0.42 * n, y],
                [-5.2 + 0.42 * n, y],
              ],
            ],
            0.09,
            { key: `flank${i}`, stroke: HUE.dna },
          ),
          group({ key: `repeats${i}` }, [
            facets(
              Array.from({ length: n }, (_, k) =>
                box(-6.18 + 0.42 * k, y - 0.17, -5.82 + 0.42 * k, y + 0.17),
              ),
              i === 0 ? HUE.short : HUE.middle,
              { key: "tiles" },
            ),
          ]),
          word(
            `repeats${i}Said`,
            `from ${i === 0 ? "one" : "the other"} parent: ${n} repeats`,
            [-7.2, y - 0.52],
            SMALL,
            "left",
          ),
        ];
      }),
      facets([peak(peakX(mine[0]), PEAKS.y0, 1.35)], HUE.short, {
        key: "peak0",
      }),
      facets([peak(peakX(mine[1]), PEAKS.y0, 1.35)], HUE.middle, {
        key: "peak1",
      }),
      lines(
        [
          [
            [PEAKS.x0, PEAKS.y0],
            [PEAKS.x1, PEAKS.y0],
          ],
        ],
        0.03,
        { key: "peakBase" },
      ),
      ...[12, 14, 16, 18, 20].map((n) =>
        word(`n${n}`, `${n}`, [peakX(n), PEAKS.y0 - 0.33], SMALL),
      ),
      word("peaksSaid", "What the machine draws:", [-7.2, -1.35], 0.28, "left"),
      word(
        "peaksToo",
        "a peak at 14 and a peak at 18,",
        [-7.2, -1.73],
        0.28,
        "left",
      ),
      word(
        "peaksThree",
        "so it is written 14, 18.",
        [-7.2, -2.11],
        0.28,
        "left",
      ),
    ]),
    ...shown("tablePart", table, () => [
      word("sampleHead", "the sample", [COLS.sample, 2.25], 0.3, "left"),
      word("bHead", "person A", [COLS.b, 2.25], 0.3, "left"),
      word("cHead", "person B", [COLS.c, 2.25], 0.3, "left"),
      ...PLACES.flatMap(({ at, b, c }, i) => {
        const y = ROW.top - ROW.tall * i;
        const said = (p: readonly number[]): string => p.join(", ");
        const row = (
          key: string,
          x: number,
          p: readonly number[],
        ): Element[] => {
          const ok = said(p) === said(c);
          return [
            facets(
              [box(x - 0.2, y - 0.26, x + 2.6, y + 0.26)],
              ok ? HUE.match : HUE.plate,
              {
                key: `${key}${i}Plate`,
                opacity: ok ? 0.27 : 0.14,
              },
            ),
            word(`${key}${i}`, said(p), [x, y - 0.1], 0.3, "left"),
            word(
              `${key}${i}Is`,
              ok ? "match" : "no",
              [x + 2.45, y - 0.09],
              SMALL,
              "right",
            ),
          ];
        };
        return [
          word(`place${i}`, at, [COLS.place, y - 0.1], 0.28, "left"),
          facets(
            [box(COLS.sample - 0.2, y - 0.26, COLS.sample + 1.9, y + 0.26)],
            HUE.slab,
            { key: `s${i}Plate` },
          ),
          word(`s${i}`, said(c), [COLS.sample, y - 0.1], 0.3, "left", ON_SLAB),
          ...row("b", COLS.b, b),
          ...row("c", COLS.c, c),
        ];
      }),
      word(
        "sum",
        "A matches at 1 place of 5, and B at all 5.",
        [COLS.sample - 0.2, -2.45],
        0.28,
        "left",
      ),
    ]),
    note(
      "profileNote",
      step < 0.5
        ? "A sketch: these bands are made up."
        : "Real counts of repeats, from DNA that the US standards agency, NIST, sells so that labs can test themselves.",
    ),
  ];
};

// ----- What goes wrong --------------------------------------------------------------------------------

const RIGHT: Slab = { x: [-6.3, -1.7], top: 2.3, run: 4.95, foot: -2.75 };
const WRONG: Slab = { x: [2.4, 7.0], top: 2.3, run: 4.95, foot: -2.75 };
const three = (s: Slab): readonly number[] => [
  s.x[0] + 0.7,
  (s.x[0] + s.x[1]) / 2,
  s.x[1] - 0.7,
];
/** What is in the second and third lanes when all is well. */
export const SAMPLES = [
  [1500, 600],
  [2000, 400],
] as const;
/** How much farther everything goes when it runs too long. */
export const TOO_LONG = 1.7;
const lanesOf = (
  s: Slab,
  look: Look,
  on: number,
  second: number,
): Element[] => {
  const [a, b, c] = three(s);
  return [
    ladder(s, a!, look, on),
    ...shown("secondLane", second, () => [
      ...SAMPLES[0].flatMap((size) =>
        band(`x${size}`, s, b!, { ran: runOf(size) * on, much: 0.8 }, look),
      ),
    ]),
    group(
      { key: "thirdLane" },
      SAMPLES[1].flatMap((size) =>
        band(`z${size}`, s, c!, { ran: runOf(size) * on, much: 0.8 }, look),
      ),
    ),
  ];
};
const FAULTS = ["voltage", "ranOff", "smear", "noBand"] as const;
const wrong = (step: number): Element[] => {
  const [, mid] = three(WRONG);
  return [
    group({ key: "good" }, [
      slab("gel", RIGHT, three(RIGHT)),
      ...lanesOf(RIGHT, {}, 1, 1),
    ]),
    ...sizes(RIGHT, RIGHT.x[0] - 0.12),
    word(
      "goodSaid",
      "as it should be",
      [-4.0, -2.66],
      SMALL,
      "center",
      ON_SLAB,
    ),
    ...shown("lookFor", only(step, 0, 4), () => [
      word("look0", "What to look for", [0.2, 1.3], 0.3, "left"),
      word(
        "look1",
        "The ladder: every size there, sharp and straight.",
        [0.2, 0.7],
        0.28,
        "left",
      ),
      word(
        "look2",
        "Each lane: as many bands as you expect.",
        [0.2, 0.2],
        0.28,
        "left",
      ),
      word(
        "look3",
        "Each band: at the size you expect.",
        [0.2, -0.3],
        0.28,
        "left",
      ),
    ]),
    ...shown("bad", ramp(step, 0.4, 0.7), () => [
      slab("badGel", WRONG, three(WRONG)),
      ...FAULTS.flatMap((key, i) =>
        shown(key, only(step, i + 1, 4), () => {
          switch (key) {
            case "voltage":
              return lanesOf(WRONG, { curl: 1, blur: 1 }, 1, 1);
            case "ranOff":
              return lanesOf(WRONG, {}, TOO_LONG, 1);
            case "smear":
              return [
                ...lanesOf(WRONG, {}, 1, 0),
                ...Array.from({ length: 26 }, (_, k) => {
                  const y = lerp(1.35, -2.5, (k + 0.5) / 26);
                  const t = (k + 0.5) / 26;
                  return facets(
                    [
                      box(
                        mid! - WIDE / 2,
                        y - 0.076,
                        mid! + WIDE / 2,
                        y + 0.076,
                      ),
                    ],
                    HUE.glow,
                    {
                      key: `smear${k}`,
                      opacity:
                        0.12 +
                        0.62 * 4 * t * (1 - t) * (0.9 + 0.1 * hashed(k, 5)),
                    },
                  );
                }),
              ];
            default:
              return lanesOf(WRONG, {}, 1, 0);
          }
        }),
      ),
    ]),
    note(
      "wrongNote",
      "Drawn, not photographed. The bands on the left stand where such pieces ran on a real gel; the faults are sketched.",
    ),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface GelBuild {
  readonly shows: GelView;
  readonly step: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step }: GelBuild): Element[] => {
  switch (shows) {
    case "run":
      return run(step);
    case "read":
      return read(step);
    case "uses":
      return uses(step);
    case "profile":
      return profile(step);
    default:
      return wrong(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "gel",
  "lane",
  "gelPart",
  "proteinPart",
  "thenPart",
  "countPart",
  "tablePart",
  "good",
  "bad",
];
const INKED = [
  "jelly",
  "gelSlab",
  "plate",
  "tiles",
  "well",
  ...PLACES.map((_, i) => `s${i}Plate`),
];
export const drawGel = (b: GelBuild): Element[] => [
  group(
    { key: "gelElectrophoresis", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const GEL_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function gelAnchors({ shows, step }: GelBuild): Record<string, Vec> {
  switch (shows) {
    case "run":
      return {
        gel: [LOOK.x, LOOK.foot + 0.4],
        lane: [LANE.x, LANE.foot + 0.3],
        ends: [LANE.x + 1.05, LANE.top + 0.05],
        ...(step >= 1.95
          ? Object.fromEntries(
              LENGTHS.map((l) => [
                `${l}Band`,
                [LANE.x, laneY(meanDown(l, momentOf(step)))] as Vec,
              ]),
            )
          : {}),
      };
    case "read":
      return {
        gel: [GEL.x[1] - 0.3, GEL.foot + 0.3],
        ladder: [FIRST, downAt(GEL, runOf(1000))],
        ...(step >= 0.85 && step <= 3.3
          ? { unknown: [SECOND, downAt(GEL, UNKNOWN.ran)] as Vec }
          : {}),
      };
    case "uses":
      return step < 2.3
        ? {
            gel: [USES.x[1] - 0.3, USES.foot + 0.3],
            ladder: [laneOf(0), downAt(USES, runOf(1000))],
            ...(step >= 0.85 ? { plasmid: spoke(RINGED.c, RINGED.r, 0) } : {}),
          }
        : {};
    case "profile":
      return step < 0.35
        ? {
            mother: [-6.45, downAt(THEN, FAMILY.mother[0])],
            child: [-4.95, downAt(THEN, FAMILY.child[0])],
            father: [-3.45, downAt(THEN, FAMILY.father[0])],
          }
        : {};
    default:
      return {
        good: [RIGHT.x[1] - 0.3, 0],
        ...(step >= 0.7 ? { bad: [WRONG.x[1] - 0.2, 0] as Vec } : {}),
      };
  }
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: GelView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  lane: VIEW("run", ", the default"),
  ends: VIEW("run", ", the default"),
  shortPieces: VIEW("run", ", the default"),
  middlePieces: VIEW("run", ", the default"),
  longPieces: VIEW("run", ", the default"),
  shortBand: VIEW("run", ", the default"),
  middleBand: VIEW("run", ", the default"),
  longBand: VIEW("run", ", the default"),
  gel: VIEW("run", ', the default, and with "read", "uses" and "profile"'),
  ladder: VIEW("read", ', and with "uses" and "wrong"'),
  unknown: VIEW("read", " from step 1 to 3"),
  curve: VIEW("read", " at steps 2 and 3"),
  reading: VIEW("read", " at step 3"),
  equalCopies: VIEW("read", " at step 4"),
  plasmid: VIEW("uses", " at steps 1 and 2"),
  mother: VIEW("profile", " at step 0"),
  child: VIEW("profile", " at step 0"),
  father: VIEW("profile", " at step 0"),
  peak0: VIEW("profile", " at step 1"),
  peak1: VIEW("profile", " at step 1"),
  tablePart: VIEW("profile", " from step 2"),
  good: VIEW("wrong"),
  bad: VIEW("wrong", " from step 1"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "run" pieces of three lengths going through the mesh, and their bands; "read" a ladder, a piece read off it, and what brightness says; "uses" a PCR checked, a plasmid cut, and proteins; "profile" a DNA profile, then and now, and what a match means; "wrong" what a gel looks like when something went wrong. */
  shows: z.enum(GEL_VIEWS).default("run"),
  /** "run": 0 in the well, 1 the power on, 2 the bands, and how far each length went. "read": 0 the ladder, 1 an unknown piece, 2 the curve, 3 by the logarithm, 4 brightness. "uses": 0 PCR, 1 a plasmid's cuts, 2 its pieces, 3 proteins. "profile": 0 bands in 1985, 1 repeats read by machine, 2 two people compared, 3 what a match means. "wrong": 0 a good gel, 1 too much voltage, 2 run too long, 3 a smear, 4 no band. The first unless given. */
  step: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): GelBuild {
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
export const GelElectrophoresis = component({
  describe:
    "Gel electrophoresis: why DNA sorts by length in a gel, a ladder and a piece read off it, PCR and cut plasmids checked, DNA profiles, and what a bad gel looks like.",
  props,
  presets: "asset",
  render: (p: Props) => drawGel(buildOf(p)),
  anchors: (p: Props) => gelAnchors(buildOf(p)),
  bounds: () => GEL_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawGel(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
