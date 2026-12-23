/**
 * Ecological succession: the ground a glacier has bared since 1890, six
 * places in a row from the ice to the oldest, cut open to their soil.
 * "course" runs through the years the ice left each. Everything at a
 * place follows from how long it has been bare: its plants, how deep
 * its soil is, the nitrogen in it (notebooks/assets.md, "Ecological
 * succession").
 */

import { silhouetteOf } from "./anatomy.ts";
import { rounded } from "./arthropod.ts";
import { lined } from "./cell-draw.ts";
import { TAU, dots, facets, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { borrowed, n2 } from "./cycle-place.ts";
import { INK, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Plant } from "./plant.ts";
import { band, hashed, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/**
 * The six places, from the oldest: the year the ice left each, 125, 85,
 * 57, 45, 35 and 15 years before they were measured in 2015 (Yang and
 * others 2021, table 1). They lie along 2 km of the valley and are drawn
 * side by side, not by how far apart they are.
 */
export const PLACES = [
  { bared: 1890, x: 4.72, half: 1.5 },
  { bared: 1930, x: 2.16, half: 1.03 },
  { bared: 1958, x: 0.24, half: 0.85 },
  { bared: 1970, x: -1.42, half: 0.77 },
  { bared: 1980, x: -2.93, half: 0.7 },
  { bared: 2000, x: -4.32, half: 0.65 },
] as const;
export const MEASURED = 2015;
/** The year at each count: each year the ice left a place, and then the year they were measured. */
export const YEARS: readonly number[] = [
  ...PLACES.map((p) => p.bared),
  MEASURED,
];
export const LAST = YEARS.length - 1;

export function yearAt(course: number): number {
  const i = Math.min(LAST - 1, Math.floor(course));
  return lerp(YEARS[i]!, YEARS[i + 1]!, course - i);
}

/** The soil's two layers by age, in centimeters: litter part rotted, over humus (Yang and others 2021, table 1). */
export const litterAt = rounded([
  [0, 0],
  [15, 0.8],
  [35, 1.1],
  [45, 1.4],
  [57, 1.8],
  [85, 2.3],
  [125, 3.6],
]);
export const humusAt = rounded([
  [0, 0],
  [15, 0],
  [35, 1.8],
  [45, 2.6],
  [57, 3.8],
  [85, 4.6],
  [125, 5.4],
]);
export const soilAt = (age: number): number =>
  age <= 0 ? 0 : litterAt(age) + humusAt(age);
/** The nitrogen in that soil by age, in grams under a square meter (their table 2, a tenth of its kilograms per hectare). */
const nitrogen = rounded([
  [0, 0],
  [15, 0.4],
  [35, 135.8],
  [45, 183.6],
  [57, 249.9],
  [85, 268.8],
  [125, 486],
]);
export const nitrogenAt = (age: number): number =>
  age <= 0 ? 0 : nitrogen(age);
/** What one dot stands for, in those grams. */
export const DOT = 10;
export const dotsAt = (age: number): number =>
  Math.round(nitrogenAt(age) / DOT);

/**
 * How much of the ground the trees' and shrubs' crowns cover, each kind's
 * share added (Basdediós and others 2021).
 */
const cover = rounded([
  [0, 0],
  [37, 0.35],
  [47, 0.5],
  [59, 0.8],
  [127, 0.8],
]);
export const coverAt = (age: number): number => (age <= 0 ? 0 : cover(age));
/**
 * How much of it moss covers: little at 4 years, 79% at 29, 30% at 39,
 * under the densest thicket, and 93% at 89 (Deng and others 2025).
 */
const moss = rounded([
  [0, 0],
  [4, 0.05],
  [29, 0.787],
  [39, 0.302],
  [89, 0.929],
  [129, 0.9],
]);
export const mossAt = (age: number): number => (age <= 0 ? 0 : moss(age));

/** How tall each kind stands by a place's age, in meters. Which kinds stand is measured, their heights are judged (the spec's notes). */
export const TALL = {
  vetch: rounded([
    [2, 0],
    [12, 0.4],
    [60, 0.4],
  ]),
  buckthorn: rounded([
    [3, 0],
    [15, 2.4],
    [37, 5.3],
    [60, 5.8],
  ]),
  poplar: rounded([
    [10, 0],
    [15, 1],
    [35, 7],
    [45, 13],
    [57, 18],
    [85, 23],
    [125, 24],
  ]),
  fir: rounded([
    [36, 0],
    [45, 1.1],
    [57, 5],
    [85, 18],
    [125, 30],
  ]),
} as const;
type Kind = keyof typeof TALL;

// ----- Where things stand ----------------------------------------------------------------------

export const W = 6.4;
export const TOP = 3.95;
export const FLOOR = -2.95;
/** The picture's edge. */
export const PANEL = P.rect(-W, FLOOR, 2 * W, TOP - FLOOR, 0.18);
/** The ground's level. */
export const GROUND = -0.5;
/** Units to a centimeter of soil. */
export const DEEP = 0.15;
/**
 * How tall a plant is drawn: by the square root of its height, so that
 * an herb of 40 cm and a fir of 30 m can stand in one picture.
 */
export const drawnTall = (meters: number): number =>
  0.6 * Math.sqrt(Math.max(0, meters));

const HUES = {
  skyHigh: "#8fbddd",
  skyLow: "#dcebec",
  far: "#a9bfd0",
  farther: "#c2d2dd",
  snow: "#f4f8fa",
  ice: "#e3f1f7",
  iceLow: "#a5cfe3",
  crack: "#6fa9c9",
  grit: "#7f786d",
  till: "#b6aa97",
  stone: "#8f8779",
  stoneLit: "#cfc6b5",
  litter: "#8a5d38",
  humus: "#3d2a1d",
  nitrogen: "#7aa7f5",
  air: "#3e63c4",
  root: "#d9b98c",
  nodule: "#f08a5d",
  moss: "#6f9a3a",
  mossLit: "#93b953",
  stem: "#6f8a4c",
  leaflet: "#7fa65a",
  bloom: "#9a63b8",
  fir: "#2c5646",
  firDark: "#1f4237",
  firLit: "#4b7a5f",
  trunk: "#63564a",
  dead: "#8d857b",
  log: "#a29a89",
  shade: "#163636",
} as const;

/** The ground at `x`, a little uneven. */
export const groundAt = (x: number): number =>
  GROUND + 0.035 * libm.sin(1.7 * x + 0.6) + 0.02 * libm.sin(4.1 * x);

/** Where the ice ends in a year: at the near edge of each place in the year it left it. */
const front = rounded(
  [
    ...PLACES.map((p): [number, number] => [p.bared, p.x - p.half - 0.04]),
    [MEASURED, -5.62] as [number, number],
  ].map(([y, x]): [number, number] => [y, x]),
);
export const frontAt = (year: number): number => front(year);

/** Something of a place's age across the ground: its own at each place's middle, and between them between. */
function across(x: number, year: number, of: (age: number) => number): number {
  const edge = frontAt(year);
  if (x <= edge) {
    return 0;
  }
  const all: Vec[] = [
    ...PLACES.map((p): Vec => [p.x, of(year - p.bared)]),
    [edge, 0] as Vec,
  ]
    .filter(([at]) => at >= edge)
    .sort((a, b) => a[0] - b[0]);
  const i = all.findIndex((p) => p[0] >= x);
  if (i < 0) {
    return all.at(-1)![1];
  }
  const [a, b] = [all[Math.max(0, i - 1)]!, all[i]!];
  return i === 0
    ? b[1]
    : lerp(a[1], b[1], smoothstep((x - a[0]) / (b[0] - a[0] || 1)));
}
/** How deep the soil is at `x`, in units. */
export const deepAt = (x: number, year: number): number =>
  DEEP * across(x, year, soilAt);

/** Under this much, a part is too faint to see and isn't drawn. */
const FAINT = 0.06;
const seen = (opacity: number, make: () => Element): Element[] =>
  opacity < FAINT ? [] : [make()];
const shown = (opacity: number): Record<string, unknown> =>
  opacity > 0.995 ? {} : { opacity };

// ----- The plants ----------------------------------------------------------------------------------

/**
 * One plant of a place: where it stands, how large beside its kind, and
 * the ages between which it dies. A sea buckthorn dies standing, in the
 * poplars' shade, and a poplar falls. None is at it at a count: the
 * places' ages there are 0, 10, 12, 15, 20, 22, 28, 30, 35, 40, 42, 45,
 * 50, 57, 68, 70, 80, 85, 90, 110 and 125.
 */
interface Stand {
  readonly kind: Kind;
  /** From the place's middle, in its half widths. */
  readonly u: number;
  readonly size: number;
  readonly dies?: readonly [number, number];
  /** The ages between which its dead wood falls to bits, if it stands. */
  readonly gone?: readonly [number, number];
  readonly left?: boolean;
}
const STANDS: readonly Stand[] = [
  { kind: "vetch", u: -0.78, size: 1, dies: [35, 40] },
  { kind: "vetch", u: 0.02, size: 0.86, dies: [22, 28] },
  { kind: "vetch", u: 0.82, size: 0.94, dies: [30, 35] },
  { kind: "buckthorn", u: -0.42, size: 1, dies: [45, 50], gone: [57, 68] },
  {
    kind: "buckthorn",
    u: 0.46,
    size: 0.84,
    dies: [57, 68],
    gone: [70, 80],
    left: true,
  },
  { kind: "poplar", u: 0.36, size: 0.92, dies: [90, 110] },
  { kind: "poplar", u: -0.84, size: 1, dies: [70, 80], left: true },
  { kind: "fir", u: -0.02, size: 0.9 },
  { kind: "fir", u: -0.72, size: 0.98 },
  { kind: "fir", u: 0.64, size: 1 },
];
export interface Standing extends Stand {
  readonly key: string;
  readonly x: number;
  readonly age: number;
  readonly tall: number;
  /** How much of it is alive. */
  readonly alive: number;
}
/** Every plant that has come up by a year. */
export function standing(year: number): Standing[] {
  return PLACES.flatMap((p) =>
    STANDS.map((s, i): Standing => {
      const age = year - p.bared;
      const x = p.x + s.u * p.half;
      const [from, to] = s.dies ?? [1e6, 1e6 + 1];
      return {
        ...s,
        key: `${p.bared} ${i}`,
        x,
        age,
        tall: age <= 0 ? 0 : s.size * drawnTall(TALL[s.kind](age)),
        alive: 1 - smoothstep((age - from) / (to - from)),
      };
    }),
  ).filter((s) => s.tall > 0.03);
}

const POPLAR = {
  form: "tree",
  size: 2200,
  deciduous: true,
  stem: { width: 40, color: "#b3b1a0" },
  trunk: { width: 45, clear: 700, color: "#b3b1a0" },
  crown: { width: 760, shape: "oval", limbs: 2, tortuous: 0.25, seed: 2 },
  leaf: { length: 9, width: 6, color: "#86b04c" },
} as const;
const BUCKTHORN = {
  form: "tree",
  size: 600,
  deciduous: true,
  stem: { width: 12, color: "#6b5b4a" },
  trunk: { width: 14, clear: 100, color: "#6b5b4a" },
  crown: { width: 420, shape: "round", limbs: 2, tortuous: 0.8, seed: 2 },
  leaf: { length: 6, width: 0.8, color: "#93aa8c" },
} as const;
/** The box round everything drawn in an element, unmoved. */
function boxOf(e: Element): [number, number, number, number] {
  const box: [number, number, number, number] = [1e9, 1e9, -1e9, -1e9];
  const walk = (x: Element): void => {
    if (x.kind === "group") {
      x.children.forEach(walk);
    } else if (x.kind === "path") {
      for (const { pts } of x.d as P.Path) {
        for (let i = 0; i < pts.length; i += 2) {
          box[0] = Math.min(box[0], pts[i]!);
          box[1] = Math.min(box[1], pts[i + 1]!);
          box[2] = Math.max(box[2], pts[i]!);
          box[3] = Math.max(box[3], pts[i + 1]!);
        }
      }
    }
  };
  walk(e);
  return box;
}
/**
 * A tree with the masses of leaves left out that the ones over them
 * hide: a stand of them here is small, and a third of each is out of
 * sight.
 */
const TRIMMED = new Map<string, Element[]>();
function trimmed(name: string, build: Record<string, unknown>): Element[] {
  const kept = TRIMMED.get(name);
  if (kept !== undefined) {
    return kept;
  }
  const isMass = (e: Element): boolean =>
    e.kind === "group" &&
    e.children.length === 3 &&
    e.children.every((c) => c.kind === "path");
  const trim = (els: readonly Element[]): Element[] =>
    els.map((e): Element => {
      if (e.kind !== "group") {
        return e;
      }
      if (!e.children.some(isMass)) {
        return { ...e, children: trim(e.children) };
      }
      const all = e.children.map((c) => {
        const [x0, y0, x1, y1] = boxOf(c);
        return { c, x: (x0 + x1) / 2, y: (y0 + y1) / 2, r: (x1 - x0) / 2 };
      });
      return {
        ...e,
        children: all
          .filter(
            (m, i) =>
              !all
                .slice(i + 1)
                .some(
                  (o) => Math.hypot(o.x - m.x, o.y - m.y) + 0.2 * m.r < o.r,
                ),
          )
          .map((m) => m.c),
      };
    });
  const made = trim(borrowed(name, Plant, { ...build, grow: 6 }));
  TRIMMED.set(name, made);
  return made;
}
/** How tall Plant draws a tree. */
const FULL = 4;
const tree = (
  s: Standing,
  name: string,
  build: Record<string, unknown>,
): Element[] =>
  seen(s.alive, () =>
    group(
      {
        key: s.key,
        at: [s.x, groundAt(s.x) - 0.01],
        scale: [((s.left === true ? -1 : 1) * s.tall) / FULL, s.tall / FULL],
        ...shown(s.alive),
      },
      trimmed(name, build),
    ),
  );

/** A fir one unit tall: a trunk, and boughs in tiers that droop, lit from the left. */
const FIR: Element[] = (() => {
  const TIERS = 8;
  const tier = (i: number, side: 0 | 1 | -1): Vec[] => {
    const y = lerp(0.12, 0.83, i / (TIERS - 1));
    const half = lerp(0.2, 0.052, i / (TIERS - 1)) * (1 + 0.1 * (i % 2));
    const up = lerp(0.24, 0.17, i / (TIERS - 1));
    const n = 7;
    const under = Array.from({ length: 2 * n + 1 }, (_, k): Vec => {
      const u = k / n - 1;
      const tip = k % 2 === 0 ? 0 : 0.022;
      return [
        half * u,
        y - 0.032 * Math.abs(u) + tip * (1 - 0.3 * Math.abs(u)),
      ];
    });
    const kept =
      side === 0
        ? under
        : under.filter((p) => (side < 0 ? p[0] <= 0 : p[0] >= 0));
    const apex: Vec = [0, Math.min(1, y + up)];
    return side === 0
      ? [
          ...kept,
          [half * 0.3, y + up * 0.55],
          apex,
          [-half * 0.3, y + up * 0.55],
        ]
      : side < 0
        ? [...kept, apex, [-half * 0.3, y + up * 0.55]]
        : [...kept, [half * 0.3, y + up * 0.55], apex];
  };
  return [
    facets(
      [
        [
          [-0.018, 0],
          [0.018, 0],
          [0.008, 0.6],
          [-0.008, 0.6],
        ],
      ],
      HUES.trunk,
      { key: "trunk" },
    ),
    ...Array.from({ length: TIERS }, (_, i) => {
      const y0 = lerp(0.12, 0.83, i / (TIERS - 1)) + 0.03;
      return group({ key: `tier ${i}` }, [
        facets([tier(i, 0)], HUES.fir, { key: "bough" }),
        facets([tier(i, 1)], HUES.firDark, { key: "far side" }),
        facets(
          [
            tier(i, -1).map(([x, y]): Vec => [
              x * 0.62 - 0.003,
              y0 + (y - y0) * 0.9,
            ]),
          ],
          HUES.firLit,
          { key: "lit", opacity: 0.55 },
        ),
      ]);
    }),
  ];
})();
/** A young fir is broad for its height. */
const firWide = (tall: number): number => lerp(1.45, 1, smoothstep(tall / 2.4));
const fir = (s: Standing): Element =>
  group(
    {
      key: s.key,
      at: [s.x, groundAt(s.x)],
      scale: [s.tall * firWide(s.tall), s.tall],
    },
    FIR,
  );

/** Milk vetch: a low clump of leaves in leaflets and heads of purple flowers. */
const VETCH: Element[] = (() => {
  const stems = [-0.62, -0.32, 0.02, 0.36, 0.66].map((lean, i): Vec[] => {
    const tall = [0.66, 0.96, 0.8, 1, 0.62][i]!;
    return [
      [0.05 * lean, 0],
      [0.45 * lean, 0.55 * tall],
      [lean, tall],
    ];
  });
  const on = (s: readonly Vec[], t: number): Vec => {
    const [a, b, c] = s as [Vec, Vec, Vec];
    const u = 1 - t;
    return [
      u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
      u * u * a[1] + 2 * u * t * b[1] + t * t * c[1],
    ];
  };
  return [
    strokes(stems, HUES.stem, 0.05, { key: "stems" }),
    facets(
      stems.flatMap((s) =>
        [0.3, 0.44, 0.58, 0.72, 0.86].flatMap((t) =>
          [-1, 1].map((e): Vec[] => {
            const [x, y] = on(s, t);
            return Array.from({ length: 8 }, (_, k): Vec => {
              const a = (k / 8) * TAU;
              return [
                x + e * 0.13 + 0.115 * libm.cos(a),
                y + 0.05 + 0.058 * libm.sin(a) + e * 0.03 * libm.cos(a),
              ];
            });
          }),
        ),
      ),
      HUES.leaflet,
      { key: "leaflets" },
    ),
    dots(
      [1, 3].flatMap((i) =>
        [0, 1, 2, 3, 4].map((k): [number, number, number] => {
          const [x, y] = stems[i]![2]!;
          return [x + 0.055 * (k % 2 === 0 ? -1 : 1), y + 0.07 * k, 0.075];
        }),
      ),
      HUES.bloom,
      { key: "flowers" },
    ),
  ];
})();
const vetch = (s: Standing): Element[] =>
  seen(s.alive, () =>
    group(
      {
        key: s.key,
        at: [s.x, groundAt(s.x) - 0.01],
        scale: s.tall * 0.78,
        ...shown(s.alive),
      },
      VETCH,
    ),
  );

/** A sea buckthorn that has died where it stood, as large as it was. */
const SNAG: readonly (readonly [Vec[], number])[] = [
  [
    [
      [0, 0],
      [0.015, 0.2],
      [-0.02, 0.4],
      [0.05, 0.66],
      [0.03, 0.82],
    ],
    0.055,
  ],
  [
    [
      [0, 0.26],
      [0.12, 0.42],
      [0.22, 0.62],
    ],
    0.036,
  ],
  [
    [
      [-0.02, 0.38],
      [-0.15, 0.52],
      [-0.21, 0.7],
    ],
    0.034,
  ],
  [
    [
      [0.03, 0.56],
      [0.12, 0.7],
      [0.13, 0.84],
    ],
    0.024,
  ],
];
/** How plainly a dead sea buckthorn still stands. */
const snagAt = (s: Standing): number => {
  const [from, to] = s.gone ?? [0, 1];
  return (1 - s.alive) * (1 - smoothstep((s.age - from) / (to - from)));
};
const snag = (s: Standing): Element[] =>
  s.kind !== "buckthorn"
    ? []
    : seen(snagAt(s), () =>
        group(
          {
            key: s.key,
            at: [s.x, groundAt(s.x)],
            scale: [(s.left === true ? -1 : 1) * s.tall, s.tall],
            ...shown(snagAt(s)),
          },
          SNAG.map(([line, wide], i) =>
            facets([band(line, wide, wide * 0.45)], HUES.dead, {
              key: `limb ${i}`,
            }),
          ),
        ),
      );

/** A cushion of moss, on what is at `y`. */
const cushion = (x: number, y: number, r: number): Vec[] =>
  [
    [-1.15, -0.25],
    [-0.7, 0.45],
    [0, 0.75],
    [0.75, 0.42],
    [1.15, -0.25],
  ].map(([a, b]): Vec => [x + a! * r, y + b! * r]);

/** A poplar that has fallen, lying on the moss. */
const logAt = (s: Standing): number => 1 - s.alive;
const LOG = 1.15;
const log = (s: Standing): Element[] =>
  s.kind !== "poplar"
    ? []
    : seen(logAt(s), () => {
        const e = s.left === true ? -1 : 1;
        const line: Vec[] = [0, 0.5, 1].map((t) => {
          const x = s.x - e * (0.32 + t * LOG);
          return [x, groundAt(x) + 0.07];
        });
        return group({ key: s.key, ...shown(logAt(s)) }, [
          facets([band(line, 0.12, 0.075)], HUES.log, { key: "wood" }),
          soft(
            [0.2, 0.42, 0.66].map((t) => {
              const x = s.x - e * (0.32 + t * LOG);
              return cushion(x, groundAt(x) + 0.125, 0.085);
            }),
            HUES.moss,
            { key: "on it" },
          ),
        ]);
      });

// ----- The ground and what is in it ------------------------------------------------------------------------

const span = (a: number, b: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

/** The part of the soil from `from` to `to` of its depth, as one shape. */
function layer(
  year: number,
  from: (x: number) => number,
  to: (x: number) => number,
): Vec[] {
  const xs = span(Math.max(-W, frontAt(year)), W, 90);
  return [
    ...xs.map((x): Vec => [x, groundAt(x) - from(x)]),
    ...xs.map((x): Vec => [x, groundAt(x) - to(x)]).reverse(),
  ];
}

const STONES: readonly (readonly [number, number, number])[] = Array.from(
  { length: 74 },
  (_, i): [number, number, number] => [
    lerp(-6.2, 6.2, hashed(i, 1)),
    lerp(GROUND - 0.12, GROUND - 1.52, hashed(i, 2)),
    lerp(0.035, 0.1, hashed(i, 3) * hashed(i, 4)),
  ],
);
/** Stones the ice left lying on the ground, each at its place. */
const BOULDERS = PLACES.flatMap((p) =>
  [-0.55, 0.24, 0.62].map(
    (u, k): readonly [number, number] =>
      [p.x + u * p.half, [0.15, 0.1, 0.075][k]!] as const,
  ),
);
const lump = (x: number, y: number, r: number, i: number): Vec[] =>
  Array.from({ length: 7 }, (_, k): Vec => {
    const a = (k / 7) * TAU + hashed(i, 7);
    const rr = r * lerp(0.8, 1.12, hashed(10 * i + k, 8));
    return [x + 1.2 * rr * libm.cos(a), y + 0.82 * rr * libm.sin(a)];
  });

function ground(year: number): Element[] {
  const deep = (x: number) => deepAt(x, year);
  const litter = (x: number) => DEEP * across(x, year, litterAt);
  const any = Math.max(...PLACES.map((p) => soilAt(year - p.bared))) > 0.05;
  const old = Math.max(
    ...PLACES.map((p) => (year > p.bared ? humusAt(year - p.bared) : 0)),
  );
  return [
    facets(
      [
        [
          ...span(-W, W, 80).map((x): Vec => [x, groundAt(x)]),
          [W, FLOOR],
          [-W, FLOOR],
        ],
      ],
      HUES.till,
      { key: "till" },
    ),
    soft(
      STONES.map(([x, y, r], i) => lump(x, y, r, i)),
      HUES.stone,
      { key: "stones", opacity: 0.55 },
    ),
    ...(any
      ? [facets([layer(year, () => 0, litter)], HUES.litter, { key: "litter" })]
      : []),
    ...(old > 0.05
      ? [facets([layer(year, litter, deep)], HUES.humus, { key: "humus" })]
      : []),
  ];
}

/** The roots of what takes nitrogen from the air, with the swellings its bacteria live in. */
const fixers = (year: number): Standing[] =>
  standing(year).filter(
    (s) => (s.kind === "buckthorn" || s.kind === "vetch") && s.alive > 0.3,
  );
function rootsOf(s: Standing): { lines: Vec[][]; nodules: Vec[] } {
  const k = s.kind === "vetch" ? 0.42 : lerp(0.5, 1, clamp(s.tall / 1.3));
  const y0 = groundAt(s.x) - 0.01;
  const make = (dx: number, dy: number): Vec[] =>
    through(
      [
        [s.x, y0],
        [s.x + 0.35 * dx * k, y0 - 0.45 * dy * k],
        [s.x + dx * k, y0 - dy * k],
      ],
      6,
    );
  const all = [make(-0.42, 0.3), make(0.4, 0.34), make(-0.1, 0.52)];
  return {
    lines: all,
    nodules:
      s.kind === "vetch"
        ? [all[0]!.at(-1)!, all[1]!.at(-1)!]
        : all.flatMap((l) => [l[7]!, l.at(-1)!]),
  };
}
/** Where each dot of nitrogen in a place's soil is, in the order they come, each as far as it can be from the ones before and in soil already there. */
type Dots = readonly (readonly [number, number, number])[];
let placed: readonly Dots[] | undefined;
export const nitrogenOf = (): readonly Dots[] => (placed ??= place());
const place = (): Dots[] =>
  PLACES.map((p, at) => {
    // The swellings on the roots grown by then, which a dot keeps clear of.
    const swellings = fixers(p.bared + 37)
      .filter((s) => s.key.startsWith(`${p.bared} `) && s.kind === "buckthorn")
      .flatMap((s) => rootsOf(s).nodules)
      .map(([x, y]): Vec => [x, groundAt(x) - y]);
    const out: [number, number, number][] = [];
    let age = 0;
    for (let k = 1; k <= dotsAt(MEASURED - p.bared); k++) {
      while (nitrogenAt(age) < DOT * (k - 0.5)) {
        age += 0.25;
      }
      let [best, far] = [[p.x, 0, age] as [number, number, number], -1];
      for (let c = 0; c < 70; c++) {
        const s = 100 * k + c + 7000 * at;
        const x = p.x + p.half * lerp(-0.93, 0.93, hashed(s, 11));
        const deep = deepAt(x, p.bared + age);
        const y = lerp(0.065, Math.max(0.065, deep - 0.065), hashed(s, 12));
        // The soil's thin edge has no room for one.
        if (deep < 0.125) {
          continue;
        }
        const near = Math.min(
          9,
          ...[...swellings.map((q): Vec => [q[0], q[1]]), ...out].map((o) =>
            Math.sqrt((o[0] - x) * (o[0] - x) + (o[1] - y) * (o[1] - y)),
          ),
        );
        if (near > far) {
          [best, far] = [[x, y, age], near];
        }
      }
      out.push(best);
    }
    return out;
  });
export const NITROGEN_R = 0.05;
export const nitrogenDots = (year: number): [number, number, number][] =>
  PLACES.flatMap((p, i) =>
    nitrogenOf()
      [i]!.filter((d) => year - p.bared >= d[2] - 1e-9)
      .map(([x, y]): [number, number, number] => [
        x,
        groundAt(x) - y,
        NITROGEN_R,
      ]),
  );

function roots(year: number): Element[] {
  const all = fixers(year).map((s) => ({ s, r: rootsOf(s) }));
  return all.length === 0
    ? []
    : [
        group(
          { key: "roots" },
          all.map(({ s, r }) =>
            strokes(r.lines, HUES.root, s.kind === "vetch" ? 0.02 : 0.034, {
              key: s.key,
            }),
          ),
        ),
        group(
          { key: "nodules" },
          all.map(({ s, r }) =>
            dots(
              r.nodules.map(([x, y]): [number, number, number] => [
                x,
                y,
                s.kind === "vetch" ? 0.03 : 0.046,
              ]),
              HUES.nodule,
              { key: s.key },
            ),
          ),
        ),
      ];
}

/** How hard a place's plants take nitrogen from the air: four fifths of what was there at 37 years had come that way (Basdediós and others 2025). */
export const fixingAt = (age: number): number =>
  age <= 0 ? 0 : smoothstep((age - 4) / 8) * (1 - smoothstep((age - 41) / 9));
/** Nitrogen of the air on its way to the roots of a place, down its near side. */
const inward = (p: (typeof PLACES)[number]): Vec[] =>
  through(
    [
      [p.x - 0.1, GROUND + 2.05],
      [p.x + 0.06, GROUND + 1.45],
      [p.x + 0.02, GROUND + 0.75],
      [p.x, GROUND + 0.12],
    ],
    6,
  );
function fixing(year: number): Element[] {
  const each = PLACES.flatMap((p) => {
    const k = fixingAt(year - p.bared);
    if (k < 0.12) {
      return [];
    }
    const way = inward(p);
    const [x, y] = way.at(-1)!;
    return [
      group({ key: `${p.bared}` }, [
        strokes([way.slice(0, -2)], HUES.air, 0.045 * k, { key: "way" }),
        facets(
          [
            [
              [x, y],
              [x - 0.1 * k, y + 0.2 * k],
              [x + 0.11 * k, y + 0.19 * k],
            ],
          ],
          HUES.air,
          { key: "head" },
        ),
        ...[0, 6, 11].flatMap((i, m) => n2(0.085 * k)(way[i]!, 0.5 + 1.1 * m)),
      ]),
    ];
  });
  return each.length === 0 ? [] : [group({ key: "nitrogenFromAir" }, each)];
}

/** Moss on the ground, in tufts that cover as much of it as was measured. */
const TUFTS = PLACES.flatMap((p, i) => {
  const n = Math.round(p.half * 12);
  return Array.from({ length: n }, (_, k) => ({
    place: p,
    x: p.x + p.half * lerp(-0.97, 0.97, (k + 0.5) / n),
    /** At what cover it is there. */
    at: (((k * 7 + 3 * i) % n) + 0.5) / n,
    r: lerp(0.07, 0.1, hashed(k + 50 * i, 21)),
  }));
});
function mosses(year: number): Element[] {
  const here = TUFTS.filter((t) => mossAt(year - t.place.bared) > t.at);
  const pad = (x: number, r: number): Vec[] => cushion(x, groundAt(x), r);
  return here.length === 0
    ? []
    : [
        group({ key: "moss" }, [
          soft(
            here.map((t) => pad(t.x, t.r)),
            HUES.moss,
            { key: "tufts" },
          ),
          soft(
            here.map((t) =>
              pad(t.x - 0.02, t.r * 0.5).map(([x, y]): Vec => [x, y + 0.02]),
            ),
            HUES.mossLit,
            { key: "lit" },
          ),
        ]),
      ];
}

/** How tall the tallest live plants of a place are drawn, by its age. */
const canopyAt = (age: number): number =>
  Math.max(
    0,
    ...STANDS.map((s) =>
      s.dies !== undefined && age > (s.dies[0] + s.dies[1]) / 2
        ? 0
        : s.size * drawnTall(TALL[s.kind](age)),
    ),
  );
/** How high the shade reaches at `x`, over the ground: most of the way up to the crowns. */
const shadeTop = (x: number, year: number): number =>
  across(x, year, (age) => (age <= 0 ? 0 : 0.7 * canopyAt(age))) *
  (0.86 +
    0.16 * Math.abs(libm.sin(5.1 * x + 0.4)) +
    0.05 * Math.abs(libm.sin(14 * x)));
/** The darkest it gets, where crowns cover all the ground. */
const DARK = 0.78;
/** The dimness under the crowns, behind the trunks: as dark as the share of the ground they cover. */
function shade(year: number): Element[] {
  const edge = Math.max(-W, frontAt(year));
  if (coverAt(year - PLACES[0].bared) < 0.08) {
    return [];
  }
  const xs = span(edge, W, 240);
  const stops = span(0, 1, 12).map((t) => {
    const dark = DARK * across(lerp(edge, W, t), year, coverAt);
    return `rgba(22, 54, 54, ${Math.round(1000 * dark) / 1000})`;
  });
  return [
    facets(
      [
        [
          ...xs.map((x): Vec => [x, groundAt(x) + shadeTop(x, year)]),
          ...xs.map((x): Vec => [x, groundAt(x) - 0.02]).reverse(),
        ],
      ],
      HUES.shade,
      {
        key: "shade",
        fill: {
          gradient: "linear" as const,
          from: [edge, 0],
          to: [W, 0],
          stops,
        },
      },
    ),
  ];
}

// ----- The ice and the sky ----------------------------------------------------------------------------------

/** The ice's thickness behind its front: steep at the snout, easing up the valley. */
const thick = (back: number): number => 1.02 * Math.sqrt(Math.max(0, back));
export const iceTop = (x: number, year: number): number =>
  groundAt(x) + thick(frontAt(year) - x) + 0.03 * libm.sin(5.3 * x);
function ice(year: number): Element[] {
  const edge = frontAt(year);
  // Closer together at the snout, where it curves most.
  const xs = span(0, 1, 40).map((t) => edge - (edge + W) * t * t);
  const cracks = span(0.7, 9.4, 12)
    .map((back) => edge - back)
    .filter((x) => x > -W + 0.12);
  return [
    group({ key: "glacier" }, [
      path(
        P.polyline(
          [
            ...xs.map((x): Vec => [x, iceTop(x, year)]),
            [-W, GROUND - 0.03],
            [edge, groundAt(edge) - 0.03],
          ],
          true,
        ),
        {
          key: "ice",
          fill: {
            gradient: "linear" as const,
            from: [0, GROUND + 2.6],
            to: [0, GROUND],
            stops: [HUES.ice, HUES.iceLow],
          },
          stroke: null,
        },
      ),
      strokes(
        cracks.map((x, i): Vec[] => {
          const top = iceTop(x, year);
          const deep =
            Math.min(0.62, (top - GROUND) * 0.55) * lerp(0.6, 1, hashed(i, 31));
          return [
            [x, top - 0.015],
            [x - 0.05, top - 0.5 * deep],
            [x - 0.14, top - deep],
          ];
        }),
        HUES.crack,
        0.035,
        { key: "cracks" },
      ),
      soft(
        [
          [0.02, 0.05],
          [0.13, 0.09],
          [0.3, 0.045],
          [0.44, 0.075],
          [0.66, 0.04],
        ].map(([back, r], i) =>
          lump(edge - back!, groundAt(edge - back!) + 0.5 * r!, r!, i),
        ),
        HUES.grit,
        { key: "grit" },
      ),
    ]),
  ];
}

const FAR: readonly Vec[] = [
  [-W, 1.2],
  [-5.6, 1.75],
  [-5.05, 2.35],
  [-4.55, 2.05],
  [-3.9, 2.95],
  [-3.45, 2.55],
  [-2.85, 2.2],
  [-2.2, 1.5],
  [-1.4, 1.75],
  [-0.5, 1.15],
  [0.9, 1.3],
  [2.3, 0.75],
  [4.2, 1.05],
  [W, 0.6],
];
function sky(): Element[] {
  return [
    path(PANEL, {
      key: "sky",
      fill: {
        gradient: "linear" as const,
        from: [0, TOP],
        to: [0, GROUND],
        stops: [HUES.skyHigh, HUES.skyLow],
      },
      stroke: null,
    }),
    group({ key: "mountains" }, [
      facets([[...FAR, [W, GROUND - 0.1], [-W, GROUND - 0.1]]], HUES.farther, {
        key: "range",
      }),
      facets(
        [
          [
            [-4.32, 2.35],
            [-3.9, 2.95],
            [-3.45, 2.55],
            [-3.28, 2.42],
            [-3.5, 2.28],
            [-3.72, 2.44],
            [-3.95, 2.2],
            [-4.12, 2.42],
          ],
          [
            [-5.28, 2.1],
            [-5.05, 2.35],
            [-4.8, 2.2],
            [-4.98, 2.02],
            [-5.12, 2.14],
          ],
        ],
        HUES.snow,
        { key: "snow" },
      ),
    ]),
  ];
}

// ----- What is written --------------------------------------------------------------------------------------

/** The rows of figures under the places: the year the ice left, and how long ago that is. */
export const ROWS = { bared: -2.42, ago: -2.8 } as const;
function written(year: number): Element[] {
  const here = PLACES.filter((p) => year >= p.bared - 1e-9);
  const y = Math.round(year);
  const depth = (cm: number): number => GROUND - DEEP * cm;
  return [
    word("year", `${y}`, [-W + 0.24, TOP - 0.62], 0.52, "left", INK),
    word("baredSaid", "ice left", [-W + 0.14, ROWS.bared], 0.24, "left", INK),
    word("agoSaid", "years ago", [-W + 0.14, ROWS.ago], 0.24, "left", INK),
    ...here.flatMap((p) => [
      word(
        `bared ${p.bared}`,
        `${p.bared}`,
        [p.x, ROWS.bared],
        0.3,
        "center",
        INK,
      ),
      word(
        `ago ${p.bared}`,
        `${y - p.bared}`,
        [p.x, ROWS.ago],
        0.32,
        "center",
        INK,
      ),
    ]),
    group({ key: "soilScale" }, [
      lines(
        [
          [
            [W + 0.14, depth(0)],
            [W + 0.14, depth(10)],
          ],
          ...[0, 5, 10].map((cm): Vec[] => [
            [W + 0.14, depth(cm)],
            [W + 0.26, depth(cm)],
          ]),
        ],
        0.03,
        { key: "rule" },
      ),
      word("0", "0", [W + 0.34, depth(0) - 0.09], 0.26, "left"),
      word("5", "5", [W + 0.34, depth(5) - 0.09], 0.26, "left"),
      word("10", "10 cm", [W + 0.34, depth(10) - 0.09], 0.26, "left"),
    ]),
    group({ key: "nitrogenKey" }, [
      dots([[-W + 0.16, FLOOR - 0.3, 0.075]], HUES.nitrogen, { key: "dot" }),
      word(
        "said",
        "10 g of nitrogen in the soil under a square meter",
        [-W + 0.36, FLOOR - 0.39],
        0.27,
        "left",
      ),
    ]),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------

export interface SuccessionBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const some = (key: string, els: readonly Element[]): Element[] =>
  els.length === 0 ? [] : [group({ key }, els)];

function drawing({ course }: SuccessionBuild): Element[] {
  const year = yearAt(course);
  const all = standing(year);
  const of = (kind: Kind): Standing[] => all.filter((s) => s.kind === kind);
  const bare = BOULDERS.map((b, i) => [...b, 90 + i] as const).filter(
    ([x]) => x > frontAt(year),
  );
  return [
    group({ key: "scene", clip: PANEL }, [
      ...sky(),
      ...shade(year),
      ...ice(year),
      group({ key: "ground" }, ground(year)),
      ...roots(year),
      ...some(
        "nitrogen",
        nitrogenDots(year).length === 0
          ? []
          : [dots(nitrogenDots(year), HUES.nitrogen, { key: "dots" })],
      ),
      ...some(
        "boulders",
        bare.length === 0
          ? []
          : [
              soft(
                bare.map(([x, r, i]) => lump(x, groundAt(x) + 0.35 * r, r, i)),
                HUES.stone,
                { key: "stone" },
              ),
              soft(
                bare.map(([x, r, i]) =>
                  lump(x - 0.2 * r, groundAt(x) + 0.62 * r, 0.55 * r, i),
                ),
                HUES.stoneLit,
                { key: "lit" },
              ),
            ],
      ),
      ...some(
        "poplars",
        of("poplar").flatMap((s) => tree(s, "succession poplar", POPLAR)),
      ),
      ...some("firs", of("fir").map(fir)),
      ...some("deadBuckthorn", of("buckthorn").flatMap(snag)),
      ...some(
        "seaBuckthorn",
        of("buckthorn").flatMap((s) =>
          tree(s, "succession buckthorn", BUCKTHORN),
        ),
      ),
      ...mosses(year),
      ...some("fallenPoplar", of("poplar").flatMap(log)),
      ...some("milkVetch", of("vetch").flatMap(vetch)),
      ...fixing(year),
    ]),
    ...written(year),
  ];
}

export const drawSuccession = (b: SuccessionBuild): Element[] => [
  group(
    { key: "succession", trueColor: true, scaleWidth: true },
    lined(drawing(b), b.outline, [], ["sky"], (color) =>
      silhouetteOf(
        [
          path(PANEL, {
            key: "outline",
            fill: color,
            stroke: null,
          }),
        ],
        color,
      ),
    ),
  ),
];

export const SUCCESSION_BOUNDS: readonly [number, number, number, number] = [
  -6.5, -3.5, 7.5, 4.05,
];

export function successionAnchors(b: SuccessionBuild): Record<string, Vec> {
  const year = yearAt(b.course);
  const here = drawnKeys(drawSuccession(b));
  const all = standing(year);
  /** The plant of a kind that shows best, by what is asked of it. */
  const best = (kind: Kind, of: (s: Standing) => number): Standing =>
    all.filter((s) => s.kind === kind).sort((p, q) => of(q) - of(p))[0] ?? {
      ...STANDS[0]!,
      key: "",
      x: 0,
      age: 0,
      tall: 0,
      alive: 0,
    };
  const living = (s: Standing): number => s.alive * s.tall;
  /** A place on a plant, in its own height. */
  const on = (s: Standing, x: number, y: number): Vec => [
    s.x + (s.left === true ? -1 : 1) * x * s.tall,
    groundAt(s.x) + y * s.tall,
  ];
  const edge = frontAt(year);
  const iceAt = (Math.max(-W, edge - 1.7) + edge) / 2;
  // At the oldest place's far edge the ground is clear of dots and roots.
  const side = W - 0.17;
  const litter = DEEP * across(side, year, litterAt);
  const buckthorn = best("buckthorn", living);
  const root = rootsOf(buckthorn);
  // Where neither a dot of nitrogen nor a swelling lies on them.
  const over = [
    ...nitrogenDots(year).map(([x, y]): Vec => [x, y]),
    ...fixers(year).flatMap((f) => rootsOf(f).nodules),
  ];
  const bareRoot = root.lines
    .flatMap((l) => l.slice(3))
    .map((p) => ({
      p,
      near: Math.min(
        9,
        ...over.map((o) => Math.hypot(o[0] - p[0], o[1] - p[1])),
      ),
    }))
    .sort((p, q) => q.near - p.near)[0]!.p;
  const dead = best("buckthorn", snagAt);
  const poplar = best("poplar", living);
  const fallen = best("poplar", logAt);
  const herb = best("vetch", living);
  const wood = best("fir", (s) => (s.u < -0.5 ? 2 : 1) * s.tall);
  const logX = fallen.x - (fallen.left === true ? -1 : 1) * (0.32 + 0.82 * LOG);
  const tuft = TUFTS.find((t) => mossAt(year - t.place.bared) > t.at);
  const fixed = PLACES.filter((p) => fixingAt(year - p.bared) >= 0.12).sort(
    (p, q) => fixingAt(year - q.bared) - fixingAt(year - p.bared),
  )[0];
  // The largest that shows of the place bared last, before moss covers it.
  const lying = BOULDERS.map(
    (b, i) => [...b, Math.floor(i / 3)] as const,
  ).filter(([x]) => x > edge);
  const rock = lying
    .filter(([, , p]) => p === lying.at(-1)![2])
    .sort((p, q) => q[1] - p[1])[0]!;
  const dim = shadeSpot(year);
  const points: Record<string, Vec> = {
    glacier: [iceAt, (iceTop(iceAt, year) + groundAt(iceAt)) / 2],
    till: [-5.2, GROUND - 1.3],
    boulders: [rock[0], groundAt(rock[0]) + 0.3 * rock[1]],
    litter: [side, groundAt(side) - litter / 2],
    humus: [side, groundAt(side) - (litter + deepAt(side, year)) / 2],
    nitrogen: (([x, y]) => [x, y] as Vec)(nitrogenDots(year)[0] ?? [0, 0, 0]),
    moss:
      tuft === undefined ? [0, 0] : [tuft.x, groundAt(tuft.x) + 0.2 * tuft.r],
    milkVetch: on(herb, 0.36 * 0.78, 1.14 * 0.78),
    seaBuckthorn: on(buckthorn, 0, 0.74),
    roots: bareRoot,
    nodules: root.nodules.at(-1)!,
    nitrogenFromAir: fixed === undefined ? [0, 0] : inward(fixed)[3]!,
    poplars: on(poplar, 0, 0.78),
    firs: on(wood, -0.05, 0.22),
    deadBuckthorn: on(dead, 0.012, 0.2),
    fallenPoplar: [logX, groundAt(logX) + 0.07],
    shade: dim,
  };
  return Object.fromEntries(
    Object.entries(points).filter(([k]) => here.has(k)),
  );
}
/** A place in the shade with no tree before it: past the last, over its boughs. */
function shadeSpot(year: number): Vec {
  const x = W - 0.14;
  return [x, groundAt(x) + 0.78 * shadeTop(x, year)];
}

function absentOf(b: SuccessionBuild): Record<string, string> {
  const here = drawnKeys(drawSuccession(b));
  const none = `the ice has only just gone, and nothing has grown yet: it is drawn from "course" 1`;
  const why: Record<string, string> = {
    ...Object.fromEntries(
      [
        "litter",
        "humus",
        "nitrogen",
        "moss",
        "seaBuckthorn",
        "roots",
        "nodules",
        "nitrogenFromAir",
        "poplars",
        "firs",
        "shade",
      ].map((k) => [k, none]),
    ),
    milkVetch: `no place is of an age for it, bare for 10 to 30 years: it is drawn from "course" 2`,
    deadBuckthorn: `none has died yet: it is drawn from "course" 2`,
    fallenPoplar: `no poplar is old enough to have died: it is drawn from "course" 3`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** The years the ice left each place, and the last when they were measured: 0 is 1890; 1, 1930; 2, 1958; 3, 1970; 4, 1980; 5, 2000; 6, 2015. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): SuccessionBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the ice just gone from the first place, to ${LAST}, all six in ${MEASURED}, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const successionBuild = (
  given: Record<string, unknown>,
): SuccessionBuild => buildOf(props.parse(given));

export const Succession = component({
  describe:
    "Ecological succession: ground a glacier bared, from moss and herbs to shrubs, poplars and a fir forest, cut open to show each stage deepening the soil, adding nitrogen and shading the next.",
  props,
  presets: "asset",
  render: (p: Props) => drawSuccession(buildOf(p)),
  anchors: (p: Props) => successionAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => SUCCESSION_BOUNDS,
});
