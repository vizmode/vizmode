/**
 * What endometriosis is (notebooks/assets.md, "Endometriosis"): where
 * tissue like the lining of the uterus grows outside it; what happens to
 * both over a month; why it can hurt, and that how much there is doesn't
 * say how much it hurts; the ideas of how it begins; how common it is
 * and how long it takes to be named; having children; and what
 * treatments aim at.
 *
 * The organs are diagrams. Dots and bars are as many, or as long, as the
 * numbers beside them (`FOUND`, `LINKED`, `COMMON`, `DELAY`, `FINLAND`,
 * `AGAIN`).
 */

import { lined, part } from "./cell-draw.ts";
import { add, dots, facets, rings, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { hueMix, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const ENDOMETRIOSIS_VIEWS = [
  "places",
  "month",
  "pain",
  "begin",
  "who",
  "children",
  "treated",
] as const;
export type EndometriosisView = (typeof ENDOMETRIOSIS_VIEWS)[number];
export const LAST: Readonly<Record<EndometriosisView, number>> = {
  places: 3,
  month: 4,
  pain: 4,
  begin: 3,
  who: 2,
  children: 3,
  treated: 3,
};
export interface EndometriosisBuild {
  readonly shows: EndometriosisView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  /** The uterus's wall, its tubes, and the ovaries. */
  uterus: "#e3a79c",
  uterusRim: "#b9766b",
  tube: "#dc9a8e",
  ovary: "#ead7a8",
  ovaryRim: "#b89a5c",
  band: "#c99a86",
  /** The uterus's lining, and the tissue like it. */
  lining: "#c93f68",
  blood: "#d8343b",
  bladder: "#e8cf8e",
  bladderRim: "#b3954e",
  bowel: "#cfa58f",
  bowelRim: "#96705c",
  bone: "#e9e2d0",
  boneRim: "#a99d80",
  /** The thin skin over the organs. */
  skin: "#8fa9c4",
  tissue: "#f3d9cc",
  tissueRim: "#c39a86",
  immune: "#8a63b8",
  nerve: "#c08a12",
  scar: "#6f7f8c",
  seed: "#4c9a7c",
  lymph: "#4c86b8",
  bar: "#7b8490",
  yes: "#3f8f86",
  again: "#c8763a",
  none: "#aeb9c4",
  badge: "#33475b",
  onBadge: "#ffffff",
  onTissue: "#5a2b26",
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
const leader = (key: string, from: Vec, to: Vec): Element =>
  lines([[from, to]], 0.025, { key: `${key}Leader` });

/** How far apart the dots of a hundred lie. */
const EACH = 0.145;
/** A hundred people as ten rows of ten dots, `n` of them in a color and the rest gray. */
const hundred = (key: string, n: number, fill: string, [x, y]: Vec): Element =>
  group(
    { key },
    (
      [
        ["counted", 0, n, fill],
        ["rest", n, 100, HUE.none],
      ] as const
    ).map(([k, a, b, color]) =>
      dots(
        Array.from({ length: b - a }, (_, j) => {
          const i = a + j;
          return [
            x + EACH * (i % 10),
            y - EACH * Math.floor(i / 10),
            0.06,
          ] as const;
        }),
        color,
        { key: k, ...BEHIND },
      ),
    ),
  );
const bar = (
  key: string,
  [x, y]: Vec,
  long: number,
  fill: string,
  says: string,
): Element[] => [
  facets([box(x, y - 0.11, x + long, y + 0.11)], fill, { key, ...BEHIND }),
  word(`${key}Says`, says, [x + long + 0.1, y - 0.09], 0.25, "left"),
];
/** A number in a disk, that ties a bar to its place. */
const badge = (key: string, n: number, [x, y]: Vec): Element =>
  group({ key }, [
    dots([[x, y, 0.17]], HUE.badge, { key: "disk", ...BEHIND }),
    word("n", String(n), [x, y - 0.088], 0.25, "center", HUE.onBadge),
  ]);

const round = ([x, y]: Vec, rx: number, ry = rx, n = 28): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / n;
    return [x + rx * libm.cos(a), y + ry * libm.sin(a)];
  });
const mirrored = (line: readonly Vec[]): Vec[] =>
  line.map(([x, y]): Vec => [-x, y]);

// ----- The organs from the front ----------------------------------------------------------------------------------

/** Half of the uterus's outline, from the middle of its top down to where the vagina starts. */
const HALF_UTERUS: readonly Vec[] = [
  [0, 0.98],
  [0.34, 0.95],
  [0.6, 0.76],
  [0.56, 0.42],
  [0.36, 0.02],
  [0.25, -0.24],
  [0.29, -0.5],
  [0.24, -0.72],
  [0, -0.76],
];
const UTERUS = through(
  [...HALF_UTERUS, ...mirrored(HALF_UTERUS.slice(1, -1)).toReversed()],
  5,
  true,
);
/** Half of the space inside it, as wide as with no lining. */
const HALF_SPACE: readonly Vec[] = [
  [0, 0.62],
  [0.36, 0.62],
  [0.24, 0.26],
  [0.1, -0.08],
  [0.045, -0.24],
  [0.05, -0.72],
];
const space = (by: number): Vec[] => {
  const half = HALF_SPACE.map(([x, y]): Vec => [
    Math.max(0, x - (y > -0.2 ? by * (x > 0 ? 1 : 0) : 0)),
    y > 0.5 ? y - by : y,
  ]);
  return [...half, ...mirrored(half.slice(1)).toReversed()];
};
const TUBE = through(
  [
    [0.52, 0.72],
    [0.85, 0.86],
    [1.25, 0.88],
    [1.62, 0.66],
    [1.74, 0.36],
  ],
  8,
);
/** The open end of a tube, its fringe. */
const FRINGE: readonly (readonly Vec[])[] = [-0.22, -0.08, 0.06, 0.2].map(
  (d): Vec[] => [
    [1.74, 0.38],
    [1.74 + d, 0.16 - Math.abs(d) * 0.1],
  ],
);
export const OVARY: Vec = [1.32, 0.1];
/** The bands behind the uterus, out to the back of the pelvis. */
const BANDS = through(
  [
    [0.24, -0.34],
    [0.62, -0.5],
    [1.0, -0.84],
  ],
  8,
);
const VAGINA: readonly Vec[] = [
  [0.2, -0.7],
  [0.23, -1.0],
  [0.23, -1.35],
];
/** Where tissue is drawn outside the uterus from the front, and how large. */
const FRONT_SPOTS = [
  [1.2, 0.2, 0.1],
  [1.47, 0.02, 0.08],
  [-1.28, 0.18, 0.11],
  [-1.5, 0.06, 0.07],
  [0.72, -0.58, 0.075],
  [-0.66, -0.53, 0.08],
  [0.95, -0.2, 0.065],
  [-0.98, -0.18, 0.06],
  [0.53, 0.32, 0.055],
] as const satisfies readonly (readonly [number, number, number])[];
interface Organs {
  /** How thick the lining is, 0 to 1. */
  readonly thick?: number;
  /** How large the patches are drawn, 0 to 1. */
  readonly patches?: number;
  /** Only so many of them. */
  readonly only?: number;
  readonly pale?: number;
}
/** The uterus, its tubes and the ovaries from the front, `c` the middle and `k` the size. */
function organs(
  key: string,
  c: Vec,
  k: number,
  {
    thick = 0.5,
    patches = 0,
    only = FRONT_SPOTS.length,
    pale = 0,
  }: Organs = {},
  within: readonly Element[] = [],
): Element {
  const at = ([x, y]: Vec): Vec => [c[0] + x * k, c[1] + y * k];
  const two = (line: readonly Vec[]): Vec[][] => [
    line.map(at),
    mirrored(line).map(at),
  ];
  return group({ key }, [
    strokes(two(BANDS), HUE.band, 0.085 * k, { key: "bands" }),
    strokes(
      two([
        [1.02, 0.12],
        [0.52, 0.44],
      ]),
      HUE.band,
      0.06 * k,
      { key: "holds" },
    ),
    strokes(two(VAGINA), HUE.uterusRim, 0.05 * k, { key: "vagina" }),
    strokes([...two(TUBE), ...FRINGE.flatMap(two)], HUE.uterusRim, 0.17 * k, {
      key: "tubeRims",
    }),
    strokes([...two(TUBE), ...FRINGE.flatMap(two)], HUE.tube, 0.11 * k, {
      key: "tubes",
    }),
    facets(two(round(OVARY, 0.35, 0.24)), HUE.ovary, { key: "ovaries" }),
    rings(two(round(OVARY, 0.35, 0.24)), HUE.ovaryRim, 0.03 * k, {
      key: "ovaryRims",
    }),
    facets([UTERUS.map(at)], HUE.uterus, { key: "wall" }),
    rings([UTERUS.map(at)], HUE.uterusRim, 0.03 * k, { key: "wallRim" }),
    facets([space(-0.03).map(at)], HUE.lining, { key: "liningTissue" }),
    facets([space(lerp(0.02, 0.15, thick)).map(at)], HUE.tissue, {
      key: "cavity",
      ...BEHIND,
    }),
    ...(patches <= 0.01
      ? []
      : [
          dots(
            FRONT_SPOTS.slice(0, only).map(
              ([x, y, r]) => [...at([x, y]), r * k * patches] as const,
            ),
            hueMix(HUE.lining, HUE.tissue, pale),
            { key: "patches", ...BEHIND },
          ),
        ]),
    ...within,
  ]);
}

// ----- The organs from the side -----------------------------------------------------------------------------------

const S_BLADDER = through(
  [
    [-1.32, -0.2],
    [-0.95, 0.02],
    [-0.42, -0.08],
    [-0.28, -0.42],
    [-0.62, -0.75],
    [-1.12, -0.68],
  ],
  6,
  true,
);
const S_UTERUS = through(
  [
    [0.22, -0.68],
    [0.42, -0.52],
    [0.4, -0.2],
    [0.3, 0.22],
    [0.02, 0.62],
    [-0.42, 0.82],
    [-0.82, 0.68],
    [-0.8, 0.34],
    [-0.4, 0.14],
    [-0.02, -0.12],
    [0.08, -0.46],
  ],
  6,
  true,
);
const S_SPACE = through(
  [
    [0.25, -0.56],
    [0.2, -0.2],
    [-0.06, 0.18],
    [-0.5, 0.48],
  ],
  8,
);
const S_BOWEL = through(
  [
    [1.29, 1.2],
    [1.59, 0.75],
    [1.47, 0.2],
    [1.25, -0.3],
    [1.22, -0.8],
    [0.99, -1.2],
    [0.89, -1.6],
  ],
  8,
);
const S_BONES: readonly (readonly Vec[])[] = [
  through(
    [
      [1.89, 1.3],
      [2.27, 0.6],
      [2.29, -0.1],
      [1.99, -0.72],
      [1.63, -0.98],
    ],
    8,
  ),
];
const S_FRONT_BONE = round([-1.72, -0.55], 0.17, 0.34);
const S_VAGINA: readonly (readonly Vec[])[] = [
  [
    [0.12, -0.62],
    [0.02, -1.1],
    [-0.12, -1.6],
  ],
  [
    [0.4, -0.55],
    [0.3, -1.1],
    [0.14, -1.6],
  ],
];
/** The thin skin that drapes over the organs, down into the pouch behind the uterus. */
const S_SKIN = through(
  [
    [-1.5, 0.5],
    [-1.1, 0.1],
    [-0.8, 0.12],
    [-0.98, 0.52],
    [-0.8, 0.88],
    [-0.38, 0.95],
    [0.14, 0.68],
    [0.44, 0.22],
    [0.56, -0.3],
    [0.86, -0.42],
    [1.02, -0.12],
    [1.22, 0.36],
    [1.3, 0.72],
    [1.13, 1.12],
  ],
  8,
);
const SIDE_SPOTS = [
  [0.8, -0.34, 0.1],
  [0.99, -0.16, 0.07],
  [0.5, 0.0, 0.08],
  [-0.92, 0.14, 0.085],
  [-0.74, 0.1, 0.055],
] as const satisfies readonly (readonly [number, number, number])[];
function side(key: string, c: Vec, k: number, patches: number): Element {
  const at = ([x, y]: Vec): Vec => [c[0] + x * k, c[1] + y * k];
  return group({ key }, [
    strokes(
      S_BONES.map((l) => l.map(at)),
      HUE.boneRim,
      0.32 * k,
      { key: "tailboneRim" },
    ),
    strokes(
      S_BONES.map((l) => l.map(at)),
      HUE.bone,
      0.25 * k,
      { key: "tailbone" },
    ),
    facets([S_FRONT_BONE.map(at)], HUE.bone, { key: "frontBone" }),
    rings([S_FRONT_BONE.map(at)], HUE.boneRim, 0.035 * k, {
      key: "frontBoneRim",
    }),
    strokes([S_BOWEL.map(at)], HUE.bowelRim, 0.4 * k, { key: "bowelRim" }),
    strokes([S_BOWEL.map(at)], HUE.bowel, 0.33 * k, { key: "bowel" }),
    strokes(
      S_VAGINA.map((l) => l.map(at)),
      HUE.uterusRim,
      0.05 * k,
      { key: "vagina" },
    ),
    facets([S_BLADDER.map(at)], HUE.bladder, { key: "bladder" }),
    rings([S_BLADDER.map(at)], HUE.bladderRim, 0.035 * k, {
      key: "bladderRim",
    }),
    facets([S_UTERUS.map(at)], HUE.uterus, { key: "wall" }),
    rings([S_UTERUS.map(at)], HUE.uterusRim, 0.03 * k, { key: "wallRim" }),
    strokes([S_SPACE.map(at)], HUE.lining, 0.11 * k, { key: "liningTissue" }),
    strokes([S_SKIN.map(at)], HUE.skin, 0.045 * k, { key: "drape" }),
    ...(patches <= 0.01
      ? []
      : [
          dots(
            SIDE_SPOTS.map(
              ([x, y, r]) => [...at([x, y]), r * k * patches] as const,
            ),
            HUE.lining,
            { key: "patches", ...BEHIND },
          ),
        ]),
  ]);
}

// ----- Where it is ------------------------------------------------------------------------------------------------

/** Of 1,101 patients in Bordeaux, France, 1989 to 2009, the share with endometriosis in each place (Audebert and others 2018). */
export const FOUND = [
  { key: "ovary", n: 1, name: "on an ovary", had: 66.94 },
  { key: "behind", n: 2, name: "bands behind the uterus", had: 45.51 },
  { key: "beside", n: 3, name: "hollow beside the ovary", had: 32.15 },
  { key: "pouch", n: 4, name: "pouch behind the uterus", had: 29.52 },
  { key: "overBladder", n: 5, name: "on the bladder", had: 21.25 },
] as const;
export const PATIENTS = 1101;
export const PER_FOUND = 0.024;
export const PLACES_SAID = [
  "The uterus has a lining that grows and is shed each month.",
  "In endometriosis, tissue like that lining grows outside the uterus.",
  "From the side: it can lie on the bladder, and in the pouch behind the uterus.",
  "It is most often on an ovary, and often in more than one place.",
] as const;
const FRONT_C: Vec = [-5.35, 0.75];
const FRONT_K = 1.13;
const SIDE_C: Vec = [-0.85, 0.62];
const SIDE_K = 1.13;
const onFront = ([x, y]: Vec): Vec => [
  FRONT_C[0] + x * FRONT_K,
  FRONT_C[1] + y * FRONT_K,
];
const onSide = ([x, y]: Vec): Vec => [
  SIDE_C[0] + x * SIDE_K,
  SIDE_C[1] + y * SIDE_K,
];
function places({ step: t }: EndometriosisBuild): Element[] {
  const grown = into(t, 1);
  const counted = comes(t, 3);
  return [
    organs("front", FRONT_C, FRONT_K, { thick: 0.6, patches: grown }),
    word("uterusName", "uterus", onFront([0, 1.1]), 0.25, "center"),
    word("ovaryName", "ovary", onFront([1.72, -0.36]), 0.25, "center"),
    word("tubeName", "tube", onFront([1.3, 1.08]), 0.25, "center"),
    word("liningName", "its lining", onFront([-0.98, 1.08]), 0.25, "center"),
    leader("lining", onFront([-0.72, 1.02]), onFront([-0.24, 0.64])),
    word("frontName", "from the front", [FRONT_C[0], -1.2], 0.25, "center"),
    ...part(
      "outside",
      [
        dots([[-7.32, -1.72, 0.1]], HUE.lining, { key: "sample", ...BEHIND }),
        ...small(
          "says",
          ["tissue like the lining,", "outside the uterus"],
          [-7.12, -1.8],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "side",
      [
        side("sideOrgans", SIDE_C, SIDE_K, 1),
        word("sUterus", "uterus", onSide([-0.62, 1.12]), 0.25, "center"),
        word(
          "sBladder",
          "bladder",
          onSide([-0.8, -0.42]),
          0.25,
          "center",
          HUE.onTissue,
        ),
        word("sBowel", "bowel", onSide([1.37, 1.42]), 0.25, "center"),
        word("sPouch", "the pouch", onSide([1.5, -1.45]), 0.25, "left"),
        leader("pouch", onSide([1.44, -1.32]), onSide([0.9, -0.48])),
        ...small(
          "sideSays",
          ["from the side, the front of the body on the left"],
          [SIDE_C[0] + 0.1, -1.72],
          "center",
        ),
      ],
      comes(t, 2),
    ),
    ...part(
      "found",
      [
        badge("onOvary", 1, onFront([1.32, 0.52])),
        badge("onBands", 2, onFront([1.14, -0.98])),
        badge("onHollow", 3, onFront([1.18, -0.38])),
        badge("onPouch", 4, onSide([0.84, 0.22])),
        badge("onBladder", 5, onSide([-1.14, 0.3])),
        word(
          "head",
          "Of 100, how many had it there",
          [2.5, 2.55],
          0.29,
          "left",
        ),
        ...FOUND.flatMap((f, i) => [
          badge(`${f.key}Badge`, f.n, [2.65, 2.02 - 0.62 * i]),
          word(`${f.key}Name`, f.name, [2.9, 1.94 - 0.62 * i], 0.25, "left"),
          ...bar(
            f.key,
            [2.9, 1.74 - 0.62 * i],
            f.had * PER_FOUND,
            HUE.lining,
            String(Math.round(f.had)),
          ),
        ]),
        ...small(
          "from",
          [
            "1,101 patients in France, 1989 to",
            "2009. Many had it in several places.",
            "It is found in other places too, such",
            "as the bowel and, rarely, the chest.",
          ],
          [2.5, -1.35],
        ),
      ],
      counted,
    ),
    ...titles("Where endometriosis is", PLACES_SAID[saidAt(t)]!),
  ];
}

// ----- Over a month -----------------------------------------------------------------------------------------------

/** Of 100 of the same 1,101 patients, how many had organs stuck by scars. */
export const STUCK = 54.4;
export const MONTH_SAID = [
  "After a period the uterus's lining is thin.",
  "Hormones from the ovaries make it grow. The patches can respond too.",
  "In a period the lining leaves the body. What a patch sheds has no way out.",
  "It irritates what is around it, and immune cells gather.",
  "In time, scars can form, and can make organs stick together.",
] as const;
const M_UTERUS: Vec = [-5.55, 0.7];
const M_K = 1.0;
const PATCH: Vec = [-1.35, 0.25];
/** The patch's outline over the tissue it lies on, `big` its size. */
const patchAt = (big: number): Vec[] =>
  Array.from({ length: 30 }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / 30;
    const r = 1 + 0.07 * libm.sin(5 * a) + 0.04 * libm.cos(3 * a);
    return [
      PATCH[0] + 0.72 * big * r * libm.cos(a),
      PATCH[1] + 0.42 * big * r * libm.sin(a),
    ];
  });
const DROPS: readonly Vec[] = [
  [-1.02, 0.36],
  [-0.6, 0.66],
  [-0.1, 0.62],
  [0.42, 0.7],
  [0.92, 0.42],
  [1.08, 0.0],
  [-1.15, -0.05],
];
const GATHER: readonly Vec[] = Array.from({ length: 13 }, (_, i): Vec => {
  const a = (2 * Math.PI * i) / 13 + 0.2;
  const r = i % 2 === 0 ? 1 : 1.18;
  return [1.12 * r * libm.cos(a), 0.74 * r * libm.sin(a)];
});
/** Bands of scar from the patch to the organ above it. */
const SCARS: readonly (readonly Vec[])[] = (
  [
    [
      [-0.5, 0.2],
      [-0.62, 0.75],
      [-0.5, 1.45],
    ],
    [
      [0.0, 0.32],
      [0.06, 0.9],
      [-0.02, 1.4],
    ],
    [
      [0.46, 0.24],
      [0.62, 0.8],
      [0.5, 1.46],
    ],
  ] as const satisfies readonly (readonly Vec[])[]
).map((l) => through(l, 6));
const FRAME = { x0: -3.05, x1: 0.35, y0: -1.05, y1: 2.35 } as const;
/** The tissue that a patch lies on, and the edge of an organ above it that scars can pull close. */
function ground(near: number): Element {
  const top = lerp(2.0, 1.62, near);
  return group({ key: "around" }, [
    facets(
      [
        [
          ...through(
            [
              [FRAME.x0, 0.05],
              [-2.2, -0.05],
              [-1.35, 0.02],
              [-0.5, -0.06],
              [FRAME.x1, 0.06],
            ],
            6,
          ),
          [FRAME.x1, FRAME.y0],
          [FRAME.x0, FRAME.y0],
        ],
      ],
      HUE.tissue,
      { key: "ground" },
    ),
    facets(
      [
        [
          ...through(
            [
              [FRAME.x0, top + 0.12],
              [-2.2, top - 0.02],
              [-1.35, top - 0.08],
              [-0.5, top],
              [FRAME.x1, top + 0.14],
            ],
            6,
          ),
          [FRAME.x1, FRAME.y1],
          [FRAME.x0, FRAME.y1],
        ],
      ],
      HUE.bowel,
      { key: "above" },
    ),
  ]);
}
function month({ step: t }: EndometriosisBuild): Element[] {
  const grows = into(t, 1);
  const bleeds = into(t, 2) * (1 - into(t, 3));
  const thick = lerp(0.08, 1, grows) * (1 - 0.92 * into(t, 2));
  const irritated = into(t, 3);
  const scarred = into(t, 4);
  const big = lerp(0.72, 1, grows) - 0.1 * into(t, 4);
  const when = [
    "after a period",
    "the weeks before the next one",
    "during a period",
    "month after month",
    "over a longer time",
  ][saidAt(t)]!;
  return [
    word("uterusHead", "The uterus", [-7.45, 2.55], 0.29, "left"),
    organs("uterus", M_UTERUS, M_K, { thick }),
    ...part(
      "leaving",
      [
        dots(
          [
            [0, -0.5, 0.05],
            [-0.03, -0.85, 0.06],
            [0.07, -1.08, 0.055],
            [-0.05, -1.32, 0.06],
            [0.04, -1.55, 0.055],
          ].map(
            ([x, y, r]) =>
              [M_UTERUS[0] + x! * M_K, M_UTERUS[1] + y! * M_K, r!] as const,
          ),
          HUE.blood,
          { key: "drops", ...BEHIND },
        ),
      ],
      bleeds,
    ),
    word(
      "patchHead",
      "A patch outside it, close up",
      [-3.05, 2.55],
      0.29,
      "left",
    ),
    ground(scarred),
    ...part(
      "scars",
      [
        strokes(
          SCARS.map((l) => l.map((p) => add(p, PATCH))),
          HUE.scar,
          0.1,
          { key: "bandsOfScar" },
        ),
      ],
      scarred,
    ),
    group({ key: "patch" }, [
      facets([patchAt(big)], HUE.lining, { key: "body" }),
    ]),
    ...part(
      "trapped",
      [
        dots(
          DROPS.map((p) => [...add(p, PATCH), 0.075] as const),
          HUE.blood,
          { key: "drops", ...BEHIND },
        ),
      ],
      bleeds,
    ),
    ...part(
      "gathering",
      [
        dots(
          GATHER.map((p) => [...add(p, PATCH), 0.09] as const),
          HUE.immune,
          { key: "cells", ...BEHIND },
        ),
      ],
      irritated,
    ),
    word("when", when, [-7.45, -1.65], 0.29, "left"),
    ...passage(
      "answers",
      "Both can respond to hormones",
      [
        "Estrogen makes the lining grow. Patches",
        "can respond in a similar way, and swell.",
      ],
      [1.05, 2.55],
      comes(t, 1),
    ),
    ...passage(
      "noWayOut",
      "One has a way out, one doesn't",
      [
        "Lining and blood leave through the vagina.",
        "A patch may bleed where it can't drain.",
      ],
      [1.05, 1.35],
      comes(t, 2),
    ),
    ...passage(
      "irritates",
      "Irritated tissue",
      [
        "Blood and tissue that stay are irritants.",
        "Immune cells (purple) come to clear them.",
      ],
      [1.05, 0.15],
      comes(t, 3),
    ),
    ...passage(
      "stuck",
      "Scars",
      [
        "Bands of scar can join organs. 54 of 100 of",
        "1,101 patients in France had them (1989 to",
        "2009). Not everyone gets them.",
      ],
      [1.05, -1.05],
      comes(t, 4),
    ),
    ...titles("What happens over a month", MONTH_SAID[saidAt(t)]!),
  ];
}

// ----- Pain -------------------------------------------------------------------------------------------------------

/** Women whose endometriosis was found by chance, and women without it, asked 12 to 15 years later whether they had pelvic pain (Moen and Stokstad 2002): of 100. */
export const LINKED = {
  milan: 1054,
  chance: { people: 39, pain: 6 },
  without: { people: 157, pain: 28 },
} as const;
export const PAIN_SAID = [
  "Patches can irritate the tissue around them, and that can hurt.",
  "Nerves grow into some patches, and can become more sensitive.",
  "Scars can bind organs together, and that can hurt too.",
  "How much there is doesn't say how much it hurts.",
  "Pain that gets in the way of everyday life is a reason to see a doctor.",
] as const;
const P_MOVE: Vec = [-4.4, 0.25];
const NERVES: readonly (readonly Vec[])[] = (
  [
    [
      [-1.55, -1.15],
      [-1.1, -0.75],
      [-0.62, -0.42],
      [-0.3, 0.05],
    ],
    [
      [0.1, -1.15],
      [0.02, -0.7],
      [0.12, -0.3],
      [0.05, 0.12],
    ],
    [
      [1.45, -1.15],
      [1.0, -0.8],
      [0.6, -0.4],
      [0.38, 0.08],
    ],
  ] as const satisfies readonly (readonly Vec[])[]
).map((l) => through(l, 6));
function pain({ step: t }: EndometriosisBuild): Element[] {
  const here = (els: readonly Element[]): Element =>
    group({ key: "closeUp", at: P_MOVE }, els);
  const nerved = comes(t, 1);
  const scarred = into(t, 2);
  return [
    here([
      ground(scarred),
      ...part(
        "bandsHere",
        [
          strokes(
            SCARS.map((l) => l.map((p) => add(p, PATCH))),
            HUE.scar,
            0.1,
            { key: "bandsOfScar" },
          ),
        ],
        scarred,
      ),
      ...part(
        "nerveFibers",
        [
          strokes(
            NERVES.map((l) => l.map((p) => add(p, PATCH))),
            HUE.nerve,
            0.07,
            { key: "fibers" },
          ),
        ],
        nerved,
      ),
      facets([patchAt(0.9)], HUE.lining, { key: "patchHere" }),
      ...part(
        "nerveEnds",
        [
          strokes(
            NERVES.map((l) => l.slice(-7).map((p) => add(p, PATCH))),
            HUE.nerve,
            0.07,
            { key: "ends" },
          ),
        ],
        nerved,
      ),
      dots(
        GATHER.map((p) => [...add(p, PATCH), 0.085] as const),
        HUE.immune,
        { key: "cells", ...BEHIND },
      ),
    ]),
    ...passage(
      "swelling",
      "Irritated tissue",
      ["What patches and immune cells", "(purple) let out can cause pain."],
      [-3.75, 2.55],
    ),
    ...passage(
      "nerves",
      "Nerves",
      [
        "Some patches have nerves in",
        "them (gold), which can grow",
        "more sensitive over time.",
      ],
      [-3.75, 1.35],
      nerved,
    ),
    ...passage(
      "pulling",
      "Scars",
      ["Bands of scar (gray) can bind", "organs together."],
      [-3.75, -0.2],
      comes(t, 2),
    ),
    ...part(
      "mismatch",
      [
        word(
          "head",
          "Little or much, and the pain",
          [0.75, 2.55],
          0.29,
          "left",
        ),
        organs("little", [2.2, 1.28], 0.62, {
          thick: 0.4,
          patches: 1.25,
          only: 1,
        }),
        organs("much", [5.6, 1.28], 0.62, { thick: 0.4, patches: 1.25 }),
        ...small(
          "littleSays",
          ["one small patch can", "hurt very much"],
          [2.2, 0.15],
          "center",
        ),
        ...small(
          "muchSays",
          ["many patches can hurt", "little, or not at all"],
          [5.6, 0.15],
          "center",
        ),
        ...small(
          "studies",
          [
            "In 1,054 women in Milan, Italy, how much was found",
            "and how much it hurt were only loosely linked (2007).",
            "In Norway, 39 women whose endometriosis was found by",
            "chance were asked 12 to 15 years later, and 6 of 100",
            "had pelvic pain; of 157 without it, 28 of 100 (2002).",
          ],
          [0.75, -0.62],
        ),
      ],
      comes(t, 3),
    ),
    ...passage(
      "help",
      "When to get help (the UK health service)",
      [
        "An ambulance: pelvic pain that is severe, getting worse, or hurts to move or touch; fainting; pain in the tip of the shoulder;",
        "trouble breathing; heavy bleeding from the vagina; or sudden confusion. Urgently: severe period pain that painkillers don't",
        "help; pelvic pain with a fever, or in a pregnancy. A doctor's visit: pain that affects everyday life, work or relationships.",
      ],
      [-7.45, -2.26],
      comes(t, 4),
    ),
    ...titles("Why it can hurt", PAIN_SAID[saidAt(t)]!),
  ];
}

// ----- How it may begin -------------------------------------------------------------------------------------------

/** Of 100 women whose tubes were open, how many had blood in the pelvis around their period (Halme and others 1984). */
export const BACKWARD = 90;
export const BEGIN_SAID = [
  "One idea: in a period, some of the lining flows back through the tubes.",
  "Another: cells already there turn into tissue like the lining.",
  "A third: cells travel in blood, or in lymph, the fluid that drains from tissues.",
  "None of these is settled. More than one may be true.",
] as const;
const COLUMN = [-7.45, -2.4, 2.65] as const;
const B_K = 0.8;
const arrow = (key: string, line: readonly Vec[], color: string): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  const s = 0.13;
  return group({ key }, [
    strokes([line], color, 0.045, { key: "shaft" }),
    facets(
      [
        [
          [b[0] + ux * s, b[1] + uy * s],
          [b[0] - uy * s * 0.7, b[1] + ux * s * 0.7],
          [b[0] + uy * s * 0.7, b[1] - ux * s * 0.7],
        ],
      ],
      color,
      { key: "tip", ...BEHIND },
    ),
  ]);
};
function begin({ step: t }: EndometriosisBuild): Element[] {
  const c = (i: number): Vec => [COLUMN[i]! + 2.0, 1.2];
  const on = (i: number, [x, y]: Vec): Vec => [
    c(i)[0] + x * B_K,
    c(i)[1] + y * B_K,
  ];
  const two = (i: number, line: readonly Vec[]): Vec[][] => [
    line.map((p) => on(i, p)),
    mirrored(line).map((p) => on(i, p)),
  ];
  const card = (
    key: string,
    i: number,
    head: string,
    drawn: readonly Element[],
    fits: readonly string[],
    doesnt: readonly string[],
  ): Element[] =>
    part(
      key,
      [
        word("head", head, [COLUMN[i]!, 2.55], 0.29, "left"),
        ...drawn,
        word("fitsHead", "What it fits", [COLUMN[i]!, -0.2], 0.27, "left"),
        ...small("fits", fits, [COLUMN[i]!, -0.55]),
        word(
          "doesntHead",
          "What it leaves open",
          [COLUMN[i]!, -1.35],
          0.27,
          "left",
        ),
        ...small("doesnt", doesnt, [COLUMN[i]!, -1.7]),
      ],
      comes(t, i),
    );
  const back = through(
    [
      [0.3, 0.62],
      [0.62, 0.8],
      [1.05, 0.92],
      [1.5, 0.76],
      [1.72, 0.42],
    ],
    6,
  );
  const spill: readonly Vec[] = [
    [1.78, 0.02],
    [1.62, -0.22],
    [1.9, -0.3],
    [1.4, -0.42],
  ];
  const vessel = through(
    [
      [0.5, 0.2],
      [0.95, -0.35],
      [1.5, -0.6],
      [2.05, -0.3],
      [2.2, 0.5],
    ],
    6,
  );
  const inPlace = [
    [0.98, 0],
    [1.3, 0.5],
    [1.62, 1],
  ] as const;
  return [
    ...card(
      "backward",
      0,
      "It flows backward",
      [
        organs("organsBack", c(0), B_K, { thick: 0.3 }),
        ...two(0, back).map((l, i) => arrow(`flow${i}`, l, HUE.blood)),
        dots(
          spill.flatMap(([x, y]) =>
            [x, -x].map((u) => [...on(0, [u, y]), 0.055] as const),
          ),
          HUE.lining,
          { key: "cells", ...BEHIND },
        ),
      ],
      ["Most of it is in the pelvis, near the", "open ends of the tubes."],
      [
        "About 90 of 100 women with open",
        "tubes had such a flow (a 1984 study),",
        "and most don't get endometriosis. It",
        "doesn't explain patches far away.",
      ],
    ),
    ...card(
      "inPlace",
      1,
      "Cells change where they are",
      [
        organs("organsPlace", c(1), B_K, { thick: 0.3 }),
        ...inPlace.map(([x, turned], j) =>
          dots(
            [x, -x].map((u) => [...on(1, [u, -0.72]), 0.1] as const),
            mix(HUE.seed, HUE.lining, turned),
            { key: `turning${j}`, ...BEHIND },
          ),
        ),
      ],
      [
        "It has been found, rarely, in men, and",
        "in people born without a uterus.",
      ],
      ["What would make the cells change", "isn't known."],
    ),
    ...card(
      "carried",
      2,
      "Cells are carried",
      [
        organs("organsCarried", c(2), B_K, { thick: 0.3 }),
        strokes(two(2, vessel), HUE.lymph, 0.07, { key: "vessels" }),
        dots(
          [6, 12, 18, 23].flatMap((j) =>
            two(2, [vessel[j]!]).map((l) => [...l[0]!, 0.075] as const),
          ),
          HUE.lining,
          { key: "travelers", ...BEHIND },
        ),
      ],
      ["It has been found in lymph nodes, and", "rarely in the chest."],
      [
        "Whether cells that travel this way",
        "settle and grow is still unclear.",
      ],
    ),
    ...part(
      "alsoStudied",
      [
        ...small(
          "says",
          [
            "Also studied: stem cells, genes (it runs in families), hormones, and an immune system that doesn't clear stray cells.",
          ],
          [-7.45, -3.25],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("How it may begin", BEGIN_SAID[saidAt(t)]!),
  ];
}

// ----- Who has it -------------------------------------------------------------------------------------------------

/** Of 100 women, how many had endometriosis on record. */
export const COMMON = [
  {
    key: "australiaAll",
    had: 11.4,
    says: [
      "Australia, by age 40 to 44: 11 of 100,",
      "found or suspected by a doctor",
    ],
  },
  {
    key: "australiaSure",
    had: 6.0,
    says: [
      "the same women: 6 of 100, counting only",
      "those it was confirmed in",
    ],
  },
  {
    key: "israel",
    had: 1.08,
    says: [
      "Israel, 2015, ages 15 to 55: 1 of 100, by",
      "what one health service had on record",
    ],
  },
] as const;
/** The years from first signs until it was named, the middle one of all who were asked. */
export const DELAY = [
  { key: "norway", name: "Norway", years: 5.0, people: 261, of: 2003 },
  { key: "brazil", name: "Brazil", years: 7.0, people: 200, of: 2003 },
  {
    key: "netherlands",
    name: "Netherlands",
    years: 7.4,
    people: 139,
    of: 2016,
  },
  {
    key: "austria",
    name: "Austria, Germany",
    years: 10.4,
    people: 171,
    of: 2012,
  },
] as const;
export const PER_YEAR = 0.25;
/** Of 100 of those in Austria and Germany, how many were first told it was something else. */
export const MISTAKEN = 74;
export const WHO_SAID = [
  "It is common. How common depends on who is counted, and how.",
  "It often takes years to be named.",
  "Many are first given another diagnosis, or take the pain for normal.",
] as const;
function who({ step: t }: EndometriosisBuild): Element[] {
  return [
    ...part("common", [
      word("head", "Of 100 women", [-7.45, 2.55], 0.29, "left"),
      ...COMMON.flatMap((c, i) => [
        hundred(c.key, Math.round(c.had), HUE.lining, [-7.38, 2.12 - 1.62 * i]),
        ...small(`${c.key}Says`, c.says, [-5.85, 1.7 - 1.62 * i]),
      ]),
      ...small(
        "from",
        [
          "Australia: 13,508 women followed until 2018.",
          "The World Health Organization's estimate is 10.",
        ],
        [-7.45, -2.85],
      ),
    ]),
    ...part(
      "delay",
      [
        word("head", "Years until it was named", [0.75, 2.55], 0.29, "left"),
        ...DELAY.flatMap((d, i) => [
          word(`${d.key}Name`, d.name, [0.75, 2.03 - 0.4 * i], 0.25, "left"),
          ...bar(
            d.key,
            [3.0, 2.12 - 0.4 * i],
            d.years * PER_YEAR,
            HUE.bar,
            d.years.toFixed(1),
          ),
        ]),
        ...small(
          "from",
          [
            "From the first signs to the diagnosis; half waited",
            "longer. 261 women in Norway (2003), 200 in Brazil",
            "(2003), 139 in the Netherlands (2016) and 171 in",
            "Austria and Germany (2012), all of whom had it.",
          ],
          [0.75, 0.3],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "why",
      [
        word("head", "Why it takes long", [0.75, -1.35], 0.29, "left"),
        hundred("mistaken", MISTAKEN, HUE.again, [0.82, -1.75]),
        ...small(
          "says",
          [
            "In Austria and Germany, 74 of 100 were",
            "given another diagnosis first. Taking",
            "strong period pain for normal made the",
            "wait longer. Other conditions can have",
            "the same signs.",
          ],
          [2.4, -1.78],
        ),
      ],
      comes(t, 2),
    ),
    ...titles(
      "Who has it, and how long it takes to know",
      WHO_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- Having children --------------------------------------------------------------------------------------------

/** Women in Finland whose endometriosis was found in surgery from 1998 to 2012, and women without it, of 100 (Tuominen and others 2025 and 2026; Gurney and others 2026). */
export const FINLAND = {
  birth: { with: 68.2, without: 80.7, people: 18320, others: 35788 },
  pregnant: { with: 76.5, without: 79.0, people: 10105, others: 19526 },
  afterInfertility: { had: 65.9, people: 4374 },
} as const;
export const CHILDREN_SAID = [
  "Most women with endometriosis in a Finnish study had children.",
  "Nearly as many had been pregnant as women without it.",
  "It can take longer, or need help. Many who had trouble had a child later.",
  "Why it can be harder is only partly known.",
] as const;
function children({ step: t }: EndometriosisBuild): Element[] {
  const { birth, pregnant, afterInfertility: after } = FINLAND;
  const [a, b, c] = COLUMN;
  const pair = (
    key: string,
    x: number,
    head: string,
    v: { readonly with: number; readonly without: number },
    from: readonly string[],
    plain: number,
  ): Element[] =>
    part(
      key,
      [
        word("head", head, [x, 2.55], 0.29, "left"),
        hundred(`${key}With`, Math.round(v.with), HUE.yes, [x + 0.07, 2.12]),
        ...small(
          "withSays",
          ["with endometriosis:", `${Math.round(v.with)} of 100`],
          [x + 1.6, 1.7],
        ),
        hundred(`${key}Without`, Math.round(v.without), HUE.yes, [
          x + 0.07,
          0.42,
        ]),
        ...small(
          "withoutSays",
          ["without it:", `${Math.round(v.without)} of 100`],
          [x + 1.6, 0.0],
        ),
        ...small("from", from, [x, -1.35]),
      ],
      plain,
    );
  return [
    ...pair(
      "hadChildren",
      a,
      "Had given birth",
      birth,
      [
        "18,320 women in Finland whose",
        "endometriosis was found in surgery",
        "from 1998 to 2012, and 35,788 others,",
        "until 2019 or age 50. How many wanted",
        "children wasn't recorded.",
      ],
      1,
    ),
    ...pair(
      "pregnancies",
      b,
      "Had ever been pregnant",
      pregnant,
      [
        "10,105 people in Finland found to have",
        "it in the same years, and 19,526 others,",
        "a 2026 study. More of the pregnancies",
        "were lost early in those with it.",
      ],
      comes(t, 1),
    ),
    ...part(
      "trouble",
      [
        word("head", "After trouble getting pregnant", [c, 2.55], 0.29, "left"),
        hundred("later", Math.round(after.had), HUE.yes, [c + 0.07, 2.12]),
        ...small(
          "laterSays",
          [
            "Of 4,374 women in Finland",
            "with that diagnosis before",
            "surgery, 66 of 100 later had",
            "a first child (a 2026 study).",
          ],
          [c + 1.6, 2.04],
        ),
        ...small(
          "nurses",
          [
            "In 58,427 married nurses in the US, the",
            "chance of such trouble was twice as high",
            "with endometriosis, but only before the",
            "age of 35 (a 2016 study).",
          ],
          [c, 0.25],
        ),
      ],
      comes(t, 2),
    ),
    ...passage(
      "whyHarder",
      "Why it can be harder",
      [
        "Scars can hold an ovary or block a tube.",
        "Irritated tissue may matter too. Surgery",
        "or fertility treatment can help some.",
      ],
      [c, -1.45],
      comes(t, 3),
    ),
    ...titles("Endometriosis and having children", CHILDREN_SAID[saidAt(t)]!),
  ];
}

// ----- Treatment --------------------------------------------------------------------------------------------------

/** Of 100 women treated for pain at a clinic in Cleveland, how many had more surgery within so many years, worked out from those who hadn't (Shakiba and others 2008). */
export const AGAIN = [
  {
    key: "patchesOut",
    says: "patches taken out",
    had: [20.6, 46.7, 55.4],
  },
  {
    key: "uterusOut",
    says: "uterus taken out too, ovaries kept",
    had: [4.3, 13.4, 23.0],
  },
] as const;
export const YEARS = [2, 5, 7] as const;
export const PER_AGAIN = 0.03;
export const TREATED_SAID = [
  "One aim is to ease the pain.",
  "Another is to quiet the patches, by changing the hormones that feed them.",
  "A third is to take the patches and scars out.",
  "It can come back. There is no cure yet.",
] as const;
function treated({ step: t }: EndometriosisBuild): Element[] {
  const c = (i: number): Vec => [COLUMN[i]! + 1.85, 1.25];
  const k = 0.78;
  const card = (
    key: string,
    i: number,
    head: string,
    drawn: Element,
    says: readonly string[],
  ): Element[] =>
    part(
      key,
      [
        word("head", head, [COLUMN[i]!, 2.55], 0.29, "left"),
        drawn,
        ...small("says", says, [COLUMN[i]!, -0.2]),
      ],
      comes(t, i),
    );
  return [
    ...card(
      "ease",
      0,
      "Ease the pain",
      organs("organsEase", c(0), k, { thick: 0.4, patches: 1.1 }),
      ["Medicines for pain act on the pain and", "not on the patches."],
    ),
    ...card(
      "quiet",
      1,
      "Quiet the patches",
      organs("organsQuiet", c(1), k, { thick: 0, patches: 0.8, pale: 0.15 }),
      [
        "Hormone treatment can stop periods,",
        "and patches may shrink. It works while",
        "it is taken. Some kinds also prevent",
        "pregnancy.",
      ],
    ),
    ...card(
      "takeOut",
      2,
      "Take them out",
      organs("organsOut", c(2), k, { thick: 0.4, patches: 1.1, only: 0 }),
      [
        "Surgery can remove patches and scars,",
        "and sometimes the uterus too. That",
        "isn't a sure cure: pain can stay.",
      ],
    ),
    ...part(
      "again",
      [
        word(
          "head",
          "Of 100 women, how many had surgery again",
          [-7.45, -1.62],
          0.29,
          "left",
        ),
        ...AGAIN.flatMap((g, i) => {
          const x = i === 0 ? -7.45 : -3.6;
          return [
            word(`${g.key}Name`, g.says, [x, -2.0], 0.25, "left"),
            ...g.had.flatMap((had, j) => [
              word(
                `${g.key}${j}When`,
                `${YEARS[j]} years`,
                [x, -2.36 - 0.34 * j],
                0.25,
                "left",
              ),
              ...bar(
                `${g.key}${j}`,
                [x + 0.95, -2.27 - 0.34 * j],
                had * PER_AGAIN,
                HUE.again,
                String(Math.round(had)),
              ),
            ]),
          ];
        }),
        ...small(
          "from",
          [
            "240 women in Cleveland, US (2008), worked out",
            "from how many had none. The groups weren't",
            "chosen by lot, so they can't be compared.",
            "In a review of many studies it was back in about",
            "22 of 100 by 2 years, and in 40 to 50 of 100",
            "by 5 (2009).",
          ],
          [1.3, -1.62],
        ),
      ],
      comes(t, 3),
    ),
    ...titles("What treatments aim at", TREATED_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<EndometriosisView, (b: EndometriosisBuild) => readonly Element[]>
> = { places, month, pain, begin, who, children, treated };
const SILHOUETTE: Readonly<Record<EndometriosisView, readonly string[]>> = {
  places: ["front"],
  month: ["uterus", "around"],
  pain: ["closeUp"],
  begin: ["backward"],
  who: ["common"],
  children: ["hadChildren"],
  treated: ["ease"],
};
const INKED = [
  "wall",
  "ovaries",
  "bladder",
  "ground",
  "above",
  "counted",
] as const;
export const drawEndometriosis = (b: EndometriosisBuild): Element[] => [
  group(
    { key: "endometriosisDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const ENDOMETRIOSIS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function endometriosisAnchors(
  b: EndometriosisBuild,
): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "places":
      return {
        front: onFront([0.3, 0.8]),
        ...from(1, { outside: [-7.32, -1.72] }),
        ...from(2, { side: onSide([-0.5, 0.7]) }),
        ...from(3, { found: [3.2, 1.74] }),
      };
    case "month": {
      const bleeds = into(t, 2) * (1 - into(t, 3));
      return {
        uterus: [M_UTERUS[0] + 0.45, M_UTERUS[1] + 0.6],
        patch: PATCH,
        around: [-2.6, -0.6],
        ...(bleeds > 0.3
          ? {
              leaving: [M_UTERUS[0] - 0.03, M_UTERUS[1] - 0.85],
              trapped: add(PATCH, [-0.6, 0.66]),
            }
          : {}),
        ...(into(t, 3) > 0.3 ? { gathering: add(PATCH, GATHER[0]!) } : {}),
        ...(into(t, 4) > 0.3 ? { scars: add(PATCH, [0.06, 0.9]) } : {}),
      };
    }
    case "pain":
      return {
        closeUp: add(add(PATCH, P_MOVE), [0, 0]),
        ...from(1, { nerves: [-3.6, 1.42] }),
        ...from(2, { pulling: [-3.6, -0.12] }),
        ...from(3, { mismatch: [2.2, 1.6] }),
        ...from(4, { help: [-7.35, -2.18] }),
      };
    case "begin":
      return {
        backward: [COLUMN[0] + 2.0 + 0.3, 1.7],
        ...from(1, { inPlace: [COLUMN[1] + 2.0 + 0.3, 1.7] }),
        ...from(2, { carried: [COLUMN[2] + 2.0 + 0.3, 1.7] }),
        ...from(3, { alsoStudied: [-7.35, -3.17] }),
      };
    case "who":
      return {
        common: [-7.38, 2.12],
        ...from(1, { delay: [3.2, 2.12] }),
        ...from(2, { why: [0.82, -1.75] }),
      };
    case "children":
      return {
        hadChildren: [COLUMN[0] + 0.07, 2.12],
        ...from(1, { pregnancies: [COLUMN[1] + 0.07, 2.12] }),
        ...from(2, { trouble: [COLUMN[2] + 0.07, 2.12] }),
        ...from(3, { whyHarder: [COLUMN[2] + 0.1, -1.37] }),
      };
    default:
      return {
        ease: [COLUMN[0] + 1.85 + 0.3, 1.8],
        ...from(1, { quiet: [COLUMN[1] + 1.85 + 0.3, 1.8] }),
        ...from(2, { takeOut: [COLUMN[2] + 1.85 + 0.3, 1.8] }),
        ...from(3, { again: [-6.3, -2.27] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const PLACES = `${IN("places")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  front: PLACES,
  outside: `${PLACES}, from step 1`,
  side: `${PLACES}, from step 2`,
  found: `${PLACES}, at step 3`,
  uterus: IN("month"),
  patch: IN("month"),
  around: `${IN("month")} or "pain"`,
  leaving: `${IN("month")} at step 2`,
  trapped: `${IN("month")} at step 2`,
  gathering: `${IN("month")} from step 3`,
  scars: `${IN("month")} at step 4`,
  closeUp: IN("pain"),
  nerves: `${IN("pain")} from step 1`,
  pulling: `${IN("pain")} from step 2`,
  mismatch: `${IN("pain")} from step 3`,
  help: `${IN("pain")} at step 4`,
  backward: IN("begin"),
  inPlace: `${IN("begin")} from step 1`,
  carried: `${IN("begin")} from step 2`,
  alsoStudied: `${IN("begin")} at step 3`,
  common: IN("who"),
  delay: `${IN("who")} from step 1`,
  why: `${IN("who")} at step 2`,
  hadChildren: IN("children"),
  pregnancies: `${IN("children")} from step 1`,
  trouble: `${IN("children")} from step 2`,
  whyHarder: `${IN("children")} at step 3`,
  ease: IN("treated"),
  quiet: `${IN("treated")} from step 1`,
  takeOut: `${IN("treated")} from step 2`,
  again: `${IN("treated")} at step 3`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "places" where tissue like the uterus's lining grows outside it, from the front and the side, and how often in each place; "month" the lining and a patch over a month, and scars; "pain" why it can hurt, that how much there is doesn't say how much it hurts, and when to get help; "begin" three ideas of how it starts, none settled; "who" how common it is, and how long until it is named; "children" births and pregnancies with it and without; "treated" what treatments aim at, and how often there is more surgery. */
  shows: z.enum(ENDOMETRIOSIS_VIEWS).default("places"),
  /** "places": 0 the uterus and its lining, 1 patches outside it, 2 from the side, 3 how often in each place. "month": 0 after a period, 1 before the next, 2 during it, 3 irritated tissue, 4 scars. "pain": 0 irritated tissue, 1 nerves, 2 scars, 3 little or much, 4 when to get help. "begin": 0 it flows backward, 1 cells change where they are, 2 cells are carried, 3 none is settled. "who": 0 how common, 1 years until it is named, 2 why. "children": 0 births, 1 pregnancies, 2 after trouble, 3 why it can be harder. "treated": 0 ease the pain, 1 quiet the patches, 2 take them out, 3 it can come back. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): EndometriosisBuild {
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

export const Endometriosis = component({
  describe:
    "What endometriosis is: where tissue like the uterus's lining grows outside it, what happens over a month, why it can hurt, how it may begin, and what treatments aim at.",
  props,
  presets: "asset",
  render: (p: Props) => drawEndometriosis(buildOf(p)),
  anchors: (p: Props) => endometriosisAnchors(buildOf(p)),
  bounds: () => ENDOMETRIOSIS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawEndometriosis(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
