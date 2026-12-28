/**
 * Why the heart is on the left (notebooks/assets.md, "Left and right"):
 * where the organs lie in a body whose outside is nearly mirrored; the
 * pit in an early embryo whose cilia turn and push fluid to the left,
 * and what comes of it; why a cilium that leans pushes more one way than
 * the other; the heart's tube as it bends; what happens when the cilia
 * don't turn; and animals that tell left from right without a flow.
 *
 * Every view is seen from the front, or from the belly's side, so the
 * body's own left is always on the right of the picture.
 *
 * The organs are the library's own (BodyParts3D, `digestive_system`,
 * `chest_inside`, `lungs` and `heart`), their outlines smoothed and laid
 * in one frame. What a leaning cilium pushes is worked out (`pushOf`),
 * and never drawn by eye.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, hoops, rings, soft, strokes } from "./cell-geom.ts";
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
import { drawnKeys } from "./unseen.ts";

export const SIDE_VIEWS = [
  "body",
  "pit",
  "cilium",
  "tube",
  "chance",
  "others",
] as const;
export type SideView = (typeof SIDE_VIEWS)[number];
export const LAST: Readonly<Record<SideView, number>> = {
  body: 3,
  pit: 3,
  cilium: 2,
  tube: 3,
  chance: 3,
  others: 2,
};
export interface SideBuild {
  readonly shows: SideView;
  readonly step: number;
  /** How many turns the cilia have made besides those of the steps. */
  readonly turns: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardEdge: "#d8d4ca",
  skin: "#e9c9ab",
  skinEdge: "#b98d68",
  hair: "#5b4436",
  middle: "#8c8578",
  heart: "#c8323f",
  heartEdge: "#7f1c28",
  lung: "#e3a0a6",
  lungEdge: "#a8616a",
  liver: "#9a4a36",
  liverEdge: "#632b1d",
  stomach: "#e0a24c",
  stomachEdge: "#9a6722",
  spleen: "#6f4a86",
  spleenEdge: "#462b58",
  large: "#d98f76",
  largeEdge: "#9c5641",
  little: "#efc6ae",
  littleEdge: "#b98870",
  embryo: "#f0dcc4",
  embryoEdge: "#b2926d",
  pit: "#dceaf0",
  pitEdge: "#6f95a6",
  cell: "#c5dbe4",
  crown: "#f1dfae",
  crownEdge: "#b39443",
  cilium: "#2f6f8a",
  still: "#8a6a1c",
  flow: "#1f8fbf",
  back: "#b9782f",
  calcium: "#e0781e",
  nodal: "#4b9a54",
  mover: "#b9548f",
  moverWay: "#93386d",
  lefty: "#7a4fa8",
  atria: "#7f86c9",
  atriaEdge: "#4a5096",
  leftHalf: "#c8323f",
  leftEdge: "#7f1c28",
  rightHalf: "#e59a6a",
  rightEdge: "#a45b2c",
  out: "#a9b7c4",
  outEdge: "#66778a",
  track: "#d9dde2",
  bar: "#4f86b0",
  barLight: "#a9c6db",
} as const;
const BEHIND = { container: false } as const;

/** A closed path, its corners kept. */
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
): Element[] => small(key, says, at, align, size, INK);
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
/** A paragraph for each step so far, the newest plain and the rest fainter. */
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
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Element =>
  group({ key }, [
    path(shut(box(x0, y0, x1, y1)), {
      key: "paper",
      fill: HUE.card,
      stroke: null,
      ...BEHIND,
    }),
    path(shut(box(x0, y0, x1, y1)), {
      key: "frame",
      fill: null,
      stroke: HUE.cardEdge,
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
/** The two sides' names, their own left on the right of the picture. */
const sides = (
  left: number,
  right: number,
  y: number,
  size = 0.25,
): Element[] => [
  word("theirRight", "their right", [left, y], size, "left", INK),
  word("theirLeft", "their left", [right, y], size, "right", INK),
];

// ----- The body ---------------------------------------------------------------------------------------------------

/**
 * Outlines from the library's figures, in one frame: x from the body's
 * midline, its own left positive, and y down, about a third of a
 * millimeter each.
 */
export const ORGANS = {
  liver: [
    [-181, 800],
    [-246, 806],
    [-296, 825],
    [-341, 864],
    [-371, 915],
    [-386, 986],
    [-391, 1063],
    [-387, 1123],
    [-368, 1235],
    [-366, 1334],
    [-355, 1341],
    [-340, 1338],
    [-253, 1277],
    [-157, 1233],
    [-96, 1215],
    [-32, 1170],
    [-4, 1133],
    [8, 1126],
    [92, 1138],
    [128, 1132],
    [160, 1117],
    [222, 1071],
    [323, 976],
    [339, 953],
    [338, 931],
    [320, 909],
    [277, 877],
    [201, 843],
    [148, 835],
    [31, 837],
    [-121, 805],
  ],
  stomach: [
    [342, 963],
    [214, 1077],
    [157, 1119],
    [58, 1152],
    [0, 1161],
    [-42, 1182],
    [-75, 1205],
    [-82, 1223],
    [-75, 1239],
    [-10, 1279],
    [71, 1301],
    [148, 1296],
    [257, 1264],
    [312, 1230],
    [359, 1168],
    [382, 1095],
    [381, 1053],
    [373, 1012],
    [355, 975],
  ],
  spleen: [
    [386, 1078],
    [366, 1154],
    [319, 1227],
    [330, 1245],
    [355, 1256],
    [395, 1258],
    [406, 1247],
    [412, 1231],
    [406, 1148],
    [397, 1101],
  ],
  up: [
    [-300, 1312],
    [-350, 1349],
    [-370, 1384],
    [-388, 1464],
    [-391, 1511],
    [-426, 1622],
    [-433, 1685],
    [-425, 1784],
    [-398, 1873],
    [-383, 1891],
    [-363, 1902],
    [-340, 1906],
    [-317, 1901],
    [-292, 1886],
    [-244, 1844],
    [-229, 1819],
    [-223, 1791],
    [-226, 1768],
    [-246, 1728],
    [-254, 1693],
    [-257, 1620],
    [-283, 1589],
    [-292, 1561],
    [-288, 1532],
    [-269, 1490],
    [-268, 1431],
    [-248, 1399],
    [-288, 1360],
  ],
  across: [
    [299, 1247],
    [133, 1303],
    [76, 1313],
    [-40, 1310],
    [-101, 1297],
    [-193, 1266],
    [-227, 1266],
    [-278, 1294],
    [-290, 1305],
    [-297, 1320],
    [-295, 1343],
    [-285, 1364],
    [-269, 1381],
    [-238, 1400],
    [-191, 1423],
    [-125, 1444],
    [-45, 1458],
    [52, 1466],
    [151, 1451],
    [228, 1422],
    [274, 1397],
    [341, 1334],
    [350, 1307],
    [346, 1285],
    [327, 1263],
  ],
  down: [
    [313, 1238],
    [311, 1248],
    [339, 1275],
    [349, 1295],
    [347, 1323],
    [325, 1357],
    [343, 1384],
    [345, 1400],
    [334, 1430],
    [358, 1450],
    [360, 1483],
    [342, 1552],
    [377, 1569],
    [385, 1595],
    [379, 1617],
    [354, 1657],
    [344, 1702],
    [333, 1740],
    [365, 1771],
    [369, 1799],
    [360, 1820],
    [326, 1868],
    [303, 1917],
    [285, 1940],
    [249, 1958],
    [210, 1967],
    [208, 2002],
    [188, 2037],
    [252, 2017],
    [298, 1980],
    [339, 1958],
    [395, 1883],
    [422, 1793],
    [421, 1629],
    [390, 1435],
    [384, 1326],
    [360, 1274],
  ],
  end: [
    [-42, 2076],
    [-68, 2111],
    [-72, 2145],
    [-25, 2279],
    [4, 2295],
    [37, 2289],
    [53, 2272],
    [64, 2233],
    [76, 2156],
    [101, 2112],
    [100, 2100],
    [68, 2087],
    [37, 2121],
    [-3, 2126],
    [-32, 2111],
  ],
  jejunum: [
    [317, 1366],
    [277, 1396],
    [225, 1423],
    [149, 1452],
    [86, 1462],
    [10, 1466],
    [-153, 1440],
    [-228, 1405],
    [-254, 1409],
    [-267, 1427],
    [-270, 1491],
    [-290, 1539],
    [-291, 1562],
    [-285, 1584],
    [-271, 1602],
    [-245, 1614],
    [-160, 1626],
    [-134, 1661],
    [-123, 1671],
    [-101, 1666],
    [-72, 1693],
    [-17, 1707],
    [9, 1727],
    [25, 1733],
    [88, 1728],
    [126, 1746],
    [179, 1734],
    [254, 1759],
    [319, 1735],
    [341, 1710],
    [353, 1659],
    [381, 1613],
    [385, 1592],
    [375, 1567],
    [342, 1553],
    [361, 1480],
    [356, 1447],
    [333, 1434],
    [345, 1391],
    [339, 1376],
  ],
  ileum: [
    [-172, 1622],
    [-241, 1631],
    [-253, 1641],
    [-258, 1657],
    [-249, 1721],
    [-226, 1767],
    [-223, 1789],
    [-231, 1823],
    [-264, 1877],
    [-264, 1959],
    [-253, 1984],
    [-213, 2027],
    [-189, 2043],
    [-158, 2054],
    [-134, 2089],
    [-105, 2108],
    [-73, 2108],
    [-43, 2076],
    [-36, 2105],
    [-25, 2117],
    [-4, 2126],
    [24, 2126],
    [45, 2116],
    [67, 2088],
    [116, 2093],
    [164, 2061],
    [208, 2004],
    [214, 1960],
    [269, 1951],
    [295, 1929],
    [327, 1865],
    [367, 1807],
    [368, 1779],
    [356, 1760],
    [335, 1751],
    [312, 1749],
    [254, 1769],
    [218, 1745],
    [185, 1736],
    [156, 1738],
    [123, 1753],
    [88, 1728],
    [10, 1735],
    [-41, 1705],
    [-86, 1691],
    [-118, 1689],
    [-128, 1669],
    [-152, 1632],
  ],
  rightTop: [
    [-153, 308],
    [-181, 315],
    [-224, 337],
    [-282, 378],
    [-316, 412],
    [-370, 512],
    [-398, 609],
    [-393, 649],
    [-367, 670],
    [-339, 680],
    [-198, 707],
    [-68, 721],
    [-42, 712],
    [-32, 693],
    [-34, 657],
    [-51, 588],
    [-85, 532],
    [-65, 498],
    [-55, 465],
    [-61, 359],
    [-72, 339],
    [-90, 324],
    [-123, 311],
  ],
  rightMiddle: [
    [-386, 667],
    [-400, 680],
    [-408, 714],
    [-410, 804],
    [-397, 868],
    [-379, 911],
    [-361, 934],
    [-337, 950],
    [-308, 958],
    [-273, 962],
    [-231, 959],
    [-188, 940],
    [-138, 890],
    [-47, 798],
    [-39, 765],
    [-59, 733],
    [-78, 723],
    [-208, 705],
    [-332, 682],
  ],
  rightLow: [
    [-414, 776],
    [-422, 818],
    [-425, 896],
    [-408, 952],
    [-388, 981],
    [-352, 1011],
    [-276, 1043],
    [-229, 1053],
    [-181, 1054],
    [-134, 1046],
    [-101, 1033],
    [-31, 955],
    [-23, 926],
    [-22, 885],
    [-23, 837],
    [-37, 778],
    [-55, 810],
    [-195, 946],
    [-223, 957],
    [-252, 962],
    [-323, 955],
    [-354, 939],
    [-380, 908],
    [-405, 843],
  ],
  leftTop: [
    [103, 303],
    [69, 309],
    [45, 326],
    [16, 371],
    [3, 410],
    [5, 475],
    [12, 490],
    [35, 515],
    [19, 546],
    [14, 568],
    [27, 697],
    [56, 750],
    [91, 789],
    [128, 808],
    [185, 822],
    [208, 840],
    [271, 909],
    [294, 963],
    [320, 995],
    [351, 1008],
    [379, 1002],
    [404, 979],
    [414, 946],
    [397, 731],
    [372, 583],
    [353, 514],
    [300, 408],
    [258, 358],
    [191, 319],
  ],
  leftLow: [
    [27, 702],
    [54, 869],
    [64, 976],
    [74, 1002],
    [93, 1014],
    [128, 1021],
    [283, 1025],
    [317, 1017],
    [329, 1007],
    [297, 967],
    [270, 908],
    [194, 827],
    [121, 806],
    [86, 785],
    [59, 754],
  ],
  heart: [
    [-85, 495],
    [-96, 505],
    [-104, 524],
    [-119, 606],
    [-124, 654],
    [-118, 731],
    [-103, 788],
    [-92, 812],
    [-70, 824],
    [10, 822],
    [76, 841],
    [164, 855],
    [199, 854],
    [227, 845],
    [249, 827],
    [268, 798],
    [277, 764],
    [277, 723],
    [270, 694],
    [257, 661],
    [203, 567],
    [185, 544],
    [164, 526],
    [138, 519],
    [74, 535],
    [25, 537],
    [9, 530],
    [-10, 503],
    [-26, 493],
    [-59, 490],
  ],
} as const satisfies Readonly<Record<string, readonly Vec[]>>;
export type Organ = keyof typeof ORGANS;

/** The body's own left half of its outline, from the crown to where the frame cuts the thighs. */
export const HALF: readonly Vec[] = [
  [0, -470],
  [90, -455],
  [160, -400],
  [196, -300],
  [196, -190],
  [172, -80],
  [128, 10],
  [108, 60],
  [106, 130],
  [150, 185],
  [300, 235],
  [450, 262],
  [545, 310],
  [602, 410],
  [632, 560],
  [652, 760],
  [672, 960],
  [700, 1180],
  [722, 1400],
  [736, 1600],
  [752, 1760],
  [742, 1900],
  [700, 1965],
  [662, 1930],
  [650, 1800],
  [640, 1640],
  [604, 1420],
  [570, 1200],
  [548, 1000],
  [520, 800],
  [500, 640],
  [486, 800],
  [470, 1000],
  [452, 1180],
  [446, 1340],
  [468, 1520],
  [510, 1720],
  [530, 1900],
  [534, 2100],
  [520, 2330],
];
const FOOT = 2330;
const mirrored = (line: readonly Vec[], flip: boolean): Vec[] =>
  line.map(([x, y]) => [flip ? -x : x, y]);
/** The whole outline, both halves the same. */
const OUTLINE: readonly Vec[] = (() => {
  const half = through(HALF, 3);
  return [
    ...half,
    [30, FOOT],
    [14, 2215],
    [0, 2190],
    [-14, 2215],
    [-30, FOOT],
    ...mirrored(half, true).toReversed(),
  ] as Vec[];
})();
interface Stand {
  readonly at: Vec;
  readonly k: number;
}
const put = ({ at: [x, y], k }: Stand, line: readonly Vec[]): Vec[] =>
  line.map(([a, b]) => [x + a * k, y - b * k]);

type Tone = readonly [fill: string, edge: string];
const SET: Readonly<Record<string, readonly (readonly [Organ, Tone])[]>> = {
  lungs: [
    ["rightLow", [mix(HUE.lung, HUE.lungEdge, 0.28), HUE.lungEdge]],
    ["leftLow", [mix(HUE.lung, HUE.lungEdge, 0.28), HUE.lungEdge]],
    ["rightTop", [HUE.lung, HUE.lungEdge]],
    ["rightMiddle", [mix(HUE.lung, "#ffffff", 0.3), HUE.lungEdge]],
    ["leftTop", [HUE.lung, HUE.lungEdge]],
  ],
  little: [
    ["jejunum", [HUE.little, HUE.littleEdge]],
    ["ileum", [mix(HUE.little, HUE.littleEdge, 0.14), HUE.littleEdge]],
  ],
  large: [
    ["up", [HUE.large, HUE.largeEdge]],
    ["down", [HUE.large, HUE.largeEdge]],
    ["end", [HUE.large, HUE.largeEdge]],
    ["across", [HUE.large, HUE.largeEdge]],
  ],
  spleen: [["spleen", [HUE.spleen, HUE.spleenEdge]]],
  stomach: [["stomach", [HUE.stomach, HUE.stomachEdge]]],
  liver: [["liver", [HUE.liver, HUE.liverEdge]]],
  heart: [["heart", [HUE.heart, HUE.heartEdge]]],
};
const organ = (s: Stand, key: string, flip = false): Element[] =>
  SET[key]!.flatMap(([name, [fill, edge]]) => {
    const line = put(s, mirrored(ORGANS[name], flip));
    return [
      soft([line], fill, { key: name, ...BEHIND }),
      rings([line], edge, 0.018 + s.k * 3, { key: `${name}Rim` }),
    ];
  });
const skin = (s: Stand, pale: number): Element[] => {
  const fill = mix(HUE.skin, "#fbf6ef", pale);
  const hair: Vec[] = [
    [0, -482],
    [96, -466],
    [170, -406],
    [208, -290],
    [196, -230],
    [168, -300],
    [90, -362],
    [0, -372],
    [-90, -362],
    [-168, -300],
    [-196, -230],
    [-208, -290],
    [-170, -406],
    [-96, -466],
  ];
  const face = ([-1, 1] as const).map((d): [number, number, number] => {
    const [[x, y]] = put(s, [[d * 74, -190]]) as [Vec];
    return [x, y, 15 * s.k];
  });
  return [
    path(shut(put(s, OUTLINE)), {
      key: "skin",
      fill,
      stroke: null,
      ...BEHIND,
    }),
    path(shut(put(s, OUTLINE)), {
      key: "skinRim",
      fill: null,
      stroke: HUE.skinEdge,
      width: 0.018 + s.k * 4,
      join: "round",
    }),
    soft([put(s, hair)], mix(HUE.hair, "#cbbcae", pale * 0.6), {
      key: "hair",
      ...BEHIND,
    }),
    dots(face, HUE.hair, { key: "eyes", ...BEHIND }),
    strokes(
      [
        put(s, [
          [-52, -86],
          [0, -66],
          [52, -86],
        ]),
      ],
      HUE.skinEdge,
      0.012 + s.k * 5,
      { key: "mouth" },
    ),
  ];
};

const BODY: Stand = { at: [3.55, 2.72], k: 0.0026 };
/** Where a place in the body's frame is in the picture. */
const inBody = (x: number, y: number): Vec => put(BODY, [[x, y]])[0]!;
const BODY_SAID = [
  [
    "Outside, the left half and the right half are",
    "nearly mirror images. Inside, they aren't.",
  ],
  [
    "The heart is near the middle and leans left:",
    "in the model this is traced from, about two",
    "thirds of it lies left of the middle. The lung",
    "on that side has two lobes, and the other three.",
  ],
  [
    "The liver lies mostly on the right. The stomach",
    "and the spleen are on the left.",
  ],
  [
    "The large intestine goes up on the right, across,",
    "and down on the left, around the small one.",
  ],
] as const;
const body = ({ step: t }: SideBuild): Element[] => {
  const n = saidAt(t);
  const [x0, x1] = [-0.35, 7.45];
  const tag = (
    key: string,
    says: readonly string[],
    y: number,
    left: boolean,
    to: number,
  ): Element[] => [
    ...on(key, says, [left ? x0 + 0.2 : x1 - 0.2, y], left ? "left" : "right"),
    lines(
      [
        [
          [left ? 1.38 : 5.98, y - (says.length - 1) * 0.178],
          [BODY.at[0] + to * BODY.k, y - (says.length - 1) * 0.178],
        ],
      ],
      0.022,
      { key: `${key}Lead`, stroke: HUE.middle },
    ),
  ];
  return [
    ...titles(
      "Mirrored only on the outside",
      [
        "Two halves that match, near enough",
        "The heart and the lungs",
        "The liver, the stomach and the spleen",
        "The turns of the gut",
      ][n]!,
    ),
    card("ground", x0, -3.35, x1, 4.1),
    ...part("person", skin(BODY, clamp(t * 2))),
    ...part("lungs", organ(BODY, "lungs"), comes(t, 1)),
    ...part("smallGut", organ(BODY, "little"), comes(t, 3)),
    ...part("largeGut", organ(BODY, "large"), comes(t, 3)),
    ...part("spleen", organ(BODY, "spleen"), comes(t, 2)),
    ...part("stomach", organ(BODY, "stomach"), comes(t, 2)),
    ...part("liver", organ(BODY, "liver"), comes(t, 2)),
    ...part("heart", organ(BODY, "heart"), comes(t, 1)),
    ...part("midline", [
      lines(
        [
          [
            [3.55, -3.2],
            [3.55, 4.0],
          ],
        ],
        0.022,
        {
          key: "line",
          stroke: HUE.middle,
          dash: [0.1, 0.09],
        },
      ),
    ]),
    ...sides(x0 + 0.2, x1 - 0.2, 3.72),
    ...lit("chestNames", comes(t, 1), [
      ...tag("lungRight", ["right lung,", "3 lobes"], 1.62, true, -330),
      ...tag("lungLeft", ["left lung,", "2 lobes"], 1.62, false, 330),
      ...tag("heartName", ["heart"], 0.72, false, 230),
    ]),
    ...lit("bellyNames", comes(t, 2), [
      ...tag("liverName", ["liver"], 0.1, true, -330),
      ...tag("stomachName", ["stomach"], -0.12, false, 345),
      ...tag("spleenName", ["spleen"], -0.47, false, 392),
    ]),
    ...lit("gutNames", comes(t, 3), [
      ...tag("largeName", ["large", "intestine"], -1.35, true, -360),
      ...tag("smallName", ["small", "intestine"], -1.78, false, 290),
    ]),
    ...told(t, BODY_SAID, [-7.45, 2.6]),
    ...small(
      "whose",
      [
        "Left and right are the body's own, so its left is",
        "on the right of the picture.",
      ],
      [-7.45, -2.95],
    ),
  ];
};

// ----- A cilium that turns ----------------------------------------------------------------------------------------

/** How far a cilium in a mouse's pit leans toward the tail, on average, and how wide it swings (taken for the drawing). */
export const LEAN = 26.6;
export const SWING = 45;
const rad = (d: number): number => (d * TAU) / 360;
/**
 * Where the tip of a turning cilium is, in its own lengths: `left`
 * toward the body's own left, `tail` toward its tail, and `high` off the
 * surface. It turns clockwise as seen from the tip. At a quarter of a
 * turn it is highest, and on its way left.
 */
export function tipAt(
  turn: number,
  lean: number = LEAN,
): { left: number; tail: number; high: number } {
  const a = -turn * TAU + TAU / 2;
  const [c, s] = [libm.cos(a), libm.sin(a)];
  const [cp, sp] = [libm.cos(rad(SWING)), libm.sin(rad(SWING))];
  const [ct, st] = [libm.cos(rad(lean)), libm.sin(rad(lean))];
  return {
    left: sp * c,
    tail: cp * st - sp * ct * s,
    high: cp * ct + sp * st * s,
  };
}
/**
 * How much fluid it carries each way in a turn, in one unit for both, by
 * a simple rule taken for the drawing: near a surface that holds the
 * fluid still, a push carries fluid along in line with its strength and
 * with its height off that surface. Smith, Blake and Gaffney (2008) work
 * the flow out in full.
 */
export function pushOf(lean: number = LEAN): { left: number; right: number } {
  const N = 720;
  let [left, right] = [0, 0];
  for (let i = 0; i < N; i++) {
    const [a, b] = [tipAt(i / N, lean), tipAt((i + 1) / N, lean)];
    const carried = ((a.high + b.high) / 2) * (b.left - a.left);
    left += Math.max(0, carried);
    right += Math.max(0, -carried);
  }
  return { left, right };
}
const PUSH = Array.from({ length: 21 }, (_, i) => pushOf((LEAN * i) / 20));
const pushAt = (share: number): { left: number; right: number } => {
  const i = Math.min(19, Math.floor(share * 20));
  const f = share * 20 - i;
  return {
    left: lerp(PUSH[i]!.left, PUSH[i + 1]!.left, f),
    right: lerp(PUSH[i]!.right, PUSH[i + 1]!.right, f),
  };
};
/** The turns made by a step: each brings two. */
const turned = (b: SideBuild): number => b.step * 2 + b.turns;

const CELL = { x: -3.9, y: -2.05, long: 3.55 } as const;
const inCell = (left: number, high: number): Vec => [
  CELL.x + left * CELL.long,
  CELL.y + high * CELL.long,
];
const loopOf = (
  lean: number,
  at: (p: ReturnType<typeof tipAt>) => Vec,
): Vec[] => Array.from({ length: 36 }, (_, i) => at(tipAt(i / 36, lean)));
const PASS = 1.55;
/** Where in its turn the cilium stands at a whole step: past its highest, over their left. */
const REST = 0.36;
/** The low stroke's arrow stands to the side of the cilium's foot. */
const ASIDE = -1.0;
const CILIUM_SAID = [
  [
    "A cilium in the pit turns one way: seen from",
    "its tip, like the hand of a clock. If it stood",
    "upright, it would push as much back as forth.",
  ],
  [
    "But it leans toward the tail, by about 27° in",
    "mice. So it is high above the cell on its way",
    "left, and close to the cell on its way back.",
  ],
  [
    "Fluid touching a cell stays where it is, and",
    "holds back what is near it. So the low stroke",
    "carries little, and the difference is a flow to",
    "the left. Wires turned in thick silicone, as a",
    "model 1,000 times larger, did the same.",
  ],
] as const;
const cilium = (b: SideBuild): Element[] => {
  const { step: t } = b;
  const lean = eased(t, 0.1, 0.9);
  const deg = LEAN * lean;
  const now = tipAt(turned(b) + REST, deg);
  const { left, right } = pushAt(lean);
  const base = inCell(0, 0);
  const tip = inCell(now.left, now.high);
  const ring = loopOf(deg, (p) => inCell(p.left, p.high));
  const [high, low] = [tipAt(0.25, deg).high, tipAt(0.75, deg).high];
  const still = comes(t, 2);
  const hold = Array.from({ length: 7 }, (_, i) =>
    path(
      shut(
        box(-7.4, CELL.y + 0.02 + i * 0.2, -0.4, CELL.y + 0.02 + (i + 1) * 0.2),
      ),
      {
        key: `held${i}`,
        fill: HUE.pitEdge,
        stroke: null,
        opacity: 0.44 * (1 - i / 7),
        ...BEHIND,
      },
    ),
  );
  const half = PASS * 0.5;
  const pass = (
    key: string,
    y: number,
    by: number,
    fill: string,
    flip: 1 | -1,
    x: number = CELL.x,
  ): Element =>
    arrow(
      key,
      [
        [x - flip * half * by, y],
        [x + flip * half * by, y],
      ],
      fill,
      0.085,
    );
  // Seen from the side, the head to the left and the tail to the right.
  const S = { x: 2.7, y: 0.72, long: 1.75 };
  const lean2 = (p: ReturnType<typeof tipAt>): Vec => [
    S.x + p.tail * S.long,
    S.y + p.high * S.long,
  ];
  const axis: Vec = [
    S.x + libm.sin(rad(deg)) * 1.9,
    S.y + libm.cos(rad(deg)) * 1.9,
  ];
  const barX = 1.75;
  const wide = (v: number): number => v * 2.6;
  const bar = (key: string, y: number, v: number, fill: string): Element =>
    path(shut(box(barX, y - 0.13, barX + Math.max(0.012, wide(v)), y + 0.13)), {
      key,
      fill,
      stroke: null,
      ...BEHIND,
    });
  return [
    ...titles(
      "Why turning pushes fluid one way",
      [
        "Upright, it would push as much back as forth",
        "It leans, so one stroke is high and one is low",
        "The low stroke is held back, so the flow goes left",
      ][saidAt(t)]!,
    ),
    card("ground", -7.45, -3.35, -0.35, 2.9),
    ...part("held", hold, still),
    ...part("cellFace", [
      path(shut(box(-7.42, -2.75, -0.38, CELL.y)), {
        key: "face",
        fill: HUE.cell,
        stroke: null,
        ...BEHIND,
      }),
      lines(
        [
          [
            [-7.42, CELL.y],
            [-0.38, CELL.y],
          ],
        ],
        0.05,
        {
          key: "line",
          stroke: HUE.pitEdge,
        },
      ),
    ]),
    ...part("cilium", [
      path(P.polyline([...ring, ring[0]!]), {
        key: "round",
        fill: null,
        stroke: HUE.cilium,
        width: 0.03,
        opacity: 0.55,
        dash: [0.09, 0.08],
      }),
      lines([[base, tip]], 0.13, { key: "hair", stroke: HUE.cilium }),
      dots([[...tip, 0.1]], HUE.cilium, { key: "tip", ...BEHIND }),
    ]),
    ...part("strokeLeft", [
      pass("push", inCell(0, high)[1] + 0.32, left, HUE.flow, 1),
    ]),
    ...part("strokeBack", [
      pass(
        "push",
        inCell(0, low)[1] - 0.32,
        right,
        HUE.back,
        -1,
        CELL.x + ASIDE,
      ),
    ]),
    ...sides(-7.25, -0.55, 2.55),
    ...on("cellName", ["a cell of the pit"], [-3.9, -2.4]),
    ...on("seen", ["seen from the tail, along the cell"], [-3.9, -3.1]),
    card("ground2", -0.05, 0.3, 7.45, 2.9),
    ...part("leaning", [
      lines(
        [
          [
            [0.6, S.y],
            [5.1, S.y],
          ],
        ],
        0.045,
        {
          key: "line",
          stroke: HUE.pitEdge,
        },
      ),
      path(P.polyline([...loopOf(deg, lean2), loopOf(deg, lean2)[0]!]), {
        key: "round",
        fill: null,
        stroke: HUE.cilium,
        width: 0.022,
        opacity: 0.55,
        dash: [0.07, 0.06],
      }),
      lines(
        [
          [
            [S.x, S.y],
            [S.x, S.y + 1.9],
          ],
        ],
        0.02,
        {
          key: "upright",
          stroke: HUE.middle,
          dash: [0.07, 0.06],
        },
      ),
      ...lit("tilt", clamp(lean * 3 - 0.4), [
        lines([[[S.x, S.y], axis]], 0.03, { key: "axis", stroke: HUE.back }),
      ]),
      lines([[[S.x, S.y], lean2(now)]], 0.085, {
        key: "hair",
        stroke: HUE.cilium,
      }),
    ]),
    ...on("head", ["head"], [0.6, 1.02]),
    ...on("tail", ["tail"], [5.0, 1.02]),
    ...on("side", ["seen from", "the side"], [6.4, 2.5]),
    ...lit(
      "degrees",
      clamp(lean * 3 - 1.6),
      on("deg", ["27°"], [axis[0] + 0.32, axis[1] - 0.05]),
    ),
    ...part("carried", [
      word(
        "bars",
        "Carried in each turn (worked out, not measured):",
        [-0.05, -0.02],
        0.25,
        "left",
        HUE.said,
      ),
      word("toLeft", "to their left", [-0.05, -0.42], 0.25, "left", HUE.said),
      word("back", "back again", [-0.05, -0.8], 0.25, "left", HUE.said),
      word("over", "difference", [-0.05, -1.18], 0.25, "left", HUE.said),
      bar("barLeft", -0.39, left, HUE.flow),
      bar("barBack", -0.77, right, HUE.back),
      bar("barMore", -1.15, left - right, mix(HUE.flow, "#ffffff", 0.35)),
    ]),
    ...lit(
      `says${saidAt(t)}`,
      1,
      small("t", CILIUM_SAID[saidAt(t)]!, [-0.05, -1.74]),
    ),
  ];
};

// ----- The pit in an early embryo ---------------------------------------------------------------------------------

const PIT = { x: -0.55, y: -0.25, rx: 2.35, ry: 2.2 } as const;
/** The pit's edge, a rounded triangle, its point toward the tail. */
const pitEdge = (k: number): Vec[] =>
  Array.from({ length: 40 }, (_, i): Vec => {
    const a = (i * TAU) / 40;
    const r = 1 + 0.07 * libm.sin(3 * a);
    return [
      PIT.x + PIT.rx * k * r * libm.cos(a),
      PIT.y + PIT.ry * k * r * libm.sin(a),
    ];
  });
const BIT = 0.36;
/** The cilia that turn: a sample of them, each where it stands in the pit and how far around it is. */
export const TURNING: readonly (readonly [number, number, number])[] = (() => {
  const all: [number, number, number][] = [];
  for (let j = -3; j <= 3; j++) {
    for (let i = -3; i <= 3; i++) {
      const x = (i + (j % 2 === 0 ? 0 : 0.5)) * 0.62;
      const y = j * 0.56;
      const n = all.length;
      if (Math.hypot(x / 1.62, y / 1.62) < 1) {
        all.push([
          PIT.x + x + (hashed(n, 3) - 0.5) * 0.1,
          PIT.y + y + 0.08 + (hashed(n, 5) - 0.5) * 0.1,
          hashed(n, 7),
        ]);
      }
    }
  }
  return all;
})();
/** The still ones around the edge, each with which way out of the pit it stands. */
export const STILL: readonly (readonly [Vec, number])[] = pitEdge(0.915)
  .map((p, i): [Vec, number] => [p, (i * TAU) / 40])
  .filter((_, i) => i % 2 === 1);
/** Specks in the fluid: across the pit and around again, a little for each turn. */
const SPECKS = Array.from({ length: 9 }, (_, i): [number, number] => [
  hashed(i, 11),
  -1.28 + i * 0.32,
]);
const specksAt = (moved: number): [number, number, number, number][] =>
  SPECKS.map(([from, y]) => {
    const half = 1.75 * Math.sqrt(1 - (y / 1.95) * (y / 1.95));
    const u = (from + moved * 0.16) % 1;
    return [
      PIT.x - half + 2 * half * u,
      PIT.y + y,
      0.055,
      clamp(u * 8) * clamp((1 - u) * 8),
    ];
  });
const EMBRYO = { x: -5.55, y: -0.25 } as const;
const embryoLine = (k = 1): Vec[] =>
  through(
    [
      [0, 2.55],
      [0.75, 2.35],
      [1.12, 1.6],
      [1.0, 0.6],
      [0.82, -0.5],
      [0.72, -1.5],
      [0.42, -2.35],
      [0, -2.6],
      [-0.42, -2.35],
      [-0.72, -1.5],
      [-0.82, -0.5],
      [-1.0, 0.6],
      [-1.12, 1.6],
      [-0.75, 2.35],
    ],
    5,
    true,
  ).map(([x, y]) => [EMBRYO.x + x * k, EMBRYO.y + y * k]);
/** Where the lines from the small pit meet the large one. */
const ZOOM = [15, 25].map((i): Vec => pitEdge(1.06)[i]!);
const NODE: Vec = [EMBRYO.x, EMBRYO.y - 0.85];
const PIT_SAID = [
  [
    "About day 8 in a mouse, a",
    "small pit forms on the belly's",
    "side: the node. Each cell in it",
    "has one cilium, 200 to 300 that",
    "turn. Fewer are drawn.",
  ],
  [
    "They turn, and fluid flows to",
    "the left. Two that turn can be",
    "enough. When the flow was made",
    "to go the other way, left and",
    "right came out swapped.",
  ],
  [
    "At the edge are cilia that",
    "stand still. On the left, the",
    "cells there answer with",
    "calcium. Whether they feel the",
    "push, or sense something that",
    "the flow brings, is debated.",
  ],
  [
    "Then the signal Nodal stays",
    "on along the left side. Lefty,",
    "in the middle, keeps it from",
    "the right. And Pitx2, on the",
    "left, helps to shape the heart",
    "and the gut.",
  ],
] as const;
const pit = (b: SideBuild): Element[] => {
  const { step: t } = b;
  const n = saidAt(t);
  const going = comes(t, 1);
  const felt = comes(t, 2);
  const on3 = comes(t, 3);
  const spin = t <= 0 ? b.turns : turned(b);
  const loops = TURNING.map(([x, y]) =>
    Array.from({ length: 14 }, (_, i): Vec => {
      const p = tipAt(i / 14);
      return [x + p.left * BIT, y - p.tail * BIT];
    }),
  );
  const rods = TURNING.map(([x, y, at]): [Vec, Vec] => {
    const p = tipAt(at + spin);
    return [
      [x, y],
      [x + p.left * BIT, y - p.tail * BIT],
    ];
  });
  const flank = through(
    [
      [0.34, 1.75],
      [0.72, 1.7],
      [0.78, 0.6],
      [0.62, -0.5],
      [0.52, -1.5],
      [0.26, -1.6],
      [0.3, -0.5],
      [0.42, 0.6],
    ],
    4,
    true,
  ).map(([x, y]): Vec => [EMBRYO.x + x, EMBRYO.y + y]);
  const answer = (a: number): boolean => libm.cos(a) > 0.55;
  const bend = (a: number): number => (answer(a) ? 0.55 * felt : 0);
  const rays = STILL.map(([[x, y], a]): Vec[] => {
    // Each stands inward from its cell; the flow bends those it runs into.
    const dir = a + TAU / 2;
    const end: Vec = [x + libm.cos(dir) * 0.3, y + libm.sin(dir) * 0.3];
    const m: Vec = [(x + end[0]) / 2, (y + end[1]) / 2];
    const up = libm.sin(a) >= 0 ? 1 : -1;
    return [[x, y], m, [end[0] + bend(a) * 0.16, end[1] + up * bend(a) * 0.3]];
  });
  const edgeCells = STILL.map(
    ([[x, y], a]): [number, number, number, boolean] => [
      x + libm.cos(a) * 0.14,
      y + libm.sin(a) * 0.14,
      0.15,
      answer(a),
    ],
  );
  return [
    ...titles(
      "How an embryo tells left from right",
      [
        "A pit whose cells carry cilia",
        "Turning cilia push the fluid to the left",
        "Cells at the left edge notice",
        "A signal stays on, on the left only",
      ][n]!,
    ),
    card("ground", -7.45, -3.35, -3.65, 2.9),
    ...part("embryo", [
      soft([embryoLine()], HUE.embryo, { key: "disc", ...BEHIND }),
      rings([embryoLine()], HUE.embryoEdge, 0.045, { key: "discRim" }),
      strokes(
        [[NODE, [EMBRYO.x, EMBRYO.y - 2.2]]],
        mix(HUE.embryoEdge, HUE.embryo, 0.45),
        0.09,
        { key: "streak" },
      ),
    ]),
    ...part(
      "signal",
      [
        soft([flank], HUE.nodal, { key: "flank", ...BEHIND }),
        lines(
          [
            [
              [EMBRYO.x, EMBRYO.y + 1.75],
              [EMBRYO.x, NODE[1] + 0.32],
            ],
          ],
          0.1,
          {
            key: "middle",
            stroke: HUE.lefty,
          },
        ),
      ],
      on3,
    ),
    ...part("place", [
      dots([[...NODE, 0.17]], HUE.pit, { key: "spot", ...BEHIND }),
      hoops([[...NODE, 0.17]], HUE.pitEdge, 0.04),
    ]),
    lines(
      [
        [[NODE[0] + 0.1, NODE[1] + 0.14], ZOOM[0]!],
        [[NODE[0] + 0.1, NODE[1] - 0.14], ZOOM[1]!],
      ],
      0.022,
      { key: "zoom", stroke: HUE.said },
    ),
    ...on("headEnd", ["head end"], [EMBRYO.x, 2.55]),
    ...on("tailEnd", ["tail end"], [EMBRYO.x, -3.12]),
    ...lit("signalName", on3, [
      ...on("nodal", ["Nodal"], [-4.2, -0.62]),
      ...on("lefty", ["Lefty"], [EMBRYO.x - 0.12, 1.0], "right"),
    ]),
    ...part("pit", [
      soft([pitEdge(1.06)], HUE.crown, { key: "crown", ...BEHIND }),
      rings([pitEdge(1.06)], HUE.crownEdge, 0.04, { key: "crownRim" }),
      soft([pitEdge(0.86)], HUE.pit, { key: "floor", ...BEHIND }),
      rings([pitEdge(0.86)], HUE.pitEdge, 0.035, { key: "floorRim" }),
    ]),
    ...part("edgeCells", [
      dots(
        edgeCells.map(([x, y, r]) => [x, y, r]),
        mix(HUE.crown, HUE.crownEdge, 0.25),
        { key: "all", ...BEHIND },
      ),
      ...lit("answering", felt, [
        dots(
          edgeCells.filter((c) => c[3]).map(([x, y, r]) => [x, y, r]),
          HUE.calcium,
          { key: "calcium", ...BEHIND },
        ),
      ]),
      strokes(rays, HUE.still, 0.05, { key: "stillCilia" }),
    ]),
    ...part("turning", [
      path(
        loops.flatMap((l) => shut(l)),
        {
          key: "rounds",
          fill: null,
          stroke: HUE.cilium,
          width: 0.014,
          opacity: 0.5,
        },
      ),
      lines(rods, 0.045, { key: "hairs", stroke: HUE.cilium }),
      dots(
        TURNING.map(([x, y]) => [x, y, 0.045]),
        HUE.cilium,
        { key: "feet", ...BEHIND },
      ),
    ]),
    ...part(
      "flow",
      [
        ...specksAt(Math.max(0, t - 0.4) * 1.4 + b.turns * 0.35).map(
          ([x, y, r, k], i) =>
            dots([[x, y, r]], HUE.flow, {
              key: `speck${i}`,
              opacity: k,
              ...BEHIND,
            }),
        ),
        ...[0.79, -0.33, -1.52].map((y, i) =>
          arrow(
            `arrow${i}`,
            [
              [PIT.x - (i === 2 ? 0.7 : 1), PIT.y + y],
              [PIT.x + (i === 2 ? 0.7 : 1), PIT.y + y],
            ],
            HUE.flow,
            0.085,
          ),
        ),
      ],
      going,
    ),
    ...small("theirRight", ["their right"], [-3.4, -2.75]),
    ...small("theirLeft", ["their left"], [2.3, -2.75], "right"),
    ...lit(`says${n}`, 1, [
      ...small("t", PIT_SAID[n]!, [3.3, 2.6]),
      ...small(
        "people",
        [
          "Seen in mice. In people it is",
          "inferred, above all from those",
          "whose cilia don't turn. It must",
          "come before the heart's tube",
          "bends, about 4 weeks after",
          "fertilization.",
        ],
        [3.3, -0.58],
      ),
      ...small(
        "flat",
        ["The embryo is drawn flat, from", "the belly's side."],
        [3.3, -2.95],
      ),
    ]),
  ];
};

// ----- The heart's tube -------------------------------------------------------------------------------------------

/** The middle of the tube, from where blood enters it to where it leaves, at each step. */
const TUBE: readonly (readonly Vec[])[] = [
  Array.from({ length: 8 }, (_, i): Vec => [0, lerp(-1.7, 1.7, i / 7)]),
  [
    [0, -1.7],
    [0.14, -1.22],
    [0.1, -0.72],
    [-0.32, -0.32],
    [-0.86, 0.06],
    [-1.0, 0.66],
    [-0.6, 1.26],
    [0, 1.7],
  ],
  [
    [0, -1.7],
    [0.2, -0.72],
    [0.74, 0.22],
    [1.2, -0.7],
    [0.3, -1.7],
    [-0.82, -1.28],
    [-0.78, 0.1],
    [0, 1.7],
  ],
];
const GIRTH: readonly (readonly number[])[] = [
  [0.3, 0.32, 0.33, 0.34, 0.34, 0.34, 0.3, 0.24],
  [0.3, 0.36, 0.36, 0.4, 0.43, 0.4, 0.32, 0.24],
  [0.3, 0.38, 0.4, 0.42, 0.46, 0.5, 0.36, 0.25],
];
const PIECES = [
  ["atria", 0, 2.55, HUE.atria, HUE.atriaEdge],
  ["left", 2.45, 4.1, HUE.leftHalf, HUE.leftEdge],
  ["right", 4.0, 5.75, HUE.rightHalf, HUE.rightEdge],
  ["out", 5.65, 7, HUE.out, HUE.outEdge],
] as const;
const TUBE_AT = { x: -3.9, y: -0.1, k: 1.3 } as const;
const STEPS = 10;
export function tubeAt(t: number): { mid: Vec[]; girth: number[] } {
  const i = Math.min(1, Math.floor(Math.min(t, 2)));
  const f = eased(Math.min(t, 2) - i, 0, 1);
  const pts = TUBE[i]!.map((p, j): Vec => [
    lerp(p[0], TUBE[i + 1]![j]![0], f),
    lerp(p[1], TUBE[i + 1]![j]![1], f),
  ]);
  const girths = GIRTH[i]!.map((g, j) => lerp(g, GIRTH[i + 1]![j]!, f));
  const mid = [...through(pts, STEPS), pts.at(-1)!];
  return {
    mid: mid.map(([x, y]) => [
      TUBE_AT.x + x * TUBE_AT.k,
      TUBE_AT.y + y * TUBE_AT.k,
    ]),
    girth: mid.map((_, j) => {
      const u = j / STEPS;
      const k = Math.min(6, Math.floor(u));
      return lerp(girths[k]!, girths[k + 1]!, u - k) * TUBE_AT.k;
    }),
  };
}
/** A line with its bends evened out, its ends where they were. */
const even = (line: readonly Vec[]): Vec[] => {
  let now = [...line];
  for (let n = 0; n < 4; n++) {
    now = now.map((p, i): Vec => {
      const [a, b] = [now[i - 1], now[i + 1]];
      return a === undefined || b === undefined
        ? p
        : [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4];
    });
  }
  return now;
};
/** The outline of a stretch of the tube, rounded at both ends. */
const stretchOf = (
  { mid, girth }: { mid: readonly Vec[]; girth: readonly number[] },
  from: number,
  to: number,
): Vec[] => {
  const [a, b] = [Math.round(from * STEPS), Math.round(to * STEPS)];
  const dir = (i: number): Vec => {
    const p = mid[Math.max(0, i - 1)]!;
    const q = mid[Math.min(mid.length - 1, i + 1)]!;
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [(q[0] - p[0]) / d, (q[1] - p[1]) / d];
  };
  // Where the tube bends sharply its inner side would fold over itself: what
  // lies nearer the middle than the tube is thick is left out.
  // What is left there is evened out, so that no corner stands in its place.
  const row = (s: 1 | -1): Vec[] => {
    const all = Array.from({ length: Math.floor((b - a) / 2) + 1 }, (_, j) => {
      const i = Math.min(b, a + j * 2);
      const [u, v] = dir(i);
      const [x, y] = mid[i]!;
      const at: Vec = [x - v * girth[i]! * s, y + u * girth[i]! * s];
      const folds = mid
        .slice(a, b + 1)
        .some(
          (m, k) =>
            Math.hypot(m[0] - at[0], m[1] - at[1]) < girth[a + k]! * 0.94,
        );
      return folds && i > a && i < b ? [] : [at];
    });
    return all.some((at) => at.length === 0) ? even(all.flat()) : all.flat();
  };
  const cap = (i: number, way: 1 | -1): Vec => {
    const [u, v] = dir(i);
    const [x, y] = mid[i]!;
    return [x + u * girth[i]! * 0.45 * way, y + v * girth[i]! * 0.45 * way];
  };
  return [...row(1), cap(b, 1), ...row(-1).toReversed(), cap(a, -1)];
};
/** A grown heart from the front, in its own figure's frame, about where its middle is. */
const GROWN = {
  leftAtrium: [
    [126, 204],
    [114, 238],
    [116, 265],
    [137, 298],
    [175, 380],
    [192, 389],
    [215, 382],
    [246, 356],
    [244, 332],
    [213, 275],
    [168, 221],
    [145, 204],
  ],
  rightAtrium: [
    [-285, 166],
    [-309, 205],
    [-343, 368],
    [-348, 464],
    [-338, 565],
    [-310, 672],
    [-280, 716],
    [-235, 732],
    [-190, 722],
    [-168, 690],
    [-190, 640],
    [-200, 585],
    [-130, 433],
    [-96, 372],
    [-70, 325],
    [-70, 285],
    [-85, 250],
    [-112, 232],
    [-150, 205],
    [-180, 168],
    [-230, 150],
  ],
  ventricles: [
    [-65, 238],
    [-81, 255],
    [-77, 301],
    [-108, 357],
    [-150, 425],
    [-199, 504],
    [-240, 570],
    [-258, 612],
    [-238, 655],
    [-199, 684],
    [-80, 736],
    [11, 758],
    [95, 773],
    [197, 769],
    [248, 757],
    [290, 720],
    [322, 650],
    [330, 560],
    [312, 480],
    [270, 405],
    [205, 330],
    [140, 295],
    [103, 267],
    [-38, 239],
  ],
  aorta: [
    [-132, 25],
    [-152, 45],
    [-167, 89],
    [-169, 154],
    [-163, 207],
    [-153, 230],
    [-111, 236],
    [-90, 253],
    [-60, 228],
    [-43, 185],
    [-39, 147],
    [-31, 121],
    [-14, 79],
    [-20, 40],
    [-60, 20],
    [-100, 18],
  ],
  lungArtery: [
    [18, 78],
    [-12, 96],
    [-32, 123],
    [-39, 163],
    [-54, 220],
    [-52, 232],
    [-28, 241],
    [104, 264],
    [111, 255],
    [118, 216],
    [128, 190],
    [150, 160],
    [140, 125],
    [100, 92],
    [60, 76],
  ],
} as const satisfies Readonly<Record<string, readonly Vec[]>>;
/** The furrow between the two ventricles, where an artery runs. */
const FURROW: readonly Vec[] = [
  [158, 303],
  [182, 390],
  [198, 474],
  [200, 560],
  [205, 650],
  [226, 764],
];
const GROWN_AT: Stand = { at: [-3.95, 1.95], k: 0.0054 };
const TUBE_SAID = [
  [
    "The heart begins as a tube in the middle, about",
    "26 days after fertilization. Blood comes in",
    "below and goes out above.",
  ],
  [
    "From about day 28 it beats, and it grows faster",
    "than the room between its two ends. So it has",
    "to bend, and as a rule it bends to the right.",
  ],
  [
    "By about day 30 it is a loop. What will be the",
    "right ventricle lies to the right, and what will",
    "be the left one to the left. What Nodal did on",
    "one side, in mice, tips which way it goes.",
  ],
  ["In a grown heart they still lie so, and its point", "is to the left."],
] as const;
const tube = ({ step: t }: SideBuild): Element[] => {
  const n = saidAt(t);
  const now = tubeAt(t);
  const gone = clamp(1 - (t - 2) * 2);
  const grown = clamp((t - 2.35) * 2);
  const [tx, ty] = [TUBE_AT.x, TUBE_AT.y];
  const at = (i: number): Vec => now.mid[Math.round(i * STEPS)]!;
  const wide = (i: number): number => now.girth[Math.round(i * STEPS)]!;
  const looped = clamp((t - 1.5) * 3);
  const straight = 1 - clamp((t - 0.1) * 3);
  return [
    ...titles(
      "The heart's tube bends to one side",
      [
        "About day 26: a straight tube",
        "About day 28: it bends to their right",
        "About day 30: a loop, its parts in their places",
        "Grown: the point is to the left",
      ][n]!,
    ),
    card("ground", -7.45, -3.35, -0.35, 2.9),
    ...part("midline", [
      lines(
        [
          [
            [tx, -3.2],
            [tx, 2.75],
          ],
        ],
        0.022,
        {
          key: "line",
          stroke: HUE.middle,
          dash: [0.1, 0.09],
        },
      ),
    ]),
    ...part(
      "tube",
      PIECES.flatMap(([key, a, b, fill, edge]) => {
        const line = stretchOf(now, a, b);
        return [
          soft([line], fill, { key, ...BEHIND }),
          rings([line], edge, 0.045, { key: `${key}Rim` }),
        ];
      }),
      gone,
    ),
    ...part(
      "bloodWay",
      [
        arrow(
          "in",
          [
            [tx, ty - 3.0],
            [tx, ty - 2.6],
          ],
          HUE.middle,
          0.05,
        ),
        arrow(
          "out",
          [
            [tx, ty + 2.42],
            [tx, ty + 2.78],
          ],
          HUE.middle,
          0.05,
        ),
      ],
      Math.min(gone, 1 - clamp((t - 1) * 3)),
    ),
    ...part(
      "grownHeart",
      (
        [
          ["aorta", GROWN.aorta, HUE.out, HUE.outEdge],
          ["leftAtrium", GROWN.leftAtrium, HUE.atria, HUE.atriaEdge],
          ["rightAtrium", GROWN.rightAtrium, HUE.atria, HUE.atriaEdge],
          ["ventricles", GROWN.ventricles, HUE.rightHalf, HUE.rightEdge],
          ["lungArtery", GROWN.lungArtery, HUE.out, HUE.outEdge],
        ] as const
      ).flatMap(([key, line, fill, edge]) => [
        soft([put(GROWN_AT, line)], fill, { key, ...BEHIND }),
        ...(key === "ventricles"
          ? [
              soft(
                [
                  put(GROWN_AT, [
                    ...FURROW,
                    [248, 757],
                    [290, 720],
                    [322, 650],
                    [330, 560],
                    [312, 480],
                    [270, 405],
                    [205, 330],
                  ]),
                ],
                HUE.leftHalf,
                { key: "leftPart", ...BEHIND },
              ),
              strokes([put(GROWN_AT, FURROW)], HUE.leftEdge, 0.035, {
                key: "furrow",
              }),
            ]
          : []),
        rings([put(GROWN_AT, line)], edge, 0.045, { key: `${key}Rim` }),
      ]),
      grown,
    ),
    ...sides(-7.25, -0.55, 2.55),
    ...lit("tubeNames", straight, [
      ...on("outName", ["way out"], [tx + 0.6, at(6.4)[1] - 0.05], "left"),
      ...on(
        "rightName",
        ["right ventricle"],
        [tx + 0.6, at(4.9)[1] - 0.05],
        "left",
      ),
      ...on(
        "leftName",
        ["left ventricle"],
        [tx + 0.6, at(3.3)[1] - 0.05],
        "left",
      ),
      ...on("atriaName", ["atria"], [tx + 0.6, at(1.3)[1] - 0.05], "left"),
    ]),
    ...lit("loopNames", Math.min(looped, 1 - clamp((t - 2) * 4)), [
      ...on(
        "rightName",
        ["right", "ventricle"],
        [at(5)[0] - wide(5) - 0.2, at(5)[1] + 0.1],
        "right",
      ),
      ...on(
        "leftName",
        ["left", "ventricle"],
        [at(3)[0] + wide(3) + 0.15, at(3)[1] - 0.1],
        "left",
      ),
      ...on(
        "atriaName",
        ["atria"],
        [at(2)[0] + wide(2) + 0.3, at(2)[1] + 0.25],
        "left",
      ),
      ...on("outName", ["way out"], [tx - 0.82, at(6.7)[1] + 0.12], "right"),
    ]),
    ...lit("grownNames", clamp((t - 2.5) * 2.4), [
      ...on("atriaName", ["right", "atrium"], [-6.05, 0.1], "right"),
      ...on("rightName", ["right", "ventricle"], [-4.2, -0.95]),
      ...on("leftName", ["left", "ventricle"], [-1.98, -0.75], "left"),
      ...on("pointName", ["its point"], [-2.45, -2.6], "left"),
    ]),
    ...told(t, TUBE_SAID, [0.0, 2.6]),
    ...small(
      "small",
      [
        "Seen in mice: without Nodal the tube still starts",
        "to bend to a side, but which side is then a",
        "matter of chance.",
      ],
      [0.0, -2.62],
    ),
  ];
};

// ----- When the cilia don't turn ----------------------------------------------------------------------------------

/** How the organs came to lie, of 100: the usual order, the mirrored one, and mixed. */
export const ORDERS = {
  people: [46, 48, 6],
  mice: [70, 15, 15],
} as const;
/** Born with a heart defect, of 100 with each order: from and to. */
export const DEFECTS = [
  { from: 0.6, to: 0.6, says: "0.6%" },
  { from: 3, to: 9, says: "3 to 9%" },
  { from: 80, to: 80, says: "almost 80%" },
] as const;
const COL = [-1.1, 2.35, 5.8] as const;
const FULL = 2.7;
const ROW = [-0.55, -1.6, -2.65] as const;
const BY = {
  usual: [false, false],
  mirrored: [true, true],
  mixed: [false, true],
} as const;
const CHANCE_SAID = [
  [
    "Nearly everyone has the usual order.",
    "About 1 in 10,000 has all of it",
    "mirrored, called situs inversus.",
    "Mixed orders are rare too, and of",
    "many kinds. One is drawn.",
  ],
  [
    "In primary ciliary dyskinesia, cilia",
    "through the body don't beat as they",
    "should. Which side the heart is on",
    "is then close to pure chance.",
  ],
  [
    "In mice with no cilia in the pit, the",
    "heart's side is a matter of chance.",
    "But in one kind with no flow, most",
    "came out usual all the same. So the",
    "flow may only tip a choice that the",
    "embryo makes in another way.",
  ],
  [
    "Many people with everything",
    "mirrored are well, and some never",
    "know. A mixed order often comes",
    "with a heart defect from birth.",
  ],
] as const;
const chance = ({ step: t }: SideBuild): Element[] => {
  const n = saidAt(t);
  const column = (i: number, key: keyof typeof BY, name: string): Element[] => {
    const s: Stand = { at: [COL[i]!, 2.28], k: 0.00098 };
    const [chest, belly] = BY[key];
    return part(key, [
      ...skin(s, 1),
      ...organ(s, "lungs", chest),
      ...organ(s, "little", belly),
      ...organ(s, "large", belly),
      ...organ(s, "spleen", belly),
      ...organ(s, "stomach", belly),
      ...organ(s, "liver", belly),
      ...organ(s, "heart", chest),
      ...on(`${key}Name`, [name], [COL[i]!, 3.0]),
    ]);
  };
  const row = (
    key: string,
    y: number,
    k: number,
    label: readonly string[],
    fill: string,
    pale: string,
    all: readonly { from: number; to: number; says: string }[],
  ): Element[] =>
    part(
      key,
      [
        ...small("label", label, [-7.45, y + 0.14]),
        path(
          COL.flatMap((c) =>
            shut(box(c - FULL / 2, y - 0.3, c + FULL / 2, y - 0.06)),
          ),
          { key: "track", fill: HUE.track, stroke: null, ...BEHIND },
        ),
        path(
          COL.flatMap((c, i) =>
            shut(
              box(
                c - FULL / 2,
                y - 0.3,
                c - FULL / 2 + (FULL * all[i]!.to) / 100,
                y - 0.06,
              ),
            ),
          ),
          { key: "upTo", fill: pale, stroke: null, ...BEHIND },
        ),
        path(
          COL.flatMap((c, i) =>
            shut(
              box(
                c - FULL / 2,
                y - 0.3,
                c - FULL / 2 + (FULL * all[i]!.from) / 100,
                y - 0.06,
              ),
            ),
          ),
          { key: "bars", fill, stroke: null, ...BEHIND },
        ),
        ...COL.map((c, i) =>
          word(
            `says${i}`,
            all[i]!.says,
            [c - FULL / 2, y + 0.16],
            0.27,
            "left",
            HUE.said,
          ),
        ),
      ],
      k,
    );
  const of = (all: readonly number[]) =>
    all.map((v) => ({ from: v, to: v, says: `${v}%` }));
  return [
    ...titles(
      "When the cilia don't turn",
      [
        "Three ways the organs can lie",
        "Close to the toss of a coin",
        "But not in every mouse",
        "How people with each fare",
      ][n]!,
    ),
    ...COL.map((c, i) => card(`ground${i}`, c - 1.55, -0.02, c + 1.55, 3.3)),
    ...column(0, "usual", "usual order"),
    ...column(1, "mirrored", "all mirrored"),
    ...column(2, "mixed", "a mixed order"),
    ...lit(`says${n}`, 1, small("t", CHANCE_SAID[n]!, [-7.45, 2.6])),
    ...row(
      "pcd",
      ROW[0],
      comes(t, 1),
      ["337 people with primary", "ciliary dyskinesia"],
      HUE.bar,
      HUE.bar,
      of(ORDERS.people),
    ),
    ...row(
      "mice",
      ROW[1],
      comes(t, 2),
      ["Mice with no flow in the", "pit (Ccdc40), at birth"],
      HUE.bar,
      HUE.bar,
      of(ORDERS.mice),
    ),
    ...row(
      "fares",
      ROW[2],
      comes(t, 3),
      ["Of people with each order,", "born with a heart defect"],
      HUE.heart,
      mix(HUE.heart, "#ffffff", 0.55),
      DEFECTS,
    ),
  ];
};

// ----- Other animals ----------------------------------------------------------------------------------------------

const OTHERS_AT = [-3.85, 3.85] as const;
/** Cells around a chick's node: where each starts, before they move. */
export const MOVERS: readonly Vec[] = Array.from(
  { length: 63 },
  (_, i): Vec => {
    const row = Math.floor(i / 9);
    return [
      -1.95 + (i % 9) * 0.4 + (row % 2) * 0.2 + (hashed(i, 2) - 0.5) * 0.08,
      -0.72 + row * 0.33 + (hashed(i, 4) - 0.5) * 0.08,
    ];
  },
).filter(([x, y]) => x < 1.5 && (y > 0.6 || x < -1.12 || x > 0.72));
/** How far to the left they have moved. */
export const moverAt = ([x, y]: Vec, t: number): Vec => [
  x + 0.44 * eased(t, 1, 2),
  y,
];
const others = (b: SideBuild): Element[] => {
  const { step: t } = b;
  const n = saidAt(t);
  const [mx, cx] = OTHERS_AT;
  const spin = turned(b);
  const Y = 0.55;
  const bits = Array.from({ length: 15 }, (_, i): Vec => [
    mx - 1.1 + (i % 5) * 0.55,
    Y - 0.5 + Math.floor(i / 5) * 0.5,
  ]);
  const oval = (x: number, y: number, rx: number, ry: number): Vec[] =>
    Array.from({ length: 24 }, (_, i): Vec => [
      x + rx * libm.cos((i * TAU) / 24),
      y + ry * libm.sin((i * TAU) / 24),
    ]);
  const second = comes(t, 1);
  const third = comes(t, 2);
  const band = (x: number): Vec[] =>
    [-1, 1].flatMap((d) =>
      [
        [0.02, 1.2],
        [-0.13, 1.1],
        [-0.17, 0.9],
        [-0.16, 0],
        [-0.17, -0.9],
        [-0.13, -1.1],
      ].map(([u, v]): Vec => [x + d * u!, 0.5 + d * v!]),
    );
  /** Nodal, along the embryo's left beside the node, as in "pit". */
  const onLeft = (x: number): Element[] =>
    lit("nodal", third, [
      soft([band(x + 2.45)], HUE.nodal, {
        key: "stripe",
        ...BEHIND,
      }),
      ...on("nodalName", ["Nodal"], [x + 2.72, 0.45], "left"),
    ]);
  return [
    ...titles(
      "Not every animal uses a flow",
      [
        "In mice and some others, the fluid moves",
        "In chicks, the cells move",
        "After that they agree: Nodal is on the left",
      ][n]!,
    ),
    card("ground", -7.45, -1.35, -0.25, 2.9),
    ...part("byFlow", [
      soft([oval(mx, Y, 1.75, 1.15)], HUE.pit, { key: "floor", ...BEHIND }),
      rings([oval(mx, Y, 1.75, 1.15)], HUE.pitEdge, 0.05, { key: "floorRim" }),
      path(
        bits.flatMap(([x, y]) =>
          shut(
            Array.from({ length: 14 }, (_, i): Vec => {
              const p = tipAt(i / 14);
              return [x + p.left * 0.3, y - p.tail * 0.3];
            }),
          ),
        ),
        {
          key: "rounds",
          fill: null,
          stroke: HUE.cilium,
          width: 0.014,
          opacity: 0.5,
        },
      ),
      lines(
        bits.map(([x, y], i): Vec[] => {
          const p = tipAt(hashed(i, 9) + spin);
          return [
            [x, y],
            [x + p.left * 0.3, y - p.tail * 0.3],
          ];
        }),
        0.045,
        { key: "hairs", stroke: HUE.cilium },
      ),
      arrow(
        "way",
        [
          [mx - 1.0, Y + 0.17],
          [mx + 1.0, Y + 0.17],
        ],
        HUE.flow,
        0.085,
      ),
      ...on("name", ["a mouse's node"], [mx, 2.55]),
      ...onLeft(mx),
    ]),
    ...sides(-7.25, -0.45, -1.1),
    ...small(
      "with",
      [
        "Cilia turn, and fluid flows to the left. Seen in mice,",
        "rabbits, frogs, zebrafish and medaka fish.",
      ],
      [-7.45, -1.72],
    ),
    ...lit("chick", second, [
      card("ground2", 0.25, -1.35, 7.45, 2.9),
      ...part("byCells", [
        strokes(
          [
            [
              [cx, 0.1],
              [cx, -0.75],
            ],
          ],
          HUE.embryoEdge,
          0.16,
          { key: "streak" },
        ),
        soft([oval(cx, 0.22, 0.46, 0.36)], HUE.embryo, {
          key: "knot",
          ...BEHIND,
        }),
        rings([oval(cx, 0.22, 0.46, 0.36)], HUE.embryoEdge, 0.05, {
          key: "knotRim",
        }),
        dots(
          MOVERS.map((p): [number, number, number] => {
            const [x, y] = moverAt(p, t);
            return [cx + x, 0.22 + y, 0.12];
          }),
          HUE.mover,
          { key: "cells", ...BEHIND },
        ),
        arrow(
          "way",
          [
            [cx - 1.0, 2.12],
            [cx + 1.0, 2.12],
          ],
          HUE.moverWay,
          0.085,
        ),
        ...on("name", ["a chick's node"], [cx, 2.55]),
        ...onLeft(cx),
      ]),
      ...sides(0.45, 7.25, -1.1).map((e) => ({ ...e, key: `${e.key}2` })),
      ...small(
        "without",
        [
          "No such flow is known in chicks. Cells move to the left",
          "around the node instead. A pig's node seems to have no",
          "room for one, and some reptiles have no cilia that turn",
          "there. What sets the side in them isn't known.",
        ],
        [0.25, -1.72],
      ),
    ]),
    ...lit(
      "agree",
      third,
      small(
        "agree",
        [
          "In every animal with a backbone looked at so",
          "far, Nodal then marks the left side.",
        ],
        [-7.45, -2.85],
      ),
    ),
  ];
};

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<SideView, (b: SideBuild) => readonly Element[]>> = {
  body,
  pit,
  cilium,
  tube,
  chance,
  others,
};
const SILHOUETTE: Readonly<Record<SideView, readonly string[]>> = {
  body: ["person"],
  pit: ["embryo", "pit"],
  cilium: ["cellFace"],
  tube: ["tube", "grownHeart"],
  chance: ["usual", "mirrored", "mixed"],
  others: ["byFlow"],
};
const INKED = [
  "heart",
  "liver",
  "stomach",
  "spleen",
  "floor",
  "disc",
  "bars",
  "cells",
  "skin",
  "face",
  "atria",
  "left",
  "right",
  "out",
  "ventricles",
] as const;
export const drawLeftRight = (b: SideBuild): Element[] => [
  group(
    { key: "sides", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const SIDE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function sideAnchors(b: SideBuild): Record<string, Vec> {
  const { step: t } = b;
  switch (b.shows) {
    case "body":
      return {
        person: inBody(0, -300),
        ...(t > 0.3
          ? { heart: inBody(120, 700), lungs: inBody(-250, 520) }
          : {}),
        ...(t > 1.3
          ? {
              liver: inBody(-250, 1000),
              stomach: inBody(200, 1200),
              spleen: inBody(385, 1190),
            }
          : {}),
        ...(t > 2.3
          ? { largeGut: inBody(-340, 1700), smallGut: inBody(40, 1850) }
          : {}),
      };
    case "pit":
      return {
        embryo: [EMBRYO.x, EMBRYO.y + 1.2],
        place: NODE,
        pit: [PIT.x, PIT.y + PIT.ry * 0.95],
        turning: [TURNING[0]![0], TURNING[0]![1]],
        edgeCells: [PIT.x + PIT.rx, PIT.y],
        ...(t > 0.3 ? { flow: [PIT.x + 1, PIT.y - 0.34] as Vec } : {}),
        ...(t > 2.3 ? { signal: [EMBRYO.x + 0.6, EMBRYO.y + 0.6] as Vec } : {}),
      };
    case "cilium": {
      const deg = LEAN * eased(t, 0.1, 0.9);
      const p = tipAt(turned(b) + REST, deg);
      return {
        cilium: inCell(p.left, p.high),
        cellFace: [-5.6, -2.4],
        strokeLeft: [CELL.x, inCell(0, tipAt(0.25, deg).high)[1] + 0.32],
        strokeBack: [
          CELL.x + ASIDE,
          inCell(0, tipAt(0.75, deg).high)[1] - 0.32,
        ],
        leaning: [2.7, 0.72],
        carried: [1.75, -0.8],
        ...(t > 1.3 ? { held: [-6.6, CELL.y + 0.3] as Vec } : {}),
      };
    }
    case "tube":
      return t < 2.5
        ? { tube: tubeAt(t).mid[Math.round(4.8 * STEPS)]! }
        : { grownHeart: put(GROWN_AT, [[40, 600]])[0]! };
    case "chance":
      return {
        usual: [COL[0], 1.6],
        mirrored: [COL[1], 1.6],
        mixed: [COL[2], 1.6],
        ...(t > 0.3 ? { pcd: [COL[0] - 1.2, ROW[0] - 0.18] as Vec } : {}),
        ...(t > 1.3 ? { mice: [COL[0] - 1.2, ROW[1] - 0.18] as Vec } : {}),
        ...(t > 2.3 ? { fares: [COL[2], ROW[2] - 0.18] as Vec } : {}),
      };
    default:
      return {
        byFlow: [OTHERS_AT[0], 0.55],
        ...(t > 0.3 ? { byCells: [OTHERS_AT[1], 0.22] as Vec } : {}),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  person: `${IN("body")}, the default`,
  heart: `${IN("body")}, the default, from step 1`,
  lungs: `${IN("body")}, the default, from step 1`,
  liver: `${IN("body")}, the default, from step 2`,
  stomach: `${IN("body")}, the default, from step 2`,
  spleen: `${IN("body")}, the default, from step 2`,
  largeGut: `${IN("body")}, the default, at step 3`,
  smallGut: `${IN("body")}, the default, at step 3`,
  embryo: IN("pit"),
  place: IN("pit"),
  pit: IN("pit"),
  turning: IN("pit"),
  edgeCells: IN("pit"),
  flow: `${IN("pit")} from step 1`,
  signal: `${IN("pit")} at step 3`,
  cilium: IN("cilium"),
  cellFace: IN("cilium"),
  strokeLeft: IN("cilium"),
  strokeBack: IN("cilium"),
  leaning: IN("cilium"),
  carried: IN("cilium"),
  held: `${IN("cilium")} at step 2`,
  tube: `${IN("tube")} up to step 2`,
  grownHeart: `${IN("tube")} at step 3`,
  usual: IN("chance"),
  mirrored: IN("chance"),
  mixed: IN("chance"),
  pcd: `${IN("chance")} from step 1`,
  mice: `${IN("chance")} from step 2`,
  fares: `${IN("chance")} at step 3`,
  byFlow: IN("others"),
  byCells: `${IN("others")} from step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "body" where the organs lie; "pit" the node of an early embryo, its cilia and its flow; "cilium" why a leaning cilium pushes one way; "tube" the heart's tube as it bends; "chance" what happens when cilia don't turn; "others" animals with no such flow. */
  shows: z.enum(SIDE_VIEWS).default("body"),
  /** "body": 0 the outside, 1 heart and lungs, 2 liver, stomach and spleen, 3 the gut. "pit": 0 the pit, 1 it flows, 2 the left edge answers, 3 Nodal on the left. "cilium": 0 upright, 1 leaning, 2 why the low stroke does less. "tube": 0 straight, 1 bending, 2 a loop, 3 grown. "chance": 0 the three orders, 1 people whose cilia don't turn, 2 mice, 3 heart defects. "others": 0 a flow, 1 a chick, 2 what they share. The last unless given. */
  step: z.number().optional(),
  /** Turns the cilia make, over and above two for each step: tween it to keep them turning. */
  turns: z.number().min(0).max(1000).default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SideBuild {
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
    turns: p.turns,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const LeftRight = component({
  describe:
    "Why the heart is on the left: where the organs lie, how an embryo's cilia push fluid to the left, why leaning makes them do so, the heart's tube as it bends, and what comes when cilia don't turn.",
  props,
  presets: "asset",
  render: (p: Props) => drawLeftRight(buildOf(p)),
  anchors: (p: Props) => sideAnchors(buildOf(p)),
  bounds: () => SIDE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawLeftRight(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
