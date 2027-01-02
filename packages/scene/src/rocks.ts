/**
 * Rocks, and how a fossil forms (notebooks/assets.md, "Rocks, and how a
 * fossil forms"): the three kinds up close; one piece of rock going
 * around; every other way it can go; why slow cooling makes large
 * crystals; the Grand Canyon's layers, in the order they came; how old a
 * rock is, by atoms; how a body becomes a fossil, and how few do; and
 * what a mineral is, with the hardness scale as scratches.
 *
 * One number moves each: the piece along its way, the crystals until
 * they meet, the canyon through its history, each atom at a time fixed
 * by a seed. The canyon's thicknesses and ages are measured ones.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, hoops, soft, strokes } from "./cell-geom.ts";
import { component, random, z } from "./component.ts";
import { INK, box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  arrow,
  comes,
  fill,
  head,
  into,
  listed,
  pen,
  saidAt,
  small,
  titles,
} from "./plates.ts";
import {
  GRANITE,
  type Rock,
  type Square,
  TINT,
  cut,
  grown,
  rockTile,
  rooms,
  seeds,
} from "./rocks-texture.ts";
import { drawnKeys } from "./unseen.ts";

export const ROCK_VIEWS = [
  "kinds",
  "cycle",
  "ways",
  "crystals",
  "layers",
  "clock",
  "fossil",
  "traces",
  "minerals",
] as const;
export type RockView = (typeof ROCK_VIEWS)[number];
export const LAST: Readonly<Record<RockView, number>> = {
  kinds: 2,
  cycle: 4,
  ways: 2,
  crystals: 2,
  layers: 3,
  clock: 4,
  fossil: 3,
  traces: 2,
  minerals: 4,
};
export interface RocksBuild {
  readonly shows: RockView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

export const HUE = {
  said: "#8a8f98",
  line: "#7b8490",
  igneous: "#c8452e",
  sedimentary: "#c08a3a",
  metamorphic: "#6577b5",
  ground: "#c3b29a",
  deep: "#b89f8a",
  hot: "#cf8f72",
  melt: "#d8432b",
  water: "#8cc0dd",
  mud: "#a98f6c",
  way: "#4b5563",
  here: "#fbeecb",
  rim: "#d8d4ca",
  parent: "#d8892f",
  child: "#8ea0b1",
  flesh: "#5d8292",
  bone: "#f4efe2",
  stone: "#6b4f3c",
  glass: "#3a3d42",
  amber: "#dd9a2e",
  leaf: "#6b5138",
  sodium: "#8a63b8",
  chlorine: "#5d9c59",
  scratch: "#ffffff",
  known: "#2f8a6b",
  unknown: "#cfd4da",
  maybe: "#9fcbb6",
  paper: "#f3f1ec",
} as const;
const BEHIND = { container: false } as const;
/** A square of rock with a rim. */
const tile = (key: string, rock: Rock, sq: Square): Element =>
  group({ key }, [
    ...rockTile(rock, sq),
    pen([[...box(...sq), [sq[0], sq[1]]]], HUE.rim, 0.03, "tileRim"),
  ]);

// ----- The three kinds --------------------------------------------------------------------------------------------

export const KINDS_SAID = [
  "Igneous rock is molten rock that cooled. Slowly, its crystals grow large; fast, they stay tiny.",
  "Sedimentary rock is bits of rock or shell, laid down in layers, buried, and glued together.",
  "Metamorphic rock is rock changed by heat and pressure, without melting.",
] as const;
export const KINDS = [
  {
    key: "igneousKind",
    name: "Igneous: cooled",
    hue: HUE.igneous,
    rocks: [
      [
        "granite",
        "Granite",
        [
          "Cooled slowly, deep",
          "down. Its crystals",
          "had time to grow.",
          "Each color is one",
          "mineral.",
        ],
      ],
      [
        "basalt",
        "Basalt",
        [
          "Lava that cooled",
          "fast, at the surface.",
          "It is crystals too,",
          "most too small",
          "to see.",
        ],
      ],
    ],
  },
  {
    key: "sedimentaryKind",
    name: "Sedimentary: laid down",
    hue: HUE.sedimentary,
    rocks: [
      [
        "sandstone",
        "Sandstone",
        [
          "Grains of sand,",
          "pressed by layers on",
          "top, and glued by",
          "minerals that water",
          "left behind.",
        ],
      ],
      [
        "limestone",
        "Limestone",
        [
          "This one is shells",
          "and bits of them,",
          "from things that",
          "lived in the sea.",
        ],
      ],
    ],
  },
  {
    key: "metamorphicKind",
    name: "Metamorphic: changed",
    hue: HUE.metamorphic,
    rocks: [
      [
        "slate",
        "Slate",
        [
          "It was mud, then",
          "shale. Squeezed, its",
          "flat minerals lined",
          "up, and it splits",
          "into sheets.",
        ],
      ],
      [
        "marble",
        "Marble",
        [
          "It was limestone. In",
          "the heat its grains",
          "grew into each other,",
          "and the shells are",
          "gone.",
        ],
      ],
    ],
  },
] as const;
const COLS = [-7.45, -2.4, 2.65] as const;
function kinds({ step: t }: RocksBuild): Element[] {
  return [
    ...KINDS.flatMap(({ key, name, hue, rocks }, i) => {
      const x = COLS[i]!;
      return part(
        key,
        [
          fill("band", [box(x, 2.73, x + 4.7, 2.8)], hue),
          head(name, [x, 2.36]),
          ...rocks.flatMap(([rock, says, lines], j) => {
            const top = 2.08 - j * 2.42;
            return [
              tile(`${rock}Tile`, rock, [x, top - 2.0, x + 2.0, top]),
              group({ key: `${rock}Says` }, [
                head(says, [x + 2.15, top - 0.25]),
                ...small("says", lines, [x + 2.15, top - 0.62]),
              ]),
            ];
          }),
        ],
        comes(t, i),
      );
    }),
    word(
      "drawnNot",
      "Each square is about 2 cm of rock, drawn and not photographed. Colors differ from place to place.",
      [-7.45, -2.9],
      0.25,
      "left",
      HUE.said,
    ),
    ...titles("Three kinds of rock", KINDS_SAID[saidAt(t)]!),
  ];
}

// ----- One piece of rock goes around ------------------------------------------------------------------------------

export const CYCLE_SAID = [
  "One piece of rock, going around one way. It begins as magma that cools.",
  "The rock over it wears away. Water, ice and roots break it into grains.",
  "Rivers carry the grains to the sea. Buried there, they are pressed and glued into rock.",
  "Buried deeper, it is heated and squeezed, and changes without melting.",
  "Hotter still, it melts, and can begin again. This is only one way around of many.",
] as const;
/** Where the piece goes, from each step to the next. */
const STOPS: readonly (readonly Vec[])[] = [
  [
    [-5.3, -0.95],
    [-5.15, 0.2],
    [-4.75, 1.3],
    [-4.62, 1.94],
  ],
  [
    [-4.62, 1.94],
    [-3.6, 0.9],
    [-2.3, 0.33],
    [-0.7, -0.1],
    [0.4, -0.55],
    [0.9, -0.95],
  ],
  [
    [0.9, -0.95],
    [0.85, -1.5],
    [0.5, -2.05],
  ],
  [
    [0.5, -2.05],
    [0.1, -2.5],
    [-0.9, -2.66],
  ],
];
/** The same without corners: each cut off three times over, the ends kept. */
export const WAY: readonly (readonly Vec[])[] = STOPS.map((w) =>
  [0, 1, 2].reduce<readonly Vec[]>(
    (ps) => [
      ps[0]!,
      ...ps.slice(1).flatMap((q, i): Vec[] => {
        const p = ps[i]!;
        return [
          [lerp(p[0], q[0], 0.25), lerp(p[1], q[1], 0.25)],
          [lerp(p[0], q[0], 0.75), lerp(p[1], q[1], 0.75)],
        ];
      }),
      ps.at(-1)!,
    ],
    w,
  ),
);
/** Where along a line of places a share of its length is. */
export function along(ps: readonly Vec[], u: number): Vec {
  const long = ps
    .slice(1)
    .map((q, i) => Math.hypot(q[0] - ps[i]![0], q[1] - ps[i]![1]));
  let d = u * long.reduce((a, b) => a + b, 0);
  for (const [i, l] of long.entries()) {
    if (d <= l || i === long.length - 1) {
      const s = clamp(d / l);
      return [
        lerp(ps[i]![0], ps[i + 1]![0], s),
        lerp(ps[i]![1], ps[i + 1]![1], s),
      ];
    }
    d -= l;
  }
  return ps.at(-1)!;
}
/** Where the piece is at a step. */
export function pieceAt(step: number): Vec {
  const i = Math.min(WAY.length - 1, Math.floor(step));
  return along(WAY[i]!, into(step, i + 1));
}
const AROUND: readonly {
  readonly rock: Rock;
  readonly name: string;
  readonly says: readonly string[];
  readonly long: readonly string[];
}[] = [
  {
    rock: "granite",
    name: "Granite",
    says: ["Magma that cooled", "slowly, deep under", "a row of volcanoes."],
    long: [
      "Cooling deep down takes thousands to",
      "millions of years. The granite of Yosemite,",
      "in California, is 105 to 85 million years old.",
    ],
  },
  {
    rock: "granite",
    name: "Granite, in the open",
    says: ["The kilometers of", "rock on top of it", "are gone."],
    long: [
      "That took tens of millions of years. Bare",
      "rock loses about 12 m in a million years,",
      "land with rivers about 200 m on average.",
    ],
  },
  {
    rock: "sandstone",
    name: "Sandstone",
    says: ["Its grains of quartz,", "laid down as sand", "and buried."],
    long: [
      "Yosemite's grains fill a wide valley to the",
      "west. In the Grand Canyon a kilometer of",
      "layers took some 240 million years.",
    ],
  },
  {
    rock: "quartzite",
    name: "Quartzite",
    says: ["The same grains, now", "grown into each", "other. It is harder."],
    long: [
      "Yosemite has some. Its sand was laid down",
      "400 to 500 million years ago, and changed",
      "much later, in the heat and pressure below.",
    ],
  },
  {
    rock: "melt",
    name: "Magma again",
    says: ["Only the hottest, or", "wettest, rock melts."],
    long: [
      "No set time. Some rocks in Canada have",
      "lasted 4 billion years. Others went",
      "around in far less.",
    ],
  },
];
const LAND: readonly Vec[] = [
  [-7.45, 1.15],
  [-6.5, 1.95],
  [-5.9, 1.5],
  [-4.75, 2.3],
  [-4.4, 1.85],
  [-3.6, 1.1],
  [-2.3, 0.52],
  [-0.7, 0.08],
  [0.3, -0.42],
  [2.0, -0.55],
];
/** How high the land is at a place. */
function landAt(x: number): number {
  const i = Math.max(
    1,
    LAND.findIndex((p) => p[0] >= x),
  );
  const [a, b] = [LAND[i - 1]!, LAND[i]!];
  return lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
}
function cycle({ step: t }: RocksBuild): Element[] {
  const now = saidAt(t);
  const was = Math.max(0, now - 1);
  const turn = now === 0 ? 1 : clamp((into(t, now) - 0.55) / 0.35);
  const X = 2.45;
  const sq: Square = [X, 0.62, X + 2.05, 2.67];
  // The magma sets, and comes up as what is over it wears away.
  const set = clamp(t * 2);
  const again = into(t, 4);
  const body: Vec[] = (() => {
    const xs = Array.from({ length: 41 }, (_, i) => -7.05 + (i / 40) * 3.5);
    const dome = (x: number): number => {
      const u = (x + 5.3) / 1.75;
      return Math.sqrt(Math.max(0, 1 - u * u));
    };
    return [
      ...xs.map((x): Vec => [x, -2.1 - 0.6 * dome(x)]),
      ...xs
        .toReversed()
        .map((x): Vec => [
          x,
          Math.min(
            landAt(x) - 0.03,
            -2.1 + dome(x) * lerp(1.3, 5.2, into(t, 1)),
          ),
        ]),
    ];
  })();
  const panel = (i: number): Element[] => {
    const a = AROUND[i]!;
    return [
      tile(`${a.rock}Piece`, a.rock, sq),
      head(a.name, [X + 2.25, 2.4]),
      ...small("says", a.says, [X + 2.25, 2.0]),
      word("howLong", "How long", [X, 0.1], 0.29, "left"),
      ...small("long", a.long, [X, -0.28]),
    ];
  };
  return [
    ...part("theLand", [
      fill("landShape", [[...LAND, [2.0, -3.0], [-7.45, -3.0]]], HUE.ground),
      fill(
        "seaShape",
        [
          [
            [-0.7, 0.08],
            [2.0, 0.08],
            [2.0, -0.55],
            [0.3, -0.42],
          ],
        ],
        HUE.water,
      ),
      fill(
        "laidDown",
        [0, 1, 2].map((i): Vec[] => [
          [0.1 + i * 0.12, -0.5 - i * 0.34],
          [2.0, -0.63 - i * 0.34],
          [2.0, -0.83 - i * 0.34],
          [0.3 + i * 0.12, -0.72 - i * 0.34],
        ]),
        TINT.grain,
      ),
      fill("hotRock", [box(-7.45, -3.0, 2.0, -2.3)], HUE.hot),
      fill("magmaBody", [body], HUE.melt),
      ...part("cooledBody", [fill("graniteBody", [body], TINT.feldspar)], set),
      ...(again < 0.01
        ? []
        : part(
            "newMagma",
            [
              soft(
                [
                  [
                    [-1.75, -2.7],
                    [-1.35, -2.42],
                    [-0.6, -2.38],
                    [-0.1, -2.66],
                    [-0.55, -2.9],
                    [-1.35, -2.92],
                  ],
                ],
                HUE.melt,
                { key: "meltPool", ...BEHIND },
              ),
            ],
            again,
          )),
      strokes(
        [
          [
            [-4.3, 1.72],
            [-3.55, 1.12],
            [-2.3, 0.56],
            [-0.7, 0.1],
          ],
        ],
        HUE.water,
        0.09,
        { key: "theRiver" },
      ),
      word("seaSays", "sea", [1.55, -0.3], 0.25, "center", INK),
      word("hotSays", "hot", [1.55, -2.72], 0.25, "center", INK),
      word(
        "magmaSays",
        t < 0.5 ? "magma" : "granite",
        [-5.5, -1.95],
        0.25,
        "center",
        t < 0.5 ? "#ffffff" : INK,
      ),
    ]),
    ...part(
      "wayAround",
      WAY.flatMap((w, i) => {
        const g = into(t, i + 1);
        return t <= i || g < 0.01
          ? []
          : [
              strokes(
                [Array.from({ length: 25 }, (_, j) => along(w, (g * j) / 24))],
                HUE.way,
                0.05,
                { key: `way${i}` },
              ),
            ];
      }),
    ),
    ...part("thePiece", [
      dots([[...pieceAt(t), 0.19]], HUE.way, { key: "pieceRim", ...BEHIND }),
      dots([[...pieceAt(t), 0.13]], HUE.here, { key: "pieceDot", ...BEHIND }),
    ]),
    ...(turn < 0.99 ? part("pieceWas", panel(was), clamp(1 - turn * 2)) : []),
    ...part("pieceNow", panel(now), now === 0 ? 1 : clamp(turn * 2 - 1)),
    ...part("soFar", [
      word("soFarSays", "So far", [X, -1.62], 0.25, "left", HUE.said),
      ...AROUND.flatMap((a, n) => (n === 1 ? [] : [{ a, n }])).flatMap(
        ({ a, n: i }, k) =>
          part(
            `been${i}`,
            [
              tile("beenTile", a.rock, [
                X + k * 1.05,
                -2.72,
                X + k * 1.05 + 0.85,
                -1.87,
              ]),
            ],
            i === 0 ? 1 : i < now ? 1 : i === now ? clamp(turn * 2 - 1) : 0,
          ),
      ),
    ]),
    ...small(
      "scale",
      [
        "The dot is the piece, and the square what it looks like close up, about 2 cm of it. Depths are not to scale.",
      ],
      [-7.45, -3.3],
    ),
    ...titles("The rock cycle", CYCLE_SAID[now]!),
  ];
}

// ----- Every other way --------------------------------------------------------------------------------------------

export const WAYS_SAID = [
  "This is how it is mostly drawn: one circle, and one way around.",
  "But each kind of rock can turn into either of the others.",
  "And into its own kind again. There is no set order, no start and no end.",
] as const;
const AT = {
  igneous: [-3.2, 1.62],
  sedimentary: [-0.55, -1.95],
  metamorphic: [-5.85, -1.95],
} as const;
export type Kind = keyof typeof AT;
const HALF = 0.72;
/** Each way from a kind to a kind, and the step it comes with. */
export const WAYS: readonly (readonly [from: Kind, to: Kind, step: number])[] =
  [
    ["igneous", "sedimentary", 0],
    ["sedimentary", "metamorphic", 0],
    ["metamorphic", "igneous", 0],
    ["sedimentary", "igneous", 1],
    ["metamorphic", "sedimentary", 1],
    ["igneous", "metamorphic", 1],
    ["igneous", "igneous", 2],
    ["sedimentary", "sedimentary", 2],
    ["metamorphic", "metamorphic", 2],
  ];
function wayOf(from: Kind, to: Kind): Element[] {
  const [a, b] = [AT[from], AT[to]];
  const hue = HUE[to];
  if (from === to) {
    const up = from === "igneous" ? 1 : -1;
    const c: Vec =
      from === "igneous"
        ? [a[0] + 1.28, a[1]]
        : [a[0] + (from === "sedimentary" ? 1.28 : -1.28), a[1]];
    const side = c[0] > a[0] ? 1 : -1;
    const ring = Array.from({ length: 21 }, (_, i): Vec => {
      const s = -2.3 + (i / 20) * 4.3;
      return [c[0] + side * 0.36 * libm.cos(s), c[1] + up * 0.36 * libm.sin(s)];
    });
    return [
      strokes([ring], hue, 0.08, { key: "loop" }),
      ...arrow("loopTip", ring.at(-3)!, ring.at(-1)!, hue, 0.08),
    ];
  }
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const u: Vec = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  // Two ways between the same two run side by side.
  const off: Vec = [-u[1] * 0.2, u[0] * 0.2];
  const level = Math.abs(u[1]) < 0.1;
  const gap = level ? HALF + 0.16 : HALF + 0.46;
  return arrow(
    "goes",
    [a[0] + u[0] * gap + off[0], a[1] + u[1] * gap + off[1]],
    [b[0] - u[0] * gap + off[0], b[1] - u[1] * gap + off[1]],
    hue,
    0.09,
  );
}
function ways({ step: t }: RocksBuild): Element[] {
  const X = 2.1;
  const sq = (k: Kind): Square => [
    AT[k][0] - HALF,
    AT[k][1] - HALF,
    AT[k][0] + HALF,
    AT[k][1] + HALF,
  ];
  return [
    ...part("threeRocks", [
      tile("graniteTile", "granite", sq("igneous")),
      tile("sandstoneTile", "sandstone", sq("sedimentary")),
      tile("slateTile", "slate", sq("metamorphic")),
      word("igneousSays", "igneous", [AT.igneous[0], 2.48], 0.29, "center"),
      word(
        "sedimentarySays",
        "sedimentary",
        [AT.sedimentary[0], -3.03],
        0.29,
        "center",
      ),
      word(
        "metamorphicSays",
        "metamorphic",
        [AT.metamorphic[0], -3.03],
        0.29,
        "center",
      ),
    ]),
    ...(["usualCircle", "otherWays", "sameAgain"] as const).flatMap((key, n) =>
      part(
        key,
        WAYS.filter(([, , s]) => s === n).map(([a, b]) =>
          group({ key: `${a}To${b}` }, wayOf(a, b)),
        ),
        comes(t, n),
      ),
    ),
    ...listed(
      "meltsAndCools",
      "It melts, and cools",
      [
        "Lava sets almost at once. Magma deep down",
        "cools for thousands to millions of years.",
      ],
      [X, 2.35],
      5.35,
      HUE.igneous,
    ),
    ...listed(
      "wornAndLaid",
      "It is worn, carried and laid down",
      [
        "Land wears down by meters to hundreds of",
        "meters in a million years. Sandstone can be",
        "worn to sand, and made sandstone again.",
      ],
      [X, 0.72],
      5.35,
      HUE.sedimentary,
    ),
    ...listed(
      "heatedAndSqueezed",
      "It is heated and squeezed",
      [
        "The dark schist at the bottom of the Grand",
        "Canyon was mud 1,750 million years ago, and",
        "had changed some 50 million years later.",
      ],
      [X, -1.25],
      5.35,
      HUE.metamorphic,
    ),
    word(
      "tipColor",
      "Each arrow's color tells how it happens.",
      [X, -3.0],
      0.25,
      "left",
      HUE.said,
    ),
    ...titles("Any rock can become any other", WAYS_SAID[saidAt(t)]!),
  ];
}

// ----- Crystals ---------------------------------------------------------------------------------------------------

export const CRYSTALS_SAID = [
  "Molten rock that has begun to cool. Here and there a crystal starts.",
  "Atoms join on, and each crystal grows until it meets the next.",
  "Solid. Few crystals with much time are large; many with little time are tiny.",
] as const;
export const BOXES = {
  slow: [-7.45, -1.35, -3.05, 2.45],
  fast: [-2.6, -1.35, 1.8, 2.45],
} as const satisfies Record<string, Square>;
export const STARTS = { slow: 17, fast: 420 } as const;
interface Growing {
  readonly at: Vec;
  readonly room: Vec[];
  /** How far it goes at the most, and the way it is turned. */
  readonly far: number;
  readonly turn: number;
  readonly tint: string;
}
const growing = new Map<keyof typeof BOXES, Growing[]>();
export function crystalsOf(which: keyof typeof BOXES): Growing[] {
  const had = growing.get(which);
  if (had !== undefined) {
    return had;
  }
  const at = seeds(which === "slow" ? 7 : 8, STARTS[which], BOXES[which]);
  const next = random(24);
  const all = rooms(at, BOXES[which] as Square).map((room, i): Growing => {
    let c = next();
    return {
      at: at[i]!,
      room,
      far: Math.max(
        ...room.map((p) => Math.hypot(p[0] - at[i]![0], p[1] - at[i]![1])),
      ),
      turn: next() * Math.PI,
      tint: (GRANITE.find(([, s]) => (c -= s) <= 0) ?? GRANITE[0])[0],
    };
  });
  growing.set(which, all);
  return all;
}
/** How far along the growing is at a step; 1 when nothing is molten. */
export const grownAt = (step: number): number =>
  0.06 + 0.42 * into(step, 1) + 0.52 * into(step, 2);
function crystals({ step: t }: RocksBuild): Element[] {
  const g = grownAt(t);
  const boxOf = (
    key: string,
    which: keyof typeof BOXES,
    name: string,
    says: readonly string[],
  ): Element[] => {
    const all = crystalsOf(which);
    const reach = Math.max(...all.map((c) => c.far)) * 1.16;
    const sq: Square = BOXES[which];
    const loops = all.map((c) => grown(c.room, c.at, reach * g, c.turn));
    return part(key, [
      fill("molten", [box(...sq)], HUE.melt),
      ...GRANITE.map(([tint], i) =>
        facets(
          loops.filter((_, k) => all[k]!.tint === tint),
          tint,
          { key: `mineral${i}`, ...BEHIND },
        ),
      ),
      pen(
        loops.map((l) => [...l, l[0]!]),
        "#7d736c",
        which === "slow" ? 0.03 : 0.012,
        "seams",
      ),
      pen([[...box(...sq), [sq[0], sq[1]]]], HUE.rim, 0.03, "tileRim"),
      head(name, [sq[0], -1.78]),
      ...small("says", says, [sq[0], -2.15]),
    ]);
  };
  return [
    ...boxOf("coolsSlowly", "slow", "Slowly: granite", [
      "Few crystals start, and the",
      "atoms have time to reach them.",
    ]),
    ...boxOf("coolsFast", "fast", "Fast: lava of the same kind", [
      "Crystals start everywhere, and",
      "soon there is no room left.",
    ]),
    ...listed(
      "sameStuff",
      "The same magma can do both",
      [
        "Deep down it cools for thousands to",
        "millions of years, as rock keeps the",
        "heat in. In the air or in water it",
        "is solid almost at once.",
      ],
      [2.3, 2.1],
      5.15,
      HUE.igneous,
    ),
    ...listed(
      "noCrystals",
      "Too fast for any: glass",
      [
        "Obsidian is lava that cooled before",
        "its atoms could line up. It is a",
        "rock, but has hardly any crystals.",
      ],
      [2.3, 0.05],
      5.15,
      HUE.glass,
    ),
    ...small(
      "drawnBy",
      [
        "Red is still molten. The picture",
        "grows them all at one speed until",
        "they touch. Real ones differ.",
      ],
      [2.3, -1.78],
    ),
    ...titles("Why some rocks have large crystals", CRYSTALS_SAID[saidAt(t)]!),
  ];
}

// ----- Layers tell time -------------------------------------------------------------------------------------------

/** The Grand Canyon's level layers, lowest first: how many meters thick in its eastern part, and how many million years old. */
export const LEVEL = [
  {
    key: "tapeats",
    name: "Tapeats sandstone: a beach",
    m: 60,
    ma: 508,
    tint: "#b98a5c",
    hard: true,
  },
  {
    key: "brightAngel",
    name: "Bright Angel shale: sea mud",
    m: 107,
    ma: 506,
    tint: "#a9b08c",
    hard: false,
  },
  {
    key: "muav",
    name: "Muav limestone: a sea",
    m: 107,
    ma: 504,
    tint: "#c9bd94",
    hard: false,
  },
  {
    key: "redwall",
    name: "Redwall limestone: a sea, with shells",
    m: 165,
    ma: 340,
    tint: "#c1694f",
    hard: true,
  },
  {
    key: "supai",
    name: "Supai layers: sea and shore",
    m: 228,
    ma: 320,
    tint: "#cf8a66",
    hard: false,
  },
  {
    key: "hermit",
    name: "Hermit layers: mud of rivers",
    m: 80,
    ma: 285,
    tint: "#a85a45",
    hard: false,
  },
  {
    key: "coconino",
    name: "Coconino sandstone: dunes",
    m: 154,
    ma: 280,
    tint: "#ecdcb6",
    hard: true,
  },
  {
    key: "kaibab",
    name: "Toroweap and Kaibab: a sea again",
    m: 161,
    ma: 270,
    tint: "#d8cdb4",
    hard: true,
  },
] as const;
/** The tilted ones under them, lowest first. */
export const TILTED = [
  { key: "bass", m: 85, tint: "#b9a58f" },
  { key: "hakatai", m: 135, tint: "#c4623f" },
  { key: "shinumo", m: 345, tint: "#9c7486" },
  { key: "dox", m: 390, tint: "#b98468" },
] as const;
export const CANYON = {
  x0: -7.45,
  x1: 2.0,
  /** Where the level layers begin. */
  y: -0.62,
  bottom: -2.95,
  perKm: 1 / 0.41,
  tilt: 0.21,
  river: 1.72,
  /** How deep the canyon is, in meters. */
  deep: 1600,
} as const;
const mOf = (m: number): number => (m / 1000) * CANYON.perKm;
export const TOP = CANYON.y + mOf(LEVEL.reduce((a, l) => a + l.m, 0));
const RIVER_Y = TOP - mOf(CANYON.deep);
/** The canyon's wall, from its rim down: cliffs in hard layers, slopes in soft ones. */
export const WALL: readonly Vec[] = (() => {
  const out: Vec[] = [[-2.35, TOP]];
  for (const l of LEVEL.toReversed()) {
    const [x, y] = out.at(-1)!;
    out.push([x + mOf(l.m) * (l.hard ? 0.28 : 1.25), y - mOf(l.m)]);
  }
  out.push([CANYON.river, RIVER_Y]);
  return out;
})();
/** How far right the rock goes at a height, the canyon cut so far. */
export function wallAt(y: number, c: number): number {
  const i = Math.max(
    1,
    WALL.findIndex((p) => p[1] <= y + 1e-9),
  );
  const [a, b] = [WALL[i - 1]!, WALL[i]!];
  const x = lerp(a[0], b[0], clamp((a[1] - y) / (a[1] - b[1])));
  return y < RIVER_Y ? CANYON.x1 : lerp(CANYON.x1, x, c);
}
export const LAYERS_SAID = [
  "The lowest rocks are the oldest. Some were mud, and some magma that came up into it.",
  "Layers were laid on them, level. Later these were tilted, and molten rock cut through.",
  "All that was worn flat. Then, from the bottom up, layer came to lie on layer.",
  "Last of all the river cut down through them, mostly in the past 5 to 6 million years.",
] as const;
function layers({ step: t }: RocksBuild): Element[] {
  const c = into(t, 3);
  const C = CANYON;
  // The older layers are laid, then tilted and let down, then worn flat.
  const laid = into(t, 1);
  const pile = clamp(laid / 0.45);
  const tip = clamp((laid - 0.45) / 0.55);
  const a = C.tilt * tip;
  const pivot: Vec = [-1.9, C.y];
  const turned = ([x, y]: Vec): Vec => {
    const [u, v] = [x - pivot[0], y - pivot[1] - 1.05 * tip];
    return [
      pivot[0] + u * libm.cos(a) + v * libm.sin(a),
      pivot[1] - u * libm.sin(a) + v * libm.cos(a) - 0.25 * tip,
    ];
  };
  const worn = lerp(C.y + mOf(960), C.y, tip);
  const inGround = (l: readonly Vec[]): Vec[] => {
    const flat = cut(
      cut(cut(l, [0, worn], [0, 1]), [C.x0, 0], [-1, 0]),
      [0, C.bottom],
      [0, -1],
    );
    // The gorge's wall is straight here.
    const [p, q] = [WALL.at(-2)!, WALL.at(-1)!];
    const s: Vec = [lerp(C.x1, p[0], c), p[1]];
    const e: Vec = [lerp(C.x1, q[0], c), q[1]];
    return c < 0.01
      ? cut(flat, [C.x1, 0], [1, 0])
      : cut(flat, s, [s[1] - e[1], e[0] - s[0]]);
  };
  let up = 0;
  const tilted = TILTED.map(({ key, m, tint }) => {
    const [lo, hi] = [C.y + mOf(up), C.y + mOf(up + m * pile)];
    up += m * pile;
    return fill(
      key,
      [
        inGround(
          (
            [
              [C.x0 - 2, lo],
              [-0.15, lo],
              [-0.15, hi],
              [C.x0 - 2, hi],
            ] as const
          ).map(turned),
        ),
      ].filter((l) => l.length > 2),
      tint,
    );
  });
  const dike = clamp((laid - 0.75) / 0.25);
  const height = mOf(LEVEL.reduce((s, l) => s + l.m, 0)) * into(t, 2);
  let low = C.y;
  const level = LEVEL.flatMap(({ key, m, tint }) => {
    const [lo, hi] = [low, Math.min(low + mOf(m), C.y + height)];
    low += mOf(m);
    return hi - lo < 1e-3
      ? []
      : [
          fill(
            key,
            [
              [
                [C.x0, lo],
                [wallAt(lo, c), lo],
                [wallAt(hi, c), hi],
                [C.x0, hi],
              ],
            ],
            tint,
          ),
        ];
  });
  const wallLow = wallAt(C.y, c);
  const X = 2.55;
  let mid = C.y;
  const rows = LEVEL.map((l) => {
    const y = mid + mOf(l.m) / 2;
    mid += mOf(l.m);
    return { ...l, y };
  }).toReversed();
  /** Where a line of the words on the right is, with so many gaps over it. */
  const row = (i: number, gaps: number): number =>
    2.6 - i * 0.335 - gaps * 0.07;
  const label = (i: number, to: Vec, says: string): Element[] => [
    pen([[to, [X - 0.1, row(i, 0) + 0.08]]], HUE.line, 0.02, `lead${i}`),
    word(`row${i}`, says, [X, row(i, 0)], 0.25, "left"),
  ];
  return [
    ...part("oldestRock", [
      fill(
        "schist",
        [
          [
            [C.x0, C.bottom],
            [C.x1, C.bottom],
            [C.x1, RIVER_Y],
            [lerp(C.x1, C.river, c), RIVER_Y],
            [wallLow, C.y],
            [C.x0, C.y],
          ],
        ],
        "#6d6a73",
      ),
      pen(
        Array.from({ length: 12 }, (_, i): Vec[] => {
          const x = C.x0 + 0.3 + i * 0.6;
          return [
            [x, C.bottom + 0.06],
            [x + 0.08, -2.2],
            [x - 0.05, -1.5],
          ];
        }),
        "#85828b",
        0.03,
        "upright",
      ),
      soft(
        [
          [
            [-6.5, C.bottom + 0.14],
            [-6.45, -2.3],
            [-6.25, -1.8],
            [-5.95, -1.5],
            [-5.8, -1.9],
            [-5.85, -2.5],
            [-5.75, C.bottom + 0.14],
          ],
        ],
        TINT.feldspar,
        { key: "graniteBody", ...BEHIND },
      ),
    ]),
    ...(laid < 0.01 ? [] : part("tiltedLayers", tilted)),
    ...(dike < 0.01
      ? []
      : part("cutThrough", [
          fill(
            "dikeShape",
            [
              [
                [-4.35, C.bottom],
                [-4.15, C.bottom],
                [lerp(-4.15, -3.72, dike), lerp(C.bottom, C.y, dike)],
                [lerp(-4.35, -3.92, dike), lerp(C.bottom, C.y, dike)],
              ],
            ],
            TINT.basaltDark,
          ),
        ])),
    ...(level.length === 0 ? [] : part("levelLayers", level)),
    ...(c < 0.5
      ? []
      : part(
          "theRiver",
          [
            dots([[C.river + 0.14, RIVER_Y + 0.05, 0.09]], HUE.water, {
              key: "riverWater",
              ...BEHIND,
            }),
            word(
              "riverSays",
              "the Colorado",
              [C.river + 0.22, RIVER_Y - 0.36],
              0.25,
              "right",
              "#ffffff",
            ),
          ],
          clamp(c * 2 - 1),
        )),
    ...part(
      "layerNames",
      rows.flatMap((l, i) =>
        label(i, [wallAt(l.y, c) + 0.04, l.y], `${l.ma} · ${l.name}`),
      ),
      comes(t, 2),
    ),
    ...part(
      "missingTime",
      small(
        "says",
        ["Between: over 500 million years of", "which nothing is left here."],
        [X, row(8, 1)],
        HUE.said,
      ),
      comes(t, 2),
    ),
    ...part(
      "tiltedNames",
      [
        ...small(
          "says",
          [
            "1,255 to 1,120 · the tilted layers",
            "about 1,080 · dark rock that came up",
            "molten: it cuts them, so it is younger",
          ],
          [X, row(10, 2)],
          HUE.said,
        ),
      ],
      comes(t, 1),
    ),
    ...part("oldestNames", [
      ...small(
        "says",
        [
          "1,840 to 1,660 · schist, which was mud",
          "and lava, and granite (pink)",
        ],
        [X, row(13, 3)],
        HUE.said,
      ),
    ]),
    ...small(
      "scale",
      [
        "Numbers: million years ago. Thickness is",
        "to scale; the wall is steeper than it is.",
      ],
      [X, row(15, 4)],
    ),
    ...titles("Layers tell time: the Grand Canyon", LAYERS_SAID[saidAt(t)]!),
  ];
}

// ----- How old ----------------------------------------------------------------------------------------------------

export const ATOMS = { across: 20, n: 400, seed: 95 } as const;
/** When each atom changes, in half-lives: by chance, from a fixed seed. */
export const CHANGES_AT: readonly number[] = (() => {
  const next = random(ATOMS.seed);
  return Array.from(
    { length: ATOMS.n },
    () => -libm.log(1 - next()) / Math.LN2,
  );
})();
export const leftAt = (halves: number): number =>
  CHANGES_AT.filter((h) => h > halves).length;
/** Half-lives, in years. */
export const HALF_LIFE = {
  carbon14: 5730,
  potassium40: 1.25e9,
  uranium238: 4.5e9,
} as const;
export const CLOCK_SAID = [
  "Some atoms change by themselves into another kind. Here are 400 that haven't yet.",
  "After one half-life about half of them have changed. Which ones, no one can say.",
  "After another half-life, about half of those that were left.",
  "And half again. The number changed tells how long it has been.",
  "So count both kinds, and you know the age.",
] as const;
function clock({ step: t }: RocksBuild): Element[] {
  const each = 0.265;
  const at = (i: number): Vec => [
    -7.45 + each * ((i % ATOMS.across) + 0.5),
    2.6 - each * (Math.floor(i / ATOMS.across) + 0.5),
  ];
  const of = (left: boolean) =>
    CHANGES_AT.flatMap((h, i) => {
      // An atom changes at once; its color takes a moment, to be seen.
      return h > t === left ? [[...at(i), 0.1] as const] : [];
    });
  const [parents, children] = [of(true), of(false)];
  const tall = 2.1 / ATOMS.n;
  const bx = (n: number): number => -1.55 + n * 0.88;
  return [
    ...part("atomsLeft", [
      dots(parents, HUE.parent, { key: "notYet", ...BEHIND }),
    ]),
    ...(children.length === 0
      ? []
      : part("atomsChanged", [
          dots(children, HUE.child, { key: "changed", ...BEHIND }),
        ])),
    ...part("countNow", [
      word(
        "count",
        `${parents.length} of ${ATOMS.n} left`,
        [-7.45, -3.08],
        0.29,
        "left",
      ),
    ]),
    ...part("halving", [
      ...[0, 1, 2, 3, 4].flatMap((n) => {
        const o = comes(t, n);
        return o <= 0.01
          ? []
          : part(
              `after${n}`,
              [
                fill(
                  "leftBar",
                  [box(bx(n), 0.35, bx(n) + 0.66, 0.35 + leftAt(n) * tall)],
                  HUE.parent,
                ),
                word(
                  "leftSays",
                  String(leftAt(n)),
                  [bx(n) + 0.33, 0.42 + leftAt(n) * tall],
                  0.25,
                  "center",
                ),
              ],
              o,
            );
      }),
      ...[0, 1, 2, 3, 4].map((n) =>
        word(`at${n}`, String(n), [bx(n) + 0.33, 0.02], 0.25, "center"),
      ),
      word("inHalves", "half-lives", [bx(2) + 0.33, -0.3], 0.25, "center"),
    ]),
    ...listed(
      "rockClock",
      "For rocks: slow clocks",
      [
        "Potassium-40: half in 1.25 billion",
        "years. Uranium-238: in 4.5 billion.",
        "Crystals lock them in as they form,",
        "so they date when lava or magma set.",
      ],
      [3.05, 2.3],
      4.4,
      HUE.parent,
    ),
    ...listed(
      "carbonClock",
      "Carbon-14: for what has lived",
      [
        "Half in 5,730 years. Living things",
        "take it in until they die. After",
        "50,000 years about 1 in 400 is left,",
        "too few to count well. It dates wood,",
        "bone and charcoal, and not rock.",
      ],
      [-1.55, -0.92],
      4.35,
      HUE.known,
    ),
    ...listed(
      "notDinosaurs",
      "Not dinosaurs",
      [
        "The last of them died out 66 million",
        "years ago, 11,500 half-lives back: not",
        "one atom is left. Volcanic ash above",
        "and below the bones is dated instead.",
      ],
      [3.05, -0.92],
      4.4,
      HUE.child,
    ),
    word(
      "colorsSay",
      "Orange: not changed yet. Gray: changed, into an atom that stays as it is.",
      [-1.55, -3.08],
      0.25,
      "left",
      HUE.said,
    ),
    ...titles("How old is a rock?", CLOCK_SAID[saidAt(t)]!),
  ];
}

// ----- How a fossil forms -----------------------------------------------------------------------------------------

export const FOSSIL_SAID = [
  "A fish dies, and sinks to the bottom of a lake.",
  "Mud covers it before it is eaten or falls apart. The soft parts rot, the bones stay.",
  "More mud comes. Water leaves minerals in the bones, and the mud turns to rock.",
  "Much later the rock is lifted and worn away, and the edge of a bone shows.",
] as const;
const FISH: Vec = [-2.95, -1.62];
/** The lake's floor at each step. */
export const FLOOR = [-2.05, -0.75, 1.75] as const;
const fishAt = (u: number, v: number): Vec => [
  FISH[0] + u * 1.15,
  FISH[1] + v * 1.15,
];
function fish(t: number): Element[] {
  const flesh = 1 - into(t, 1);
  const turned = into(t, 2);
  const bones = (hue: string, key: string, o: number): Element[] =>
    part(
      key,
      [
        pen(
          [
            [fishAt(-1.0, 0), fishAt(1.28, 0.02)],
            ...Array.from({ length: 13 }, (_, i): Vec[] => {
              const u = -0.82 + i * 0.15;
              const h = 0.36 * (1 - (u + 0.2) * (u + 0.2) * 0.62);
              return [fishAt(u + 0.1, h), fishAt(u, 0), fishAt(u + 0.1, -h)];
            }),
            ...[-0.3, -0.16, -0.02, 0.14, 0.3].map((v): Vec[] => [
              fishAt(1.24, v * 0.35),
              fishAt(1.72, v * 1.35),
            ]),
          ],
          hue,
          0.05,
          "ribsAndSpine",
        ),
        fill(
          "skull",
          [
            [
              fishAt(-1.0, 0.3),
              fishAt(-1.3, 0.2),
              fishAt(-1.62, -0.02),
              fishAt(-1.56, -0.1),
              fishAt(-1.3, -0.2),
              fishAt(-1.0, -0.26),
              fishAt(-0.92, 0),
            ],
          ],
          hue,
        ),
      ],
      o,
    );
  return [
    ...part(
      "softParts",
      [
        soft(
          [
            [
              fishAt(-1.7, -0.03),
              fishAt(-1.25, 0.34),
              fishAt(-0.4, 0.5),
              fishAt(0.5, 0.33),
              fishAt(1.2, 0.1),
              fishAt(1.82, 0.5),
              fishAt(1.68, 0),
              fishAt(1.82, -0.46),
              fishAt(1.2, -0.1),
              fishAt(0.4, -0.34),
              fishAt(-0.5, -0.46),
              fishAt(-1.25, -0.32),
            ],
          ],
          HUE.flesh,
          { key: "fleshShape", ...BEHIND },
        ),
        pen(
          [
            [fishAt(-0.98, 0.3), fishAt(-0.86, 0), fishAt(-0.98, -0.28)],
            [fishAt(-0.6, -0.08), fishAt(-0.3, -0.2), fishAt(-0.58, -0.24)],
          ],
          "#3f5f6d",
          0.04,
          "gillAndFin",
        ),
      ],
      flesh,
    ),
    ...part("theBones", [
      ...bones(HUE.bone, "boneNow", clamp(into(t, 1) * 1.6)),
      ...bones(HUE.stone, "boneStone", turned),
    ]),
    ...(flesh > 0.5
      ? [
          dots([[...fishAt(-1.32, 0.07), 0.05]], INK, {
            key: "fishEye",
            ...BEHIND,
          }),
        ]
      : []),
  ];
}
/** The ground once the rock is lifted and worn: from high on the left to the fossil's tail. */
const HILL: readonly Vec[] = [
  [-7.45, 1.55],
  [-5.6, 1.2],
  [-3.9, 0.1],
  [-2.4, -0.55],
  [-1.02, -1.02],
  [-0.9, -2.08],
  [0.3, -2.3],
  [2.0, -2.45],
];
const TEST_Y = [2.35, 0.67, -0.67, -2.35] as const;
export const TESTS = [
  {
    key: "notEaten",
    name: "It must not be eaten, or fall apart",
    says: [
      "Most bodies are eaten, or rot. Of bones left",
      "in the open in Kenya, most had crumbled",
      "beyond knowing in 10 to 15 years.",
    ],
  },
  {
    key: "buriedSoon",
    name: "It must be buried soon",
    says: [
      "Soft parts go fast: in a test, a sea worm's",
      "muscles were gone within 8 days.",
    ],
  },
  {
    key: "turnedToStone",
    name: "Minerals must come in",
    says: [
      "They fill the pores of a bone, or take the",
      "place of what dissolves, over hundreds to",
      "thousands of years. It is then partly stone.",
    ],
  },
  {
    key: "foundAgain",
    name: "It must come up, and be seen",
    says: [
      "Most fossils are still in the ground, or have",
      "worn away before anyone came by.",
    ],
  },
] as const;
function fossil({ step: t }: RocksBuild): Element[] {
  const floor =
    t <= 1
      ? lerp(FLOOR[0], FLOOR[1], into(t, 1))
      : lerp(FLOOR[1], FLOOR[2], into(t, 2));
  const up = into(t, 3);
  const hard = into(t, 2);
  const [x0, x1] = [-7.45, 2.0];
  const topAt = (x: number): number => {
    const i = Math.max(
      1,
      HILL.findIndex((p) => p[0] >= x),
    );
    const [a, b] = [HILL[i - 1]!, HILL[i]!];
    return Math.min(
      floor,
      lerp(floor, lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0])), up),
    );
  };
  const bed = (lo: number, hi: number): Vec[] => {
    const xs = [
      ...Array.from({ length: 48 }, (_, i) => lerp(x0, x1, i / 47)),
      ...HILL.map(([x]) => x),
    ].sort((a, b) => a - b);
    const under: Vec[] = [
      [x0, -2.95],
      [x1, -2.95],
      ...xs.toReversed().map((x): Vec => [x, topAt(x)]),
    ];
    return cut(cut(under, [0, hi], [0, 1]), [0, lo], [0, -1]);
  };
  const beds = [-2.95, -2.05, -0.75, -0.25, 0.25, 0.75, 1.25, 1.75];
  return [
    ...(up > 0.99
      ? []
      : part(
          "lakeWater",
          [fill("waterShape", [box(x0, FLOOR[0] - 0.1, x1, 2.55)], HUE.water)],
          1 - up,
        )),
    ...part("mudLayers", [
      ...beds
        .slice(1)
        .flatMap((hi, i) =>
          floor <= beds[i]! + 1e-3
            ? []
            : [
                fill(
                  `bed${i}`,
                  [bed(beds[i]!, Math.min(hi, floor))],
                  i % 2 === 0 ? HUE.mud : "#bba47f",
                ),
              ],
        ),
    ]),
    ...part("theFish", fish(t)),
    ...part(
      "rockNow",
      [word("rockSays", "rock", [-6.75, -2.6], 0.25, "center", INK)],
      hard,
    ),
    ...(hard > 0.5
      ? []
      : part(
          "mudNow",
          [word("mudSays", "mud", [-6.75, -2.6], 0.25, "center", INK)],
          1 - hard * 2,
        )),
    ...TESTS.flatMap(({ key, name, says }, i) =>
      listed(key, name, says, [2.35, TEST_Y[i]!], 5.1, HUE.stone, comes(t, i)),
    ),
    word(
      "fewMake",
      "Many are lost at each step, so few living things leave a fossil.",
      [-7.45, -3.3],
      0.27,
      "left",
    ),
    ...titles("How a fossil forms", FOSSIL_SAID[saidAt(t)]!),
  ];
}

// ----- Not only bones, and how few --------------------------------------------------------------------------------

export const TRACES_SAID = [
  "A fossil is any trace of ancient life, and most aren't bones.",
  "Very few living things leave one. Tyrannosaurus is a well counted case.",
  "And most kinds have left none that we know. How many is a rough guess.",
] as const;
const CELLS: readonly Square[] = Array.from({ length: 6 }, (_, i) => {
  const x = -7.45 + (i % 3) * 2.45;
  const y = 2.62 - Math.floor(i / 3) * 2.72;
  return [x, y - 1.75, x + 2.25, y] as const;
});
/** Of the kinds of mammals of 23 to 5 million years ago, how many in 100 are known, and between what (Žliobaitė and Fortelius 2021). */
export const KNOWN = { guess: 4, from: 2, to: 10 } as const;
function picture(key: string, [x0, y0, x1, y1]: Square): Element[] {
  const at = (u: number, v: number): Vec => [
    lerp(x0, x1, 0.5 + u / 2.25),
    lerp(y0, y1, 0.5 + v / 1.75),
  ];
  const ps = (...l: readonly (readonly [number, number])[]): Vec[] =>
    l.map(([u, v]) => at(u, v));
  switch (key) {
    case "shellFossil": {
      const fan = (cx: number, s: number): Vec[] => [
        at(cx, -0.5),
        ...Array.from({ length: 19 }, (_, i) => {
          const a = -0.35 + (i / 18) * (Math.PI + 0.7);
          return at(cx + s * 0.46 * libm.cos(a), 0.05 + 0.44 * libm.sin(a));
        }),
      ];
      const ribs = (cx: number, s: number): Vec[][] =>
        [0.35, 0.95, 1.57, 2.2, 2.8].map((a) => [
          at(cx, -0.46),
          at(cx + s * 0.42 * libm.cos(a), 0.05 + 0.4 * libm.sin(a)),
        ]);
      return [
        fill("shellShape", [fan(-0.53, 1)], TINT.shell),
        pen(ribs(-0.53, 1), TINT.shellToo, 0.03, "shellRibs"),
        fill("mold", [fan(0.55, -1)], "#8d8069"),
        pen(ribs(0.55, -1), TINT.lime, 0.03, "moldRibs"),
      ];
    }
    case "footprint": {
      // Three toes and a heel, twice: a two-legged walker going up.
      const print = (cx: number, cy: number): Vec[][] => [
        ...[-0.62, 0, 0.62].map((d, k): Vec[] => {
          const a = Math.PI / 2 - d;
          const [c, v] = [libm.cos(a), libm.sin(a)];
          const long = k === 1 ? 0.5 : 0.4;
          return [
            at(cx - v * 0.075, cy + c * 0.075),
            at(cx + c * long * 0.6 - v * 0.07, cy + v * long * 0.6 + c * 0.07),
            at(cx + c * long, cy + v * long),
            at(cx + c * long * 0.6 + v * 0.07, cy + v * long * 0.6 - c * 0.07),
            at(cx + v * 0.075, cy - c * 0.075),
          ];
        }),
        [
          at(cx - 0.1, cy + 0.06),
          at(cx + 0.1, cy + 0.06),
          at(cx + 0.06, cy - 0.17),
          at(cx - 0.06, cy - 0.17),
        ],
      ];
      return [
        fill(
          "printShapes",
          [...print(-0.45, -0.5), ...print(0.4, 0.14)],
          "#8a6a45",
        ),
      ];
    }
    case "stoneWood":
      return [
        dots([[...at(0, 0), 0.72]], "#8d4f35", { key: "bark", ...BEHIND }),
        hoops(
          [0.12, 0.22, 0.33, 0.44, 0.55, 0.64].map(
            (r) => [...at(0.03, 0.02), r] as const,
          ),
          "#d9a35f",
          0.045,
          { key: "woodRings" },
        ),
        pen([ps([0.03, 0.02], [0.52, 0.42])], "#e9e2d2", 0.05, "quartzCrack"),
      ];
    case "amberFossil":
      return [
        soft(
          [
            ps(
              [-0.75, -0.1],
              [-0.5, 0.48],
              [0.05, 0.62],
              [0.62, 0.38],
              [0.78, -0.15],
              [0.35, -0.55],
              [-0.35, -0.58],
            ),
          ],
          HUE.amber,
          { key: "amberShape", ...BEHIND },
        ),
        pen(
          [
            ps([-0.1, 0.02], [-0.36, 0.2], [-0.5, 0.02]),
            ps([-0.02, 0.0], [-0.18, 0.28], [-0.3, 0.34]),
            ps([0.06, 0.0], [0.14, 0.28], [0.28, 0.32]),
            ps([-0.1, -0.06], [-0.32, -0.28], [-0.46, -0.24]),
            ps([0.0, -0.06], [-0.06, -0.34], [-0.18, -0.42]),
            ps([0.1, -0.06], [0.24, -0.34], [0.4, -0.36]),
          ],
          HUE.glass,
          0.035,
          "insectLegs",
        ),
        dots(
          [
            [...at(-0.22, 0), 0.075],
            [...at(-0.04, -0.03), 0.095],
            [...at(0.2, -0.04), 0.14],
          ],
          HUE.glass,
          { key: "insect", ...BEHIND },
        ),
      ];
    case "leafPrint":
      return [
        soft(
          [
            ps(
              [-0.8, -0.3],
              [-0.45, 0.25],
              [0.15, 0.42],
              [0.85, 0.3],
              [0.45, -0.2],
              [-0.2, -0.42],
            ),
          ],
          HUE.leaf,
          { key: "leafShape", ...BEHIND },
        ),
        pen(
          [
            ps([-1.0, -0.42], [-0.3, -0.05], [0.8, 0.28]),
            ...[-0.35, -0.02, 0.3].flatMap((u) => [
              ps([u, u * 0.3 + 0.04], [u + 0.22, u * 0.3 + 0.3]),
              ps([u, u * 0.3 + 0.04], [u + 0.3, u * 0.3 - 0.14]),
            ]),
          ],
          "#3f5230",
          0.03,
          "leafVeins",
        ),
      ];
    default:
      return [
        strokes(
          [
            ps([-0.75, 0.78], [-0.7, 0.3], [-0.5, -0.1], [-0.45, -0.55]),
            ps([0.05, 0.78], [0.1, 0.2], [0.4, -0.2], [0.35, -0.62]),
            ps([0.7, 0.78], [0.72, 0.5], [0.85, 0.15]),
          ],
          "#e3cf9f",
          0.16,
          { key: "burrows" },
        ),
      ];
  }
}
export const TRACES = [
  ["shellFossil", "Shell, and its mold", TINT.lime],
  ["footprint", "Footprints", "#c9a877"],
  ["stoneWood", "Wood, now quartz", "#c8b89c"],
  ["amberFossil", "An insect in amber", HUE.paper],
  ["leafPrint", "A leaf's print", "#cbbf9f"],
  ["burrowFossil", "Burrows of worms", "#a98f6c"],
] as const;
function traces({ step: t }: RocksBuild): Element[] {
  const X = 0.35;
  const cell = 0.235;
  const dot = (i: number): readonly [number, number, number] => [
    X + 0.12 + (i % 25) * cell,
    -1.62 - Math.floor(i / 25) * cell,
    0.085,
  ];
  const range = (a: number, b: number) =>
    Array.from({ length: b - a }, (_, i) => dot(a + i));
  return [
    ...TRACES.flatMap(([key, name, ground], i) => {
      const sq = CELLS[i]!;
      return part(key, [
        fill("slab", [box(...sq)], ground),
        ...picture(key, sq),
        word("name", name, [sq[0], sq[1] - 0.34], 0.25, "left"),
      ]);
    }),
    ...listed(
      "howFew",
      "One in 80 million",
      [
        "Of some 2.5 billion grown Tyrannosaurus that ever",
        "lived, about one in 80 million has been found. The",
        "real number could be many times more or fewer.",
      ],
      [X, 2.3],
      7.1,
      HUE.stone,
      comes(t, 1),
    ),
    ...listed(
      "whichKinds",
      "Perhaps 4 kinds in 100",
      [
        "One count of the kinds of mammals of 23 to 5 million",
        "years ago: 2 to 10 in 100 are known. Of elephants' kin it",
        "is nearly all, of apes, monkeys and their kin about 1.",
      ],
      [X, 0.15],
      7.1,
      HUE.known,
      comes(t, 2),
      [
        dots(range(0, KNOWN.guess), HUE.known, {
          key: "knownKinds",
          ...BEHIND,
        }),
        dots(range(KNOWN.to, 100), HUE.unknown, {
          key: "unknownKinds",
          ...BEHIND,
        }),
        dots(range(KNOWN.guess, KNOWN.to), HUE.maybe, {
          key: "maybeKinds",
          ...BEHIND,
        }),
        ...small(
          "about",
          [
            "Green: known. Pale green: known too, if the guess is low.",
            "Of soft things, as worms and jellyfish, far fewer are.",
          ],
          [X, -2.72],
          HUE.said,
        ),
      ],
    ),
    ...titles("Not only bones, and not many", TRACES_SAID[saidAt(t)]!),
  ];
}

// ----- What a mineral is ------------------------------------------------------------------------------------------

/** The hardness scale, softest first. */
export const SCALE = [
  ["talc", "#dfe6da"],
  ["gypsum", "#efe9e2"],
  ["calcite", "#ecd9a8"],
  ["fluorite", "#a78bc9"],
  ["apatite", "#77a89a"],
  ["feldspar", "#dca791"],
  ["quartz", "#c9c6c3"],
  ["topaz", "#e0b25c"],
  ["corundum", "#b2475a"],
  ["diamond", "#cfe4ee"],
] as const;
/** What is dragged across them, and how hard it is. */
export const TOOLS = [
  ["fingernail", 2.5],
  ["copper coin", 3.5],
  ["knife or glass", 5.5],
  ["steel nail", 6.5],
] as const;
export const MINERALS_SAID = [
  "A mineral is a natural solid, one substance, with its atoms in a regular order.",
  "To tell one, try to scratch it. A fingernail marks only the softest two.",
  "A copper coin is a little harder, and marks calcite too.",
  "A knife, or a bit of glass, marks the first five.",
  "A steel nail marks feldspar, and not quartz. Nothing but diamond marks diamond.",
] as const;
export const ROW = {
  x: -7.45,
  w: 1.38,
  apart: 1.502,
  y0: -0.55,
  y1: 0.45,
} as const;
const tileX = (i: number): number => ROW.x + i * ROW.apart;
/** Where on the row something so hard stops. */
export const stopsAt = (hard: number): number => tileX(Math.floor(hard)) - 0.06;
function minerals({ step: t }: RocksBuild): Element[] {
  const S: Vec = [-7.05, 2.35];
  const gap = 0.4;
  return [
    ...part("saltCrystal", [
      pen(
        [0, 1, 2, 3, 4].flatMap((i): Vec[][] => [
          [
            [S[0] + i * gap, S[1]],
            [S[0] + i * gap, S[1] - 3 * gap],
          ],
          ...(i > 3
            ? []
            : [
                [
                  [S[0], S[1] - i * gap] as Vec,
                  [S[0] + 4 * gap, S[1] - i * gap] as Vec,
                ],
              ]),
        ]),
        HUE.line,
        0.03,
        "bonds",
      ),
      ...([0, 1] as const).map((odd) =>
        dots(
          Array.from({ length: 20 }, (_, i) => [i % 5, Math.floor(i / 5)])
            .filter(([a, b]) => (a! + b!) % 2 === odd)
            .map(
              ([a, b]) =>
                [
                  S[0] + a! * gap,
                  S[1] - b! * gap,
                  odd === 0 ? 0.17 : 0.11,
                ] as const,
            ),
          odd === 0 ? HUE.chlorine : HUE.sodium,
          { key: odd === 0 ? "chlorineAtoms" : "sodiumAtoms", ...BEHIND },
        ),
      ),
    ]),
    ...part("whatItIs", [
      head(
        "Salt is one: sodium (violet) and chlorine (green), in turn",
        [-4.9, 2.4],
      ),
      ...small(
        "says",
        [
          "The order goes on through the whole crystal. Quartz and calcite are minerals too, each with its own.",
          "A rock is mostly a mixture of them: granite is quartz, feldspar and mica.",
          "Each mineral has its own hardness, and that helps to tell which one you have.",
        ],
        [-4.9, 2.0],
      ),
    ]),
    ...part(
      "hardnessRow",
      SCALE.flatMap(([name, tint], i) => {
        const x = tileX(i);
        return [
          fill(`${name}Tile`, [box(x, ROW.y0, x + ROW.w, ROW.y1)], tint),
          word(`${name}Name`, name, [x, ROW.y0 - 0.32], 0.25, "left"),
          word(`${name}At`, String(i + 1), [x, ROW.y1 + 0.1], 0.25, "left"),
        ];
      }),
    ),
    ...TOOLS.flatMap(([name, hard], i) => {
      const g = into(t, i + 1);
      const y = ROW.y1 - 0.2 - i * 0.235;
      const end = lerp(ROW.x, stopsAt(hard), g);
      const marks = Array.from({ length: Math.floor(hard) }, (_, k): Vec[] => {
        const [a, b] = [
          tileX(k) + 0.08,
          Math.min(end, tileX(k) + ROW.w - 0.08),
        ];
        return b - a < 0.03
          ? []
          : Array.from({ length: 12 }, (_, j): Vec => [
              lerp(a, b, j / 11),
              y + (j % 2 === 0 ? 0.012 : -0.012),
            ]);
      }).filter((l) => l.length > 0);
      const at = -1.28 - i * 0.36;
      return part(
        `tool${i}`,
        [
          ...(marks.length === 0
            ? []
            : [
                pen(marks, "#6d655d", 0.05, "grooves"),
                pen(
                  marks.map((l) => l.map(([x, v]): Vec => [x, v - 0.035])),
                  HUE.scratch,
                  0.025,
                  "grooveLight",
                ),
              ]),
          fill(
            "reachBar",
            [box(ROW.x, at - 0.02, Math.max(end, ROW.x + 0.05), at + 0.06)],
            HUE.known,
          ),
          word(
            "toolSays",
            `${name}, ${hard}`,
            [stopsAt(hard) + 0.15, at - 0.07],
            0.25,
            "left",
          ),
        ],
        comes(t, i + 1),
      );
    }),
    ...small(
      "scaleSays",
      [
        "Each scratches those to its left, and is scratched by those to its right. The numbers give the order, and not how",
        "much harder one is than the next. Friedrich Mohs chose them.",
      ],
      [-7.45, -2.97],
    ),
    ...titles(
      "What a mineral is, and how to tell one",
      MINERALS_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<RockView, (b: RocksBuild) => readonly Element[]>> =
  { kinds, cycle, ways, crystals, layers, clock, fossil, traces, minerals };
const SILHOUETTE: Readonly<Record<RockView, readonly string[]>> = {
  kinds: ["igneousKind"],
  cycle: ["theLand"],
  ways: ["threeRocks"],
  crystals: ["coolsSlowly", "coolsFast"],
  layers: ["oldestRock"],
  clock: ["atomsLeft"],
  fossil: ["mudLayers"],
  traces: TRACES.map(([k]) => k),
  minerals: ["hardnessRow"],
};
const INKED = [
  "rockFace",
  "landShape",
  "molten",
  "schist",
  "notYet",
  "bed0",
  "slab",
  "quartzTile",
] as const;
export const drawRocks = (b: RocksBuild): Element[] => [
  group(
    { key: "rocksDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const ROCKS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

const joined = (
  all: readonly Readonly<Record<string, Vec>>[],
): Record<string, Vec> =>
  Object.fromEntries(all.flatMap((one) => Object.entries(one)));
/** Where a label for each part ends. */
export function rocksAnchors(b: RocksBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "kinds":
      return joined(
        KINDS.map(({ key }, i) => from(i, { [key]: [COLS[i]! + 1, 2.0] })),
      );
    case "cycle":
      return {
        theLand: [-2.4, -1],
        thePiece: pieceAt(t),
      };
    case "ways":
      return {
        threeRocks: [AT.igneous[0], AT.igneous[1]],
        meltsAndCools: [2.3, 2.72],
        wornAndLaid: [2.3, 1.09],
        heatedAndSqueezed: [2.3, -0.88],
      };
    case "crystals":
      return {
        coolsSlowly: [-5.2, 0.6],
        coolsFast: [-0.4, 0.6],
        sameStuff: [2.5, 2.47],
        noCrystals: [2.5, 0.42],
      };
    case "layers":
      return {
        oldestRock: [-1.4, -2.6],
        ...(into(t, 1) > 0.9 ? { tiltedLayers: [-5.5, -1.1] as Vec } : {}),
        ...(into(t, 1) > 0.99 ? { cutThrough: [-3.95, -1.2] as Vec } : {}),
        ...(into(t, 2) > 0.9 ? { levelLayers: [-5, 0.6] as Vec } : {}),
        ...(into(t, 3) > 0.9
          ? { theRiver: [CANYON.river + 0.14, RIVER_Y + 0.05] as Vec }
          : {}),
      };
    case "clock":
      return {
        atomsLeft: (() => {
          const i = CHANGES_AT.findIndex((h) => h > 4.01);
          const each = 0.265;
          return [
            -7.45 + each * ((i % ATOMS.across) + 0.5),
            2.6 - each * (Math.floor(i / ATOMS.across) + 0.5),
          ] as Vec;
        })(),
        halving: [-1.22, 1.2],
        rockClock: [3.2, 2.67],
        carbonClock: [-1.4, -0.55],
        notDinosaurs: [3.2, -0.55],
      };
    case "fossil":
      return {
        mudLayers: [-6, -2.3],
        theFish: fishAt(0.2, 0),
        ...joined(
          TESTS.map(({ key }, i) =>
            from(i, { [key]: [2.5, TEST_Y[i]! + 0.37] }),
          ),
        ),
      };
    case "traces":
      return {
        ...Object.fromEntries(
          TRACES.map(([key], i): [string, Vec] => [
            key,
            [CELLS[i]![0] + 0.15, CELLS[i]![3] - 0.12],
          ]),
        ),
        ...from(1, { howFew: [X0, 2.67] }),
        ...from(2, { whichKinds: [X0, 0.52] }),
      };
    default:
      return {
        saltCrystal: [-6.25, 1.95],
        hardnessRow: [0.5, 0.2],
        ...joined(
          TOOLS.map((_, i) =>
            from(i + 1, { [`tool${i}`]: [ROW.x + 0.02, -1.26 - i * 0.36] }),
          ),
        ),
      };
  }
}
const X0 = 0.5;

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("kinds")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  igneousKind: MAIN,
  sedimentaryKind: `${MAIN}, from step 1`,
  metamorphicKind: `${MAIN}, at step 2`,
  theLand: IN("cycle"),
  wayAround: `${IN("cycle")} from step 1`,
  thePiece: IN("cycle"),
  pieceNow: IN("cycle"),
  threeRocks: IN("ways"),
  usualCircle: IN("ways"),
  otherWays: `${IN("ways")} from step 1`,
  sameAgain: `${IN("ways")} at step 2`,
  meltsAndCools: IN("ways"),
  wornAndLaid: IN("ways"),
  heatedAndSqueezed: IN("ways"),
  coolsSlowly: IN("crystals"),
  coolsFast: IN("crystals"),
  sameStuff: IN("crystals"),
  noCrystals: IN("crystals"),
  oldestRock: IN("layers"),
  oldestNames: IN("layers"),
  tiltedLayers: `${IN("layers")} from step 1`,
  cutThrough: `${IN("layers")} from step 1`,
  tiltedNames: `${IN("layers")} from step 1`,
  levelLayers: `${IN("layers")} from step 2`,
  layerNames: `${IN("layers")} from step 2`,
  missingTime: `${IN("layers")} from step 2`,
  theRiver: `${IN("layers")} at step 3`,
  atomsLeft: IN("clock"),
  atomsChanged: `${IN("clock")} from step 1`,
  countNow: IN("clock"),
  halving: IN("clock"),
  rockClock: IN("clock"),
  carbonClock: IN("clock"),
  notDinosaurs: IN("clock"),
  lakeWater: `${IN("fossil")} at step 0`,
  mudLayers: IN("fossil"),
  theFish: IN("fossil"),
  softParts: `${IN("fossil")} at step 0`,
  theBones: `${IN("fossil")} from step 1`,
  rockNow: `${IN("fossil")} from step 2`,
  mudNow: `${IN("fossil")} at step 0`,
  ...Object.fromEntries(
    TESTS.map(({ key }, i) => [
      key,
      i === 0 ? IN("fossil") : `${IN("fossil")} from step ${i}`,
    ]),
  ),
  ...Object.fromEntries(TRACES.map(([key]) => [key, IN("traces")])),
  howFew: `${IN("traces")} from step 1`,
  whichKinds: `${IN("traces")} at step 2`,
  saltCrystal: IN("minerals"),
  whatItIs: IN("minerals"),
  hardnessRow: IN("minerals"),
  ...Object.fromEntries(
    TOOLS.map((_, i) => [`tool${i}`, `${IN("minerals")} from step ${i + 1}`]),
  ),
};

const props = z.object({
  asset: z.string().optional(),
  /** "kinds" igneous, sedimentary and metamorphic rock, two of each up close; "cycle" one piece of rock going around, where it is and what it looks like; "ways" every way a rock can become another; "crystals" why slow cooling makes large ones, grown until they meet; "layers" the Grand Canyon through its history, its thicknesses to scale; "clock" 400 atoms, half-lives, and why carbon-14 doesn't date rocks or dinosaurs; "fossil" how a fish becomes one; "traces" shells, prints, wood, amber, and how few living things leave any; "minerals" what one is, and the hardness scale as scratches. */
  shows: z.enum(ROCK_VIEWS).default("kinds"),
  /** "kinds": 0 igneous, 1 sedimentary, 2 metamorphic. "cycle": 0 granite deep down, 1 in the open, 2 sandstone, 3 quartzite, 4 magma. "ways": 0 the usual circle, 1 the other ways, 2 to its own kind. "crystals": 0 they start, 1 they grow, 2 solid. "layers": 0 the oldest rock, 1 tilted layers, 2 level ones, 3 the canyon. "clock": 0 to 4, half-lives. "fossil": 0 it sinks, 1 buried, 2 turned to stone, 3 found. "traces": 0 the kinds, 1 how few bodies, 2 how few species. "minerals": 0 what one is, 1 a fingernail, 2 a coin, 3 a knife, 4 a steel nail. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): RocksBuild {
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

export const Rocks = component({
  describe:
    "Rocks and fossils: three kinds of rock up close, the rock cycle, crystals growing, the Grand Canyon's layers, how old rocks are, how a fossil forms, and what a mineral is.",
  props,
  presets: "asset",
  render: (p: Props) => drawRocks(buildOf(p)),
  anchors: (p: Props) => rocksAnchors(buildOf(p)),
  bounds: () => ROCKS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawRocks(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
