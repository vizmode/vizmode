/**
 * What gallstones are (notebooks/assets.md, "Gallstones"): how one forms
 * in bile, and the kinds; what the gallbladder is for; why a stone hurts,
 * and how many people never feel theirs; the three places where one can
 * stay stuck; who gets them; and what treatments do, with how a person
 * digests without a gallbladder.
 *
 * Dots and bars are as many, or as long, as the numbers beside them
 * (`KINDS`, `CARRIERS`, `COPENHAGEN`, `US`, `STRONG_HEART`, `TRIAL`), and
 * a gallbladder that has emptied is smaller by its volume (`VOLUMES`).
 */

import { lined, part } from "./cell-draw.ts";
import {
  TAU,
  add,
  distanceTo,
  dots,
  facets,
  hoops,
  inside,
  soft,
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

export const GALLSTONE_VIEWS = [
  "forms",
  "job",
  "hurts",
  "stuck",
  "who",
  "treated",
] as const;
export type GallstoneView = (typeof GALLSTONE_VIEWS)[number];
export const LAST: Readonly<Record<GallstoneView, number>> = {
  forms: 4,
  job: 3,
  hurts: 4,
  stuck: 4,
  who: 3,
  treated: 4,
};
export interface GallstoneBuild {
  readonly shows: GallstoneView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  liver: "#a8513f",
  pancreas: "#e2a94e",
  gut: "#f0b3b0",
  /** The wall of the gallbladder and the ducts. */
  wall: "#b9c79a",
  /** Bile as the liver makes it, and with water taken out. */
  bile: "#a9cf6a",
  strong: "#5c9434",
  /** Drops that show which way the liver's own bile runs. */
  fresh: "#f6faea",
  bileSalt: "#1f7a5c",
  /** Cholesterol, dissolved, in crystals and in stones. */
  cholesterol: "#f2cf4a",
  cholesterolDark: "#c79a1e",
  /** Bilirubin, and the stones it makes. */
  pigment: "#83472d",
  mixed: "#d98f45",
  other: "#a7b3bf",
  mucus: "#d9d2ea",
  fat: "#f7e7a6",
  juice: "#d08a1c",
  sore: "#d8342f",
  attack: "#ef9a3c",
  none: "#9fb4c4",
  women: "#8a63b8",
  men: "#2f8f9d",
  wait: "#b3a48c",
  surgery: "#3f6fb0",
  tube: "#5b6570",
  muscle: "#c25a55",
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
/** A number at any moment, through its values at the steps. */
const valueAt = (at: readonly number[], t: number): number => {
  const n = Math.min(Math.floor(t), at.length - 2);
  return lerp(at[n]!, at[n + 1]!, eased(t - n, 0.1, 0.9));
};
/** An arrow, its head at `to`. */
function arrow(key: string, from: Vec, to: Vec, color: string): Element {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [x, y] = [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  const neck: Vec = [to[0] - x * 0.16, to[1] - y * 0.16];
  return group({ key }, [
    lines([[from, neck]], 0.055, { key: "shaft", stroke: color }),
    facets(
      [
        [
          to,
          [neck[0] - y * 0.11, neck[1] + x * 0.11],
          [neck[0] + y * 0.11, neck[1] - x * 0.11],
        ],
      ],
      color,
      { key: "tip", ...BEHIND },
    ),
  ]);
}

// ----- The gallbladder and its ducts ------------------------------------------------------------------------------

/** From the gallbladder's rounded end to its neck. */
const AXIS: readonly Vec[] = through(
  [
    [-5.88, -1.12],
    [-5.55, -0.74],
    [-5.12, -0.24],
    [-4.7, 0.24],
    [-4.38, 0.62],
  ],
  8,
);
const NECK: Vec = AXIS.at(-1)!;
const HALVES = [0.5, 0.54, 0.54, 0.49, 0.38, 0.22, 0.1] as const;
const PROFILE: readonly number[] = through(
  HALVES.map((h, i): Vec => [i / 6, h]),
  8,
).map(([, h]) => h);
const halfAt = (u: number): number => {
  const at = clamp(u) * (PROFILE.length - 1);
  const i = Math.min(Math.floor(at), PROFILE.length - 2);
  return lerp(PROFILE[i]!, PROFILE[i + 1]!, at - i);
};
/** A closed tube along a line, `half` its half width at each share of it, its ends round. */
function tube(line: readonly Vec[], half: (u: number) => number): Vec[] {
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
    ...cap(line[0]!, right[0]!),
  ];
}
/** The gallbladder's own duct, from its neck to the bile duct. */
const CYSTIC: readonly Vec[] = through(
  [NECK, [-4.12, 0.84], [-3.84, 0.76], [-3.62, 0.46], [-3.42, 0.12]],
  5,
);
/** The bile duct from the liver to the small intestine. */
const COMMON: readonly Vec[] = through(
  [
    [-3.38, 1.35],
    [-3.4, 0.7],
    [-3.42, 0.12],
    [-3.42, -0.6],
    [-3.48, -1.3],
    [-3.72, -1.85],
    [-4.08, -2.1],
  ],
  5,
);
/** Its branches in the liver. */
const BRANCHES: readonly (readonly Vec[])[] = [
  through([
    [-3.38, 1.35],
    [-3.75, 1.75],
    [-4.4, 1.95],
    [-5.1, 1.9],
  ]),
  through([
    [-3.38, 1.35],
    [-3.0, 1.75],
    [-2.45, 1.95],
    [-1.95, 1.95],
  ]),
  through([
    [-4.4, 1.95],
    [-4.85, 1.5],
    [-5.5, 1.2],
  ]),
];
const PANCREAS_DUCT: readonly Vec[] = through([
  [-0.95, -1.02],
  [-1.9, -1.38],
  [-2.8, -1.72],
  [-3.55, -2.02],
  [-4.08, -2.1],
]);
const LIVER: readonly Vec[] = through(
  [
    [-7.15, -0.35],
    [-7.35, 0.9],
    [-6.75, 2.3],
    [-5.3, 2.82],
    [-3.2, 2.72],
    [-1.6, 2.5],
    [-0.75, 2.12],
    [-1.5, 1.6],
    [-2.8, 1.28],
    [-3.9, 0.95],
    [-5.0, 0.2],
    [-6.1, -0.45],
  ],
  6,
  true,
);
const PANCREAS: readonly Vec[] = through(
  [
    [-4.1, -1.25],
    [-3.5, -1.02],
    [-2.6, -1.22],
    [-1.6, -0.92],
    [-0.75, -0.72],
    [-0.5, -0.98],
    [-0.95, -1.32],
    [-1.9, -1.72],
    [-2.7, -2.12],
    [-3.2, -2.55],
    [-3.8, -2.72],
    [-4.15, -2.35],
  ],
  6,
  true,
);
const DUODENUM: readonly Vec[] = through(
  [
    [-2.35, -0.42],
    [-3.3, -0.42],
    [-4.1, -0.62],
    [-4.5, -1.2],
    [-4.52, -2.1],
    [-4.2, -2.8],
    [-3.5, -3.05],
    [-2.75, -3.03],
  ],
  6,
);

interface Put {
  readonly at: Vec;
  readonly from: Vec;
  readonly k: number;
}
const HERE: Put = { at: [0, 0], from: [0, 0], k: 1 };
const putting =
  ({ at, from, k }: Put) =>
  ([x, y]: Vec): Vec => [at[0] + (x - from[0]) * k, at[1] + (y - from[1]) * k];

/** How far every length of a gallbladder shrinks that keeps `share` of its volume. */
export const LEFT = 0.631;
/** The gallbladder's outline, `size` its lengths against a full one's; it draws up toward its neck. */
function bladder(size: number, inset: number, to: (p: Vec) => Vec): Vec[] {
  const line = AXIS.map((p): Vec => [
    NECK[0] + (p[0] - NECK[0]) * size,
    NECK[1] + (p[1] - NECK[1]) * size,
  ]);
  return tube(line, (u) => {
    const h = halfAt(u) * size;
    return Math.max(h * 0.5, h - inset * (0.4 + 0.6 * size));
  }).map(to);
}
interface Bag {
  readonly size?: number;
  /** How much water has been taken out of its bile, 0 to 1. */
  readonly strong?: number;
  readonly sore?: number;
  readonly inside?: readonly Element[];
  readonly put?: Put;
  /** Whether its own duct is drawn with it. */
  readonly duct?: boolean;
}
function gallbladder(key: string, b: Bag): Element {
  const { size = 1, strong = 1, sore = 0, put = HERE } = b;
  const to = putting(put);
  const bile = hueMix(HUE.bile, HUE.strong, strong);
  const [wallOf, bileOf] =
    b.duct === true ? duct("own", [CYSTIC], put, { wide: 0.2, bile }) : [];
  return group({ key }, [
    ...(wallOf ? [wallOf] : []),
    facets([bladder(size, 0, to)], hueMix(HUE.wall, HUE.sore, sore * 0.85), {
      key: "wall",
    }),
    facets([bladder(size, 0.07 + 0.05 * sore, to)], bile, {
      key: "bile",
      ...BEHIND,
    }),
    ...(bileOf ? [bileOf] : []),
    ...(b.inside ?? []),
  ]);
}
/** Where the gallbladder's duct opens into the bile duct, drawn over the bile duct's wall. */
const opening = (put: Put, bile: string = HUE.strong): Element =>
  strokes([CYSTIC.slice(-5).map(putting(put))], bile, 0.1 * put.k, {
    key: "opening",
  });
/** A duct: its wall, and the bile in it. */
const duct = (
  key: string,
  along: readonly (readonly Vec[])[],
  put: Put,
  {
    wide = 0.24,
    bile = HUE.bile,
  }: { readonly wide?: number; readonly bile?: string } = {},
): Element[] => {
  const to = putting(put);
  const at = along.map((l) => l.map(to));
  return [
    strokes(at, HUE.wall, wide * put.k, { key: `${key}Wall` }),
    strokes(at, bile, (wide - 0.1) * put.k, { key: `${key}Bile` }),
  ];
};
/** Bile on its way along a line: drops, `n` of them, between two shares of it. */
const flow = (
  key: string,
  line: readonly Vec[],
  n: number,
  color: string = HUE.strong,
  [a, b]: readonly [number, number] = [0.08, 0.92],
): Element =>
  dots(
    Array.from({ length: n }, (_, i): [number, number, number] => {
      const p = stretch(line, 0, lerp(a, b, (i + 0.5) / n)).at(-1)!;
      return [p[0], p[1], 0.06];
    }),
    color,
    { key, ...BEHIND },
  );

/** A stone of cholesterol, whole: yellow, a little uneven. */
function stone(key: string, at: Vec, r: number): Element {
  const edge = (k: number): Vec[] =>
    Array.from({ length: 28 }, (_, i) =>
      spoke(
        at,
        r * k * (1 + 0.022 * libm.sin((7 * TAU * i) / 28)),
        (TAU * i) / 28,
      ),
    );
  return group({ key }, [
    facets([edge(1)], HUE.cholesterolDark, { key: "stone", ...BEHIND }),
    facets([edge(0.8)], HUE.cholesterol, { key: "face", ...BEHIND }),
  ]);
}

interface Tree {
  /** The gallbladder, or none when it has been taken out. */
  readonly bag?: Bag | undefined;
  /** How plain the gallbladder is, 0 to 1. */
  readonly plain?: number;
  /** How far bile is backed up into the liver, 0 to 1, and in the last of the duct. */
  readonly backed?: number;
  readonly backedLow?: number;
  readonly pancreasSore?: number;
  /** Whether the ring of muscle at the end of the duct is open, 0 to 1. */
  readonly open?: number;
  readonly over?: readonly Element[];
}
/** The liver, gallbladder, ducts, pancreas and the first part of the small intestine, from the front. */
function tree(t: Tree): Element[] {
  const { backed = 0, backedLow = 0 } = t;
  const { pancreasSore = 0, open = 0, plain = 1 } = t;
  const swollen = (b: number): { wide: number; bile: string } => ({
    wide: 0.24 + 0.12 * b,
    bile: hueMix(HUE.bile, HUE.strong, b),
  });
  const { wide, bile } = swollen(backed);
  const end = COMMON.at(-1)!;
  const gap = 0.05 + 0.08 * open;
  return [
    group({ key: "liver" }, [facets([LIVER], HUE.liver, { key: "body" })]),
    ...(t.bag && plain > 0.01
      ? [
          group({ key: "bag", opacity: plain }, [
            gallbladder("gallbladder", { ...t.bag, duct: true }),
          ]),
        ]
      : []),
    group({ key: "bileDuct" }, [
      ...duct("branches", BRANCHES, HERE, { wide: wide - 0.06, bile }),
      ...duct("below", [COMMON.slice(15, 20)], HERE, swollen(backedLow)),
      ...duct("upper", [COMMON.slice(0, 16)], HERE, { wide, bile }),
      ...(t.bag
        ? part(
            "joins",
            [opening(HERE, hueMix(HUE.bile, HUE.strong, t.bag.strong ?? 1))],
            plain,
          )
        : []),
    ]),
    group({ key: "duodenum" }, [
      facets([tube(DUODENUM, () => 0.3)], HUE.gut, { key: "body" }),
    ]),
    group({ key: "pancreas" }, [
      facets([PANCREAS], hueMix(HUE.pancreas, HUE.sore, pancreasSore * 0.85), {
        key: "body",
      }),
      strokes([PANCREAS_DUCT], HUE.juice, 0.09, { key: "duct" }),
    ]),
    group({ key: "ductEnd" }, [
      ...duct("lower", [COMMON.slice(17)], HERE, swollen(backedLow)),
      strokes(
        [
          [
            [end[0] + 0.02, end[1] + gap + 0.14],
            [end[0] + 0.02, end[1] + gap],
          ],
          [
            [end[0] + 0.02, end[1] - gap],
            [end[0] + 0.02, end[1] - gap - 0.14],
          ],
        ],
        HUE.muscle,
        0.1,
        { key: "ring" },
      ),
    ]),
    ...(t.over ?? []),
  ];
}
/** The names of what `tree` draws. */
const names = (size = 1, bag = "gallbladder"): Element[] => [
  word("liverName", "liver", [-6.3, 1.75], 0.27, "center", "#ffffff"),
  word("pancreasName", "pancreas", [-1.65, -2.2], 0.25, "left"),
  word("duodenumName", "small intestine", [-2.32, -3.12], 0.25, "left"),
  word("ductName", "bile duct", [-2.55, 0.42], 0.25, "left"),
  lines(
    [
      [
        [-2.62, 0.5],
        [-3.18, 0.5],
      ],
    ],
    0.025,
    { key: "ductLeader" },
  ),
  word(
    "bagName",
    bag,
    [
      NECK[0] + (AXIS[0]![0] - NECK[0]) * size - 0.55,
      NECK[1] + (AXIS[0]![1] - NECK[1]) * size - 0.35 * size - 0.46,
    ],
    0.25,
  ),
];

// ----- How a stone forms ------------------------------------------------------------------------------------------

/** The gallbladder cut open, large. */
const BIG: Put = { at: [-4.95, -0.42], from: [-4.86, -0.36], k: 1.7 };
const bigAt = putting(BIG);
const BIG_IN: readonly Vec[] = bladder(1, 0.07, bigAt);
/** Places in the large gallbladder's bile, evenly apart. */
const PLACES: readonly Vec[] = Array.from({ length: 16 * 20 }, (_, i): Vec => {
  const [c, r] = [i % 16, Math.floor(i / 16)];
  return [-7.5 + 0.34 * c + (r % 2 === 0 ? 0.17 : 0), -3.2 + 0.3 * r];
}).filter((p) => inside(BIG_IN, p) && distanceTo(BIG_IN, p) > 0.17);
const near = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Of `PLACES`, those `apart` from one another and `off` from what is there. */
const spread = (apart: number, there: readonly Vec[] = [], off = 0): Vec[] => {
  const kept: Vec[] = [];
  for (const p of PLACES) {
    if (
      kept.every((q) => near(p, q) >= apart) &&
      there.every((q) => near(p, q) >= off)
    ) {
      kept.push(p);
    }
  }
  return kept;
};
/** Where crystals gather: the gallbladder's rounded end. */
const LOW: Vec = bigAt([-5.8, -1.02]);
const PACKETS: readonly Vec[] = spread(0.62, [LOW], 0.78);
const DROPS: readonly Vec[] = spread(0.95, [...PACKETS, LOW], 0.33).filter(
  (p) => near(p, LOW) > 0.78,
);
const LOOSE: readonly Vec[] = spread(0.33, [...PACKETS, ...DROPS], 0.3).filter(
  (_, i, all) => (i * 14) % all.length < 14,
);
/** Where the crystals lie once they have gathered. */
const GATHERED: readonly Vec[] = LOOSE.map((_, i) =>
  i === 0
    ? LOW
    : i < 6
      ? spoke(LOW, 0.2, (TAU * i) / 5)
      : spoke(LOW, 0.4, (TAU * (i + 0.5)) / 8),
);
/** Cholesterol held by bile salts. */
const packet = (key: string, at: readonly Vec[]): Element[] => [
  strokes(
    at.flatMap((c) =>
      Array.from({ length: 6 }, (_, i): Vec[] => [
        spoke(c, 0.08, (TAU * i) / 6),
        spoke(c, 0.145, (TAU * i) / 6),
      ]),
    ),
    HUE.bileSalt,
    0.045,
    { key: `${key}Salts` },
  ),
  dots(
    at.map(([x, y]) => [x, y, 0.068] as const),
    HUE.cholesterol,
    { key: `${key}Cholesterol`, ...BEHIND },
  ),
];
const crystal = ([x, y]: Vec, r: number): Vec[] => [
  [x - r, y - r * 0.5],
  [x + r * 0.35, y - r * 0.75],
  [x + r, y + r * 0.5],
  [x - r * 0.35, y + r * 0.75],
];

/**
 * What stones were made of, of 100 people whose stones were tested: in
 * northern Germany, 1,025 people, most from 2001 to 2004 (Schafmayer and
 * others 2006); in Guangzhou, China, 807 people, 2009 to 2012 (Qiao and
 * others 2013). `counted` is how many people.
 */
export const KINDS = {
  germany: {
    says: ["Northern Germany", "1,025 people", "2001 to 2005"],
    people: 1025,
    counted: { cholesterol: 846, pigment: 19, mixed: 85, other: 75 },
  },
  china: {
    says: ["Guangzhou, China", "807 people", "2009 to 2012"],
    people: 807,
    counted: { cholesterol: 297, pigment: 217, mixed: 129, other: 164 },
  },
} as const;
type Kind = "cholesterol" | "pigment" | "mixed" | "other";
export const inHundred = (
  who: keyof typeof KINDS,
): Readonly<Record<Kind, number>> => {
  const { people, counted } = KINDS[who];
  const of = (n: number): number => Math.round((100 * n) / people);
  return {
    cholesterol: of(counted.cholesterol),
    pigment: of(counted.pigment),
    mixed: of(counted.mixed),
    other: of(counted.other),
  };
};
const KIND_SAYS = [
  ["cholesterol", "cholesterol", HUE.cholesterol],
  ["pigment", "pigment", HUE.pigment],
  ["mixed", "a mix", HUE.mixed],
  ["other", "other, mostly calcium salts", HUE.other],
] as const;
function hundred(who: keyof typeof KINDS, [x, y]: Vec): Element[] {
  const n = inHundred(who);
  let at = 0;
  return [
    group(
      { key: `${who}People` },
      KIND_SAYS.map(([kind, , fill]) =>
        dots(
          Array.from({ length: n[kind] }, () => {
            const i = at++;
            return [
              x + 0.145 * (i % 10),
              y - 0.145 * Math.floor(i / 10),
              0.06,
            ] as const;
          }),
          fill,
          { key: kind, ...BEHIND },
        ),
      ),
    ),
    ...small(`${who}Says`, KINDS[who].says, [x - 0.07, y + 0.86]),
  ];
}
export const FORMS_SAID = [
  "The liver makes bile. Bile salts in it keep cholesterol, a kind of fat, dissolved.",
  "With too much cholesterol for the bile salts to hold, some comes out as crystals.",
  "In a gallbladder that empties slowly, crystals gather in mucus and grow into a stone.",
  "There are two main kinds: yellow ones of cholesterol, and dark ones of bilirubin.",
  "In northern Germany most were cholesterol. In Guangzhou, fewer than 4 in 10 were.",
] as const;
function forms({ step: t }: GallstoneBuild): Element[] {
  const [out, gathers, grown] = [into(t, 1), into(t, 2), into(t, 3)];
  const crystals = LOOSE.map((p, i): Vec => {
    const q = GATHERED[i]!;
    return [lerp(p[0], q[0], gathers), lerp(p[1], q[1], gathers)];
  });
  return [
    gallbladder("cutOpen", {
      put: BIG,
      duct: true,
      inside: [
        ...packet("held", PACKETS),
        dots(
          DROPS.map(([x, y]) => [x, y, 0.06] as const),
          HUE.pigment,
          { key: "bilirubin", ...BEHIND },
        ),
        ...part(
          "mucus",
          [
            soft(
              [
                Array.from({ length: 16 }, (_, i) =>
                  spoke(
                    LOW,
                    0.6 + 0.05 * libm.sin((4 * TAU * i) / 16),
                    (TAU * i) / 16,
                  ),
                ),
              ],
              HUE.mucus,
              { key: "gel", ...BEHIND },
            ),
          ],
          gathers * 0.9,
        ),
        ...part(
          "crystals",
          [
            facets(
              crystals.map((p) => crystal(p, 0.13)),
              HUE.cholesterolDark,
              { key: "rims", ...BEHIND },
            ),
            facets(
              crystals.map((p) => crystal(p, 0.085)),
              HUE.cholesterol,
              { key: "faces", ...BEHIND },
            ),
          ],
          out * (1 - grown),
        ),
        ...part("grownStone", [stone("one", LOW, 0.5)], grown),
      ],
    }),
    ...duct("common", [COMMON.slice(2, 14)], BIG),
    opening(BIG),
    word("cutName", "a gallbladder, cut open", [-7.45, 2.55], 0.25, "left"),
    ...part("inBile", [
      word("head", "What is in bile", [-1.95, 2.55], 0.29, "left"),
      ...packet("key", [[-1.95, 2.13]]),
      word(
        "held",
        "cholesterol, held by bile salts",
        [-1.65, 2.04],
        0.25,
        "left",
      ),
      dots([[-1.95, 1.77, 0.07]], HUE.pigment, { key: "dark", ...BEHIND }),
      word(
        "bilirubin",
        "bilirubin, a pigment from",
        [-1.65, 1.68],
        0.25,
        "left",
      ),
      word("cells", "worn-out red blood cells", [-1.65, 1.34], 0.25, "left"),
      word(
        "water",
        "and water, about 95 parts in 100",
        [-1.65, 0.98],
        0.25,
        "left",
      ),
    ]),
    ...passage(
      "tips",
      "What tips the balance",
      [
        "too much cholesterol in the bile",
        "too much bilirubin in it",
        "too few bile salts",
        "a gallbladder that empties too little",
        "Why it happens isn't fully understood.",
      ],
      [2.85, 2.55],
      comes(t, 1),
    ),
    ...passage(
      "growth",
      "How big",
      [
        "From a grain of sand to a golf ball.",
        "In 15 patients, stones grew 2.6 mm",
        "a year on average (a 1986 study).",
      ],
      [2.85, 0.35],
      comes(t, 2),
    ),
    ...part("cholesterolStone", cutStone([-1.45, 0.0]), comes(t, 3)),
    ...part("pigmentStones", darkStones([-1.45, -1.2]), comes(t, 3)),
    ...part(
      "kinds",
      [
        word("yellow", "Cholesterol stone", [-0.8, 0.12], 0.27, "left"),
        ...small("yellowSays", ["mostly yellow-green"], [-0.8, -0.22]),
        word("dark", "Pigment stones", [-0.8, -0.98], 0.27, "left"),
        ...small(
          "darkSays",
          [
            "when red blood cells break",
            "down fast, as in sickle cell",
            "disease, or with cirrhosis,",
            "or in infected bile ducts",
          ],
          [-0.8, -1.32],
        ),
      ],
      comes(t, 3),
    ),
    ...part(
      "shares",
      [
        word("head", "Of 100 people operated on", [-1.95, -2.78], 0.27, "left"),
        dots([[-1.88, -3.02, 0.07]], HUE.mixed, { key: "mixedKey", ...BEHIND }),
        word("mixedSays", "a mix", [-1.7, -3.11], 0.25, "left"),
        dots([[-0.72, -3.02, 0.07]], HUE.other, { key: "otherKey", ...BEHIND }),
        word(
          "otherSays",
          "other, mostly calcium",
          [-0.54, -3.11],
          0.25,
          "left",
        ),
        ...hundred("germany", [2.92, -2.0]),
        ...hundred("china", [5.32, -2.0]),
      ],
      comes(t, 4),
    ),
    ...titles("What gallstones are", FORMS_SAID[saidAt(t)]!),
  ];
}
/** A cholesterol stone cut through: crystals from its middle out, and rings. */
function cutStone(at: Vec): Element[] {
  return [
    stone("whole", at, 0.5),
    strokes(
      Array.from({ length: 14 }, (_, i): Vec[] => [
        spoke(at, 0.1, (TAU * i) / 14),
        spoke(at, 0.36, (TAU * i) / 14),
      ]),
      HUE.cholesterolDark,
      0.028,
      { key: "rays" },
    ),
    hoops([[at[0], at[1], 0.23]], HUE.cholesterolDark, 0.025, { key: "ring" }),
  ];
}
function darkStones(at: Vec): Element[] {
  const spots: readonly (readonly [number, number, number])[] = [
    [-0.28, 0.12, 0.19],
    [0.12, 0.2, 0.15],
    [0.3, -0.08, 0.17],
    [-0.04, -0.17, 0.18],
    [-0.36, -0.24, 0.12],
  ];
  return [
    facets(
      spots.map(([x, y, r], k) =>
        Array.from({ length: 9 }, (_, i) =>
          spoke(
            add(at, [x, y]),
            r * (1 + 0.16 * libm.sin(2.4 * i * (k + 2))),
            (TAU * i) / 9,
          ),
        ),
      ),
      HUE.pigment,
      { key: "stones", ...BEHIND },
    ),
  ];
}

// ----- What the gallbladder is for --------------------------------------------------------------------------------

/**
 * How much bile a gallbladder holds before and after a test meal, in mL,
 * and how many minutes until half is out: 70 people aged 18 to 40 in
 * Italy (Portincasa and others 2004).
 */
export const VOLUMES = { before: 20.3, after: 5.1, half: 20 } as const;
/** A drop of fat, and the small drops that hold as much of it. */
export const BROKEN = { drops: 27, thinner: 3, big: 0.42 } as const;
export const JOB_SAID = [
  "The liver makes bile all the time. Between meals, a ring of muscle holds it back.",
  "So bile backs up into the gallbladder, which stores it and takes water out.",
  "A meal with fat makes the gallbladder squeeze, and bile runs into the small intestine.",
  "There, bile salts break fat into small drops, which are easier to digest.",
] as const;
const WATER_OUT: readonly (readonly [Vec, Vec])[] = [
  [
    [-6.32, -0.55],
    [-6.62, -0.28],
  ],
  [
    [-6.55, -1.45],
    [-6.92, -1.6],
  ],
  [
    [-5.45, -1.5],
    [-5.32, -1.84],
  ],
];
const WATER = "#3d8fd6";
function job({ step: t }: GallstoneBuild): Element[] {
  const stored = into(t, 1);
  const squeezed = into(t, 2);
  const meal = clamp(squeezed * 2);
  const size = lerp(lerp(0.8, 1, stored), LEFT, squeezed);
  // The arrows of water lie about the full one, so they wait until it is full and go before it empties.
  const drying = clamp(stored * 12 - 11) * (1 - clamp(squeezed * 12));
  const fallen = COMMON.at(-1)!;
  return [
    ...tree({
      bag: { size, strong: stored },
      open: squeezed,
      over: [
        ...part(
          "filling",
          [
            flow(
              "in",
              [...COMMON.slice(0, 11), ...CYSTIC.toReversed()],
              8,
              HUE.fresh,
            ),
          ],
          1 - meal,
        ),
        ...part(
          "pouring",
          [
            flow("out", [...CYSTIC, ...COMMON.slice(11)], 10),
            flow(
              "poured",
              [fallen, [-4.5, -2.3], [-4.32, -2.75], [-3.4, -3.05]],
              4,
              HUE.strong,
              [0.32, 1],
            ),
          ],
          clamp(squeezed * 2 - 0.6),
        ),
        ...part(
          "waterOut",
          WATER_OUT.map(([a, b], i) => arrow(`w${i}`, a, b, WATER)),
          drying,
        ),
      ],
    }),
    ...names(size),
    word("ringName", "ring of muscle", [-7.45, -2.86], 0.25, "left"),
    lines(
      [
        [
          [-5.62, -2.76],
          [-4.2, -2.2],
        ],
      ],
      0.025,
      { key: "ringLeader" },
    ),
    ...part(
      "water",
      [word("says", "water", [-7.45, -0.98], 0.25, "left", WATER)],
      drying,
    ),
    ...passage(
      "made",
      "Bile is made in the liver",
      [
        "It carries bile salts, which help digest fat, and waste",
        "such as bilirubin and extra cholesterol.",
      ],
      [0.3, 2.55],
    ),
    ...passage(
      "stored",
      "Stored and concentrated",
      [
        "Its lining takes up water and leaves the bile salts, so",
        "the bile gets stronger.",
      ],
      [0.3, 1.35],
      comes(t, 1),
    ),
    ...part(
      "emptied",
      [
        word("head", "Squeezed out", [0.3, 0.15], 0.29, "left"),
        ...small(
          "says",
          [
            "A hormone the intestine sends when",
            "fat arrives, CCK, sets it off.",
          ],
          [0.3, -0.23],
        ),
        ...small(
          "who",
          [
            "On average, in 70 people aged",
            "18 to 40 in Italy. Half was",
            "out after 20 minutes.",
          ],
          [0.3, -0.97],
        ),
        ...[
          {
            key: "before",
            x: 5.45,
            size: 1,
            says: `${Math.round(VOLUMES.before)} mL`,
            when: "before a meal",
          },
          {
            key: "after",
            x: 6.95,
            size: LEFT,
            says: `${Math.round(VOLUMES.after)} mL`,
            when: "after it",
          },
        ].flatMap((v) => [
          gallbladder(v.key, {
            size: v.size,
            put: { at: [v.x, -0.35], from: [-5.2, -0.3], k: 0.62 },
          }),
          word(`${v.key}Says`, v.says, [v.x, -1.48], 0.27, "center"),
          word(`${v.key}When`, v.when, [v.x, -1.8], 0.25, "center"),
        ]),
      ],
      comes(t, 2),
    ),
    ...part(
      "smallDrops",
      [
        word("head", "What bile salts do", [0.3, -2.2], 0.29, "left"),
        ...small(
          "says",
          [
            "27 small drops hold as much",
            "fat, with 3 times the surface",
            "for juices to work on.",
          ],
          [0.3, -2.56],
        ),
        dots([[4.35, -2.72, BROKEN.big]], HUE.fat, { key: "big", ...BEHIND }),
        arrow("to", [4.87, -2.72], [5.27, -2.72], HUE.bileSalt),
        dots(
          Array.from(
            { length: BROKEN.drops },
            (_, i) =>
              [
                5.52 + 0.3 * (i % 7),
                -2.27 - 0.3 * Math.floor(i / 7),
                BROKEN.big / BROKEN.thinner,
              ] as const,
          ),
          HUE.fat,
          { key: "small", ...BEHIND },
        ),
      ],
      comes(t, 3),
    ),
    ...titles("What the gallbladder is for", JOB_SAID[saidAt(t)]!),
  ];
}

// ----- Why a stone hurts ------------------------------------------------------------------------------------------

/**
 * People in Copenhagen who had stones and hadn't known, followed for 17.5
 * years (the median): how many of them had a complication from their
 * stones, or trouble with none (Shabanzadeh and others 2017, from its
 * 7.2 and 9.4 percent).
 */
export const CARRIERS = { people: 595, complicated: 43, plain: 56 } as const;
export const HURTS_SAID = [
  "A stone that lies loose in the gallbladder blocks nothing, and isn't felt.",
  "When the gallbladder squeezes, a stone can be pushed into its neck and block it.",
  "It goes on squeezing, the pressure rises, and that hurts: a gallbladder attack.",
  "The pain usually ebbs when the stone moves and no longer blocks the way.",
  "Most people with gallstones don't feel them.",
] as const;
const onAxis = (u: number): Vec => stretch(AXIS, 0, u).at(-1)!;
const LODGED = 0.84;
const PAIN: readonly Vec[] = through(
  [
    [-1.85, 0.66],
    [-1.5, 0.67],
    [-1.05, 0.92],
    [-0.65, 1.7],
    [-0.25, 1.92],
    [0.4, 1.95],
    [1.0, 1.92],
    [1.4, 1.7],
    [1.8, 0.92],
    [2.25, 0.67],
    [2.55, 0.66],
  ],
  6,
);
const ON_PAIN = [0.05, 0.2, 0.56, 0.9, 1] as const;
const DOT = { x: -1.87, y: -0.98, each: 0.136, row: 35, r: 0.05 } as const;
function hurts({ step: t }: GallstoneBuild): Element[] {
  const lodged = into(t, 1) * (1 - into(t, 3));
  const pressed = into(t, 2) * (1 - into(t, 3));
  const at = bigAt(onAxis(lerp(0.2, LODGED, lodged)));
  const now = stretch(PAIN, 0, valueAt(ON_PAIN, t));
  const { people, complicated, plain } = CARRIERS;
  const each = (key: string, fill: string, from: number, n: number): Element =>
    dots(
      Array.from({ length: n }, (_, i) => {
        const j = from + i;
        return [
          DOT.x + DOT.each * (j % DOT.row),
          DOT.y - DOT.each * Math.floor(j / DOT.row),
          DOT.r,
        ] as const;
      }),
      fill,
      { key, ...BEHIND },
    );
  return [
    gallbladder("cutOpen", {
      put: BIG,
      duct: true,
      sore: pressed * 0.7,
      inside: [stone("stone", at, 0.36)],
    }),
    ...part(
      "squeeze",
      (
        [
          [0.22, 1],
          [0.5, 1],
          [0.22, -1],
          [0.5, -1],
        ] as const
      ).map(([u, side], i) => {
        const c = onAxis(u);
        const d = onAxis(u + 0.05);
        const l = Math.hypot(d[0] - c[0], d[1] - c[1]);
        const out: Vec = [
          (-(d[1] - c[1]) / l) * side,
          ((d[0] - c[0]) / l) * side,
        ];
        const h = halfAt(u);
        return arrow(
          `press${i}`,
          bigAt([c[0] + out[0] * (h + 0.34), c[1] + out[1] * (h + 0.34)]),
          bigAt([c[0] + out[0] * (h + 0.05), c[1] + out[1] * (h + 0.05)]),
          HUE.muscle,
        );
      }),
      comes(t, 1) * (1 - into(t, 3)),
    ),
    ...duct("common", [COMMON.slice(2, 14)], BIG),
    opening(BIG),
    word("cutName", "a gallbladder, cut open", [-7.45, 2.55], 0.25, "left"),
    ...part("attack", [
      lines(
        [
          [
            [-1.92, 2.2],
            [-1.92, 0.56],
            [2.7, 0.56],
          ],
        ],
        0.03,
        { key: "axes" },
      ),
      word("pain", "pain", [-1.92, 2.42], 0.25, "left"),
      word("time", "time", [2.7, 0.22], 0.25, "right"),
      word("sketch", "a sketch, not measured", [-1.92, 0.22], 0.25, "left"),
      strokes([PAIN], HUE.said, 0.03, { key: "all", opacity: 0.6 }),
      strokes([now], HUE.sore, 0.075, { key: "sofar" }),
      dots([[...now.at(-1)!, 0.1]], HUE.sore, { key: "now", ...BEHIND }),
    ]),
    ...passage(
      "told",
      "220 patients in Norway said",
      [
        "In 90 of 100 the pain began low,",
        "held steady, then eased the same",
        "way. Most attacks lasted over an",
        "hour, and came late in the evening",
        "or at night. In 63 of 100 it was",
        "felt in the back too (2006 study).",
      ],
      [3.1, 2.42],
      comes(t, 2),
    ),
    ...part(
      "carriers",
      [
        word(
          "head",
          "595 people in Copenhagen who hadn't known they had gallstones",
          [-1.92, -0.42],
          0.29,
          "left",
        ),
        group({ key: "people" }, [
          each("complicated", HUE.sore, 0, complicated),
          each("plain", HUE.attack, complicated, plain),
          each(
            "none",
            HUE.none,
            complicated + plain,
            people - complicated - plain,
          ),
        ]),
        dots([[3.45, -1.02, 0.09]], HUE.none, { key: "noneKey", ...BEHIND }),
        word(
          "noneSays",
          `${people - complicated - plain}: no trouble recorded`,
          [3.7, -1.11],
          0.25,
          "left",
        ),
        dots([[3.45, -1.48, 0.09]], HUE.attack, { key: "plainKey", ...BEHIND }),
        word(
          "plainSays",
          `${plain}: trouble, but no complication`,
          [3.7, -1.57],
          0.25,
          "left",
        ),
        dots([[3.45, -1.94, 0.09]], HUE.sore, { key: "soreKey", ...BEHIND }),
        word(
          "soreSays",
          `${complicated}: a complication`,
          [3.7, -2.03],
          0.25,
          "left",
        ),
        ...small(
          "how",
          [
            "Scanned from 1982 to 1994, then",
            "followed for 17.5 years (the median)",
            "in national registers.",
          ],
          [3.1, -2.52],
        ),
      ],
      comes(t, 4),
    ),
    ...titles("Why a gallstone hurts", HURTS_SAID[saidAt(t)]!),
  ];
}

// ----- Where a stone can stay stuck -------------------------------------------------------------------------------

export const STUCK_SAID = [
  "Where a stone stays stuck decides what it can harm.",
  "1. In the gallbladder's neck: the gallbladder swells, and can get infected.",
  "2. In the bile duct: bile backs up into the liver, and skin and eyes can turn yellow.",
  "3. At the end of the duct: the pancreas can get inflamed.",
  "Severe belly pain, a high fever or yellow skin needs a doctor at once.",
] as const;
/** The three places, each where its stone lies, with its number beside it. */
export const PLACES_STUCK: readonly {
  readonly key: string;
  readonly at: Vec;
  readonly badge: Vec;
}[] = [
  { key: "neckStone", at: onAxis(LODGED), badge: [-4.13, 0.2] },
  { key: "ductStone", at: [-3.42, 0.0], badge: [-2.95, 0.02] },
  { key: "endStone", at: [-3.96, -2.03], badge: [-3.62, -2.4] },
];
const badge = (key: string, n: number, [x, y]: Vec): Element =>
  group({ key }, [
    dots([[x, y, 0.17]], HUE.tube, { key: "disc", ...BEHIND }),
    word("n", `${n}`, [x, y - 0.09], 0.26, "center", "#ffffff"),
  ]);
const THREE = [
  {
    key: "gallbladderSore",
    head: "An inflamed gallbladder (cholecystitis)",
    says: [
      "Bile is trapped, and pressure and irritation build up.",
      "There can be lasting pain and a fever.",
    ],
  },
  {
    key: "ductBlocked",
    head: "A blocked bile duct",
    says: [
      "Bilirubin that can't leave with the bile turns skin and eyes",
      "yellow. The blocked bile can get infected (cholangitis).",
    ],
  },
  {
    key: "pancreasInflamed",
    head: "An inflamed pancreas (pancreatitis)",
    says: [
      "Its juice comes out at the same place. Gallstones are the",
      "most common cause of sudden pancreatitis.",
    ],
  },
] as const;
function stuck({ step: t }: GallstoneBuild): Element[] {
  /** How much place `n` is stopped: at its own step, and at the last, where all three are. */
  const here = (n: number): number =>
    Math.max(into(t, n) * (n === 3 ? 1 : 1 - into(t, n + 1)), into(t, 4));
  const [neck, middle, end] = [here(1), here(2), here(3)];
  return [
    ...tree({
      bag: { sore: neck, size: 1 + 0.08 * neck },
      backed: Math.max(middle, end),
      backedLow: end,
      pancreasSore: end,
      over: PLACES_STUCK.flatMap((p, i) =>
        part(p.key, [stone("stuckStone", p.at, 0.17)], [neck, middle, end][i]),
      ),
    }),
    ...names(1 + 0.1 * neck),
    ...PLACES_STUCK.map((p, i) => badge(`${p.key}Number`, i + 1, p.badge)),
    ...THREE.flatMap((p, i) => {
      const y = 2.5 - 1.36 * i;
      return part(
        p.key,
        [
          badge("number", i + 1, [0.3, y + 0.09]),
          word("head", p.head, [0.62, y], 0.29, "left"),
          ...small("says", p.says, [0.62, y - 0.38]),
        ],
        comes(t, i + 1),
      );
    }),
    ...passage(
      "howOften",
      "How often",
      [
        "Of 595 people in Copenhagen who hadn't known they had",
        "gallstones, scanned from 1982 to 1994, 43 had a",
        "complication, such as one of these, in 17.5 years (the",
        "median). The three together aren't one person's.",
      ],
      [0.13, -1.72],
      comes(t, 4),
    ),
    ...titles("When a gallstone stays stuck", STUCK_SAID[saidAt(t)]!),
  ];
}

// ----- Who gets them ----------------------------------------------------------------------------------------------

interface Share {
  readonly key: string;
  readonly says: string;
  readonly women: number;
  readonly men: number;
}
/**
 * Of 100 people, how many had gallstones, or had had their gallbladder
 * taken out: 3,608 people in Copenhagen, scanned from 1982 to 1984, by
 * age (Jørgensen 1987).
 */
export const COPENHAGEN: readonly Share[] = [
  { key: "age30", says: "age 30", women: 4.8, men: 1.8 },
  { key: "age40", says: "age 40", women: 6.1, men: 1.5 },
  { key: "age50", says: "age 50", women: 14.4, men: 6.7 },
  { key: "age60", says: "age 60", women: 22.4, men: 12.9 },
];
/** The same, ages 20 to 74, in a US survey of more than 14,000 people (Everhart and others 1999). */
export const US: readonly Share[] = [
  { key: "mexicanAmerican", says: "Mexican American", women: 26.7, men: 8.9 },
  { key: "white", says: "White", women: 16.6, men: 8.6 },
  { key: "black", says: "Black", women: 13.9, men: 5.3 },
];
/** The same, ages 47 and up, 3,296 people of 13 American Indian tribes and communities (Everhart and others 2002). */
export const STRONG_HEART: Share = {
  key: "americanIndian",
  says: "Age 47 and up (a 2002 study)",
  women: 64.1,
  men: 29.5,
};
/** How long a bar is for one person in 100, the same in all three charts. */
export const PER = 0.066;
const bars = (x: number, y: number, r: Share, plain = 1): Element[] =>
  part(
    r.key,
    [
      word("says", r.says, [x, y + 0.12], 0.25, "left"),
      ...(["women", "men"] as const).flatMap((sex, i) => {
        const top = y - i * 0.29;
        return [
          facets([box(x, top - 0.25, x + r[sex] * PER, top)], HUE[sex], {
            key: sex,
            ...BEHIND,
          }),
          word(
            `${sex}Share`,
            `${r[sex]}`,
            [x + r[sex] * PER + 0.1, top - 0.21],
            0.25,
            "left",
          ),
        ];
      }),
    ],
    plain,
  );
export const WHO_SAID = [
  "In Copenhagen, more women than men had them, and more people as they got older.",
  "In a US survey, they were most common in Mexican American women.",
  "In a study of American Indians, more than half of the women had them or had had them.",
  "Many things raise the chance. None of them says that someone will get gallstones.",
] as const;
const WHO_X = [-7.45, -2.85, 1.75] as const;
function who({ step: t }: GallstoneBuild): Element[] {
  return [
    word("copenhagenHead", "Copenhagen", [WHO_X[0], 2.55], 0.29, "left"),
    ...small(
      "copenhagenSays",
      ["3,608 people,", "1982 to 1984"],
      [WHO_X[0], 2.18],
    ),
    ...COPENHAGEN.map((r, i) => bars(WHO_X[0], 1.28 - i * 0.98, r)).flat(),
    ...part(
      "usHead",
      [
        word("head", "United States", [WHO_X[1], 2.55], 0.29, "left"),
        ...small(
          "says",
          ["more than 14,000 people,", "ages 20 to 74, 1988 to 1994"],
          [WHO_X[1], 2.18],
        ),
      ],
      comes(t, 1),
    ),
    ...US.flatMap((r, i) => bars(WHO_X[1], 1.28 - i * 0.98, r, comes(t, 1))),
    ...part(
      "strongHeartHead",
      [
        word("head", "American Indians, US", [WHO_X[2], 2.55], 0.29, "left"),
        ...small(
          "says",
          [
            "3,296 people of 13 tribes and communities",
            "in Arizona, Oklahoma and the Dakotas",
          ],
          [WHO_X[2], 2.18],
        ),
      ],
      comes(t, 2),
    ),
    ...bars(WHO_X[2], 1.28, STRONG_HEART, comes(t, 2)),
    ...part(
      "olderPeople",
      small(
        "says",
        [
          "They were older than the people in the US",
          "survey, so the two can't be compared directly.",
        ],
        [WHO_X[2], 0.38],
      ),
      comes(t, 2),
    ),
    facets([box(-7.45, -2.92, -7.2, -2.67)], HUE.women, {
      key: "womenKey",
      ...BEHIND,
    }),
    word("womenSays", "women", [-7.1, -2.88], 0.25, "left"),
    facets([box(-6.05, -2.92, -5.8, -2.67)], HUE.men, {
      key: "menKey",
      ...BEHIND,
    }),
    word("menSays", "men", [-5.7, -2.88], 0.25, "left"),
    ...small(
      "scale",
      [
        "Of 100 people, how many had gallstones or had had their gallbladder taken out.",
      ],
      [-7.45, -3.28],
    ),
    ...passage(
      "chance",
      "What raises the chance",
      [
        "being a woman, and pregnancy; being older; gallstones in the family",
        "obesity, diabetes, and losing weight very fast",
        "for pigment stones: sickle cell disease and cirrhosis",
      ],
      [-0.9, -1.75],
      comes(t, 3),
    ),
    ...titles("Who gets gallstones", WHO_SAID[saidAt(t)]!),
  ];
}

// ----- What treatments do -----------------------------------------------------------------------------------------

/**
 * A trial in the UK, 2016 to 2019: 434 adults with pain from gallstones
 * and no complication, half offered surgery and half pain relief and
 * advice first (Ahmed and others 2023). Of 100, how many had surgery within 18 months; and
 * their symptoms on a scale of 0 to 100, higher being worse, at the start
 * and at 18 months.
 */
export const TRIAL = {
  each: 217,
  surgery: { had: 146, start: 44.6, later: 17.4 },
  wait: { had: 54, start: 43.0, later: 23.1 },
} as const;
export const TREATED_SAID = [
  "Gallstones that cause no symptoms are mostly left alone.",
  "The usual treatment for ones that hurt is to take out the gallbladder, stones and all.",
  "Bile then runs straight from the liver into the small intestine, and fat is still digested.",
  "A stone in the bile duct can be taken out from inside, through a tube passed down the throat.",
  "In a UK trial, people offered surgery or pain relief first had about the same pain overall.",
] as const;
const GHOST: readonly Vec[] = bladder(1, 0, (p) => p);
/** The tube's way: down from the stomach, around the first bend, to the end of the bile duct. */
const TUBE: readonly Vec[] = through(
  [
    [-2.1, -0.42],
    [-3.3, -0.42],
    [-4.12, -0.66],
    [-4.58, -1.3],
    [-4.58, -1.9],
    [-4.34, -2.12],
  ],
  6,
);
const TRIAL_ROWS = [
  { key: "surgery", says: "offered surgery", color: HUE.surgery },
  { key: "wait", says: "pain relief first", color: HUE.wait },
] as const;
function treated({ step: t }: GallstoneBuild): Element[] {
  const out = into(t, 1);
  const straight = comes(t, 2);
  const inDuct = into(t, 3) * (1 - into(t, 4));
  const resting = [0.12, 0.26, 0.2].map((u, i): Vec => {
    const p = onAxis(u);
    return [p[0] + [0.02, -0.12, 0.24][i]!, p[1] + [0, 0.12, -0.1][i]!];
  });
  return [
    ...tree({
      bag: {
        inside: resting.map((p, i) =>
          stone(`resting${i}`, p, [0.17, 0.13, 0.12][i]!),
        ),
      },
      plain: 1 - out,
      open: straight,
      over: [
        ...part(
          "straight",
          [
            flow("down", COMMON, 14, HUE.fresh),
            flow(
              "arrives",
              [COMMON.at(-1)!, [-4.5, -2.3], [-4.32, -2.75], [-3.4, -3.05]],
              4,
              HUE.bile,
              [0.15, 1],
            ),
          ],
          straight * (1 - inDuct),
        ),
        ...part(
          "tube",
          [
            strokes([TUBE], HUE.tube, 0.17, { key: "body" }),
            strokes(
              [[TUBE.at(-1)!, [-4.08, -2.1], [-3.8, -1.95]]],
              INK,
              0.045,
              { key: "wire" },
            ),
            stone("caught", [-3.64, -1.76], 0.15),
          ],
          inDuct,
        ),
      ],
    }),
    ...part(
      "takenOut",
      [
        strokes([[...GHOST, GHOST[0]!]], HUE.said, 0.045, {
          key: "was",
          dash: [0.12, 0.12],
        }),
      ],
      out,
    ),
    ...names(1, out > 0.5 ? "taken out" : "gallbladder"),
    ...passage(
      "removed",
      "Taking out the gallbladder",
      [
        "Mostly done through small cuts. It is the usual treatment",
        "for gallstones that cause symptoms.",
      ],
      [0.1, 2.55],
      comes(t, 1),
    ),
    ...passage(
      "without",
      "Digesting without one",
      [
        "People can live without a gallbladder. A small number have",
        "softer and more frequent stools, usually for a while.",
      ],
      [0.1, 1.35],
      comes(t, 2),
    ),
    ...passage(
      "others",
      "Other ways",
      [
        "Medicines can break up small cholesterol stones, over",
        "months or years. Stones can come back afterward.",
      ],
      [0.1, 0.15],
      comes(t, 3),
    ),
    ...part(
      "trial",
      [
        word(
          "head",
          "434 adults with gallstone pain, UK, 2016 to 2019",
          [0.1, -1.05],
          0.29,
          "left",
        ),
        ...small(
          "hadHead",
          ["Surgery, of 100:", "within 18 months"],
          [2.35, -1.43],
        ),
        ...small(
          "scoreHead",
          ["Symptoms (100 worst):", "start, then 18 months"],
          [4.8, -1.43],
        ),
        ...TRIAL_ROWS.flatMap((r, i) => {
          const y = -2.35 - i * 0.62;
          const v = TRIAL[r.key];
          const had = Math.round((100 * v.had) / TRIAL.each);
          return [
            word(`${r.key}Says`, r.says, [0.1, y - 0.09], 0.25, "left"),
            facets(
              [box(2.35, y - 0.15, 2.35 + had * 0.022, y + 0.15)],
              r.color,
              { key: `${r.key}Had`, ...BEHIND },
            ),
            word(
              `${r.key}HadSays`,
              `${had}`,
              [2.45 + had * 0.022, y - 0.09],
              0.25,
              "left",
            ),
            facets(
              [box(4.8, y + 0.01, 4.8 + v.start * 0.042, y + 0.21)],
              HUE.other,
              { key: `${r.key}Start`, ...BEHIND },
            ),
            word(
              `${r.key}StartSays`,
              `${Math.round(v.start)}`,
              [4.9 + v.start * 0.042, y + 0.03],
              0.25,
              "left",
            ),
            facets(
              [box(4.8, y - 0.24, 4.8 + v.later * 0.042, y - 0.04)],
              r.color,
              { key: `${r.key}Later`, ...BEHIND },
            ),
            word(
              `${r.key}LaterSays`,
              `${Math.round(v.later)}`,
              [4.9 + v.later * 0.042, y - 0.23],
              0.25,
              "left",
            ),
          ];
        }),
      ],
      comes(t, 4),
    ),
    ...titles("What treatments do", TREATED_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<GallstoneView, (b: GallstoneBuild) => readonly Element[]>
> = { forms, job, hurts, stuck, who, treated };
const SILHOUETTE: Readonly<Record<GallstoneView, readonly string[]>> = {
  forms: ["cutOpen"],
  job: ["liver", "duodenum", "pancreas"],
  hurts: ["cutOpen"],
  stuck: ["liver", "duodenum", "pancreas"],
  who: COPENHAGEN.map((r) => r.key),
  treated: ["liver", "duodenum", "pancreas"],
};
const INKED = ["body", "wall", "women", "men"] as const;
export const drawGallstones = (b: GallstoneBuild): Element[] => [
  group(
    { key: "gallstonesDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const GALLSTONES_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function gallstonesAnchors(b: GallstoneBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, at: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? at : {};
  const organs: Record<string, Vec> = {
    liver: [-5.6, 2.3],
    pancreas: [-1.2, -1.05],
    duodenum: [-3.9, -2.95],
  };
  switch (b.shows) {
    case "forms":
      return {
        cutOpen: bigAt(onAxis(0.6)),
        ...from(1, { tips: [2.95, 2.6] }),
        ...(into(t, 1) * (1 - into(t, 3)) > 0.3
          ? { crystals: into(t, 2) > 0.5 ? LOW : LOOSE[5]! }
          : {}),
        ...(into(t, 3) > 0.3 ? { grownStone: LOW } : {}),
        ...from(3, {
          cholesterolStone: [-1.45, 0.3],
          pigmentStones: [-1.35, -1.1],
        }),
        ...from(4, { shares: [3.0, -1.72] }),
      };
    case "job":
      return {
        ...organs,
        gallbladder: onAxis(0.75),
        ...from(2, { emptied: [5.1, -0.4] }),
        ...from(3, { smallDrops: [4.35, -2.72] }),
      };
    case "hurts":
      return {
        cutOpen: bigAt(onAxis(0.5)),
        attack: [0.7, 1.95],
        ...from(4, { carriers: [DOT.x, DOT.y] }),
      };
    case "stuck":
      return {
        ...organs,
        gallbladder: onAxis(0.4),
        ...from(1, { gallbladderSore: [0.62, 2.6] }),
        ...from(2, { ductBlocked: [0.62, 1.24] }),
        ...from(3, { pancreasInflamed: [0.62, -0.12] }),
      };
    case "who":
      return {
        age60: [-7, -1.8],
        ...from(1, { mexicanAmerican: [-2, 1.15] }),
        ...from(2, { americanIndian: [3, 1.15] }),
      };
    default:
      return {
        ...organs,
        ...(into(t, 1) < 0.5 ? { gallbladder: onAxis(0.6) } : {}),
        ...from(2, { without: [0.15, 1.45] }),
        ...from(4, { trial: [2.6, -2.35] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const FORMS = `${IN("forms")}, the default`;
const TREE = `is drawn with "shows": "job", "stuck" or "treated"`;
const DRAWN: Readonly<Record<string, string>> = {
  cutOpen: `${FORMS}, and with "hurts"`,
  tips: `${FORMS}, from step 1`,
  crystals: `${FORMS}, at steps 1 and 2`,
  grownStone: `${FORMS}, from step 3`,
  cholesterolStone: `${FORMS}, from step 3`,
  pigmentStones: `${FORMS}, from step 3`,
  shares: `${FORMS}, at step 4`,
  liver: TREE,
  pancreas: TREE,
  duodenum: TREE,
  gallbladder: `is drawn with "shows": "job" or "stuck", and at step 0 of "treated"`,
  emptied: `${IN("job")} from step 2`,
  smallDrops: `${IN("job")} at step 3`,
  attack: IN("hurts"),
  carriers: `${IN("hurts")} at step 4`,
  gallbladderSore: `${IN("stuck")} from step 1`,
  ductBlocked: `${IN("stuck")} from step 2`,
  pancreasInflamed: `${IN("stuck")} from step 3`,
  age60: IN("who"),
  mexicanAmerican: `${IN("who")} from step 1`,
  americanIndian: `${IN("who")} from step 2`,
  without: `${IN("treated")} from step 2`,
  trial: `${IN("treated")} at step 4`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "forms" how a stone forms in bile, the two kinds, and how many are of each; "job" what the gallbladder is for; "hurts" a stone in its neck, how the pain comes and goes, and how many people never feel theirs; "stuck" the three places where a stone can stay, and what follows; "who" how many people have them, by age, sex and group; "treated" what treatments do, and digesting without a gallbladder. */
  shows: z.enum(GALLSTONE_VIEWS).default("forms"),
  /** "forms": 0 bile, 1 crystals, 2 they gather, 3 a stone, and the two kinds, 4 how many are of each. "job": 0 bile is made, 1 stored, 2 squeezed out, 3 fat broken up. "hurts": 0 a loose stone, 1 in the neck, 2 the pain, 3 it ebbs, 4 people who don't feel theirs. "stuck": 0 the places, 1 the gallbladder, 2 the bile duct, 3 the pancreas, 4 all three. "who": 0 Copenhagen, 1 a US survey, 2 American Indians, 3 what raises the chance. "treated": 0 left alone, 1 the gallbladder out, 2 digesting without it, 3 a stone taken from the duct, 4 a trial. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): GallstoneBuild {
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

export const Gallstones = component({
  describe:
    "What gallstones are: how they form in bile, what the gallbladder is for, why a stone hurts, where one can stay stuck, who gets them, and what treatments do.",
  props,
  presets: "asset",
  render: (p: Props) => drawGallstones(buildOf(p)),
  anchors: (p: Props) => gallstonesAnchors(buildOf(p)),
  bounds: () => GALLSTONES_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawGallstones(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
