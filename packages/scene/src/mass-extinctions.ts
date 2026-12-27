/**
 * The five great extinctions: what did each, in a round picture ringed
 * by the share of species lost, over the count of kinds of sea animals
 * from the Cambrian to today, which falls at each and climbs back, over
 * the strip of Earth's whole time (notebooks/assets.md, "the history of
 * life"). "course" counts them: 1 to 5 just after each, 6 today.
 */

import { lined, part, unnamed } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  lighter,
  mid,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { AXIS, INK, box, lines, wholeTime, word } from "./deep-time.ts";
import type { Strip } from "./deep-time.ts";
import { dinosaurBuild, drawDinosaur } from "./dinosaur.ts";
import { silhouetteOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import * as A from "./fossil-animals.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, window } from "./kit.ts";
import * as P from "./path.ts";
import { hashed, oval } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/**
 * How many genera of sea animals cross each boundary between the stages
 * of geologic time, as [millions of years ago, genera]: those whose first
 * and last fossils lie on either side of it, counted by the Paleobiology
 * Database (paleobiodb.org, December 2026). The last 14 million years
 * are left out: the seas of so short a time ago left few rocks on land
 * to look in, so a count of their fossils falls with no extinction, and
 * the curve is held at its last count instead.
 */
export const GENERA: readonly (readonly [number, number])[] = [
  [538.8, 0],
  [529, 104],
  [521, 189],
  [514.5, 482],
  [506.5, 341],
  [504.5, 295],
  [500.5, 284],
  [497, 209],
  [494.2, 225],
  [491, 302],
  [486.85, 291],
  [477.1, 719],
  [471.3, 894],
  [469.4, 961],
  [458.2, 1305],
  [452.8, 1535],
  [445.2, 1131],
  [443.1, 985],
  [440.5, 1083],
  [438.6, 1171],
  [432.9, 1243],
  [430.6, 1317],
  [426.7, 1325],
  [425, 1338],
  [419.62, 1174],
  [413.02, 1370],
  [410.62, 1521],
  [393.47, 1481],
  [387.95, 1395],
  [382.31, 1144],
  [372.15, 956],
  [358.86, 862],
  [346.7, 1047],
  [330.3, 1144],
  [323.4, 1079],
  [315.2, 1222],
  [307, 1248],
  [303.7, 1253],
  [298.9, 1301],
  [293.52, 1448],
  [290.1, 1558],
  [283.3, 1641],
  [274.4, 1722],
  [266.9, 1619],
  [264.28, 1594],
  [259.86, 1378],
  [254.14, 1150],
  [251.9, 641],
  [250.8, 694],
  [247, 734],
  [241.46, 1071],
  [237, 1111],
  [227.3, 1158],
  [205.7, 991],
  [201.4, 803],
  [199.5, 917],
  [192.9, 1017],
  [184.2, 1025],
  [174.7, 1044],
  [170.9, 1073],
  [168.2, 1173],
  [165.3, 1304],
  [161.5, 1358],
  [154.8, 1454],
  [149.2, 1487],
  [143.1, 1394],
  [137.05, 1400],
  [132.6, 1422],
  [125.77, 1435],
  [121.4, 1479],
  [113.2, 1639],
  [100.5, 1772],
  [93.9, 1854],
  [89.8, 1893],
  [85.7, 1914],
  [83.6, 1974],
  [72.2, 2012],
  [66, 1616],
  [61.66, 1869],
  [59.24, 1940],
  [56, 2012],
  [48.07, 2447],
  [41.03, 2732],
  [37.71, 2796],
  [33.9, 2754],
  [27.3, 2876],
  [23.04, 2982],
  [20.45, 3080],
  [15.98, 3303],
  [13.82, 3324],
  [0, 3324],
];

/** The count at a date, straight between the boundaries. */
export function generaAt(ma: number): number {
  const i = Math.max(
    0,
    Math.min(
      GENERA.length - 2,
      GENERA.findLastIndex(([d]) => d >= ma),
    ),
  );
  const [a, b] = [GENERA[i]!, GENERA[i + 1]!];
  return lerp(a[1], b[1], clamp((a[0] - ma) / (a[0] - b[0])));
}

/**
 * The five, each from the last boundary before its losses to the one
 * after them, in millions of years ago, and the share of species lost,
 * in percent: sea species in the first and the third, all species in
 * the others, and the least said of the two that are said as a range or
 * "at least" (Extinction event; Stanley 2016 for the third).
 */
export const FIVE = [
  { key: "lateOrdovician", from: 452.8, to: 443.1, lost: 71, dated: "443" },
  {
    key: "lateDevonian",
    from: 382.31,
    to: 358.86,
    lost: 70,
    dated: "372\u2013359",
  },
  { key: "endPermian", from: 254.14, to: 251.9, lost: 81, dated: "252" },
  { key: "endTriassic", from: 205.7, to: 201.4, lost: 70, dated: "201" },
  { key: "endCretaceous", from: 72.2, to: 66, lost: 75, dated: "66" },
] as const;

export const LAST = FIVE.length + 1;
const START = 453;
/** How far through a count the climb goes, before the next extinction starts. */
const CLIMB = 0.62;

/** The date at a count, in millions of years ago. */
export function dateAt(course: number): number {
  const i = Math.min(LAST - 1, Math.floor(course));
  const u = course - i;
  const since = i === 0 ? START : FIVE[i - 1]!.to;
  const next = FIVE[i];
  if (next === undefined) {
    return lerp(since, 0, u);
  }
  return u < CLIMB
    ? lerp(since, next.from, u / CLIMB)
    : lerp(next.from, next.to, (u - CLIMB) / (1 - CLIMB));
}
/** How far through an extinction a count is, 0 to 1. */
export const through1 = (i: number, course: number): number =>
  clamp((course - i - CLIMB) / (1 - CLIMB));

// ----- The five pictures ----------------------------------------------------------------------------

const W = 6.4;
const TOP = 4.35;
const R = 1.06;
/** The ring round each picture: its middle, and its width. */
const RING = R + 0.08;
const CENTERS: readonly Vec[] = [-5.1, -2.55, 0, 2.55, 5.1].map((x) => [
  x,
  TOP - 0.02 - R - 0.18,
]);
const disc = (fill: string, low = fill): Element =>
  path(P.circle(0, 0, R), {
    key: "ground",
    fill: {
      gradient: "linear",
      from: [0, R],
      to: [0, -R],
      stops: [fill, low],
    },
    stroke: null,
  });

/** Ice over the land, down to a sea drawn low, with bergs off it. */
function ice(): Element[] {
  const sheet: Vec[] = [
    [-1.2, 0.62],
    [-0.7, 0.6],
    [-0.2, 0.47],
    [0.1, 0.3],
    [0.16, 0.05],
    [0.1, -0.2],
    [-1.2, -0.2],
  ];
  return [
    disc("#a9c3d6", "#dbe6ec"),
    facets([box(-1.2, -1.2, 1.2, -0.38)], "#3f7f9e"),
    facets(
      [
        [
          [-1.2, -0.16],
          [0.16, -0.2],
          [0.42, -0.4],
          [0.6, -0.66],
          [0.42, -1.2],
          [-1.2, -1.2],
        ],
      ],
      "#8c7a66",
    ),
    facets(
      [
        [
          [-1.2, -0.3],
          [0.02, -0.34],
          [0.25, -0.52],
          [0.38, -0.74],
          [0.16, -1.2],
          [-1.2, -1.2],
        ],
      ],
      "#75644f",
    ),
    facets([sheet], "#f2f7fa"),
    facets(
      [
        [
          [0.1, 0.3],
          [0.16, 0.05],
          [0.1, -0.2],
          [-0.22, -0.2],
          [-0.16, 0.08],
          [-0.2, 0.3],
        ],
      ],
      "#a9d3e4",
    ),
    strokes(
      [
        [
          [-0.02, 0.24],
          [-0.02, -0.18],
        ],
        [
          [-0.95, 0.42],
          [-0.6, 0.38],
          [-0.3, 0.28],
        ],
        [
          [-1.05, 0.16],
          [-0.7, 0.14],
          [-0.35, 0.05],
        ],
      ],
      "#bcd5e2",
      0.03,
    ),
    ...([[0.7, -0.5, 0.25]] as const).flatMap(([x, y, k]) => [
      facets(
        [
          [
            [x - k, y + 0.05],
            [x - 0.55 * k, y + 1.1 * k],
            [x + 0.1 * k, y + 1.45 * k],
            [x + k, y + 0.05],
          ],
        ],
        "#eef5f9",
      ),
      facets(
        [
          [
            [x + 0.1 * k, y + 1.45 * k],
            [x + k, y + 0.05],
            [x + 0.2 * k, y + 0.05],
          ],
        ],
        "#a9d3e4",
      ),
    ]),
    dots(
      Array.from({ length: 13 }, (_, i): [number, number, number] => [
        lerp(-0.85, 0.9, hashed(i, 3)),
        lerp(0.5, 0.95, hashed(i, 5)),
        0.025,
      ]),
      "#ffffff",
    ),
  ];
}

/** A sea gone foul: a green scum over dark water, the dead on black mud. */
function anoxia(): Element[] {
  const upturned = A.stand(
    "fish",
    A.armoredFish("#8c8f86"),
    [0.05, 0.02],
    1.0,
    { turn: 172 },
  );
  return [
    disc("#c9d3c4", "#c9d3c4"),
    path(P.rect(-1.2, -1.2, 2.4, 1.85), {
      fill: {
        gradient: "linear",
        from: [0, 0.65],
        to: [0, -0.8],
        stops: ["#5b8a5e", "#3b5a5e", "#37394f"],
      },
      stroke: null,
    }),
    soft(
      [
        [
          [-1.3, 0.72],
          [-0.8, 0.76],
          [-0.3, 0.71],
          [0.2, 0.77],
          [0.7, 0.72],
          [1.3, 0.76],
          [1.3, 0.56],
          [0.7, 0.5],
          [0.3, 0.57],
          [-0.2, 0.49],
          [-0.7, 0.57],
          [-1.3, 0.5],
        ],
      ],
      "#83b04e",
    ),
    ...unnamed([upturned]),
    soft(
      [
        [
          [-1.3, -0.5],
          [-0.6, -0.62],
          [0.1, -0.56],
          [0.7, -0.64],
          [1.3, -0.52],
          [1.3, -1.3],
          [-1.3, -1.3],
        ],
      ],
      "#3a3230",
    ),
    ...unnamed([
      A.stand("coral", A.hornCoral("#a39c90").slice(1), [-0.52, -0.62], 0.42, {
        turn: 68,
      }),
      A.stand("shell", A.trilobite("#8d8478").slice(2), [0.45, -0.76], 0.52, {
        turn: 176,
      }),
    ]),
    dots(
      [
        [-0.62, 0.2, 0.035],
        [-0.7, -0.05, 0.028],
        [0.72, 0.22, 0.03],
        [0.66, -0.12, 0.036],
        [-0.3, -0.35, 0.028],
      ],
      "#8fa58f",
    ),
  ];
}

const FIRE = "#ff9a3c";
const HOT = "#ffd56a";
const LAVA = "#e2492b";

/** A plume of smoke and gas from `p`, leaning, `k` its size. */
const smoke = (p: Vec, k: number, lean: number, color: string): Element[] => [
  soft(
    [0, 1, 2, 3, 4].map((i) =>
      oval(
        [
          p[0] + k * lean * i * 0.24 + k * 0.05 * (i % 2 === 0 ? 1 : -1),
          p[1] + k * 0.2 * i,
        ],
        k * (0.13 + 0.055 * i),
        k * (0.13 + 0.035 * i),
        14,
      ),
    ),
    color,
  ),
  soft(
    [1, 2, 3, 4].map((i) =>
      oval(
        [p[0] + k * lean * i * 0.24 - k * 0.05, p[1] + k * (0.2 * i + 0.05)],
        k * (0.06 + 0.035 * i),
        k * (0.06 + 0.022 * i),
        12,
      ),
    ),
    lighter(color, 0.07),
  ),
];
/** A fountain of lava from `p`. */
const fountain = (p: Vec, tall: number): Element[] => [
  soft(
    [
      [
        [p[0] - 0.3 * tall, p[1] - 0.04],
        [p[0] - 0.14 * tall, p[1] + 0.5 * tall],
        [p[0], p[1] + tall],
        [p[0] + 0.14 * tall, p[1] + 0.5 * tall],
        [p[0] + 0.3 * tall, p[1] - 0.04],
      ],
    ],
    FIRE,
  ),
  soft(
    [
      [
        [p[0] - 0.13 * tall, p[1] - 0.02],
        [p[0], p[1] + 0.66 * tall],
        [p[0] + 0.13 * tall, p[1] - 0.02],
      ],
    ],
    HOT,
  ),
  dots(
    Array.from({ length: 7 }, (_, i): [number, number, number] => {
      const s = (i - 3) / 3;
      return [
        p[0] + 0.55 * s * tall,
        p[1] + tall * (0.95 - 0.6 * s * s),
        0.022,
      ];
    }),
    FIRE,
  ),
];

/** The Siberian Traps: lava out of long cracks, sheet over sheet. */
function traps(): Element[] {
  return [
    disc("#5a3d3e", "#c06a45"),
    ...smoke([-0.55, 0.08], 1.0, 0.35, "#41383c"),
    ...smoke([0.42, 0.02], 0.95, 0.32, "#4a4044"),
    ...[0, 1, 2, 3, 4].map((i) =>
      soft(
        [
          [
            [-1.3, 0.06 - 0.24 * i],
            [-0.6, 0.12 - 0.24 * i],
            [0.1, 0.03 - 0.23 * i],
            [0.7, 0.08 - 0.24 * i],
            [1.3, 0.02 - 0.24 * i],
            [1.3, -1.3],
            [-1.3, -1.3],
          ],
        ],
        i % 2 === 0 ? "#4a3a38" : "#362a2b",
      ),
    ),
    ...fountain([-0.58, 0.06], 0.55),
    ...fountain([-0.12, 0.03], 0.36),
    ...fountain([0.42, 0.04], 0.5),
    soft(
      [
        [
          [-0.8, 0.09],
          [0.6, 0.05],
          [0.5, -0.12],
          [0.68, -0.32],
          [0.44, -0.6],
          [0.62, -1.2],
          [0.16, -1.2],
          [0.2, -0.62],
          [0.02, -0.34],
          [-0.18, -0.1],
          [-0.42, -0.28],
          [-0.4, -0.62],
          [-0.66, -0.64],
          [-0.66, -0.2],
        ],
      ],
      LAVA,
    ),
    strokes(
      [
        [
          [-0.52, -0.02],
          [-0.54, -0.52],
        ],
        [
          [0.2, -0.05],
          [0.4, -0.35],
          [0.3, -0.62],
          [0.4, -1.1],
        ],
      ],
      FIRE,
      0.06,
    ),
  ];
}

/** Pangaea splitting: a rift between two lands, lava along it, gas over it. */
function rift(): Element[] {
  const side = (s: 1 | -1): Vec[] => [
    [s * 1.3, 0.2],
    [s * 0.5, 0.16],
    [s * 0.36, -0.06],
    [s * 0.42, -0.4],
    [s * 0.3, -0.75],
    [s * 0.44, -1.3],
    [s * 1.3, -1.3],
  ];
  return [
    disc("#8b8fa6", "#e3c39c"),
    ...smoke([0, 0.15], 1.05, -0.12, "#6c6672"),
    facets([box(-0.6, -1.2, 0.6, -0.1)], LAVA),
    strokes(
      [-0.18, 0.02, 0.2].map((x): Vec[] => [
        [x, -0.14],
        [x + 0.05, -0.5],
        [x - 0.04, -0.85],
        [x + 0.03, -1.1],
      ]),
      FIRE,
      0.06,
    ),
    ...fountain([-0.17, -0.12], 0.4),
    ...fountain([0.15, -0.12], 0.52),
    facets([side(-1), side(1)], "#96694c"),
    strokes(
      ([-1, 1] as const).flatMap((s) =>
        [-0.18, -0.45, -0.72, -0.98].map((y): Vec[] => [
          [s * 0.42, y],
          [s * 0.75, y + 0.05],
          [s * 1.2, y + 0.02],
        ]),
      ),
      "#7a523a",
      0.045,
    ),
    facets(
      ([-1, 1] as const).map((s): Vec[] => [
        [s * 1.3, 0.22],
        [s * 0.5, 0.18],
        [s * 0.45, 0.09],
        [s * 1.3, 0.1],
      ]),
      "#7f9a55",
    ),
  ];
}

const REX = dinosaurBuild({
  form: "theropod",
  skull: "deep",
  fingers: 2,
  toes: 3,
  proportions: {
    head: 0.1135,
    neck: 0.0915,
    trunk: 0.225,
    tail: 0.57,
    depth: 0.165,
    femur: 0.107,
    tibia: 0.098,
    metatarsus: 0.064,
    humerus: 0.032,
    radius: 0.019,
    hand: 0.032,
    limbs: 0.034,
    neckDepth: 1.06,
  },
  posture: {
    trunk: 6,
    neck: 48,
    nape: 14,
    head: 8,
    tail: 3,
    tailTip: 2,
    legs: 0.91,
  },
  walks: { lag: 0, down: 0.64 },
  color: "#6f5f45",
  belly: "#b7a583",
  accent: "#4d4130",
  hornColor: "#8a7a66",
  iris: "#c98f2e",
});

/** The asteroid coming down behind the last great dinosaurs. */
function asteroid(): Element[] {
  const rock: Vec = [0.34, 0.5];
  const back: Vec = [0.95, 1.0];
  return [
    disc("#3d4a78", "#f0a869"),
    soft(
      [[back, [1.12, 0.8], [0.5, 0.36], rock, [0.22, 0.62], [0.8, 1.12]]],
      FIRE,
      { opacity: 0.85 },
    ),
    soft([[mid(rock, back, 0.75), [0.52, 0.45], rock, [0.32, 0.65]]], HOT),
    soft(
      [
        Array.from({ length: 9 }, (_, k): Vec =>
          spoke(rock, 0.15 * (0.85 + 0.3 * hashed(k, 4)), (k / 9) * TAU),
        ),
      ],
      "#574a46",
    ),
    dots(
      [
        [rock[0] - 0.04, rock[1] + 0.03, 0.035],
        [rock[0] + 0.05, rock[1] - 0.05, 0.026],
      ],
      "#3f3533",
    ),
    soft(
      [
        [
          [-1.3, -0.52],
          [-0.5, -0.48],
          [0.3, -0.53],
          [1.3, -0.46],
          [1.3, -1.3],
          [-1.3, -1.3],
        ],
      ],
      "#6f7a48",
    ),
    group(
      { key: "rex", at: [-0.14, -0.52], scale: 0.43 },
      unnamed(drawDinosaur(REX, "rex")),
    ),
  ];
}

const PICTURES = [ice, anoxia, traps, rift, asteroid];

/** What each picture shows, as a part. */
const CAUSES = [
  "iceSheet",
  "airlessSea",
  "siberianTraps",
  "riftVolcanoes",
  "asteroid",
] as const;

/** An arc of the ring, clockwise from the top, from share `a` to `b`. */
const arc = (c: Vec, a: number, b: number): Vec[] => {
  const n = Math.max(2, Math.ceil(72 * (b - a)));
  return Array.from({ length: n + 1 }, (_, i) =>
    spoke(c, RING, Math.PI / 2 - TAU * lerp(a, b, i / n)),
  );
};

const LOST = "#d2452f";
const LEFT = "#5f97ad";

function pictures(course: number): Element[] {
  return FIVE.flatMap((e, i) => {
    const c = CENTERS[i]!;
    const u = through1(i, course);
    const shown = window(u, 0, 0.35);
    const lost = (e.lost / 100) * u;
    return part(e.key, [
      group(
        {
          key: CAUSES[i]!,
          at: c,
          ...(shown > 0.99 ? {} : { opacity: lerp(0.22, 1, shown) }),
        },
        [group({ key: "picture", clip: P.circle(0, 0, R) }, PICTURES[i]!())],
      ),
      strokes([arc(c, 0, 1)], u > 0 ? LEFT : AXIS, 0.2, {
        key: "ring",
        ...(u > 0 ? {} : { opacity: 0.35 }),
      }),
      ...(lost < 0.004
        ? []
        : [
            strokes([arc(c, 0, lost)], LOST, 0.2, { key: "lost", cap: "butt" }),
            word(
              "share",
              `${Math.round(100 * lost)}%`,
              [c[0], c[1] - R - 0.62],
              0.46,
              "center",
              LOST,
            ),
            word("of", "of species", [c[0], c[1] - R - 0.92], 0.265),
          ]),
    ]);
  });
}

// ----- The living sea --------------------------------------------------------------------------------------

const CHART = { x0: -W, x1: W, y0: -2.62, y1: 0.62 };
const FROM = 545;
const MOST = 3400;
const STRIP: Strip = { x0: -W, x1: W, y0: -3.96, y1: -3.64 };
const xOf = (ma: number): number => lerp(CHART.x1, CHART.x0, ma / FROM);
const yOf = (genera: number): number => lerp(CHART.y0, CHART.y1, genera / MOST);

/** The curve between two dates, its corners and its ends. */
const curve = (from: number, to: number): Vec[] =>
  [from, ...GENERA.map(([d]) => d).filter((d) => d < from && d > to), to].map(
    (d): Vec => [xOf(d), yOf(generaAt(d))],
  );
const under = (from: number, to: number): Vec[] => [
  ...curve(from, to),
  [xOf(to), CHART.y0],
  [xOf(from), CHART.y0],
];

/** Animals of the sea, each at a time it lived, drawn under the curve. */
const SWIMMERS: readonly {
  readonly key: string;
  readonly ma: number;
  readonly up: number;
  readonly size: number;
  readonly els: () => Element[];
  /** Where a label ends, over its middle or its foot, in its own size. */
  readonly tip?: number;
}[] = [
  { key: "trilobite", ma: 474, up: 0.2, size: 0.56, els: () => A.trilobite() },
  {
    key: "straightShell",
    ma: 459,
    up: 0.66,
    size: 0.62,
    els: () => A.straightShell(),
  },
  {
    key: "hornCoral",
    ma: 417,
    up: 0.0,
    size: 0.52,
    tip: 0.45,
    els: () => A.hornCoral(),
  },
  {
    key: "armoredFish",
    ma: 375,
    up: 0.52,
    size: 0.7,
    els: () => A.armoredFish(),
  },
  {
    key: "seaLily",
    ma: 336,
    up: 0.0,
    size: 0.86,
    tip: 0.62,
    els: () => A.seaLily(),
  },
  {
    key: "trilobite",
    ma: 285,
    up: 0.42,
    size: 0.62,
    els: () => A.trilobite("#a8704a"),
  },
  {
    key: "ammonite",
    ma: 224,
    up: 0.46,
    size: 0.56,
    els: () => A.ammonite("#c08a62"),
  },
  {
    key: "ichthyosaur",
    ma: 178,
    up: 0.5,
    size: 0.92,
    els: () => A.ichthyosaur(),
  },
  { key: "ammonite", ma: 112, up: 0.72, size: 1.0, els: () => A.ammonite() },
  { key: "bonyFish", ma: 30, up: 0.62, size: 0.84, els: () => A.bonyFish() },
  {
    key: "bonyFish",
    ma: 23,
    up: 1.75,
    size: 0.72,
    els: () => A.bonyFish("#c9a24f"),
  },
];

const ERAS = [
  { name: "Paleozoic", from: 538.8, to: 251.9, color: "#a3b87c" },
  { name: "Mesozoic", from: 251.9, to: 66, color: "#6fb7cf" },
  { name: "Cenozoic", from: 66, to: 0, color: "#e6cf72" },
] as const;
const BAND = 0.27;

function chart(course: number): Element[] {
  const now = dateAt(course);
  const c0 = 538.8;
  const falls = FIVE.flatMap((e) => {
    const to = Math.max(e.to, now);
    return to < e.from - 0.01 ? [curve(e.from, to)] : [];
  });
  const y = CHART.y0 - 0.06;
  const swim = SWIMMERS.map((s) => ({
    s,
    k: window(xOf(now) - xOf(s.ma), 0.32 * s.size, 0.32 * s.size + 0.08),
  })).filter(({ k }) => k > 0.01);
  const head: Vec = [xOf(now), yOf(generaAt(now))];
  // The date stands beside the head, on its right until there is no room.
  const over = window(-now, -110, -66);
  return [
    ...part("seaLife", [
      ...(now > 0.01
        ? [facets([under(now, 0)], AXIS, { key: "ahead", opacity: 0.2 })]
        : []),
      path(P.polyline(under(c0, now), true), {
        key: "living",
        fill: {
          gradient: "linear",
          from: [0, CHART.y1],
          to: [0, CHART.y0],
          stops: ["#8cc7d6", "#3f7f9e"],
        },
        stroke: null,
      }),
    ]),
    ...[...new Set(swim.map(({ s }) => s.key))].flatMap((key) =>
      part(
        key,
        swim
          .filter(({ s }) => s.key === key)
          .map(({ s, k }, i) =>
            A.stand(`${i}`, s.els(), [xOf(s.ma), CHART.y0 + s.up], s.size, {
              opacity: k,
            }),
          ),
      ),
    ),
    ...part("generaCurve", [
      path(P.polyline(curve(c0, now)), {
        key: "line",
        fill: null,
        stroke: "#c8e6ee",
        width: 0.05,
        join: "round",
      }),
    ]),
    ...(falls.length === 0
      ? []
      : part("losses", [
          path(
            falls.flatMap((f) => P.polyline(f)),
            {
              key: "falls",
              fill: null,
              stroke: LOST,
              width: 0.1,
              cap: "round",
              join: "round",
            },
          ),
        ])),
    ...part("pointers", [
      ...FIVE.flatMap((e, i) => {
        const k = window(through1(i, course), 0.8, 1);
        if (k <= 0.01) {
          return [];
        }
        const [cx, cy] = CENTERS[i]!;
        const to: Vec = [
          xOf(e.to),
          yOf(Math.max(generaAt(e.from), generaAt(e.to))) + 0.14,
        ];
        const dx = to[0] - cx;
        const clear = RING + 0.13;
        const from: Vec =
          Math.abs(dx) > 0.7
            ? // Straight down from the ring, over the fall itself
              [to[0], cy - Math.sqrt(clear * clear - dx * dx)]
            : [to[0], cy - R - 1.02];
        return [
          lines([[from, to]], 0.03, {
            key: e.dated,
            ...(k > 0.99 ? {} : { opacity: k }),
          }),
        ];
      }),
    ]),
    ...part("timeline", [
      ...[1000, 2000, 3000].map((n) =>
        word(
          `${n}`,
          n.toLocaleString("en-US"),
          [-W + 0.14, yOf(n) - 0.09],
          0.265,
          "left",
        ),
      ),
      lines(
        [
          [
            [-W, CHART.y0],
            [-W, CHART.y1 + 0.02],
          ],
          ...[1000, 2000, 3000].map((n): Vec[] => [
            [-W, yOf(n)],
            [-W + 0.09, yOf(n)],
          ]),
        ],
        0.03,
        { key: "axis" },
      ),
      word("genera", "sea animal genera", [-W, CHART.y1 + 0.13], 0.265, "left"),
      ...ERAS.map((e) =>
        facets([box(xOf(e.from), y - BAND, xOf(e.to), y)], e.color, {
          key: e.name,
        }),
      ),
      ...ERAS.map((e) =>
        word(
          `${e.name} name`,
          e.name,
          [(xOf(e.from) + xOf(e.to)) / 2, y - 0.21],
          0.265,
          "center",
          INK,
        ),
      ),
      ...FIVE.map((e) =>
        word(
          `date ${e.dated}`,
          e.dated,
          [xOf(e.key === "lateDevonian" ? 365.5 : e.to), y - BAND - 0.27],
          0.265,
        ),
      ),
      dots([[...head, 0.085]], "#f4f1ea", { key: "head" }),
      dots([[...head, 0.055]], AXIS, { key: "now" }),
      word(
        "date",
        now < 0.5 ? "today" : `${Math.round(now)} million years ago`,
        [
          now < 0.5 ? W : Math.min(head[0], xOf(66)) + lerp(0.24, -2.86, over),
          CHART.y1 + 0.13,
        ],
        0.28,
        now < 0.5 ? "right" : "left",
      ),
    ]),
    ...part(
      "deepTime",
      wholeTime(STRIP, [FROM, 0], {
        x0: CHART.x0,
        x1: CHART.x1,
        y: y - BAND - 0.02,
      }),
    ),
  ];
}

// ----- The drawing -------------------------------------------------------------------------------------------

export interface ExtinctionsBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const FIT = 0.86;
const BOTTOM = STRIP.y0 - 0.38;
const LIFT = 0.47 - (FIT * (TOP + BOTTOM)) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

export const drawExtinctions = (b: ExtinctionsBuild): Element[] => [
  group(
    {
      key: "massExtinctions",
      trueColor: true,
      scaleWidth: true,
      scale: FIT,
      at: [0, LIFT],
    },
    lined(
      [...chart(b.course), ...pictures(b.course)],
      b.outline,
      ["seaLife"],
      ["ground"],
      // And round each picture's ring, which is drawn as a stroke.
      (color) =>
        silhouetteOf(
          CENTERS.map((c, i) =>
            path(P.circle(...c, RING + 0.1), {
              key: `ring${i}`,
              fill: LEFT,
              stroke: null,
            }),
          ),
          color,
        ),
    ),
  ),
];

export const EXTINCTIONS_BOUNDS: readonly [number, number, number, number] = [
  ...placed([-W - 0.02, BOTTOM]),
  ...placed([W + 0.1, TOP + 0.02]),
];

export function extinctionsAnchors(b: ExtinctionsBuild): Record<string, Vec> {
  const now = dateAt(b.course);
  const out: Record<string, Vec> = {
    now: [xOf(now), yOf(generaAt(now))],
  };
  FIVE.forEach((e, i) => {
    out[CAUSES[i]!] = CENTERS[i]!;
    if (now <= e.to + 0.01) {
      out[`${e.key}Fall`] = [xOf(e.to), yOf(generaAt(e.to))];
    }
  });
  for (const s of SWIMMERS) {
    const reach = 0.32 * s.size + 0.08;
    if (out[s.key] === undefined && xOf(now) - xOf(s.ma) > reach) {
      out[s.key] = [xOf(s.ma), CHART.y0 + s.up + s.size * (s.tip ?? 0)];
    }
  }
  return Object.fromEntries(
    Object.entries(out).map(([k, p]) => [k, placed(p)]),
  );
}

// ----- The component --------------------------------------------------------------------------------------------

const props = z.object({
  /** The five extinctions by name (species.ts): their build, under the props given here. */
  asset: z.string().optional(),
  /** 0 before them; 1 to 5 just after each: Ordovician, Devonian, Permian, Triassic, Cretaceous; 6 today. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ExtinctionsBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts the five extinctions, from 0, before them, to ${LAST}, today, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const extinctionsBuild = (
  given: Record<string, unknown>,
): ExtinctionsBuild => buildOf(props.parse(given));

function absentOf(b: ExtinctionsBuild): Record<string, string> {
  const here = drawnKeys(drawExtinctions(b));
  const why: Record<string, string> = {
    losses: `none of the five has come yet: they are drawn from "course" 1`,
  };
  for (const { key, ma } of [...SWIMMERS].reverse()) {
    const at = Array.from({ length: LAST + 1 }, (_, i) => i).find(
      (i) => dateAt(i) < ma - 12,
    );
    why[key] =
      `it had not lived yet at this count: it is drawn from "course" ${at ?? LAST}`;
  }
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

export const MassExtinctions = component({
  describe:
    "The five great mass extinctions: what caused each, ringed by the share of species it took, over a chart of how many kinds of sea animals lived, falling at each and climbing back.",
  props,
  presets: "asset",
  render: (p: Props) => drawExtinctions(buildOf(p)),
  anchors: (p: Props) => extinctionsAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => EXTINCTIONS_BOUNDS,
});
