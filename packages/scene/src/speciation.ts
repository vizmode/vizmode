/**
 * How a new species forms: snapping shrimp whose sea was cut in two when
 * the land between the Americas rose. "course" runs from one population
 * across an open strait, by a million years at a time, to a shrimp from
 * each side put in one tank today. The gene of each side changes on its
 * own after the split (notebooks/assets.md, "How a new species forms").
 */

import { silhouetteOf } from "./anatomy.ts";
import { rounded } from "./arthropod.ts";
import { lined } from "./cell-draw.ts";
import { TAU, dots, facets, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { Crustacean } from "./crustacean.ts";
import { borrowed } from "./cycle-place.ts";
import { AXIS, INK, box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { evenly, hashed, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/** Counts 0 to 5 are 5, 4, 3, 2 and 1 million years ago and today; at 6 the two are tried together. */
export const LAST = 6;
export const agoAt = (course: number): number => Math.max(0, 5 - course);
/** When this pair was parted, in millions of years (Silliman and others 2021, table 2: 2.88 to 3.12). */
export const PARTED = 3;
/**
 * How fast the two sides' copies of one gene, COI, come to differ: 1.4% of
 * its letters in a million years, across such pairs (Knowlton and Weigt
 * 1998), drawn as half on each side. What it comes to here is that pace
 * times the years, not a count of this pair, so it is written "about".
 */
export const RATE = 14;
export const LETTERS = 1000;
/** About how many of a thousand letters have changed on each side since the split. */
export const changedAt = (course: number): number =>
  Math.round((RATE / 2) * Math.max(0, PARTED - agoAt(course)) + 1e-9);

/**
 * How high the sea floor between the oceans stands over the sea, drawn: a
 * sill the shallow sea crosses until about 4 million years ago, narrow
 * straits after, and land from 3 on (O'Dea and others 2016).
 */
const ridge = rounded([
  [0, -0.95],
  [1, -0.55],
  [1.8, -0.1],
  [2, 0.32],
  [3, 0.46],
  [5, 0.52],
  [6, 0.52],
]);
export const SEA = 0.85;
export const ridgeAt = (course: number): number => SEA + ridge(course);
/** How well the young still cross, 1 to 0: worse as the way grows too shallow for them. */
export const openAt = (course: number): number =>
  clamp((SEA - ridgeAt(course) - 0.34) / 0.2);
/** How far the two have been brought together, 0 to 1. */
export const triedAt = (course: number): number => clamp(course - 5);

// ----- The place ------------------------------------------------------------------------------------

export const W = 6.4;
export const TOP = 3.42;
const BED = -0.45;
const FLOOR = -2.1;
const PANEL = P.rect(-W, FLOOR, 2 * W, TOP - FLOOR, 0.18);

const HUES = {
  skyHigh: "#86bbdf",
  skyLow: "#d9eaee",
  sea: "#5aa5c4",
  deep: "#3f86ac",
  mud: "#8a7560",
  mudTop: "#a5907a",
  mudDark: "#75624f",
  burrow: "#40342a",
  land: "#6f9d4c",
  landFar: "#8fb491",
  leaf: "#3f7440",
  leafLit: "#5a9350",
  wood: "#6b5544",
  larva: "#fff6df",
  egg: "#e8b53c",
  pacific: "#2465d6",
  caribbean: "#e8641b",
  gene: "#efe7d8",
  letter: "#c9bda8",
  glass: "#eef7fa",
  water: "#9fd0e2",
  snap: "#ffffff",
} as const;

/**
 * The ground from ocean to ocean: flat under each, a broad ridge between,
 * and once that is land a step of mud on each shore, just awash.
 */
const HALF = 1.72;
const STEP = [1.9, 2.48] as const;
const FOOT = 2.85;
export function groundAt(x: number, course: number): number {
  const a = Math.abs(x);
  const top = ridgeAt(course);
  const step = Math.min(top, SEA - 0.16);
  const y =
    a < STEP[0]
      ? lerp(top, step, smoothstep(clamp((a - HALF) / (STEP[0] - HALF))))
      : lerp(step, BED, smoothstep(clamp((a - STEP[1]) / (FOOT - STEP[1]))));
  return y + 0.018 * libm.sin(5.1 * x);
}
const groundLine = (course: number, a = -W, b = W, down = 0): Vec[] =>
  Array.from({ length: 161 }, (_, i): Vec => {
    const x = lerp(a, b, i / 160);
    return [x, groundAt(x, course) - down];
  });

/** Hills beyond the ridge, islands until the land joins them. */
function hills(course: number): Element[] {
  const up = ridgeAt(course) - SEA;
  const foot = Math.max(SEA, ridgeAt(course));
  const at = (x: number, half: number, high: number): Vec[] =>
    through(
      [
        [x - half, foot - 0.05],
        [x - 0.62 * half, foot + 0.4 * high],
        [x - 0.16 * half, foot + 0.95 * high],
        [x + 0.12 * half, foot + high],
        [x + 0.55 * half, foot + 0.45 * high],
        [x + half, foot - 0.05],
      ],
      6,
    );
  const grow = clamp((up + 1.1) / 1.45);
  return [
    group({ key: "hills" }, [
      facets(
        [
          at(-0.72, lerp(0.42, 0.88, grow), lerp(0.22, 0.72, grow)),
          at(0.78, lerp(0.34, 0.84, grow), lerp(0.16, 0.56, grow)),
          at(0.1, lerp(0.2, 0.9, grow), lerp(0.05, 0.4, grow)),
        ],
        HUES.landFar,
        { key: "far" },
      ),
    ]),
  ];
}

/** A red mangrove: a crown on a stem held up by arching roots, each with its foot in the mud, `s` tall. */
function mangrove(key: string, x: number, s: number, course: number): Element {
  const y = groundAt(x, course);
  const at = (px: number, py: number): Vec => [x + s * px, y + s * py];
  const root = (px: number, from: number): Vec[] => {
    const foot = x + s * px;
    return [
      at(0, from),
      at(0.5 * px, from - 0.01),
      at(0.88 * px, 0.62 * from),
      [foot, groundAt(foot, course) - 0.03],
    ];
  };
  const blob = (px: number, py: number, r: number, i: number): Vec[] =>
    Array.from({ length: 11 }, (_, k): Vec => {
      const a = (k / 11) * TAU;
      const q = r * (0.88 + 0.24 * hashed(k, 40 + i));
      return at(px + 1.2 * q * libm.cos(a), py + 0.8 * q * libm.sin(a));
    });
  return group({ key }, [
    strokes(
      [
        root(-0.24, 0.4),
        root(-0.12, 0.3),
        root(0.11, 0.32),
        root(0.24, 0.42),
        [at(0, 0.3), at(0.02, 0.6), at(-0.03, 0.85)],
      ],
      HUES.wood,
      0.055 * s,
      { key: "roots" },
    ),
    soft(
      [
        blob(-0.28, 0.88, 0.25, 1),
        blob(0.27, 0.86, 0.26, 2),
        blob(0, 1.02, 0.29, 3),
      ],
      HUES.leaf,
      { key: "crown" },
    ),
    soft(
      [blob(-0.1, 1.08, 0.17, 4), blob(-0.36, 0.95, 0.12, 5)],
      HUES.leafLit,
      {
        key: "lit",
      },
    ),
  ]);
}
const TREES = [
  [-2.19, 1.08],
  [2.2, 1.1],
] as const;
/** They stand on the shore once there is one. */
const shoredAt = (course: number): number =>
  smoothstep(clamp((course - 1.55) / 0.45));
function mangroves(course: number): Element[] {
  const s = shoredAt(course);
  return s <= 0.02
    ? []
    : [
        group(
          { key: "mangroves" },
          TREES.map(([x, size], i) =>
            mangrove(i === 0 ? "left" : "right", x, size * s, course),
          ),
        ),
      ];
}

// ----- The shrimp --------------------------------------------------------------------------------------

/** The Caribbean one as it was first described, banded, its great claw brown to green and 0.6 to 0.8 as long as its body (Christoffersen 1984), by the library's crustacean. */
const SHRIMP = {
  form: "lobster",
  claws: "crusher",
  markings: "bands",
  color: "#cdbca6",
  accent: "#8d6f74",
  underside: "#e0d5bf",
  clawColor: "#8fa066",
  legs: "#d0a878",
  tail: "#9db4c4",
  antennae: "#cf8a5c",
  proportions: {
    claws: 1.3,
    minor: 0.62,
    rostrum: 0.25,
    antennae: 0.6,
    carapace: 0.95,
    abdomen: 1.1,
    depth: 1.05,
    stalks: 0.5,
  },
} as const;
/** How far its feet are under its middle, as the crustacean is drawn, and its shell over it. */
const FEET = 0.32;
const BODY = 0.33;
/**
 * The crustacean is drawn to be looked at close. Here it is less
 * than half as large, so the points of its outlines that can't be told
 * apart are left out, and six of it are light to carry.
 */
const SPARED = new Map<string, Element[]>();
function spared(facing: "left" | "right", mood: "calm" | "threatened") {
  const name = `snapping shrimp ${facing} ${mood}`;
  const had = SPARED.get(name);
  if (had !== undefined) {
    return had;
  }
  const spare = (els: readonly Element[]): Element[] =>
    els.map((e): Element => {
      if (e.kind === "group") {
        return { ...e, children: spare(e.children) };
      }
      return e.kind === "path" && typeof e.d !== "string"
        ? {
            ...e,
            d: e.d.flatMap((sub): P.Path => {
              const n = P.segmentCount(sub);
              if (n < 9) {
                return [sub];
              }
              const pts = Array.from({ length: n + 1 }, (_, i): Vec => [
                sub.pts[6 * i]!,
                sub.pts[6 * i + 1]!,
              ]);
              return P.polyline(
                sub.closed
                  ? P.simplifiedLoop(pts.slice(0, -1), 0.007)
                  : P.simplified(pts, 0.007),
                sub.closed,
              );
            }),
          }
        : e;
    });
  const made = spare(
    borrowed(name, Crustacean, {
      ...SHRIMP,
      // The great claw on the near side, whichever way it faces.
      major: facing,
      facing,
      mood,
    }),
  );
  SPARED.set(name, made);
  return made;
}
const shrimp = (
  key: string,
  at: Vec,
  size: number,
  facing: "left" | "right",
  mood: "calm" | "threatened",
  extra: Record<string, unknown> = {},
): Element =>
  group(
    { key, at: [at[0], at[1] + FEET * size], scale: size, ...extra },
    spared(facing, mood),
  );

/** The two burrows, and in each a pair: the near one of the two with her eggs. */
export const SIDES = [
  { key: "pacific", x: -4.36, s: -1 },
  { key: "caribbean", x: 4.36, s: 1 },
] as const;
export const SIZE = 0.46;
const DEN = -1.58;
const APART = 1.04;
const burrow = (x: number, s: number): Vec[] => [
  ...through(
    (
      [
        [-1.5, BED - 0.01],
        [-1.66, -0.7],
        [-1.94, -1.1],
        [-1.92, -1.52],
        [-1.6, DEN - 0.1],
        [0, DEN - 0.09],
        [1.6, DEN - 0.1],
        [1.9, -1.46],
        [1.78, -1.02],
        [1, -0.84],
        [-0.3, -0.8],
        [-0.92, -0.78],
        [-1.04, -0.62],
        [-0.98, BED - 0.01],
      ] as const
    ).map(([px, py]): Vec => [x - s * px, py]),
    6,
  ),
];
/** Her eggs, carried under the tail. */
const EGGS: readonly Vec[] = Array.from({ length: 17 }, (_, i): Vec => {
  const a = 2.4 * i;
  const q = Math.sqrt((i + 0.5) / 17);
  return [-0.62 + 0.42 * q * libm.cos(a), -0.12 + 0.13 * q * libm.sin(a)];
});
const eggsOn = (at: Vec, size: number, s: 1 | -1): [number, number, number][] =>
  EGGS.map(([x, y]) => [
    at[0] + s * size * x,
    at[1] + size * (FEET + y),
    0.07 * size,
  ]);
function pair({ key, x }: (typeof SIDES)[number]): Element[] {
  const her: Vec = [x - APART, DEN];
  const him: Vec = [x + APART, DEN];
  return [
    group({ key: `${key}Shrimp` }, [
      shrimp("her", her, SIZE, "right", "calm"),
      group({ key: "eggs" }, [
        dots(eggsOn(her, SIZE, 1), HUES.egg, { key: "eggs" }),
      ]),
      shrimp("him", him, SIZE, "left", "calm"),
    ]),
  ];
}

/** The young, adrift: the way they cross, and where each is on it. */
const CROSS = [
  { lane: 0.3, from: -1 },
  { lane: 0.66, from: 1 },
] as const;
/** The line one lane of them takes over the ridge, from its own side. */
const laneOf = (i: number, course: number): Vec[] => {
  const { lane, from } = CROSS[i]!;
  const deep = SEA - ridgeAt(course);
  const h = SEA - lane * deep;
  const low = h - 0.16 * deep;
  return through(
    [
      [from * 2.7, low],
      [from * 0.9, h],
      [-from * 0.9, h],
      [-from * 2.7, low],
    ],
    8,
  );
};
function larvae(course: number): Element[] {
  const open = openAt(course);
  if (open <= 0) {
    return [];
  }
  return [
    group(
      { key: "larvae", ...(open >= 1 ? {} : { opacity: n3(open) }) },
      CROSS.map(({ from }, i) => {
        const line = laneOf(i, course);
        const end = line.at(-1)!;
        const all = evenly(line, 40);
        return group({ key: i === 0 ? "eastward" : "westward" }, [
          strokes([line], HUES.larva, 0.035, {
            key: "way",
            dash: [0.12, 0.12],
          }),
          facets(
            [
              [
                [end[0] - from * 0.16, end[1] - 0.03],
                [end[0] + from * 0.04, end[1] + 0.1],
                [end[0] + from * 0.04, end[1] - 0.12],
              ],
            ],
            HUES.larva,
            { key: "head" },
          ),
          ...[6, 14, 22, 30].map((k, j) => {
            const p = all[k + Math.round(8 * (course - Math.floor(course)))]!;
            return larva(`young ${j}`, [p[0], p[1]], from);
          }),
        ]);
      }),
    ),
  ];
}
/** A larva, far larger than life: a round head with an eye, and a tail. */
const larva = (key: string, p: Vec, from: number): Element =>
  group({ key }, [
    strokes(
      [
        [
          [p[0], p[1]],
          [p[0] + from * 0.12, p[1] + 0.02],
          [p[0] + from * 0.22, p[1] - 0.04],
        ],
      ],
      HUES.larva,
      0.045,
      { key: "tail" },
    ),
    dots([[p[0], p[1], 0.075]], HUES.larva, { key: "body" }),
    dots([[p[0] - from * 0.03, p[1] + 0.02, 0.022]], INK, { key: "eye" }),
  ]);

// ----- The gene ----------------------------------------------------------------------------------------

export const STRIP = { near: 1.35, far: 6.35, y0: -2.95, y1: -2.3 } as const;
/** Where along the gene each side's letters change, in the order they do. */
export const CHANGES: readonly (readonly number[])[] = SIDES.map((_, side) => {
  const taken: number[] = [];
  for (let i = 0; taken.length < 21 && i < 4000; i++) {
    const n = 14 + Math.floor(hashed(i, 311 + 97 * side) * (LETTERS - 28));
    if (taken.every((t) => Math.abs(t - n) > 17)) {
      taken.push(n);
    }
  }
  return taken;
});
const letterX = (side: number, n: number): number =>
  (side === 0 ? -STRIP.far : STRIP.near) +
  ((n + 0.5) / LETTERS) * (STRIP.far - STRIP.near);
/** The letters that both have from before, a mark for one in twelve. */
const SHARED: readonly number[] = Array.from({ length: 83 }, (_, i) =>
  Math.floor(12 * (i + 0.15 + 0.7 * hashed(i, 5))),
);
const tick = (x: number, w: number, a: number, b: number): Vec[] =>
  box(x - w / 2, a, x + w / 2, b);
function gene(side: number, course: number): Element {
  const { y0, y1 } = STRIP;
  const n = changedAt(course);
  const x0 = letterX(side, -0.5);
  const x1 = letterX(side, LETTERS - 0.5);
  const hue = side === 0 ? HUES.pacific : HUES.caribbean;
  return group({ key: `${SIDES[side]!.key}Gene` }, [
    path(P.rect(x0 - 0.05, y0, x1 - x0 + 0.1, y1 - y0, 0.06), {
      key: "strand",
      fill: HUES.gene,
      stroke: null,
    }),
    facets(
      SHARED.map((s) => tick(letterX(side, s), 0.02, y0 + 0.1, y1 - 0.1)),
      HUES.letter,
      { key: "shared" },
    ),
    ...(n === 0
      ? []
      : [
          facets(
            CHANGES[side]!.slice(0, n).map((s) =>
              tick(letterX(side, s), 0.055, y0, y1),
            ),
            hue,
            { key: "changes" },
          ),
        ]),
  ]);
}

// ----- The test -----------------------------------------------------------------------------------------

const TANK = { half: 1.68, high: 1.24 } as const;
const TRY = 0.44;
const comeAt = (course: number): number =>
  smoothstep(clamp((triedAt(course) - 0.3) / 0.5));
function trial(course: number): Element[] {
  const u = triedAt(course);
  if (u <= 0.02) {
    return [];
  }
  const base = ridgeAt(course) + 0.03;
  const set = smoothstep(clamp(u / 0.35));
  const come = comeAt(course);
  const snap = smoothstep(clamp((u - 0.84) / 0.16));
  const floor = base + 0.1;
  const fade = set >= 1 ? {} : { opacity: n3(set) };
  const mood = come > 0.99 ? "threatened" : "calm";
  const showing = smoothstep(clamp((u - 0.22) / 0.12));
  const faint = showing >= 1 ? {} : { opacity: n3(showing) };
  const tip = floor + 1.02 * TRY + 0.1;
  return [
    group({ key: "tank", ...fade }, [
      path(P.rect(-TANK.half, base, 2 * TANK.half, TANK.high - 0.14, 0.05), {
        key: "water",
        fill: HUES.water,
        stroke: null,
      }),
      facets(
        [box(-TANK.half + 0.03, base + 0.02, TANK.half - 0.03, floor)],
        "#cdbb9a",
        {
          key: "sand",
        },
      ),
      strokes(
        [
          [
            [-TANK.half, base + TANK.high],
            [-TANK.half, base + 0.6],
            [-TANK.half, base],
          ],
          [
            [TANK.half, base + TANK.high],
            [TANK.half, base + 0.6],
            [TANK.half, base],
          ],
          [
            [-TANK.half, base],
            [0, base],
            [TANK.half, base],
          ],
        ],
        HUES.glass,
        0.05,
        { key: "glass" },
      ),
    ]),
    ...(showing <= 0.02
      ? []
      : [
          ...([-1, 1] as const).map((s) =>
            carry(s === -1 ? "eastTrip" : "westTrip", s, base, come),
          ),
          shrimp(
            "fromPacific",
            tripAt(-1, base, come),
            TRY,
            "right",
            mood,
            faint,
          ),
          shrimp(
            "fromCaribbean",
            tripAt(1, base, come),
            TRY,
            "left",
            mood,
            faint,
          ),
        ]),
    ...(snap <= 0.02
      ? []
      : [
          group({ key: "snap", ...(snap >= 1 ? {} : { opacity: n3(snap) }) }, [
            strokes(
              Array.from({ length: 9 }, (_, i): Vec[] => {
                const a = (i / 9) * TAU + 0.35;
                return [
                  [0.13 * libm.cos(a), tip + 0.13 * libm.sin(a)],
                  [0.24 * libm.cos(a), tip + 0.24 * libm.sin(a)],
                ];
              }),
              HUES.snap,
              0.035,
              { key: "rays" },
            ),
            dots([[0, tip, 0.075]], HUES.snap, { key: "bubble" }),
          ]),
        ]),
  ];
}
/** The way each was brought: up from its own sea, over the rim and down to the tank's floor. */
const tripOf = (s: 1 | -1, base: number): Vec[] => {
  const rim = base + TANK.high;
  return evenly(
    through(
      [
        [s * 3.3, 0.3],
        [s * 3.12, 1.4],
        [s * 2.5, rim - 0.02],
        [s * 1.72, rim + 0.12],
        [s * 1.18, rim - 0.12],
        [s * STAND, base + 0.1],
      ],
      10,
    ),
    80,
  );
};
/** Where each stands in it, from the middle. */
const STAND = 0.86;
const tripAt = (s: 1 | -1, base: number, come: number): Vec =>
  tripOf(s, base)[Math.round(80 * come)]!;
/** Its line, in its side's color, as far as the rim. */
function carry(key: string, s: 1 | -1, base: number, come: number): Element {
  const way = tripOf(s, base).filter(
    ([, y], i, all) =>
      i < 40 || y > base + TANK.high - 0.14 || y > all[i - 1]![1],
  );
  const hue = s === -1 ? HUES.pacific : HUES.caribbean;
  const gone = way.slice(0, Math.max(3, Math.round(80 * come) + 1));
  const [q, p] = [gone.at(-3)!, gone.at(-1)!];
  const l = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
  const [dx, dy] = [(p[0] - q[0]) / l, (p[1] - q[1]) / l];
  return group({ key }, [
    strokes([evenly(gone, 24)], hue, 0.06, { key: "way" }),
    facets(
      [
        [
          [p[0] + 0.17 * dx, p[1] + 0.17 * dy],
          [p[0] - 0.12 * dy, p[1] + 0.12 * dx],
          [p[0] + 0.12 * dy, p[1] - 0.12 * dx],
        ],
      ],
      hue,
      { key: "head" },
    ),
  ]);
}
const n3 = (v: number): number => Math.round(1000 * v) / 1000;

// ----- What is written ----------------------------------------------------------------------------------

const NAMES = ["Alpheus colombiensis", "Alpheus estuariensis"] as const;
const yearSaid = (course: number): string => {
  const ago = agoAt(course);
  const s = (Math.round(10 * ago) / 10).toString();
  if (comeAt(course) > 0.99) {
    return "today, in one tank";
  }
  return ago < 0.05 ? "today" : `${s} million years ago`;
};
function written(course: number): Element[] {
  const n = changedAt(course);
  const named2 = clamp((course - 4.6) / 0.4);
  return [
    word("year", yearSaid(course), [-W + 0.24, TOP - 0.56], 0.4, "left", INK),
    word("pacificSaid", "Pacific", [-W + 0.22, 0.36], 0.32, "left", INK),
    word("caribbeanSaid", "Caribbean", [W - 0.22, 0.36], 0.32, "right", INK),
    ...(named2 <= 0.02
      ? []
      : SIDES.map((s, i) =>
          word(
            `${s.key}Name`,
            NAMES[i]!,
            [s.x, FLOOR + 0.13],
            0.25,
            "center",
            "#f6ecd9",
          ),
        )),
    word("differ", n === 0 ? "0" : `about ${2 * n}`, [0, -2.76], 0.46),
    word("differSaid", "letters in 1,000 differ", [0, STRIP.y0 - 0.36], 0.27),
    ...SIDES.map((s, i) =>
      word(
        `${s.key}Changed`,
        n === 0 ? "one gene, the same" : `about ${n} have changed`,
        [s.x + (i === 0 ? -0.3 : 0.3), STRIP.y0 - 0.36],
        0.27,
        "center",
        AXIS,
      ),
    ),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------

export interface SpeciationBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

function drawing({ course }: SpeciationBuild): Element[] {
  const fall = (a: number, b: number, stops: readonly string[]) => ({
    gradient: "linear" as const,
    from: [0, a] as Vec,
    to: [0, b] as Vec,
    stops: [...stops],
  });
  const line = groundLine(course);
  const turf = groundLine(course, -2.6, 2.6).filter(([, y]) => y > SEA + 0.03);
  return [
    group({ key: "scene", clip: PANEL }, [
      path(PANEL, {
        key: "sky",
        fill: fall(TOP, SEA, [HUES.skyHigh, HUES.skyLow]),
        stroke: null,
      }),
      ...hills(course),
      path(P.rect(-W, FLOOR, 2 * W, SEA - FLOOR), {
        key: "sea",
        fill: fall(SEA, BED, [HUES.sea, HUES.deep]),
        stroke: null,
      }),
      group({ key: "land" }, [
        facets([[...line, [W, -3], [-W, -3]]], HUES.mud, { key: "mud" }),
        strokes(
          [0.42, 0.95].map((d) =>
            Array.from({ length: 13 }, (_, i): Vec => {
              const x = lerp(-1.6, 1.6, i / 12) * (1 + 0.42 * (d - 0.42));
              return [
                x,
                Math.min(ridgeAt(course), 1.4) -
                  d -
                  0.09 * libm.cos(1.3 * x + d),
              ];
            }),
          ),
          HUES.mudDark,
          0.03,
          { key: "beds" },
        ),
        strokes([line], HUES.mudTop, 0.07, { key: "top" }),
        ...(turf.length < 3
          ? []
          : [strokes([turf], HUES.land, 0.12, { key: "turf" })]),
      ]),
      ...SIDES.map((s) =>
        group({ key: `${s.key}Burrow` }, [
          facets([burrow(s.x, s.s)], HUES.burrow, { key: "hollow" }),
        ]),
      ),
      ...SIDES.flatMap(pair),
      ...larvae(course),
      ...mangroves(course),
      ...trial(course),
    ]),
    gene(0, course),
    gene(1, course),
    ...written(course),
  ];
}

export const drawSpeciation = (b: SpeciationBuild): Element[] => [
  group(
    { key: "speciation", trueColor: true, scaleWidth: true },
    lined(drawing(b), b.outline, [], ["sky"], (color) =>
      silhouetteOf(
        [path(PANEL, { key: "outline", fill: color, stroke: null })],
        color,
      ),
    ),
  ),
];

export const SPECIATION_BOUNDS: readonly [number, number, number, number] = [
  -6.5, -3.45, 6.5, 3.55,
];

export function speciationAnchors(b: SpeciationBuild): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawSpeciation(b));
  const land = ridgeAt(c);
  /** The front of a shrimp's shell, from where its feet are. */
  const shell = (at: Vec, size: number, faces: 1 | -1): Vec => [
    at[0] + 0.08 * faces * size,
    at[1] + (FEET + BODY) * size,
  ];
  const [west, east] = SIDES.map((s) => s.x) as [number, number];
  const come = comeAt(c);
  const all: Record<string, Vec> = {
    land: [0, land - 0.55],
    larvae: evenly(laneOf(0, c), 40)[14 + Math.round(8 * (c - Math.floor(c)))]!,
    mangroves: [TREES[1][0], groundAt(TREES[1][0], c) + 0.9 * shoredAt(c)],
    pacificBurrow: [west, -0.95],
    caribbeanBurrow: [east, -0.95],
    pacificShrimp: shell([west + APART, DEN], SIZE, -1),
    caribbeanShrimp: shell([east + APART, DEN], SIZE, -1),
    eggs: [west - APART - 0.62 * SIZE, DEN + (FEET - 0.12) * SIZE],
    pacificGene: [-3.8, STRIP.y1 - 0.06],
    caribbeanGene: [3.8, STRIP.y1 - 0.06],
    tank: [TANK.half - 0.2, land + 1.05],
    fromPacific: shell(tripAt(-1, land + 0.03, come), TRY, 1),
    fromCaribbean: shell(tripAt(1, land + 0.03, come), TRY, -1),
    snap: [0, land + 0.13 + 1.02 * TRY + 0.1],
  };
  return Object.fromEntries(Object.entries(all).filter(([k]) => here.has(k)));
}

// ----- Props --------------------------------------------------------------------------------------------

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 is 5 million years ago, the sea open; 1 to 4, a million years later each, land from 2; 5 is today, and at 6 a shrimp from each side is tried with the other, as seven such pairs were. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

/** When each part that isn't always there is drawn. */
const SHOWN = {
  larvae: '"course" 0 or 1, while the sea is open',
  mangroves: '"course" from 2, once there is a shore',
  tank: '"course" 6',
  fromPacific: '"course" 6',
  fromCaribbean: '"course" 6',
  snap: '"course" 6',
} as const;
function absentOf(b: SpeciationBuild): Record<string, string> {
  const here = drawnKeys(drawSpeciation(b));
  return Object.fromEntries(
    Object.entries(SHOWN)
      .filter(([k]) => !here.has(k))
      .map(([k, when]) => [k, `is drawn at ${when}`]),
  );
}

function buildOf(p: Props): SpeciationBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, 5 million years ago, to ${LAST}, one from each side in a tank, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const speciationBuild = (
  given: Record<string, unknown>,
): SpeciationBuild => buildOf(props.parse(given));

export const Speciation = component({
  describe:
    "How a new species forms: snapping shrimp split by the rise of Panama, their gene drifting apart on each side, and one from each side in a tank, as seven such pairs were tried: do they still mate?",
  props,
  presets: "asset",
  render: (p: Props) => drawSpeciation(buildOf(p)),
  anchors: (p: Props) => speciationAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => SPECIATION_BOUNDS,
});
