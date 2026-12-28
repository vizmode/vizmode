/**
 * What appendicitis is (notebooks/assets.md, "Appendicitis"): how an
 * appendix gets inflamed, and what isn't understood about why; where it
 * lies, and what is known of what it does; why the pain often starts by
 * the belly button and then moves; what follows when it bursts, and when
 * to get help; who gets it; and what treatments do, with three trials.
 *
 * Dots and bars are as many, or as long, as the numbers beside them
 * (`LAY`, `STOOL`, `MOVED`, `BURST`, `AGES`, `RATES`, `LIFETIME`,
 * `TRIALS`).
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  dots,
  facets,
  distanceTo,
  hoops,
  inside,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hueMix, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const APPENDICITIS_VIEWS = [
  "inflamed",
  "place",
  "pain",
  "bursts",
  "who",
  "treated",
  "trials",
] as const;
export type AppendicitisView = (typeof APPENDICITIS_VIEWS)[number];
export const LAST: Readonly<Record<AppendicitisView, number>> = {
  inflamed: 4,
  place: 3,
  pain: 4,
  bursts: 5,
  who: 3,
  treated: 3,
  trials: 2,
};
export interface AppendicitisBuild {
  readonly shows: AppendicitisView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  skin: "#e9c3a6",
  navel: "#b98567",
  /** The large intestine, its inside and its long muscle. */
  colon: "#e7a49b",
  colonIn: "#f8dcd3",
  band: "#d28579",
  small: "#f2c6bd",
  smallRim: "#d99a92",
  /** The appendix, healthy, and inflamed. */
  appendix: "#c9695f",
  sore: "#d8342f",
  mucus: "#f1e6c8",
  lymph: "#8a63b8",
  germ: "#4d9152",
  stool: "#93683f",
  pus: "#d9cf62",
  pusCell: "#8d9a2b",
  lining: "#4f86c6",
  /** The appendix's own nerves, and those of the belly wall, with the pain each gives. */
  own: "#d07a12",
  wall: "#2f6fb5",
  cord: "#cfc6d8",
  fold: "#a99bb8",
  none: "#aeb9c4",
  /** Words written on the bowel. */
  onBowel: "#5a2b26",
  medicine: "#2f8f9d",
  surgery: "#3f6fb0",
  males: "#2f8f9d",
  females: "#8a63b8",
  bar: "#d0713f",
  later: "#e39a52",
  latest: "#f0c48a",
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
  fill?: string,
): Element[] =>
  part(
    key,
    [
      word("head", head, [x, y], 0.29, "left", fill),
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
const leader = (key: string, from: Vec, to: Vec): Element =>
  lines([[from, to]], 0.025, { key: `${key}Leader` });

/** How far apart the dots of a hundred lie. */
const EACH = 0.145;
/** A hundred people as ten rows of ten dots, those of each kind in its color, the rest gray. */
function hundred(
  key: string,
  kinds: readonly { readonly n: number; readonly fill: string }[],
  [x, y]: Vec,
): Element {
  const counted = kinds.reduce((s, k) => s + k.n, 0);
  let at = 0;
  return group(
    { key },
    [...kinds, { n: 100 - counted, fill: HUE.none }].map(({ n, fill }, k) =>
      dots(
        Array.from({ length: n }, () => {
          const i = at++;
          return [
            x + EACH * (i % 10),
            y - EACH * Math.floor(i / 10),
            0.06,
          ] as const;
        }),
        fill,
        { key: k === kinds.length ? "rest" : `kind${k}`, ...BEHIND },
      ),
    ),
  );
}
const bar = (
  key: string,
  [x, y]: Vec,
  long: number,
  fill: string,
  says: string,
): Element[] => [
  facets([box(x, y - 0.13, x + long, y + 0.13)], fill, { key, ...BEHIND }),
  word(`${key}Says`, says, [x + long + 0.1, y - 0.09], 0.25, "left"),
];

// ----- Tubes ------------------------------------------------------------------------------------------------------

/** A closed tube along a line, `half` its half width at each share of it, its last end round, and its first unless `flat`. */
function tube(
  line: readonly Vec[],
  half: (u: number) => number,
  flat = false,
): Vec[] {
  const n = line.length;
  const side = (s: 1 | -1): Vec[] =>
    line.map((p, i): Vec => {
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(n - 1, i + 1)]!;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const h = (half(i / (n - 1)) * s) / d;
      return [p[0] - (b[1] - a[1]) * h, p[1] + (b[0] - a[0]) * h];
    });
  const cap = (c: Vec, from: Vec): Vec[] => {
    const r = Math.hypot(from[0] - c[0], from[1] - c[1]);
    const a = libm.atan2(from[1] - c[1], from[0] - c[0]);
    return Array.from({ length: 19 }, (_, i) =>
      spoke(c, r, a - ((i + 1) / 20) * Math.PI),
    );
  };
  const [left, right] = [side(1), side(-1)];
  return [
    ...left,
    ...cap(line[n - 1]!, left[n - 1]!),
    ...right.toReversed(),
    ...(flat ? [] : cap(line[0]!, right[0]!)),
  ];
}
const moved = (line: readonly Vec[], by: Vec): Vec[] =>
  line.map((p) => add(p, by));

// ----- The belly, from the front ----------------------------------------------------------------------------------

const SIDE: readonly Vec[] = through(
  [
    [1.82, 2.75],
    [1.8, 1.7],
    [1.6, 0.6],
    [1.62, -0.5],
    [1.9, -1.5],
    [2.0, -2.3],
    [1.98, -2.95],
  ],
  6,
);
const TRUNK: readonly Vec[] = [
  ...SIDE,
  ...SIDE.map(([x, y]): Vec => [-x, y]).toReversed(),
];
const COLON: readonly Vec[] = through(
  [
    [-1.2, -1.55],
    [-1.28, -0.7],
    [-1.3, 0.3],
    [-1.12, 0.95],
    [-0.15, 0.62],
    [0.85, 0.85],
    [1.25, 1.1],
    [1.3, 0.2],
    [1.3, -0.9],
    [0.98, -1.6],
    [0.35, -1.62],
    [0.05, -2.05],
    [0, -2.6],
  ],
  6,
);
const COILS: readonly Vec[] = through(
  [
    [0.75, 0.2],
    [-0.7, 0.24],
    [-0.8, 0.0],
    [-0.4, -0.08],
    [0.75, -0.1],
    [0.88, -0.32],
    [0.5, -0.42],
    [-0.6, -0.4],
    [-0.78, -0.62],
    [-0.4, -0.74],
    [0.6, -0.76],
    [0.72, -1.0],
    [0.3, -1.1],
    [-0.45, -1.06],
    [-1.05, -1.22],
  ],
  5,
);
/** The appendix in the belly, and the belly button, from the middle of the belly. */
const LITTLE: readonly Vec[] = through(
  [
    [-1.08, -1.6],
    [-0.88, -1.78],
    [-0.72, -2.02],
    [-0.66, -2.3],
  ],
  5,
);
export const NAVEL: Vec = [0, -0.35];
/** A person's belly, `c` its middle, with what is in it as plain as `within`. */
function belly(c: Vec, sore: number, within = 1): Element[] {
  const at = (line: readonly Vec[]): Vec[] => moved(line, c);
  return [
    group({ key: "person" }, [
      facets([at(TRUNK)], HUE.skin, { key: "body" }),
      group({ key: "bowel", opacity: within }, [
        strokes([at(COILS)], HUE.smallRim, 0.3, { key: "coilsRim" }),
        strokes([at(COILS)], HUE.small, 0.23, { key: "coils" }),
        dots([[...at(COLON)[1]!, 0.27]], HUE.band, {
          key: "startRim",
          ...BEHIND,
        }),
        strokes([at(COLON)], HUE.band, 0.44, { key: "largeRim" }),
        strokes([at(COLON)], HUE.colon, 0.36, { key: "large" }),
        dots([[...at(COLON)[1]!, 0.23]], HUE.colon, {
          key: "start",
          ...BEHIND,
        }),
      ]),
      hoops([[c[0] + NAVEL[0], c[1] + NAVEL[1], 0.09]], HUE.navel, 0.05, {
        key: "navel",
      }),
    ]),
    group({ key: "inBelly" }, [
      facets(
        [tube(at(LITTLE), () => 0.075 + 0.035 * sore)],
        hueMix(HUE.appendix, HUE.sore, sore),
        { key: "body" },
      ),
    ]),
  ];
}

// ----- The start of the large intestine, large --------------------------------------------------------------------

const CECUM: readonly Vec[] = through(
  [
    [-0.75, 2.62],
    [-0.75, 1.6],
    [-0.75, 0.6],
    [-0.75, -0.45],
  ],
  10,
);
const cecumHalf = (u: number): number => 0.74 + 0.05 * libm.sin(u * 17);
const ILEUM: readonly Vec[] = through(
  [
    [2.62, 0.72],
    [1.7, 0.72],
    [0.9, 0.5],
    [0.05, 0.3],
  ],
  8,
);
const ROOT: Vec = [-0.2, -0.62];
/**
 * How 200 appendixes lay, counted in Zanjan province, Iran, from March
 * 2010 to March 2011 (Ghorbani and others 2014), and the way each kind
 * points from its root. `behind` is one that something hides.
 */
export const LAY = [
  {
    key: "pelvis",
    n: 111,
    says: "hung down into the pelvis",
    along: [ROOT, [0.02, -1.05], [0.12, -1.6], [0.04, -2.2]],
    count: [0.42, -2.36],
    behind: false,
  },
  {
    key: "below",
    n: 38,
    says: "lay below the cecum",
    along: [ROOT, [-0.16, -1.1], [-0.55, -1.5], [-1.1, -1.6], [-1.6, -1.42]],
    count: [-1.95, -1.52],
    behind: false,
  },
  {
    key: "behindSmall",
    n: 25,
    says: "behind the small intestine's end",
    along: [ROOT, [0.18, -0.35], [0.5, 0.35], [0.72, 1.12]],
    count: [0.72, 1.36],
    behind: true,
  },
  {
    key: "behindCecum",
    n: 14,
    says: "behind the cecum",
    along: [ROOT, [-0.45, -0.25], [-0.72, 0.4], [-0.78, 1.15]],
    count: [-0.8, 1.38],
    behind: true,
  },
  {
    key: "before",
    n: 3,
    says: "in front of the small intestine's end",
    along: [ROOT, [0.4, -0.45], [1.05, 0.1], [1.5, 0.75], [1.6, 1.12]],
    count: [1.62, 1.36],
    behind: false,
  },
] as const satisfies readonly {
  readonly key: string;
  readonly n: number;
  readonly says: string;
  readonly along: readonly Vec[];
  readonly count: Vec;
  readonly behind: boolean;
}[];
export const ELSEWHERE = 9;
export const BODIES = 200;
const DOWN: readonly Vec[] = through(LAY[0].along, 8);
const largeAppendix = (c: Vec, sore: number, upTo = 1): Element =>
  facets(
    [tube(moved(stretch(DOWN, 0, upTo), c), () => 0.13 + 0.12 * sore)],
    hueMix(HUE.appendix, HUE.sore, sore * 0.9),
    { key: "body" },
  );
/** The end of the small intestine and the start of the large, `c` where they are put. */
const bowelStart = (c: Vec): Element[] => [
  group({ key: "smallEnd" }, [
    facets([tube(moved(ILEUM, c), () => 0.3, true)], HUE.smallRim, {
      key: "rim",
    }),
    facets([tube(moved(ILEUM, c), () => 0.24, true)], HUE.small, {
      key: "body",
    }),
  ]),
  group({ key: "cecum" }, [
    facets([tube(moved(CECUM, c), cecumHalf, true)], HUE.colon, {
      key: "body",
    }),
    strokes(
      [moved(through([[-0.55, 2.5], [-0.5, 1], [-0.42, 0], ROOT]), c)],
      HUE.band,
      0.1,
      { key: "band" },
    ),
  ]),
];

/** Their names; `ink` colors the second, where it lies on the belly's space. */
const bowelNames = (c: Vec, ink?: string): Element[] => [
  word("cecumName", "cecum", add([-1.06, 0.9], c), 0.25, "center", HUE.onBowel),
  word(
    "smallName",
    "small intestine",
    add([0.62, -0.14], c),
    0.25,
    "left",
    ink,
  ),
];

// ----- Where it is ------------------------------------------------------------------------------------------------

export const PLACE_SAID = [
  "The appendix is a thin pouch on the cecum, where the large intestine starts.",
  "It is about as long as a finger, and closed at its far end.",
  "It starts at the same place, but its far end can point many ways.",
  "What it does is debated. People live healthily without one.",
] as const;
const PLACE_C: Vec = [-5.42, 0];
const LARGE: Vec = [-0.42, 0];
function place({ step: t }: AppendicitisBuild): Element[] {
  const many = into(t, 2);
  const rest = LAY.slice(1);
  const way = (l: (typeof LAY)[number]): Vec[] =>
    moved(through(l.along, 6), LARGE);
  const ghost = (l: (typeof LAY)[number]): Element =>
    facets([tube(way(l), () => 0.1)], hueMix(HUE.appendix, HUE.colonIn, 0.45), {
      key: l.key,
      ...BEHIND,
    });
  return [
    ...belly(PLACE_C, 0),
    lines(
      [
        [
          [-6.85, -2.45],
          [-5.7, -2.45],
          [-5.7, -1.05],
          [-6.85, -1.05],
          [-6.85, -2.45],
        ],
      ],
      0.03,
      { key: "frame" },
    ),
    word("right", "their right", [-7.42, -3.28], 0.25, "left"),
    word("left", "their left", [-3.4, -3.28], 0.25, "right"),
    ...part(
      "waysUnder",
      rest.filter((l) => l.key === "behindSmall").map(ghost),
      many,
    ),
    ...bowelStart(LARGE),
    ...part(
      "ways",
      [
        ...rest.filter((l) => !l.behind).map(ghost),
        ...rest
          .filter((l) => l.behind)
          .map((l) =>
            strokes([way(l)], HUE.appendix, 0.05, {
              key: `${l.key}Hidden`,
              dash: [0.1, 0.1],
            }),
          ),
        ...LAY.map((l) =>
          word(
            `${l.key}Count`,
            `${l.n}`,
            add([l.count[0], l.count[1] - 0.09], LARGE),
            0.25,
            "center",
            l.key === "behindCecum" ? HUE.onBowel : undefined,
          ),
        ),
      ],
      many,
    ),
    group({ key: "appendixLarge" }, [largeAppendix(LARGE, 0)]),
    word("cecumName", "cecum", add([-1.65, 1.9], LARGE), 0.25, "right"),
    ...small("smallName", ["small", "intestine"], add([1.45, 0.08], LARGE)),
    word("appendixName", "appendix", add([0.42, -1.5], LARGE), 0.25, "left"),
    ...passage(
      "size",
      "How long",
      [
        "On average 91 mm in men and 80 mm",
        "in women, in 200 bodies examined in",
        "Iran from 2010 to 2011.",
      ],
      [2.75, 2.55],
      comes(t, 1),
    ),
    ...part(
      "lies",
      [
        word("head", "Of those 200", [2.75, 0.98], 0.29, "left"),
        ...[...LAY, { n: ELSEWHERE, says: "somewhere else" }].flatMap(
          (l, i) => [
            word(`n${i}`, `${l.n}`, [3.18, 0.6 - 0.34 * i], 0.25, "right"),
            word(
              `says${i}`,
              l.says,
              [3.3, 0.6 - 0.34 * i],
              0.25,
              "left",
              HUE.said,
            ),
          ],
        ),
      ],
      comes(t, 2),
    ),
    ...passage(
      "use",
      "What it does",
      [
        "It holds much immune tissue. It may",
        "also shelter helpful gut bacteria,",
        "which could refill the gut after",
        "diarrhea. That isn't settled.",
      ],
      [2.75, -1.75],
      comes(t, 3),
    ),
    ...titles(
      "What the appendix is, and where it lies",
      PLACE_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- How it gets inflamed ---------------------------------------------------------------------------------------

/** The appendix cut open lengthwise, from its mouth in the cecum. */
const CUT: readonly Vec[] = through(
  [
    [-6.35, 1.35],
    [-5.5, 0.95],
    [-4.4, 0.35],
    [-3.3, -0.35],
    [-2.3, -1.2],
    [-1.75, -2.05],
  ],
  10,
);
const alongCut = (u: number, off = 0): Vec => {
  const p = stretch(CUT, 0, u).at(-1)!;
  const a = stretch(CUT, 0, Math.max(0.001, u - 0.02)).at(-1)!;
  const b = stretch(CUT, 0, Math.min(1, u + 0.02)).at(-1)!;
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return [p[0] - ((b[1] - a[1]) / d) * off, p[1] + ((b[0] - a[0]) / d) * off];
};
/** Half the width of the appendix, and of its inside, healthy and swollen. */
const WALL = [0.42, 0.7] as const;
const HOLLOW = [0.15, 0.4] as const;
/**
 * Of 1,552 adults in a US trial, 2016 to 2020, how many had a hard piece
 * of stool in the appendix on a scan (CODA 2020).
 */
export const STOOL = { people: 1552, had: 414 } as const;
export const INFLAMED_SAID = [
  "The appendix is a narrow pouch, open to the large intestine at one end only.",
  "Sometimes its opening gets blocked, such as by a hard piece of stool.",
  "Bacteria multiply in it, and its wall swells. That is appendicitis.",
  "Often no block is found. A block can't be the whole story.",
  "Why it starts is often unclear, and still poorly understood.",
] as const;
function inflamed({ step: t }: AppendicitisBuild): Element[] {
  const [blocked, swollen, open] = [into(t, 1), into(t, 2), into(t, 3)];
  const half = lerp(WALL[0], WALL[1], swollen);
  const hollow = lerp(HOLLOW[0], HOLLOW[1], swollen);
  const inner = CUT.slice(0, -3);
  /** The mouth stays narrow, and it swells beyond it. */
  const within = (u: number): number =>
    lerp(HOLLOW[0], hollow, clamp((u - 0.12) * 5));
  const wallColor = hueMix("#f0b9ae", "#e4786c", swollen);
  const spots = Array.from({ length: 9 }, (_, i) => 0.2 + i * 0.085);
  // Evenly strewn within the hollow, by thirds of a turn.
  const strewn = (n: number, a: number, k: number): Vec[] =>
    Array.from({ length: n }, (_, i) =>
      alongCut(
        lerp(a, 0.9, (i + 0.5) / n),
        (((i * k) % 5) - 2) * 0.42 * (hollow - 0.08),
      ),
    );
  const rod = (p: Vec, i: number): Vec[] => [
    spoke(p, 0.055, i * 2.4),
    spoke(p, -0.055, i * 2.4),
  ];
  return [
    group({ key: "cecumCut" }, [
      facets(
        [
          through(
            [
              [-7.45, 2.6],
              [-6.55, 2.6],
              [-6.12, 1.9],
              [-6.1, 1.1],
              [-6.45, 0.45],
              [-7.45, 0.2],
            ],
            6,
          ),
        ],
        HUE.colon,
        { key: "body" },
      ),
    ]),
    group({ key: "appendixCut" }, [
      facets([tube(CUT.slice(1), () => half)], wallColor, { key: "wall" }),
    ]),
    group({ key: "cecumInside" }, [
      facets(
        [
          through(
            [
              [-7.45, 2.42],
              [-6.7, 2.4],
              [-6.36, 1.85],
              [-6.34, 1.15],
              [-6.62, 0.65],
              [-7.45, 0.42],
            ],
            6,
          ),
        ],
        HUE.mucus,
        { key: "within", ...BEHIND },
      ),
    ]),
    group({ key: "appendixInside" }, [
      facets(
        [tube(inner.slice(2), (u) => within(u) + 0.05, true)],
        hueMix("#c9695f", HUE.sore, swollen),
        { key: "lining", ...BEHIND },
      ),
      facets(
        [tube(inner, within, true)],
        hueMix(HUE.mucus, HUE.pus, swollen * 0.6),
        { key: "mucus", ...BEHIND },
      ),
      dots(
        spots.flatMap((u, i) => {
          const off = (half + hollow + 0.05) / 2;
          const r = 0.085 + 0.02 * swollen;
          return [
            [...alongCut(u, off), r] as const,
            [...alongCut(u + (i % 2) * 0.01, -off), r] as const,
          ];
        }),
        HUE.lymph,
        { key: "immuneTissue", ...BEHIND },
      ),
      strokes(
        strewn(Math.round(lerp(9, 42, swollen)), 0.17, 3).map(rod),
        HUE.germ,
        0.05,
        { key: "germs" },
      ),
      ...part(
        "pusCells",
        [
          dots(
            strewn(18, 0.2, 2).map((p) => [...p, 0.07] as const),
            HUE.pusCell,
            { key: "cells", ...BEHIND },
          ),
        ],
        swollen,
      ),
    ]),
    ...part(
      "block",
      [
        dots([[...alongCut(0.085), 0.235]], HUE.stool, {
          key: "stool",
          ...BEHIND,
        }),
      ],
      blocked * (1 - open),
    ),
    word("cecumName", "inside the cecum", [-7.45, -0.18], 0.25, "left"),
    word("tissueName", "immune tissue", [-3.7, 1.72], 0.25, "left"),
    leader(
      "tissue",
      [-3.55, 1.62],
      alongCut(0.455, (half + hollow + 0.05) / 2),
    ),
    word("insideName", "its narrow inside", [-6.9, -1.4], 0.25, "left"),
    leader("inside", [-5.0, -1.18], alongCut(0.5, -0.06)),
    ...(blocked * (1 - open) > 0.5
      ? [
          word("blockName", "a block", [-5.35, 2.2], 0.25, "left"),
          leader("block", [-5.2, 2.1], alongCut(0.1, 0.08)),
        ]
      : []),
    ...passage(
      "healthy",
      "A healthy one",
      [
        "Its wall holds much immune tissue. Inside are mucus",
        "and bacteria, as in the rest of the large intestine.",
      ],
      [0.5, 2.55],
    ),
    ...passage(
      "blocks",
      "What can block it",
      [
        "Hard stool, or swollen tissue in its own wall after an",
        "infection; more rarely a growth, or a worm.",
      ],
      [0.5, 1.33],
      comes(t, 1),
    ),
    ...passage(
      "swells",
      "Inflamed",
      ["The wall fills with immune cells, and pus can form inside."],
      [0.5, 0.11],
      comes(t, 2),
    ),
    ...part(
      "stoolFound",
      [
        hundred(
          "people",
          [
            {
              n: Math.round((100 * STOOL.had) / STOOL.people),
              fill: HUE.stool,
            },
          ],
          [0.57, -0.74],
        ),
        ...small(
          "says",
          [
            "1,552 adults in a US trial, 2016 to 2020:",
            "in 27 of 100, a scan showed a hard piece",
            "of stool in the appendix. In a 1983 study",
            "that measured the pressure inside, 8 of 27",
            "inflamed ones showed signs of a block.",
          ],
          [2.2, -0.83],
        ),
      ],
      comes(t, 3),
    ),
    ...passage(
      "unknown",
      "Not understood",
      ["Whether a block comes first, or follows the swelling."],
      [0.5, -2.78],
      comes(t, 4),
    ),
    ...titles("How an appendix gets inflamed", INFLAMED_SAID[saidAt(t)]!),
  ];
}

// ----- Why the pain moves -----------------------------------------------------------------------------------------

/**
 * Of people who had appendicitis, how many had pain that moved: 69 adults
 * at a hospital in Omura, Japan, 2018 to 2020 (Mori and others 2025); and
 * children and teens in Boston, of 755 seen, 36 of 100 of whom had it
 * (Becker and others 2007).
 */
export const MOVED = {
  adults: { people: 69, moved: 41 },
  children: { seen: 755, had: 0.36, moved: 50 },
} as const;
export const PAIN_SAID = [
  "Two sets of nerves can carry the pain, and they tell the brain different things.",
  "First, the appendix's own nerves: a dull pain, often felt around the belly button.",
  "Later, the nerves of the belly wall: a sharper pain, at the lower right.",
  "Many people with appendicitis don't have pain that moves like this.",
  "Severe belly pain is an emergency. Pain that gets worse, stays or moves needs help the same day.",
] as const;
const PAIN_C: Vec = [-3.6, 0];
const CORD_X = -7.02;
/** Where in the cord each set comes in; the skin by the belly button comes in with the first. */
const LEVEL = { own: -0.35, wall: -1.75 } as const;
const BRAIN: readonly Vec[] = through(
  (
    [
      [-0.4, -0.12],
      [-0.44, 0.12],
      [-0.25, 0.36],
      [0.05, 0.42],
      [0.33, 0.28],
      [0.44, 0.02],
      [0.34, -0.2],
      [0.1, -0.24],
      [-0.12, -0.2],
    ] as const
  ).map(([x, y]): Vec => [CORD_X + x, 2.26 + y]),
  6,
  true,
);
const FOLDS: readonly (readonly Vec[])[] = (
  [
    [
      [-0.28, 0.08],
      [-0.12, 0.2],
      [0.0, 0.1],
      [0.08, 0.27],
    ],
    [
      [0.16, 0.0],
      [0.24, 0.12],
      [0.34, 0.04],
    ],
    [
      [-0.2, -0.08],
      [-0.06, -0.02],
      [0.06, -0.1],
    ],
  ] as const
).map((l) => through(l.map(([x, y]): Vec => [CORD_X + x, 2.26 + y])));
const SPOT: Vec = [-1.0, -1.95];
const at = (p: Vec): Vec => add(p, PAIN_C);
const OWN_NERVE: readonly Vec[] = through(
  [
    at([-0.95, -1.72]),
    at([-1.35, -1.25]),
    at([-2.1, -0.72]),
    [CORD_X, LEVEL.own],
  ],
  8,
);
const WALL_NERVE: readonly Vec[] = through(
  [at(SPOT), at([-1.75, -2.12]), at([-2.5, -2.0]), [CORD_X, LEVEL.wall]],
  8,
);
function pain({ step: t }: AppendicitisBuild): Element[] {
  const [first, later] = [into(t, 1), into(t, 2)];
  const early = first * (1 - later);
  const navel = at(NAVEL);
  const up = (level: number, x: number): Vec[] => [
    [x, level],
    [x, 1.95],
  ];
  const pulse = (key: string, line: readonly Vec[], fill: string): Element =>
    dots(
      Array.from({ length: 5 }, (_, i) => {
        const p = stretch(line, 0, 0.12 + i * 0.19).at(-1)!;
        return [p[0], p[1], 0.075] as const;
      }),
      fill,
      { key, ...BEHIND },
    );
  return [
    ...belly(PAIN_C, first, 0.5),
    group({ key: "cord" }, [
      facets([box(CORD_X - 0.17, -2.95, CORD_X + 0.17, 1.95)], HUE.cord, {
        key: "body",
      }),
    ]),
    group({ key: "brain" }, [
      facets([BRAIN], HUE.cord, { key: "body" }),
      strokes(FOLDS, HUE.fold, 0.045, { key: "folds" }),
    ]),
    word("brainName", "brain", [-6.45, 2.4], 0.25, "left"),
    ...small("cordName", ["spinal", "cord"], [-6.72, 1.2]),
    group({ key: "skinNerve" }, [
      strokes([[navel, [CORD_X, LEVEL.own]]], HUE.said, 0.045, {
        key: "line",
        dash: [0.12, 0.1],
      }),
    ]),
    group({ key: "ownNerves" }, [
      strokes([OWN_NERVE], HUE.own, 0.07, { key: "line" }),
      strokes([up(LEVEL.own, CORD_X - 0.07)], HUE.own, 0.05, { key: "up" }),
      ...(early > 0.3 ? [pulse("signal", OWN_NERVE, HUE.own)] : []),
    ]),
    group({ key: "wallNerves" }, [
      strokes([WALL_NERVE], HUE.wall, 0.07, { key: "line" }),
      strokes([up(LEVEL.wall, CORD_X + 0.07)], HUE.wall, 0.05, { key: "up" }),
      ...(later > 0.3 ? [pulse("signal", WALL_NERVE, HUE.wall)] : []),
    ]),
    ...part(
      "feltFirst",
      [
        hoops(
          [0.3, 0.5, 0.7].map((r) => [navel[0], navel[1], r] as const),
          HUE.own,
          0.075,
          { key: "rings" },
        ),
      ],
      early,
    ),
    ...part(
      "feltLater",
      [
        hoops(
          [0.2, 0.34].map((r) => [...at(SPOT), r] as const),
          HUE.wall,
          0.09,
          { key: "rings" },
        ),
      ],
      later,
    ),
    word("right", "their right", [-5.6, -3.28], 0.25, "left"),
    word("left", "their left", [-1.6, -3.28], 0.25, "right"),
    ...passage(
      "nervesFirst",
      "First: the appendix's own nerves",
      [
        "They are few and spread out, and sense stretching. The skin by the",
        "belly button (dashed) sends its signals to the same part of the",
        "spinal cord, so the brain feels the pain there, and only roughly.",
      ],
      [-1.05, 2.55],
      comes(t, 1),
      HUE.own,
    ),
    ...passage(
      "nervesLater",
      "Then: the nerves of the belly wall",
      [
        "When the swelling reaches the lining of the belly wall, the wall's",
        "nerves sense it. The brain can place that pain: at the lower right,",
        "where the appendix lies. It often moves within 12 to 24 hours.",
      ],
      [-1.05, 0.98],
      comes(t, 2),
      HUE.wall,
    ),
    ...part(
      "notEveryone",
      [
        word(
          "head",
          "Of 100 people with appendicitis, in how many it moved",
          [-1.05, -0.6],
          0.29,
          "left",
        ),
        hundred(
          "adults",
          [
            {
              n: Math.round((100 * MOVED.adults.moved) / MOVED.adults.people),
              fill: HUE.wall,
            },
          ],
          [-0.98, -1.05],
        ),
        ...small(
          "adultsSay",
          ["59: 69 adults at a", "hospital in Japan,", "2018 to 2020"],
          [0.62, -1.14],
        ),
        hundred(
          "children",
          [{ n: MOVED.children.moved, fill: HUE.wall }],
          [3.3, -1.05],
        ),
        ...small(
          "childrenSay",
          [
            "50: about 270",
            "children and teens",
            "in Boston (a 2007",
            "study)",
          ],
          [4.9, -1.14],
        ),
        ...small(
          "whoSays",
          [
            "Other patterns are likelier in young children, in older people",
            "and in pregnancy.",
          ],
          [-1.05, -2.95],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("Why the pain often moves", PAIN_SAID[saidAt(t)]!),
  ];
}

// ----- When it bursts ---------------------------------------------------------------------------------------------

/**
 * Of 100 people with appendicitis, in how many it had burst: 9,048 adults
 * operated on in 52 hospitals in Washington State, 2010 to 2011 (Drake and
 * others 2014); 294,544 people in Taiwan, 2000 to 2011, against operations
 * (Lin and others 2015); and 47,677 children in Sweden operated on from
 * 1987 to 2009 (Almström and others 2018).
 */
export const BURST = {
  washington: 15.8,
  taiwan: 25.23,
  sweden: [
    { key: "under5", says: "under 5", burst: 1161, all: 2180 },
    { key: "under10", says: "5 to 9", burst: 3300, all: 14212 },
    { key: "under15", says: "10 to 14", burst: 5329, all: 31285 },
  ],
} as const;
export const PER_BURST = 0.045;
export const BURSTS_SAID = [
  "An inflamed appendix that isn't treated can burst.",
  "Stool, mucus and bacteria get out through a hole into the belly.",
  "The body may wall them off in a pocket of pus, an abscess.",
  "Or the infection spreads along the lining of the belly: peritonitis.",
  "How often depends on age: in Sweden it had burst in about half of patients under 5.",
  "Appendicitis is a medical emergency, and a burst appendix can threaten life.",
] as const;
const BURST_C: Vec = [-5.35, 0.12];
const TIP: Vec = add(DOWN.at(-1)!, BURST_C);
const ROOM: readonly Vec[] = through(
  [
    [-7.4, 2.76],
    [-7.42, 0],
    [-7.3, -2.2],
    [-6.4, -3.15],
    [-4.6, -3.25],
    [-3.1, -2.9],
    [-2.55, -1.8],
    [-2.5, 0.4],
    [-2.55, 2.76],
  ],
  6,
);
function bursts({ step: t }: AppendicitisBuild): Element[] {
  const [burst, pocket, spread] = [into(t, 1), into(t, 2), into(t, 3)];
  const body = tube(moved(DOWN, BURST_C), () => 0.27);
  /** Germs strewn evenly about the hole, `far` out, within the belly and clear of the appendix. */
  const leaks = (n: number, far: number): Vec[] =>
    Array.from({ length: n }, (_, i): Vec => {
      const a = 2.4 * i;
      const r = far * Math.sqrt((i + 0.5) / n);
      return [TIP[0] + r * libm.cos(a), TIP[1] - 0.1 + r * libm.sin(a) * 0.76];
    }).filter(
      (p) => inside(ROOM, p) && distanceTo(ROOM, p) > 0.14 && !inside(body, p),
    );
  return [
    group({ key: "space" }, [
      facets([ROOM], hueMix(HUE.colonIn, HUE.pus, 0.28 * spread), {
        key: "body",
      }),
      strokes([ROOM], hueMix(HUE.lining, HUE.sore, spread), 0.1, {
        key: "liningLine",
      }),
    ]),
    ...bowelStart(BURST_C),
    ...part(
      "abscess",
      [
        facets(
          [
            Array.from({ length: 30 }, (_, i) => {
              const a = (TAU * i) / 30;
              return add(
                [
                  (0.66 + 0.03 * libm.sin(5 * a)) * libm.cos(a),
                  0.52 * libm.sin(a),
                ],
                [TIP[0], TIP[1] - 0.12],
              );
            }),
          ],
          HUE.pus,
          { key: "pus", ...BEHIND },
        ),
      ],
      pocket * (1 - spread),
    ),
    group({ key: "appendixSore" }, [largeAppendix(BURST_C, 1)]),
    ...part(
      "hole",
      [
        dots([[TIP[0] + 0.02, TIP[1] - 0.12, 0.13]], INK, {
          key: "gap",
          ...BEHIND,
        }),
        dots(
          leaks(
            Math.round(lerp(40, 150, spread)),
            lerp(lerp(0.62, 0.56, pocket), 2.5, spread),
          ).map((p) => [p[0], p[1], 0.045] as const),
          HUE.germ,
          { key: "leak", ...BEHIND },
        ),
      ],
      burst,
    ),
    ...bowelNames(BURST_C, HUE.onBowel),
    word("liningName", "lining", [-3.72, 2.3], 0.25, "left", HUE.onBowel),
    leader("lining", [-3.0, 2.38], [-2.62, 2.38]),
    ...passage(
      "getsOut",
      "When it bursts",
      [
        "The pain may get better for a short time. Then severe pain usually",
        "spreads across the belly.",
      ],
      [-1.95, 2.55],
      comes(t, 1),
    ),
    ...passage(
      "pocketSays",
      "An abscess",
      ["Doctors usually drain the pus."],
      [-1.95, 1.3],
      comes(t, 2),
    ),
    ...passage(
      "spreadSays",
      "Peritonitis",
      ["It needs surgery at once, to clean the belly."],
      [2.0, 1.3],
      comes(t, 3),
    ),
    ...part(
      "howOften",
      [
        word(
          "head",
          "Of 100 people with appendicitis, in how many it had burst",
          [-1.95, 0.34],
          0.29,
          "left",
        ),
        ...small(
          "washingtonName",
          ["9,048 adults in Washington State,", "US, 2010 to 2011"],
          [-1.95, -0.06],
        ),
        ...bar(
          "washington",
          [-1.95, -0.62],
          BURST.washington * PER_BURST,
          HUE.bar,
          `${Math.round(BURST.washington)}`,
        ),
        ...small(
          "taiwanName",
          ["294,544 people of all ages in", "Taiwan, 2000 to 2011"],
          [-1.95, -1.08],
        ),
        ...bar(
          "taiwan",
          [-1.95, -1.64],
          BURST.taiwan * PER_BURST,
          HUE.bar,
          `${Math.round(BURST.taiwan)}`,
        ),
        ...small(
          "swedenName",
          ["47,677 children operated on in", "Sweden, 1987 to 2009"],
          [3.1, -0.06],
        ),
        ...BURST.sweden.flatMap((r, i) => {
          const y = -0.66 - 0.34 * i;
          const share = (100 * r.burst) / r.all;
          return [
            word(`${r.key}Age`, r.says, [3.1, y - 0.09], 0.25, "left"),
            ...bar(
              r.key,
              [4.3, y],
              share * PER_BURST,
              HUE.bar,
              `${Math.round(share)}`,
            ),
          ];
        }),
        ...small("apart", ["Each study counted in its own way."], [3.1, -1.76]),
      ],
      comes(t, 4),
    ),
    ...passage(
      "help",
      "When to get help, from the UK's health service",
      [
        "The same day: belly pain that keeps getting worse, doesn't go away, or",
        "moves to the lower right. An emergency: severe belly pain; or confusion,",
        "blotchy or paler skin, or trouble breathing.",
      ],
      [-1.95, -2.22],
      comes(t, 5),
    ),
    ...titles("When an appendix bursts", BURSTS_SAID[saidAt(t)]!),
  ];
}

// ----- Who gets it ------------------------------------------------------------------------------------------------

/**
 * People with appendicitis in Taiwan by age, 294,544 of them, 2000 to
 * 2011; and new cases a year in every 100,000 people, those ages with the
 * lowest and the highest rates (Lin and others 2015).
 */
export const AGES = [
  { key: "under15s", says: "under 15", people: 38222 },
  { key: "to29", says: "15 to 29", people: 91965 },
  { key: "to44", says: "30 to 44", people: 78384 },
  { key: "to59", says: "45 to 59", people: 48590 },
  { key: "over60", says: "60 and up", people: 37383 },
] as const;
export const ALL_AGES = 294544;
export const PER_AGE = 0.1;
interface Rate {
  readonly key: string;
  readonly says: string;
  readonly males?: number;
  readonly females?: number;
}
export const RATES: readonly Rate[] = [
  { key: "babies", says: "under 5", males: 16.62, females: 12.9 },
  { key: "teens", says: "15 to 19, the most for males", males: 152.92 },
  { key: "twenties", says: "20 to 24, the most for females", females: 137.2 },
  { key: "allAges", says: "all ages", males: 114.38, females: 100.96 },
];
export const PER_RATE = 0.021;
/** Of 100, how many get it in a lifetime, worked out from the US rates of 1979 to 1984 (Addiss and others 1990). */
export const LIFETIME = { males: 8.6, females: 6.7 } as const;
export const WHO_SAID = [
  "Anyone can get it. In Taiwan it came most often between 15 and 29.",
  "Few small children get it. Males have it a little more often than females.",
  "In a US study, about 9 of 100 males and 7 of 100 females would have it in a lifetime.",
  "How common it is has changed over time, and nobody is sure why.",
] as const;
function who({ step: t }: AppendicitisBuild): Element[] {
  let y = 1.68;
  return [
    ...passage(
      "taiwanHead",
      "Of 100 with it, how old",
      ["294,544 people, Taiwan,", "2000 to 2011"],
      [-7.45, 2.55],
    ),
    group(
      { key: "byAge" },
      AGES.flatMap((r, i) => {
        const v = Math.round((100 * r.people) / ALL_AGES);
        const at = 1.2 - 0.52 * i;
        return [
          word(`${r.key}Age`, r.says, [-7.45, at - 0.09], 0.25, "left"),
          ...bar(r.key, [-6.05, at], v * PER_AGE, HUE.bar, `${v}`),
        ];
      }),
    ),
    ...part(
      "newCases",
      [
        word("head", "New cases in Taiwan", [-1.95, 2.55], 0.29, "left"),
        ...small("says", ["a year, in every 100,000 people"], [-1.95, 2.17]),
        ...RATES.flatMap((r) => {
          const said = word(`${r.key}Age`, r.says, [-1.95, y], 0.25, "left");
          y -= 0.24;
          const bars = (["males", "females"] as const).flatMap((sex) => {
            const v = r[sex];
            if (v === undefined) {
              return [];
            }
            const at = y;
            y -= 0.3;
            return bar(
              `${r.key}_${sex}`,
              [-1.95, at],
              v * PER_RATE,
              HUE[sex],
              `${Math.round(v)}`,
            );
          });
          y -= 0.14;
          return [said, ...bars];
        }),
      ],
      comes(t, 1),
    ),
    ...part(
      "sexes",
      [
        facets([box(-7.45, -1.78, -7.2, -1.53)], HUE.males, {
          key: "malesKey",
          ...BEHIND,
        }),
        word("malesSay", "males", [-7.08, -1.75], 0.25, "left"),
        facets([box(-5.95, -1.78, -5.7, -1.53)], HUE.females, {
          key: "femalesKey",
          ...BEHIND,
        }),
        word("femalesSay", "females", [-5.58, -1.75], 0.25, "left"),
      ],
      comes(t, 1),
    ),
    ...part(
      "lifetime",
      [
        word("head", "In a lifetime", [3.65, 2.55], 0.29, "left"),
        ...small(
          "says",
          [
            "worked out from how many",
            "got it in the US at each",
            "age, 1979 to 1984",
          ],
          [3.65, 2.17],
        ),
        ...(["males", "females"] as const).flatMap((sex, i) => {
          const top = 0.98 - 1.72 * i;
          const n = Math.round(LIFETIME[sex]);
          return [
            hundred(sex, [{ n, fill: HUE[sex] }], [3.72, top]),
            ...small(
              `${sex}Say`,
              [`${n} of 100`, sex, `(${LIFETIME[sex]})`],
              [5.4, top - 0.4],
            ),
          ];
        }),
      ],
      comes(t, 2),
    ),
    ...passage(
      "changing",
      "It changes over time",
      [
        "In Sweden, new cases in children under 15 fell from 178 a year in every 100,000 in 1987 to",
        "100 in 2013. In the US, they rose from 76 a year in every 100,000 people in 1993 to 94 in 2008.",
      ],
      [-7.45, -2.45],
      comes(t, 3),
    ),
    ...titles("Who gets appendicitis", WHO_SAID[saidAt(t)]!),
  ];
}

// ----- What treatments do -----------------------------------------------------------------------------------------

export const TREATED_SAID = [
  "Appendicitis is usually treated in the hospital, most often by taking the appendix out.",
  "The appendix is cut off where it joins the large intestine, and the end is closed.",
  "In some mild cases, antibiotics alone clear the infection, and the appendix stays.",
  "A burst appendix takes more: the belly is cleaned, or an abscess is drained.",
] as const;
const TREAT_C: Vec = [-5.2, 0.12];
function treated({ step: t }: AppendicitisBuild): Element[] {
  const [out, back, burst] = [into(t, 1), into(t, 2), into(t, 3)];
  const gone = out * (1 - back);
  const calm = back * (1 - burst);
  const root = add(ROOT, TREAT_C);
  const tip = add(DOWN.at(-1)!, TREAT_C);
  return [
    ...bowelStart(TREAT_C),
    ...part(
      "pusAround",
      [
        facets(
          [
            Array.from({ length: 30 }, (_, i) => {
              const a = (TAU * i) / 30;
              return add(tip, [
                (0.62 + 0.03 * libm.sin(5 * a)) * libm.cos(a),
                -0.1 + 0.5 * libm.sin(a),
              ]);
            }),
          ],
          HUE.pus,
          { key: "pus", ...BEHIND },
        ),
      ],
      burst,
    ),
    ...part(
      "appendixSore",
      [largeAppendix(TREAT_C, 1 - 0.85 * calm)],
      1 - gone,
    ),
    ...part(
      "takenOut",
      [
        strokes([moved(stretch(DOWN, 0.12, 1), TREAT_C)], HUE.said, 0.05, {
          key: "was",
          dash: [0.12, 0.12],
        }),
        strokes(
          [-0.12, 0, 0.12].map((d): Vec[] => [
            [root[0] + 0.02 + d, root[1] - 0.05],
            [root[0] + 0.1 + d, root[1] - 0.27],
          ]),
          HUE.surgery,
          0.06,
          { key: "closed" },
        ),
      ],
      gone,
    ),
    ...part(
      "medicine",
      [
        dots(
          Array.from({ length: 11 }, (_, i) => {
            const p = stretch(DOWN, 0, 0.2 + i * 0.075).at(-1)!;
            return [
              p[0] + TREAT_C[0] + (i % 2 === 0 ? 0.3 : -0.3),
              p[1] + TREAT_C[1],
              0.055,
            ] as const;
          }),
          HUE.medicine,
          { key: "drops", ...BEHIND },
        ),
      ],
      calm,
    ),
    ...part(
      "drain",
      [
        strokes(
          [
            through([
              [tip[0] + 0.25, tip[1] - 0.2],
              [tip[0] + 1.0, tip[1] - 0.35],
              [tip[0] + 1.7, tip[1] + 0.05],
              [tip[0] + 2.25, tip[1] + 0.1],
            ]),
          ],
          HUE.surgery,
          0.12,
          { key: "drainTube" },
        ),
      ],
      burst,
    ),
    ...bowelNames(TREAT_C),
    ...passage(
      "surgery",
      "Taking it out",
      [
        "This is the usual treatment, mostly done through small cuts.",
        "People don't need their appendix: they live healthily without it.",
      ],
      [-1.7, 2.55],
      comes(t, 1),
    ),
    ...passage(
      "antibioticsFirst",
      "Antibiotics first",
      [
        "Antibiotics can kill the bacteria, and the swelling goes down. The",
        "appendix can get inflamed again later, and be taken out then.",
        "Who does well this way is still being studied.",
      ],
      [-1.7, 1.2],
      comes(t, 2),
    ),
    ...passage(
      "afterBurst",
      "After it has burst",
      [
        "When the infection has spread, surgeons usually operate at once,",
        "clean the belly and take the appendix out. An abscess is usually",
        "drained first.",
      ],
      [-1.7, -0.49],
      comes(t, 3),
    ),
    ...titles("How appendicitis is treated", TREATED_SAID[saidAt(t)]!),
  ];
}

/**
 * Three trials of surgery against antibiotics first. Of 100 given
 * antibiotics, how many had the appendix out: 776 adults in the US, within
 * 90 days (CODA 2020); 257 adults in Finland, within 1, 5 and 10 years
 * (Salminen and others 2018 and 2026). Of 100 children, for how many the
 * treatment had failed within a year: 452 given antibiotics and 394 given
 * surgery (St Peter and others 2025). `troubled` is how many had
 * complications, of 100.
 */
export const TRIALS = {
  us: { out: 29, troubled: { antibiotics: 8.1, surgery: 3.5 } },
  finland: {
    out: [70 / 256, 100 / 256, 112 / 253],
    troubled: { antibiotics: 8.5, surgery: 27.4 },
  },
  children: { antibiotics: 153 / 452, surgery: 28 / 394 },
} as const;
export const PER_TROUBLED = 0.06;
export const TRIALS_SAID = [
  "In a US trial, 29 of 100 given antibiotics first had their appendix out within 90 days.",
  "In a Finnish trial, 44 of 100 given antibiotics first had it out within 10 years.",
  "In a trial in children, treatment failed more often with antibiotics than with surgery.",
] as const;
const TRIAL_X = [-7.45, -2.35, 2.75] as const;
const troubled = (
  key: string,
  [x, y]: Vec,
  when: string,
  v: { readonly antibiotics: number; readonly surgery: number },
): Element[] => [
  word(`${key}Trouble`, `Complications ${when}`, [x, y], 0.25, "left"),
  ...(["antibiotics", "surgery"] as const).flatMap((k, i) => [
    word(
      `${key}_${k}Name`,
      k,
      [x, y - 0.38 - 0.34 * i],
      0.25,
      "left",
      HUE.said,
    ),
    ...bar(
      `${key}_${k}`,
      [x + 1.5, y - 0.29 - 0.34 * i],
      v[k] * PER_TROUBLED,
      k === "surgery" ? HUE.surgery : HUE.medicine,
      `${v[k]}`,
    ),
  ]),
];
function trials({ step: t }: AppendicitisBuild): Element[] {
  const [a, b, c] = TRIAL_X;
  const top = 1.0;
  const [one, five, ten] = TRIALS.finland.out.map((v) => Math.round(100 * v));
  const failed = {
    antibiotics: Math.round(100 * TRIALS.children.antibiotics),
    surgery: Math.round(100 * TRIALS.children.surgery),
  };
  return [
    group({ key: "usTrial" }, [
      word("head", "Adults in the US", [a, 2.55], 0.29, "left"),
      ...small(
        "says",
        [
          "1,552 people, 25 hospitals, 2016 to",
          "2020, half given antibiotics first",
        ],
        [a, 2.17],
      ),
      hundred("out", [{ n: TRIALS.us.out, fill: HUE.bar }], [a + 0.07, top]),
      ...small(
        "outSays",
        [
          "Of 100 given",
          "antibiotics, 29 had",
          "their appendix out",
          "within 90 days",
        ],
        [a + 1.65, top - 0.1],
      ),
      ...troubled("us", [a, -1.0], "in 90 days, of 100", TRIALS.us.troubled),
      ...small(
        "health",
        [
          "By their own scores, the two groups'",
          "health was alike after 30 days.",
        ],
        [a, -2.2],
      ),
    ]),
    ...part(
      "finnishTrial",
      [
        word("head", "Adults in Finland", [b, 2.55], 0.29, "left"),
        ...small(
          "says",
          ["530 people, 6 hospitals, 2009 to", "2012, followed for 10 years"],
          [b, 2.17],
        ),
        hundred(
          "out",
          [
            { n: one!, fill: HUE.bar },
            { n: five! - one!, fill: HUE.later },
            { n: ten! - five!, fill: HUE.latest },
          ],
          [b + 0.07, top],
        ),
        ...small(
          "outSays",
          [
            "Of 100 given",
            `antibiotics, ${one} had`,
            "it out in 1 year,",
            `${five} in 5 years,`,
            `${ten} in 10 years`,
          ],
          [b + 1.65, top - 0.1],
        ),
        ...troubled(
          "finland",
          [b, -1.0],
          "in 10 years, of 100",
          TRIALS.finland.troubled,
        ),
        ...small(
          "health",
          [
            "The surgery was open, through a",
            "larger cut, and not through small",
            "ones. Quality of life was alike.",
          ],
          [b, -2.2],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "childrenTrial",
      [
        word("head", "Children aged 5 to 16", [c, 2.55], 0.29, "left"),
        ...small(
          "says",
          ["936 children, 11 hospitals in 5", "countries, 2016 to 2021"],
          [c, 2.17],
        ),
        hundred(
          "antibioticsFailed",
          [{ n: failed.antibiotics, fill: HUE.medicine }],
          [c + 0.07, top],
        ),
        ...small(
          "antibioticsSay",
          [
            "Of 100 given",
            `antibiotics, it had`,
            `failed in ${failed.antibiotics}`,
            "within a year",
          ],
          [c + 1.65, top - 0.1],
        ),
        hundred(
          "surgeryFailed",
          [{ n: failed.surgery, fill: HUE.surgery }],
          [c + 0.07, top - 1.75],
        ),
        ...small(
          "surgerySays",
          [
            "Of 100 given",
            `surgery, in ${failed.surgery}:`,
            "nearly always, the",
            "appendix taken out",
            "was healthy",
          ],
          [c + 1.65, top - 1.85],
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "apart",
      small(
        "says",
        [
          "Each trial counted different things in different people, so their numbers can't be compared directly.",
        ],
        [-7.45, -3.28],
      ),
      comes(t, 2),
    ),
    ...titles(
      "Surgery, or antibiotics first: three trials",
      TRIALS_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<AppendicitisView, (b: AppendicitisBuild) => readonly Element[]>
> = { inflamed, place, pain, bursts, who, treated, trials };
const SILHOUETTE: Readonly<Record<AppendicitisView, readonly string[]>> = {
  inflamed: ["cecumCut", "appendixCut"],
  place: ["person", "cecum", "smallEnd", "appendixLarge"],
  pain: ["person", "cord", "brain"],
  bursts: ["space"],
  who: ["byAge"],
  treated: ["cecum", "smallEnd", "appendixSore"],
  trials: ["usTrial"],
};
const INKED = [
  "body",
  "wall",
  "large",
  ...AGES.map((r) => r.key),
  "us_antibiotics",
  "us_surgery",
] as const;
export const drawAppendicitis = (b: AppendicitisBuild): Element[] => [
  group(
    { key: "appendicitisDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const APPENDICITIS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function appendicitisAnchors(b: AppendicitisBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "inflamed":
      return {
        cecumCut: [-7, 1.6],
        appendixCut: alongCut(0.7),
        ...(into(t, 1) * (1 - into(t, 3)) > 0.3
          ? { block: alongCut(0.085) }
          : {}),
        ...from(3, { stoolFound: [0.57, -0.74] }),
        ...from(4, { unknown: [0.6, -2.68] }),
      };
    case "place":
      return {
        person: add([1.4, 1.8], PLACE_C),
        inBelly: add([-0.8, -1.9], PLACE_C),
        cecum: add([-1.0, 0.6], LARGE),
        smallEnd: add([1.5, 0.7], LARGE),
        appendixLarge: add([0.1, -1.4], LARGE),
        ...from(2, { lies: [2.85, 1.05] }),
        ...from(3, { use: [2.85, -1.65] }),
      };
    case "pain":
      return {
        person: at([1.4, 1.8]),
        inBelly: at([-0.8, -1.9]),
        cord: [CORD_X, 0.6],
        ownNerves: OWN_NERVE[16]!,
        wallNerves: WALL_NERVE[12]!,
        ...(into(t, 1) * (1 - into(t, 2)) > 0.3
          ? { feltFirst: add(at(NAVEL), [0.7, 0]) }
          : {}),
        ...(into(t, 2) > 0.3 ? { feltLater: add(at(SPOT), [0.34, 0]) } : {}),
        ...from(3, { notEveryone: [-0.98, -1.05] }),
      };
    case "bursts":
      return {
        space: [-3.2, 1.6],
        appendixSore: add([0.1, -1.4], BURST_C),
        ...(into(t, 1) > 0.3 ? { hole: [TIP[0], TIP[1] - 0.12] } : {}),
        ...(into(t, 2) * (1 - into(t, 3)) > 0.3
          ? { abscess: [TIP[0] + 0.45, TIP[1] - 0.12] }
          : {}),
        ...from(4, { howOften: [-1.8, -0.62] }),
        ...from(5, { help: [-1.85, -2.12] }),
      };
    case "who":
      return {
        byAge: [-5, 0.68],
        ...from(1, { newCases: [-1.5, 1.44] }),
        ...from(2, { lifetime: [3.72, 0.98] }),
        ...from(3, { changing: [-7.3, -2.35] }),
      };
    case "treated":
      return {
        cecum: add([-1.0, 0.6], TREAT_C),
        ...(into(t, 1) * (1 - into(t, 2)) < 0.7
          ? { appendixSore: add([0.1, -1.4], TREAT_C) }
          : { takenOut: add([0.12, -1.6], TREAT_C) }),
        ...from(2, { antibioticsFirst: [-1.6, 1.3] }),
        ...from(3, { afterBurst: [-1.6, -0.39] }),
      };
    default:
      return {
        usTrial: [TRIAL_X[0] + 0.07, 1.0],
        ...from(1, { finnishTrial: [TRIAL_X[1] + 0.07, 1.0] }),
        ...from(2, { childrenTrial: [TRIAL_X[2] + 0.07, 1.0] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const INFLAMED = `${IN("inflamed")}, the default`;
const BELLY = `${IN("place")} or "pain"`;
const DRAWN: Readonly<Record<string, string>> = {
  cecumCut: INFLAMED,
  appendixCut: INFLAMED,
  block: `${INFLAMED}, at steps 1 and 2`,
  stoolFound: `${INFLAMED}, from step 3`,
  unknown: `${INFLAMED}, at step 4`,
  person: BELLY,
  inBelly: BELLY,
  cecum: `${IN("place")}, "bursts" or "treated"`,
  smallEnd: `${IN("place")}, "bursts" or "treated"`,
  appendixLarge: IN("place"),
  lies: `${IN("place")} from step 2`,
  use: `${IN("place")} at step 3`,
  cord: IN("pain"),
  ownNerves: IN("pain"),
  wallNerves: IN("pain"),
  feltFirst: `${IN("pain")} at step 1`,
  feltLater: `${IN("pain")} from step 2`,
  notEveryone: `${IN("pain")} from step 3`,
  space: IN("bursts"),
  appendixSore: `${IN("bursts")}, and with "treated" but at step 1`,
  hole: `${IN("bursts")} from step 1`,
  abscess: `${IN("bursts")} at step 2`,
  howOften: `${IN("bursts")} from step 4`,
  help: `${IN("bursts")} at step 5`,
  byAge: IN("who"),
  newCases: `${IN("who")} from step 1`,
  lifetime: `${IN("who")} from step 2`,
  changing: `${IN("who")} at step 3`,
  takenOut: `${IN("treated")} at step 1`,
  antibioticsFirst: `${IN("treated")} from step 2`,
  afterBurst: `${IN("treated")} at step 3`,
  usTrial: IN("trials"),
  finnishTrial: `${IN("trials")} from step 1`,
  childrenTrial: `${IN("trials")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "inflamed" an appendix cut open as it swells, blocked or not, and what isn't understood; "place" where the appendix is, how it lies, and what is known of what it does; "pain" the two sets of nerves, and why the pain often moves; "bursts" what follows when it bursts, how often it does, and when to get help; "who" who gets it, by age and sex; "treated" surgery, antibiotics first, and after a burst; "trials" three trials of the two. */
  shows: z.enum(APPENDICITIS_VIEWS).default("inflamed"),
  /** "inflamed": 0 healthy, 1 blocked, 2 inflamed, 3 inflamed with no block, 4 what isn't understood. "place": 0 the belly, 1 its length, 2 the ways it lies, 3 what it does. "pain": 0 the two sets of nerves, 1 felt around the belly button, 2 at the lower right, 3 how many don't have that, 4 when it needs help. "bursts": 0 inflamed, 1 burst, 2 an abscess, 3 peritonitis, 4 how often, 5 when to get help. "who": 0 by age, 1 new cases a year, 2 in a lifetime, 3 over the years. "treated": 0 inflamed, 1 taken out, 2 antibiotics first, 3 after a burst. "trials": 0 the US, 1 Finland, 2 children. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): AppendicitisBuild {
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

export const Appendicitis = component({
  describe:
    "What appendicitis is: how an appendix gets inflamed, where it lies, why the pain often moves, what follows when it bursts, who gets it, and what treatments do.",
  props,
  presets: "asset",
  render: (p: Props) => drawAppendicitis(buildOf(p)),
  anchors: (p: Props) => appendicitisAnchors(buildOf(p)),
  bounds: () => APPENDICITIS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawAppendicitis(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
