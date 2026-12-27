/**
 * How a tooth decays, and how it can mend (notebooks/assets.md, "How a
 * tooth decays"): the film of bacteria that turns sugar into acid; how
 * acid the film gets after sugar, against where enamel starts to
 * dissolve; the same sugar at once and in sips; what fluoride does; the
 * white spot that can heal and the hole that can't close; the stages,
 * and why a tooth hurts when it does.
 *
 * The tooth is `Tooth`'s own molar, enlarged. How long the film stays
 * acid is worked out from the measured points (`BELOW`), and is never
 * drawn by eye.
 */

import { lined, part } from "./cell-draw.ts";
import {
  darker,
  dots,
  facets,
  hoops,
  ribbon,
  rings,
  soft,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed, through } from "./plant-geom.ts";
import {
  CANALS,
  CHAMBER,
  CROWN_LINE,
  DENTIN_LINE,
  ROOTS_LINE,
  HUES as TOOTH,
  decayedAt,
} from "./tooth.ts";
import { drawnKeys } from "./unseen.ts";

export const DECAY_VIEWS = [
  "stages",
  "film",
  "acid",
  "often",
  "fluoride",
  "turn",
  "pain",
] as const;
export type DecayView = (typeof DECAY_VIEWS)[number];
export const LAST: Readonly<Record<DecayView, number>> = {
  stages: 4,
  film: 3,
  acid: 3,
  often: 2,
  fluoride: 3,
  turn: 3,
  pain: 2,
};
export interface DecayBuild {
  readonly shows: DecayView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What was measured --------------------------------------------------------------

/**
 * How acid the film on the teeth of 16 adults was after a rinse with 10%
 * sugar, on average: minutes, and pH (Mankar 2024). They were not yet
 * back at 7.0 after 30 minutes.
 */
export const MEASURED: readonly Vec[] = [
  [0, 7],
  [7, 5.1],
  [12, 5.5],
];
/** Where enamel starts to dissolve, from the most to the least easily, and the root. */
export const ENAMEL_FROM = { high: 5.5, low: 5 } as const;
export const ROOT_FROM = { high: 6.7, low: 6.2 } as const;
/** When the film falls below 5.5 and when it is back, straight lines joining what was measured. */
export const FALLS =
  (MEASURED[1]![0] * (MEASURED[0]![1] - ENAMEL_FROM.high)) /
  (MEASURED[0]![1] - MEASURED[1]![1]);
export const BELOW = MEASURED[2]![0] - FALLS;
/** How many sips the same sugar is taken in. */
export const SIPS = 6;
/** Times a day the same sugar was drunk, and what came of enamel without and with fluoride toothpaste (Duggal 2001): 0 no net loss, 1 a loss that may be chance, 2 a loss. */
export const DRUNK = {
  times: [1, 3, 5, 7, 10],
  without: [0, 0, 2, 2, 2],
  with: [0, 0, 0, 1, 1],
} as const;

// ----- Colors and words -------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  mouth: "#c3c9d2",
  spit: "#d3e6ee",
  film: "#e6d6a8",
  germ: "#f7f0de",
  germRim: "#a98d4e",
  sugar: "#4f8f4a",
  acid: "#e0781e",
  acidPale: "#f3d3b3",
  mineral: "#3f72b8",
  gone: "#ffffff",
  goneRim: "#a8adb5",
  enamel: TOOTH.enamel,
  enamelRim: darker(TOOTH.enamel, 0.16),
  dentin: TOOTH.dentin,
  dentinRim: darker(TOOTH.dentin, 0.16),
  pulp: TOOTH.pulp,
  sore: TOOTH.sore,
  nerve: "#c98a12",
  decay: TOOTH.decay,
  fluoride: "#a2479b",
  fluid: "#1f8f93",
  line: "#3d4450",
  way: "#5d6470",
  gum: TOOTH.gum,
  bone: TOOTH.bone,
} as const;
const BEHIND = { container: false } as const;

const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.29, "left"),
];
/** Lines of words, one under another; an empty one leaves its room. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.flatMap((s, i) =>
    s === ""
      ? []
      : [word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill)],
  );
/** Words on a pale ground, the same in both themes. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "center",
  size = 0.25,
  fill: string = INK,
): Element[] => small(key, says, at, align, size, fill);
/** Words on the pulp, which grows red as it gets inflamed. */
const onPulp = (sore: number): string => (sore < 0.5 ? INK : HUE.gone);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
/** A paragraph for each step so far, one under another. */
const told = (
  step: number,
  says: readonly (readonly string[])[],
  [x, y]: Vec,
  size = 0.25,
): Element[] => {
  let top = y;
  return says.flatMap((all, n) => {
    const at = top;
    top -= (all.length + 0.62) * size * 1.42;
    return lit(
      `told${n}`,
      comes(step, n),
      small("t", all, [x, at], "left", size),
    );
  });
};
const card = (
  key: string,
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  fill: string = HUE.card,
): Element =>
  group({ key }, [
    path(shut(box(x0, y0, x1, y1)), {
      key: "paper",
      fill,
      stroke: null,
      ...BEHIND,
    }),
    path(shut(box(x0, y0, x1, y1)), {
      key: "frame",
      fill: null,
      stroke: HUE.cardRim,
      width: 0.025,
    }),
  ]);
/** A line with a head. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.05,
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
const hexagon = ([x, y]: Vec, r: number): Vec[] =>
  Array.from({ length: 6 }, (_, i): Vec => {
    const a = ((i * 60 + 30) * Math.PI) / 180;
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });
const at2 = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

/** Minerals in rows, each row set off by half from the one over it. */
const rowsOf = (
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  apart: number,
): Vec[] => {
  const down = apart * 0.86;
  const n = Math.floor((y1 - y0) / down) + 1;
  return Array.from({ length: n }, (_, j) => {
    const from = x0 + (j % 2) * (apart / 2);
    const m = Math.floor((x1 - from) / apart + 1e-6) + 1;
    return Array.from({ length: m }, (__, i): Vec => [
      from + i * apart,
      y1 - j * down,
    ]);
  }).flat();
};
/** Bacteria, most in pairs and short chains, in a band of film. */
const germs = (
  [x0, y0, x1, y1]: readonly [number, number, number, number],
  r: number,
  seed: number,
): Vec[] => {
  const [w, h] = [r * 5.6, r * 3.1];
  const [n, m] = [Math.floor((x1 - x0) / w), Math.floor((y1 - y0) / h)];
  return Array.from({ length: n * m }, (_, k) => {
    const [i, j] = [k % n, Math.floor(k / n)];
    const c: Vec = [
      x0 +
        ((i + 0.5 + (j % 2 === 0 ? -0.12 : 0.12)) * (x1 - x0)) / n +
        (hashed(k, seed) - 0.5) * r,
      y0 + ((j + 0.5) * (y1 - y0)) / m + (hashed(k, seed + 1) - 0.5) * r * 0.5,
    ];
    const a = (hashed(k, seed + 2) - 0.5) * 0.7;
    const [u, v] = [libm.cos(a) * r * 0.92, libm.sin(a) * r * 0.92];
    return [
      [c[0] - u, c[1] - v],
      [c[0] + u, c[1] + v],
    ] as Vec[];
  }).flat();
};
const germsDrawn = (at: readonly Vec[], r: number): Element[] => [
  dots(
    at.map(([x, y]) => [x, y, r] as const),
    HUE.germ,
    { key: "cells", ...BEHIND },
  ),
  hoops(
    at.map(([x, y]) => [x, y, r] as const),
    HUE.germRim,
    0.022,
    { key: "cellsRim" },
  ),
];
const mineral = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string = HUE.mineral,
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
/** Places that a mineral has left. */
const holes = (key: string, at: readonly Vec[], r: number): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          HUE.gone,
          { key, ...BEHIND },
        ),
        hoops(
          at.map(([x, y]) => [x, y, r] as const),
          HUE.goneRim,
          0.018,
          { key: `${key}Rim` },
        ),
      ];

// ----- The tooth --------------------------------------------------------------------

/** `Tooth`'s molar, its neck's middle at `c`, so many units to a millimeter, cut off `low` under the neck. */
const toothAt =
  (c: Vec, k: number, low = 30) =>
  (pts: readonly Vec[]): Vec[] =>
    pts.map(([x, y]) => [c[0] + x * k, c[1] + Math.max(y, -low) * k]);
interface ToothLook {
  readonly at: (pts: readonly Vec[]) => Vec[];
  readonly k: number;
  readonly decay: number;
  readonly spot: number;
  readonly sore: number;
}
/** A white spot: under the surface at the groove, which is still whole over it. */
const SPOT: readonly Vec[] = [
  [-1.5, 6.1],
  [-0.75, 5.62],
  [0, 5.3],
  [0.75, 5.62],
  [1.5, 6.1],
  [0.95, 5.2],
  [0, 4.65],
  [-0.95, 5.2],
];
function molar(l: ToothLook): Element[] {
  const { at, k } = l;
  const canals = CANALS.map((c) => at(ribbon(c, (u) => lerp(0.5, 0.16, u))));
  return [
    ...part("dentin", [
      facets([at([...DENTIN_LINE, ...ROOTS_LINE.slice(1)])], HUE.dentin, {
        key: "dentinBody",
        ...BEHIND,
      }),
      rings(
        [at([...DENTIN_LINE, ...ROOTS_LINE.slice(1)])],
        HUE.dentinRim,
        0.02,
        {
          key: "dentinRim",
        },
      ),
    ]),
    ...part("enamel", [
      facets([at([...CROWN_LINE, ...DENTIN_LINE.toReversed()])], HUE.enamel, {
        key: "enamelBody",
        ...BEHIND,
      }),
      lines([at(CROWN_LINE)], Math.max(0.018, 0.1 * k), {
        key: "enamelRim",
        stroke: HUE.enamelRim,
      }),
    ]),
    ...part("pulp", [
      facets([at(CHAMBER), ...canals], mix(HUE.pulp, HUE.sore, l.sore), {
        key: "flesh",
        ...BEHIND,
      }),
    ]),
    ...part(
      "spot",
      [
        soft([at(SPOT)], HUE.gone, { key: "chalk", ...BEHIND }),
        rings([at(SPOT)], HUE.goneRim, 0.025, { key: "chalkRim" }),
      ],
      l.spot,
    ),
    ...part(
      "decay",
      l.decay <= 0.01
        ? []
        : [soft([at(decayedAt(l.decay))], HUE.decay, { key: "rot" })],
    ),
  ];
}

// ----- The stages -------------------------------------------------------------------

const BIG = { c: [-4.3, -0.72] as Vec, k: 0.46, low: 5.6 };
const bigAt = toothAt(BIG.c, BIG.k, BIG.low);
const ROW = [2.78, 1.85, 0.05, -1.22, -2.48] as const;
const STAGES: readonly { head: string; says: readonly string[] }[] = [
  {
    head: "Sound",
    says: ["Enamel over dentin, and the pulp with its nerves inside."],
  },
  {
    head: "A white spot",
    says: [
      "Minerals have gone from under a surface that is still whole.",
      "Nothing is felt. It can heal.",
    ],
  },
  {
    head: "A hole in the enamel",
    says: [
      "It can be stopped, but it can't close by itself.",
      "Usually nothing is felt yet.",
    ],
  },
  {
    head: "Into the dentin",
    says: [
      "Dentin dissolves more easily, so it spreads faster, and under",
      "the enamel. Sweet or cold things may start to hurt.",
    ],
  },
  {
    head: "To the pulp",
    says: ["The pulp gets inflamed, and the tooth may ache by itself."],
  },
];
function stages(b: DecayBuild): Element[] {
  const { step: t } = b;
  const decay = clamp(t - 1, 0, 3);
  return [
    ...titles(
      "How a tooth decays",
      "A back tooth cut through, and the decay that starts in its groove",
    ),
    card("ground", [-7.45, -3.3, -1.15, 3.0], HUE.mouth),
    ...part("bone", [
      facets(
        [
          bigAt([
            [-6.83, -5.6],
            [6.83, -5.6],
            [6.83, -1.9],
            [-6.83, -1.9],
          ]),
        ],
        HUE.bone,
        { key: "bed", ...BEHIND },
      ),
    ]),
    ...part("gum", [
      facets(
        [-1, 1].map((s) =>
          bigAt([
            [s * 6.83, -2],
            ...through([
              [s * 6.83, 0.95],
              [s * 6.3, 1.12],
              [s * 5.75, 1],
              [s * 5.2, 0.5],
              [s * 4.8, -0.3],
              [s * 4.7, -2],
            ]),
          ]),
        ),
        HUE.gum,
        { key: "gumBody", ...BEHIND },
      ),
    ]),
    ...molar({
      at: bigAt,
      k: BIG.k,
      decay,
      spot: comes(t, 1) * (1 - clamp((t - 1) * 2)),
      sore: eased(t, 3.2, 4),
    }),
    ...on("enamelIs", ["enamel"], bigAt([[-3.45, 5.75]])[0]!, "center", 0.24),
    ...on("dentinIs", ["dentin"], bigAt([[0, -2.5]])[0]!, "center", 0.24),
    ...on(
      "pulpIs",
      ["pulp"],
      bigAt([[0, -0.35]])[0]!,
      "center",
      0.24,
      onPulp(eased(t, 3.2, 4)),
    ),
    ...on("gumIs", ["gum"], bigAt([[-5.85, -0.7]])[0]!, "center", 0.24),
    ...on("boneIs", ["bone"], bigAt([[-5.85, -3.9]])[0]!, "center", 0.24),
    ...STAGES.flatMap((s, n) =>
      lit(`stage${n}`, comes(t, n), [
        word("head", s.head, [-0.75, ROW[n]!], 0.29, "left"),
        ...small("t", s.says, [-0.75, ROW[n]! - 0.43], "left", 0.265),
      ]),
    ),
    ...part(
      "turningPoint",
      [
        path(
          P.polyline([
            [-0.75, 0.6],
            [1.95, 0.6],
          ]),
          {
            key: "ruleLeft",
            fill: null,
            stroke: HUE.way,
            width: 0.035,
            dash: [0.12, 0.09],
          },
        ),
        word("says", "the turning point", [3.35, 0.51], 0.265, "center"),
        path(
          P.polyline([
            [4.75, 0.6],
            [7.45, 0.6],
          ]),
          {
            key: "ruleRight",
            fill: null,
            stroke: HUE.way,
            width: 0.035,
            dash: [0.12, 0.09],
          },
        ),
      ],
      comes(t, 2),
    ),
  ];
}

// ----- The film ---------------------------------------------------------------------

const PATCH = {
  x0: -7.45,
  x1: -0.35,
  low: -3.3,
  key: -2.72,
  enamel: 0.05,
  film: 1.92,
  top: 3.0,
};
const FILM_GERMS = germs([-7.35, 0.42, -0.45, 1.56], 0.135, 3);
const IN_ENAMEL = rowsOf([-7.2, -2.1, -0.6, -0.17], 0.36);
/** Those that leave: some from under the surface, and none of its first row. */
const LEAVING = IN_ENAMEL.map((p, i) => ({ p, i })).filter(
  ({ p, i }) =>
    p[1] < -0.3 &&
    p[1] > -1.5 &&
    p[0] > -6.4 &&
    p[0] < -1.4 &&
    hashed(i, 7) > 0.42 + Math.max(0, -p[1] - 0.6) * 0.5,
);
/** Where each floats in the spit: in two even rows, in the order they left in. */
const FLOATS: ReadonlyMap<number, Vec> = new Map(
  LEAVING.toSorted((a, b) => a.p[0] - b.p[0]).map(({ i }, n, all) => [
    i,
    [lerp(-6.6, -0.75, n / (all.length - 1)), n % 2 === 0 ? 2.18 : 2.46],
  ]),
);
const SUGARS: readonly Vec[] = [
  [-6.7, 2.2],
  [-5.75, 2.02],
  [-4.75, 2.26],
  [-3.7, 2.04],
  [-2.7, 2.24],
  [-1.75, 2.02],
  [-1.0, 2.26],
];
/** Where a sugar is, from the spit to the bacteria that take it in. */
const sugarAt = (i: number, eaten: number): Vec => {
  const p = SUGARS[i]!;
  return at2(p, [p[0], 0.75 + (i % 3) * 0.3], eaten);
};
const ACIDS: readonly Vec[] = Array.from({ length: 16 }, (_, i): Vec => [
  -7.0 + i * 0.42,
  0.17 + (i % 2) * 0.12,
]);
function film(b: DecayBuild): Element[] {
  const { step: t } = b;
  const [eaten, acid, out, back] = [
    eased(t, 0.35, 1),
    eased(t, 0.5, 1) * (1 - eased(t, 2, 2.6)),
    eased(t, 1.05, 2),
    eased(t, 2.35, 3),
  ];
  const gone = out * (1 - back);
  const moving = new Set(LEAVING.map(({ i }) => i));
  const { x0, x1 } = PATCH;
  const mini = toothAt([6.45, 1.75], 0.13);
  return [
    ...titles(
      "Sugar doesn't rot a tooth. Acid does.",
      "The film of bacteria on a tooth, much enlarged",
    ),
    card("ground", [x0, PATCH.low, x1, PATCH.top]),
    ...part("spit", [
      facets([box(x0, PATCH.film, x1, PATCH.top)], HUE.spit, {
        key: "water",
        ...BEHIND,
      }),
    ]),
    ...part("biofilm", [
      facets([box(x0, PATCH.enamel, x1, PATCH.film)], HUE.film, {
        key: "glue",
        ...BEHIND,
      }),
      ...germsDrawn(FILM_GERMS, 0.135),
    ]),
    ...part("enamel", [
      facets([box(x0, PATCH.key, x1, PATCH.enamel)], HUE.enamel, {
        key: "enamelBody",
        ...BEHIND,
      }),
      lines(
        [
          [
            [x0, PATCH.enamel],
            [x1, PATCH.enamel],
          ],
        ],
        0.035,
        { key: "enamelRim", stroke: HUE.enamelRim },
      ),
      ...(gone > 0.01
        ? holes(
            "places",
            LEAVING.map(({ p }) => p),
            0.088,
          )
        : []),
    ]),
    ...part("minerals", [
      ...mineral(
        "kept",
        IN_ENAMEL.filter((_, i) => !moving.has(i)),
        0.09,
      ),
      ...mineral(
        "moving",
        LEAVING.map(({ p, i }) => at2(p, FLOATS.get(i)!, gone)),
        0.09,
      ),
    ]),
    ...part(
      "sugar",
      [
        path(
          SUGARS.flatMap((_, i) =>
            shut(hexagon(sugarAt(i, eaten), 0.13 * (1 - 0.3 * eaten))),
          ),
          { key: "rings", fill: HUE.sugar, stroke: null, ...BEHIND },
        ),
      ],
      comes(t, 1) * (1 - eased(t, 1.6, 2)),
    ),
    ...part(
      "acid",
      [
        dots(
          ACIDS.map(([x, y]) => [x, y, 0.075] as const),
          HUE.acid,
          { key: "drops", ...BEHIND },
        ),
      ],
      acid,
    ),
    ...on("spitIs", ["spit"], [-7.3, 2.66], "left"),
    ...on("filmIs", ["the film, with bacteria in it"], [-7.3, 1.66], "left"),
    ...on("enamelIs", ["enamel"], [-7.3, -2.58], "left"),
    ...part("key", [
      path(shut(hexagon([-7.15, -3.0], 0.12)), {
        key: "k0",
        fill: HUE.sugar,
        stroke: null,
      }),
      ...on("k0Is", ["sugar"], [-6.93, -3.09], "left"),
      dots([[-5.75, -3.0, 0.08]], HUE.acid, { key: "k1" }),
      ...on("k1Is", ["acid"], [-5.57, -3.09], "left"),
      dots([[-4.6, -3.0, 0.09]], HUE.mineral, { key: "k2" }),
      ...on(
        "k2Is",
        ["minerals: calcium and phosphate"],
        [-4.41, -3.09],
        "left",
      ),
    ]),
    ...molar({ at: mini, k: 0.13, decay: 0, spot: 0, sore: 0 }).map((e) => ({
      ...e,
      key: `small${e.key ?? ""}`,
    })),
    ...part("place", [
      lines([[...box(5.48, 2.05, 5.86, 2.43), [5.48, 2.05]]], 0.045, {
        key: "square",
        stroke: HUE.way,
      }),
      ...small("t", ["The square,", "enlarged"], [6.45, -0.5], "center", 0.25),
    ]),
    ...told(
      t,
      [
        [
          "Bacteria live on every tooth, stuck",
          "together in a film. Under it is",
          "enamel, almost all of it mineral.",
        ],
        [
          "They ferment the sugar we eat, and",
          "give off acid, much of it lactic acid.",
        ],
        [
          "Acid takes calcium and phosphate out",
          "of the enamel, more from just under",
          "its surface than from the surface.",
        ],
        [
          "With the sugar gone, spit thins and",
          "buffers the acid. Then minerals go",
          "back in. That happens again and",
          "again, all day.",
        ],
      ],
      [0.05, 2.72],
      0.29,
    ),
  ];
}

// ----- How acid the film gets -------------------------------------------------------

interface Plot {
  readonly x: (minutes: number) => number;
  readonly y: (pH: number) => number;
}
const ACID: Plot = {
  x: (m) => -6.35 + (m / 42) * 8.6,
  y: (pH) => -1.75 + ((pH - 4.5) / 3) * 4.2,
};
const RESTS: Vec = [36, 7];
const curveOf = (p: Plot, to: number): Vec[] => {
  const pts = [...MEASURED].filter(([m]) => m <= to);
  const next = MEASURED[pts.length];
  const last = pts.at(-1)!;
  if (next !== undefined && to > last[0]) {
    const u = (to - last[0]) / (next[0] - last[0]);
    pts.push([to, lerp(last[1], next[1], u)]);
  }
  return pts.map(([m, h]): Vec => [p.x(m), p.y(h)]);
};
function acid(b: DecayBuild): Element[] {
  const { step: t } = b;
  const { x, y } = ACID;
  const [run, level, trade] = [eased(t, 0.15, 1), comes(t, 2), comes(t, 3)];
  const right = x(42);
  const drawnTo = run * 12;
  return [
    ...titles(
      "After something sweet, the film turns acid, and recovers",
      "The film on the teeth of 16 adults, after a rinse with sugar water",
    ),
    card("ground", [-7.45, -3.3, 2.5, 3.0]),
    ...part("plot", [
      facets([box(x(0), y(4.5), right, y(7.5))], "#fbfaf7", {
        key: "field",
        ...BEHIND,
      }),
      ...on("high", ["7"], [x(0) - 0.2, y(7) - 0.08], "right", 0.24),
      ...on("mid", ["6"], [x(0) - 0.2, y(6) - 0.08], "right", 0.24),
      ...on("low", ["5"], [x(0) - 0.2, y(5) - 0.08], "right", 0.24),
      ...on("pH", ["pH"], [x(0) - 0.2, y(7.5) - 0.12], "right", 0.25),
      lines(
        [
          [
            [x(0), y(7.5)],
            [x(0), y(4.5)],
          ],
        ],
        0.03,
        { key: "axis", stroke: HUE.way },
      ),
      ...[0, 10, 20, 30, 40].flatMap((m) =>
        on(`m${m}`, [`${m}`], [x(m), y(4.5) - 0.3], "center", 0.24),
      ),
      ...on(
        "minutes",
        ["minutes after the rinse"],
        [x(21), -2.42],
        "center",
        0.24,
      ),
    ]),
    ...part(
      "rootLevel",
      [
        facets(
          [box(x(0), y(ROOT_FROM.low), right, y(ROOT_FROM.high))],
          HUE.dentin,
          { key: "bandRoot", opacity: 0.55, ...BEHIND },
        ),
        ...on(
          "rootIs",
          ["The root (dentin): 6.2 to 6.7"],
          [x(4), y(6.45) - 0.09],
          "left",
          0.24,
        ),
      ],
      level,
    ),
    ...part(
      "enamelLevel",
      [
        facets([box(x(0), y(4.5), right, y(ENAMEL_FROM.high))], HUE.acidPale, {
          key: "bandAcid",
          opacity: 0.6,
          ...BEHIND,
        }),
        lines(
          [ENAMEL_FROM.high, ENAMEL_FROM.low].map((h): Vec[] => [
            [x(0), y(h)],
            [right, y(h)],
          ]),
          0.03,
          { key: "limits", stroke: HUE.acid },
        ),
        ...on(
          "enamelIs",
          ["Enamel starts to dissolve:", "somewhere from 5.0 to 5.5"],
          [right - 0.12, y(5.25) + 0.1],
          "right",
          0.24,
        ),
      ],
      level,
    ),
    ...part(
      "acidity",
      [
        lines([curveOf(ACID, drawnTo)], 0.06, {
          key: "joined",
          stroke: HUE.line,
        }),
        dots(
          MEASURED.filter(([m]) => m <= drawnTo + 0.01).map(
            ([m, h]) => [x(m), y(h), 0.1] as const,
          ),
          HUE.line,
          { key: "measured" },
        ),
        ...(run > 0.99
          ? [
              path(
                P.polyline([
                  [x(12), y(5.5)],
                  [x(RESTS[0]), y(RESTS[1])],
                ]),
                {
                  key: "unmeasured",
                  fill: null,
                  stroke: HUE.line,
                  width: 0.045,
                  dash: [0.14, 0.12],
                },
              ),
              ...on(
                "lowest",
                ["5.1 at 7 minutes"],
                [x(8.2), y(4.78)],
                "left",
                0.24,
              ),
              ...on(
                "backAt",
                ["5.5 at 12 minutes"],
                [x(12.9), y(5.28)],
                "left",
                0.24,
              ),
              ...on(
                "rest",
                ["Not yet back to 7 at 30 minutes"],
                [right - 0.12, y(7.18)],
                "right",
                0.24,
              ),
            ]
          : []),
      ],
      1,
    ),
    ...part(
      "trade",
      [
        facets([box(x(0), -3.2, right, -2.68)], HUE.enamel, {
          key: "enamelBody",
          ...BEHIND,
        }),
        lines(
          [
            [
              [x(0), -2.68],
              [right, -2.68],
            ],
          ],
          0.03,
          { key: "enamelRim", stroke: HUE.enamelRim },
        ),
        ...[FALLS + 1.3, 10.7].map((m, i) =>
          arrow(
            `leaving${i}`,
            [
              [x(m), -3.12],
              [x(m), -2.76],
            ],
            HUE.mineral,
            0.05,
          ),
        ),
        ...[14, 17.5, 37, 40.5].map((m, i) =>
          arrow(
            `entering${i}`,
            [
              [x(m), -2.76],
              [x(m), -3.12],
            ],
            HUE.mineral,
            0.05,
          ),
        ),
        ...on("leave", ["leave"], [x(5.2), -3.02], "right", 0.24),
        ...on(
          "enter",
          ["minerals go back into enamel"],
          [x(27.25), -3.02],
          "center",
          0.24,
        ),
      ],
      trade,
    ),
    ...told(
      t,
      [
        [
          "The lower the pH, the more",
          "acid. This film rests near 7,",
          "which is neutral.",
        ],
        [
          "Dots are measured averages.",
          "The rest is drawn between.",
          "Where two teeth meet it falls",
          "lower and lasts longer.",
        ],
        [
          "No one level fits everybody.",
          "With less calcium and",
          "phosphate in the spit it is",
          "higher, with fluoride lower.",
        ],
        [
          "Below it minerals leave, and",
          "above it they go back. The",
          "arrows take 5.5 as the level.",
        ],
      ],
      [2.8, 2.72],
      0.27,
    ),
  ];
}

// ----- How often --------------------------------------------------------------------

/** From 8 in the morning to 8 at night. */
const DAY = { from: -5.9, to: 7.3, hours: 12 } as const;
const hourAt = (h: number): number => lerp(DAY.from, DAY.to, h / DAY.hours);
/** One rinse's fall and recovery, begun so many hours in. */
const dip = (h: number, y: (pH: number) => number): Vec[] =>
  [...MEASURED, RESTS].map(([m, pH]) => [hourAt(h + m / 60), y(pH)]);
/** The part of it that is more acid than 5.5. */
const acidPart = (h: number, y: (pH: number) => number): Vec[] => [
  [hourAt(h + FALLS / 60), y(5.5)],
  [hourAt(h + 7 / 60), y(5.1)],
  [hourAt(h + 12 / 60), y(5.5)],
];
const SIP_AT = Array.from({ length: SIPS }, (_, i) => 1 + i * 2);
const minutes = (n: number): string => {
  const half = Math.round(n * 2) / 2;
  return half % 1 === 0 ? `${half}` : `${Math.floor(half)}½`;
};
function dayRow(
  key: string,
  hours: readonly number[],
  low: number,
  k: number,
  says: string,
  time: string,
): Element[] {
  const y = (pH: number): number => low + ((pH - 4.9) / 2.3) * 1.0;
  return part(
    key,
    [
      facets([box(DAY.from, low, DAY.to, low + 1.0)], HUE.card, {
        key: "field",
        ...BEHIND,
      }),
      facets([box(DAY.from, low, DAY.to, y(5.5))], HUE.acidPale, {
        key: "bandAcid",
        ...BEHIND,
      }),
      facets(
        hours.map((h) => acidPart(h, y)),
        HUE.acid,
        { key: "spell", ...BEHIND },
      ),
      lines(
        [
          [
            [DAY.from, y(7)],
            ...hours.flatMap((h) => dip(h, y)),
            [DAY.to, y(7)],
          ],
        ],
        0.04,
        { key: "joined", stroke: HUE.line },
      ),
      ...small(
        "seven",
        ["pH 7"],
        [DAY.from - 0.12, y(7) - 0.08],
        "right",
        0.24,
      ),
      ...small(
        "level",
        ["5.5"],
        [DAY.from - 0.12, y(5.5) - 0.08],
        "right",
        0.24,
      ),
      word("says", says, [-7.45, low + 1.2], 0.27, "left"),
      word("time", time, [DAY.to, low + 1.2], 0.27, "right"),
    ],
    k,
  );
}
function often(b: DecayBuild): Element[] {
  const { step: t } = b;
  const [sips, table] = [comes(t, 1), comes(t, 2)];
  const col = (i: number): number => -2.0 + i * 0.95;
  return [
    ...titles(
      "The same sugar, at once and in sips",
      "Worked out from the measured fall in pH, not measured. From 8 in the morning to 8 at night",
    ),
    ...dayRow(
      "atOnce",
      [4],
      1.62,
      1,
      "All at once, at noon",
      `below 5.5 for about ${minutes(BELOW)} minutes`,
    ),
    ...dayRow(
      "inSips",
      SIP_AT,
      -0.02,
      sips,
      `In ${SIPS} sips, one every two hours`,
      `about ${minutes(BELOW * SIPS)} minutes in all, if each sip does the same`,
    ),
    ...part(
      "tried",
      [
        card("ground", [-7.45, -3.3, 2.75, -0.45]),
        ...on(
          "head",
          [
            "Measured: the same sugar drink, taken once or in up to 10 parts a day",
          ],
          [-7.25, -0.85],
          "left",
          0.25,
        ),
        ...on("times", ["times a day"], [-2.6, -1.35], "right", 0.24),
        ...DRUNK.times.flatMap((n, i) =>
          on(`n${n}`, [`${n}`], [col(i), -1.35], "center", 0.25),
        ),
        ...on(
          "without",
          ["toothpaste without fluoride"],
          [-2.6, -1.87],
          "right",
          0.24,
        ),
        ...on(
          "with",
          ["toothpaste with fluoride"],
          [-2.6, -2.39],
          "right",
          0.24,
        ),
        ...(["without", "with"] as const).flatMap((row, j) =>
          ([0, 1, 2] as const).flatMap((kind) =>
            tiles(
              `${row}${kind}`,
              DRUNK[row].flatMap((v, i): Vec[] =>
                v === kind ? [[col(i), -1.79 - j * 0.52]] : [],
              ),
              kind,
            ),
          ),
        ),
        ...tiles("k0", [[-7.1, -2.98]], 0),
        ...on("k0Is", ["no clear loss"], [-6.85, -3.07], "left", 0.24),
        ...tiles("k2", [[-5.1, -2.98]], 2),
        ...on("k2Is", ["enamel lost minerals"], [-4.85, -3.07], "left", 0.24),
        ...tiles("k1", [[-2.1, -2.98]], 1),
        ...on(
          "k1Is",
          ["some lost, may be chance"],
          [-1.85, -3.07],
          "left",
          0.24,
        ),
      ],
      table,
    ),
    ...lit(
      "also",
      table,
      small(
        "t",
        [
          "Eight people wore pieces of enamel",
          "in the mouth for 5 days at a time.",
          "",
          "How much counts too: people who",
          "eat less sugar have less decay.",
        ],
        [3.0, -0.85],
        "left",
        0.25,
      ),
    ),
  ];
}
/** A bit of enamel: whole, with a loss that may be chance, or with one. */
function tiles(key: string, at: readonly Vec[], kind: 0 | 1 | 2): Element[] {
  const [w, h] = [0.17, 0.15];
  const all = at.flatMap(([x, y]) =>
    [-1, 0, 1].flatMap((i) =>
      [1, -1].map((j): { p: Vec; top: boolean; i: number } => ({
        p: [x + i * 0.105, y + j * 0.065],
        top: j === 1,
        i,
      })),
    ),
  );
  const lost = all.filter(
    ({ top, i }) =>
      (kind === 2 && (top || i === 0)) || (kind === 1 && top && i === 0),
  );
  return at.length === 0
    ? []
    : [
        facets(
          at.map(([x, y]) => box(x - w, y - h, x + w, y + h)),
          HUE.enamel,
          { key: `${key}Tile`, ...BEHIND },
        ),
        lines(
          at.map(([x, y]) => {
            const b = box(x - w, y - h, x + w, y + h);
            return [...b, b[0]!];
          }),
          0.02,
          { key: `${key}TileRim`, stroke: HUE.goneRim },
        ),
        ...mineral(
          `${key}Kept`,
          all.filter((a) => !lost.includes(a)).map(({ p }) => p),
          0.045,
        ),
        ...holes(
          `${key}Lost`,
          lost.map(({ p }) => p),
          0.042,
        ),
      ];
}

// ----- Fluoride ---------------------------------------------------------------------

const BOX = { y0: -0.35, y1: 2.95, surface: 1.45 } as const;
const SIDE = [
  [-7.45, -0.2],
  [0.2, 7.45],
] as const;
const crystal = (s: 0 | 1): Vec[] =>
  rowsOf([SIDE[s][0] + 0.45, -0.15, SIDE[s][1] - 0.45, 1.27], 0.42);
/** The rows in from the surface that a place is: 0 at it. */
const rowIn = (p: Vec): number => Math.round((1.27 - p[1]) / (0.42 * 0.86));
const taken = (s: 0 | 1): number[] =>
  crystal(s).flatMap((p, i) => {
    const r = rowIn(p);
    const h = hashed(i, 21 + s);
    return (s === 0 ? r === 0 || (r === 1 && h > 0.35) : r === 0 && h > 0.62)
      ? [i]
      : [];
  });
const regained = (s: 0 | 1): Set<number> => {
  const all = taken(s);
  const p = crystal(s);
  return new Set(
    s === 1 ? all : all.filter((i) => rowIn(p[i]!) > 0 || hashed(i, 5) > 0.8),
  );
};
/** Fluoride on the crystal's face, over every other place. */
const onFace: readonly Vec[] = crystal(1)
  .filter((p) => rowIn(p) === 0)
  .filter((_, i) => i % 2 === 0)
  .map((p) => [p[0], BOX.surface]);
function crystalSide(s: 0 | 1, t: number): Element[] {
  const [x0, x1] = SIDE[s];
  const all = crystal(s);
  const went = new Set(taken(s));
  const back = regained(s);
  const [out, home] = [eased(t, 0.1, 1), eased(t, 1.2, 2)];
  const acidK = 1 - eased(t, 1, 1.5);
  const away = (i: number, p: Vec): Vec => [
    p[0] + (hashed(i, 31) - 0.5) * 0.12,
    2.0 + rowIn(p) * 0.3 + (hashed(i, 32) - 0.5) * 0.06,
  ];
  const near: readonly Vec[] = Array.from({ length: 11 }, (_, i): Vec => [
    lerp(x0 + 0.65, x1 - 0.65, i / 10),
    1.63 + (i % 2) * 0.09,
  ]);
  return part(s === 0 ? "without" : "with", [
    card("ground", [x0, BOX.y0, x1, BOX.y1]),
    facets([box(x0, BOX.surface, x1, BOX.y1)], HUE.spit, {
      key: "water",
      ...BEHIND,
    }),
    facets([box(x0, BOX.y0, x1, BOX.surface)], HUE.enamel, {
      key: "enamelBody",
      ...BEHIND,
    }),
    ...(out > 0.01
      ? holes(
          "places",
          all.filter((_, i) => went.has(i)),
          0.1,
        )
      : []),
    ...mineral(
      "kept",
      all.filter((_, i) => !went.has(i)),
      0.105,
    ),
    ...mineral(
      "moving",
      all.flatMap((p, i) =>
        went.has(i)
          ? [at2(p, away(i, p), out * (back.has(i) ? 1 - home : 1))]
          : [],
      ),
      0.105,
    ),
    ...lit("acid", acidK, [
      dots(
        near.map(([x, y]) => [x, y, 0.07] as const),
        HUE.acid,
        { key: "drops", ...BEHIND },
      ),
    ]),
    ...(s === 1
      ? [
          dots(
            [
              ...onFace.map((p) => [p[0], p[1], 0.075] as const),
              ...all.flatMap((p, i) =>
                went.has(i) && home > 0.99
                  ? [[p[0] + 0.1, p[1] + 0.1, 0.06] as const]
                  : [],
              ),
            ],
            HUE.fluoride,
            { key: "fluorides", ...BEHIND },
          ),
        ]
      : []),
    ...on(
      "name",
      [s === 0 ? "without fluoride" : "with a little fluoride at the surface"],
      [(x0 + x1) / 2, 2.62],
    ),
  ]);
}
function fluoride(b: DecayBuild): Element[] {
  const { step: t } = b;
  return [
    ...titles(
      "What fluoride does",
      "The face of a crystal in enamel. How much leaves shows which is more, and isn't a count",
    ),
    ...crystalSide(0, t),
    ...crystalSide(1, t),
    ...part("key", [
      dots([[-7.3, -0.72, 0.09]], HUE.mineral, { key: "k0" }),
      ...small("k0Is", ["minerals"], [-7.1, -0.81]),
      dots([[-5.6, -0.72, 0.075]], HUE.acid, { key: "k1" }),
      ...small("k1Is", ["acid"], [-5.42, -0.81]),
      dots([[-4.45, -0.72, 0.075]], HUE.fluoride, { key: "k2" }),
      ...small("k2Is", ["fluoride"], [-4.27, -0.81]),
    ]),
    ...told(
      t,
      [
        [
          "A little fluoride, from water or toothpaste, stays",
          "in the spit and the film, and reaches the enamel.",
        ],
        ["At the crystals' surface it lets acid take less."],
        [
          "As the acid passes it helps minerals go back. What",
          "forms has fluoride in it, and dissolves less easily.",
        ],
      ],
      [-7.45, -1.35],
      0.265,
    ),
    ...lit(
      "settled",
      comes(t, 3),
      small(
        "t",
        [
          "Mineral with all the fluoride it can hold starts to",
          "dissolve near pH 4.5, and enamel near 5.5. Teeth get",
          "only a little of the way, at the crystals' surface.",
          "",
          "Settled: in 55 studies in children and teenagers,",
          "toothpaste with fluoride left less decay than",
          "toothpaste without it.",
        ],
        [0.2, -0.81],
        "left",
        0.265,
      ),
    ),
  ];
}

// ----- The turning point --------------------------------------------------------------

const PANEL = { w: 3.95, gap: 1.3, y0: -0.75, y1: 2.45, surface: 1.6 } as const;
const panelAt = (n: number): number => -7.45 + n * (PANEL.w + PANEL.gap);
/** How much of a spot a place is in, 1 in its middle and 0 out of it. */
const inSpot = (x: number, y: number): number =>
  y > 1.3 ? 0 : clamp(1.25 - Math.hypot(x / 1.25, (y - 0.75) / 0.72));
const CRATER: readonly Vec[] = [
  [-1.15, PANEL.surface],
  [-0.95, 1.15],
  [-0.62, 0.55],
  [-0.2, 0.28],
  [0.25, 0.3],
  [0.68, 0.6],
  [0.95, 1.2],
  [1.15, PANEL.surface],
];
function surfacePanel(n: 0 | 1 | 2): Element[] {
  const x0 = panelAt(n);
  const c = x0 + PANEL.w / 2;
  const places = rowsOf([-1.8, -0.6, 1.8, 1.44], 0.3);
  const depth = (x: number): number => {
    const i = CRATER.findIndex(
      (p, k) => p[0] <= x && x <= (CRATER[k + 1]?.[0] ?? -9),
    );
    if (i < 0) {
      return PANEL.surface;
    }
    const [a, z2] = [CRATER[i]!, CRATER[i + 1]!];
    return lerp(a[1], z2[1], (x - a[0]) / (z2[0] - a[0]));
  };
  const there = places.filter(
    ([x, y]) => n < 2 || y < Math.min(depth(x - 0.13), depth(x + 0.13)) - 0.1,
  );
  const lost = there.filter(([x, y], i) =>
    n === 0 ? false : hashed(i, 41) < inSpot(x, y) * (n === 1 ? 1.1 : 0.75),
  );
  const put = (p: Vec): Vec => [c + p[0], p[1]];
  const bugs = [
    ...germs([-1.9, PANEL.surface + 0.05, 1.9, 2.1], 0.1, 50 + n),
    ...(n === 2 ? germs([-0.72, 0.95, 0.72, 1.6], 0.1, 60) : []),
    ...(n === 2
      ? ([
          [-0.12, 0.62],
          [0.08, 0.6],
        ] as Vec[])
      : []),
  ];
  return [
    card("ground", [x0, PANEL.y0, x0 + PANEL.w, PANEL.y1], HUE.spit),
    facets([box(x0, PANEL.surface, x0 + PANEL.w, 2.15)], HUE.film, {
      key: "glue",
      ...BEHIND,
    }),
    facets([box(x0, PANEL.y0, x0 + PANEL.w, PANEL.surface)], HUE.enamel, {
      key: "enamelBody",
      ...BEHIND,
    }),
    ...(n === 2
      ? [
          facets([through(CRATER.map(put))], HUE.film, {
            key: "inside",
            ...BEHIND,
          }),
          strokes([CRATER.map(put)], HUE.decay, 0.05, { key: "wall" }),
        ]
      : []),
    ...holes("places", lost.map(put), 0.08),
    ...mineral("kept", there.filter((p) => !lost.includes(p)).map(put), 0.085),
    ...germsDrawn(bugs.map(put), 0.1),
  ];
}
const PANELS = [
  { key: "sound", name: "sound enamel" },
  { key: "whiteSpot", name: "a white spot" },
  { key: "openHole", name: "a hole" },
] as const;
function turn(b: DecayBuild): Element[] {
  const { step: t } = b;
  const shown = [1, comes(t, 1), comes(t, 3)];
  const gap = (n: number): [number, number] => [
    panelAt(n) + PANEL.w + 0.14,
    panelAt(n + 1) - 0.14,
  ];
  const [a, z2] = [gap(0), gap(1)];
  const m = (z2[0] + z2[1]) / 2;
  const under = -1.2;
  return [
    ...titles(
      "Where decay can still turn back",
      "Enamel at its surface, with the film on it. Blue is mineral",
    ),
    ...PANELS.flatMap((p, n) =>
      part(p.key, surfacePanel(n as 0 | 1 | 2), shown[n]),
    ),
    ...PANELS.flatMap((p, n) =>
      lit(`${p.key}Is`, shown[n]!, [
        word("name", p.name, [panelAt(n) + PANEL.w / 2, 2.62], 0.28),
      ]),
    ),
    ...part(
      "spotForms",
      [
        arrow(
          "way",
          [
            [a[0], 1.25],
            [a[1], 1.25],
          ],
          HUE.way,
          0.06,
        ),
        ...small(
          "t",
          ["minerals", "leave"],
          [(a[0] + a[1]) / 2, 1.85],
          "center",
          0.24,
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "heals",
      [
        arrow(
          "way",
          [
            [a[1], 0.25],
            [a[0], 0.25],
          ],
          HUE.way,
          0.06,
        ),
        ...small(
          "t",
          ["minerals", "go back"],
          [(a[0] + a[1]) / 2, -0.15],
          "center",
          0.24,
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "turningPoint",
      [
        arrow(
          "way",
          [
            [z2[0], 1.25],
            [z2[1], 1.25],
          ],
          HUE.way,
          0.06,
        ),
        ...small("t", ["surface", "breaks"], [m, 1.85], "center", 0.24),
        ...small("u", ["no way", "back"], [m, 0.6], "center", 0.24),
        ...small("name", ["the turning", "point"], [m, 2.95], "center", 0.24),
      ],
      comes(t, 3),
    ),
    ...small(
      "soundSays",
      ["Minerals go out and back", "in, and it comes out even."],
      [panelAt(0), under],
    ),
    ...lit(
      "spotSays",
      comes(t, 1),
      small(
        "t",
        [
          "Minerals have gone from just",
          "under the surface, which is",
          "still whole. It looks chalky,",
          "and doesn't hurt.",
        ],
        [panelAt(1), under],
      ),
    ),
    ...lit(
      "healSays",
      comes(t, 2),
      small(
        "t",
        [
          "A spot can heal. In small",
          "children 23 of 100 teeth with",
          "early decay were sound again",
          "18 months later.",
        ],
        [panelAt(0), under - 0.93],
      ),
    ),
    ...lit(
      "holeSays",
      comes(t, 3),
      small(
        "t",
        [
          "The surface has given way, and",
          "the film sits inside. It can be",
          "stopped, but it doesn't close",
          "by itself.",
        ],
        [panelAt(2), under],
      ),
    ),
    ...lit(
      "howMany",
      comes(t, 3),
      small(
        "t",
        [
          "Most early spots didn't become holes in 4 years: of the faintest",
          "19 in 100 did, and of plainer ones 32 in 100 (338 children).",
        ],
        [panelAt(1), -2.93],
      ),
    ),
  ];
}

// ----- Why it hurts -------------------------------------------------------------------

const CUT = {
  x0: -7.45,
  x1: 0.35,
  top: 3.0,
  enamel: 2.35,
  dentin: 0.95,
  pulp: -1.85,
  low: -3.3,
} as const;
const PIPES = Array.from({ length: 14 }, (_, i) => -5.8 + i * 0.45);
/** The hole at each step, in this cut: in the enamel, through to the dentin, and to the pulp. */
const PIT_AT: readonly (readonly Vec[])[] = [
  [
    [-4.2, CUT.enamel],
    [-4.08, 2.0],
    [-3.85, 1.72],
    [-3.55, 1.62],
    [-3.25, 1.72],
    [-3.02, 2.0],
    [-2.9, CUT.enamel],
  ],
  [
    [-4.3, CUT.enamel],
    [-4.2, 1.35],
    [-4.45, 0.62],
    [-3.55, 0.25],
    [-2.65, 0.62],
    [-2.9, 1.35],
    [-2.8, CUT.enamel],
  ],
  [
    [-4.5, CUT.enamel],
    [-4.5, 1.4],
    [-4.85, 0.1],
    [-3.55, -1.85],
    [-2.25, 0.1],
    [-2.6, 1.4],
    [-2.6, CUT.enamel],
  ],
];
const pitAt = (t: number): Vec[] => {
  const i = Math.min(1, Math.floor(t));
  return through(
    PIT_AT[i]!.map((p, k) => at2(p, PIT_AT[i + 1]![k]!, t - i)),
    14,
  );
};
function pain(b: DecayBuild): Element[] {
  const { step: t } = b;
  const { x0, x1 } = CUT;
  const sore = eased(t, 1.2, 2);
  const pit = pitAt(t);
  const swell = 0.1 * sore;
  const open = PIPES.filter((x) => Math.abs(x + 3.55) < 0.8);
  const roots = [-5.35, -4.0, -2.65, -1.3];
  return [
    ...titles(
      "Why a decayed tooth hurts, when it does",
      "A tooth's layers, from the outside in",
    ),
    card("ground", [x0, CUT.low, x1, CUT.top], HUE.mouth),
    ...part("enamel", [
      facets([box(x0, CUT.dentin, x1, CUT.enamel)], HUE.enamel, {
        key: "enamelBody",
        ...BEHIND,
      }),
      lines(
        [
          [
            [x0, CUT.enamel],
            [x1, CUT.enamel],
          ],
        ],
        0.035,
        { key: "enamelRim", stroke: HUE.enamelRim },
      ),
    ]),
    ...part("dentin", [
      facets([box(x0, CUT.pulp, x1, CUT.dentin)], HUE.dentin, {
        key: "dentinBody",
        ...BEHIND,
      }),
    ]),
    ...part("dentinTubes", [
      lines(
        PIPES.map((x): Vec[] => [
          [x, CUT.dentin - 0.04],
          [x, CUT.pulp],
        ]),
        0.1,
        { key: "bore", stroke: HUE.dentinRim, cap: "butt" },
      ),
      lines(
        PIPES.map((x): Vec[] => [
          [x, CUT.dentin - 0.06],
          [x, CUT.pulp],
        ]),
        0.05,
        { key: "fluid", stroke: HUE.fluid, cap: "butt" },
      ),
    ]),
    ...part("pulp", [
      facets([box(x0, CUT.low, x1, CUT.pulp)], mix(HUE.pulp, HUE.sore, sore), {
        key: "flesh",
        ...BEHIND,
      }),
    ]),
    ...part("nerves", [
      strokes(
        roots.flatMap((x, i): Vec[][] => [
          [
            [x + 0.35, CUT.low + 0.05],
            [x + 0.1, -2.75],
            [x, -2.35],
          ],
          ...[-1, 0, 1].map((s): Vec[] => {
            const to = PIPES.reduce((p, q) =>
              Math.abs(q - (x + s * 0.45)) < Math.abs(p - (x + s * 0.45))
                ? q
                : p,
            );
            return [
              [x, -2.35],
              [lerp(x, to, 0.7), -2.1],
              [to, -1.6 + (i % 2) * 0.05],
            ];
          }),
        ]),
        HUE.nerve,
        0.06,
        { key: "fibers" },
      ),
    ]),
    ...part(
      "shift",
      open.flatMap((x, i) =>
        [-0.35, -1.15].map((to, k) =>
          arrow(
            `way${i}${k}`,
            [
              [x + 0.225, -0.75],
              [x + 0.225, to],
            ],
            HUE.fluid,
            0.045,
          ),
        ),
      ),
      eased(t, 0.6, 1) * (1 - eased(t, 1.05, 1.4)),
    ),
    ...part("decay", [facets([pit], HUE.decay, { key: "rot", ...BEHIND })]),
    ...part(
      "pressure",
      [-6.15, -4.6, -3.25, -1.9, -0.5].map((x, i) =>
        arrow(
          `push${i}`,
          [
            [x, -2.95],
            [x, -2.25 + swell],
          ],
          HUE.gone,
          0.055,
        ),
      ),
      sore,
    ),
    ...on("enamelIs", ["enamel"], [-7.3, 1.55], "left"),
    ...on("dentinIs", ["dentin"], [-7.3, -0.5], "left"),
    ...on("pulpIs", ["pulp"], [-7.3, -2.65], "left", 0.25, onPulp(sore)),
    ...told(
      t,
      [
        [
          "Enamel has no nerves in it. So early",
          "decay usually doesn't hurt at all, and a",
          "tooth can have a hole and feel fine.",
        ],
        [
          "Dentin is full of tiny tubes with fluid in",
          "them. Where it lies open, cold, sweet or",
          "a puff of air moves the fluid, and nerves",
          "at the inner ends answer: a short, sharp",
          "pain.",
        ],
        [
          "Near the pulp, decay sets off inflammation.",
          "The pulp swells, and its walls don't give.",
          "The pressure, drawn as white arrows, sets",
          "off the nerves, and it can ache by itself.",
        ],
      ],
      [0.7, 2.72],
      0.29,
    ),
  ];
}

// ----- The component --------------------------------------------------------------------

const VIEW: Readonly<Record<DecayView, (b: DecayBuild) => readonly Element[]>> =
  { stages, film, acid, often, fluoride, turn, pain };
const SILHOUETTE: Readonly<Record<DecayView, readonly string[]>> = {
  stages: ["dentin", "enamel"],
  film: ["enamel"],
  acid: ["plot"],
  often: ["atOnce"],
  fluoride: ["without", "with"],
  turn: ["sound"],
  pain: ["enamel", "dentin", "pulp"],
};
const INKED = [
  "flesh",
  "rot",
  "chalk",
  "cells",
  "kept",
  "moving",
  "field",
  "enamelBody",
] as const;
export const drawToothDecay = (b: DecayBuild): Element[] => [
  group(
    { key: "decays", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const DECAY_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function decayAnchors(b: DecayBuild): Record<string, Vec> {
  const { step: t } = b;
  const big = (x: number, y: number): Vec => bigAt([[x, y]])[0]!;
  switch (b.shows) {
    case "stages":
      return {
        enamel: big(-5.6, 3.4),
        dentin: big(3.9, 1.2),
        pulp: big(0, 0.4),
        gum: big(-5.6, -1.8),
        ...(t > 0.3 && t < 1.5 ? { spot: big(0, 5) } : {}),
        ...(t > 1.1 ? { decay: big(0, 5.1) } : {}),
        ...(t > 1.3 ? { turningPoint: [3.35, 0.62] as Vec } : {}),
      };
    case "film":
      return {
        spit: [-4, 2.75],
        biofilm: [-0.5, 1.5],
        enamel: [-7.1, -2.6],
        minerals: IN_ENAMEL.at(-1)!,
        ...(t > 0.3 && t < 1.9 ? { sugar: sugarAt(3, eased(t, 0.35, 1)) } : {}),
        ...(t > 0.7 && t < 2.4 ? { acid: ACIDS[7]! } : {}),
      };
    case "acid":
      return {
        plot: [ACID.x(0), ACID.y(7.5)],
        acidity: [ACID.x(0), ACID.y(7)],
        ...(t > 1.3
          ? {
              enamelLevel: [ACID.x(42), ACID.y(5.5)] as Vec,
              rootLevel: [ACID.x(42), ACID.y(6.7)] as Vec,
            }
          : {}),
        ...(t > 2.3 ? { trade: [ACID.x(42), -3.0] as Vec } : {}),
      };
    case "often":
      return {
        atOnce: [DAY.from, 2.7],
        ...(t > 0.3 ? { inSips: [DAY.from, 1.05] as Vec } : {}),
        ...(t > 1.3 ? { tried: [2.75, -1.6] as Vec } : {}),
      };
    case "fluoride":
      return { without: [-3.8, 2.55], with: [3.8, 2.55] };
    case "turn":
      return {
        sound: [panelAt(0) + PANEL.w / 2, PANEL.y1],
        ...(t > 0.3
          ? {
              whiteSpot: [panelAt(1) + PANEL.w / 2, 0.75] as Vec,
              spotForms: [panelAt(1) - PANEL.gap / 2, 1.25] as Vec,
            }
          : {}),
        ...(t > 1.3
          ? { heals: [panelAt(1) - PANEL.gap / 2, 0.25] as Vec }
          : {}),
        ...(t > 2.3
          ? {
              openHole: [panelAt(2) + PANEL.w / 2, 0.7] as Vec,
              turningPoint: [panelAt(2) - PANEL.gap / 2, 1.25] as Vec,
            }
          : {}),
      };
    default:
      return {
        enamel: [-0.3, 1.6],
        dentin: [-0.1, -0.4],
        dentinTubes: [PIPES.at(-1)!, 0.2],
        pulp: [-0.1, -2.9],
        nerves: [-5.35, -2.35],
        decay: [-3.55, 1.9],
        ...(t > 0.7 && t < 1.3 ? { shift: [-3.4, -0.6] as Vec } : {}),
        ...(t > 1.6 ? { pressure: [-3.25, -2.6] as Vec } : {}),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  enamel: `${IN("stages")}, the default, and with "film" and "pain"`,
  dentin: `${IN("stages")}, the default, and with "pain"`,
  pulp: `${IN("stages")}, the default, and with "pain"`,
  gum: `${IN("stages")}, the default`,
  spot: `${IN("stages")}, the default, at step 1`,
  decay: `${IN("stages")}, the default, from step 2, and with "pain"`,
  turningPoint: `${IN("stages")}, the default, from step 2, and with "turn" at step 3`,
  spit: IN("film"),
  biofilm: IN("film"),
  minerals: IN("film"),
  sugar: `${IN("film")} at step 1`,
  acid: `${IN("film")} at steps 1 and 2`,
  plot: IN("acid"),
  acidity: IN("acid"),
  enamelLevel: `${IN("acid")} from step 2`,
  rootLevel: `${IN("acid")} from step 2`,
  trade: `${IN("acid")} at step 3`,
  atOnce: IN("often"),
  inSips: `${IN("often")} from step 1`,
  tried: `${IN("often")} at step 2`,
  without: IN("fluoride"),
  with: IN("fluoride"),
  sound: IN("turn"),
  whiteSpot: `${IN("turn")} from step 1`,
  spotForms: `${IN("turn")} from step 1`,
  heals: `${IN("turn")} from step 2`,
  openHole: `${IN("turn")} at step 3`,
  dentinTubes: IN("pain"),
  nerves: IN("pain"),
  shift: `${IN("pain")} at step 1`,
  pressure: `${IN("pain")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "stages" a tooth as it decays; "film" how sugar becomes acid, and acid takes minerals; "acid" how acid the film gets, minute by minute; "often" the same sugar at once and in sips; "fluoride" what fluoride does; "turn" the spot that can heal and the hole that can't close; "pain" why it hurts. */
  shows: z.enum(DECAY_VIEWS).default("stages"),
  /** "stages": 0 sound, 1 a white spot, 2 a hole, 3 into the dentin, 4 to the pulp. "film": 0 the film, 1 sugar becomes acid, 2 minerals leave, 3 they go back. "acid": 0 pH, 1 as measured, 2 where enamel and root start to dissolve, 3 minerals out and back. "often": 0 at once, 1 in sips, 2 what was measured. "fluoride": 0 both sides, 1 acid comes, 2 minerals go back, 3 what is settled. "turn": 0 sound, 1 the spot, 2 it can heal, 3 the hole. "pain": 0 none, 1 cold and sweet, 2 the ache. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): DecayBuild {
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

export const ToothDecay = component({
  describe:
    "How a tooth decays: bacteria make acid from sugar, acid takes minerals from the enamel, and spit puts them back; the white spot that can heal, the hole that can't close, fluoride, and why it hurts.",
  props,
  presets: "asset",
  render: (p: Props) => drawToothDecay(buildOf(p)),
  anchors: (p: Props) => decayAnchors(buildOf(p)),
  bounds: () => DECAY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawToothDecay(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
