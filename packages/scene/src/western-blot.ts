/**
 * How a Western blot finds one protein among thousands (notebooks/assets.md,
 * "Western blot"): one sample followed through every step, several samples
 * compared with a loading control, and what a band can't tell you.
 *
 * How far anything runs comes from its size by one rule, `runOf`, for the
 * sample and the ladder alike, and every height in every view is `yOf` that
 * run. So a protein is at the same height in the gel, on the membrane and as
 * a band, and the size read off beside it is its own.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, soft, spoke, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { drawnKeys } from "./unseen.ts";

export const BLOT_VIEWS = ["steps", "lanes", "limits"] as const;
export type BlotView = (typeof BLOT_VIEWS)[number];
export const LOADS = ["equal", "unequal"] as const;
export type Load = (typeof LOADS)[number];
/** The last step of each view, which is where it is drawn unless told. */
export const LAST_OF: Readonly<Record<BlotView, number>> = {
  steps: 7,
  lanes: 2,
  limits: 2,
};

export interface BlotBuild {
  readonly shows: BlotView;
  readonly step: number;
  readonly load: Load;
  readonly outline?: string | undefined;
}

// ----- Size, and how far it runs --------------------------------------------------------------------------------

/** The sizes, in kilodaltons, that would be at the top of the run and at its foot. */
const [SLOWEST, FASTEST] = [120, 12];
/** How far a protein of a size runs, 0 the top and 1 the foot: even steps for even ratios of size. */
export const runOf = (kDa: number): number =>
  libm.log(SLOWEST / kDa) / libm.log(SLOWEST / FASTEST);
/** The size that runs so far: the same rule, read back. */
export const sizeAt = (run: number): number =>
  SLOWEST * libm.pow(FASTEST / SLOWEST, run);

const START = 2.0;
const RUN = 4.3;
/** Where so long a run ends, in every view. */
export const yOf = (run: number): number => START - RUN * run;
/** The top and foot of a gel, a membrane and a picture. */
const [HEAD, FOOT] = [2.38, -2.5];

export interface Protein {
  readonly id: string;
  readonly kDa: number;
  readonly color: string;
  /** The charges it has of its own, folded. */
  readonly own: readonly (1 | -1)[];
}
/** What a turn of a chain is drawn for, and so what one minus of its coat is. */
export const TURN = 14;
export const TARGET = 28;
/** Actin, the loading control, is about this size. */
export const CONTROL = 42;
export const PROTEINS: readonly Protein[] = [
  { id: "p84", kDa: 84, color: "#8390b0", own: [1, -1, 1] },
  { id: "p56", kDa: 56, color: "#a98fb5", own: [-1, -1] },
  { id: "p42", kDa: CONTROL, color: "#b99a72", own: [1, 1] },
  { id: "target", kDa: TARGET, color: "#1f9e8a", own: [1, -1] },
  { id: "p14", kDa: 14, color: "#b0838a", own: [1] },
];
export const LADDER = [100, 70, 50, 35, 25, 15] as const;

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  gel: "#cfe0ea",
  mesh: "#a9c4d4",
  sheet: "#efe7d6",
  sheetEdge: "#c9b993",
  picture: "#f6f4ef",
  frame: "#b9b4a8",
  dyed: "#5b86b8",
  band: "#2b2b33",
  coat: "#f0d98a",
  minus: "#3b4a8f",
  plus: "#b8433f",
  cover: "#d3b98c",
  tube: "#a9b4bf",
  liquid: "#dfe9ee",
  first: RESPONSE.antibodies,
  second: "#7d63b8",
  enzyme: "#c8547f",
  glow: "#e6a817",
} as const;
const BEHIND = { container: false } as const;
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of small print, one under another. */
const small = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
): Element[] =>
  says.map((s, i) =>
    word(
      `${key}${i}`,
      s,
      [at[0], at[1] - i * size * 1.42],
      size,
      align,
      HUE.said,
    ),
  );
const NOTES: Vec = [-7.45, -2.93];
const between = (p: Vec, q: Vec, t: number, rise = 0): Vec => [
  lerp(p[0], q[0], t),
  lerp(p[1], q[1], t) + rise * 4 * t * (1 - t),
];

// ----- A band, and a strip of them --------------------------------------------------------------------------------

/** A band's outline for an amount of 1: wide, with soft ends. */
const BAND: readonly Vec[] = Array.from({ length: 28 }, (_, i): Vec => {
  const a = (i / 28) * TAU;
  const [c, s] = [libm.cos(a), libm.sin(a)];
  return [
    Math.sign(c) * Math.sqrt(Math.abs(c)),
    Math.sign(s) * Math.sqrt(Math.abs(s)),
  ];
});
const HALF_BAND = 0.37;
const THICK = 0.042;
/** A band: its area is in proportion to how much is in it. */
const band = ([x, y]: Vec, amount: number): Vec[] =>
  BAND.map(([u, v]) => [x + u * HALF_BAND, y + v * THICK * amount]);

const LADDER_AMOUNT = 0.85;
/** A strip seen face on: its frame, the ladder's bands and their sizes. */
function strip(
  key: string,
  x: readonly [number, number],
  ladderX: number,
  fill: string,
  run = 1,
): Element[] {
  return part(key, [
    facets([box(x[0], FOOT, x[1], HEAD)], fill, { key: "ground", ...BEHIND }),
    lines([[...box(x[0], FOOT, x[1], HEAD), [x[0], FOOT]]], 0.03, {
      key: "frame",
      stroke: HUE.frame,
    }),
    ...(run > 0
      ? [
          facets(
            LADDER.map((k) =>
              band([ladderX, yOf(runOf(k) * run)], LADDER_AMOUNT),
            ),
            HUE.dyed,
            { key: "ladder" },
          ),
        ]
      : []),
  ]);
}
const sizes = (x: number): Element[] =>
  part("sizes", [
    word("unit", "kDa", [x, HEAD - 0.2], 0.24, "right", HUE.said),
    ...LADDER.map((k) =>
      word(
        `size${k}`,
        `${k}`,
        [x, yOf(runOf(k)) - 0.075],
        0.24,
        "right",
        HUE.said,
      ),
    ),
  ]);

// ----- One sample, all the way --------------------------------------------------------------------------------------

/** The gel, cut through from the side: its two faces. */
export const GEL = { left: -2.55, right: -0.95 } as const;
const GEL_MID = (GEL.left + GEL.right) / 2;
const SHEET = 0.18;
const TUBE = { x: -5.95, half: 0.95, top: 2.3, foot: -2.05 } as const;
const ROW = [1.25, 0.45, -0.25, -0.9, -1.45] as const;
/** How long a chain is drawn, opened out. */
export const lengthOf = (kDa: number): number => kDa * 0.0145;
const WAVE = 0.1;

export interface Chain {
  readonly of: Protein;
  /** The middle of it. */
  readonly at: Vec;
  /** 0 folded, 1 opened out and coated. */
  readonly open: number;
}
export interface Steps {
  readonly chains: readonly Chain[];
  /** The sample gone from its tube. */
  readonly poured: number;
  /** How far along the run the ladder is, and so everything beside it. */
  readonly run: number;
  /** The charge that pulls: down the gel, then across it. */
  readonly down: number;
  readonly across: number;
  /** The membrane come to the gel, and the gel taken from it. */
  readonly laid: number;
  readonly crossed: number;
  readonly lifted: number;
  readonly covered: number;
  readonly first: number;
  readonly second: number;
  readonly light: number;
}
/** Everything in "steps", at a step of it. */
export function stepsAt(step: number): Steps {
  const open = eased(step, 0.1, 0.9);
  const poured = eased(step, 1.02, 1.38);
  const goes = (i: number) => eased(step, 1.02 + 0.045 * i, 1.2 + 0.045 * i);
  const run = eased(step, 1.38, 1.96);
  const crossed = eased(step, 2.5, 2.95);
  return {
    chains: PROTEINS.map((of, i): Chain => {
      const y = yOf(runOf(of.kDa) * run);
      const inGel = between([TUBE.x, ROW[i]!], [GEL_MID, y], goes(i), 0.65);
      const held: Vec = [GEL.left + lengthOf(of.kDa) / 2, y];
      return {
        of,
        open,
        at: crossed > 0 ? between(inGel, held, crossed) : inGel,
      };
    }),
    poured,
    run,
    down: eased(step, 1.35, 1.5) * (1 - eased(step, 2.02, 2.15)),
    across: eased(step, 2.4, 2.55) * (1 - eased(step, 3.02, 3.15)),
    laid: eased(step, 2.05, 2.4),
    crossed,
    lifted: eased(step, 3.05, 3.5),
    covered: eased(step, 3.5, 3.95),
    first: eased(step, 4.1, 4.9),
    second: eased(step, 5.1, 5.9),
    light: eased(step, 6.1, 6.7),
  };
}

/** The inside of the tube, from a height on one side round to the same on the other. */
const tubeWall = (top: number): Vec[] => [
  [TUBE.x - TUBE.half, top],
  ...Array.from({ length: 17 }, (_, i) =>
    spoke([TUBE.x, TUBE.foot + TUBE.half], TUBE.half, (TAU / 2) * (1 + i / 16)),
  ),
  [TUBE.x + TUBE.half, top],
];

const TURNS = (p: Protein): number => p.kDa / TURN;
/** A chain's line: a loose ball when folded, a wave when opened out. */
function chainLine(c: Chain): Vec[] {
  const turns = TURNS(c.of);
  const n = 6 * turns;
  const long = lengthOf(c.of.kDa);
  const r = ballOf(c.of) * 0.8;
  return Array.from({ length: n + 1 }, (_, i): Vec => {
    const s = i / n;
    const ball = spoke(
      [0, 0],
      r * Math.sqrt((i + 0.5) / (n + 1)),
      i * 2.399963,
    );
    const wave: Vec = [(s - 0.5) * long, WAVE * libm.sin(TAU * turns * s)];
    return [
      c.at[0] + lerp(ball[0], wave[0], c.open),
      c.at[1] + lerp(ball[1], wave[1], c.open),
    ];
  });
}
const ballOf = (p: Protein): number => 0.3 * libm.cbrt(p.kDa / 84);
/** The minuses of a chain's coat: one to a turn, over its crest. */
export const minusesOf = (c: Chain): Vec[] =>
  Array.from({ length: TURNS(c.of) }, (_, i): Vec => [
    c.at[0] + ((i + 0.25) / TURNS(c.of) - 0.5) * lengthOf(c.of.kDa),
    c.at[1] + WAVE + 0.1,
  ]);
const dash = ([x, y]: Vec, half: number): Vec[] => [
  [x - half, y],
  [x + half, y],
];
const plus = ([x, y]: Vec, half: number): Vec[][] => [
  [
    [x - half, y],
    [x + half, y],
  ],
  [
    [x, y - half],
    [x, y + half],
  ],
];

function chain(c: Chain, coat: number): Element[] {
  const line = chainLine(c);
  const r = ballOf(c.of);
  const folded = 1 - c.open;
  const own = c.of.own.map((sign, i): { sign: 1 | -1; at: Vec } => ({
    sign,
    at: spoke(c.at, r + 0.13, TAU * (0.12 + i / c.of.own.length)),
  }));
  return [
    ...(folded > 0.02
      ? [
          group({ key: "folded", opacity: folded }, [
            soft(
              [
                Array.from({ length: 9 }, (_, i) =>
                  spoke(c.at, r * (i % 2 === 0 ? 1.08 : 0.94), (i / 9) * TAU),
                ),
              ],
              c.of.color,
              { key: "clump", opacity: 0.35 },
            ),
            ...(own.some((o) => o.sign < 0)
              ? [
                  lines(
                    own.filter((o) => o.sign < 0).map((o) => dash(o.at, 0.055)),
                    0.035,
                    { key: "ownMinus", stroke: HUE.minus },
                  ),
                ]
              : []),
            ...(own.some((o) => o.sign > 0)
              ? [
                  lines(
                    own
                      .filter((o) => o.sign > 0)
                      .flatMap((o) => plus(o.at, 0.055)),
                    0.035,
                    { key: "ownPlus", stroke: HUE.plus },
                  ),
                ]
              : []),
          ]),
        ]
      : []),
    ...(coat * c.open > 0.02
      ? [
          group({ key: "coat", opacity: coat * c.open }, [
            strokes([line], HUE.coat, 0.2, { key: "layer" }),
            lines(
              minusesOf(c).map((m) => dash(m, 0.05)),
              0.035,
              { key: "minuses", stroke: HUE.minus },
            ),
          ]),
        ]
      : []),
    strokes([line], c.of.color, 0.075, { key: "chain" }),
  ];
}

/** An antibody with one tip at `tip`: an arm to the left of its hinge, one down or up, and its stem away. */
const ARM = 0.54;
const STEM = 0.6;
export interface Antibody {
  readonly hinge: Vec;
  readonly tips: readonly [Vec, Vec];
  readonly stem: Vec;
}
export function antibodyAt(tip: Vec, up: 1 | -1): Antibody {
  const hinge: Vec = [tip[0] + ARM, tip[1]];
  const k = STEM * Math.SQRT1_2;
  return {
    hinge,
    tips: [tip, [hinge[0], hinge[1] - up * ARM]],
    stem: [hinge[0] + k, hinge[1] + up * k],
  };
}
const antibody = (key: string, a: Antibody, color: string): Element =>
  lines(
    [
      [a.tips[0], a.hinge, a.stem],
      [a.hinge, a.tips[1]],
    ],
    0.13,
    { key, stroke: color },
  );
/** Where the end of a protein that lies on the membrane is. */
export const endOf = (kDa: number): Vec => [
  GEL.left + lengthOf(kDa),
  yOf(runOf(kDa)),
];
const FAR: Vec = [2.3, 1.1];
export function antibodiesAt(s: Steps): {
  readonly first: Antibody;
  readonly second: Antibody;
  readonly enzyme: Vec;
} {
  const held = endOf(TARGET);
  const off = (by: number): Vec => [FAR[0] * (1 - by), FAR[1] * (1 - by)];
  const at = (p: Vec, by: number): Vec => [
    p[0] + off(by)[0],
    p[1] + off(by)[1],
  ];
  const first = antibodyAt(at(held, s.first), 1);
  const second = antibodyAt(at(antibodyAt(held, 1).stem, s.second), -1);
  return {
    first,
    second,
    enzyme: [second.stem[0] + 0.13, second.stem[1]],
  };
}
/** What covers the bare membrane: beads down its face, but for where a protein is. */
export const coverAt = (): Vec[] => {
  const taken = PROTEINS.map((p) => yOf(runOf(p.kDa)));
  return Array.from({ length: 31 }, (_, i): Vec => [
    GEL.left + 0.07,
    HEAD - 0.1 - i * 0.156,
  ]).filter(([, y]) => taken.every((t) => Math.abs(t - y) > 0.18));
};

/** The picture, or the strip it will be of, seen face on. */
export const FACE = {
  left: 3.3,
  right: 6.05,
  ladder: 3.95,
  lane: 5.3,
} as const;
/** What each step after the first is called, for the list of them. */
export const STEP_NAMES = [
  "Coat with charge",
  "Separate by size",
  "Move to a membrane",
  "Block what is bare",
  "Add an antibody",
  "Add a second one",
  "Make light",
] as const;
export const BLOT_STEPS = [
  "A sample holds thousands of different proteins. One of them is the one to find.",
  "A detergent opens them out and coats them with minus charge: the longer, the more of it.",
  "A current pulls them down through a gel. The small ones slip through more easily, and get farther.",
  "A membrane is laid on the gel, and a current pulls each protein straight across onto it.",
  "Next comes blocking: a protein that plays no part covers the membrane wherever it was bare.",
  "An antibody that fits the one protein is washed over the membrane. It stays only there.",
  "A second antibody fits the first one, and brings an enzyme with it.",
  "The enzyme makes light: one band, where the one protein is. The ladder beside it tells its size.",
] as const;

const sign = (key: string, at: Vec, positive: boolean): Element[] => [
  dots([[...at, 0.2]], positive ? HUE.plus : HUE.minus, { key: `${key}Dot` }),
  lines(positive ? plus(at, 0.1) : [dash(at, 0.1)], 0.045, {
    key: `${key}Sign`,
    stroke: "#ffffff",
  }),
];
/** An arrow, of one line and its head. */
const arrow = (key: string, from: Vec, to: Vec): Element => {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const d = Math.hypot(dx, dy);
  const [u, v] = [(dx / d) * 0.16, (dy / d) * 0.16];
  return lines(
    [
      [from, to],
      [
        [to[0] - u - v * 0.7, to[1] - v + u * 0.7],
        to,
        [to[0] - u + v * 0.7, to[1] - v - u * 0.7],
      ],
    ],
    0.045,
    { key, stroke: HUE.said },
  );
};

function steps(b: BlotBuild): Element[] {
  const s = stepsAt(b.step);
  const now = Math.round(b.step);
  const y = yOf(runOf(TARGET));
  const anti = antibodiesAt(s);
  const gelHere = 1 - s.lifted;
  const gelX = 0.5 * s.lifted;
  const sheetX = -0.9 * (1 - s.laid);
  const target = s.chains.find((c) => c.of.id === "target")!;
  const atRest = Math.abs(b.step - now) < 0.02;
  const face =
    b.step < 2.5
      ? "The gel, face on"
      : b.step < 6.5
        ? "The membrane, face on"
        : "The picture";
  return [
    ...part(
      "tube",
      [
        ...part(
          "liquid",
          [facets([tubeWall(1.72)], HUE.liquid, { key: "fill", ...BEHIND })],
          1 - s.poured,
        ),
        lines([tubeWall(TUBE.top)], 0.06, { key: "glass", stroke: HUE.tube }),
      ],
      1 - s.poured,
    ),
    ...(s.poured < 0.5
      ? [word("tubeSaid", "The sample", [TUBE.x, 2.72], 0.3)]
      : [
          word("listSaid", "The steps", [-7.45, 2.72], 0.3, "left"),
          ...part(
            "list",
            STEP_NAMES.map((name, i) =>
              group({ key: `at${i + 1}`, opacity: i + 1 === now ? 1 : 0.7 }, [
                word(
                  "name",
                  `${i + 1}  ${name}`,
                  [-7.45, 2.05 - i * 0.43],
                  i + 1 === now ? 0.32 : 0.27,
                  "left",
                ),
              ]),
            ),
            s.poured,
          ),
        ]),
    word(
      "sideSaid",
      now < 3
        ? "The gel, from the side"
        : now === 3
          ? "Gel and membrane, from the side"
          : "The membrane, from the side",
      [GEL_MID, 2.72],
      0.3,
    ),
    word("faceSaid", face, [(FACE.left + FACE.right) / 2, 2.72], 0.3),
    ...part(
      "slab",
      [
        facets(
          [
            [
              [GEL.left + gelX, FOOT],
              [GEL.right + gelX, FOOT],
              [GEL.right + gelX, HEAD],
              [GEL.right - 0.12 + gelX, HEAD],
              [GEL.right - 0.12 + gelX, START + 0.12],
              [GEL.left + 0.12 + gelX, START + 0.12],
              [GEL.left + 0.12 + gelX, HEAD],
              [GEL.left + gelX, HEAD],
            ],
          ],
          HUE.gel,
          { key: "ground", ...BEHIND },
        ),
        lines(
          Array.from({ length: 17 }, (_, i): Vec[] => {
            const at = START - 0.02 - i * 0.27;
            return Array.from({ length: 9 }, (__, j): Vec => [
              GEL.left + gelX + (j / 8) * (GEL.right - GEL.left),
              at + ((i + j) % 2 === 0 ? 0.075 : -0.075),
            ]);
          }),
          0.018,
          { key: "mesh", stroke: HUE.mesh },
        ),
      ],
      gelHere,
    ),
    ...part(
      "sheet",
      [
        facets(
          [box(GEL.left - SHEET + sheetX, FOOT, GEL.left + sheetX, HEAD)],
          HUE.sheet,
          { key: "ground", ...BEHIND },
        ),
        lines(
          [
            [
              [GEL.left - SHEET + sheetX, FOOT],
              [GEL.left - SHEET + sheetX, HEAD],
            ],
          ],
          0.045,
          { key: "back", stroke: HUE.sheetEdge },
        ),
      ],
      s.laid,
    ),
    ...part(
      "cover",
      [
        dots(
          coverAt().map(([x, v]): [number, number, number] => [
            x + 0.6 * (1 - s.covered),
            v,
            0.07,
          ]),
          HUE.cover,
          { key: "beads" },
        ),
      ],
      s.covered,
    ),
    ...part(
      "others",
      s.chains
        .filter((c) => c !== target)
        .flatMap((c) => part(c.of.id, chain(c, 1 - s.lifted))),
    ),
    ...part("target", chain(target, 1 - s.lifted)),
    ...part(
      "down",
      [
        ...sign("from", [-0.55, 1.95], false),
        arrow("pull", [-0.55, 1.6], [-0.55, 0.75]),
        ...sign("to", [-0.55, 0.4], true),
      ],
      s.down,
    ),
    ...part(
      "across",
      [
        ...sign("from", [-0.55, 1.95], false),
        arrow("pull", [-0.95, 1.95], [-2.9, 1.95]),
        ...sign("to", [-3.25, 1.95], true),
      ],
      s.across,
    ),
    ...(atRest && now <= 4
      ? small(
          "targetSaid",
          ["the one", "looked for"],
          now <= 1
            ? [TUBE.x + TUBE.half + 0.15, target.at[1] + 0.13]
            : now <= 3
              ? [GEL.right + 0.15, y + 0.13]
              : [endOf(TARGET)[0] + 0.2, y + 0.13],
        )
      : []),
    ...part("first", [antibody("line", anti.first, HUE.first)], s.first),
    ...part(
      "second",
      [
        antibody("line", anti.second, HUE.second),
        dots([[...anti.enzyme, 0.19]], HUE.enzyme, { key: "enzyme" }),
      ],
      s.second,
    ),
    ...(atRest && now >= 5
      ? [
          word(
            "firstSaid",
            "first antibody",
            [anti.first.tips[1][0] - 0.3, y - 0.8],
            0.25,
            "left",
            HUE.said,
          ),
        ]
      : []),
    ...(atRest && now >= 6
      ? [
          word(
            "secondSaid",
            "second antibody",
            [anti.second.tips[1][0] - 0.3, anti.second.tips[1][1] + 0.24],
            0.25,
            "left",
            HUE.said,
          ),
          word(
            "enzymeSaid",
            "enzyme",
            [anti.enzyme[0] - 0.45, anti.enzyme[1] - 0.42],
            0.25,
            "center",
            HUE.said,
          ),
        ]
      : []),
    ...part(
      "glow",
      [
        lines(
          [-0.5, -0.25, 0, 0.25, 0.5].map((a): Vec[] => [
            spoke(anti.enzyme, 0.32, a),
            spoke(anti.enzyme, 0.32 + 0.6 * s.light, a),
          ]),
          0.06,
          { key: "rays", stroke: HUE.glow },
        ),
      ],
      s.light,
    ),
    ...strip(
      "face",
      [FACE.left, FACE.right],
      FACE.ladder,
      b.step < 2.5 ? HUE.gel : b.step < 6.5 ? HUE.sheet : HUE.picture,
      s.run,
    ),
    word("ladderSaid", "ladder", [FACE.ladder, 2.08], 0.24, "center", INK),
    word("laneSaid", "sample", [FACE.lane, 2.08], 0.24, "center", INK),
    ...(s.run > 0.98 ? sizes(FACE.left - 0.12) : []),
    ...(s.run > 0.98 && b.step < 6.5
      ? ["can't be", "seen yet"].map((t, i) =>
          word(
            `unseen${i}`,
            t,
            [FACE.lane, 0.1 - i * 0.33],
            0.23,
            "center",
            INK,
          ),
        )
      : []),
    ...(atRest && now >= 3
      ? small(
          "sheetSaid",
          now === 4 ? ["other protein, on", "the membrane"] : ["the membrane"],
          [GEL.left - SHEET - 0.15, now === 4 ? -1.2 : -1.35],
          "right",
        )
      : []),
    ...part(
      "result",
      [facets([band([FACE.lane, y], 1.6)], HUE.band, { key: "band" })],
      s.light,
    ),
    ...part(
      "reading",
      [
        lines(
          Array.from({ length: 17 }, (_, i): Vec[] => [
            [1.15 + i * 0.2, y],
            [1.25 + i * 0.2, y],
          ]).filter(
            ([from]) =>
              from![0] < FACE.left - 0.75 || from![0] > FACE.left + 0.1,
          ),
          0.025,
          { key: "level", stroke: HUE.said },
        ),
        word("about", "about", [FACE.right + 0.12, y + 0.18], 0.26, "left"),
        word(
          "size",
          `${Math.round(sizeAt(runOf(TARGET)))} kDa`,
          [FACE.right + 0.12, y - 0.18],
          0.32,
          "left",
        ),
      ],
      s.light,
    ),
    ...small(
      "note",
      [
        "Five proteins stand for the thousands in a sample. Their sizes are examples, and nothing is to scale.",
        "The ladder is proteins of known sizes, in kilodaltons (kDa), run beside the sample.",
      ],
      NOTES,
    ),
    ...titles(
      "How a Western blot finds one protein among thousands",
      BLOT_STEPS[now]!,
    ),
  ];
}

// ----- Several samples ------------------------------------------------------------------------------------------------

/** The four samples: how much of the protein is in the same amount of each. */
export const SAMPLES = [
  { id: "A", has: 1 },
  { id: "B", has: 2 },
  { id: "C", has: 4 },
  { id: "D", has: 1 },
] as const;
/** How much of each sample was put in its lane. */
export const LOADED: Readonly<Record<Load, readonly number[]>> = {
  equal: [1, 1, 1, 1],
  unequal: [1, 1, 0.5, 2],
};
export interface Lane {
  readonly id: string;
  readonly target: number;
  readonly control: number;
  /** What it seems to have beside A: by its band alone, and by the band over the control. */
  readonly alone: number;
  readonly divided: number;
}
export function lanesOf(load: Load): Lane[] {
  const all = SAMPLES.map((s, i) => ({
    id: s.id,
    target: s.has * LOADED[load][i]!,
    control: LOADED[load][i]!,
  }));
  const a = all[0]!;
  return all.map((l) => ({
    ...l,
    alone: l.target / a.target,
    divided: l.target / l.control / (a.target / a.control),
  }));
}
const LANE_X = [-4.85, -3.9, -2.95, -2.0] as const;
const LANES = { left: -6.55, right: -1.4, ladder: -5.95 } as const;
const CHART = { left: 2.75, foot: -1.75, step: 1.2, tall: 0.78 } as const;
export const LANE_STEPS: Readonly<Record<Load, readonly string[]>> = {
  equal: [
    "Next to A's band, B's is twice as strong and C's four times. D's is the same as A's.",
    "The control is even across the lanes, so the same amount of each sample was loaded.",
    "So the difference isn't from the loading. Dividing each band by its control changes nothing.",
  ],
  unequal: [
    "B, C and D look alike, each twice as strong as A. But was as much of each sample loaded?",
    "The control isn't even: C was loaded with half as much sample as A, and D with twice as much.",
    "Divided by its control, C has four times as much as A, and D has no more than A.",
  ],
};
const times = (n: number): string => `×${n}`;

function lanes(b: BlotBuild): Element[] {
  const now = Math.round(b.step);
  const all = lanesOf(b.load);
  const control = eased(b.step, 0.1, 0.8);
  const divided = eased(b.step, 1.1, 1.9);
  const [ty, cy] = [yOf(runOf(TARGET)), yOf(runOf(CONTROL))];
  return [
    word("blotSaid", "The blot", [(LANES.left + LANES.right) / 2, 2.72], 0.3),
    ...strip("face", [LANES.left, LANES.right], LANES.ladder, HUE.picture),
    ...sizes(LANES.left - 0.12),
    word("ladderSaid", "ladder", [LANES.ladder, 2.08], 0.24, "center", INK),
    ...all.map((l, i) =>
      word(`lane${l.id}`, l.id, [LANE_X[i]!, 2.08], 0.28, "center", INK),
    ),
    ...part(
      "result",
      all.map((l, i) =>
        facets([band([LANE_X[i]!, ty], l.target)], HUE.band, {
          key: `band${l.id}`,
        }),
      ),
    ),
    ...part(
      "control",
      all.map((l, i) =>
        facets([band([LANE_X[i]!, cy], l.control)], HUE.band, {
          key: `band${l.id}`,
        }),
      ),
      control,
    ),
    ...small(
      "targetSaid",
      ["the protein looked for"],
      [LANES.right + 0.15, ty - 0.07],
    ),
    ...(control > 0.5
      ? small(
          "controlSaid",
          ["the loading control: actin"],
          [LANES.right + 0.15, cy - 0.07],
        )
      : []),
    word(
      "chartSaid",
      now < 2 ? "Reading the band alone" : "The band ÷ its control",
      [CHART.left + 1.5 * CHART.step, 2.72],
      0.3,
    ),
    ...part("chart", [
      facets(
        all.map((l, i) => {
          const x = CHART.left + i * CHART.step;
          return box(
            x - 0.34,
            CHART.foot,
            x + 0.34,
            CHART.foot + CHART.tall * lerp(l.alone, l.divided, divided),
          );
        }),
        PROTEINS[3]!.color,
        { key: "bars" },
      ),
      lines(
        [
          [
            [CHART.left - 0.55, CHART.foot],
            [CHART.left + 3 * CHART.step + 0.55, CHART.foot],
          ],
        ],
        0.035,
        { key: "floor" },
      ),
      ...all.flatMap((l, i) => {
        const x = CHART.left + i * CHART.step;
        const v = lerp(l.alone, l.divided, divided);
        return [
          word(`name${l.id}`, l.id, [x, CHART.foot - 0.27], 0.28),
          ...(Math.abs(b.step - now) < 0.02
            ? [
                word(
                  `value${l.id}`,
                  times(v),
                  [x, CHART.foot + CHART.tall * v + 0.24],
                  0.28,
                ),
              ]
            : []),
        ];
      }),
    ]),
    word(
      "chartNote",
      "how much of it, next to A",
      [CHART.left + 1.5 * CHART.step, CHART.foot - 0.62],
      0.25,
      "center",
      HUE.said,
    ),
    ...small(
      "note",
      [
        "The control is a protein expected to be the same in every sample. If it isn't, it misleads too.",
        "An example: a band's area here is its amount. Real bands stop growing once there is too much.",
      ],
      NOTES,
    ),
    ...titles(
      "Comparing samples: is there more of it, or was more loaded?",
      LANE_STEPS[b.load][now]!,
    ),
  ];
}

// ----- What a band can't tell -------------------------------------------------------------------------------------------

/** Two blots, each with its antibody: what it holds, and what is in cells that can't make the protein. */
export const BLOTS = [
  { id: "right", name: "Antibody 1", x: -6.55, holds: "target" },
  { id: "wrong", name: "Antibody 2", x: 0.95, holds: "other" },
] as const;
const WIDE = 3.35;
const AT = { ladder: 0.55, with: 1.62, without: 2.72 } as const;
/** Whether a blot has a band in each lane. */
export const bandsOf = (
  holds: "target" | "other",
): { with: boolean; without: boolean } => ({
  with: true,
  without: holds === "other",
});
export const LIMIT_STEPS = [
  "Two blots of the same cells, made with two antibodies. Each has one band, at the size expected.",
  "The check: cells without the protein. The band should be gone there. In one blot it isn't.",
  "That antibody had held another protein of the same size. A band says only that something was held.",
] as const;
const OTHER = "#b0838a";

function limits(b: BlotBuild): Element[] {
  const now = Math.round(b.step);
  const checked = eased(b.step, 0.1, 0.9);
  const told = eased(b.step, 1.1, 1.9);
  const y = yOf(runOf(TARGET));
  const p = PROTEINS[3]!;
  return [
    ...sizes(BLOTS[0].x - 0.12),
    ...BLOTS.flatMap((blot): Element[] => {
      const { x } = blot;
      const has = bandsOf(blot.holds);
      const side = x + WIDE + 0.35;
      const of: Protein = {
        ...p,
        color: blot.holds === "target" ? p.color : OTHER,
      };
      const at: Chain = {
        of,
        open: 1,
        at: [side + 0.1 + lengthOf(TARGET) / 2, y],
      };
      const held = antibodyAt([side + 0.1 + lengthOf(TARGET), y], 1);
      return [
        word(`${blot.id}Said`, blot.name, [x + WIDE / 2, 2.72], 0.3),
        ...part(blot.id, [
          ...strip("face", [x, x + WIDE], x + AT.ladder, HUE.picture),
          word(
            "ladderSaid",
            "ladder",
            [x + AT.ladder, 2.08],
            0.22,
            "center",
            INK,
          ),
          word("withSaid", "with it", [x + AT.with, 2.08], 0.22, "center", INK),
          facets([band([x + AT.with, y], 1.6)], HUE.band, { key: "band" }),
          ...part(
            "check",
            [
              word(
                "said",
                "without it",
                [x + AT.without, 2.08],
                0.22,
                "center",
                INK,
              ),
              ...(has.without
                ? [
                    facets([band([x + AT.without, y], 1.6)], HUE.band, {
                      key: "band",
                    }),
                  ]
                : []),
            ],
            checked,
          ),
        ]),
        ...part(
          `${blot.id}Held`,
          [
            facets(
              [box(side - 0.08, y - 0.75, side + 0.1, y + 1.0)],
              HUE.sheet,
              {
                key: "ground",
                ...BEHIND,
              },
            ),
            strokes([chainLine(at)], of.color, 0.075, { key: "chain" }),
            antibody("line", held, HUE.first),
          ],
          told,
        ),
        ...(told > 0.5
          ? small(
              `${blot.id}Why`,
              blot.holds === "target"
                ? ["It held the protein", "looked for: no protein,", "no band."]
                : [
                    "It held another one of",
                    "the same size, which is",
                    "in both kinds of cell.",
                  ],
              [side - 0.08, y - 1.05],
            )
          : []),
      ];
    }),
    ...small(
      "note",
      [
        "How much is relative: a band can be stronger than the one beside it, but it doesn't count molecules.",
        "The size is about right, not exact: some proteins run as if they were bigger or smaller than they are.",
      ],
      NOTES,
    ),
    ...titles(
      "What a band can't tell you: that it's the right protein",
      LIMIT_STEPS[now]!,
    ),
  ];
}

// ----- The drawing ------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<BlotView, (b: BlotBuild) => Element[]>> = {
  steps,
  lanes,
  limits,
};
export const drawBlot = (b: BlotBuild): Element[] => [
  group(
    { key: "westernBlot", trueColor: true, scaleWidth: true },
    lined(
      VIEW[b.shows](b),
      b.outline,
      ["tube", "slab", "face", "right", "wrong"],
      ["ladder", "band", "clump"],
    ),
  ),
];
export const BLOT_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function blotAnchors(b: BlotBuild): Record<string, Vec> {
  const y = yOf(runOf(TARGET));
  if (b.shows === "lanes") {
    return {
      face: [LANES.ladder, 1.3],
      result: [LANE_X[1], y],
      ...(b.step > 0.25 ? { control: [LANE_X[1], yOf(runOf(CONTROL))] } : {}),
      sizes: [LANES.left - 0.3, yOf(runOf(50))],
      chart: [CHART.left, CHART.foot + 0.3],
    };
  }
  if (b.shows === "limits") {
    return {
      right: [BLOTS[0].x + AT.with, y],
      wrong: [BLOTS[1].x + AT.with, y],
      sizes: [BLOTS[0].x - 0.3, yOf(runOf(50))],
      ...(b.step > 1.3
        ? {
            rightHeld: [BLOTS[0].x + WIDE + 1.1, y],
            wrongHeld: [BLOTS[1].x + WIDE + 1.1, y],
          }
        : {}),
    };
  }
  const s = stepsAt(b.step);
  const anti = antibodiesAt(s);
  // A part has a place only while it is there.
  const there = (seen: number, part: string, at: Vec): Record<string, Vec> =>
    seen > 0.05 ? { [part]: at } : {};
  return {
    ...there(1 - s.poured, "tube", [TUBE.x, TUBE.foot]),
    ...there(1 - s.lifted, "slab", [GEL_MID + 0.5 * s.lifted, 1.7]),
    ...there(s.laid, "sheet", [GEL.left - SHEET / 2 - 0.9 * (1 - s.laid), 1.2]),
    ...there(s.covered, "cover", [
      coverAt()[4]![0] + 0.6 * (1 - s.covered),
      coverAt()[4]![1],
    ]),
    target: s.chains[3]!.at,
    others: s.chains[0]!.at,
    ...there(s.first, "first", anti.first.hinge),
    ...there(s.second, "second", anti.second.hinge),
    ...there(s.light, "glow", [anti.enzyme[0] + 0.32, anti.enzyme[1]]),
    face: [FACE.lane, 1.2],
    ...(s.run > 0.98 ? { sizes: [FACE.left - 0.3, yOf(runOf(50))] } : {}),
    ...there(s.light, "result", [FACE.lane, y]),
    ...there(s.light, "reading", [FACE.right + 0.5, y - 0.18]),
  };
}

const IN = (shows: string): string => `is drawn with "shows": "${shows}"`;
const FROM = (step: number, to?: number): string =>
  `is drawn in "steps" ${to === undefined ? `from step ${step}` : `from step ${step} to ${to}`}`;
const DRAWN: Readonly<Record<string, string>> = {
  tube: FROM(0, 1),
  slab: FROM(0, 3),
  sheet: FROM(3),
  cover: FROM(4),
  target: IN("steps"),
  others: IN("steps"),
  first: FROM(5),
  second: FROM(6),
  glow: FROM(7),
  reading: FROM(7),
  face: `${IN("steps")} or "lanes"`,
  result: `is drawn in "steps" at step 7, and in "lanes"`,
  sizes: FROM(2),
  control: `is drawn in "lanes" from step 1`,
  chart: IN("lanes"),
  right: IN("limits"),
  wrong: IN("limits"),
  rightHeld: `is drawn in "limits" at step 2`,
  wrongHeld: `is drawn in "limits" at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "steps" one sample all the way to its band; "lanes" four samples compared, with a loading control; "limits" what a band can't tell. */
  shows: z.enum(BLOT_VIEWS).default("steps"),
  /** "steps": 0 the sample, 1 coated, 2 run through the gel, 3 on the membrane, 4 the rest covered, 5 the first antibody, 6 the second, 7 the band. "lanes": 0 the bands alone, 1 the control, 2 divided by it. "limits": 0 a band on each of two blots, 1 the check, 2 what each antibody held. The last unless given. */
  step: z.number().optional(),
  /** "lanes": whether as much of each sample was loaded. */
  load: z.enum(LOADS).default("equal"),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): BlotBuild {
  const last = LAST_OF[p.shows];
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
    load: p.load,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const WesternBlot = component({
  describe:
    "A Western blot (immunoblot): SDS-PAGE, the blotting, the two antibodies and the band; lanes compared with a loading control; and what a band can't tell.",
  props,
  presets: "asset",
  render: (p: Props) => drawBlot(buildOf(p)),
  anchors: (p: Props) => blotAnchors(buildOf(p)),
  bounds: () => BLOT_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawBlot(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
