/**
 * What an autoimmune disease is (notebooks/assets.md, "Autoimmune
 * disease"): an attack that ends when a germ is gone beside one whose
 * target is always there; how T cells are tested in the thymus and what
 * slips through; what holds those back; what is attacked in five
 * diseases; why one person and not another; how common it is; and what
 * treatments do.
 *
 * A T cell's nucleus says what it fits: green a germ, or nothing here;
 * orange the body's own; blue one that holds others back. Cells are
 * counted (`ATTACK`, `TESTED`), and dots and bars are as many, or as
 * long, as the numbers beside them (`TWINS`, `CELIAC`, `COMMON`).
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { FORK, ROUNDED } from "./killer-draw.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const AUTOIMMUNE_VIEWS = [
  "attack",
  "sorting",
  "checks",
  "places",
  "why",
  "common",
  "treatment",
] as const;
export type AutoimmuneView = (typeof AUTOIMMUNE_VIEWS)[number];
export const LAST: Readonly<Record<AutoimmuneView, number>> = {
  attack: 3,
  sorting: 3,
  checks: 3,
  places: 4,
  why: 3,
  common: 2,
  treatment: 3,
};
export interface AutoimmuneBuild {
  readonly shows: AutoimmuneView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  tCell: "#9fd0b4",
  tNucleus: "#2f7a57",
  /** A T cell that fits the body's own. */
  turned: "#d97a06",
  /** A regulatory T cell. */
  holds: "#2f7a9c",
  resting: "#c3ccc9",
  /** The body's cells, and the pieces of them that are shown. */
  cell: "#f0cfa6",
  cellNucleus: "#b98a55",
  piece: "#a8763a",
  germ: "#7a5aa6",
  damage: "#b3363f",
  tissue: "#f6e6dc",
  blood: "#f3c9c4",
  thymus: "#eef0e2",
  body: "#ecd2c1",
  organ: "#c98a7a",
  bone: "#f4ecd8",
  bar: "#7b8490",
  fraternal: "#b9c0c8",
  track: "#d3d8de",
  carries: "#e2ab62",
  given: "#b0518f",
  gluten: "#8f7d12",
} as const;
const BEHIND = { container: false } as const;

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, align, fill),
  );
/** A heading with lines under it. */
const passage = (
  key: string,
  head: string,
  says: readonly string[],
  [x, y]: Vec,
  plain = 1,
): Element[] =>
  part(
    key,
    [
      word("head", head, [x, y], 0.29, "left"),
      ...small("says", says, [x, y - 0.38]),
    ],
    plain,
  );
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** How far a step has got, 0 to 1. */
const into = (step: number, n: number, a = 0.1, b = 0.9): number =>
  eased(step - n + 1, a, b);
const between = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];
const round = (c: Vec, rx: number, ry = rx): Vec[] =>
  Array.from({ length: 40 }, (_, i) => [
    c[0] + rx * libm.cos((i * TAU) / 40),
    c[1] + ry * libm.sin((i * TAU) / 40),
  ]);
const placed = (pts: readonly Vec[], [x, y]: Vec, k: number): Vec[] =>
  pts.map(([a, b]) => [x + a * k, y + b * k]);

// ----- Cells ------------------------------------------------------------------------------------------------------

type Fits = "germ" | "own" | "holds";
const NUCLEUS: Readonly<Record<Fits, string>> = {
  germ: HUE.tNucleus,
  own: HUE.turned,
  holds: HUE.holds,
};
/** A T cell. `awake` is how far it is roused: a resting one is gray. */
const tCell = (
  key: string,
  [x, y]: Vec,
  fits: Fits,
  { r = 0.17, awake = 1, plain = 1 } = {},
): Element[] =>
  part(
    key,
    [
      facets([round([x, y], r)], mix(HUE.resting, HUE.tCell, awake), {
        key: "body",
        ...BEHIND,
      }),
      facets([round([x, y], r * 0.64)], NUCLEUS[fits], {
        key: "nucleus",
        ...BEHIND,
      }),
    ],
    plain,
  );
/** A cell of the body. */
const ownCell = (
  key: string,
  [x, y]: Vec,
  r: number,
  plain = 1,
  more: readonly Element[] = [],
): Element[] =>
  part(
    key,
    [
      facets([round([x, y], r)], HUE.cell, { key: "body", ...BEHIND }),
      facets([round([x, y], r * 0.42)], HUE.cellNucleus, {
        key: "nucleus",
        ...BEHIND,
      }),
      ...more,
    ],
    plain,
  );
/** Where a cell was. */
const gone = (key: string, at: readonly Vec[], r: number, plain: number) =>
  part(
    key,
    [
      lines(
        at.map((c) => [...round(c, r), round(c, r)[0]!]),
        0.03,
        { key: "ring", stroke: HUE.damage, dash: [0.08, 0.09] },
      ),
    ],
    plain,
  );

// ----- The attack -------------------------------------------------------------------------------------------------

/** Ten cells of a tissue in each panel, left to right and the upper row first. */
const PLACE: readonly Vec[] = [1.9, 0.72].flatMap((y) =>
  [-2.6, -1.3, 0, 1.3, 2.6].map((x): Vec => [x, y]),
);
/** Between the rows, and between the cells of a row, where T cells come to lie. */
const SLOTS: readonly Vec[] = [
  [0.65, 1.31],
  [-0.65, 1.31],
  [1.95, 1.31],
  [-1.95, 1.31],
  [0, 1.31],
  [1.3, 1.31],
];
/**
 * An example's cells at each step: which hold a germ, which are gone,
 * and how many T cells are there. The germ's cells are made anew.
 */
export const ATTACK = {
  germ: {
    held: [2, 3, 7],
    gone: [[], [2], [2, 3, 7], []],
    tCells: [1, 6, 2, 1],
  },
  own: {
    held: [],
    gone: [[], [2], [2, 3, 7], [1, 2, 3, 4, 7, 8]],
    tCells: [1, 4, 6, 6],
  },
} as const;
export type Panel = keyof typeof ATTACK;
const MIDDLE: Readonly<Record<Panel, number>> = { germ: -4, own: 4 };
/** How far a cell is there, 0 to 1, at a step and between two. */
function whole(p: Panel, i: number, t: number): number {
  const at = (n: number): number =>
    (ATTACK[p].gone[n]! as readonly number[]).includes(i) ? 0 : 1;
  const n = Math.min(Math.floor(t), LAST.attack - 1);
  // At first the T cells have to come, and later they are there.
  const [from, to] = n > 0 && at(n + 1) < at(n) ? [0.05, 0.5] : [0.35, 0.95];
  return lerp(at(n), at(n + 1), eased(t - n, from, to));
}
/** How many T cells there are at any moment, through the counts at the steps. */
export function cellsAt(p: Panel, t: number): number {
  const all: readonly number[] = ATTACK[p].tCells;
  const n = Math.min(Math.floor(t), LAST.attack - 1);
  const slope = (k: number): number =>
    k === 0 || k === LAST.attack
      ? 0
      : ((all[k + 1]! - all[k]!) * (all[k]! - all[k - 1]!) <= 0 ? 0 : 1) *
        ((all[k + 1]! - all[k - 1]!) / 2);
  const u = t - n;
  return (
    all[n]! * (1 + 2 * u) * (1 - u) * (1 - u) +
    slope(n) * u * (1 - u) * (1 - u) +
    all[n + 1]! * u * u * (3 - 2 * u) +
    slope(n + 1) * u * u * (u - 1)
  );
}
const PANELS = {
  germ: {
    head: "Against a germ",
    says: [
      "A T cell finds cells that hold a germ, here a virus.",
      "They multiply, and kill the infected cells.",
      "The germ is gone, and the response dies down.",
      "The tissue mends, and a T cell that remembers stays.",
    ],
  },
  own: {
    head: "Against the body's own cells",
    says: [
      "A T cell fits healthy cells, here ones that make insulin.",
      "They multiply, and kill healthy cells.",
      "The target is still there, so the response goes on.",
      "It goes on and on, and what is lost begins to show.",
    ],
  },
} as const;
export const ATTACK_SAID = [
  "The immune system fights germs. In an autoimmune disease it attacks the body itself.",
  "Both attacks are made the same way. What differs is the target.",
  "A germ can be cleared away. The body's own parts are always there.",
  "So the attack goes on, and the harm adds up over months or years.",
] as const;
function attack({ step: t }: AutoimmuneBuild): Element[] {
  return [
    ...(["germ", "own"] as const).flatMap((p) => {
      const mx = MIDDLE[p];
      const { held, tCells } = ATTACK[p];
      const n = Math.min(Math.floor(t), LAST.attack - 1);
      const from = (a: Vec): Vec => [a[0] + mx, a[1]];
      const chart = { x0: mx - 1.55, x1: mx + 3.45, low: -1.8, tall: 1.15 };
      const upTo = Math.max(0.02, t / LAST.attack);
      return [
        group({ key: p }, [
          facets([box(mx - 3.45, 0.12, mx + 3.45, 2.5)], HUE.tissue, {
            key: "ground",
            ...BEHIND,
          }),
          ...gone(
            "lost",
            PLACE.filter((_, i) => whole(p, i, t) < 0.6).map(from),
            0.36,
            1,
          ),
          ...PLACE.flatMap((c, i) => {
            const at = from(c);
            const sick =
              (held as readonly number[]).includes(i) && t < 2.5 ? 1 : 0;
            return ownCell(`c${i}`, at, 0.4, whole(p, i, t), [
              ...(sick
                ? [
                    dots(
                      [
                        [-0.22, 0.12],
                        [0.2, 0.18],
                        [-0.1, -0.26],
                        [0.24, -0.12],
                      ].map(
                        ([dx, dy]) => [at[0] + dx!, at[1] + dy!, 0.06] as const,
                      ),
                      HUE.germ,
                      { key: "germs", ...BEHIND },
                    ),
                  ]
                : []),
            ]);
          }),
          group(
            { key: "tCells" },
            SLOTS.flatMap((s, i) => {
              const here = (k: number): number => (i < tCells[k]! ? 1 : 0);
              // They come before a cell is killed, and go once all are.
              const [start, end] =
                here(n + 1) < here(n) ? [0.5, 0.95] : [0.05, 0.6];
              const u = lerp(here(n), here(n + 1), eased(t - n, start, end));
              return tCell(
                `t${i}`,
                from(between(SLOTS[0]!, s, u)),
                p === "germ" ? "germ" : "own",
                { plain: u },
              );
            }),
          ),
        ]),
        word(`${p}Head`, PANELS[p].head, [mx - 3.45, 2.68], 0.29, "left"),
        word(
          `${p}Says`,
          PANELS[p].says[saidAt(t)]!,
          [mx - 3.45, -0.22],
          0.25,
          "left",
        ),
        group({ key: `${p}Course` }, [
          word("name", "T cells", [mx - 3.45, -1.1], 0.25, "left"),
          word("name2", "over time", [mx - 3.45, -1.44], 0.25, "left"),
          lines(
            [
              [
                [chart.x0, chart.low + chart.tall],
                [chart.x0, chart.low],
                [chart.x1, chart.low],
              ],
            ],
            0.03,
            { key: "axis", stroke: HUE.said },
          ),
          lines(
            [
              Array.from({ length: 61 }, (_, i): Vec => {
                const u = (i / 60) * upTo;
                return [
                  lerp(chart.x0, chart.x1, u),
                  chart.low + (chart.tall * cellsAt(p, u * LAST.attack)) / 6.6,
                ];
              }),
            ],
            0.06,
            { key: "line", stroke: p === "germ" ? HUE.tNucleus : HUE.turned },
          ),
        ]),
      ];
    }),
    ...small(
      "example",
      [
        "T cells: a green nucleus fits the germ, an orange one the body's own. These are examples, not counts from a study.",
        "In some of these diseases antibodies do the harm, or both do.",
      ],
      [-7.45, -2.2],
    ),
    ...part(
      "seen",
      small(
        "says",
        [
          "Seen in people: three with type 1 diabetes were given a new pancreas. Years later their T cells attacked its insulin-making",
          "cells too. That happens in a minority of those who are given one.",
        ],
        [-7.45, -2.94],
      ),
      comes(t, 3),
    ),
    ...titles("An attack on the body itself", ATTACK_SAID[saidAt(t)]!),
  ];
}

// ----- The sorting ------------------------------------------------------------------------------------------------

type Fate = "weak" | "kept" | "removed" | "holds" | "slips";
/** Young T cells of an example: where each is tested, and what becomes of it. */
export const TESTED: readonly { readonly at: Vec; readonly fate: Fate }[] = [
  ...[1.58, 0.58].flatMap((y) =>
    [-6.9, -5.95, -5.0, -4.05, -3.1].map((x) => ({
      at: [x, y] as Vec,
      fate: "weak" as const,
    })),
  ),
  ...[1.58, 0.58].flatMap((y) =>
    [-1.9, -0.95, 0, 0.95].map((x) => ({
      at: [x, y] as Vec,
      fate: "kept" as const,
    })),
  ),
  ...(
    [
      [3.2, 1.58, "removed"],
      [4.8, 1.58, "removed"],
      [6.4, 1.58, "holds"],
      [3.2, 0.58, "slips"],
      [4.8, 0.58, "removed"],
      [6.4, 0.58, "slips"],
    ] as const
  ).map(([x, y, fate]) => ({ at: [x, y] as Vec, fate })),
];
/** Where one that leaves is in the blood: under its place, the upper row's to the left. */
const inBlood = ([x, y]: Vec): Vec => [x + (y > 1 ? -0.24 : 0.24), -0.76];
/** How far a piece of the body's own is from the receptor that is tried on it. */
const OFF: Readonly<Record<Fate, number>> = {
  weak: 0.13,
  kept: 0.06,
  removed: -0.03,
  holds: -0.03,
  slips: -0.03,
};
export const SORTING_SAID = [
  "T cells grow up in the thymus. Each gets a receptor by chance, so some fit the body itself.",
  "There they are tried on pieces of the body's own. Those that can't grip at all die.",
  "Of those that grip hard, many are removed, and some become cells that hold others back.",
  "The test isn't perfect. In everyone, some that fit the body's own get out.",
] as const;
function sorting({ step: t }: AutoimmuneBuild): Element[] {
  const tried = into(t, 1, 0, 0.5);
  const dies = into(t, 1, 0.5, 1);
  const cut = into(t, 2);
  const out = into(t, 3);
  return [
    group({ key: "thymus" }, [
      facets([box(-7.45, 0.18, 7.45, 2.7)], HUE.thymus, {
        key: "ground",
        ...BEHIND,
      }),
    ]),
    group({ key: "blood" }, [
      facets([box(-7.45, -1.12, 7.45, -0.04)], HUE.blood, {
        key: "ground",
        ...BEHIND,
      }),
    ]),
    ...lineUp(t, tried, dies, cut, out),
    ...(
      [
        ["weak", "can't grip: dies", -5.0, 1],
        ["kept", "grips a little: kept", -0.47, 1],
        ["hard", "grips hard: removed, or holds others back", 4.75, 2],
      ] as const
    ).flatMap(([key, says, x, n]) =>
      part(
        `${key}Said`,
        [word("says", says, [x, 2.4], 0.25, "center", INK)],
        comes(t, n),
      ),
    ),
    word("inThymus", "In the thymus", [-7.45, 2.82], 0.25, "left"),
    word(
      "nuclei",
      "nucleus: orange fits the body's own, blue holds others back",
      [7.45, 2.82],
      0.25,
      "right",
    ),
    word("inBloodSaid", "in the blood", [-7.3, -0.66], 0.25, "left", INK),
    ...passage(
      "mice",
      "Seen in mice",
      [
        "More than 90 in 100 young T cells",
        "die because they can't grip. More are",
        "drawn as kept here than truly are.",
      ],
      [-7.45, -1.58],
      comes(t, 1),
    ),
    ...passage(
      "bCells",
      "B cells are sorted too",
      [
        "In people, 55 to 75 in 100 of the",
        "earliest ones make antibodies that",
        "fit the body's own. Most of those",
        "are gone by the time they mature.",
      ],
      [-2.2, -1.58],
      comes(t, 2),
    ),
    ...passage(
      "everyone",
      "Seen in healthy people",
      [
        "T cells that fit the body's own are in",
        "the blood about as often as ones that",
        "fit germs. Ones that fit a piece only",
        "men have were a third as common in",
        "men as in women: fewer, but not gone.",
      ],
      [2.75, -1.58],
      comes(t, 3),
    ),
    ...titles("How T cells are sorted", SORTING_SAID[saidAt(t)]!),
  ];
}
/** The young T cells, each with its receptor, and what it is tried on. */
function lineUp(
  t: number,
  tried: number,
  dies: number,
  cut: number,
  out: number,
): Element[] {
  const each = TESTED.map((c) => {
    const lost = c.fate === "weak" ? dies : c.fate === "removed" ? cut : 0;
    const now =
      c.fate === "weak" || c.fate === "removed"
        ? c.at
        : between(c.at, inBlood(c.at), out);
    return { ...c, now, stays: 1 - lost };
  });
  const R = 0.2;
  const top = ([x, y]: Vec): Vec => [x, y + R - 0.02];
  return [
    ...gone(
      "died",
      each.filter((c) => c.stays < 0.5).map((c) => c.at),
      R,
      1,
    ),
    group(
      { key: "young" },
      each.flatMap((c, i) => {
        const hard = c.fate !== "weak" && c.fate !== "kept";
        const fits: Fits = !hard
          ? "germ"
          : c.fate === "holds" && cut > 0.5
            ? "holds"
            : "own";
        const shown = tried * (1 - out);
        return part(
          `y${i}`,
          [
            strokes(
              FORK.map((l) => placed(l, top(c.now), 0.3)),
              HUE.tNucleus,
              0.045,
              { key: "receptor" },
            ),
            ...tCell("cell", c.now, fits, { r: R }),
            ...part(
              "own",
              [
                facets(
                  [
                    placed(
                      ROUNDED,
                      [
                        top(c.now)[0],
                        top(c.now)[1] + OFF[c.fate] + 0.12 * (1 - tried),
                      ],
                      0.36,
                    ),
                  ],
                  HUE.piece,
                  { key: "piece", ...BEHIND },
                ),
              ],
              shown,
            ),
          ],
          c.stays,
        );
      }),
    ),
  ];
}

// ----- The checks -------------------------------------------------------------------------------------------------

const CHECKS = [
  {
    key: "secondSignal",
    x: -7.45,
    head: "1. No alarm, no attack",
    says: [
      "To be roused, a T cell needs a second",
      "signal besides its target. Cells give it",
      "when a germ is around. Without it the",
      "T cell stands down.",
    ],
    fails: "When the alarm is on",
    how: [
      "An infection gives the second signal.",
      "This is one way a T cell that fits the",
      "body's own could be roused.",
    ],
  },
  {
    key: "brakes",
    x: -2.4,
    head: "2. Brakes on the T cell",
    says: [
      "T cells carry molecules that slow them,",
      "such as CTLA-4 and PD-1.",
    ],
    fails: "When a brake is off",
    how: [
      "One faulty copy of the CTLA-4 gene",
      "can lead to attacks on several organs.",
      "So can cancer medicines that take",
      "the brakes off.",
    ],
  },
  {
    key: "regulatory",
    x: 2.65,
    head: "3. Regulatory T cells",
    says: [
      "These T cells hold others back. Some are",
      "made in the thymus, from ones that grip",
      "the body's own hard.",
    ],
    fails: "When they don't work",
    how: [
      "Babies whose gene for them, FOXP3, is",
      "faulty are attacked in many organs from",
      "their first months. So are mice.",
    ],
  },
] as const;
export const CHECKS_SAID = [
  "The T cells that slipped through are held back, so most people never get such a disease.",
  "T cells also have brakes of their own.",
  "And there are T cells whose work is to hold others back.",
  "If a check fails, they can attack. The second and third failures have been seen in people.",
] as const;
function checks({ step: t }: AutoimmuneBuild): Element[] {
  const fails = into(t, 3);
  return CHECKS.flatMap((c, i): Element[] => {
    const plain = comes(t, i);
    const cell: Vec = [c.x + 3.35, 1.62];
    const from: Vec = [c.x + 1.55, 1.62];
    const at = between(from, [cell[0] - 0.62, 1.62], fails);
    const mark: Vec = [at[0], at[1] + 0.27];
    const more: Element[] =
      c.key === "secondSignal"
        ? part(
            "signal",
            [
              strokes(
                [0.16, 0.27].map((r) =>
                  Array.from({ length: 9 }, (_, k): Vec => {
                    const a = TAU * (0.33 + (k / 8) * 0.34);
                    return [
                      cell[0] - 0.5 + r * libm.cos(a),
                      cell[1] + 0.5 + r * libm.sin(a),
                    ];
                  }),
                ),
                HUE.damage,
                0.05,
                { key: "waves" },
              ),
              word(
                "says",
                "second signal",
                [cell[0] - 0.95, cell[1] + 0.42],
                0.25,
                "right",
                INK,
              ),
            ],
            fails,
          )
        : c.key === "brakes"
          ? part(
              "brake",
              [
                facets(
                  [
                    box(
                      mark[0] - 0.24,
                      mark[1] + 0.03,
                      mark[0] + 0.24,
                      mark[1] + 0.13,
                    ),
                  ],
                  HUE.damage,
                  { key: "bar", ...BEHIND },
                ),
                word(
                  "says",
                  "brake",
                  [mark[0], mark[1] + 0.24],
                  0.25,
                  "center",
                  INK,
                ),
              ],
              1 - fails,
            )
          : [
              ...tCell("holder", [from[0] - 0.85, 1.62], "holds", {
                r: 0.24,
                awake: 1 - 0.8 * fails,
              }),
              ...part(
                "hold",
                [
                  lines(
                    [
                      [
                        [from[0] - 0.55, 1.62],
                        [from[0] - 0.32, 1.62],
                      ],
                      [
                        [from[0] - 0.32, 1.48],
                        [from[0] - 0.32, 1.76],
                      ],
                    ],
                    0.06,
                    { key: "line", stroke: HUE.holds },
                  ),
                ],
                1 - fails,
              ),
            ];
    return [
      ...part(
        c.key,
        [
          facets([box(c.x, 0.98, c.x + 4.6, 2.5)], HUE.tissue, {
            key: "ground",
            ...BEHIND,
          }),
          ...ownCell("target", cell, 0.42, 1 - 0.45 * fails),
          ...gone("harmed", [cell], 0.42, fails),
          ...tCell("tCell", at, "own", { r: 0.24, awake: fails }),
          ...more,
        ],
        plain,
      ),
      ...passage(`${c.key}Said`, c.head, c.says, [c.x, 0.55], plain),
      ...passage(`${c.key}Fails`, c.fails, c.how, [c.x, -1.5], comes(t, 3)),
      word(
        `${c.key}State`,
        plain < 0.5 ? "" : fails > 0.5 ? "it attacks" : "held back",
        [c.x, 2.66],
        0.25,
        "left",
      ),
    ].filter((e) => !(e.kind === "text" && e.text === ""));
  }).concat(titles("What holds them back", CHECKS_SAID[saidAt(t)]!));
}

// ----- The places -------------------------------------------------------------------------------------------------

/** Half of a person who stands, from the top of the head down the outer side and up the inner. */
const HALF_BODY: readonly Vec[] = [
  [0, 3.0],
  [0.27, 2.88],
  [0.35, 2.58],
  [0.24, 2.27],
  [0.15, 2.12],
  [0.17, 1.98],
  [0.5, 1.88],
  [0.76, 1.68],
  [0.9, 1.25],
  [0.98, 0.85],
  [1.08, 0.2],
  [1.16, -0.12],
  [1.06, -0.42],
  [0.92, -0.2],
  [0.92, 0.18],
  [0.78, 0.82],
  [0.62, 1.32],
  [0.53, 0.95],
  [0.52, 0.55],
  [0.6, 0.0],
  [0.56, -0.8],
  [0.45, -1.55],
  [0.45, -2.1],
  [0.3, -2.9],
  [0.44, -3.18],
  [0.14, -3.2],
  [0.13, -2.85],
  [0.16, -2.1],
  [0.15, -1.5],
];
/** The whole of them, about 6 units tall. */
export const BODY = through(
  [
    ...HALF_BODY,
    [0, -0.42],
    ...HALF_BODY.slice(1)
      .toReversed()
      .map(([x, y]): Vec => [-x, y]),
  ],
  5,
  true,
);
const PANCREAS = through(
  [
    [-0.2, 0.93],
    [-0.02, 1.04],
    [0.2, 1.07],
    [0.38, 1.17],
    [0.41, 1.08],
    [0.2, 0.96],
    [0.0, 0.91],
    [-0.12, 0.82],
    [-0.22, 0.84],
  ],
  5,
  true,
);
const GUT = through(
  [
    [-0.28, 0.6],
    [0.28, 0.61],
    [0.31, 0.47],
    [-0.27, 0.44],
    [-0.29, 0.3],
    [0.29, 0.31],
    [0.31, 0.17],
    [-0.2, 0.14],
  ],
  6,
);
const bothSides = (all: readonly Vec[]): Vec[] =>
  all.flatMap(([x, y]): Vec[] => [
    [x, y],
    [-x, y],
  ]);
const JOINTS = bothSides([
  [0.68, 1.68],
  [0.89, 0.86],
  [1.0, 0.16],
  [1.06, -0.14],
  [0.3, -1.52],
  [0.23, -2.92],
]);
export const PLACES = [
  {
    key: "diabetes",
    head: "Type 1 diabetes: one kind of cell",
    says: [
      "T cells are thought to destroy the cells of",
      "the pancreas that make insulin. With too",
      "little insulin, sugar stays in the blood.",
    ],
    at: [-7.45, 2.45],
    from: [-1.95, 1.72],
    spot: [-0.12, 0.96],
  },
  {
    key: "graves",
    head: "Graves' and Hashimoto's: the thyroid",
    says: [
      "In Graves' disease, antibodies switch the",
      "thyroid on, and it makes too much hormone.",
      "In Hashimoto's disease it is damaged, and",
      "in time often makes too little.",
    ],
    at: [2.0, 2.45],
    from: [1.85, 2.45],
    spot: [0.12, 2.06],
  },
  {
    key: "celiac",
    head: "Celiac disease: a known trigger",
    says: [
      "Gluten, from wheat, barley and rye, sets it",
      "off in people with certain genes. The lining",
      "of the small intestine is damaged, and in",
      "most people heals once gluten is left out.",
    ],
    at: [-7.45, 0.72],
    from: [-1.95, 0.35],
    spot: [-0.3, 0.37],
  },
  {
    key: "arthritis",
    head: "Rheumatoid arthritis: many joints",
    says: [
      "The lining of the joints is attacked, most",
      "of the time the same ones on both sides.",
    ],
    at: [2.0, 0.42],
    from: [1.85, 0.0],
    spot: [1.12, -0.12],
  },
  {
    key: "lupus",
    head: "Lupus: many organs",
    says: [
      "Its antibodies bind parts of the nucleus,",
      "which nearly every cell has. Joints, kidneys",
      "and brain can be harmed (rings), and the",
      "skin too. It differs from person to person.",
    ],
    at: [2.0, -0.98],
    from: [1.85, -1.05],
    spot: [0.42, -1.5],
  },
] as const;
export const PLACES_SAID = [
  "What is attacked gives each disease its form. In some it is one kind of cell.",
  "In some it is one organ, and even there it can go two ways.",
  "In one of them what sets it off is known.",
  "In others it is the same part in many places.",
  "And in some it is nearly anywhere in the body.",
] as const;
function places({ step: t }: AutoimmuneBuild): Element[] {
  const drawn: Record<(typeof PLACES)[number]["key"], Element[]> = {
    diabetes: [facets([PANCREAS], HUE.damage, { key: "leaf", ...BEHIND })],
    graves: [
      facets(
        [round([-0.075, 2.05], 0.062, 0.12), round([0.075, 2.05], 0.062, 0.12)],
        HUE.damage,
        { key: "lobes", ...BEHIND },
      ),
    ],
    celiac: [strokes([GUT], HUE.damage, 0.1, { key: "tube" })],
    arthritis: [
      dots(
        JOINTS.map(([x, y]) => [x, y, 0.075] as const),
        HUE.damage,
        { key: "linings", ...BEHIND },
      ),
    ],
    lupus: [
      lines(
        [
          round([0, 2.72], 0.24, 0.18),
          ...bothSides([[0.37, 0.83]]).map((c) => round(c, 0.09, 0.14)),
          ...JOINTS.map((c) => round(c, 0.13)),
        ].map((l) => [...l, l[0]!]),
        0.035,
        { key: "rings", stroke: HUE.damage },
      ),
    ],
  };
  return [
    group({ key: "person" }, [
      facets([BODY], HUE.body, { key: "skin", ...BEHIND }),
    ]),
    ...PLACES.flatMap((o, i) => [
      ...part(o.key, drawn[o.key], comes(t, i)),
      ...part(
        `${o.key}Said`,
        [
          word("head", o.head, o.at, 0.29, "left"),
          ...small("says", o.says, [o.at[0], o.at[1] - 0.38]),
          lines([[o.from, o.spot]], 0.022, { key: "lead", stroke: HUE.said }),
        ],
        comes(t, i),
      ),
    ]),
    ...passage(
      "others",
      "And many more",
      [
        "More than 80 kinds are named. Another is",
        "multiple sclerosis, in the brain and the",
        "spinal cord.",
      ],
      [-7.45, -1.35],
      comes(t, 4),
    ),
    ...titles("One organ, or many", PLACES_SAID[saidAt(t)]!),
  ];
}

// ----- Why one person ---------------------------------------------------------------------------------------------

/** Of 100 twins of a person who has it, how many have it too. */
export const TWINS = [
  { key: "celiacTwins", name: "Celiac disease", same: 49, other: 10 },
  { key: "gravesTwins", name: "Graves' disease", same: 35, other: 3 },
  { key: "lupusTwins", name: "Lupus", same: 24, other: 2 },
  { key: "arthritisTwins", name: "Rheumatoid arthritis", same: 15, other: 4 },
] as const;
/** Of 100 people, how many have the gene variants celiac disease needs, and how many of them have the disease. */
export const CELIAC = { people: 100, carry: 30, have: 1 } as const;
export const SURROUNDINGS = [
  {
    key: "gluten",
    name: "Gluten, celiac disease",
    says: "It is the trigger. Without it the gut heals in most people.",
  },
  {
    key: "virus",
    name: "A virus, multiple sclerosis",
    says: "Risk 32 times as high after infection with Epstein-Barr virus, in the US military.",
  },
  {
    key: "smoking",
    name: "Smoking, rheumatoid arthritis",
    says: "Risk about twice as high after more than 20 years of a pack a day.",
  },
  {
    key: "enterovirus",
    name: "Gut viruses, type 1 diabetes",
    says: "Found more often with it. Which comes first isn't clear.",
  },
] as const;
const TWIN = { x: -4.5, rate: 0.066, top: 1.78, each: 0.68 } as const;
const spotAt = (i: number): Vec => [
  1.0 + 0.32 * (i % 20),
  2.05 - 0.3 * Math.floor(i / 20),
];
export const WHY_SAID = [
  "Genes matter: a twin with the same genes has it more often. But many such twins don't.",
  "Even genes that a disease needs are common in people who never get it.",
  "Something around a person plays a part too. For a few diseases it is known what.",
  "For most, what starts it in one person and not in another isn't known.",
] as const;
function why({ step: t }: AutoimmuneBuild): Element[] {
  const { x, rate, top, each } = TWIN;
  return [
    word(
      "twinsHead",
      "If one twin has it, how often the other does",
      [-7.45, 2.68],
      0.29,
      "left",
    ),
    word(
      "twinsKey",
      "Of 100. Dark: twins with the same genes; pale: other twins",
      [-7.45, 2.3],
      0.25,
      "left",
    ),
    ...TWINS.map((d, i) => {
      const y = top - each * i;
      return group({ key: d.key }, [
        word("name", d.name, [-7.45, y - 0.2], 0.25, "left"),
        facets([box(x, y - 0.1, x + d.same * rate, y + 0.14)], HUE.bar, {
          key: "bar",
          ...BEHIND,
        }),
        facets([box(x, y - 0.4, x + d.other * rate, y - 0.16)], HUE.fraternal, {
          key: "bar2",
          ...BEHIND,
        }),
        word(
          "same",
          `${d.same}`,
          [x + d.same * rate + 0.12, y - 0.07],
          0.25,
          "left",
        ),
        word(
          "other",
          `${d.other}`,
          [x + d.other * rate + 0.12, y - 0.37],
          0.25,
          "left",
        ),
      ]);
    }),
    ...part(
      "carriers",
      [
        word(
          "head",
          "Genes that celiac disease needs: 100 people",
          [0.88, 2.68],
          0.29,
          "left",
        ),
        ...(
          [
            ["without", HUE.track, CELIAC.carry, CELIAC.people],
            ["carry", HUE.carries, CELIAC.have, CELIAC.carry],
            ["have", HUE.damage, 0, CELIAC.have],
          ] as const
        ).map(([key, color, a, b]) =>
          dots(
            Array.from({ length: b - a }, (_, k) => {
              const [px, py] = spotAt(a + k);
              return [px, py, 0.105] as const;
            }),
            color,
            { key, ...BEHIND },
          ),
        ),
        ...small(
          "says",
          [
            "About 30 have the gene variants (yellow or red).",
            "About 1 of those 30 has celiac disease (red).",
            "Without them it is very unlikely.",
          ],
          [0.88, 0.35],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "surroundings",
      [
        word(
          "head",
          "What else plays a part, from the best known down",
          [-7.45, -1.16],
          0.29,
          "left",
        ),
        ...SURROUNDINGS.flatMap((r, i) => [
          word(`${r.key}Name`, r.name, [-7.45, -1.56 - 0.35 * i], 0.25, "left"),
          word(`${r.key}Says`, r.says, [-3.1, -1.56 - 0.35 * i], 0.25, "left"),
        ]),
      ],
      comes(t, 2),
    ),
    ...part(
      "unknown",
      [
        word(
          "says",
          "Infections are thought to start others too, and which ones, and how, is mostly not known.",
          [-7.45, -3.12],
          0.25,
          "left",
        ),
      ],
      comes(t, 3),
    ),
    ...titles("Why one person and not another", WHY_SAID[saidAt(t)]!),
  ];
}

// ----- How common -------------------------------------------------------------------------------------------------

/** In the UK, 2000 to 2019: how many of 100 had one of 19 autoimmune diseases. */
export const COMMON = [
  { key: "everyone", head: "100 people", have: 10, exact: 10.2, x: -7.35 },
  { key: "women", head: "100 women", have: 13, exact: 13.1, x: -2.3 },
  { key: "men", head: "100 men", have: 7, exact: 7.4, x: 2.75 },
] as const;
export const COMMON_SAID = [
  "In the United Kingdom about 1 person in 10 had at least one of 19 autoimmune diseases.",
  "Women had them more often than men, and in some of these diseases far more often.",
  "Why isn't settled. The second X chromosome and hormones are both studied.",
] as const;
function common({ step: t }: AutoimmuneBuild): Element[] {
  return [
    ...COMMON.flatMap((c, i) =>
      part(
        c.key,
        [
          word("head", c.head, [c.x - 0.1, 2.68], 0.29, "left"),
          dots(
            Array.from(
              { length: 100 - c.have },
              (_, k) =>
                [
                  c.x + 0.3 * ((k + c.have) % 10),
                  2.36 - 0.27 * Math.floor((k + c.have) / 10),
                  0.1,
                ] as const,
            ),
            HUE.track,
            { key: "without", ...BEHIND },
          ),
          dots(
            Array.from(
              { length: c.have },
              (_, k) =>
                [
                  c.x + 0.3 * (k % 10),
                  2.36 - 0.27 * Math.floor(k / 10),
                  0.1,
                ] as const,
            ),
            HUE.damage,
            { key: "have", ...BEHIND },
          ),
          word(
            "says",
            `${c.exact} in 100, drawn as ${c.have}`,
            [c.x - 0.1, -0.52],
            0.25,
            "left",
          ),
        ],
        comes(t, i === 0 ? 0 : 1),
      ),
    ),
    word(
      "counted",
      "22 million people's health records, UK, 2000 to 2019. More than 80 such diseases are named, and this counts 19.",
      [-7.45, -0.98],
      0.25,
      "left",
    ),
    ...passage(
      "antibodies",
      "Antibodies without a disease",
      [
        "In the US, 18 in 100 women and girls",
        "and 10 in 100 men and boys have",
        "antibodies to the nucleus in their",
        "blood, from age 12 up. Healthy",
        "people can have them too.",
      ],
      [-7.45, -1.55],
      comes(t, 1),
    ),
    ...passage(
      "chromosome",
      "The second X chromosome",
      [
        "Women's cells turn one X off. Male",
        "mice made to use the same switch had",
        "worse disease. In people with some of",
        "these diseases, antibodies to its",
        "parts were found.",
      ],
      [-2.4, -1.55],
      comes(t, 2),
    ),
    ...passage(
      "hormones",
      "Hormones",
      [
        "The difference is plainer after",
        "puberty. In mice prone to lupus,",
        "estrogens made it worse and",
        "male hormones held it down.",
      ],
      [2.65, -1.55],
      comes(t, 2),
    ),
    ...titles("How common they are", COMMON_SAID[saidAt(t)]!),
  ];
}

// ----- Treatment --------------------------------------------------------------------------------------------------

const TREAT = [
  {
    key: "calm",
    x: -7.45,
    head: "Calm the response",
    says: [
      "Medicines slow the immune system. In",
      "some diseases and people the illness",
      "goes quiet for a time.",
      "The price: the body fights germs less",
      "well too, so infections are a risk.",
    ],
  },
  {
    key: "replace",
    x: -2.4,
    head: "Replace what is lost",
    says: [
      "What the harmed cells made is given",
      "instead: insulin in type 1 diabetes,",
      "thyroid hormone in Hashimoto's",
      "disease when too little is made.",
      "The attack itself isn't stopped.",
    ],
  },
  {
    key: "withoutGluten",
    x: 2.65,
    head: "Take the trigger away",
    says: [
      "This needs a known trigger, as gluten",
      "is in celiac disease. Without gluten",
      "the gut's lining heals in most people.",
      "People who have it leave gluten out",
      "for life.",
    ],
  },
] as const;
export const TREATMENT_SAID = [
  "There are three ways, and which can be used depends on the disease.",
  "The response can be calmed, so that less harm is done.",
  "What the body no longer makes can be replaced.",
  "And where the trigger is known, it can be taken away.",
] as const;
/** The gut's lining, its villi this tall, from one end to the other. */
const lining = (x0: number, wide: number, tall: number): Vec[] => {
  const n = 7;
  return [
    ...Array.from({ length: n * 16 + 1 }, (_, i): Vec => {
      const u = i / (n * 16);
      const up = libm.pow(libm.sin(u * n * Math.PI), 2);
      return [x0 + u * wide, 1.0 + tall * libm.pow(up, 0.45)];
    }),
    [x0 + wide, 0.7],
    [x0, 0.7],
  ];
};
function treatment({ step: t }: AutoimmuneBuild): Element[] {
  const [calm, replace, away] = [into(t, 1), into(t, 2), into(t, 3)];
  const drawn: Record<(typeof TREAT)[number]["key"], Element[]> = {
    calm: [
      ...[0.75, 1.8, 3.9].flatMap((dx, i) =>
        ownCell(`c${i}`, [-7.45 + dx, 1.25], 0.38),
      ),
      ...gone("lost", [[-7.45 + 2.85, 1.25]], 0.36, 1),
      ...[0.4, 1.27, 1.9, 2.75, 3.38, 4.2].flatMap((dx, i) =>
        tCell(`t${i}`, [-7.45 + dx, 1.95], "own", {
          awake: 1 - calm,
          plain: i % 2 === 1 ? 1 - calm : 1,
        }),
      ),
    ],
    replace: [
      ...gone(
        "lost",
        [0.75, 1.8, 3.9].map((dx): Vec => [-2.4 + dx, 1.7]),
        0.36,
        1,
      ),
      ...ownCell("left", [-2.4 + 2.85, 1.7], 0.38),
      ...tCell("t0", [-2.4 + 2.32, 1.95], "own"),
      ...tCell("t1", [-2.4 + 3.38, 1.95], "own"),
      facets([box(-2.4, 0.7, 2.2, 1.14)], HUE.blood, {
        key: "blood",
        ...BEHIND,
      }),
      dots(
        [
          [1.78, 0.98, 0.06],
          [2.03, 0.86, 0.06],
        ],
        HUE.given,
        { key: "made", ...BEHIND },
      ),
      ...part(
        "given",
        [
          dots(
            Array.from(
              { length: 9 },
              (_, i) =>
                [
                  lerp(2.1, -2.2 + 0.48 * i, replace),
                  0.84 + 0.17 * (i % 2),
                  0.06,
                ] as const,
            ),
            HUE.given,
            { key: "dots", ...BEHIND },
          ),
        ],
        replace,
      ),
    ],
    withoutGluten: [
      facets([lining(2.65, 4.6, lerp(0.1, 0.85, away))], HUE.organ, {
        key: "lining",
        ...BEHIND,
      }),
      ...part(
        "gluten",
        [
          dots(
            Array.from(
              { length: 11 },
              (_, i) =>
                [
                  2.95 + 0.4 * i,
                  1.55 + 0.38 * ((i * 5) % 3) * 0.8,
                  0.07,
                ] as const,
            ),
            HUE.gluten,
            { key: "bits", ...BEHIND },
          ),
        ],
        1 - away,
      ),
    ],
  };
  const state: Record<
    (typeof TREAT)[number]["key"],
    readonly [string, string]
  > = {
    calm: ["T cells attack", "calmer: fewer, and at rest"],
    replace: ["little of the hormone in the blood", "more of it: given"],
    withoutGluten: [
      "gluten, and a flattened lining",
      "no gluten, and the lining grown back",
    ],
  };
  return [
    ...TREAT.flatMap((c, i) => {
      const done = [calm, replace, away][i]!;
      return [
        group({ key: c.key }, [
          facets([box(c.x, 0.7, c.x + 4.6, 2.3)], HUE.tissue, {
            key: "ground",
            ...BEHIND,
          }),
          ...drawn[c.key],
        ]),
        word(
          `${c.key}State`,
          state[c.key][done > 0.5 ? 1 : 0],
          [c.x, 2.46],
          0.25,
          "left",
        ),
        ...passage(`${c.key}Said`, c.head, c.says, [c.x, 0.2], comes(t, i + 1)),
      ];
    }),
    ...part(
      "both",
      small(
        "says",
        [
          "Some people need more than one of these. In some of the diseases the illness comes and goes. For others, such as",
          "type 1 diabetes, there is no cure yet and treatment is for life.",
        ],
        [-7.45, -2.3],
      ),
      comes(t, 3),
    ),
    ...titles("What treatments do", TREATMENT_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<AutoimmuneView, (b: AutoimmuneBuild) => readonly Element[]>
> = { attack, sorting, checks, places, why, common, treatment };
const SILHOUETTE: Readonly<Record<AutoimmuneView, readonly string[]>> = {
  attack: ["germ", "own"],
  sorting: ["thymus", "blood"],
  checks: CHECKS.map((c) => c.key),
  places: ["person"],
  why: [...TWINS.map((d) => d.key), "carriers"],
  common: COMMON.map((c) => c.key),
  treatment: TREAT.map((c) => c.key),
};
const INKED = [
  "ground",
  "body",
  "skin",
  "bar",
  "bar2",
  "without",
  "carry",
  "have",
  "lining",
  "leaf",
  "lobes",
] as const;
export const drawAutoimmune = (b: AutoimmuneBuild): Element[] => [
  group(
    { key: "autoimmuneDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const AUTOIMMUNE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function autoimmuneAnchors(b: AutoimmuneBuild): Record<string, Vec> {
  const { step: t } = b;
  switch (b.shows) {
    case "attack":
      return {
        germ: [MIDDLE.germ - 3.3, 2.3],
        own: [MIDDLE.own - 3.3, 2.3],
        germCourse: [MIDDLE.germ - 1.55, -1.2],
        ownCourse: [MIDDLE.own - 1.55, -1.2],
      };
    case "sorting":
      return {
        thymus: [-7.3, 1.5],
        blood: [-7.3, -0.4],
        young: between(TESTED[10]!.at, inBlood(TESTED[10]!.at), into(t, 3)),
        ...(t > 0.8 ? { died: TESTED[0]!.at } : {}),
      };
    case "checks":
      return Object.fromEntries(
        CHECKS.flatMap((c, i): [string, Vec][] =>
          comes(t, i) > 0.3 ? [[c.key, [c.x + 3.35, 1.62]]] : [],
        ),
      );
    case "places":
      return Object.fromEntries([
        ["person", [0.3, -1.0]],
        ...PLACES.flatMap((p, i): [string, Vec][] =>
          comes(t, i) > 0.3 ? [[p.key, [p.spot[0], p.spot[1]]]] : [],
        ),
      ]) as Record<string, Vec>;
    case "why":
      return {
        ...Object.fromEntries(
          TWINS.map((d, i): [string, Vec] => [
            d.key,
            [TWIN.x + 0.05, TWIN.top - TWIN.each * i],
          ]),
        ),
        ...(t > 0.6 ? { carriers: spotAt(CELIAC.carry - 1) } : {}),
      };
    case "common":
      return Object.fromEntries(
        COMMON.flatMap((c, i): [string, Vec][] =>
          i === 0 || comes(t, 1) > 0.3 ? [[c.key, [c.x, 2.36]]] : [],
        ),
      );
    default:
      return Object.fromEntries(
        TREAT.map((c): [string, Vec] => [c.key, [c.x + 0.1, 1.5]]),
      );
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const ATTACKS = `${IN("attack")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  germ: ATTACKS,
  own: ATTACKS,
  germCourse: ATTACKS,
  ownCourse: ATTACKS,
  thymus: IN("sorting"),
  blood: IN("sorting"),
  young: IN("sorting"),
  died: `${IN("sorting")} from step 1`,
  secondSignal: IN("checks"),
  brakes: `${IN("checks")} from step 1`,
  regulatory: `${IN("checks")} from step 2`,
  person: IN("places"),
  diabetes: IN("places"),
  graves: `${IN("places")} from step 1`,
  celiac: `${IN("places")} from step 2`,
  arthritis: `${IN("places")} from step 3`,
  lupus: `${IN("places")} at step 4`,
  celiacTwins: IN("why"),
  gravesTwins: IN("why"),
  lupusTwins: IN("why"),
  arthritisTwins: IN("why"),
  carriers: `${IN("why")} from step 1`,
  surroundings: `${IN("why")} from step 2`,
  everyone: IN("common"),
  women: `${IN("common")} from step 1`,
  men: `${IN("common")} from step 1`,
  calm: IN("treatment"),
  replace: IN("treatment"),
  withoutGluten: IN("treatment"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "attack" T cells against a germ beside T cells against the body's own; "sorting" how T cells are tested in the thymus; "checks" what holds back those that slip through; "places" what is attacked in five diseases; "why" twins, genes and surroundings; "common" of 100 people, women and men; "treatment" three things that can be done. */
  shows: z.enum(AUTOIMMUNE_VIEWS).default("attack"),
  /** "attack": 0 a target is found, 1 cells are killed, 2 the germ is gone, 3 the other goes on. "sorting": 0 receptors by chance, 1 most die, 2 the hard gripping ones are removed, 3 some slip through. "checks": 0 no alarm, 1 brakes, 2 regulatory T cells, 3 each fails. "places": 0 the pancreas, 1 the thyroid, 2 the gut, 3 joints, 4 lupus. "why": 0 twins, 1 genes, 2 surroundings, 3 what isn't known. "common": 0 everyone, 1 women and men, 2 why they differ. "treatment": 0 before, 1 calm, 2 replace, 3 take the trigger away. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): AutoimmuneBuild {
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

export const AutoimmuneDisease = component({
  describe:
    "What an autoimmune disease is: how the body is told from germs, what fails, what is attacked in five diseases, why one person gets one, how common they are, and what treatments do.",
  props,
  presets: "asset",
  render: (p: Props) => drawAutoimmune(buildOf(p)),
  anchors: (p: Props) => autoimmuneAnchors(buildOf(p)),
  bounds: () => AUTOIMMUNE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawAutoimmune(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
