/**
 * Homologous structures: the forelimbs of a human, a cat, a humpback
 * whale and a bat, hung side by side and drawn to one length, so that
 * the same bones can be told in each. "course" looks through the skin
 * and then lights one bone after another, in one color across all four,
 * down to the ancestor they had it from. "compare": "wings" sets the
 * bat's wing beside a fly's, which does the same work with no bone in it
 * (notebooks/assets.md, "Homologous structures").
 */

import { INTERIOR, silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { TAU, facets, inset, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import type { Gradient } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { evenly, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- The bones --------------------------------------------------------------------------------

/** Which bone it is, whoever's it is. */
export const KINDS = [
  "humerus",
  "radius",
  "ulna",
  "wrist",
  "palm",
  "fingers",
] as const;
export type Kind = (typeof KINDS)[number];

/** One bone: its line from the shoulder's end, and how wide it is along it, at 0, 6, 20, 50, 80, 94 and 100%. */
interface Bone {
  readonly kind: Kind;
  /** Which finger it is in, 1 the thumb. */
  readonly digit?: number;
  readonly line: readonly Vec[];
  readonly wide: readonly number[];
  /** Gristle at its end, as wide as this, which a whale's fingers have between their bones. */
  readonly gristle?: readonly [Vec, number, number];
}
/** One limb, thumb's side to the left, in the units it was measured in, y down from the shoulder. */
export interface Limb {
  readonly key: "arm" | "foreleg" | "flipper" | "wing";
  readonly name: string;
  readonly work: string;
  readonly size: string;
  readonly skin: string;
  readonly bones: readonly Bone[];
  /** Its length, shoulder to the farthest fingertip. */
  readonly long: number;
  /** The line it hangs on. */
  readonly mid: number;
}

const b7 = (
  kind: Kind,
  line: readonly Vec[],
  wide: readonly number[],
  digit?: number,
): Bone => ({
  kind,
  line,
  wide:
    wide.length === 5
      ? [0.62 * wide[0]!, ...wide, 0.62 * wide[4]!]
      : [
          0.7 * wide[0]!,
          wide[0]!,
          (wide[0]! + 2 * wide[1]!) / 3,
          wide[1]!,
          (wide[2]! + 2 * wide[1]!) / 3,
          wide[2]!,
          0.7 * wide[2]!,
        ],
  ...(digit === undefined ? {} : { digit }),
});
/** A bone of the wrist: a pebble. */
const pebble = (x: number, y: number, w: number, h: number): Bone => ({
  kind: "wrist",
  line: [
    [x, y - h / 2],
    [x, y + h / 2],
  ],
  wide: [0.55, 0.78, 0.98, 1, 0.98, 0.78, 0.55].map((k) => k * w),
});
const turned = (deg: number, about: Vec, bones: readonly Bone[]): Bone[] => {
  const [c, s] = [libm.cos((deg * TAU) / 360), libm.sin((deg * TAU) / 360)];
  return bones.map((b) => ({
    ...b,
    line: b.line.map(([x, y]): Vec => {
      const [dx, dy] = [x - about[0], y - about[1]];
      return [about[0] + c * dx - s * dy, about[1] + s * dx + c * dy];
    }),
  }));
};

/** A right arm from the front, palm forward: the library's own figure of its bones (BodyParts3D), measured in its pixels. */
const HUMAN: readonly Bone[] = turned(
  -8.5,
  [482, 75],
  [
    b7(
      "humerus",
      [
        [474, 82],
        [440, 480],
        [372, 925],
      ],
      [137, 80, 61, 95, 168],
    ),
    b7(
      "ulna",
      [
        [336, 893],
        [318, 1000],
        [304, 1230],
        [266, 1552],
      ],
      [76, 46, 37, 32, 46],
    ),
    b7(
      "radius",
      [
        [288, 922],
        [262, 1080],
        [204, 1330],
        [158, 1548],
      ],
      [58, 42, 45, 54, 88],
    ),
    pebble(195, 1558, 46, 28),
    pebble(241, 1556, 34, 28),
    pebble(277, 1576, 27, 38),
    pebble(161, 1586, 28, 36),
    pebble(187, 1596, 20, 24),
    pebble(215, 1595, 29, 38),
    pebble(248, 1595, 29, 34),
    b7(
      "palm",
      [
        [150, 1602],
        [63, 1676],
      ],
      [36, 28, 40],
      1,
    ),
    b7(
      "palm",
      [
        [184, 1624],
        [138, 1788],
      ],
      [28, 22, 30],
      2,
    ),
    b7(
      "palm",
      [
        [212, 1628],
        [175, 1782],
      ],
      [23, 21, 29],
      3,
    ),
    b7(
      "palm",
      [
        [240, 1626],
        [246, 1770],
      ],
      [23, 18, 32],
      4,
    ),
    b7(
      "palm",
      [
        [266, 1622],
        [296, 1748],
      ],
      [25, 21, 30],
      5,
    ),
    b7(
      "fingers",
      [
        [60, 1684],
        [48, 1758],
      ],
      [36, 26, 30],
      1,
    ),
    b7(
      "fingers",
      [
        [44, 1766],
        [28, 1814],
      ],
      [30, 18, 16],
      1,
    ),
    b7(
      "fingers",
      [
        [134, 1796],
        [106, 1888],
      ],
      [33, 25, 28],
      2,
    ),
    b7(
      "fingers",
      [
        [102, 1894],
        [90, 1944],
      ],
      [29, 23, 24],
      2,
    ),
    b7(
      "fingers",
      [
        [87, 1950],
        [78, 1986],
      ],
      [24, 15, 15],
      2,
    ),
    b7(
      "fingers",
      [
        [170, 1790],
        [152, 1896],
      ],
      [33, 26, 30],
      3,
    ),
    b7(
      "fingers",
      [
        [151, 1903],
        [147, 1966],
      ],
      [31, 24, 25],
      3,
    ),
    b7(
      "fingers",
      [
        [147, 1972],
        [144, 2011],
      ],
      [25, 16, 16],
      3,
    ),
    b7(
      "fingers",
      [
        [248, 1778],
        [240, 1878],
      ],
      [38, 27, 30],
      4,
    ),
    b7(
      "fingers",
      [
        [239, 1885],
        [234, 1946],
      ],
      [30, 23, 24],
      4,
    ),
    b7(
      "fingers",
      [
        [233, 1952],
        [229, 1988],
      ],
      [24, 15, 15],
      4,
    ),
    b7(
      "fingers",
      [
        [298, 1756],
        [306, 1836],
      ],
      [34, 24, 27],
      5,
    ),
    b7(
      "fingers",
      [
        [307, 1842],
        [311, 1888],
      ],
      [26, 20, 21],
      5,
    ),
    b7(
      "fingers",
      [
        [312, 1894],
        [314, 1924],
      ],
      [21, 13, 13],
      5,
    ),
  ],
);

/** A cat's left foreleg from the front, in millimeters: the long bones the mean of ten cats, the paw from a plate drawn to scale (Jayne 1898). */
const paw = (x: number, y: number): Vec => [
  (x - 610) * 0.06255,
  189 + (y - 358) * 0.06255,
];
const toe = (
  kind: Kind,
  digit: number,
  a: Vec,
  z: Vec,
  w: readonly number[],
): Bone =>
  b7(
    kind,
    [paw(...(a as [number, number])), paw(...(z as [number, number]))],
    w.map((v) => v * 0.06255),
    digit,
  );
const claw = (digit: number, a: Vec, m: Vec, z: Vec): Bone => ({
  kind: "fingers",
  digit,
  line: [a, m, z].map((p) => paw(p[0], p[1])),
  wide: [40, 58, 60, 42, 28, 18, 12].map((v) => v * 0.06255),
});
const CAT: readonly Bone[] = [
  b7(
    "humerus",
    [
      [3, 1],
      [1.5, 45],
      [-0.5, 94],
    ],
    [15, 9.5, 6.6, 8.5, 17.5],
  ),
  b7(
    "ulna",
    [
      [4.5, 82],
      [6.5, 100],
      [6.2, 140],
      [6.5, 188],
    ],
    [8, 7, 4.6, 3.8, 5],
  ),
  b7(
    "radius",
    [
      [-2.5, 95.5],
      [-3, 140],
      [-1, 186.5],
    ],
    [8.5, 6.2, 6, 8, 12],
  ),
  { ...pebble(0, 0, 9.4, 0), line: [paw(608, 370), paw(608, 436)] },
  { ...pebble(0, 0, 3.9, 0), line: [paw(728, 380), paw(728, 442)] },
  { ...pebble(0, 0, 3.5, 0), line: [paw(566, 446), paw(566, 488)] },
  { ...pebble(0, 0, 2.2, 0), line: [paw(516, 446), paw(516, 486)] },
  { ...pebble(0, 0, 3.4, 0), line: [paw(632, 450), paw(632, 502)] },
  { ...pebble(0, 0, 4.2, 0), line: [paw(702, 456), paw(702, 512)] },
  toe("palm", 1, [500, 500], [474, 652], [28, 26, 36]),
  toe("palm", 2, [546, 504], [500, 916], [36, 38, 56]),
  toe("palm", 3, [596, 520], [572, 990], [46, 44, 66]),
  toe("palm", 4, [660, 524], [672, 988], [48, 42, 66]),
  toe("palm", 5, [718, 526], [754, 888], [42, 38, 60]),
  toe("fingers", 1, [480, 660], [464, 716], [42, 34, 40]),
  claw(1, [462, 722], [448, 802], [418, 926]),
  toe("fingers", 2, [488, 926], [460, 1148], [66, 42, 56]),
  toe("fingers", 2, [458, 1156], [446, 1268], [58, 38, 46]),
  claw(2, [446, 1272], [440, 1360], [427, 1482]),
  toe("fingers", 3, [570, 1000], [557, 1238], [80, 58, 62]),
  toe("fingers", 3, [555, 1248], [548, 1408], [64, 44, 52]),
  claw(3, [550, 1412], [534, 1500], [538, 1630]),
  toe("fingers", 4, [680, 996], [692, 1226], [80, 58, 64]),
  toe("fingers", 4, [690, 1236], [702, 1388], [60, 40, 52]),
  claw(4, [704, 1392], [706, 1480], [713, 1598]),
  toe("fingers", 5, [760, 896], [800, 1092], [66, 46, 54]),
  toe("fingers", 5, [802, 1100], [812, 1186], [54, 38, 46]),
  claw(5, [814, 1190], [822, 1290], [852, 1410]),
];

/** A humpback's flipper bones, from the plate drawn of one 40 feet long, its fingers' bones as many as its table counts (Struthers 1889). */
const wh = (x: number, y: number): Vec => [262 - x, y];
interface Ray {
  readonly digit: number;
  /** Where each bone starts and ends down the finger, and where the line of it lies. */
  readonly bones: readonly (readonly [number, number, number])[];
  readonly at: readonly Vec[];
}
const across = (at: readonly Vec[], y: number): number => {
  const past = at.findIndex(([, b]) => b > y);
  const i = past < 0 ? at.length - 2 : Math.max(0, past - 1);
  const [a, b] = [at[i]!, at[i + 1]!];
  return lerp(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1])));
};
const RAYS: readonly Ray[] = [
  {
    digit: 2,
    at: [
      [330, 846],
      [326, 977],
      [327, 1150],
      [343, 1292],
    ],
    bones: [
      [852, 950, 50],
      [1002, 1128, 32],
      [1172, 1268, 24],
    ],
  },
  {
    digit: 3,
    at: [
      [262, 870],
      [262, 1045],
      [264, 1232],
      [253, 1388],
      [250, 1508],
      [236, 1622],
      [217, 1713],
      [199, 1780],
      [181, 1823],
    ],
    bones: [
      [880, 1017, 36],
      [1077, 1205, 34],
      [1258, 1367, 36],
      [1410, 1488, 32],
      [1532, 1602, 29],
      [1643, 1697, 24],
      [1732, 1765, 21],
      [1794, 1812, 18],
    ],
  },
  {
    digit: 4,
    at: [
      [208, 850],
      [208, 1002],
      [209, 1172],
      [199, 1340],
      [190, 1472],
      [184, 1575],
      [174, 1657],
      [161, 1722],
      [152, 1780],
    ],
    bones: [
      [865, 975, 28],
      [1032, 1147, 25],
      [1203, 1314, 24],
      [1365, 1450, 23],
      [1497, 1557, 21],
      [1595, 1637, 19],
      [1678, 1705, 17],
    ],
  },
  {
    digit: 5,
    at: [
      [158, 815],
      [161, 912],
      [158, 1017],
      [160, 1130],
      [149, 1195],
    ],
    bones: [
      [834, 888, 28],
      [932, 988, 24],
      [1045, 1103, 18],
      [1155, 1181, 14],
    ],
  },
];
const WHALE: readonly Bone[] = [
  b7(
    "humerus",
    [wh(172, 78), wh(190, 210), wh(214, 344)],
    [138, 124, 100, 112, 132],
  ),
  b7(
    "ulna",
    [wh(178, 356), wh(214, 480), wh(224, 590), wh(196, 738)],
    [74, 58, 50, 62, 84],
  ),
  b7(
    "radius",
    [wh(258, 352), wh(290, 500), wh(318, 772)],
    [78, 78, 82, 112, 146],
  ),
  { ...pebble(0, 0, 62, 0), line: [wh(120, 712), wh(122, 796)] },
  { ...pebble(0, 0, 100, 0), line: [wh(208, 748), wh(208, 796)] },
  { ...pebble(0, 0, 40, 0), line: [wh(304, 790), wh(304, 822)] },
  { ...pebble(0, 0, 46, 0), line: [wh(354, 784), wh(354, 832)] },
  { ...pebble(0, 0, 50, 0), line: [wh(256, 816), wh(256, 850)] },
  { ...pebble(0, 0, 40, 0), line: [wh(206, 804), wh(206, 836)] },
  ...RAYS.flatMap(({ digit, at, bones }) =>
    bones.map(([from, to, w], i): Bone => {
      const next = bones[i + 1]?.[0] ?? to + 26;
      const end = (to + next) / 2;
      return {
        ...b7(
          i === 0 ? "palm" : "fingers",
          [wh(across(at, from), from), wh(across(at, to), to)],
          [1.45 * w, w, 1.4 * w],
          digit,
        ),
        gristle: [wh(across(at, end), end), 1.6 * w, next - to - 2],
      };
    }),
  ),
];

/** A little brown bat's wing, in millimeters, its bones as long as measured (Belinne 2024) and drawn half again as thick as they are. */
const spoke = (
  digit: number,
  from: Vec,
  bones: readonly (readonly [number, number])[],
): Bone[] => {
  let at = from;
  return bones.map(([deg, long], i) => {
    const a = (deg * TAU) / 360;
    const to: Vec = [at[0] + long * libm.sin(a), at[1] + long * libm.cos(a)];
    const dir: Vec = [libm.sin(a), libm.cos(a)];
    const out = b7(
      i === 0 ? "palm" : "fingers",
      [
        [at[0] + 0.25 * dir[0], at[1] + 0.25 * dir[1]],
        [to[0] - 0.25 * dir[0], to[1] - 0.25 * dir[1]],
      ],
      i === 0
        ? [1.15, 1.15, 1.8]
        : [1.7 - 0.2 * i, 1 - 0.12 * i, 1.45 - 0.3 * i],
      digit,
    );
    at = to;
    return out;
  });
};
const BAT: readonly Bone[] = [
  b7(
    "humerus",
    [
      [0, 0.4],
      [0.9, 11],
      [0.4, 21.8],
    ],
    [4, 2.4, 2, 2.2, 3.8],
  ),
  b7(
    "ulna",
    [
      [2.7, 21.4],
      [2, 28],
      [0.35, 39],
    ],
    [1.6, 1.2, 0.9, 0.6, 0.4],
  ),
  b7(
    "radius",
    [
      [0.2, 22.6],
      [-0.9, 40],
      [0, 57.6],
    ],
    [3.2, 2.3, 2, 2, 3],
  ),
  pebble(-0.9, 58.9, 1.9, 1.9),
  pebble(1, 58.9, 1.7, 1.9),
  pebble(0.1, 60.6, 2.4, 1.5),
  ...spoke(
    1,
    [-1.3, 60.4],
    [
      [-62, 1.3],
      [-56, 2.9],
      [-30, 1.75],
    ],
  ),
  ...spoke(
    2,
    [-1, 61.8],
    [
      [-3, 30.76],
      [-1, 2],
    ],
  ),
  ...spoke(
    3,
    [0.05, 62],
    [
      [4, 32.67],
      [4, 11.57],
      [8, 9.9],
      [14, 5.79],
    ],
  ),
  ...spoke(
    4,
    [1, 61.8],
    [
      [31, 31.62],
      [24, 9.48],
      [15, 10.24],
    ],
  ),
  ...spoke(
    5,
    [1.7, 60.6],
    [
      [60, 30.86],
      [48, 8.98],
      [34, 8.14],
    ],
  ),
];

const reach = (bones: readonly Bone[]): number =>
  Math.max(...bones.flatMap((b) => b.line.map(([, y]) => y)));
const limb = (l: Omit<Limb, "long">): Limb => ({ ...l, long: reach(l.bones) });
export const LIMBS: readonly Limb[] = [
  limb({
    key: "arm",
    name: "human arm",
    work: "holding",
    size: "about 75 cm",
    skin: "#c98f6b",
    bones: HUMAN,
    mid: 482,
  }),
  limb({
    key: "foreleg",
    name: "cat foreleg",
    work: "walking",
    size: "about 27 cm",
    skin: "#a08d74",
    bones: CAT,
    mid: 0,
  }),
  limb({
    key: "flipper",
    name: "humpback flipper",
    work: "steering",
    size: "about 3.7 m",
    skin: "#5d6b78",
    bones: WHALE,
    mid: 30,
  }),
  limb({
    key: "wing",
    name: "bat wing",
    work: "flying",
    size: "about 12 cm",
    skin: "#6a4a38",
    bones: BAT,
    mid: 0,
  }),
];

// ----- The counts --------------------------------------------------------------------------------

/** 0 is the limbs in their skin, 1 their bones; then each bone in turn; at 7, where they had them from. */
export const LAST = 7;
/** The count that lights each bone. */
export const LIT: Readonly<Record<Kind, number>> = {
  humerus: 2,
  radius: 3,
  ulna: 3,
  wrist: 4,
  palm: 5,
  fingers: 6,
};
/** One color for each bone, the same in all four. */
export const HUE: Readonly<Record<Kind, string>> = {
  humerus: "#cf3b4a",
  radius: "#2a6bc4",
  ulna: "#35b3cf",
  wrist: "#8b4bb0",
  palm: "#3a9a50",
  fingers: "#f08a1c",
};
/** A bone not lit yet: a tone of its own, so that it's told from the next. */
const BONE: Readonly<Record<Kind, string>> = {
  humerus: "#fbf6ea",
  radius: "#fbf6ea",
  ulna: "#e6dabf",
  wrist: "#d6c7a4",
  palm: "#fbf6ea",
  fingers: "#efe5cf",
};
const GRISTLE = "#b9c0c4";
const PALE = "#cbc0b0";

/** What is fainter than this isn't drawn yet. */
const FAINT = 0.05;
const n3 = (v: number): number => Math.round(1000 * v) / 1000;
const rising = (course: number, from: number): number =>
  smoothstep(clamp(course - from));
/** How far the skin has turned to glass. */
export const seenAt = (course: number): number => rising(course, 0);
export const litAt = (kind: Kind, course: number): number =>
  rising(course, LIT[kind] - 1);
export const joinedAt = (course: number): number => rising(course, LAST - 1);

// ----- Drawing a limb ------------------------------------------------------------------------------------

/** From what a limb was measured in to the page. */
interface Place {
  readonly k: number;
  readonly at: (p: Vec) => Vec;
}
const HIGH = 5.55;
const TOP = 3.12;
/** How far above the shoulder a limb has faded out. */
const FADES = 0.16;
const place = (l: Limb, x: number): Place => {
  const k = HIGH / l.long;
  return { k, at: ([a, b]) => [x + (a - l.mid) * k, TOP - b * k] };
};

const STATIONS = [0, 0.06, 0.2, 0.5, 0.8, 0.94, 1] as const;
const widthAt = (wide: readonly number[], t: number): number => {
  const i = Math.max(0, Math.min(5, STATIONS.findIndex((s) => s > t) - 1));
  const j = t >= 1 ? 5 : i;
  const [a, b] = [STATIONS[j]!, STATIONS[j + 1]!];
  return lerp(wide[j]!, wide[j + 1]!, smoothstep(clamp((t - a) / (b - a))));
};
/** Where along it an outline is sampled: close together at its rounded ends. */
const SAMPLED = [
  0, 0.006, 0.016, 0.03, 0.05, 0.08, 0.13, 0.2, 0.28, 0.38, 0.5, 0.62, 0.72,
  0.8, 0.87, 0.92, 0.95, 0.97, 0.984, 0.994, 1,
] as const;
/** A closed outline about a line, as wide as it is told along it, its ends rounded. */
function ribbon(line: readonly Vec[], wide: readonly number[]): Vec[] {
  const fine = evenly(through(line, 8), 200);
  const round = (t: number): number => {
    const e = clamp(Math.min(t, 1 - t) / 0.05);
    return 0.42 + 0.58 * Math.sqrt(1 - (1 - e) * (1 - e));
  };
  const side = (s: 1 | -1): Vec[] =>
    SAMPLED.map((t): Vec => {
      const i = Math.round(200 * t);
      const [x, y] = fine[i]!;
      const [a, b] = [fine[Math.max(0, i - 6)]!, fine[Math.min(200, i + 6)]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const h = (s * widthAt(wide, t) * round(t)) / 2;
      return [x - ((b[1] - a[1]) / l) * h, y + ((b[0] - a[0]) / l) * h];
    });
  return [...side(1), ...side(-1).reverse()];
}
const oval = (c: Vec, a: number, b: number): Vec[] =>
  Array.from({ length: 14 }, (_, i): Vec => {
    const t = (i / 14) * TAU;
    return [c[0] + a * libm.cos(t), c[1] + b * libm.sin(t)];
  });

/** The extra a bone's end has to one side: the ball of the shoulder's joint, the spur of the elbow. */
const KNOBS: Readonly<
  Record<Limb["key"], readonly (readonly [Kind, Vec, number, number])[]>
> = {
  arm: [["humerus", [498, 112], 52, 48]],
  foreleg: [["humerus", [3.5, 4.6], 6.6, 5]],
  flipper: [["humerus", [102, 136], 70, 68]],
  wing: [["humerus", [0.7, 1.7], 1.7, 1.6]],
};

/** Skin about a line, as wide as it is told at even steps along it, its far end round. */
function sleeve(line: readonly Vec[], wide: readonly number[]): Vec[] {
  const n = 48;
  const mid = evenly(through(line, 8), n);
  const w = evenly(
    through(
      wide.map((v, i): Vec => [i, v]),
      8,
    ),
    400,
  );
  const widthOf = (t: number): number => {
    const x = t * (wide.length - 1);
    return (w.find((p) => p[0] >= x) ?? w.at(-1)!)[1];
  };
  const [end, before] = [mid[n]!, mid[n - 2]!];
  const l = Math.hypot(end[0] - before[0], end[1] - before[1]) || 1;
  const [dx, dy] = [(end[0] - before[0]) / l, (end[1] - before[1]) / l];
  const h = widthOf(1) / 2;
  const side = (s: 1 | -1): Vec[] =>
    mid.slice(0, n).map(([x, y], i): Vec => {
      const [p, q] = [mid[Math.max(0, i - 1)]!, mid[i + 1]!];
      const m = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const k = (s * widthOf(i / n)) / 2;
      return [x - ((q[1] - p[1]) / m) * k, y + ((q[0] - p[0]) / m) * k];
    });
  const cap = Array.from({ length: 9 }, (_, i): Vec => {
    const t = TAU / 4 - (i / 8) * (TAU / 2);
    const [c, u] = [libm.cos(t) * h, libm.sin(t) * h];
    return [end[0] + dx * c - dy * u, end[1] + dy * c + dx * u];
  });
  return [...side(1), ...cap, ...side(-1).reverse()];
}
/** A finger's joints, from the wrist's end of its palm bone to its tip. */
const joints = (l: Limb, digit: number): Vec[] => {
  const own = l.bones.filter((b) => b.digit === digit);
  return [own[0]!.line[0]!, ...own.map((b) => b.line.at(-1)!)];
};
const beyond = (a: Vec, b: Vec, by: number): Vec => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [b[0] + ((b[0] - a[0]) / l) * by, b[1] + ((b[1] - a[1]) / l) * by];
};

/** The limb in its skin, as loops that make one shape, and the lines that show on it. */
function skinOf(l: Limb): { loops: Vec[][]; marks: Vec[][] } {
  if (l.key === "flipper") {
    const w = (pts: readonly (readonly [number, number])[]): Vec[] =>
      through(
        pts.map(([x, y]) => wh(x, y)),
        5,
      );
    return {
      loops: [
        w([
          [70, -56],
          [190, -56],
          [306, -56],
          [326, 130],
          [342, 330],
          [354, 520],
          [388, 680],
          [412, 760],
          [398, 836],
          [372, 900],
          [386, 985],
          [360, 1066],
          [378, 1156],
          [366, 1212],
          [396, 1292],
          [352, 1346],
          [312, 1386],
          [290, 1446],
          [304, 1512],
          [280, 1566],
          [286, 1628],
          [256, 1668],
          [260, 1722],
          [234, 1754],
          [220, 1806],
          [192, 1852],
          [160, 1850],
          [138, 1806],
          [130, 1720],
          [118, 1640],
          [126, 1500],
          [130, 1300],
          [120, 1130],
          [100, 1010],
          [72, 930],
          [50, 800],
          [62, 680],
          [92, 540],
          [98, 400],
          [78, 250],
          [68, 130],
          [70, -56],
        ]),
      ],
      marks: [],
    };
  }
  if (l.key === "wing") {
    const [t2, t3, t4, t5] = [2, 3, 4, 5].map((d) => joints(l, d).at(-1)!) as [
      Vec,
      Vec,
      Vec,
      Vec,
    ];
    const scallop = (a: Vec, b: Vec, to: Vec, by: number): Vec[] =>
      Array.from({ length: 12 }, (_, i): Vec => {
        const u = i / 12;
        const h = 4 * u * (1 - u) * by;
        const [x, y] = [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
        return [lerp(x, to[0], h), lerp(y, to[1], h)];
      });
    const thumb = joints(l, 1);
    const wrist: Vec = [0, 60];
    const flank: Vec = [38, -3.6];
    return {
      loops: [
        [
          ...through(
            [
              [-3.2, -3.6],
              [-4, 6],
              [-4.6, 24],
              [-3.2, 46],
              [-2.2, 60],
            ],
            6,
          ),
          [t2[0] - 0.5, t2[1]],
          ...scallop([t3[0] - 0.5, t3[1] + 0.4], t4, wrist, 0.13),
          ...scallop([t4[0] + 0.3, t4[1] + 0.5], t5, wrist, 0.16),
          ...scallop([t5[0] + 0.5, t5[1] + 0.3], flank, [6, 34], 0.2),
          flank,
        ],
        // The thumb, free of the wing.
        sleeve(
          [
            [0, 60],
            thumb[1]!,
            thumb.at(-2)!,
            beyond(thumb.at(-2)!, thumb.at(-1)!, 0.3),
          ],
          [2.6, 2.6, 2.4, 1.9],
        ),
      ],
      // Its arm and fingers show through the skin stretched on them.
      marks: [
        [
          [0.5, 5],
          [0.9, 11],
          [0.4, 22],
          [-0.9, 40],
          [0, 60],
        ],
        ...[2, 3, 4, 5].map((d) => joints(l, d)),
        [
          [0.8, 22],
          [16, 31],
          [30, 25],
        ],
        [
          [0.9, 12],
          [16, 19],
          [33, 14],
        ],
      ],
    };
  }
  const shoulder = l.bones[0]!.line[0]!;
  const elbow = l.bones[0]!.line.at(-1)!;
  if (l.key === "arm") {
    const wrist: Vec = [
      l.bones.find((b) => b.kind === "wrist")!.line[0]![0] + 22,
      l.bones.find((b) => b.kind === "wrist")!.line[0]![1] + 26,
    ];
    const js = [1, 2, 3, 4, 5].map((d) => joints(l, d));
    return {
      loops: [
        sleeve(
          [
            [shoulder[0] + 6, shoulder[1] - 150],
            [
              lerp(shoulder[0], elbow[0], 0.5),
              lerp(shoulder[1], elbow[1], 0.5),
            ],
            [elbow[0] + 2, elbow[1]],
            [lerp(elbow[0], wrist[0], 0.5), lerp(elbow[1], wrist[1], 0.5)],
            wrist,
          ],
          [214, 232, 226, 204, 206, 238, 230, 220, 212],
        ),
        // The palm: across the knuckles and back round the wrist.
        through(
          [
            [wrist[0] - 98, wrist[1] - 24],
            [js[1]![1]![0] - 40, js[1]![1]![1] - 60],
            [js[1]![1]![0] - 30, js[1]![1]![1] + 14],
            [js[2]![1]![0], js[2]![1]![1] + 24],
            [js[3]![1]![0], js[3]![1]![1] + 20],
            [js[4]![1]![0] + 26, js[4]![1]![1] + 14],
            [js[4]![1]![0] + 34, js[4]![1]![1] - 60],
            [wrist[0] + 98, wrist[1] - 24],
            [wrist[0], wrist[1] - 50],
            [wrist[0] - 98, wrist[1] - 24],
          ],
          6,
        ),
        ...js.map((j, i) =>
          sleeve(
            [...j.slice(0, -1), beyond(j.at(-2)!, j.at(-1)!, 12)],
            i === 0 ? [56, 94, 74, 58, 48] : [60, 62, 58, 54, 42],
          ),
        ),
      ],
      marks: [
        // The creases of the palm, the wrist and the elbow.
        [
          [js[1]![1]![0] - 26, js[1]![1]![1] - 30],
          [js[2]![1]![0] - 6, js[2]![1]![1] - 74],
          [wrist[0] + 6, wrist[1] + 28],
        ],
        [
          [js[4]![1]![0] + 34, js[4]![1]![1] - 26],
          [js[3]![1]![0], js[3]![1]![1] - 36],
          [js[2]![1]![0] + 10, js[2]![1]![1] - 8],
        ],
        [
          [wrist[0] - 44, wrist[1] - 14],
          [wrist[0], wrist[1] - 6],
          [wrist[0] + 44, wrist[1] - 14],
        ],
        [
          [elbow[0] - 62, elbow[1] + 14],
          [elbow[0], elbow[1] + 26],
          [elbow[0] + 62, elbow[1] + 6],
        ],
      ],
    };
  }
  const js = [1, 2, 3, 4, 5].map((d) => joints(l, d));
  const stripe = (y: number, half: number, down: number): Vec[][] => [
    [
      [-half, y],
      [-half * 0.55, y + down],
      [-half * 0.12, y + down * 1.2],
    ],
    [
      [half + 1.6, y + 3],
      [half * 0.7, y + 3 + down],
      [half * 0.3, y + 3 + down * 1.1],
    ],
  ];
  return {
    loops: [
      sleeve(
        [
          [3, -9.5],
          [2, 45],
          [1.6, 92],
          [1.4, 140],
          [0.6, 188],
          [0.4, 206],
        ],
        [43, 41, 35, 28, 24, 21, 19.5, 20, 23],
      ),
      // The paw, down to the roots of its toes.
      sleeve(
        [
          [0.6, 184],
          [0.2, 206],
          [1.4, 230],
        ],
        [19, 21, 24, 27, 29, 29, 25],
      ),
      ...js
        .slice(1)
        .map((j) =>
          sleeve(
            [j[1]!, j[2]!, beyond(j[2]!, j[3]!, 1.6)],
            [9.6, 9.6, 9.4, 9.2, 8.4],
          ),
        ),
      sleeve(
        [js[0]![0]!, js[0]![1]!, beyond(js[0]![1]!, js[0]![2]!, 1.4)],
        [8, 8.4, 8, 7.4],
      ),
    ],
    marks: [
      ...stripe(34, 22, 8),
      ...stripe(62, 20, 7),
      ...stripe(106, 15, 6),
      ...stripe(128, 14, 5.5),
      ...stripe(150, 13, 5),
      ...[2, 3, 4].map((i): Vec[] => [
        [(js[i - 1]![2]![0] + js[i]![2]![0]) / 2, js[i]![1]![1] - 1],
        [(js[i - 1]![2]![0] + js[i]![2]![0]) / 2, js[i]![2]![1] - 3],
      ]),
    ],
  };
}

/**
 * One shape, and under it the line inside a figure when its author asks
 * for an outline: half of it shows, and none where its own loops cross.
 */
const shaped = (
  key: string,
  d: Parameters<typeof path>[0],
  fill: string | Gradient,
  solid: string,
  outline: string | undefined,
): Element[] => [
  ...(outline === undefined
    ? []
    : [
        path(d, {
          key: "inked",
          fill: solid,
          stroke: outline,
          width: 0,
          pen: 2 * INTERIOR,
        }),
      ]),
  path(d, { key, fill, stroke: null }),
];

/** How much is taken off each small bone all round, so that no two touch. */
const SPARED = 0.005;
const SMALL: readonly Kind[] = ["wrist", "palm", "fingers"];

function limbOf(
  l: Limb,
  x: number,
  course: number,
  outline: string | undefined,
): Element {
  const { k, at } = place(l, x);
  const glass = seenAt(course);
  const skin = skinOf(l);
  const loops = skin.loops.map((o) => o.map(at));
  const flesh = loops.flatMap((o) =>
    P.polyline(P.simplifiedLoop(o, 0.0015), true),
  );
  const color = mix(l.skin, PALE, 0.72 * glass);
  /** Bones of one kind as one shape. */
  const shape = (kind: Kind, of: readonly Bone[]): Element[] => {
    const lit = litAt(kind, course);
    const d = [
      ...of.flatMap((b) => {
        const loop = ribbon(b.line, b.wide).map(at);
        return P.smooth(
          P.simplifiedLoop(
            SMALL.includes(kind) ? inset(loop, SPARED) : loop,
            0.003,
          ),
          true,
        );
      }),
      ...KNOBS[l.key]
        .filter(([k0]) => k0 === kind)
        .flatMap(([, c, w, h]) => P.smooth(oval(at(c), w * k, h * k), true)),
    ];
    const fill = mix(BONE[kind], HUE[kind], lit);
    return shaped("bone", d, fill, fill, outline);
  };
  const gristle = l.bones.flatMap((b) =>
    b.gristle === undefined
      ? []
      : [
          oval(
            at(b.gristle[0]),
            (b.gristle[1] * k) / 2,
            (b.gristle[2] * k) / 2,
          ),
        ],
  );
  return group({ key: l.key }, [
    group({ key: "skin" }, [
      ...shaped(
        "flesh",
        flesh,
        // It fades out where it joins the body.
        {
          gradient: "linear",
          from: [0, TOP + FADES],
          to: [0, TOP - HIGH],
          stops: [
            [0, "transparent"],
            [0.11, color],
            [1, mix(color, "#20140e", 0.1)],
          ],
        },
        color,
        outline,
      ),
      ...(glass >= 0.98 || skin.marks.length === 0
        ? []
        : [
            group(
              {
                key: "marks",
                clip: flesh,
                ...(glass <= 0 ? {} : { opacity: n3(1 - glass) }),
              },
              [
                strokes(
                  skin.marks.map((o) => o.map(at)),
                  mix(l.skin, "#20140e", 0.34),
                  l.key === "foreleg" ? 0.07 : 0.028,
                  { key: "lines" },
                ),
              ],
            ),
          ]),
    ]),
    ...(glass <= FAINT
      ? []
      : [
          group(
            { key: "bones", ...(glass >= 1 ? {} : { opacity: n3(glass) }) },
            [
              ...(gristle.length === 0
                ? []
                : [facets(gristle, GRISTLE, { key: "gristle" })]),
              ...KINDS.map((kind) => {
                const own = l.bones.filter((b) => b.kind === kind);
                const apart = kind === "fingers" && l.key !== "flipper";
                return group({ key: kind }, [
                  ...shape(
                    kind,
                    own.filter((b) => !(apart && b.digit === 1)),
                  ),
                  ...(apart
                    ? [
                        group(
                          { key: "thumb" },
                          shape(
                            kind,
                            own.filter((b) => b.digit === 1),
                          ),
                        ),
                      ]
                    : []),
                ]);
              }),
            ],
          ),
        ]),
  ]);
}

// ----- The fly's wing ---------------------------------------------------------------------------------------

/** A fruit fly's wing, its length 1, hung from its hinge with its front edge to the left (Antson and others 2022, figure 1). */
const FLY_EDGE: readonly Vec[] = [
  [0, 0],
  [-0.05, 0.05],
  [-0.1, 0.14],
  [-0.15, 0.28],
  [-0.182, 0.46],
  [-0.176, 0.64],
  [-0.138, 0.8],
  [-0.07, 0.93],
  [0.012, 1],
  [0.1, 0.975],
  [0.18, 0.885],
  [0.245, 0.74],
  [0.272, 0.58],
  [0.25, 0.42],
  [0.185, 0.28],
  [0.115, 0.18],
  [0.07, 0.1],
  [0.05, 0.03],
  [0, 0],
];
const FLY_VEINS: readonly (readonly Vec[])[] = [
  // The five that run its length, and the two that cross.
  [
    [-0.02, 0.03],
    [-0.09, 0.2],
    [-0.14, 0.36],
    [-0.182, 0.47],
  ],
  [
    [-0.012, 0.03],
    [-0.09, 0.36],
    [-0.128, 0.6],
    [-0.132, 0.815],
  ],
  [
    [0, 0.03],
    [-0.035, 0.4],
    [-0.026, 0.7],
    [0.002, 1],
  ],
  [
    [0.012, 0.03],
    [0.05, 0.4],
    [0.072, 0.64],
    [0.066, 0.84],
    [0.078, 0.985],
  ],
  [
    [0.025, 0.03],
    [0.1, 0.28],
    [0.18, 0.46],
    [0.262, 0.63],
  ],
  [
    [-0.035, 0.43],
    [0.052, 0.435],
  ],
  [
    [0.07, 0.62],
    [0.14, 0.6],
    [0.222, 0.555],
  ],
];
/** From the wing's own measure to the page. */
const flyAt =
  (x: number) =>
  ([a, b]: Vec): Vec => [x + a * HIGH, TOP - b * HIGH];
function flyWing(x: number, course: number): Element {
  const at = flyAt(x);
  const edge = through(FLY_EDGE, 5).map(at);
  const glass = seenAt(course);
  return group({ key: "otherWing" }, [
    facets([edge], mix("#a7a29a", PALE, 0.72 * glass), { key: "flesh" }),
    group({ key: "veins" }, [
      strokes(
        FLY_VEINS.map((v) => v.map(at)),
        "#6d5a45",
        0.045,
        {
          key: "long",
        },
      ),
      strokes([edge.slice(0, 60)], "#6d5a45", 0.04, { key: "front" }),
    ]),
  ]);
}

// ----- What is written -------------------------------------------------------------------------------------------

export const COMPARED = ["limbs", "wings"] as const;
export type Compared = (typeof COMPARED)[number];

/** What each count shows, in two lines. */
const SAID: Readonly<Record<Compared, readonly (readonly [string, string])[]>> =
  {
    limbs: [
      ["four limbs,", "four kinds of work"],
      ["inside each limb,", "bones"],
      ["one bone in the", "upper arm"],
      ["two bones in the", "forearm"],
      ["small bones in", "the wrist"],
      ["a bone for each", "finger in the palm"],
      ["and the bones of", "the fingers"],
      ["the same bones,", "from one ancestor"],
    ],
    wings: [
      ["two wings,", "one kind of work"],
      ["bones in one,", "none in the other"],
      ["one bone in the", "bat's upper arm"],
      ["two bones in the", "bat's forearm"],
      ["small bones in", "the bat's wrist"],
      ["a bone for each", "finger in its palm"],
      ["and the bones of", "its fingers"],
      ["the same work,", "not the same bones"],
    ],
  };
/** The key: each bone in plain words, and its anatomical name. */
export const CALLED: Readonly<Record<Kind, string>> = {
  humerus: "upper arm (humerus)",
  radius: "forearm (radius)",
  ulna: "forearm (ulna)",
  wrist: "wrist (carpals)",
  palm: "palm (metacarpals)",
  fingers: "fingers (phalanges)",
};
/** Where each hangs. */
const HUNG: Readonly<Record<Compared, readonly (readonly [string, number])[]>> =
  {
    limbs: [
      ["arm", -2.45],
      ["foreleg", -0.02],
      ["flipper", 2.4],
      ["wing", 4.75],
    ],
    wings: [
      ["wing", -2.3],
      ["otherWing", 3.5],
    ],
  };
/** Where what is written down the left starts. */
const LEFT = -7.1;
const limbCalled = (key: string): Limb | undefined =>
  LIMBS.find((l) => l.key === key);
/** Where the middle of what is written over each is. */
const nameAt = (key: string, x: number): number =>
  key === "wing" ? x + 0.75 : x;

/** Where each finger's number goes: past its tip, or beside it where a whale's ends inside the flipper. */
function numbersOf(l: Limb, x: number): (readonly [number, Vec])[] {
  const { k, at } = place(l, x);
  if (l.key === "flipper") {
    return (
      [
        [2, [436, 1300]],
        [3, [262, 1838]],
        [4, [88, 1780]],
        [5, [84, 1200]],
      ] as const
    ).map(([d, [a, b]]) => [d, at(wh(a, b))]);
  }
  return [1, 2, 3, 4, 5].map((d) => {
    const j = joints(l, d);
    // The cat's thumb ends on its paw, and the bat's second finger at its wing's edge.
    if ((l.key === "foreleg" && d === 1) || (l.key === "wing" && d === 2)) {
      const [a, y] = j.at(-1)!;
      return [d, at([l.key === "foreleg" ? -18.5 : a - 0.18 / k, y])];
    }
    const by = 0.2 / k;
    return [d, at(beyond(j.at(-2)!, j.at(-1)!, by))];
  });
}

const fading = (u: number): { opacity?: number } =>
  u >= 1 ? {} : { opacity: n3(u) };
function written(b: HomologyBuild): Element[] {
  const c = Math.floor(b.course + 0.5);
  const [counted, seen] = [litAt("fingers", b.course), seenAt(b.course)];
  return [
    ...SAID[b.compare][c]!.map((s, i) =>
      word(
        i === 0 ? "title" : "titleToo",
        s,
        [LEFT, 3.74 - 0.42 * i],
        0.32,
        "left",
      ),
    ),
    ...HUNG[b.compare].flatMap(([key, x]) => {
      const l = limbCalled(key);
      const at = nameAt(key, x);
      return [
        word(`${key}Name`, l?.name ?? "fruit fly wing", [at, 3.76], 0.3),
        word(
          `${key}Size`,
          l === undefined ? "flying, about 2.7 mm" : `${l.work}, ${l.size}`,
          [at, 3.43],
          0.22,
        ),
      ];
    }),
    // Each bone's name comes as it is lit.
    group(
      { key: "key" },
      KINDS.flatMap((kind, i) => {
        const lit = litAt(kind, b.course);
        const y = 2.3 - 0.52 * i;
        return lit <= FAINT
          ? []
          : [
              group({ key: `${kind}Key`, ...fading(lit) }, [
                path(P.rect(LEFT, y - 0.03, 0.24, 0.24), {
                  key: "swatch",
                  fill: HUE[kind],
                  stroke: null,
                }),
                word("called", CALLED[kind], [LEFT + 0.38, y], 0.27, "left"),
              ]),
            ];
      }),
    ),
    ...(b.compare === "limbs" || seen <= FAINT
      ? []
      : [
          group({ key: "inside", ...fading(seen) }, [
            word("wingInside", "bones", [0.5, 1.6], 0.36),
            word("otherWingInside", "no bones", [5.85, 1.6], 0.36),
          ]),
        ]),
    ...(counted <= FAINT
      ? []
      : [
          group(
            { key: "numbers", ...fading(counted) },
            HUNG[b.compare].flatMap(([key, x]) => {
              const l = limbCalled(key);
              return l === undefined
                ? []
                : numbersOf(l, x).map(([d, [a, y]]) =>
                    word(`${key}${d}`, `${d}`, [a, y - 0.07], 0.2),
                  );
            }),
          ),
        ]),
  ];
}

/** Under the limbs: how far down the line that joins them is, where each one's comes down, and their middle. */
const BAR = -2.9;
const underOf = (b: HomologyBuild): number[] =>
  HUNG[b.compare].map(([key, x]) => (key === "wing" ? x + 0.2 : x));
const middleOf = (b: HomologyBuild): number => {
  const under = underOf(b);
  return (under[0]! + under.at(-1)!) / 2;
};
/** The lines from the limbs down to where they had them from: one for the four, and for the two wings none that they share. */
function ancestry(b: HomologyBuild): Element[] {
  const u = joinedAt(b.course);
  if (u <= FAINT) {
    return [];
  }
  const [from, bar, dot] = [-2.8, BAR, -3];
  const under = underOf(b);
  if (b.compare === "wings") {
    return [
      group({ key: "ancestor", ...fading(u) }, [
        strokes(
          under.map((x) => [
            [x, from],
            [x, dot],
          ]),
          AXIS,
          0.045,
          { key: "lines" },
        ),
        word(
          "wingFrom",
          "from a leg with these bones",
          [under[0]!, -3.29],
          0.27,
        ),
        word(
          "otherWingFrom",
          "from an animal with no bones",
          [under[1]!, -3.29],
          0.27,
        ),
      ]),
    ];
  }
  const middle = middleOf(b);
  return [
    group({ key: "ancestor", ...fading(u) }, [
      path(
        [
          ...under.flatMap((x) =>
            P.polyline([
              [x, from],
              [x, bar],
            ]),
          ),
          ...P.polyline([
            [under[0]!, bar],
            [under.at(-1)!, bar],
          ]),
          ...P.polyline([
            [middle, bar],
            [middle, dot],
          ]),
        ],
        { key: "lines", fill: null, stroke: AXIS, width: 0.045 },
      ),
      word(
        "from",
        "one ancestor, with a limb of these bones",
        [middle, -3.29],
        0.27,
      ),
    ]),
  ];
}

// ----- The drawing -----------------------------------------------------------------------------------------------------

export interface HomologyBuild {
  readonly course: number;
  readonly compare: Compared;
  readonly outline?: string | undefined;
}
export const drawHomology = (b: HomologyBuild): Element[] => {
  const hung = HUNG[b.compare].map(([key, x]) => {
    const l = limbCalled(key);
    return l === undefined
      ? flyWing(x, b.course)
      : limbOf(l, x, b.course, b.outline);
  });
  return [
    group(
      { key: "homology", trueColor: true, scaleWidth: true },
      lined(
        [...hung, ...ancestry(b), ...written(b)],
        b.outline,
        [],
        [],
        (color) => silhouetteOf(hung, color),
      ),
    ),
  ];
};
export const HOMOLOGY_BOUNDS: readonly [number, number, number, number] = [
  -7.15, -3.38, 7.05, 3.95,
];

/** Where a label for each part ends: a bone's on the first limb that has it, the person's or, beside a fly, the bat's. */
export function homologyAnchors(b: HomologyBuild): Record<string, Vec> {
  const here = drawnKeys(drawHomology(b));
  const hung = HUNG[b.compare];
  const [first, x0] = hung[0]!;
  const l = limbCalled(first)!;
  const midOf = (bone: Bone): Vec => {
    const fine = evenly(through(bone.line, 8), 2);
    return place(l, x0).at(fine[1]!);
  };
  const bone = (kind: Kind, digit?: number): Vec =>
    midOf(l.bones.find((o) => o.kind === kind && o.digit === digit)!);
  const all: Record<string, Vec> = {
    ...Object.fromEntries(
      hung.map(([key, x]): [string, Vec] => [
        key,
        // On the forearm, or on the fly's wing between two veins.
        key === "otherWing"
          ? [x - 0.3, TOP - 0.55 * HIGH]
          : [x, TOP - 0.36 * HIGH],
      ]),
    ),
    humerus: bone("humerus"),
    radius: bone("radius"),
    ulna: bone("ulna"),
    wrist: bone("wrist"),
    palm: bone("palm", 3),
    fingers: bone("fingers", 3),
    thumb: bone("fingers", 1),
    ancestor:
      b.compare === "limbs" ? [middleOf(b), BAR] : [underOf(b)[0]!, BAR],
    veins: flyAt(hung.at(-1)![1])(FLY_VEINS[3]![1]!),
  };
  const whale = hung.find(([key]) => key === "flipper");
  if (whale !== undefined) {
    const w = limbCalled("flipper")!;
    all.gristle = place(w, whale[1]).at(
      w.bones.find((o) => o.digit === 3)!.gristle![0],
    );
  }
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}

// ----- Props --------------------------------------------------------------------------------------------

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** "limbs", four of them, or "wings", a bat's beside a fruit fly's. */
  compare: z.enum(COMPARED).default("limbs"),
  /** 0 is the limbs in their skin and 1 their bones; then each bone in color, the upper arm at 2, the forearm's two at 3, the wrist at 4, the palm at 5 and the fingers at 6; 7 is where they had them from. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function absentOf(b: HomologyBuild): Record<string, string> {
  const here = drawnKeys(drawHomology(b));
  const seen = '"course" from 1, once the skin is clear';
  const four = '"compare": "limbs", the four limbs';
  const wings = '"compare": "wings", a bat\'s wing beside a fly\'s';
  const limbs = b.compare === "limbs";
  const shown: Record<string, string> = {
    ...Object.fromEntries([...KINDS, "thumb"].map((k) => [k, seen])),
    gristle: limbs ? seen : four,
    ancestor: `"course" ${LAST}`,
    ...(limbs
      ? { otherWing: wings, veins: wings }
      : { arm: four, foreleg: four, flipper: four }),
  };
  return Object.fromEntries(
    Object.entries(shown)
      .filter(([k]) => !here.has(k))
      .map(([k, when]) => [k, `is drawn at ${when}`]),
  );
}

function buildOf(p: Props): HomologyBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, the limbs in their skin, to ${LAST}, where they had their bones from, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    compare: p.compare,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const homologyBuild = (given: Record<string, unknown>): HomologyBuild =>
  buildOf(props.parse(given));

export const Homology = component({
  describe:
    "Homologous structures: the forelimb bones of a human, a cat, a humpback whale and a bat, each bone one color in all four, from one ancestor; or a bat's wing beside a fly's, which has no bones.",
  props,
  presets: "asset",
  render: (p: Props) => drawHomology(buildOf(p)),
  anchors: (p: Props) => homologyAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => HOMOLOGY_BOUNDS,
});
