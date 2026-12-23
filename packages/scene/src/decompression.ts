/**
 * Why divers get the bends: a diver under water, and a close look at the
 * nitrogen in the body. Under pressure more of the nitrogen in breathed
 * air dissolves in blood and tissue; "course" goes down with it, stays,
 * then comes up two ways from the one dive, slowly with a stop and too
 * fast, and shows where bubbles hurt and how a chamber and oxygen treat
 * them (notebooks/assets.md, "Why divers get the bends").
 *
 * The counts are worked out, not drawn by eye: the gas law says how much
 * a tissue holds at a pressure, and it goes half of the way there in each
 * of its half times. No depth here has a time beside it.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import { TAU, dots, facets, spoke, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { HUES as WATER, borrowed } from "./cycle-place.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Person } from "./person.ts";
import { eased } from "./photosynthesis.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- The dive, and the nitrogen it leaves --------------------------------------------------------

export const LAST = 7;
/** How deep the dive goes, in meters, and where the slow way up stops. */
export const DEEP = 30;
export const STOP = 5;
/** Sea water adds one atmosphere for each of these many meters (NOAA: 10.06). */
export const PER_ATM = 10;
/** The pressure in the chamber, in atmospheres. */
export const CHAMBER = 2.8;
export const WAYS = ["slow", "fast"] as const;
export type Way = (typeof WAYS)[number];

export const depthAt = (way: Way, c: number): number =>
  way === "slow"
    ? DEEP * eased(c, 0.05, 0.9) -
      (DEEP - STOP) * eased(c, 2.05, 2.75) -
      STOP * eased(c, 3.1, 3.6)
    : DEEP * (eased(c, 0.05, 0.9) - eased(c, 2.05, 2.75));
/** The pressure on the body, in atmospheres. */
export const pressureAt = (way: Way, c: number): number =>
  1 +
  depthAt(way, c) / PER_ATM +
  (way === "fast" ? (CHAMBER - 1) * eased(c, 5.2, 5.9) : 0);
/** The nitrogen breathed, as the pressure of the air that would hold it: none in oxygen. */
export const breathedAt = (way: Way, c: number): number =>
  pressureAt(way, c) * (way === "fast" ? 1 - eased(c, 6.05, 6.4) : 1);

/** How many of the tissue's half times go by from each count to the next. */
const PASSES: Readonly<Record<Way, readonly number[]>> = {
  slow: [0.4, 2, 1.2, 1.6, 0.4, 0, 0],
  fast: [0.4, 2, 0.05, 0.28, 0.05, 0.05, 2.65],
};
const FINE = 64;
const HELD: Readonly<Record<Way, readonly number[]>> = (() => {
  const of = (way: Way): number[] => {
    const out = [1];
    for (let i = 0; i < LAST * FINE; i++) {
      const to = breathedAt(way, (i + 0.5) / FINE);
      const left = libm.pow(0.5, PASSES[way][Math.floor(i / FINE)]! / FINE);
      out.push(to + (out[i]! - to) * left);
    }
    return out;
  };
  return { slow: of("slow"), fast: of("fast") };
})();
/** The nitrogen in the tissue, as a multiple of what it holds at the surface. */
export function heldAt(way: Way, c: number): number {
  const x = clamp(c / LAST) * LAST * FINE;
  const i = Math.min(Math.floor(x), LAST * FINE - 1);
  return lerp(HELD[way][i]!, HELD[way][i + 1]!, x - i);
}

/** The dots at the surface: three parts of the lens are tissue and one is blood. */
export const TISSUE = 12;
export const BLOOD = 4;
/** The bubbles of the fast way up: where, how late each is, how many of the tissue's dots come out into it in all, and how many have at 3, just at the surface. The last is in the blood. */
export const NESTS: readonly (readonly [Vec, number, number, number])[] = [
  [[-0.42, 0.42], 0, 7, 3],
  [[0.46, 0.34], 0.12, 7, 2],
  [[0.12, -0.7], 0.24, 7, 0],
  [[0.1, -0.13], 0.4, 4, 0],
];
export const bubbledAt = (way: Way, c: number, nest: number): number =>
  way === "slow"
    ? 0
    : lerp(
        NESTS[nest]![3] * eased(c, 2.6 + NESTS[nest]![1], 2.95),
        NESTS[nest]![2],
        eased(c, 3.05 + NESTS[nest]![1], 3.55 + NESTS[nest]![1]),
      ) *
      (1 - eased(c, 6.1, 6.7 + 0.5 * NESTS[nest]![1]));

/** A bubble's radius: its gas fills less room under more pressure. */
const ONE = 0.108;
export const radiusOf = (n: number, atm: number): number =>
  ONE * libm.cbrt(n / atm);

// ----- Colors ------------------------------------------------------------------------------------------

export const HUE = {
  slow: "#1f8a7a",
  fast: "#d8552b",
  suit: "#39424c",
  nitrogen: WATER.N,
  tissue: "#f3d3c4",
  cell: "#eabfae",
  blood: "#e58a86",
  wall: "#b8504f",
  red: "#c94a4a",
  bubble: "#ffffff",
  rim: "#6d8794",
  skin: "#e3b38c",
  hurt: "#f0741c",
  nerve: "#7b4fb0",
  oxygen: "#3f9b57",
  steel: "#8b98a1",
  steelDark: "#5d6870",
  room: "#dfe7ea",
  ink: "#17354a",
} as const;

const n3 = (v: number): number => Math.round(1000 * v) / 1000;
const fading = (u: number): { opacity?: number } =>
  u >= 1 ? {} : { opacity: n3(u) };
const FAINT = 0.03;
const shown = (
  key: string,
  u: number,
  els: () => readonly Element[],
  extra: Record<string, unknown> = {},
): Element[] =>
  u <= FAINT ? [] : [group({ key, ...extra, ...fading(u) }, els())];

// ----- The water, and the diver -------------------------------------------------------------------------

/** The left of the picture: the sea, then the body, then the chamber. */
const PANEL = { x0: -6.9, x1: -1.5, y0: -3.35, y1: 2.85 } as const;
const SEA_PANEL = P.rect(
  PANEL.x0,
  PANEL.y0,
  PANEL.x1 - PANEL.x0,
  PANEL.y1 - PANEL.y0,
  0.18,
);
const SURFACE = 2.05;
const BY = 0.148;
export const depthY = (m: number): number => SURFACE - BY * m;
const LANE: Readonly<Record<Way, number>> = { slow: -4.15, fast: -2.35 };
const TALL = 0.42;

/** Points round a circle, from one part of a turn to another. */
const arc = (c: Vec, r0: number, a: number, b: number): Vec[] =>
  Array.from({ length: 25 }, (_, i): Vec =>
    spoke(c, r0, lerp(a, b, i / 24) * TAU),
  );
/** A diver in a wetsuit, upright and facing right, a tank on the back: the library's person, with the gear sketched on. */
const diver = (suit: string): Element[] => [
  // The tank, behind the shoulders.
  path(P.rect(-0.66, -0.12, 0.32, 1.02, 0.15), {
    key: "tank",
    fill: HUE.steel,
    stroke: null,
  }),
  facets(
    [-0.17, 0.12].map((x): Vec[] => [
      [x - 0.1, -1.42],
      [x + 0.12, -1.42],
      [x + 0.2, -2.16],
      [x + 0.02, -2.24],
      [x - 0.16, -2.16],
    ]),
    "#23282e",
    { key: "fins" },
  ),
  group(
    { key: "person" },
    borrowed(`diver ${suit}`, Person, {
      pose: "stand",
      facing: "right",
      hair: "none",
      skin: "medium",
      color: suit,
      pants: suit,
      joints: { armR: 26, elbowR: 46 },
    }),
  ),
  facets(
    [
      [
        ...arc([0, 1.2], 0.375, 0.11, 0.83),
        ...arc([0.2, 1.17], 0.27, 0.75, 0.25),
      ],
    ],
    mix(suit, "#1d232a", 0.35),
    { key: "hood" },
  ),
  strokes(
    [
      through(
        [
          [0.27, 1.02],
          [0.22, 0.84],
          [-0.12, 0.78],
          [-0.46, 0.92],
        ],
        6,
      ),
    ],
    "#23282e",
    0.07,
    { key: "hose" },
  ),
  dots([[0.29, 1.03, 0.09]], "#23282e", { key: "regulator" }),
  path(P.rect(0.05, 1.13, 0.34, 0.23, 0.08), {
    key: "mask",
    fill: "#a9dcec",
    stroke: null,
  }),
];

/** How far a diver has turned level: near the bottom only. */
const levelAt = (way: Way, c: number): number =>
  smoothstep(clamp((depthAt(way, c) - (DEEP - 9)) / 9));
/** Where a diver is: the middle, and the turn in degrees. */
function lie(way: Way, c: number): { readonly at: Vec; readonly turn: number } {
  // Level on the bottom, head up on the way down and up, afloat at the surface.
  const level = levelAt(way, c);
  return {
    at: [
      lerp(-3.25, LANE[way], eased(c, 2, 2.4)),
      depthY(depthAt(way, c)) - 1.1 * TALL * (1 - level) + 0.2 * TALL * level,
    ],
    turn: -84 * level - 6,
  };
}
function swimmer(way: Way, c: number): Element {
  const { at, turn } = lie(way, c);
  return group(
    {
      key: way === "slow" ? "diver" : "fastDiver",
      at,
      scale: TALL,
      rotate: turn,
    },
    diver(mix(HUE.suit, HUE[way], eased(c, 2, 2.4))),
  );
}

/** Breaths let out, rising from the mouth: how far off, and how large. */
const PUFFS: readonly (readonly [number, number, number])[] = [
  [0.34, 0.14, 0.09],
  [0.44, 0.36, 0.11],
  [0.35, 0.6, 0.13],
];

/** The depth a diver is at, which is the head's: a dot on the scale, and dashes to the head once it is under. */
const DASH = 0.12;
const marks = (c: number): Element[] => {
  const x = PANEL.x0 + 1.8;
  const of = (way: Way): Element => {
    const y = depthY(depthAt(way, c));
    const under = clamp(depthAt(way, c) / 2);
    const { at } = lie(way, c);
    const far = at[0] + 1.2 * TALL * levelAt(way, c) - x;
    return group({ key: `${way}Depth` }, [
      ...shown("dashes", under, () => [
        strokes(
          Array.from({ length: Math.ceil(far / (2 * DASH)) }, (_, i): Vec[] => [
            [x + 2 * i * DASH, y],
            [x + Math.min((2 * i + 1) * DASH, far), y],
          ]),
          "#ffffff",
          0.04,
          { key: "level" },
        ),
      ]),
      dots([[x, y, 0.085]], "#ffffff", { key: "pointer" }),
    ]);
  };
  return [
    group({ key: "headDepth" }, [
      ...(c <= 2.02 ? [] : [of("fast")]),
      of("slow"),
    ]),
  ];
};

function sea(c: number, u: number): Element[] {
  const { x0, x1, y0 } = PANEL;
  return shown("sea", u, () => [
    group({ key: "scene", clip: SEA_PANEL }, [
      path(SEA_PANEL, { key: "sky", fill: "#cfe5ee", stroke: null }),
      path(P.rect(x0, y0, x1 - x0, SURFACE - y0), {
        key: "water",
        fill: {
          gradient: "linear",
          from: [0, SURFACE],
          to: [0, y0],
          stops: ["#8cc6da", "#3f7fa6"],
        },
        stroke: null,
      }),
      strokes(
        [
          Array.from({ length: 60 }, (_, i): Vec => {
            const x = lerp(x0, x1, i / 59);
            return [x, SURFACE + 0.035 * libm.sin(5.2 * x)];
          }),
        ],
        "#ffffff",
        0.05,
        { key: "surface" },
      ),
      facets(
        [
          [
            ...through(
              [
                [x0, y0 + 0.3],
                [x0 + 1.4, y0 + 0.42],
                [x0 + 3, y0 + 0.28],
                [x0 + 4.4, y0 + 0.4],
                [x1, y0 + 0.3],
              ],
              8,
            ),
            [x1, y0],
            [x0, y0],
          ],
        ],
        "#b9a67f",
        { key: "bed" },
      ),
      group(
        { key: "depths" },
        [0, 10, 20, 30].flatMap((m) => [
          ...(m === 0
            ? []
            : [
                strokes(
                  [
                    [
                      [x0 + 1.72, depthY(m)],
                      [x1, depthY(m)],
                    ],
                  ],
                  "#ffffff",
                  0.02,
                  { key: `line${m}`, opacity: 0.4 },
                ),
              ]),
          word(
            `depth${m}`,
            `${m} m`,
            [x0 + 0.72, depthY(m) + (m === 0 ? -0.26 : 0)],
            0.25,
            "right",
            HUE.ink,
          ),
          word(
            `pressure${m}`,
            `${1 + m / PER_ATM} atm`,
            [x0 + 0.92, depthY(m) + (m === 0 ? -0.26 : 0)],
            0.25,
            "left",
            HUE.ink,
          ),
        ]),
      ),
      ...shown("wayUp", eased(c, 2.35, 2.6), () =>
        WAYS.map((way) => {
          const from = depthY(DEEP) - 0.02;
          const to = depthY(depthAt(way, c)) - 3.5 * TALL;
          return group({ key: `${way}Way` }, [
            ...(to - from < 0.1
              ? []
              : [
                  strokes(
                    [
                      [
                        [LANE[way], from],
                        [LANE[way], to],
                      ],
                    ],
                    "#ffffff",
                    0.05,
                    { key: "trail", opacity: 0.75 },
                  ),
                ]),
            word(
              `${way}Said`,
              way === "slow" ? "slowly" : "too fast",
              [LANE[way], depthY(DEEP) - 0.28],
              0.27,
              "center",
              "#ffffff",
            ),
          ]);
        }),
      ),
      ...shown("stop", eased(c, 2.5, 2.8) * (1 - eased(c, 3.1, 3.4)), () => [
        word(
          "stopSaid",
          "a stop",
          [LANE.slow - 0.3, depthY(STOP) + 0.2],
          0.27,
          "right",
          HUE.ink,
        ),
      ]),
      ...marks(c),
      ...(c <= 2.02 ? [] : [swimmer("fast", c)]),
      swimmer("slow", c),
      ...shown("breathedOut", eased(c, 2.6, 2.9), () => {
        const y = depthY(depthAt("slow", c)) - 0.02;
        const puffs = PUFFS.map(([a, b, r0]): readonly [Vec, number] => [
          [LANE.slow + a, y + b],
          r0,
        ]);
        return [
          dots(
            puffs.map(([q, r0]) => [...q, r0]),
            "#ffffff",
            { key: "breath", opacity: 0.7 },
          ),
          dots(
            puffs.flatMap(([[a, b], r0]) => [
              [a - 0.4 * r0, b - 0.12 * r0, 0.042],
              [a + 0.42 * r0, b + 0.2 * r0, 0.042],
            ]),
            HUE.nitrogen,
            { key: "gone" },
          ),
        ];
      }),
    ]),
  ]);
}

// ----- The lens --------------------------------------------------------------------------------------------

/** The blood vessel across it: its middle line and half its bore. */
const vesselY = (x: number): number => -0.2 + 0.09 * libm.sin(2.1 * x + 0.6);
const BORE = 0.17;
/** Where the red cells are in it. */
const RED: readonly Vec[] = [-0.78, -0.22, 0.4, 0.86].map((x) => [
  x,
  vesselY(x) + 0.03 * libm.cos(9 * x),
]);
const RIM = 0.965;

/** Places far from one another, so that any first few of them are spread through the whole. */
function spread(
  n: number,
  salt: number,
  free: (p: Vec, i: number) => boolean,
): Vec[] {
  const out: Vec[] = [];
  let k = 0;
  while (out.length < n) {
    let best: Vec = [0, 0];
    let far = -1;
    for (let i = 0; i < 40;) {
      k++;
      const a = hashed(k, salt) * TAU;
      const p = spoke([0, 0], 0.9 * Math.sqrt(hashed(k, salt + 1)), a);
      if (!free(p, out.length)) {
        continue;
      }
      i++;
      const d = out.reduce(
        (m, q) => Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1])),
        9,
      );
      if (d > far) {
        far = d;
        best = p;
      }
    }
    out.push(best);
  }
  return out;
}
const MOST = 1 + DEEP / PER_ATM;
/** The tissue's first dots, which are there until the chamber, and among them all that go into bubbles. */
const STAYING = 32;
const IN_TISSUE = spread(
  TISSUE * MOST,
  3,
  (p, i) =>
    Math.abs(p[1] - vesselY(p[0])) > BORE + 0.09 &&
    // Those no bubble takes in stay clear of where the bubbles will be.
    (i < STAYING ||
      NESTS.every(([q]) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.3)),
);
const flowing = (p: Vec): boolean =>
  Math.abs(p[1] - vesselY(p[0])) < BORE - 0.045;
/** The blood's: the first few, which are there beside its bubble, clear of it. */
const IN_BLOOD = spread(
  BLOOD * MOST,
  8,
  (p, i) =>
    flowing(p) && Math.abs(p[0] - NESTS[3]![0][0]) > (i < BLOOD ? 0.3 : 0.22),
);
/** The dots each bubble takes in, the nearest first, of those that are there through it all. */
const TAKEN: readonly (readonly number[])[] = (() => {
  const free = new Set(IN_TISSUE.slice(0, STAYING).keys());
  return NESTS.map(([at, , most]) => {
    const near = [...free]
      .sort(
        (a, b) =>
          Math.hypot(IN_TISSUE[a]![0] - at[0], IN_TISSUE[a]![1] - at[1]) -
          Math.hypot(IN_TISSUE[b]![0] - at[0], IN_TISSUE[b]![1] - at[1]),
      )
      .slice(0, most);
    for (const i of near) {
      free.delete(i);
    }
    return near;
  });
})();
/** How much of a dot is drawn: all or none but on the turn, so that a count can be read. */
const whole = (over: number): number => clamp((over - 0.42) / 0.16);
/** Where the dots lie in a bubble, as parts of its radius. */
const PACKED: readonly Vec[] = Array.from({ length: 7 }, (_, i) =>
  i === 0 ? [0, 0] : spoke([0, 0], 0.62, ((i - 1) / 6) * TAU + 0.3),
);
const CELLS: readonly (readonly Vec[])[] = Array.from({ length: 7 }, (_, j) =>
  Array.from({ length: 7 }, (_, i): readonly Vec[] => {
    const at: Vec = [(i - 3) * 0.36 + (j % 2) * 0.18, (j - 3) * 0.31];
    return through(
      Array.from({ length: 6 }, (_, k): Vec =>
        spoke(
          at,
          0.17 + 0.025 * hashed(7 * j + i + k, 5),
          (k / 6) * TAU + TAU / 12,
        ),
      ),
      4,
      true,
    );
  }),
).flat();

/** How many dots are in each bubble, which is what sets its size. */
const insideOf = (way: Way, c: number): number[] =>
  TAKEN.map((own, nest) => {
    const n = bubbledAt(way, c, nest);
    const held = TISSUE * heldAt(way, c);
    return own.reduce((sum, i, k) => sum + clamp(n - k) * whole(held - i), 0);
  });
/** The first dot no bubble takes in, for a label to end on. */
const LOOSE = IN_TISSUE.find((_, i) => !TAKEN.flat().includes(i))!;
/** Plasma with nothing on it, whatever the count: no dot, red cell or bubble. */
const PLASMA = Array.from({ length: 120 }, (_, i): Vec => {
  const x = lerp(-0.8, 0.8, hashed(i, 23));
  return [x, vesselY(x) + 0.12 * (2 * hashed(i, 24) - 1)];
}).reduce((a, b) => (openAt(b) > openAt(a) ? b : a));
function openAt([x, y]: Vec): number {
  const [bx, by] = NESTS[3]![0];
  return Math.min(
    Math.hypot(x - bx, y - by) - 0.17,
    ...IN_BLOOD.map((p) => Math.hypot(p[0] - x, p[1] - y)),
    ...RED.map((p) => Math.hypot(p[0] - x, p[1] - y) - 0.07),
  );
}
/** Tissue with nothing on it, whatever the count. */
const BARE = Array.from({ length: 200 }, (_, i): Vec =>
  spoke([0, 0], 0.5 + 0.4 * hashed(i, 21), (0.5 + 0.5 * hashed(i, 22)) * TAU),
)
  .filter(([x, y]) => y < vesselY(x) - BORE - 0.1)
  .reduce((a, b) => (roomAt(b) > roomAt(a) ? b : a));
function roomAt([x, y]: Vec): number {
  const [bx, by] = NESTS[2]![0];
  return Math.min(
    Math.hypot(x - bx, y - by) - 0.25,
    ...IN_TISSUE.map((p) => Math.hypot(p[0] - x, p[1] - y)),
  );
}

function lens(way: Way, at: Vec, r: number, c: number, u: number): Element[] {
  const held = TISSUE * heldAt(way, c);
  const atm = pressureAt(way, c);
  const carried = BLOOD * breathedAt(way, c);
  const dot = 0.03;
  /** Each dot of the tissue's: where it is, and how much of it is there. */
  const taken = new Map(
    TAKEN.flatMap((own, nest) =>
      own.map((i, k) => [i, [nest, k] as const] as const),
    ),
  );
  const inside = insideOf(way, c);
  const placed = IN_TISSUE.map((home, i): readonly [Vec, number] => {
    const there = whole(held - i);
    const into = taken.get(i);
    // It comes from the blood, and goes back to it.
    const door: Vec = [home[0], vesselY(home[0])];
    const free: Vec = [
      lerp(door[0], home[0], there),
      lerp(door[1], home[1], there),
    ];
    if (into === undefined) {
      return [free, there];
    }
    const [nest, k] = into;
    const n = bubbledAt(way, c, nest);
    const [mid] = NESTS[nest]!;
    const big = radiusOf(inside[nest]!, atm);
    const inIt = clamp(n - k);
    return [
      [
        lerp(free[0], mid[0] + PACKED[k]![0] * big, inIt),
        lerp(free[1], mid[1] + PACKED[k]![1] * big, inIt),
      ],
      there,
    ];
  });
  const cut = Array.from({ length: 41 }, (_, i): Vec => {
    const x = lerp(-1.1, 1.1, i / 40);
    return [x, vesselY(x)];
  });
  const band = (h: number): Vec[] => [
    ...cut.map(([x, y]): Vec => [x, y + h]),
    ...cut.map(([x, y]): Vec => [x, y - h]).reverse(),
  ];
  const some = (all: readonly (readonly [Vec, number])[], key: string) =>
    group({ key }, [
      dots(
        all.filter(([, k]) => k > 0.02).map(([p, k]) => [...p, dot * k]),
        HUE.nitrogen,
        { key: "dots" },
      ),
    ]);
  const bubble = (p: Vec, big: number, key: string): Element =>
    group({ key, at: p }, [
      circle(big, { key: "gas", fill: HUE.bubble, stroke: null }),
      circle(big, { key: "skin", fill: null, stroke: HUE.rim, width: 0.03 }),
      strokes(
        [
          Array.from({ length: 8 }, (_, i): Vec =>
            spoke([0, 0], 0.76 * big, 1.9 + 0.12 * i),
          ),
        ],
        HUE.rim,
        0.02,
        { key: "shine", opacity: 0.5 },
      ),
    ]);
  return shown(
    way === "slow" ? "lens" : "fastLens",
    u,
    () => [
      group({ key: "inside", clip: P.circle(0, 0, 1) }, [
        group({ key: "tissue" }, [
          circle(1, { key: "field", fill: HUE.tissue, stroke: null }),
          facets(CELLS, HUE.cell, { key: "cells" }),
        ]),
        group({ key: "blood" }, [
          facets([band(BORE + 0.035)], HUE.wall, { key: "wall" }),
          facets([band(BORE)], HUE.blood, { key: "plasma" }),
          facets(
            RED.map((p) => oval(p, 0.1, 0.07, 32)),
            HUE.red,
            { key: "redCells" },
          ),
        ]),
        ...(inside.every((n) => n < 0.2)
          ? []
          : [
              group(
                { key: "bubbles" },
                NESTS.flatMap(([p], nest) =>
                  inside[nest]! < 0.2
                    ? []
                    : [
                        bubble(
                          p,
                          radiusOf(inside[nest]!, atm),
                          `bubble${nest}`,
                        ),
                      ],
                ),
              ),
            ]),
        group({ key: "nitrogen" }, [
          some(placed, "inTissue"),
          some(
            IN_BLOOD.map((p, i): readonly [Vec, number] => [
              p,
              whole(carried - i),
            ]),
            "inBlood",
          ),
        ]),
      ]),
      circle(RIM + 0.035, {
        key: "rim",
        fill: null,
        stroke: WATER.steel,
        width: 0.05,
      }),
    ],
    { at, scale: r },
  );
}

// ----- Where it hurts, and the chamber -----------------------------------------------------------------------

/** A figure of the library's put somewhere, and where its parts are then. */
const posed = (at: Vec, k: number, build: Record<string, unknown>) => {
  const on = Person.anchors!(Person.props.parse(build), undefined as never);
  return (name: string): Vec => [
    at[0] + k * on[name]![0],
    at[1] + k * on[name]![1],
  ];
};
const HURT = {
  pose: "stand",
  skin: "medium",
  hair: "short",
  color: "#7e97a8",
  pants: HUE.suit,
  mood: "sad",
};
const HURT_AT: Vec = [-5.55, -0.5];
const HURT_K = 1.72;
const onHurt = posed(HURT_AT, HURT_K, HURT);
const JOINTS = ["shoulderL", "shoulderR", "elbowL", "elbowR"].map(onHurt);
const SPINE: readonly Vec[] = [
  [HURT_AT[0], HURT_AT[1] + 0.84 * HURT_K],
  [HURT_AT[0], HURT_AT[1] - 0.22 * HURT_K],
];
const BRAIN: Vec = [HURT_AT[0], HURT_AT[1] + 1.39 * HURT_K];
/** The brain from in front: two halves with a cleft between, and a fold or two in each. */
const onBrain = (side: number, pts: readonly Vec[]): Vec[] =>
  pts.map(([x, y]): Vec => [BRAIN[0] + side * x, BRAIN[1] + y]);
const HALVES: readonly (readonly Vec[])[] = [-1, 1].map((side) =>
  through(
    onBrain(side, [
      [0.015, -0.06],
      [0.015, 0.19],
      [0.12, 0.225],
      [0.24, 0.19],
      [0.34, 0.11],
      [0.39, 0.01],
      [0.36, -0.06],
      [0.25, -0.08],
      [0.12, -0.05],
    ]),
    5,
    true,
  ),
);
const FOLDS: readonly (readonly Vec[])[] = [-1, 1].flatMap((side) => [
  through(
    onBrain(side, [
      [0.09, 0.05],
      [0.14, 0.12],
      [0.22, 0.1],
    ]),
    5,
  ),
  through(
    onBrain(side, [
      [0.18, 0.01],
      [0.25, 0.04],
      [0.32, 0],
    ]),
    5,
  ),
]);

const body = (u: number): Element[] =>
  shown("body", u, () => [
    group(
      { key: "person", at: HURT_AT, scale: HURT_K },
      borrowed("hurt", Person, HURT),
    ),
    group({ key: "nerves" }, [
      strokes([SPINE], HUE.nerve, 0.11, { key: "cord" }),
      facets(HALVES, HUE.nerve, { key: "brain" }),
      strokes(FOLDS, mix(HUE.nerve, "#ffffff", 0.45), 0.03, { key: "folds" }),
    ]),
    group({ key: "joints" }, [
      dots(
        JOINTS.map((p) => [...p, 0.27]),
        HUE.hurt,
        { key: "ache", opacity: 0.45 },
      ),
      dots(
        JOINTS.map((p) => [...p, 0.12]),
        HUE.hurt,
        { key: "point" },
      ),
    ]),
    strokes(
      [
        [
          [JOINTS[1]![0] + 0.32, JOINTS[1]![1]],
          [-3.95, JOINTS[1]![1]],
        ],
        [
          [BRAIN[0] + 0.42, BRAIN[1]],
          [-3.95, BRAIN[1]],
        ],
      ],
      AXIS,
      0.03,
      { key: "leaders" },
    ),
    word(
      "nervesSaid",
      "brain and spinal cord:",
      [-3.8, BRAIN[1]],
      0.27,
      "left",
    ),
    word(
      "nervesToo",
      "less often, more serious",
      [-3.8, BRAIN[1] - 0.36],
      0.27,
      "left",
    ),
    word(
      "jointsSaid",
      "shoulders and elbows:",
      [-3.8, JOINTS[1]![1]],
      0.27,
      "left",
    ),
    word(
      "jointsToo",
      "pain, most often",
      [-3.8, JOINTS[1]![1] - 0.36],
      0.27,
      "left",
    ),
  ]);

const SHELL = { x0: -6.9, x1: -0.35, y0: -2.05, y1: 1.65 } as const;
const SHELL_PATH = P.rect(
  SHELL.x0,
  SHELL.y0,
  SHELL.x1 - SHELL.x0,
  SHELL.y1 - SHELL.y0,
  1.1,
);
const LYING = {
  pose: "lie",
  facing: "right",
  skin: "medium",
  hair: "short",
  color: "#7e97a8",
  pants: HUE.suit,
};
const LYING_AT: Vec = [-3.45, 0.62];
const LYING_K = 1.42;
const onLying = posed(LYING_AT, LYING_K, LYING);

const chamber = (u: number, breath: number): Element[] =>
  shown("chamber", u, () => {
    const { x0, x1, y0, y1 } = SHELL;
    const mouth = onLying("mouth");
    const bed = LYING_AT[1] - 1.6 * LYING_K;
    return [
      path(SHELL_PATH, {
        key: "shell",
        fill: HUE.steel,
        stroke: null,
      }),
      facets(
        [-5.6, -1.65].map((x): Vec[] => [
          [x - 0.3, y0 + 0.04],
          [x + 0.3, y0 + 0.04],
          [x + 0.42, y0 - 0.4],
          [x - 0.42, y0 - 0.4],
        ]),
        HUE.steelDark,
        { key: "feet" },
      ),
      path(P.rect(x0 + 0.2, y0 + 0.2, x1 - x0 - 0.4, y1 - y0 - 0.4, 0.92), {
        key: "room",
        fill: HUE.room,
        stroke: null,
      }),
      facets(
        [
          [
            [x0 + 0.85, bed],
            [x1 - 0.85, bed],
            [x1 - 0.85, bed - 0.16],
            [x0 + 0.85, bed - 0.16],
          ],
        ],
        HUE.steelDark,
        { key: "bed" },
      ),
      group(
        { key: "patient", at: LYING_AT, scale: LYING_K },
        borrowed("lying", Person, LYING),
      ),
      ...shown("oxygen", breath, () => [
        strokes(
          [
            through(
              [
                [mouth[0], mouth[1] + 0.1],
                [mouth[0] + 0.05, mouth[1] + 0.75],
                [mouth[0] + 0.55, y1 - 0.7],
                [mouth[0] + 0.6, y1 - 0.1],
              ],
              8,
            ),
          ],
          HUE.oxygen,
          0.1,
          { key: "hose" },
        ),
        facets([oval(mouth, 0.2, 0.16, 40)], HUE.oxygen, { key: "mask" }),
        word(
          "oxygenSaid",
          "oxygen",
          [mouth[0] + 0.85, y1 - 0.62],
          0.3,
          "left",
          HUE.ink,
        ),
      ]),
      word(
        "chamberSaid",
        "a chamber, at about 2.8 atm",
        [(x0 + x1) / 2, y0 - 0.72],
        0.27,
      ),
    ];
  });

// ----- The words ----------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  ["at the surface,", "some nitrogen in the body"],
  ["30 m down,", "four times the pressure"],
  ["a longer stay,", "more nitrogen in the tissue"],
  ["two ways up", "from the same dive"],
  ["back at the surface,", "breathed out, or bubbles"],
  ["where bubbles hurt:", "joints, most often"],
  ["pressure again,", "and the bubbles shrink"],
  ["oxygen to breathe,", "and the nitrogen leaves"],
];

/** Where each lens is, and how large: one, then two apart, then one. */
function lenses(c: number): Record<Way, readonly [Vec, number, number]> {
  const apart = eased(c, 2, 2.5) * (1 - eased(c, 4.2, 4.8));
  const y = -0.05;
  return {
    slow: [
      [lerp(2.9, 0.75, apart), y],
      lerp(2.3, 1.9, apart),
      1 - eased(c, 4.2, 4.5),
    ],
    fast: [
      [lerp(2.9, 4.95, apart), y],
      lerp(2.3, 1.9, apart),
      eased(c, 2, 2.15),
    ],
  };
}

function written(c: number): Element[] {
  const said = SAID[Math.floor(c + 0.5)]!;
  const at = lenses(c);
  const two = eased(c, 2.3, 2.6) * (1 - eased(c, 4.2, 4.4));
  const times = (way: Way): string => {
    const n = Math.round(10 * heldAt(way, c)) / 10;
    return n === 1
      ? "the usual nitrogen"
      : `${n.toFixed(1)} times the usual nitrogen`;
  };
  const one = 1 - eased(c, 2, 2.2) + eased(c, 4.6, 4.8);
  const sole: Way = c > 4 ? "fast" : "slow";
  return [
    word("title", said[0], [-6.9, 3.62], 0.34, "left"),
    word("titleToo", said[1], [-6.9, 3.2], 0.34, "left"),
    group({ key: "key" }, [
      dots([[1.62, 3.68, 0.075]], HUE.nitrogen, { key: "swatch" }),
      word("nitrogenSaid", "nitrogen from the air", [1.82, 3.62], 0.27, "left"),
    ]),
    ...shown("one", one, () => [
      word("lensSaid", "tissue and a blood vessel", [2.9, 2.75], 0.27),
      word("times", times(sole), [2.9, -2.85], 0.27),
    ]),
    ...shown("two", two, () =>
      WAYS.flatMap((way) => {
        const x = at[way][0][0];
        return [
          word(
            `${way}Name`,
            way === "slow" ? "slowly, with a stop" : "too fast",
            [x, 2.35],
            0.3,
            "center",
            AXIS,
          ),
          word(`${way}Times`, times(way), [x, -2.42], 0.27),
          word(
            `${way}Fate`,
            way === "slow" ? "few bubbles, or none" : "part of it in bubbles",
            [x, -2.8],
            0.27,
          ),
        ];
      }),
    ),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------------

export interface DecompressionBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

/** How much of each of the left's three pictures there is. */
const seaAt = (c: number): number => 1 - eased(c, 4.1, 4.5);
const bodyAt = (c: number): number =>
  eased(c, 4.5, 4.9) * (1 - eased(c, 5.1, 5.4));
const chamberAt = (c: number): number => eased(c, 5.4, 5.8);

const drawing = (c: number): Element[] => {
  const at = lenses(c);
  return [
    ...sea(c, seaAt(c)),
    ...body(bodyAt(c)),
    ...chamber(chamberAt(c), eased(c, 6, 6.12)),
    ...WAYS.flatMap((way) => lens(way, at[way][0], at[way][1], c, at[way][2])),
    ...written(c),
  ];
};
/** What an outline goes round: the sea or the chamber, and each lens. */
function framesOf(c: number): Element[] {
  const at = lenses(c);
  const solid = { fill: "#000000", stroke: null };
  return [
    ...(seaAt(c) > 0.5 ? [path(SEA_PANEL, { key: "seaFrame", ...solid })] : []),
    ...(chamberAt(c) > 0.5
      ? [path(SHELL_PATH, { key: "shellFrame", ...solid })]
      : []),
    ...WAYS.filter((way) => at[way][2] > 0.5).map((way) =>
      circle(at[way][1], { key: `${way}Frame`, at: at[way][0], ...solid }),
    ),
  ];
}
export const drawDecompression = (b: DecompressionBuild): Element[] => [
  group(
    { key: "decompression", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, [], ["sky", "field", "room"], (color) =>
      silhouetteOf(framesOf(b.course), color),
    ),
  ),
];
export const DECOMPRESSION_BOUNDS: readonly [number, number, number, number] = [
  -7, -3.45, 7, 3.9,
];

/** Where a label for each part ends: in a lens, the one that comes up slowly while it is there. */
export function decompressionAnchors(
  b: DecompressionBuild,
): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawDecompression(b));
  const at = lenses(c);
  const into = (way: Way, [x, y]: Vec): Vec => [
    at[way][0][0] + at[way][1] * x,
    at[way][0][1] + at[way][1] * y,
  ];
  const first: Way = here.has("lens") ? "slow" : "fast";
  // On the chest, or on the hood of the one that lies behind the other.
  const onDiver = (way: Way): Vec => {
    const { at: mid, turn } = lie(way, c);
    const up = way === "slow" ? 0.45 : lerp(0.45, 1.42, levelAt(way, c));
    return spoke(mid, TALL * up, ((90 + turn) / 360) * TAU);
  };
  const y = depthY(depthAt("slow", c));
  const inside = insideOf("fast", c);
  const fullest = inside.indexOf(Math.max(...inside));
  const all: Record<string, Vec> = {
    sea: [PANEL.x1 - 0.35, depthY(17)],
    diver: onDiver("slow"),
    fastDiver: onDiver("fast"),
    breathedOut: [LANE.slow + PUFFS[1]![0], y - 0.02 + PUFFS[1]![1]],
    tissue: into(first, BARE),
    blood: into(first, PLASMA),
    nitrogen: into(first, LOOSE),
    // At its rim, between two of the dots in it.
    bubbles: into(
      "fast",
      spoke(
        NESTS[fullest]![0],
        0.92 * radiusOf(inside[fullest]!, pressureAt("fast", c)),
        0.3 + TAU / 12,
      ),
    ),
    joints: JOINTS[1]!,
    nerves: [SPINE[0]![0], lerp(SPINE[0]![1], SPINE[1]![1], 0.5)],
    chamber: [SHELL.x0 + 0.1, (SHELL.y0 + SHELL.y1) / 2],
    patient: onLying("chest"),
    oxygen: onLying("mouth"),
  };
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}

// ----- Props --------------------------------------------------------------------------------------------

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 is a diver at the surface; 1, just down at 30 m; 2, there longer; 3 and 4, on the way up and up, slowly on the left and too fast on the right; 5, where the bubbles hurt; 6, a chamber's pressure on them; 7, oxygen to breathe there, the nitrogen leaving. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

/** When each part that isn't always there is drawn. */
const SHOWN = {
  sea: '"course" 0 to 4, the dive',
  diver: '"course" 0 to 4, the dive',
  fastDiver: '"course" 3 or 4, on the way up',
  breathedOut: '"course" 3 or 4, on the way up',
  lens: '"course" 0 to 4, the dive',
  fastLens: '"course" from 3, after the split',
  bubbles: '"course" 4 to 6, after coming up too fast',
  stop: '"course" 3, on the way up',
  joints: '"course" 5',
  nerves: '"course" 5',
  chamber: '"course" 6 or 7',
  patient: '"course" 6 or 7',
  oxygen: '"course" 7',
} as const;
function absentOf(b: DecompressionBuild): Record<string, string> {
  const here = drawnKeys(drawDecompression(b));
  return Object.fromEntries(
    Object.entries(SHOWN)
      .filter(([k]) => !here.has(k))
      .map(([k, when]) => [k, `is drawn at ${when}`]),
  );
}

function buildOf(p: Props): DecompressionBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a diver at the surface, to ${LAST}, the nitrogen leaving in a chamber, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const decompressionBuild = (
  given: Record<string, unknown>,
): DecompressionBuild => buildOf(props.parse(given));

export const Decompression = component({
  describe:
    "Why divers get the bends, decompression sickness: nitrogen dissolving in blood and tissue under pressure, then breathed out on a slow way up, or bubbles after coming up too fast.",
  props,
  presets: "asset",
  render: (p: Props) => drawDecompression(buildOf(p)),
  anchors: (p: Props) => decompressionAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => DECOMPRESSION_BOUNDS,
});
